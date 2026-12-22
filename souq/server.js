import http from 'node:http';
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip as gzipCb } from 'node:zlib';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, transaction } from './db.js';
import {
  APP_NAME, CATEGORIES, CITIES, COMMISSION_FREE_MONTHS, COMMISSION_PERCENT, deliveryFee, FREE_DELIVERY_FROM, FREE_DELIVERY_SHOP_SHARE,
} from './config.js';

const scrypt = promisify(scryptCb), gzip = promisify(gzipCb);
const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), 'public');
const DAY = 86400e3;
const SESSION_MS = 60 * DAY;
const MAX_BODY = 4 * 1024 * 1024;
const PAGE = 24;
const ROLES = ['customer', 'merchant', 'captain', 'admin'];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

// عناوين تطبيقات آيفون وأندرويد (Capacitor)
const NATIVE_ORIGINS = ['capacitor://localhost', 'https://localhost'];
const UPLOAD = /^\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

// ---------- التحقق من المدخلات ----------
const LATIN = d => String(d).replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660);
function text(v, label, { min = 1, max = 200 } = {}) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min) fail(400, min > 1 ? `${label}: لازم ${min} أحرف على الأقل` : `${label}: هالخانة مطلوبة`);
  if (s.length > max) fail(400, `${label}: النص طويل كثير`);
  return s;
}
function oneOf(v, list, label) { return list.includes(v) ? v : fail(400, `${label}: اختار من القائمة`); }
function int(v, label, min, max) {
  return Number.isInteger(v) && v >= min && v <= max ? v : fail(400, `${label}: رقم غير صحيح`);
}
export function phone(v) {
  const p = LATIN(v ?? '').replace(/[\s-]/g, '').replace(/^(\+962|00962|962)0?/, '0');
  return /^07[789]\d{7}$/.test(p) ? p : fail(400, 'رقم التليفون لازم يكون أردني، مثل 0791234567');
}
const fold = s => s.toLowerCase().replace(/[\u064B-\u0652ـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

// ---------- كلمات السر ----------
export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(password, salt, 32)).toString('hex')}`;
}
async function checkPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(await scrypt(password, Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'));
}
const sha = s => createHash('sha256').update(s).digest('hex');

function imageType(buf) {
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// ---------- الفواتير ----------
const ammanMonth = ms => new Date(ms + 3 * 3600e3).toISOString().slice(0, 7); // توقيت الأردن UTC+3
function trialEnd(start) {
  const d = new Date(start), day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + COMMISSION_FREE_MONTHS);
  if (d.getUTCDate() !== day) d.setUTCDate(0); // 31 كانون الأول + شهرين = آخر شباط
  return d.getTime();
}

// ---------- مسار الطلب ----------
// new ← accepted ← ready ← assigned ← picked ← delivered
// وإذا الزبون رفض الاستلام: picked ← returning ← returned
const ACTIONS = {
  customer: {
    cancel: { from: ['new'], to: 'cancelled', restock: true },
  },
  merchant: {
    accept: { from: ['new'], to: 'accepted' },
    ready: { from: ['accepted'], to: 'ready' },
    reject: { from: ['new', 'accepted', 'ready'], to: 'cancelled', restock: true },
    received: { from: ['returning'], to: 'returned', restock: true },
    settle: { from: ['delivered'], to: 'delivered' },
  },
  captain: {
    claim: { from: ['ready'], to: 'assigned' },
    release: { from: ['assigned'], to: 'ready' },
    pickup: { from: ['assigned'], to: 'picked' },
    deliver: { from: ['picked'], to: 'delivered' },
    fail: { from: ['picked'], to: 'returning' },
  },
};

export async function createApp({ dataDir, admin, secureCookies = false, clock = Date.now }) {
  const db = openDb(dataDir);
  const stmts = new Map();
  const q = sql => stmts.get(sql) ?? (stmts.set(sql, db.prepare(sql)), stmts.get(sql));
  const one = (sql, ...a) => q(sql).get(...a);
  const all = (sql, ...a) => q(sql).all(...a);
  const run = (sql, ...a) => q(sql).run(...a);

  if (admin) {
    const p = phone(admin.phone);
    if (String(admin.password).length < 10) throw new Error('ADMIN_PASSWORD لازم تكون 10 أحرف على الأقل');
    run(`INSERT INTO users (role,name,phone,password,city,status,created_at) VALUES ('admin','الإدارة',?,?,?,'active',?)
         ON CONFLICT (phone, role) DO UPDATE SET password = excluded.password`, p, await hashPassword(admin.password), CITIES[0], Date.now());
  }

  // محلات اشتغلت قبل نظام النسبة: فترتها المجانية بتبلّش من هلأ
  run(`UPDATE shops SET trial_ends_at = ? WHERE trial_ends_at IS NULL AND owner_id IN (SELECT id FROM users WHERE status = 'active')`, trialEnd(clock()));

  // المبلغ اللي الكابتن بيسلّمه للمحل: كل اللي قبضه ناقص أجرته
  const HANDOVER = 'subtotal + customer_fee - fee';
  /** بيطلّع فاتورة لكل محل عن كل شهر خلص. الشهر الحالي ما بينفوتر */
  function issueInvoices() {
    transaction(db, () => {
      const current = ammanMonth(clock()), bills = new Map();
      for (const o of all(`SELECT id, shop_id, subtotal, commission, platform_share, delivered_at FROM orders WHERE status = 'delivered' AND invoice_id IS NULL`)) {
        const month = ammanMonth(o.delivered_at), key = `${o.shop_id}|${month}`;
        if (month >= current) continue;
        if (!bills.has(key)) bills.set(key, { shop: o.shop_id, month, ids: [], sales: 0, commission: 0, credit: 0 });
        const b = bills.get(key);
        b.ids.push(o.id);
        b.sales += o.subtotal;
        b.commission += o.commission;
        b.credit += o.platform_share;
      }
      for (const b of bills.values()) {
        const amount = b.commission - b.credit, now = clock();
        const { lastInsertRowid: id } = run('INSERT INTO invoices (shop_id,month,orders,sales,commission,credit,amount,created_at,paid_at) VALUES (?,?,?,?,?,?,?,?,?)',
          b.shop, b.month, b.ids.length, b.sales, b.commission, b.credit, amount, now, amount === 0 ? now : null);
        for (const o of b.ids) run('UPDATE orders SET invoice_id = ? WHERE id = ?', id, o);
      }
    });
  }
  issueInvoices();
  const invoiceTimer = setInterval(() => { try { issueInvoices(); } catch (e) { console.error(e); } }, 3600e3);
  invoiceTimer.unref();

  // ---------- الجلسات ----------
  const attempts = new Map();
  function startSession(ctx, user) {
    const token = randomBytes(32).toString('base64url');
    run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
    run('INSERT INTO sessions VALUES (?,?,?)', sha(token), user.id, Date.now() + SESSION_MS);
    // تطبيق التليفون بيحفظ الرمز عنده، والموقع بيستخدم كوكي ما بيقدر الجافاسكربت يقراها
    if (ctx.native) return token;
    setCookie(ctx, user.role, token, SESSION_MS / 1000);
  }
  function setCookie(ctx, role, value, age) {
    ctx.res.setHeader('Set-Cookie', `s_${role}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secureCookies ? '; Secure' : ''}`);
  }
  // كل تطبيق إله جلسة مستقلة، وبيعرّف عن حاله بترويسة x-app
  function token(ctx) {
    const role = ctx.req.headers['x-app'];
    if (!ROLES.includes(role)) return null;
    const bearer = (ctx.req.headers.authorization ?? '').match(/^Bearer ([\w-]+)$/);
    if (bearer) return { role, value: bearer[1] };
    const m = (ctx.req.headers.cookie ?? '').match(new RegExp(`(?:^|; )s_${role}=([\\w-]+)`));
    return m && { role, value: m[1] };
  }
  function currentUser(ctx) {
    const t = token(ctx);
    return t && one(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.role = ? AND u.status <> 'blocked'`, sha(t.value), Date.now(), t.role);
  }
  function need(ctx, role, { pendingOk = false } = {}) {
    const u = currentUser(ctx);
    if (!u) fail(401, 'سجّل دخولك أول');
    if (u.role !== role) fail(403, 'ما عندك صلاحية');
    if (u.status !== 'active' && !pendingOk) fail(403, 'حسابك لسا قيد المراجعة');
    return u;
  }
  const shopOf = u => one('SELECT * FROM shops WHERE owner_id = ?', u.id);
  const publicUser = u => ({ id: u.id, role: u.role, name: u.name, phone: u.phone, city: u.city, status: u.status, shop: u.role === 'merchant' ? shopOf(u) : undefined });

  // ---------- المنتجات ----------
  const CARD = `SELECT p.id, p.name, p.about, p.category, p.price, p.old_price, p.image, p.try_image, p.try_anchor, p.active, p.shop_id,
      s.name AS shop, s.city, (SELECT COALESCE(SUM(stock),0) FROM variants WHERE product_id = p.id) AS stock
    FROM products p JOIN shops s ON s.id = p.shop_id JOIN users u ON u.id = s.owner_id`;
  const LIVE = `p.active = 1 AND u.status = 'active'`;
  const variantsOf = id => all('SELECT id, size, color, stock FROM variants WHERE product_id = ? ORDER BY id', id);

  function productInput(b) {
    const price = int(b.price, 'السعر', 50, 10_000_000);
    const old = b.old_price == null ? null : int(b.old_price, 'السعر قبل الخصم', 50, 10_000_000);
    if (old !== null && old <= price) fail(400, 'السعر قبل الخصم لازم يكون أعلى من السعر الحالي');
    if (typeof b.image !== 'string' || !UPLOAD.test(b.image)) fail(400, 'حط صورة للمنتج');
    let tryImage = null, tryAnchor = null;
    if (b.try_image != null) {
      if (typeof b.try_image !== 'string' || !UPLOAD.test(b.try_image)) fail(400, 'صورة تجربة اللبس غير صالحة');
      const a = b.try_anchor;
      if (!Array.isArray(a) || a.length !== 4 || !a.every(n => typeof n === 'number' && n >= 0 && n <= 1) || a[2] - a[0] < 0.1) fail(400, 'حدّد مكان الكتفين على الصورة');
      tryImage = b.try_image;
      tryAnchor = JSON.stringify(a);
    }
    if (!Array.isArray(b.variants) || !b.variants.length || b.variants.length > 60) fail(400, 'ضيف قياس أو كمية وحدة على الأقل');
    const seen = new Set();
    const variants = b.variants.map(v => {
      const r = {
        id: v?.id == null ? null : int(v.id, 'القياس', 1, Number.MAX_SAFE_INTEGER),
        size: text(v?.size ?? '', 'القياس', { min: 0, max: 20 }), color: text(v?.color ?? '', 'اللون', { min: 0, max: 30 }),
        stock: int(v?.stock, 'الكمية', 0, 100_000), was: Number.isInteger(v?.was) ? v.was : null,
      };
      const key = `${r.size}|${r.color}`;
      if (seen.has(key)) fail(400, 'في قياس ولون مكررين');
      seen.add(key);
      return r;
    });
    const name = text(b.name, 'اسم المنتج', { max: 120 });
    const about = text(b.about ?? '', 'الوصف', { min: 0, max: 2000 });
    return { name, about, category: oneOf(b.category, CATEGORIES, 'القسم'), price, old, image: b.image, tryImage, tryAnchor, active: b.active === false ? 0 : 1, variants };
  }

  // ---------- الطلبات ----------
  function quote(items, city) {
    if (!Array.isArray(items) || !items.length || items.length > 50) fail(400, 'السلة فاضية');
    const groups = new Map(), problems = [], seen = new Set();
    for (const it of items) {
      const id = int(it?.variant, 'المنتج', 1, Number.MAX_SAFE_INTEGER), qty = int(it?.qty, 'الكمية', 1, 99);
      if (seen.has(id)) fail(400, 'في منتج مكرر بالسلة');
      seen.add(id);
      const v = one(`SELECT v.id AS variant, v.size, v.color, v.stock, p.id AS product, p.name, p.image, p.price, s.id AS shop_id, s.name AS shop, s.city, s.trial_ends_at
        FROM variants v JOIN products p ON p.id = v.product_id JOIN shops s ON s.id = p.shop_id JOIN users u ON u.id = s.owner_id
        WHERE v.id = ? AND ${LIVE}`, id);
      if (!v || v.stock < qty) { problems.push({ variant: id, available: v?.stock ?? 0 }); continue; }
      if (!groups.has(v.shop_id)) groups.set(v.shop_id, { shop_id: v.shop_id, shop: v.shop, city: v.city, trial_ends_at: v.trial_ends_at, items: [], subtotal: 0 });
      const g = groups.get(v.shop_id);
      const { trial_ends_at, ...item } = v;
      g.items.push({ ...item, qty });
      g.subtotal += v.price * qty;
    }
    const list = [...groups.values()];
    for (const g of list) {
      g.captain_fee = deliveryFee(g.city, city);
      const free = g.subtotal >= FREE_DELIVERY_FROM;
      g.fee = free ? 0 : g.captain_fee;
      g.to_free = free ? 0 : FREE_DELIVERY_FROM - g.subtotal;
      g.shop_share = free ? Math.round(g.captain_fee * FREE_DELIVERY_SHOP_SHARE) : 0;
      g.platform_share = free ? g.captain_fee - g.shop_share : 0;
      g.commission = g.trial_ends_at !== null && clock() >= g.trial_ends_at ? Math.round((g.subtotal * COMMISSION_PERCENT) / 100) : 0;
    }
    return { groups: list, problems, total: list.reduce((s, g) => s + g.subtotal + g.fee, 0) };
  }

  const ORDER = `SELECT o.*, s.name AS shop, s.city AS shop_city, s.address AS shop_address, m.phone AS shop_phone,
      c.name AS captain, c.phone AS captain_phone
    FROM orders o JOIN shops s ON s.id = o.shop_id JOIN users m ON m.id = s.owner_id LEFT JOIN users c ON c.id = o.captain_id`;
  const withItems = rows => rows.map(o => ({ ...o, items: all('SELECT name, image, size, color, price, qty FROM order_items WHERE order_id = ?', o.id) }));

  function act(user, orderId, action) {
    const rule = Object.hasOwn(ACTIONS[user.role] ?? {}, action) ? ACTIONS[user.role][action] : fail(404, 'غير موجود');
    return transaction(db, () => {
      const o = one('SELECT o.*, s.city AS shop_city, s.owner_id FROM orders o JOIN shops s ON s.id = o.shop_id WHERE o.id = ?', orderId);
      const mine = o && (user.role === 'customer' ? o.customer_id === user.id
        : user.role === 'merchant' ? o.owner_id === user.id
        : action === 'claim' ? o.shop_city === user.city : o.captain_id === user.id);
      if (!mine) fail(404, 'الطلب مش موجود');
      if (!rule.from.includes(o.status) || (action === 'settle' && o.settled)) {
        fail(409, action === 'claim' ? 'سبقك كابتن ثاني على هالطلب' : 'حالة الطلب تغيّرت، حدّث الصفحة');
      }
      const captain = action === 'claim' ? user.id : action === 'release' ? null : o.captain_id;
      run('UPDATE orders SET status = ?, captain_id = ?, settled = ?, updated_at = ?, delivered_at = ? WHERE id = ?',
        rule.to, captain, action === 'settle' ? 1 : o.settled, clock(), action === 'deliver' ? clock() : o.delivered_at, o.id);
      if (rule.restock) {
        run(`UPDATE variants SET stock = stock + (SELECT i.qty FROM order_items i WHERE i.order_id = ?1 AND i.variant_id = variants.id)
          WHERE id IN (SELECT variant_id FROM order_items WHERE order_id = ?1)`, o.id);
      }
      run('INSERT INTO order_events (order_id,user_id,action,at) VALUES (?,?,?,?)', o.id, user.id, action, clock());
      return { ok: true, status: rule.to };
    });
  }

  // ---------- المسارات ----------
  const routes = {
    'GET /api/config': () => ({ name: APP_NAME, cities: CITIES, categories: CATEGORIES, freeDeliveryFrom: FREE_DELIVERY_FROM, commissionPercent: COMMISSION_PERCENT, commissionFreeMonths: COMMISSION_FREE_MONTHS }),

    'POST /api/register': async ctx => {
      const b = ctx.body;
      const role = oneOf(b.role, ['customer', 'merchant', 'captain'], 'نوع الحساب');
      const name = text(b.name, 'الاسم', { max: 80 }), ph = phone(b.phone), city = oneOf(b.city, CITIES, 'المحافظة');
      const password = text(b.password, 'كلمة السر', { min: 8, max: 128 });
      const shop = role === 'merchant' && { name: text(b.shop, 'اسم المحل', { max: 80 }), address: text(b.address, 'عنوان المحل') };
      const hash = await hashPassword(password);
      const user = transaction(db, () => {
        if (one('SELECT 1 FROM users WHERE phone = ? AND role = ?', ph, role)) fail(409, 'هالرقم مسجّل من قبل، جرّب تسجيل الدخول');
        const { lastInsertRowid: id } = run('INSERT INTO users (role,name,phone,password,city,status,created_at) VALUES (?,?,?,?,?,?,?)',
          role, name, ph, hash, city, role === 'customer' ? 'active' : 'pending', Date.now());
        if (shop) run('INSERT INTO shops (owner_id,name,city,address) VALUES (?,?,?,?)', id, shop.name, city, shop.address);
        return one('SELECT * FROM users WHERE id = ?', id);
      });
      return { user: publicUser(user), token: startSession(ctx, user) };
    },
    'POST /api/login': async ctx => {
      const role = oneOf(ctx.body.role, ROLES, 'نوع الحساب'), ph = phone(ctx.body.phone);
      const key = `${role}:${ph}`, now = Date.now();
      for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
      const a = attempts.get(key) ?? { n: 0, until: now + 15 * 60e3 };
      if (a.n >= 8) fail(429, 'محاولات كثيرة، جرّب بعد ربع ساعة');
      a.n++;
      attempts.set(key, a);
      const user = one('SELECT * FROM users WHERE phone = ? AND role = ?', ph, role);
      if (!user || !(await checkPassword(String(ctx.body.password ?? '').trim(), user.password))) fail(401, 'الرقم أو كلمة السر غلط');
      if (user.status === 'blocked') fail(403, 'هالحساب موقوف، تواصل مع الإدارة');
      attempts.delete(key);
      return { user: publicUser(user), token: startSession(ctx, user) };
    },
    'POST /api/logout': ctx => {
      const t = token(ctx);
      if (t) { run('DELETE FROM sessions WHERE token_hash = ?', sha(t.value)); setCookie(ctx, t.role, '', 0); }
      return { ok: true };
    },
    'GET /api/me': ctx => { const u = currentUser(ctx); return { user: u ? publicUser(u) : null }; },

    'GET /api/products': ctx => {
      const p = ctx.query, where = [LIVE], args = [];
      for (const word of fold(p.get('q') ?? '').split(/\s+/).filter(Boolean).slice(0, 6)) {
        where.push(`p.search LIKE ? ESCAPE '\\'`);
        args.push(`%${word.replace(/[\\%_]/g, '\\$&')}%`);
      }
      if (p.get('category')) { where.push('p.category = ?'); args.push(p.get('category')); }
      if (p.get('city')) { where.push('s.city = ?'); args.push(p.get('city')); }
      if (p.get('shop')) { where.push('s.id = ?'); args.push(Number(p.get('shop')) || 0); }
      if (p.get('tryon')) where.push('p.try_image IS NOT NULL');
      if (p.get('sale')) where.push('p.old_price IS NOT NULL');
      const sort = { cheap: 'p.price, p.id', expensive: 'p.price DESC, p.id' }[p.get('sort')] ?? 'p.id DESC';
      const page = Math.min(Math.max(Number.parseInt(p.get('page') ?? '0', 10) || 0, 0), 10_000);
      const rows = all(`${CARD} WHERE ${where.join(' AND ')} ORDER BY stock = 0, ${sort} LIMIT ${PAGE + 1} OFFSET ?`, ...args, page * PAGE);
      return { products: rows.slice(0, PAGE), more: rows.length > PAGE };
    },
    'GET /api/products/:id': ctx => {
      const p = one(`${CARD} WHERE p.id = ? AND ${LIVE}`, ctx.id) ?? fail(404, 'المنتج مش متوفر');
      return { ...p, variants: variantsOf(p.id) };
    },
    'GET /api/shops/:id': ctx => one(`SELECT s.id, s.name, s.city, s.address, s.about FROM shops s JOIN users u ON u.id = s.owner_id
      WHERE s.id = ? AND u.status = 'active'`, ctx.id) ?? fail(404, 'المحل مش موجود'),

    'POST /api/quote': ctx => {
      const r = quote(ctx.body.items, oneOf(ctx.body.city, CITIES, 'المحافظة'));
      // حسابات المنصة مع المحل ما بتطلع للزبون
      return { ...r, groups: r.groups.map(({ shop_id, shop, city, items, subtotal, fee, to_free }) => ({ shop_id, shop, city, items, subtotal, fee, to_free })) };
    },
    'POST /api/orders': ctx => {
      const u = need(ctx, 'customer'), b = ctx.body;
      const d = {
        name: text(b.name, 'الاسم', { max: 80 }), phone: phone(b.phone), city: oneOf(b.city, CITIES, 'المحافظة'),
        area: text(b.area, 'المنطقة', { max: 80 }), address: text(b.address, 'العنوان', { max: 300 }), note: text(b.note ?? '', 'الملاحظات', { min: 0, max: 300 }),
      };
      return transaction(db, () => {
        const r = quote(b.items, d.city);
        if (r.problems.length) fail(409, 'في منتجات خلصت أو كميتها قلّت، راجع السلة');
        if (r.total !== b.total) fail(409, 'الأسعار تغيّرت، راجع المجموع قبل ما تأكد');
        const now = clock();
        // كل محل بينعمله طلب مستقل لأن كل واحد إله توصيلة
        const ids = r.groups.map(g => {
          const { lastInsertRowid: id } = run(`INSERT INTO orders (customer_id,shop_id,status,subtotal,fee,customer_fee,shop_share,platform_share,commission,name,phone,city,area,address,note,created_at,updated_at)
            VALUES (?,?,'new',?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, u.id, g.shop_id, g.subtotal, g.captain_fee, g.fee, g.shop_share, g.platform_share, g.commission, d.name, d.phone, d.city, d.area, d.address, d.note, now, now);
          for (const i of g.items) {
            run('INSERT INTO order_items (order_id,variant_id,name,image,size,color,price,qty) VALUES (?,?,?,?,?,?,?,?)', id, i.variant, i.name, i.image, i.size, i.color, i.price, i.qty);
            run('UPDATE variants SET stock = stock - ? WHERE id = ?', i.qty, i.variant);
          }
          return id;
        });
        return { ids };
      });
    },
    'GET /api/orders': ctx => withItems(all(`${ORDER} WHERE o.customer_id = ? ORDER BY o.id DESC LIMIT 100`, need(ctx, 'customer').id))
      .map(({ customer_id, captain_id, settled, shop_address, fee, shop_share, platform_share, commission, invoice_id, ...o }) => o),
    'POST /api/orders/:id/:action': ctx => act(need(ctx, 'customer'), ctx.id, ctx.action),

    'GET /api/merchant/products': ctx => all(`${CARD} WHERE u.id = ? ORDER BY p.id DESC`, need(ctx, 'merchant', { pendingOk: true }).id)
      .map(p => ({ ...p, variants: variantsOf(p.id) })),
    'POST /api/merchant/products': ctx => saveProduct(ctx, null),
    'PUT /api/merchant/products/:id': ctx => saveProduct(ctx, ctx.id),
    'POST /api/merchant/image': async ctx => {
      need(ctx, 'merchant', { pendingOk: true });
      const buf = Buffer.from(String(ctx.body.data ?? ''), 'base64');
      const ext = imageType(buf) ?? fail(400, 'الصورة لازم تكون JPG أو PNG أو WebP');
      const file = `${randomBytes(16).toString('hex')}.${ext}`;
      await writeFile(join(dataDir, 'uploads', file), buf);
      return { image: `/uploads/${file}` };
    },
    'PUT /api/merchant/shop': ctx => {
      const u = need(ctx, 'merchant', { pendingOk: true }), b = ctx.body;
      const name = text(b.name, 'اسم المحل', { max: 80 });
      run('UPDATE shops SET name = ?, city = ?, address = ?, about = ? WHERE owner_id = ?', name, oneOf(b.city, CITIES, 'المحافظة'),
        text(b.address, 'العنوان'), text(b.about ?? '', 'نبذة', { min: 0, max: 500 }), u.id);
      return shopOf(u);
    },
    'GET /api/merchant/orders': ctx => {
      const shop = shopOf(need(ctx, 'merchant', { pendingOk: true }));
      const sum = one(`SELECT COALESCE(SUM(subtotal),0) AS sales, COALESCE(SUM(CASE WHEN settled = 0 THEN ${HANDOVER} END),0) AS due
        FROM orders WHERE shop_id = ? AND status = 'delivered'`, shop.id);
      const orders = withItems(all(`${ORDER} WHERE o.shop_id = ? ORDER BY o.id DESC LIMIT 200`, shop.id));
      return { ...sum, orders };
    },
    'POST /api/merchant/orders/:id/:action': ctx => act(need(ctx, 'merchant'), ctx.id, ctx.action),

    'GET /api/merchant/invoices': ctx => {
      const shop = shopOf(need(ctx, 'merchant', { pendingOk: true }));
      issueInvoices();
      const line = 'id, invoice_id, subtotal, commission, platform_share, shop_share, delivered_at';
      const open = all(`SELECT ${line} FROM orders WHERE shop_id = ? AND status = 'delivered' AND invoice_id IS NULL ORDER BY delivered_at`, shop.id);
      const add = k => open.reduce((s, o) => s + o[k], 0);
      return {
        trial_ends_at: shop.trial_ends_at,
        current: { orders: open.length, sales: add('subtotal'), commission: add('commission'), credit: add('platform_share'), amount: add('commission') - add('platform_share'), lines: open },
        invoices: all('SELECT * FROM invoices WHERE shop_id = ? ORDER BY month DESC LIMIT 24', shop.id)
          .map(i => ({ ...i, lines: all(`SELECT ${line} FROM orders WHERE invoice_id = ? ORDER BY delivered_at`, i.id) })),
      };
    },

    'GET /api/captain/orders': ctx => {
      const u = need(ctx, 'captain');
      // عنوان الزبون ورقمه ما بينكشفوا إلا بعد ما الكابتن يستلم الطلب
      const available = all(`SELECT o.id, o.status, o.subtotal, o.fee, o.customer_fee, o.city, o.area, s.name AS shop, s.city AS shop_city, s.address AS shop_address,
          (SELECT SUM(qty) FROM order_items WHERE order_id = o.id) AS pieces
        FROM orders o JOIN shops s ON s.id = o.shop_id WHERE o.status = 'ready' AND s.city = ? ORDER BY o.updated_at LIMIT 100`, u.city);
      const mine = withItems(all(`${ORDER} WHERE o.captain_id = ? AND o.status IN ('assigned','picked','returning') ORDER BY o.id`, u.id))
        .map(({ shop_share, platform_share, commission, invoice_id, ...o }) => o);
      const done = all(`${ORDER} WHERE o.captain_id = ? AND o.status IN ('delivered','returned') ORDER BY o.updated_at DESC LIMIT 100`, u.id)
        .map(({ id, status, settled, subtotal, fee, customer_fee, shop, city, area, updated_at }) => ({ id, status, settled, fee, handover: subtotal + customer_fee - fee, shop, city, area, updated_at }));
      const sum = one(`SELECT COALESCE(SUM(fee),0) AS earned, COUNT(*) AS trips, COALESCE(SUM(CASE WHEN settled = 0 THEN ${HANDOVER} END),0) AS due
        FROM orders WHERE captain_id = ? AND status = 'delivered'`, u.id);
      return { available, mine, done, ...sum };
    },
    'POST /api/captain/orders/:id/:action': ctx => act(need(ctx, 'captain'), ctx.id, ctx.action),

    'GET /api/admin/overview': ctx => {
      need(ctx, 'admin');
      return {
        users: all(`SELECT u.id, u.role, u.name, u.phone, u.city, u.status, u.created_at, s.name AS shop, s.address
          FROM users u LEFT JOIN shops s ON s.owner_id = u.id WHERE u.role <> 'admin' ORDER BY u.status <> 'pending', u.id DESC LIMIT 500`),
        orders: all(`${ORDER} ORDER BY o.id DESC LIMIT 100`),
        stats: one(`SELECT (SELECT COUNT(*) FROM shops) AS shops, (SELECT COUNT(*) FROM users WHERE role='captain') AS captains,
          (SELECT COUNT(*) FROM users WHERE role='customer') AS customers, (SELECT COUNT(*) FROM orders) AS orders,
          (SELECT COALESCE(SUM(subtotal),0) FROM orders WHERE status='delivered') AS sales,
          (SELECT COALESCE(SUM(commission - platform_share),0) FROM orders WHERE status='delivered') AS profit`),
      };
    },
    'GET /api/admin/invoices': ctx => {
      need(ctx, 'admin');
      issueInvoices();
      return all(`SELECT i.*, s.name AS shop, u.phone FROM invoices i JOIN shops s ON s.id = i.shop_id JOIN users u ON u.id = s.owner_id
        ORDER BY i.paid_at IS NOT NULL, i.month DESC, s.name LIMIT 500`);
    },
    'POST /api/admin/invoices/:id/:action': ctx => {
      need(ctx, 'admin');
      const paid = { paid: clock(), unpaid: null }[ctx.action];
      if (paid === undefined) fail(404, 'غير موجود');
      const r = run('UPDATE invoices SET paid_at = ? WHERE id = ? AND amount <> 0 AND (paid_at IS NULL) = ?', paid, ctx.id, paid ? 1 : 0);
      return r.changes ? { ok: true } : fail(409, 'حالة الفاتورة تغيّرت، حدّث الصفحة');
    },
    'POST /api/admin/users/:id/:action': ctx => {
      need(ctx, 'admin');
      const status = { activate: 'active', block: 'blocked' }[ctx.action] ?? fail(404, 'غير موجود');
      const r = run(`UPDATE users SET status = ? WHERE id = ? AND role <> 'admin'`, status, ctx.id);
      if (status === 'active') run('UPDATE shops SET trial_ends_at = ? WHERE owner_id = ? AND trial_ends_at IS NULL', trialEnd(clock()), ctx.id);
      return r.changes ? { ok: true, status } : fail(404, 'الحساب مش موجود');
    },
  };

  function saveProduct(ctx, id) {
    const u = need(ctx, 'merchant', { pendingOk: true }), shop = shopOf(u), p = productInput(ctx.body);
    const search = fold(`${p.name} ${p.about} ${p.category}`);
    return transaction(db, () => {
      if (id) {
        const r = run('UPDATE products SET name=?, about=?, category=?, price=?, old_price=?, image=?, try_image=?, try_anchor=?, active=?, search=? WHERE id=? AND shop_id=?',
          p.name, p.about, p.category, p.price, p.old, p.image, p.tryImage, p.tryAnchor, p.active, search, id, shop.id);
        if (!r.changes) fail(404, 'المنتج مش موجود');
      } else {
        id = run('INSERT INTO products (shop_id,name,about,category,price,old_price,image,try_image,try_anchor,active,search,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
          shop.id, p.name, p.about, p.category, p.price, p.old, p.image, p.tryImage, p.tryAnchor, p.active, search, Date.now()).lastInsertRowid;
      }
      const existing = new Map(variantsOf(id).map(v => [v.id, v]));
      for (const v of p.variants) {
        const cur = v.id && existing.get(v.id);
        if (cur) {
          // نطبّق فرق الكمية حتى ما نمسح بيعة صارت والتاجر فاتح صفحة التعديل
          const stock = v.was === null ? v.stock : Math.max(0, cur.stock + v.stock - v.was);
          run('UPDATE variants SET size=?, color=?, stock=? WHERE id=?', v.size, v.color, stock, v.id);
          existing.delete(v.id);
        } else run('INSERT INTO variants (product_id,size,color,stock) VALUES (?,?,?,?)', id, v.size, v.color, v.stock);
      }
      for (const old of existing.keys()) run('DELETE FROM variants WHERE id = ?', old);
      return { id };
    });
  }

  const compiled = Object.entries(routes).map(([key, handler]) => {
    const [method, path] = key.split(' ');
    return { method, handler, re: new RegExp(`^${path.replace(':id', '(?<id>\\d{1,15})').replace(':action', '(?<action>[a-z]+)')}$`) };
  });

  async function readBody(req) {
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) fail(415, 'JSON فقط');
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      if ((size += c.length) > MAX_BODY) fail(413, 'الملف كبير كثير');
      chunks.push(c);
    }
    try {
      const b = JSON.parse(Buffer.concat(chunks).toString() || '{}');
      if (b && typeof b === 'object' && !Array.isArray(b)) return b;
    } catch { /* نفس الخطأ تحت */ }
    fail(400, 'طلب غير صالح');
  }

  const zipped = new Map(); // الملفات ما بتتغير والسيرفر شغّال، فبنضغطها مرة وحدة
  async function serveFile(req, res, path) {
    if (path === '/') { res.writeHead(302, { Location: '/app/' }).end(); return; }
    if (/^\/(app|merchant|captain|admin)$/.test(path)) { res.writeHead(302, { Location: `${path}/` }).end(); return; }
    const upload = path.startsWith('/uploads/');
    const root = upload ? join(dataDir, 'uploads') : PUBLIC;
    const file = normalize(join(root, upload ? path.slice(9) : path.endsWith('/') ? `${path}index.html` : path));
    if (!file.startsWith(root + sep)) fail(404, 'غير موجود');
    const data = await readFile(file).catch(() => fail(404, 'غير موجود'));
    const zip = /\.(html|js|mjs|css|wasm|svg|webmanifest)$/.test(file) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
    if (zip && !zipped.has(file)) zipped.set(file, await gzip(data));
    res.writeHead(200, {
      ...(zip && { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }),
      'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': upload || /\.(woff2|wasm|task)$/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : zip ? zipped.get(file) : data);
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
    const native = NATIVE_ORIGINS.includes(req.headers.origin);
    if (native) {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { 'Access-Control-Allow-Headers': 'content-type, x-app, authorization', 'Access-Control-Allow-Methods': 'GET, POST, PUT', 'Access-Control-Max-Age': '86400' });
        return res.end();
      }
    }
    try {
      const url = new URL(req.url, 'http://x');
      const path = decodeURIComponent(url.pathname);
      if (!path.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') fail(405, 'غير مسموح');
        return await serveFile(req, res, path);
      }
      let m;
      const route = compiled.find(r => r.method === req.method && (m = path.match(r.re))) ?? fail(404, 'غير موجود');
      const ctx = { req, res, native, query: url.searchParams, id: m.groups?.id && Number(m.groups.id), action: m.groups?.action };
      ctx.body = req.method === 'GET' ? {} : await readBody(req);
      const out = await route.handler(ctx);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(out));
    } catch (err) {
      const status = err.status ?? (err instanceof URIError ? 400 : 500);
      if (status === 500) console.error(err);
      if (res.headersSent) return res.destroy();
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...(status === 413 && { Connection: 'close' }) });
      res.end(JSON.stringify({ error: status === 500 ? 'صار خطأ عنا، جرّب كمان مرة' : err.message }));
    }
  });
  server.on('close', () => { clearInterval(invoiceTimer); db.close(); });
  return { server, db };
}

/** نسخة كاملة وسليمة من قاعدة البيانات لكل يوم، وبنحتفظ بآخر 7 */
export async function backup(db, dataDir, now = Date.now()) {
  const dir = join(dataDir, 'backups'), file = join(dir, `souq-${new Date(now).toISOString().slice(0, 10)}.db`), temp = `${file}.tmp`;
  await mkdir(dir, { recursive: true });
  await rm(temp, { force: true });
  db.prepare('VACUUM INTO ?').run(temp);
  await rename(temp, file);
  const old = (await readdir(dir)).filter(f => /^souq-[\d-]+\.db$/.test(f)).sort().slice(0, -7);
  await Promise.all(old.map(f => rm(join(dir, f))));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { PORT = 3000, DATA_DIR = 'data', ADMIN_PHONE, ADMIN_PASSWORD, NODE_ENV } = process.env;
  const dataDir = resolve(DATA_DIR);
  const { server, db } = await createApp({
    dataDir,
    admin: ADMIN_PHONE && ADMIN_PASSWORD ? { phone: ADMIN_PHONE, password: ADMIN_PASSWORD } : null,
    secureCookies: NODE_ENV === 'production',
  });
  server.listen(PORT, () => console.log(`${APP_NAME}: http://localhost:${PORT}`));

  const save = () => backup(db, dataDir).catch(e => console.error('النسخ الاحتياطي فشل', e));
  await save();
  setInterval(save, DAY / 4).unref();
  // الاستضافة بتبعت SIGTERM قبل كل تحديث: منخلّص الطلبات المفتوحة ومنسكّر قاعدة البيانات
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { server.close(() => process.exit(0)); server.closeIdleConnections(); setTimeout(() => process.exit(0), 10_000).unref(); });
}
