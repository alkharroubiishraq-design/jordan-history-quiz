import { accountPanel, api, authView, empty, field, fils, go, html, itemRows, money, options, pendingView, render, src, start, state, statusTag, sumRow, tel, toast, when } from '/assets/shared.js';
import { openStudio } from '/merchant/studio.js';

let draft = null, newOrders = 0;
const need = view => async arg => {
  if (!state.user) return authView();
  state.user = (await api('GET', 'me')).user;
  if (!state.user) return authView();
  return html`<div class="stack">${state.user.status === 'active' ? '' : pendingView()}${await view(arg)}</div>`;
};
const btn = (act, id, label, cls = '') => html`<button class="btn ${cls}" data-act="do" data-do="${act}" data-id="${id}">${label}</button>`;
const ACTIONS = {
  new: id => html`${btn('accept', id, 'قبول الطلب')}${btn('reject', id, 'رفض', 'plain')}`,
  accepted: id => html`${btn('ready', id, 'جاهز للكابتن')}${btn('reject', id, 'إلغاء', 'plain')}`,
  ready: id => btn('reject', id, 'إلغاء', 'plain'),
  returning: id => btn('received', id, 'رجعت البضاعة عندي'),
};

const orders = need(async () => {
  const r = await api('GET', 'merchant/orders');
  newOrders = r.orders.filter(o => o.status === 'new').length;
  return html`<h1>الطلبات</h1><div class="figures"><div><span class="soft">مبيعاتك</span><b>${money(r.sales)}</b></div><div><span class="soft">إلك مع الكباتن</span><b>${money(r.due)}</b></div></div>
    ${r.orders.length ? r.orders.map(o => html`<section class="panel stack"><div class="row between"><div><h2>طلب <span class="num">${o.id}</span></h2><span class="soft small">${o.name}، ${o.city}، ${when(o.created_at)}</span></div>${statusTag(o.status)}</div>
      ${itemRows(o.items)}${sumRow('ثمن البضاعة', o.subtotal, 'total')}${o.shop_share ? sumRow('حصتك من التوصيل المجاني', -o.shop_share) : ''}${o.commission ? sumRow(`نسبة سوقنا ${state.config.commissionPercent}%`, -o.commission) : ''}
      ${o.captain && !['delivered', 'returned'].includes(o.status) ? html`<div class="row between"><span>الكابتن: ${o.captain}</span>${tel(o.captain_phone)}</div>` : ''}
      ${o.status === 'delivered' ? o.settled ? html`<p class="soft">استلمت المبلغ.</p>` : html`<div class="row between"><span>مع الكابتن ${o.captain}: <b>${money(o.subtotal + o.customer_fee - o.fee)}</b>${o.fee > o.customer_fee ? html`<br><span class="soft small">بعد ما أخذ أجرة التوصيل المجاني ${money(o.fee)}</span>` : ''}</span>${btn('settle', o.id, 'استلمت المبلغ', 'alt')}</div>` : ''}
      ${ACTIONS[o.status] ? html`<div class="row">${ACTIONS[o.status](o.id)}</div>` : ''}</section>`) : empty('ما في طلبات لسا', 'ارفع بضاعتك، وأول طلب رح يظهر هون.', html`<a class="btn" href="#/edit">ضيف منتج</a>`)}`;
});

const monthName = m => new Date(`${m}-15T00:00:00Z`).toLocaleDateString('ar-JO-u-nu-latn', { month: 'long', year: 'numeric' });
const bill = b => html`${sumRow(`مبيعات (عدد الطلبات ${b.orders})`, b.sales)}${sumRow('نسبة سوقنا', b.commission)}${b.credit ? sumRow('حصة سوقنا من التوصيل المجاني', -b.credit) : ''}
  ${b.amount < 0 ? sumRow('إلك على سوقنا', -b.amount, 'total') : sumRow('المطلوب منك', b.amount, 'total')}
  ${b.lines.length ? html`<details><summary>تفاصيل الطلبات</summary><div class="stack" style="margin-top:10px">${b.lines.map(o => html`<div class="sum small"><span>طلب <span class="num">${o.id}</span>، ${when(o.delivered_at)}</span><span>${money(o.subtotal)}، النسبة ${money(o.commission)}</span></div>`)}</div></details>` : ''}`;
const invoices = need(async () => {
  const r = await api('GET', 'merchant/invoices'), c = state.config, date = r.trial_ends_at && new Date(r.trial_ends_at).toLocaleDateString('ar-JO-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
  return html`<h1>الفواتير</h1><p class="note">${!r.trial_ends_at ? `محلك معفي من النسبة بعد تفعيل حسابك (عدد الشهور: ${c.commissionFreeMonths})، وبعدها ${c.commissionPercent}% من ثمن كل طلب بيتسلّم.`
      : r.trial_ends_at > Date.now() ? `محلك معفي من النسبة لحد ${date}. بعدها النسبة ${c.commissionPercent}% من ثمن كل طلب بيتسلّم.` : `النسبة ${c.commissionPercent}% من ثمن كل طلب بيتسلّم.`}
      التوصيل مجاني للزبون من ${money(c.freeDeliveryFrom)}، وتكلفته بالنص بينك وبين سوقنا.</p>
    <section class="panel stack"><h2>هالشهر لحد هلأ</h2>${bill(r.current)}<p class="soft small">الفاتورة بتطلع أول الشهر الجاي.</p></section>
    ${r.invoices.map(i => html`<section class="panel stack"><div class="row between"><h2>${monthName(i.month)}</h2><span class="status ${i.paid_at ? 'good' : 'hot'}">${i.amount === 0 ? 'ما عليها إشي' : i.paid_at ? 'مدفوعة' : i.amount < 0 ? 'رصيد إلك' : 'بانتظار الدفع'}</span></div>${bill(i)}</section>`)}`;
});

const products = need(async () => {
  const list = await api('GET', 'merchant/products');
  return html`<div class="row between"><h1>بضاعتي</h1><a class="btn" href="#/edit">ضيف منتج</a></div>
    ${list.length ? list.map(p => html`<a class="panel item" href="#/edit/${p.id}"><img src="${src(p.image)}" alt=""><div><h3>${p.name}</h3><span class="soft small">${p.category}${p.try_image ? '، بتتجرّب بالكاميرا' : ''}</span><div>${money(p.price)}</div></div>
      <span class="status ${p.active && p.stock ? 'good' : ''}">${!p.active ? 'مخفي' : p.stock ? html`<span class="num">${p.stock}</span> قطعة` : 'خلصت'}</span></a>`) : empty('محلك لسا فاضي', 'صوّر أول قطعة وحط سعرها، بتاخذ دقيقة.')}`;
});

const blank = () => ({ id: null, name: '', about: '', category: state.config.categories[0], price: '', old_price: '', image: null, try_image: null, try_anchor: null, active: true, variants: [{ size: '', color: '', stock: 1 }] });
const edit = need(async arg => {
  const id = Number(arg) || null;
  draft = blank();
  if (id) {
    const p = (await api('GET', 'merchant/products')).find(p => p.id === id);
    if (!p) return empty('المنتج مش موجود', 'يمكن انحذف.');
    draft = { ...p, price: p.price / 1000, old_price: p.old_price ? p.old_price / 1000 : '', active: !!p.active, try_anchor: JSON.parse(p.try_anchor), variants: p.variants.map(v => ({ ...v, was: v.stock })) };
  }
  return editView();
});
const variantRow = (v, i) => html`<div class="variant f"><input data-v="${i}" data-k="size" value="${v.size}" placeholder="القياس" aria-label="القياس"><input data-v="${i}" data-k="color" value="${v.color}" placeholder="اللون" aria-label="اللون">
  <input data-v="${i}" data-k="stock" value="${v.stock}" type="number" min="0" inputmode="numeric" aria-label="الكمية"><button type="button" data-act="dropVariant" data-i="${i}" aria-label="حذف السطر">×</button></div>`;
const tryPart = () => (draft.try_image ? html`<p class="small">اسحب الدائرتين وحطهم على كتاف القطعة بالضبط.</p><div class="anchor"><img src="${src(draft.try_image)}" alt="القطعة بدون خلفية" draggable="false">
    ${[0, 2].map(i => html`<button type="button" data-anchor="${i}" style="left:${draft.try_anchor[i] * 100}%;top:${draft.try_anchor[i + 1] * 100}%" aria-label="كتف، حرّكه بالسحب أو بالأسهم"></button>`)}</div>
    <button type="button" class="link" data-act="dropTry">شيل صورة التجربة</button>`
  : html`<p class="small soft">اختار صورة المنتج فوق، وعلّم على «خلّي الزبون يجرّبها بالكاميرا».</p>`);
const editView = () => html`<h1>${draft.id ? 'تعديل المنتج' : 'منتج جديد'}</h1><form data-form="product">
  <label class="photo"><span>صوّر القطعة أو اختار صورة، وإحنا منرتّبها</span>${draft.image ? html`<img src="${src(draft.image)}" alt="">` : ''}<input type="file" accept="image/*" id="image"></label>
  ${field('اسم المنتج', 'name', 'required maxlength="120"', draft.name)}
  <label class="f">القسم<select name="category">${options(state.config.categories, draft.category)}</select></label>
  <div class="two">${field('السعر بالدينار', 'price', 'required inputmode="decimal"', draft.price)}${field('قبل الخصم (اختياري)', 'old_price', 'inputmode="decimal"', draft.old_price)}</div>
  <fieldset style="border:0;padding:0;margin:0" class="stack"><legend><h3>القياسات والألوان والكميات</h3></legend><div class="stack" id="variants">${draft.variants.map(variantRow)}</div><button type="button" class="link" data-act="addVariant" style="justify-self:start">+ قياس أو لون ثاني</button></fieldset>
  <label class="f">الوصف<textarea name="about" rows="4" maxlength="2000">${draft.about}</textarea></label>
  <section class="panel stack"><h3>تجربة اللبس بالكاميرا (للبلايز والفساتين)</h3><div class="stack" id="try">${tryPart()}</div></section>
  <label class="row"><input type="checkbox" name="active" ${draft.active ? 'checked' : ''} style="width:22px;height:22px"> ظاهر للزبائن</label>
  <p class="err" role="alert"></p><button class="btn wide">حفظ المنتج</button></form>`;
const drawVariants = () => { document.querySelector('#variants').innerHTML = html`${draft.variants.map(variantRow)}`; };
const drawTry = () => { document.querySelector('#try').innerHTML = html`${tryPart()}`; };

start({
  intro: c => `اعرض بضاعة محلك لكل الأردن، والكابتن بيوصّلها. التسجيل مجاني، وفي فترة أولى بدون نسبة (عدد الشهور: ${c.commissionFreeMonths})، وبعدها ${c.commissionPercent}% من كل طلب بيتسلّم. التوصيل المجاني للطلبات الكبيرة تكلفته بالنص بينا.`,
  tabs: () => [['', 'الطلبات', 'list', newOrders], ['products', 'بضاعتي', 'shirt'], ['invoices', 'الفواتير', 'cash'], ['shop', 'محلي', 'home']],
  poll: [''],
  routes: {
    '': orders, products, edit, invoices,
    shop: need(async () => {
      const s = state.user.shop;
      return html`<h1>محلي</h1><form data-form="shop">${field('اسم المحل', 'name', 'required', s.name)}<label class="f">المحافظة<select name="city">${options(state.config.cities, s.city)}</select></label>
        ${field('العنوان بالتفصيل', 'address', 'required', s.address)}<label class="f">نبذة عن المحل<textarea name="about" rows="3" maxlength="500">${s.about}</textarea></label><p class="err" role="alert"></p><button class="btn">حفظ</button></form>${accountPanel()}`;
    }),
  },
  actions: {
    async do(d) {
      if (d.do === 'reject' && !confirm('متأكد؟ رح ينلغى الطلب عند الزبون.')) return;
      if (d.do === 'settle' && !confirm('استلمت المبلغ كامل من الكابتن؟')) return;
      await api('POST', `merchant/orders/${d.id}/${d.do}`);
      toast({ accept: 'انقبل الطلب، جهّزه', ready: 'الكباتن شافوا الطلب', reject: 'انلغى الطلب', received: 'رجعت الكمية للمخزون', settle: 'تمام، انسجّل المبلغ' }[d.do]);
      await render({ quiet: true });
    },
    addVariant() { draft.variants.push({ size: '', color: draft.variants.at(-1)?.color ?? '', stock: 1 }); drawVariants(); },
    dropVariant(d) { if (draft.variants.length === 1) return toast('لازم يضل سطر واحد على الأقل'); draft.variants.splice(Number(d.i), 1); drawVariants(); },
    dropTry() { draft.try_image = draft.try_anchor = null; drawTry(); },
  },
  forms: {
    async product(d) {
      const { id, image, try_image, try_anchor } = draft;
      await api(id ? 'PUT' : 'POST', `merchant/products${id ? `/${id}` : ''}`, {
        ...d, active: d.active === 'on', image, try_image, try_anchor, price: fils(d.price), old_price: d.old_price.trim() ? fils(d.old_price) : null,
        variants: draft.variants.map(({ id, size, color, stock, was }) => ({ id, size, color, was, stock: stock === '' ? 0 : Number(stock) })),
      });
      toast('انحفظ المنتج');
      go('products');
    },
    async shop(d) { state.user.shop = await api('PUT', 'merchant/shop', d); toast('انحفظت بيانات المحل'); },
  },
});

document.addEventListener('input', e => { const { v, k } = e.target.dataset; if (v !== undefined && k) draft.variants[v][k] = e.target.value; });
document.addEventListener('change', async e => {
  const file = e.target.files?.[0], mine = draft;
  if (!file || e.target.id !== 'image') return;
  const label = e.target.closest('.photo');
  try {
    const shot = await openStudio(file);
    if (!shot) return;
    toast('عم نرفع الصورة…');
    const [main, piece] = await Promise.all([shot.image, shot.piece].map(data => data && api('POST', 'merchant/image', { data })));
    if (draft !== mine) return;
    draft.image = main.image;
    draft.try_image = piece ? piece.image : null;
    draft.try_anchor = piece ? [0.27, 0.08, 0.73, 0.08] : null;
    label.querySelector('img')?.remove();
    label.insertAdjacentHTML('beforeend', html`<img src="${src(main.image)}" alt="">`);
    drawTry();
    toast('الصورة جاهزة');
  } catch (err) { toast(err.message); } finally { e.target.value = ''; }
});

// تحديد مكان الكتفين على صورة التجربة
function moveAnchor(el, x, y) {
  const i = Number(el.dataset.anchor), a = draft.try_anchor, clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  a[i] = i === 0 ? clamp(x, 0, a[2] - 0.12) : clamp(x, a[0] + 0.12, 1);
  a[i + 1] = clamp(y, 0, 1);
  el.style.left = `${a[i] * 100}%`;
  el.style.top = `${a[i + 1] * 100}%`;
}
document.addEventListener('pointerdown', e => {
  const el = e.target.closest('[data-anchor]');
  if (!el) return;
  el.setPointerCapture(e.pointerId);
  el.onpointermove = m => { const b = el.parentElement.getBoundingClientRect(); moveAnchor(el, (m.clientX - b.left) / b.width, (m.clientY - b.top) / b.height); };
  el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; };
});
document.addEventListener('keydown', e => {
  const el = e.target.closest?.('[data-anchor]'), step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!el || !step) return;
  e.preventDefault();
  const i = Number(el.dataset.anchor);
  moveAnchor(el, draft.try_anchor[i] + step[0] / 100, draft.try_anchor[i + 1] + step[1] / 100);
});
