// DineMitra stamp card.
// One stamp per visit DAY (India time) — a served table order (status COLLECTED)
// or a counter bill for that phone. Several orders on the same day = one stamp,
// so the card can't be filled by splitting one meal into small orders.
// Stamps are never given for a review, a follow or feedback.
const prisma = require('./prisma');

const IST_MS = 330 * 60 * 1000;
const dayKey = (d) => new Date(new Date(d).getTime() + IST_MS).toISOString().slice(0, 10);
const cleanPhone = (p) => String(p || '').replace(/\D/g, '').slice(-10);

function settingsView(s) {
  return {
    enabled: Boolean(s?.stampsEnabled),
    needed: Math.min(20, Math.max(2, Number(s?.stampsNeeded) || 6)),
    reward: (s?.stampReward || '').trim() || null,
  };
}

function cardFrom(cfg, visitDays, rewardsTaken) {
  const available = Math.max(0, visitDays - rewardsTaken * cfg.needed);
  return {
    ...cfg,
    stamps: Math.min(available, cfg.needed),
    rewardReady: available >= cfg.needed,
    rewardsTaken,
    visits: visitDays,
  };
}

async function visitDaysFor(phone, db = prisma) {
  const p = cleanPhone(phone);
  if (p.length !== 10) return new Set();
  // Exact matches on the usual ways a number gets typed, so the phone index is used
  // (an "ends with" search scans every order of every year).
  // (new orders/bills are saved as plain 10 digits; the other forms cover older rows)
  const sp = `${p.slice(0, 5)} ${p.slice(5)}`;
  const forms = [p, `+91${p}`, `91${p}`, `0${p}`, `+91 ${p}`, `+91-${p}`, sp, `+91 ${sp}`, `0${sp}`];
  const [orders, invoices] = await Promise.all([
    db.order.findMany({ where: { customerPhone: { in: forms }, status: 'COLLECTED' }, select: { createdAt: true }, take: 5000 }),
    db.invoice.findMany({ where: { customerPhone: { in: forms } }, select: { createdAt: true }, take: 5000 }),
  ]);
  return new Set([...orders, ...invoices].map((r) => dayKey(r.createdAt)));
}

/** Card for one phone, or null when stamps are off / no valid phone. */
async function cardForPhone(phone, settings, db = prisma) {
  const cfg = settingsView(settings || (await db.shopSettings.findFirst()));
  const p = cleanPhone(phone);
  if (!cfg.enabled || p.length !== 10) return null;
  const [days, taken] = await Promise.all([visitDaysFor(p, db), db.stampRedemption.count({ where: { phone: p } })]);
  return cardFrom(cfg, days.size, taken);
}

/** Owner view: every phone that has at least one stamp, newest visit first. */
async function allCards() {
  const settings = await prisma.shopSettings.findFirst();
  const cfg = settingsView(settings);
  const [orders, invoices, redemptions] = await Promise.all([
    prisma.order.findMany({ where: { customerPhone: { not: null }, status: 'COLLECTED' }, select: { customerPhone: true, customerName: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 20000 }),
    prisma.invoice.findMany({ where: { customerPhone: { not: null } }, select: { customerPhone: true, customerName: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 20000 }),
    prisma.stampRedemption.groupBy({ by: ['phone'], _count: { _all: true } }),
  ]);
  const taken = new Map(redemptions.map((r) => [r.phone, r._count._all]));
  const byPhone = new Map();
  for (const r of [...orders, ...invoices]) {
    const p = cleanPhone(r.customerPhone);
    if (p.length !== 10) continue;
    let e = byPhone.get(p);
    if (!e) { e = { phone: p, name: '', days: new Set(), lastVisit: r.createdAt }; byPhone.set(p, e); }
    e.days.add(dayKey(r.createdAt));
    if (r.createdAt > e.lastVisit) e.lastVisit = r.createdAt;
    // table orders are saved as "Table 3 - Rohit"; keep just the guest's name
    const nm = String(r.customerName || '').replace(/^.*? - /, '').trim();
    if (!e.name && nm && !/^(guest|walk-in customer|online customer|valued guest)$/i.test(nm)) e.name = nm;
  }
  const cards = [...byPhone.values()]
    .map((e) => ({ phone: e.phone, name: e.name || null, lastVisit: e.lastVisit, ...cardFrom(cfg, e.days.size, taken.get(e.phone) || 0) }))
    .sort((a, b) => (b.rewardReady - a.rewardReady) || (new Date(b.lastVisit) - new Date(a.lastVisit)));
  return { settings: cfg, cards };
}

module.exports = { cleanPhone, settingsView, cardForPhone, allCards };
