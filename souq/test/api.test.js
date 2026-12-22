import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { backup, createApp } from '../server.js';

let app, base, dir, productId, small, large, time = Date.UTC(2026, 0, 10, 9);
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function client(role) {
  let cookie = '';
  return async (method, path, body) => {
    const r = await fetch(base + path, {
      method, headers: { 'x-app': role, cookie, ...(method !== 'GET' && { 'content-type': 'application/json' }) },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: r.status, body: await r.json() };
  };
}
const admin = client('admin'), shop = client('merchant'), shop2 = client('merchant'), buyer = client('customer'), buyer2 = client('customer');
const cap = client('captain'), cap2 = client('captain'), capIrbid = client('captain');
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const where = { name: 'ليان', phone: '0791111111', city: 'عمّان', area: 'خلدا', address: 'شارع 1، عمارة 2' };
const order = async (qty = 1, variant = small, who = buyer) => {
  const items = [{ variant, qty }];
  const { total } = ok(await who('POST', '/api/quote', { items, city: 'عمّان' }));
  return who('POST', '/api/orders', { ...where, items, total });
};
const stock = async id => ok(await buyer('GET', `/api/products/${productId}`)).variants.find(v => v.id === id).stock;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'souq-'));
  app = await createApp({ dataDir: dir, admin: { phone: '0790000000', password: 'admin-password' }, clock: () => time });
  await new Promise(r => app.server.listen(0, r));
  base = `http://localhost:${app.server.address().port}`;
  ok(await admin('POST', '/api/login', { role: 'admin', phone: '0790000000', password: 'admin-password' }));
  const reg = (c, role, phone, city = 'عمّان') => c('POST', '/api/register', { role, name: 'اسم', phone, password: '12345678', city, shop: 'محل', address: 'وسط البلد' });
  ok(await reg(shop, 'merchant', '0780000001'));
  ok(await reg(shop2, 'merchant', '0780000002'));
  ok(await reg(buyer, 'customer', '+962 79 111 1111'));
  ok(await reg(buyer2, 'customer', '٠٧٩١١١١١١٢'));
  ok(await reg(cap, 'captain', '0770000001'));
  ok(await reg(cap2, 'captain', '0770000002'));
  ok(await reg(capIrbid, 'captain', '0770000003', 'إربد'));
});
after(() => { app.server.close(); app.server.closeAllConnections(); rmSync(dir, { recursive: true, force: true }); });

test('المحل والكابتن بيستنوا موافقة الإدارة', async () => {
  const { image } = ok(await shop('POST', '/api/merchant/image', { data: PNG }));
  assert.equal((await shop('POST', '/api/merchant/image', { data: btoa('<svg onload=alert(1)>') })).status, 400);
  ok(await shop('POST', '/api/merchant/products', { name: 'فستان أحمر', category: 'نسائي', price: 15000, old_price: 20000, image,
    variants: [{ size: 'S', color: 'أحمر', stock: 5 }, { size: 'L', color: 'أحمر', stock: 1 }] }));
  assert.equal(ok(await buyer('GET', '/api/products')).products.length, 0);
  assert.equal((await cap('GET', '/api/captain/orders')).status, 403);
  assert.equal((await shop('GET', '/api/admin/overview')).status, 403);
  for (const u of ok(await admin('GET', '/api/admin/overview')).users.filter(u => u.status === 'pending')) ok(await admin('POST', `/api/admin/users/${u.id}/activate`));
  const [p] = ok(await buyer('GET', `/api/products?q=${encodeURIComponent('احمر')}`)).products.concat(ok(await buyer('GET', `/api/products?q=${encodeURIComponent('فستان')}`)).products);
  productId = p.id;
  [small, large] = ok(await buyer('GET', `/api/products/${productId}`)).variants.map(v => v.id);
});

test('رحلة الطلب كاملة لحد تسليم الفلوس', async () => {
  const [id] = ok(await order(2)).ids;
  assert.equal(await stock(small), 3);
  assert.equal((await cap('POST', `/api/captain/orders/${id}/claim`)).status, 409, 'لسا مش جاهز');
  assert.equal((await shop2('POST', `/api/merchant/orders/${id}/accept`)).status, 404, 'محل ثاني');
  ok(await shop('POST', `/api/merchant/orders/${id}/accept`));
  assert.equal((await buyer('POST', `/api/orders/${id}/cancel`)).status, 409, 'ما بيلغي بعد القبول');
  ok(await shop('POST', `/api/merchant/orders/${id}/ready`));
  const [seen] = ok(await cap('GET', '/api/captain/orders')).available;
  assert.equal(seen.phone, undefined);
  assert.equal(seen.address, undefined);
  assert.equal((await capIrbid('POST', `/api/captain/orders/${id}/claim`)).status, 404);
  const claims = await Promise.all([cap('POST', `/api/captain/orders/${id}/claim`), cap2('POST', `/api/captain/orders/${id}/claim`)]);
  assert.deepEqual(claims.map(c => c.status).sort(), [200, 409]);
  const [winner, loser] = claims[0].status === 200 ? [cap, cap2] : [cap2, cap];
  assert.equal((await loser('POST', `/api/captain/orders/${id}/deliver`)).status, 404);
  assert.equal((await winner('POST', `/api/captain/orders/${id}/deliver`)).status, 409, 'لازم يستلم أول');
  ok(await winner('POST', `/api/captain/orders/${id}/pickup`));
  ok(await winner('POST', `/api/captain/orders/${id}/deliver`));
  let c = ok(await winner('GET', '/api/captain/orders'));
  // 30 دينار: التوصيل مجاني، والكابتن أخذ أجرته من الكاش وسلّم الباقي
  assert.deepEqual([c.earned, c.due, c.trips], [2000, 28000, 1]);
  ok(await shop('POST', `/api/merchant/orders/${id}/settle`));
  assert.equal((await shop('POST', `/api/merchant/orders/${id}/settle`)).status, 409);
  c = ok(await winner('GET', '/api/captain/orders'));
  assert.equal(c.due, 0);
  assert.deepEqual((({ sales, due }) => [sales, due])(ok(await shop('GET', '/api/merchant/orders'))), [30000, 0]);
});

test('ما بينباع أكثر من الموجود، والإلغاء والمرتجع بيرجعوا الكمية', async () => {
  const [a, b] = await Promise.all([order(1, large), order(1, large, buyer2)].map(p => p.catch(e => e)));
  const winners = [a, b].filter(r => r.status === 200);
  assert.equal(winners.length, 1);
  assert.equal(await stock(large), 0);
  const who = a.status === 200 ? buyer : buyer2, other = who === buyer ? buyer2 : buyer;
  const id = winners[0].body.ids[0];
  assert.equal((await other('POST', `/api/orders/${id}/cancel`)).status, 404);
  ok(await who('POST', `/api/orders/${id}/cancel`));
  assert.equal(await stock(large), 1);

  const before = await stock(small);
  const [r] = ok(await order(1)).ids;
  for (const [c, p] of [[shop, `merchant/orders/${r}/accept`], [shop, `merchant/orders/${r}/ready`], [cap, `captain/orders/${r}/claim`], [cap, `captain/orders/${r}/pickup`], [cap, `captain/orders/${r}/fail`]]) ok(await c('POST', `/api/${p}`));
  assert.equal(await stock(small), before - 1);
  ok(await shop('POST', `/api/merchant/orders/${r}/received`));
  assert.equal(await stock(small), before);
});

test('السعر من السيرفر، وتعديل المنتج ما بيمسح بيعة', async () => {
  const items = [{ variant: small, qty: 1 }];
  assert.equal((await buyer('POST', '/api/orders', { ...where, items, total: 1 })).status, 409);
  assert.equal((await buyer('POST', '/api/quote', { items: [{ variant: small, qty: -1 }], city: 'عمّان' })).status, 400);
  const p = ok(await shop('GET', '/api/merchant/products'))[0];
  const was = p.variants[0].stock;
  ok(await order(1));
  const edit = { ...p, active: true, variants: p.variants.map(v => ({ ...v, was: v.stock, stock: v.stock + 10 })) };
  assert.equal((await shop2('PUT', `/api/merchant/products/${p.id}`, edit)).status, 404);
  ok(await shop('PUT', `/api/merchant/products/${p.id}`, edit));
  assert.equal(await stock(small), was - 1 + 10);
});

test('النسبة والتوصيل المجاني والفواتير الشهرية', async () => {
  const deliver = async qty => {
    const [id] = ok(await order(qty)).ids;
    for (const a of ['accept', 'ready']) ok(await shop('POST', `/api/merchant/orders/${id}/${a}`));
    for (const a of ['claim', 'pickup', 'deliver']) ok(await cap('POST', `/api/captain/orders/${id}/${a}`));
    return id;
  };
  const q = async qty => ok(await buyer('POST', '/api/quote', { items: [{ variant: small, qty }], city: 'عمّان' })).groups[0];
  assert.deepEqual((({ fee, to_free }) => [fee, to_free])(await q(1)), [2000, 15000]);
  assert.deepEqual((({ fee, to_free }) => [fee, to_free])(await q(2)), [0, 0]);
  assert.equal((await q(2)).commission, undefined, 'الزبون ما بيشوف نسبة المنصة');

  // كانون الثاني: فترة مجانية، وفي طلب واحد بتوصيل مجاني، فالمنصة عليها نص التوصيل
  time = Date.UTC(2026, 1, 1, 0);
  const jan = ok(await shop('GET', '/api/merchant/invoices'));
  assert.equal(jan.trial_ends_at, Date.UTC(2026, 2, 10, 9));
  assert.deepEqual(jan.invoices.map(i => [i.month, i.orders, i.commission, i.credit, i.amount]), [['2026-01', 1, 0, 1000, -1000]]);

  // بعد الفترة المجانية: 10% على الطلبين، ناقص نص توصيلة وحدة. والملغي ما عليه نسبة
  time = Date.UTC(2026, 2, 10, 9);
  await deliver(1);
  await deliver(2);
  const [cancelled] = ok(await order(1)).ids;
  ok(await buyer('POST', `/api/orders/${cancelled}/cancel`));
  let bills = ok(await shop('GET', '/api/merchant/invoices'));
  assert.deepEqual((({ orders, sales, commission, credit, amount }) => [orders, sales, commission, credit, amount])(bills.current), [2, 45000, 4500, 1000, 3500]);
  assert.equal(bills.invoices.length, 1, 'الشهر الحالي ما بينفوتر');
  // آخر ساعة من آذار بتوقيت UTC هي نيسان بالأردن
  time = Date.UTC(2026, 2, 31, 22);
  bills = ok(await shop('GET', '/api/merchant/invoices'));
  assert.equal(ok(await shop('GET', '/api/merchant/invoices')).invoices.length, 2, 'ما بتتكرر');
  const march = bills.invoices[0];
  assert.deepEqual([march.month, march.amount, march.lines.length], ['2026-03', 3500, 2]);
  assert.equal(bills.current.orders, 0);
  assert.equal(ok(await shop2('GET', '/api/merchant/invoices')).invoices.length, 0);
  assert.equal((await shop('POST', `/api/admin/invoices/${march.id}/paid`)).status, 403);
  ok(await admin('POST', `/api/admin/invoices/${march.id}/paid`));
  assert.equal((await admin('POST', `/api/admin/invoices/${march.id}/paid`)).status, 409);
  assert.ok(ok(await shop('GET', '/api/merchant/invoices')).invoices[0].paid_at);
});

test('إيقاف الحساب بيخفي المنتجات وبيمنع الدخول', async () => {
  const u = ok(await admin('GET', '/api/admin/overview')).users.find(u => u.phone === '0780000001');
  ok(await admin('POST', `/api/admin/users/${u.id}/block`));
  assert.equal(ok(await buyer('GET', '/api/products')).products.length, 0);
  assert.equal((await shop('GET', '/api/merchant/orders')).status, 401);
  ok(await admin('POST', `/api/admin/users/${u.id}/activate`));
});

test('تطبيق التليفون بيدخل برمز بدل الكوكي', async () => {
  const headers = { origin: 'capacitor://localhost', 'x-app': 'customer', 'content-type': 'application/json' };
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers, body: JSON.stringify({ role: 'customer', phone: '0791111111', password: '12345678' }) });
  assert.equal(r.headers.get('access-control-allow-origin'), 'capacitor://localhost');
  assert.equal(r.headers.get('set-cookie'), null);
  const { token } = await r.json();
  const me = async h => (await (await fetch(`${base}/api/me`, { headers: { ...headers, ...h } })).json()).user;
  assert.equal((await me({ authorization: `Bearer ${token}` })).phone, '0791111111');
  assert.equal(await me({ authorization: `Bearer ${token}`, 'x-app': 'admin' }), null);
  assert.equal((await fetch(`${base}/api/me`, { headers: { origin: 'https://evil.example' } })).headers.get('access-control-allow-origin'), null);
});

test('النسخ الاحتياطي سليم وبيحتفظ بآخر 7 أيام', async () => {
  for (let d = 1; d <= 9; d++) await backup(app.db, dir, Date.UTC(2026, 0, d));
  await backup(app.db, dir, Date.UTC(2026, 0, 9));
  const files = readdirSync(join(dir, 'backups')).sort();
  assert.deepEqual([files.length, files[0]], [7, 'souq-2026-01-03.db']);
  const copy = new DatabaseSync(join(dir, 'backups', files[6]), { readOnly: true });
  assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.ok(copy.prepare('SELECT COUNT(*) AS n FROM orders').get().n > 0);
  copy.close();
});

test('ملفات السيرفر محمية ومحاولات الدخول محدودة', async () => {
  for (const p of ['/..%2fserver.js', '/uploads/..%2fsouq.db', '/%zz']) assert.ok([400, 404].includes((await fetch(base + p)).status), p);
  const c = client('customer');
  let last;
  for (let i = 0; i < 9; i++) last = await c('POST', '/api/login', { role: 'customer', phone: '0791111112', password: 'wrongwrong' });
  assert.equal(last.status, 429);
});
