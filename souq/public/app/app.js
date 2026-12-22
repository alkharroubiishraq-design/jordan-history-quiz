import { accountPanel, api, authView, drawTabs, empty, field, go, html, icons, itemRows, money, options, render, src, start, state, statusTag, steps, store, sumRow, tel, toast, when } from '/assets/shared.js';

const cart = {
  get items() { return store.get('cart', []); },
  set items(v) { store.set('cart', v); drawTabs(); },
};
const filter = { q: '', category: '', sort: '', tryon: false };
const picked = { size: null, color: null };
let page = 0, product = null, quote = null;

const card = p => html`<a class="card" href="#/p/${p.id}"><div class="pic"><img loading="lazy" src="${src(p.image)}" alt="">
  ${p.old_price ? html`<span class="tag off num">خصم ${Math.round(100 - (p.price / p.old_price) * 100)}%</span>` : ''}
  ${p.stock ? p.try_image ? html`<span class="tag">${icons.camera}جرّبها عليك</span>` : '' : html`<span class="tag">خلصت الكمية</span>`}</div>
  <span class="name">${p.name}</span><div class="price ${p.old_price ? 'sale' : ''}">${money(p.price)}${p.old_price ? html`<s class="num">${(p.old_price / 1000).toFixed(2)}</s>` : ''}</div>
  <span class="soft small">${p.shop}، ${p.city}</span></a>`;
const list = (extra = {}) => api('GET', `products?${new URLSearchParams(Object.entries({ ...filter, page, ...extra }).filter(([, v]) => v))}`);
const feeRow = fee => (fee ? sumRow('التوصيل', fee) : html`<div class="sum"><span>التوصيل</span><b class="sale">مجاني</b></div>`);
const more = r => (r.more ? html`<button class="btn alt" data-act="more" style="justify-self:center">عرض المزيد</button>` : '');

async function home() {
  page = 0;
  const r = await list();
  const plain = !filter.q && !filter.category && !filter.tryon;
  return html`<div class="stack">
    ${plain ? html`<section class="tryband"><div class="stack"><h1>شوفها عليك قبل ما تشتريها</h1><p>افتح الكاميرا على حالك أو على ابنك، والبلوزة بتطلع عليه.</p>
      <div><button class="btn" data-act="tryonOnly">${icons.camera}قطع بتقدر تجرّبها</button></div></div></section>` : ''}
    <div class="chips"><button class="chip" data-act="cat" data-v="" aria-pressed="${!filter.category}">الكل</button>
      ${state.config.categories.map(c => html`<button class="chip" data-act="cat" data-v="${c}" aria-pressed="${filter.category === c}">${c}</button>`)}</div>
    <div class="row between"><h2>${filter.q ? `نتائج «${filter.q}»` : filter.category || (filter.tryon ? 'قطع للتجربة بالكاميرا' : 'وصل جديد')}</h2>
      <div class="row">${plain ? '' : html`<button class="link" data-act="clear">إلغاء الفلتر</button>`}
      <select class="chip" id="sort" aria-label="الترتيب"><option value="">الأحدث</option><option value="cheap" ${filter.sort === 'cheap' ? 'selected' : ''}>الأرخص</option><option value="expensive" ${filter.sort === 'expensive' ? 'selected' : ''}>الأغلى</option></select></div></div>
    ${r.products.length ? html`<div class="grid">${r.products.map(card)}</div>${more(r)}` : empty('ما لقينا إشي', 'جرّب كلمة ثانية أو قسم ثاني.')}</div>`;
}

const variant = () => product.variants.find(v => v.size === picked.size && v.color === picked.color);
function choices(key, label) {
  const values = [...new Set(product.variants.map(v => v[key]))];
  if (values.length === 1 && !values[0]) return '';
  const other = key === 'size' ? 'color' : 'size';
  const free = v => product.variants.some(x => x[key] === v && x.stock > 0 && (key === 'color' || picked[other] === null || x[other] === picked[other]));
  return html`<div><h3>${label}</h3><div class="row">${values.map(v => html`<button class="chip" data-act="pick" data-k="${key}" data-v="${v}" aria-pressed="${picked[key] === v}" ${free(v) ? '' : 'disabled'}>${v || 'بدون'}</button>`)}</div></div>`;
}
function productView() {
  const p = product, v = variant();
  return html`<div class="product"><img class="shot" src="${src(p.image)}" alt="${p.name}"><div class="stack" style="align-content:start">
    <h1>${p.name}</h1><div class="price ${p.old_price ? 'sale' : ''}" style="font-size:24px">${money(p.price)}${p.old_price ? html`<s class="num">${(p.old_price / 1000).toFixed(2)}</s>` : ''}</div>
    <a href="#/shop/${p.shop_id}" class="soft">من <b class="sale">${p.shop}</b>، ${p.city}</a>
    ${choices('color', 'اللون')}${choices('size', 'القياس')}
    ${v && v.stock > 0 && v.stock <= 3 ? html`<p class="sale">ضايل ${v.stock} بس</p>` : ''}
    ${p.try_image ? html`<button class="btn alt wide" data-act="tryon">${icons.camera}جرّبها بالكاميرا</button>` : ''}
    <button class="btn wide" data-act="add" ${p.stock ? '' : 'disabled'}>${p.stock ? 'أضف للسلة' : 'خلصت الكمية'}</button>
    ${p.about ? html`<p style="white-space:pre-line">${p.about}</p>` : ''}<p class="soft small">التوصيل مجاني إذا طلبت بـ ${money(state.config.freeDeliveryFrom)} أو أكثر من نفس المحل. الدفع نقداً عند الاستلام.</p></div></div>`;
}
const redraw = () => { document.querySelector('main').innerHTML = productView(); };

async function cartView() {
  const items = cart.items;
  if (!items.length) return empty('سلتك فاضية', 'لما تعجبك قطعة ضيفها هون.', html`<a class="btn" href="#/">تصفّح المنتجات</a>`);
  const where = store.get('where', {}), city = where.city ?? state.user?.city ?? state.config.cities[0];
  quote = await api('POST', 'quote', { city, items: items.map(({ variant, qty }) => ({ variant, qty })) });
  const missing = quote.problems.map(p => ({ ...items.find(i => i.variant === p.variant), ...p }));
  const line = i => html`<div class="item"><img src="${src(i.image)}" alt=""><div><h3>${i.name}</h3><div class="soft small">${[i.size, i.color].filter(Boolean).join('، ')}</div>${money(i.price)}</div>
    <div class="qty"><button data-act="qty" data-v="${i.variant}" data-d="1" aria-label="زيادة" ${i.qty >= i.stock ? 'disabled' : ''}>+</button><b class="num">${i.qty}</b><button data-act="qty" data-v="${i.variant}" data-d="-1" aria-label="تنقيص">−</button></div></div>`;
  return html`<div class="stack" style="max-width:720px;margin:auto"><h1>السلة</h1>
    ${missing.map(m => html`<div class="note row between"><span>${m.name}: ${m.available ? `ضايل ${m.available} بس` : 'خلصت الكمية'}</span><button class="link" data-act="fix" data-v="${m.variant}" data-n="${m.available}">${m.available ? 'عدّل الكمية' : 'شيلها'}</button></div>`)}
    ${quote.groups.map(g => html`<section class="panel stack"><h2>${g.shop} <span class="soft small">${g.city}</span></h2>${g.items.map(line)}<hr>${feeRow(g.fee)}${g.to_free ? html`<a class="sale small" href="#/shop/${g.shop_id}">ضيف بـ ${money(g.to_free)} من ${g.shop} وبصير التوصيل مجاني</a>` : ''}</section>`)}
    ${quote.groups.length > 1 ? html`<p class="soft small">كل محل إله طلب وتوصيلة لحاله.</p>` : ''}
    ${sumRow('المجموع', quote.total, 'total')}
    ${missing.length ? '' : !state.user ? html`<hr>${authView('سجّل دخولك حتى تكمّل الطلب، وسلتك محفوظة.')}` : html`<h2>وين نوصّله؟</h2><form data-form="checkout">
      <div class="two fold">${field('اسم المستلم', 'name', 'required autocomplete="name"', where.name ?? state.user.name)}${field('رقم التليفون', 'phone', 'required type="tel" dir="ltr"', where.phone ?? state.user.phone)}</div>
      <div class="two"><label class="f">المحافظة<select name="city" id="city">${options(state.config.cities, city)}</select></label>${field('المنطقة', 'area', 'required placeholder="مثلاً: خلدا"', where.area)}</div>
      ${field('العنوان بالتفصيل', 'address', 'required placeholder="الشارع، رقم العمارة، الطابق"', where.address)}${field('ملاحظات للكابتن (اختياري)', 'note')}
      <p class="err" role="alert"></p><button class="btn wide">أكّد الطلب، الدفع عند الاستلام</button></form>`}</div>`;
}

async function orders() {
  if (!state.user) return authView();
  const list = await api('GET', 'orders');
  if (!list.length) return empty('ما عندك طلبات لسا', 'طلباتك وحالتها رح تظهر هون.', html`<a class="btn" href="#/">تصفّح المنتجات</a>`);
  return html`<div class="stack" style="max-width:720px;margin:auto"><h1>طلباتي</h1>${list.map(o => html`<section class="panel stack">
    <div class="row between"><div><h2>${o.shop}</h2><span class="soft small">طلب <span class="num">${o.id}</span>، ${when(o.created_at)}</span></div>${statusTag(o.status)}</div>${steps(o.status)}
    ${itemRows(o.items)}<hr>${feeRow(o.customer_fee)}${sumRow('المجموع', o.subtotal + o.customer_fee, 'total')}
    ${['assigned', 'picked'].includes(o.status) ? html`<div class="row between"><span>الكابتن: ${o.captain}</span>${tel(o.captain_phone)}</div>` : ''}
    ${o.status === 'new' ? html`<button class="btn plain" data-act="cancel" data-id="${o.id}">إلغاء الطلب</button>` : ''}</section>`)}</div>`;
}

start({
  tabs: () => [['', 'الرئيسية', 'home'], ['cart', 'السلة', 'bag', cart.items.reduce((n, i) => n + i.qty, 0)], ['orders', 'طلباتي', 'list'], ['me', 'حسابي', 'user']],
  poll: ['orders'],
  routes: {
    '': home, cart: cartView, orders,
    async p(id) {
      product = await api('GET', `products/${Number(id)}`);
      for (const k of ['size', 'color']) { const v = new Set(product.variants.map(x => x[k])); picked[k] = v.size === 1 ? [...v][0] : null; }
      return productView();
    },
    async shop(id) {
      page = 0;
      const [s, r] = await Promise.all([api('GET', `shops/${Number(id)}`), api('GET', `products?shop=${Number(id)}`)]);
      return html`<div class="stack"><div><h1>${s.name}</h1><p class="soft">${s.city}، ${s.address}</p>${s.about ? html`<p>${s.about}</p>` : ''}</div>
        ${r.products.length ? html`<div class="grid">${r.products.map(card)}</div>${r.more ? html`<button class="btn alt" data-act="more" data-shop="${s.id}" style="justify-self:center">عرض المزيد</button>` : ''}` : empty('ما في منتجات لسا', 'المحل لسا ما رفع بضاعته.')}</div>`;
    },
    me: () => (state.user ? html`<div class="stack" style="max-width:720px;margin:auto"><h1>حسابي</h1>${accountPanel()}<a class="btn alt" href="#/orders">طلباتي</a></div>` : authView()),
  },
  actions: {
    cat: d => { filter.category = d.v; return render(); },
    clear: () => { Object.assign(filter, { q: '', category: '', tryon: false }); document.querySelector('[name=q]').value = ''; return render(); },
    tryonOnly: () => { filter.tryon = true; return render(); },
    async more(d, el) {
      page++;
      const r = d.shop ? await api('GET', `products?shop=${d.shop}&page=${page}`) : await list();
      document.querySelector('.grid').insertAdjacentHTML('beforeend', html`${r.products.map(card)}`);
      if (!r.more) el.remove();
    },
    pick(d) {
      picked[d.k] = d.v;
      if (d.k === 'color' && picked.size !== null && !variant()?.stock) { const sizes = new Set(product.variants.map(v => v.size)); picked.size = sizes.size === 1 ? [...sizes][0] : null; }
      redraw();
    },
    add() {
      if (picked.color === null) return toast('اختار اللون أول');
      if (picked.size === null) return toast('اختار القياس أول');
      const v = variant();
      if (!v?.stock) return toast('هالقياس خلص');
      const items = cart.items, line = items.find(i => i.variant === v.id);
      if ((line?.qty ?? 0) >= v.stock) return toast('ما في كمية أكثر من هيك');
      if (line) line.qty++; else items.push({ variant: v.id, qty: 1, name: product.name });
      cart.items = items;
      toast('انضافت للسلة');
    },
    async tryon() {
      const { openTryOn } = await import('/assets/tryon.js');
      await openTryOn({ name: product.name, image: src(product.try_image), anchor: JSON.parse(product.try_anchor) });
    },
    qty: d => { cart.items = cart.items.map(i => (i.variant === Number(d.v) ? { ...i, qty: i.qty + Number(d.d) } : i)).filter(i => i.qty > 0); return render({ quiet: true }); },
    fix: d => { cart.items = cart.items.map(i => (i.variant === Number(d.v) ? { ...i, qty: Number(d.n) } : i)).filter(i => i.qty > 0); return render({ quiet: true }); },
    async cancel(d) { if (!confirm('متأكد بدك تلغي الطلب؟')) return; await api('POST', `orders/${d.id}/cancel`); toast('انلغى الطلب'); await render({ quiet: true }); },
  },
  forms: {
    search: d => { filter.q = d.q.trim(); go(''); },
    async checkout({ note, ...where }) {
      store.set('where', where);
      await api('POST', 'orders', { ...where, note, total: quote.total, items: cart.items.map(({ variant, qty }) => ({ variant, qty })) });
      cart.items = [];
      toast('وصل طلبك للمحل');
      go('orders');
    },
  },
});
document.addEventListener('change', e => {
  if (e.target.id === 'sort') { filter.sort = e.target.value; render({ quiet: true }); }
  if (e.target.id === 'city') { const { note, ...where } = Object.fromEntries(new FormData(e.target.form)); store.set('where', where); render({ quiet: true }); }
});
