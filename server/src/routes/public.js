const express = require('express');
const { normalizePhone } = require('../lib/phone');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { verifyReceiptToken, verifyPortalToken, receiptUrl } = require('../lib/publicLink');
const { buildInvoicePdf } = require('../lib/pdfInvoice');
const { buildReceiptPdf } = require('../lib/pdf');
const verifactu = require('../lib/verifactu/service');
const orders = require('../lib/orders');
const { readProductImage, NAME_RE } = require('../lib/productImages');
const { effectivePrice } = require('../lib/pricing');
const stamps = require('../lib/stamps');

const router = express.Router();
// Guest-typed text goes to the kitchen screen, printer and owner pages: drop control characters
// and invisible bidi overrides (they can reverse or hide text), keep Hindi, emoji, everything else.
// (cleanLines keeps line breaks for longer messages)
const cleanLines = (s) => String(s).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
const cleanText = (s) => String(s).replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]+/g, ' ').replace(/ {2,}/g, ' ').trim();

// DineMitra: guests often share one proxy IP (Render / restaurant Wi-Fi) — limit is configurable.
router.use(rateLimit({ windowMs: 60 * 1000, limit: Number(process.env.PUBLIC_RATE_LIMIT) || 600, standardHeaders: true, legacyHeaders: false }));

// GET /api/public/receipt/:token — the PDF behind a signed share link.
router.get('/receipt/:token', async (req, res) => {
  const id = verifyReceiptToken(req.params.token);
  if (!id) return res.status(404).json({ error: 'Not found' });
  const [invoice, shop] = await Promise.all([
    prisma.invoice.findUnique({
      where: { id },
      include: { items: { include: { serials: { select: { serial: true, warrantyEndsAt: true } }, product: { select: { hsn: true } } } } },
    }),
    prisma.shopSettings.findFirst(),
  ]);
  if (!invoice || !shop) return res.status(404).json({ error: 'Not found' });
  const withQr = await verifactu.withQr(invoice);
  const pdf = shop.invoiceLayout === 'a4' ? await buildInvoicePdf({ shop, invoice: withQr }) : await buildReceiptPdf({ shop, invoice: withQr });
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${invoice.invoiceNumber}.pdf"`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=300',
  });
  res.send(pdf);
});

// ---- customer portal (PWA) ----------------------------------------------
router.get('/customer/:token', async (req, res) => {
  const id = verifyPortalToken(req.params.token);
  if (!id) return res.status(404).json({ error: 'Not found' });
  const [customer, shop, announcements, invoices] = await Promise.all([
    prisma.customer.findUnique({ where: { id } }),
    prisma.shopSettings.findFirst({ select: { shopName: true, currencySymbol: true, loyaltyEnabled: true, phone: true } }),
    prisma.announcement.findMany({ where: { active: true }, orderBy: { id: 'desc' }, take: 10, select: { title: true, body: true, createdAt: true } }),
    prisma.invoice.findMany({ where: { customerId: id }, orderBy: { id: 'desc' }, take: 20, select: { id: true, invoiceNumber: true, totalAmount: true, createdAt: true } }),
  ]);
  if (!customer || !shop) return res.status(404).json({ error: 'Not found' });
  const base = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;
  res.json({
    shop,
    customer: { name: customer.name, loyaltyPoints: customer.loyaltyPoints, totalDue: customer.totalDue, creditBalance: customer.creditBalance, visits: customer.visits },
    announcements,
    receipts: invoices.map((i) => ({ invoiceNumber: i.invoiceNumber, totalAmount: i.totalAmount, createdAt: i.createdAt, url: receiptUrl(base, i.id) })),
  });
});

// ---- Table QR Public Menu & Ordering -------------------------------------

// GET /api/public/menu — restaurant digital menu for table QR scan
// DineMitra: "Most ordered here" counts every bill line ever sold. With a year of data that is
// 100k+ rows per request (load test: 765 -> 27 menu loads/s). It changes slowly, so it is
// recomputed at most every 10 minutes in the background and every guest gets the cached list.
const POPULAR_TTL_MS = 10 * 60 * 1000;
let popularCache = { ids: null, at: 0, running: null };
async function computePopular() {
  const [billed, ordered] = await Promise.all([
    prisma.invoiceItem.groupBy({ by: ['productId'], _sum: { quantity: true } }),
    prisma.orderItem.groupBy({ by: ['productId'], where: { order: { status: { not: 'CANCELLED' } } }, _sum: { quantity: true } }),
  ]);
  const qty = new Map();
  for (const r of [...billed, ...ordered]) qty.set(r.productId, (qty.get(r.productId) || 0) + (r._sum.quantity || 0));
  return [...qty.entries()].filter(([, q]) => q >= 2).sort((x, y) => y[1] - x[1]).slice(0, 30).map(([id]) => id);
}
function refreshPopular() {
  if (!popularCache.running) {
    popularCache.running = computePopular()
      .then((ids) => { popularCache = { ids, at: Date.now(), running: null }; return ids; })
      .catch((e) => { console.warn('popular dishes skipped:', e.message); popularCache.running = null; return popularCache.ids || []; });
  }
  return popularCache.running;
}
async function popularIds() {
  if (!popularCache.ids) return refreshPopular(); // first request after start waits once
  if (Date.now() - popularCache.at > POPULAR_TTL_MS) refreshPopular(); // stale: serve old, refresh behind
  return popularCache.ids;
}

// The whole menu payload is cached for a few seconds: 100 guests opening the menu in the same
// moment cost one database read, not 100. Dish / settings edits clear it at once (server.js); stock changes show within 5 s.
const menuCache = require('../lib/menuCache');

router.get('/menu', async (req, res) => {
  const cached = menuCache.get();
  if (cached) return res.json(cached);
  try {
    const [shop, products] = await Promise.all([
      prisma.shopSettings.findFirst({
        select: {
          shopName: true,
          legalName: true,
          currencySymbol: true,
          currencyCode: true,
          phone: true,
          address1: true,
          upiId: true,
          googleReviewUrl: true,
          allowNegativeStock: true,
          menuCoverImage: true,
          menuLogoImage: true,
          menuTagline: true,
          instagramHandle: true,
          stampsEnabled: true,
          stampsNeeded: true,
          stampReward: true,
        },
      }),
      prisma.product.findMany({
        orderBy: [{ category: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          category: true,
          sellingPrice: true,
          discountType: true,
          discountValue: true,
          unit: true,
          stock: true,
          imageFile: true,
          description: true,
        },
      }),
    ]);

    const categories = ['All', ...new Set(products.map((p) => p.category || 'General').filter(Boolean))];

    // DineMitra: "Most ordered here" — top dishes by quantity sold (bills + table orders).
    // Real data only; empty for a brand-new restaurant (the section is then hidden).
    const valid = new Set(products.map((p) => p.id));
    const popular = (await popularIds()).filter((id) => valid.has(id)).slice(0, 8);

    const menuItems = products.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category || 'General',
      originalPrice: p.sellingPrice,
      price: effectivePrice(p),
      discount: p.discountType ? { type: p.discountType, value: p.discountValue } : null,
      unit: p.unit || 'PCS',
      available: shop?.allowNegativeStock || p.stock > 0,
      image: p.imageFile ? `/api/public/product-image/${p.imageFile}` : null,
      description: p.description || null,
    }));

    const img = (f) => (f && NAME_RE.test(f) ? `/api/public/product-image/${f}` : null);
    const shopOut = shop
      ? (({ menuCoverImage, menuLogoImage, menuTagline, instagramHandle, stampsEnabled, stampsNeeded, stampReward, ...rest }) => {
          const st = stamps.settingsView({ stampsEnabled, stampsNeeded, stampReward });
          return {
            ...rest,
            coverImage: img(menuCoverImage),
            logoImage: img(menuLogoImage),
            tagline: menuTagline || null,
            instagram: instagramHandle || null,
            stamps: st.enabled ? { needed: st.needed, reward: st.reward } : null,
          };
        })(shop)
      : { shopName: 'Menu', currencySymbol: 'Rs.' };
    const body = {
      shop: shopOut,
      categories,
      items: menuItems,
      popular,
      // DineMitra: lets sales demo links (?for=&pid=) personalise the menu. Never true for real restaurants.
      demo: process.env.DEMO_AUTOLOGIN === '1',
    };
    menuCache.set(body);
    res.json(body);
  } catch (err) {
    console.error('Failed to get public menu:', err);
    res.status(500).json({ error: 'Failed to load menu' });
  }
});

// GET /api/public/stamps/:code — the guest's stamp card, looked up through one of
// their own order codes (so a phone number alone never reveals anyone's visits).
router.get('/stamps/:code', async (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(code)) return res.status(400).json({ error: 'Invalid code' });
  try {
    const order = await prisma.order.findFirst({ where: { pickupCode: code }, select: { customerPhone: true } });
    if (!order?.customerPhone) return res.json({ card: null });
    res.json({ card: await stamps.cardForPhone(order.customerPhone) });
  } catch (err) {
    console.error('stamp card failed:', err);
    res.status(500).json({ error: 'Failed to load stamp card' });
  }
});

// POST /api/public/feedback — a private note to the owner (not Google, no reward).
const feedbackLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many messages — please try again later.' } });
const feedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  message: z.string().trim().max(500).optional().default('').transform(cleanLines),
  table: z.string().trim().max(50).optional().default(''),
  orderCode: z.string().trim().max(12).optional().default(''),
  name: z.string().trim().max(60).optional().default('').transform(cleanText),
  phone: z.string().trim().max(20).optional().default(''),
});
router.post('/feedback', feedbackLimiter, async (req, res) => {
  const parsed = feedbackSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please choose a rating (1 to 5 stars)' });
  const d = parsed.data;
  const phone = stamps.cleanPhone(d.phone);
  try {
    await prisma.guestFeedback.create({
      data: {
        rating: d.rating,
        message: d.message || null,
        table: knownTables().includes(d.table) ? d.table : null,
        orderCode: /^[A-Z0-9]{4,12}$/i.test(d.orderCode) ? d.orderCode.toUpperCase() : null,
        name: d.name || null,
        phone: phone.length === 10 ? phone : null,
      },
    });
    res.status(201).json({ success: true });
  } catch (err) {
    console.error('feedback failed:', err);
    res.status(500).json({ error: 'Could not send — please try again' });
  }
});

// GET /api/public/product-image/:file — serve product images publicly for menu
router.get('/product-image/:file', (req, res) => {
  const file = String(req.params.file || '');
  if (!NAME_RE.test(file)) return res.status(400).end();
  const bytes = readProductImage(file);
  if (!bytes) return res.status(404).end();

  const ext = file.split('.').pop();
  res.set({
    'Content-Type': ext === 'png' ? 'image/png' : ext === 'jpg' ? 'image/jpeg' : 'image/webp',
    'Cache-Control': 'public, max-age=86400, immutable',
  });
  res.send(bytes);
});

// ---- Customer Mobile Login & OTP Verification ----------------------------

// The old phone-OTP login (/auth/send-otp, /auth/verify-otp) was removed: the menu never used it,
// it returned the OTP in the response, accepted a fixed test PIN and let anyone create customer rows.

// ---- Table QR Order Placement (With Login & Payment) ----------------------

const MAX_QTY = 50;

const publicOrderSchema = z.object({
  table: z.string().trim().min(1).max(50),
  // one id per "Place order" tap, reused if the phone retries after a network drop -> never a double order
  clientOrderId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
  customerName: z.string().trim().max(100).optional().default('').transform(cleanText),
  customerPhone: z.string().trim().max(20).optional().default('').transform(normalizePhone),
  verificationToken: z.string().trim().optional(),
  paymentMethod: z.enum(['UPI', 'CASH']).default('CASH'),
  paymentRef: z.string().trim().max(100).optional().default(''),
  paid: z.boolean().default(false),
  note: z.string().trim().max(300).optional().default('').transform(cleanText),
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        // one table never orders 50+ of a dish in one go; big numbers would only lock the stock
        quantity: z.number().int().positive().max(MAX_QTY),
      })
    )
    .min(1)
    .max(60),
});

// DineMitra: only accept orders for tables the restaurant actually has.
function knownTables() {
  try {
    const t = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'data', 'tables.json'), 'utf8'));
    if (Array.isArray(t) && t.length) return t;
  } catch { /* default list */ }
  return ['Table 1', 'Table 2', 'Table 3', 'Table 4', 'Table 5', 'Table 6', 'Table 7', 'Table 8'];
}

// A script on one IP can't flood the kitchen. Generous for shared restaurant Wi-Fi.
const orderLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: Number(process.env.PUBLIC_ORDER_LIMIT) || 40, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many orders from this network — please ask the staff.' } });
const MAX_OPEN_PER_TABLE = Number(process.env.MAX_OPEN_ORDERS_PER_TABLE) || 8;

router.post('/order', orderLimiter, async (req, res) => {
  const parsed = publicOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid order input', details: parsed.error.flatten() });
  }

  const {
    table,
    clientOrderId,
    customerName,
    customerPhone,
    paymentMethod,
    note,
    items,
  } = parsed.data;
  const perDish = new Map();
  for (const it of items) perDish.set(it.productId, (perDish.get(it.productId) || 0) + it.quantity);
  if ([...perDish.values()].some((q) => q > MAX_QTY)) {
    return res.status(400).json({ error: `At most ${MAX_QTY} of one dish per order` });
  }
  // Payment is confirmed by staff at billing — never by the guest's phone. Ignoring `paid` here
  // stops a crafted request from marking its own order paid (hand-over would then skip the bill).
  const paid = false;

  if (!knownTables().includes(table)) {
    return res.status(404).json({ error: 'This table QR is not valid. Please ask the staff.' });
  }

  try {
    const open = await prisma.order.count({ where: { channel: 'TABLE_QR', status: { in: ['NEW', 'PACKING', 'READY'] }, customerName: { startsWith: `${table} - ` } } });
    if (open >= MAX_OPEN_PER_TABLE) {
      return res.status(429).json({ error: 'This table already has many open orders. Please ask the staff.' });
    }
    const formattedCustomer = `${table}${customerName ? ` - ${customerName}` : ' - Guest'}`;
    const formattedNoteParts = [`[${table}]`];
    if (paymentMethod === 'UPI') {
      formattedNoteParts.push('Guest will pay by UPI — check before closing the bill');
    } else {
      formattedNoteParts.push('Cash at counter');
    }
    if (note) formattedNoteParts.push(note);
    const formattedNote = formattedNoteParts.join(' | ');

    const { order, deduplicated } = await orders.createOrder({
      channel: 'TABLE_QR',
      externalId: clientOrderId || null,
      dedupScope: clientOrderId ? 'qr' : undefined,
      fulfilment: 'DINE_IN',
      customer: {
        name: formattedCustomer,
        phone: customerPhone || null,
      },
      note: formattedNote,
      items,
      paid,
      paymentRef: null,
    });

    res.status(deduplicated ? 200 : 201).json({
      success: true,
      deduplicated: Boolean(deduplicated),
      order: {
        id: order.id,
        pickupCode: order.pickupCode,
        table,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        total: order.total,
        status: order.status,
        paid: order.paid,
        paymentMethod,
        paymentRef: order.paymentRef,
        createdAt: order.createdAt,
        itemCount: order.items.reduce((s, it) => s + it.quantity, 0),
      },
    });
  } catch (err) {
    console.error('Table QR Order failed:', err);
    // our own errors (stock, unknown dish) are written for guests; anything else stays in the log
    if (err.status) return res.status(err.status).json({ error: err.message });
    res.status(500).json({ error: 'Could not place the order. Please try again or ask the staff.' });
  }
});

// GET /api/public/order/:code — check order status for customer tracking screen
router.get('/order/:code', async (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(code)) return res.status(400).json({ error: 'Invalid order code' });

  try {
    const order = await prisma.order.findFirst({
      where: { pickupCode: code },
      include: { items: true },
    });

    if (!order) return res.status(404).json({ error: 'Order not found' });

    res.json({
      order: {
        id: order.id,
        pickupCode: order.pickupCode,
        customerName: order.customerName,
        status: order.status,
        total: order.total,
        // DineMitra: once staff bills the order (invoice created) the guest is settled.
        paid: order.paid || order.invoiceId != null,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        items: order.items.map((it) => ({
          name: it.name,
          quantity: it.quantity,
          price: it.price,
        })),
        note: order.note,
      },
    });
  } catch (err) {
    console.error('Check order failed:', err);
    res.status(500).json({ error: 'Failed to check order' });
  }
});

module.exports = router;
