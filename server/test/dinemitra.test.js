// DineMitra guest side: table QR menu, orders, stamp card, private feedback, Instagram,
// plus the security rules around them. Runs the real backend on a throwaway database.
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { startServer, client } = require('./helpers');

let srv;
let admin; // signed-in owner
let guest; // anonymous phone (no cookie)
const PW = 'correct-horse-battery';
let chai, thali;

const order = (body) => guest.post('/api/public/order', { table: 'Table 3', paymentMethod: 'CASH', items: [{ productId: chai.id, quantity: 1 }], ...body });
// staff hands over + bills, cash received = bill total (the kitchen screen pre-fills it)
const collect = (o) => admin.post(`/api/orders/${o.id}/collect`, { bill: true, paymentMethod: 'CASH', amountPaid: o.total });
const settings = (patch) => admin.put('/api/settings', { ...patch, confirmPassword: PW });

test.before(async () => {
  srv = await startServer();
  admin = client(srv.base);
  guest = client(srv.base);
  assert.equal((await admin.post('/api/auth/register', { name: 'Owner', email: 'o@example.com', password: PW })).status, 201);
  assert.equal((await admin.post('/api/auth/login', { email: 'o@example.com', password: PW })).status, 200);
  assert.equal((await admin.post('/api/settings', { shopName: 'Pahadi Rasoi', address1: 'Nainital Road', upiId: 'pahadi@okbank' })).status, 201);
  // products WITHOUT a description (API / bulk import clients) must still be accepted
  const a = await admin.post('/api/products', { name: 'Masala Chai', barcode: 'CHAI01', sku: 'CHAI', category: 'Beverages', purchasePrice: 5, sellingPrice: 30, stock: 500 });
  assert.equal(a.status, 201, JSON.stringify(a.data));
  const b = await admin.post('/api/products', { name: 'Pahadi Thali', barcode: 'THALI01', sku: 'THALI', category: 'Main Course', purchasePrice: 80, sellingPrice: 240, stock: 3, description: 'Bhatt ki churkani, rice, roti' });
  assert.equal(b.status, 201, JSON.stringify(b.data));
  chai = a.data;
  thali = b.data;
});
test.after(() => srv?.stop());

test('menu: public payload has the dishes and no private settings', async () => {
  const r = await guest.get('/api/public/menu');
  assert.equal(r.status, 200);
  assert.equal(r.data.shop.shopName, 'Pahadi Rasoi');
  assert.equal(r.data.items.length, 2);
  assert.equal(r.data.items.find((i) => i.id === thali.id).description, 'Bhatt ki churkani, rice, roti');
  assert.equal(r.data.shop.stamps, null, 'stamp card is off by default');
  assert.equal(r.data.shop.instagram, null);
  for (const k of ['smtpConfigEnc', 'terminalConfigEnc', 'syncSecretEnc', 'reportEmail', 'gstNumber']) assert.equal(k in r.data.shop, false, `${k} must not be public`);
  assert.equal(r.data.demo, false);
});

test('order: bad input is refused with 4xx, never 500', async () => {
  assert.equal((await order({ table: 'Table 99' })).status, 404, 'unknown table');
  assert.equal((await order({ items: [] })).status, 400, 'empty order');
  assert.equal((await order({ items: [{ productId: chai.id, quantity: -1 }] })).status, 400, 'negative qty');
  assert.equal((await order({ items: [{ productId: chai.id, quantity: 0 }] })).status, 400, 'zero qty');
  assert.equal((await order({ items: [{ productId: 999999, quantity: 1 }] })).status, 404, 'unknown dish');
  assert.equal((await order({ items: [{ productId: 'x', quantity: 1 }] })).status, 400, 'bad id');
  assert.equal((await order({ items: [{ productId: thali.id, quantity: 5 }] })).status, 409, 'more than in stock');
  assert.equal((await order({ items: [{ productId: chai.id, quantity: 500 }] })).status, 400, 'absurd quantity from a table');
  assert.equal((await order({ paymentMethod: 'BITCOIN' })).status, 400);
  assert.equal((await order({ note: 'x'.repeat(301) })).status, 400, 'note too long');
  const raw = await fetch(srv.base + '/api/public/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"table": "Table 3",' });
  assert.equal(raw.status, 400, 'malformed JSON');
});

test('order: price comes from the menu, and a guest can NOT mark their own order as paid', async () => {
  const r = await order({ paid: true, paymentRef: 'UPI 123 fake', items: [{ productId: chai.id, quantity: 2, price: 1 }] });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.order.total, 60, 'catalog price, not the price sent by the phone');
  assert.equal(r.data.order.paid, false, 'paid flag from the phone must be ignored');
  // staff hand-over therefore raises a bill
  const c = await collect(r.data.order);
  assert.equal(c.status, 200, JSON.stringify(c.data));
  assert.ok(c.data.invoice, 'a bill was created at hand-over');
});

test('order: status lookup by code (case-insensitive), unknown code is 404', async () => {
  const r = await order({ customerName: '<img src=x onerror=alert(1)>', note: "Less spicy; DROP TABLE \"Order\";--" });
  assert.equal(r.status, 201);
  const code = r.data.order.pickupCode;
  const s = await guest.get(`/api/public/order/${code.toLowerCase()}`);
  assert.equal(s.status, 200);
  assert.equal(s.data.order.status, 'NEW');
  assert.match(s.data.order.note, /DROP TABLE/, 'stored as plain text (parameterised queries)');
  assert.equal((await guest.get('/api/public/order/ZZZZZZ')).status, 404);
  assert.equal((await guest.get('/api/public/menu')).status, 200, 'database still fine');
});

test('old OTP login endpoints are gone (they leaked the OTP and accepted 1234)', async () => {
  const s = await guest.post('/api/public/auth/send-otp', { phone: '9876543210' });
  assert.equal(s.status, 404);
  const v = await guest.post('/api/public/auth/verify-otp', { phone: '9876543210', otp: '1234' });
  assert.equal(v.status, 404);
});

test('settings: Instagram handle is cleaned and validated; stamp settings are bounded', async () => {
  let r = await settings({ instagramHandle: 'https://www.instagram.com/pahadi.rasoi/?hl=en' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.instagramHandle, 'pahadi.rasoi');
  r = await settings({ instagramHandle: '@pahadi_rasoi' });
  assert.equal(r.data.instagramHandle, 'pahadi_rasoi');
  assert.equal((await settings({ instagramHandle: 'bad handle!' })).status, 400);
  assert.equal((await settings({ stampsNeeded: 1 })).status, 400);
  assert.equal((await settings({ stampsNeeded: 21 })).status, 400);
  assert.equal((await settings({ stampReward: 'x'.repeat(81) })).status, 400);
  assert.ok([401, 403].includes((await admin.put('/api/settings', { stampsEnabled: true })).status), 'needs password confirm');
  r = await settings({ stampsEnabled: true, stampsNeeded: 3, stampReward: 'Free chai' });
  assert.equal(r.status, 200);
  const m = await guest.get('/api/public/menu');
  assert.deepEqual(m.data.shop.stamps, { needed: 3, reward: 'Free chai' });
  assert.equal(m.data.shop.instagram, 'pahadi_rasoi');
});

test('stamps: one per visit DAY, only after the order is served, reward resets the card', async () => {
  const phone = '9758012345';
  const first = await order({ customerName: 'Ananya', customerPhone: phone });
  const code = first.data.order.pickupCode;
  let card = (await guest.get(`/api/public/stamps/${code}`)).data.card;
  assert.equal(card.stamps, 0, 'no stamp before the food is served');

  await collect(first.data.order);
  card = (await guest.get(`/api/public/stamps/${code}`)).data.card;
  assert.equal(card.stamps, 1);

  // second order the same day = still one stamp
  const again = await order({ customerPhone: phone });
  await collect(again.data.order);
  card = (await guest.get(`/api/public/stamps/${code}`)).data.card;
  assert.equal(card.stamps, 1, 'same day counts once');

  // a cancelled order never earns a stamp
  const cancelled = await order({ customerPhone: phone });
  assert.equal((await admin.patch(`/api/orders/${cancelled.data.order.id}/status`, { status: 'CANCELLED' })).status, 200);

  // not ready yet -> redeem refused
  assert.equal((await admin.post('/api/guests/stamps/redeem', { phone })).status, 409);

  // move the two served orders to earlier days, add one more today -> 3 visit days = full card
  const db = new Database(srv.dbPath);
  db.prepare('UPDATE "Order" SET createdAt = ? WHERE id = ?').run(Date.now() - 3 * 86400000, first.data.order.id);
  db.prepare('UPDATE "Order" SET createdAt = ? WHERE id = ?').run(Date.now() - 1 * 86400000, again.data.order.id);
  db.close();
  const third = await order({ customerPhone: phone });
  await collect(third.data.order);
  card = (await guest.get(`/api/public/stamps/${code}`)).data.card;
  assert.equal(card.stamps, 3);
  assert.equal(card.rewardReady, true);

  const list = (await admin.get('/api/guests/stamps')).data;
  const row = list.cards.find((c) => c.phone === phone);
  assert.equal(row.rewardReady, true);
  assert.equal(row.name, 'Ananya', 'name without the "Table 3 - " prefix');

  // five staff taps at once -> exactly one reward given
  const taps = await Promise.all(Array.from({ length: 5 }, () => admin.post('/api/guests/stamps/redeem', { phone })));
  assert.equal(taps.filter((t) => t.status === 200).length, 1, JSON.stringify(taps.map((t) => t.status)));
  card = (await guest.get(`/api/public/stamps/${code}`)).data.card;
  assert.equal(card.stamps, 0);
  assert.equal(card.rewardsTaken, 1);
});

test('stamps: lookup needs a real order code; switched off -> no card', async () => {
  assert.equal((await guest.get('/api/public/stamps/bad!code')).status, 400);
  assert.equal((await guest.get('/api/public/stamps/ZZZZZZ')).data.card, null);
  const noPhone = await order({});
  assert.equal((await guest.get(`/api/public/stamps/${noPhone.data.order.pickupCode}`)).data.card, null);
  const withPhone = await order({ customerPhone: '9411098765' });
  await settings({ stampsEnabled: false });
  assert.equal((await guest.get(`/api/public/stamps/${withPhone.data.order.pickupCode}`)).data.card, null);
  assert.equal((await guest.get('/api/public/menu')).data.shop.stamps, null);
  await settings({ stampsEnabled: true });
});

test('phone: Indian numbers are saved one way however they are typed, so stamps still match', async () => {
  for (const typed of ['+91 94110 55555', '094110-55555', '919411055555']) {
    const r = await order({ customerPhone: typed });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.order.customerPhone, '9411055555', typed);
  }
  const foreign = await order({ customerPhone: '+44 20 7946 0958' });
  assert.equal(foreign.data.order.customerPhone, '+44 20 7946 0958');
});

test('owner pages and actions need a login', async () => {
  for (const [m, u] of [['get', '/api/guests/feedback'], ['get', '/api/guests/stamps'], ['post', '/api/guests/stamps/redeem'], ['post', '/api/guests/feedback/seen'], ['get', '/api/orders'], ['put', '/api/settings'], ['get', '/api/customers'], ['get', '/api/service/requests']]) {
    const r = await guest[m](u, m === 'get' ? undefined : {});
    assert.equal(r.status, 401, `${m.toUpperCase()} ${u} -> ${r.status}`);
  }
  // collecting / cancelling someone's order is staff-only too
  const o = await order({});
  assert.equal((await guest.post(`/api/orders/${o.data.order.id}/collect`, {})).status, 401);
  assert.equal((await guest.patch(`/api/orders/${o.data.order.id}/status`, { status: 'CANCELLED' })).status, 401);
  // anonymous settings = branding only
  const s = await guest.get('/api/settings');
  assert.equal('upiId' in s.data, false);
  assert.equal('stampReward' in s.data, false);
});

test('feedback: validated, stored privately, read by the owner, rate limited', async () => {
  assert.equal((await guest.post('/api/public/feedback', { rating: 0 })).status, 400);
  assert.equal((await guest.post('/api/public/feedback', { rating: 6 })).status, 400);
  assert.equal((await guest.post('/api/public/feedback', { rating: 3.5 })).status, 400);
  assert.equal((await guest.post('/api/public/feedback', { rating: 5, message: 'x'.repeat(501) })).status, 400);
  const ok = await guest.post('/api/public/feedback', { rating: 2, message: 'Thali was cold <script>alert(1)</script>', table: 'Table 3', name: 'Arjun', phone: '+91 96900 33344', orderCode: 'abc123' });
  assert.equal(ok.status, 201);
  assert.equal((await guest.post('/api/public/feedback', { rating: 5, table: 'Table 404' })).status, 201);

  const list = (await admin.get('/api/guests/feedback')).data;
  assert.equal(list.total, 2);
  assert.equal(list.unseen, 2);
  const arjun = list.items.find((f) => f.name === 'Arjun');
  assert.equal(arjun.phone, '9690033344');
  assert.equal(arjun.orderCode, 'ABC123');
  assert.equal(list.items.find((f) => f.rating === 5).table, null, 'unknown table is not stored');
  assert.equal((await admin.post('/api/guests/feedback/seen', {})).data.updated, 2);
  assert.equal((await admin.get('/api/guests/feedback')).data.unseen, 0);

  // spam: the limiter stops a script long before it fills the owner's inbox
  const burst = [];
  for (let i = 0; i < 12; i++) burst.push((await guest.post('/api/public/feedback', { rating: 1 })).status);
  assert.ok(burst.includes(429), JSON.stringify(burst));
});

test('security headers and big bodies', async () => {
  const r = await fetch(srv.base + '/api/public/menu');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(r.headers.get('x-frame-options') || r.headers.get('content-security-policy'));
  assert.equal(r.headers.get('x-powered-by'), null);
  const huge = await fetch(srv.base + '/api/public/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rating: 5, message: 'x'.repeat(5_000_000) }) });
  assert.ok([400, 413].includes(huge.status), `huge body -> ${huge.status}`);
});
