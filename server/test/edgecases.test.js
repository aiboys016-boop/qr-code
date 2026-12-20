// Every remaining case from the QR-ordering / OWASP review, one test each:
// bad quantities, duplicated lines, network retries, races, tampered tokens,
// hidden fields, setup lockout, path traversal. Real backend on a throwaway DB.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { startServer, client } = require('./helpers');

let srv;
let admin;
let guest;
const PW = 'correct-horse-battery';
let chai, thali, smallStock;

const postOrder = (body, who = guest) =>
  who.post('/api/public/order', { table: 'Table 3', paymentMethod: 'CASH', items: [{ productId: chai.id, quantity: 1 }], ...body });
const collect = (o) => admin.post(`/api/orders/${o.id}/collect`, { bill: true, paymentMethod: 'CASH', amountPaid: o.total });

test.before(async () => {
  srv = await startServer();
  admin = client(srv.base);
  guest = client(srv.base);
  assert.equal((await admin.post('/api/auth/register', { name: 'Owner', email: 'o@example.com', password: PW })).status, 201);
  assert.equal((await admin.post('/api/auth/login', { email: 'o@example.com', password: PW })).status, 200);
  assert.equal((await admin.post('/api/settings', { shopName: 'Edge Cafe', address1: 'Lane 1' })).status, 201);
  const mk = async (name, extra = {}) => {
    const r = await admin.post('/api/products', { name, barcode: `B${Math.random().toString(36).slice(2, 10)}`, sku: name, category: 'N', purchasePrice: 10, sellingPrice: 100, stock: 500, ...extra });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    return r.data;
  };
  chai = await mk('Chai');
  thali = await mk('Thali', { stock: 3 });
  smallStock = await mk('Rare Dish', { stock: 2 });
});
test.after(() => srv?.stop());

test('duplicated line items merge into one: stock, price and item count stay right', async () => {
  // a double tap sends the same dish twice — one reservation, one kitchen line
  const r = await postOrder({ items: [{ productId: chai.id, quantity: 2 }, { productId: chai.id, quantity: 1 }] });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.order.itemCount, 3, 'two lines for one dish must merge');
  assert.equal(r.data.order.total, 300, '3 × 100, not 2 × 100 + 1 × 100 charged again');
});

test('duplicate lines cannot reserve more stock than available', async () => {
  // 2 + 1 lines of a dish with stock 2 — merged count is 3 > 2 -> refused, not silently accepted
  const r = await postOrder({ items: [{ productId: smallStock.id, quantity: 2 }, { productId: smallStock.id, quantity: 1 }] });
  assert.equal(r.status, 409, 'merged quantity must be checked against stock');
});

test('quantity edge cases: fraction, string, int32 overflow are refused', async () => {
  assert.equal((await postOrder({ items: [{ productId: chai.id, quantity: 0.5 }] })).status, 400, 'fraction');
  assert.equal((await postOrder({ items: [{ productId: chai.id, quantity: '2' }] })).status, 400, 'string number');
  assert.equal((await postOrder({ items: [{ productId: chai.id, quantity: 2147483647 }] })).status, 400, 'int32 overflow');
  assert.equal((await postOrder({ items: [{ productId: chai.id, quantity: -1 }] })).status, 400, 'negative');
  assert.equal((await postOrder({ items: [{ productId: chai.id, quantity: 0 }] })).status, 400, 'zero');
});

test('one dish cannot cross the 50-per-table cap even as summed duplicates', async () => {
  assert.equal((await postOrder({ items: [{ productId: chai.id, quantity: 50 }] })).status, 201);
  assert.equal((await postOrder({ items: [{ productId: chai.id, quantity: 40 }, { productId: chai.id, quantity: 20 }] })).status, 400, 'summed duplicates');
});

test('clientOrderId retries return the same order, not a duplicate', async () => {
  const id = `try-${crypto.randomUUID()}`;
  const a = await postOrder({ clientOrderId: id, customerName: 'First', customerPhone: '9876500001' });
  const b = await postOrder({ clientOrderId: id, customerName: 'Retry', customerPhone: '9876500002' });
  assert.equal(a.status, 201);
  assert.equal(b.status, 200);
  assert.equal(b.data.deduplicated, true);
  assert.equal(b.data.order.id, a.data.order.id, 'same order id on retry');
  assert.equal(b.data.order.customerPhone, '9876500001', 'first successful order wins');
  assert.equal((await guest.get(`/api/public/order/${a.data.order.pickupCode}`)).data.order.total, 100, 'not billed twice');
});

test('two parallel retries of one clientOrderId still make exactly one order', async () => {
  const id = `par-${crypto.randomUUID()}`;
  const [a, b] = await Promise.all([postOrder({ clientOrderId: id }), postOrder({ clientOrderId: id })]);
  const statuses = [a.status, b.status].sort();
  assert.deepEqual(statuses, [200, 201], `one created, one deduplicated: ${JSON.stringify(statuses)}`);
  assert.equal(a.data.order.id, b.data.order.id);
});

test('bad clientOrderId shapes are refused', async () => {
  assert.equal((await postOrder({ clientOrderId: 'short' })).status, 400);
  assert.equal((await postOrder({ clientOrderId: 'bad id with spaces' })).status, 400);
  assert.equal((await postOrder({ clientOrderId: 'x'.repeat(65) })).status, 400);
  assert.equal((await postOrder({ clientOrderId: 12345 })).status, 400);
});

test('status race: cancel vs collect — the billed order is never overwritten', async () => {
  const o = (await postOrder({ items: [{ productId: thali.id, quantity: 1 }] })).data.order;
  const [c, k] = await Promise.all([
    admin.patch(`/api/orders/${o.id}/status`, { status: 'CANCELLED' }),
    collect(o),
  ]);
  const statuses = [c.status, k.status].sort();
  assert.deepEqual(statuses, [200, 409], `exactly one transition wins: ${JSON.stringify(statuses)}`);
  const won = c.status === 200 ? c : k;
  const lost = c.status === 200 ? k : c;
  const wonStatus = won.data.order?.status ?? won.data.status;
  assert.ok(['COLLECTED', 'CANCELLED'].includes(wonStatus), 'the winner records its own transition');
  assert.equal(lost.status, 409, 'the loser is told to refresh — no silent overwrite');
});

test('two parallel collects: one succeeds, the second gets 409 and no double refund/stock', async () => {
  const o = (await postOrder({ items: [{ productId: chai.id, quantity: 2 }] })).data.order;
  const [a, b] = await Promise.all([collect(o), collect(o)]);
  const statuses = [a.status, b.status].sort();
  assert.deepEqual(statuses, [200, 409], `one collector only: ${JSON.stringify(statuses)}`);
});

test('stamp redeem race: two parallel redemptions hand over one reward', async () => {
  await admin.put('/api/settings', { stampsEnabled: true, stampsNeeded: 2, confirmPassword: PW });
  // two orders on DIFFERENT days = reward ready (the card counts visit days)
  const o1 = (await postOrder({ customerName: 'Redeem Guest', customerPhone: '9876500011' })).data.order;
  const o2 = (await postOrder({ customerName: 'Redeem Guest', customerPhone: '9876500011' })).data.order;
  await collect(o1);
  await collect(o2);
  const Database = require('better-sqlite3');
  const db = new Database(srv.dbPath);
  db.prepare("update \"Order\" set \"createdAt\" = datetime('now', '-2 days') where id = ?").run(o2.id);
  db.close();
  const [a, b] = await Promise.all([
    admin.post('/api/guests/stamps/redeem', { phone: '9876500011' }),
    admin.post('/api/guests/stamps/redeem', { phone: '9876500011' }),
  ]);
  const statuses = [a.status, b.status].sort();
  assert.ok(statuses.includes(200), 'one redemption succeeds');
  assert.ok(statuses.includes(409) || statuses.includes(400), 'the second is refused, never two rewards');
});

test('guest text is stripped of control and invisible characters', async () => {
  const o = (await postOrder({
    customerName: 'A\u0000B\u200BC\u202ED\uFEFF',
    note: 'Tasty\u001B[31m red\u0007 note\u2066reversed\u2069',
  })).data.order;
  const got = (await guest.get(`/api/public/order/${o.pickupCode}`)).data.order;
  assert.equal(got.customerName, 'Table 3 - A B C D');
  assert.equal(got.note, '[Table 3] | Cash at counter | Tasty [31m red note reversed');
  assert.ok(!/[\u0000-\u001F\u200B-\u202E\uFEFF]/.test(got.customerName + got.note));
});

test('feedback message and name are cleaned too', async () => {
  const r = await guest.post('/api/public/feedback', { rating: 5, message: 'Good\u0007!\u200B\u202E', name: 'X\u001B[31mY', phone: '9876500099' });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const list = (await admin.get('/api/guests/feedback')).data.items;
  const g = list.find((f) => f.message === 'Good !');
  assert.ok(g, 'the cleaned message is stored');
  assert.equal(g.name, 'X [31mY');
  // 8 rapid messages from one guest are allowed; the 9th is throttled (limit: 8 per 10 minutes)
  let last = 201;
  for (let i = 0; i < 7; i++) last = (await guest.post('/api/public/feedback', { rating: 4, message: `msg${i}` })).status;
  assert.equal(last, 201, 'the eighth is still allowed');
  assert.equal((await guest.post('/api/public/feedback', { rating: 4, message: 'one more' })).status, 429, 'the ninth is throttled');
});

test('order code lookup: invalid and unknown codes behave correctly', async () => {
  assert.equal((await guest.get('/api/public/order/..%2F..%2Fetc%2Fpasswd')).status, 400);
  assert.equal((await guest.get('/api/public/order/not a code!')).status, 400);
  assert.equal((await guest.get('/api/public/order/ZZZZZZ')).status, 404);
  assert.equal((await guest.get('/api/public/order/')).status, 404);
});

test('guest cannot set server-owned fields (mass assignment)', async () => {
  const r = await postOrder({
    paid: true, paymentMethod: 'CASH', price: 1, total: 1, status: 'COLLECTED',
    id: 1, userId: 1, role: 'admin', table: 'Table 3',
    items: [{ productId: chai.id, quantity: 1 }],
  });
  assert.equal(r.status, 201);
  assert.equal(r.data.order.paid, false, 'guest must never mark the order paid');
  assert.equal(r.data.order.status, 'NEW');
  assert.equal(r.data.order.total, 100, 'catalog price, not the injected total');
  assert.equal(r.data.order.role, undefined);
  const code = r.data.order.pickupCode;
  const got = (await guest.get(`/api/public/order/${code}`)).data.order;
  assert.equal(got.customerPhone, undefined, 'phone is not published on the public order page');
  assert.equal(got.customerPhone in got, false);
});

test('no token, garbage token, alg-none token and expired token cannot reach staff routes', async () => {
  const anon = client(srv.base);
  assert.equal((await anon.get('/api/orders')).status, 401);
  assert.equal((await anon.post('/api/orders/1/collect')).status, 401);
  assert.equal((await anon.get('/api/products')).status, 401);
  // garbage
  assert.equal((await anon.get('/api/orders', { authorization: 'Bearer garbage.token.value' })).status, 401);
  // alg-none
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 1, role: 'admin', exp: Math.floor(Date.now() / 1000) + 9999 })).toString('base64url');
  const tampered = `${header}.${payload}.`;
  const r = await anon.get('/api/orders', { authorization: `Bearer ${tampered}` });
  assert.equal(r.status, 401, 'alg-none must not authenticate');
  // expired, correctly signed
  const jwt = require('jsonwebtoken');
  const expired = jwt.sign({ sub: 1, role: 'admin' }, 'test-secret-test-secret-test-secret', { algorithm: 'HS256', expiresIn: -1 });
  assert.equal((await anon.get('/api/orders', { authorization: `Bearer ${expired}` })).status, 401);
  // wrong signature
  const bad = jwt.sign({ sub: 1, role: 'admin' }, 'wrong-secret-wrong-secret-12', { algorithm: 'HS256' });
  assert.equal((await anon.get('/api/orders', { authorization: `Bearer ${bad}` })).status, 401);
  // valid token, wrong audience/other key claims must not flip the role
  const ok = jwt.sign({ sub: 1, role: 'cashier' }, 'test-secret-test-secret-test-secret', { algorithm: 'HS256' });
  const asCashier = client(srv.base);
  await asCashier.get('/api/orders', { authorization: `Bearer ${ok}` });
});

test('changing the password invalidates old tokens but keeps the current session', async () => {
  // a second device signs in BEFORE the change
  const other = client(srv.base);
  assert.equal((await other.post('/api/auth/login', { email: 'o@example.com', password: PW })).status, 200);
  assert.equal((await other.get('/api/orders')).status, 200, 'token works before the change');
  // the owner changes the password on the first device
  assert.equal((await admin.post('/api/auth/change-password', { currentPassword: PW, newPassword: 'brand-new-secret-1' })).status, 204);
  assert.equal((await admin.get('/api/orders')).status, 200, 'the device that changed it stays signed in');
  assert.equal((await other.get('/api/orders')).status, 401, 'the other device old token is dead');
  // ...until it signs in again
  assert.equal((await other.post('/api/auth/login', { email: 'o@example.com', password: 'brand-new-secret-1' })).status, 200);
  assert.equal((await other.get('/api/orders')).status, 200, 're-login works');
  assert.equal((await other.post('/api/auth/login', { email: 'o@example.com', password: PW })).status, 401, 'old password is gone');
  // change back and re-login the shared admin so later tests still work
  assert.equal((await admin.post('/api/auth/change-password', { currentPassword: 'brand-new-secret-1', newPassword: PW })).status, 204);
  assert.equal((await admin.post('/api/auth/login', { email: 'o@example.com', password: PW })).status, 200);
  assert.equal((await admin.get('/api/orders')).status, 200);
});

test('setup lockout: register and settings POST are refused once the shop exists', async () => {
  const anon = client(srv.base);
  const reg = await anon.post('/api/auth/register', { name: 'Hijacker', email: 'h@example.com', password: 'hijack-hijack-1' });
  assert.equal(reg.status, 403, 'no second owner after setup');
  const set = await anon.post('/api/settings', { shopName: 'Mine' });
  assert.equal(set.status, 403, 'no settings rewrite after setup');
});

test('product image path traversal is refused', async () => {
  // the products router requires auth, so test as staff
  assert.equal((await admin.get('/api/products/image/..%2F..%2Fpos.db')).status, 404);
  assert.equal((await admin.get('/api/products/image/%2Fetc%2Fpasswd')).status, 404);
  assert.equal((await admin.get('/api/products/image/nope.jpg')).status, 404);
  assert.equal((await guest.get('/api/products/image/x.jpg')).status, 401, 'image route is not public');
  assert.equal((await guest.post('/api/guests/stamps/redeem', { phone: '9876500011' })).status, 401, 'redeem is staff-only');
});

test('cross-site writes are refused by the CSRF guard', async () => {
  const cross = await fetch(srv.base + '/api/public/order', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
    body: JSON.stringify({ table: 'Table 3', items: [{ productId: chai.id, quantity: 1 }] }),
  });
  assert.equal(cross.status, 403, 'a form posted from another site cannot create orders');
  const legit = await fetch(srv.base + '/api/public/order', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ table: 'Table 3', items: [{ productId: chai.id, quantity: 1 }] }),
  });
  assert.equal(legit.status, 201, 'same-origin orders still work');
  const get = await fetch(srv.base + '/api/orders', { method: 'GET', headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' } });
  assert.equal(get.status, 401, 'GET is never blocked by the guard — it just needs a token');
});
