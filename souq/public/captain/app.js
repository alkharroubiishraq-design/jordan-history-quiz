import { accountPanel, api, authView, empty, html, itemRows, map, money, pendingView, render, start, state, statusTag, sumRow, tel, toast, when } from '/assets/shared.js';

const ready = view => async () => {
  if (!state.user) return authView();
  state.user = (await api('GET', 'me')).user; // حتى نعرف إذا الإدارة فعّلت الحساب
  if (!state.user) return authView();
  if (state.user.status !== 'active') return html`<div class="stack">${pendingView()}${accountPanel()}</div>`;
  return view(await api('GET', 'captain/orders'));
};
const btn = (act, id, label, cls = '') => html`<button class="btn ${cls}" data-act="do" data-do="${act}" data-id="${id}">${label}</button>`;
let count = 0;

const available = ready(r => {
  count = r.mine.length;
  return html`<div class="stack"><div><h1>توصيلات جاهزة</h1><p class="soft">من محلات ${state.user.city}</p></div>
    ${r.available.length ? r.available.map(o => html`<section class="panel stack">
      <div class="row between"><h2>أجرتك ${money(o.fee)}</h2><span class="soft">عدد القطع: <span class="num">${o.pieces}</span></span></div>
      <div><p><b>من</b> ${o.shop}، ${o.shop_address}</p><p><b>إلى</b> ${o.city}، ${o.area}</p></div>
      ${sumRow('المبلغ اللي بتحصّله', o.subtotal + o.customer_fee)}${btn('claim', o.id, 'أنا باخذها')}</section>`) : empty('ما في توصيلات هلأ', 'أول ما محل يجهّز طلب رح يظهر هون لحاله.')}</div>`;
});
const mine = ready(r => {
  count = r.mine.length;
  return html`<div class="stack"><h1>توصيلاتي</h1>${r.mine.length ? r.mine.map(o => html`<section class="panel stack">
    <div class="row between"><h2>طلب <span class="num">${o.id}</span></h2>${statusTag(o.status)}</div>
    ${o.status === 'picked' ? html`<div><h3>سلّمه لـ ${o.name}</h3><p>${o.city}، ${o.area}، ${o.address}</p>${o.note ? html`<p class="note">${o.note}</p>` : ''}</div><div class="row">${tel(o.phone)}${map(o.city, o.area, o.address)}</div>
      ${sumRow('حصّل من الزبون', o.subtotal + o.customer_fee, 'total')}${sumRow('أجرتك منها', o.fee)}${sumRow('سلّم للمحل', o.subtotal + o.customer_fee - o.fee)}${btn('deliver', o.id, 'سلّمته وقبضت المبلغ')}${btn('fail', o.id, 'الزبون ما استلم', 'plain')}`
    : html`<div><h3>${o.status === 'returning' ? 'رجّعه لـ' : 'استلمه من'} ${o.shop}</h3><p>${o.shop_city}، ${o.shop_address}</p></div><div class="row">${tel(o.shop_phone)}${map(o.shop_city, o.shop_address, o.shop)}</div>
      ${itemRows(o.items)}${o.status === 'returning' ? html`<p class="soft">المحل بيأكد الاستلام من عنده.</p>` : html`${btn('pickup', o.id, 'استلمته من المحل')}${btn('release', o.id, 'ما بقدر أوصّله', 'plain')}`}`}
    </section>`) : empty('ما معك توصيلات', 'اختار توصيلة من الجاهز.', html`<a class="btn" href="#/">شوف الجاهز</a>`)}</div>`;
});
const cash = ready(r => {
  count = r.mine.length;
  return html`<div class="stack"><h1>حسابي</h1><div class="figures"><div><span class="soft">أجرتك</span><b>${money(r.earned)}</b></div><div><span class="soft">لازم تسلّمه للمحلات</span><b>${money(r.due)}</b></div><div><span class="soft">توصيلات مكتملة</span><b class="num">${r.trips}</b></div></div>
    ${r.done.map(o => html`<div class="panel row between"><div><h3>${o.shop} إلى ${o.area}</h3><span class="soft small">${when(o.updated_at)}</span></div>
      <div>${o.status === 'returned' ? statusTag(o.status) : o.settled ? html`<span class="status good">المحل استلم فلوسه</span>` : html`<span class="status hot">للمحل ${money(o.handover)}</span>`}</div></div>`)}${accountPanel()}</div>`;
});

start({
  intro: 'وصّل طلبات المحلات القريبة منك واقبض أجرتك على كل توصيلة.',
  tabs: () => [['', 'الجاهز', 'list'], ['mine', 'توصيلاتي', 'bike', count], ['cash', 'حسابي', 'cash']],
  poll: ['', 'mine'],
  routes: { '': available, mine, cash },
  actions: {
    async do(d) {
      if (d.do === 'deliver' && !confirm('قبضت المبلغ كامل من الزبون؟')) return;
      if (d.do === 'fail' && !confirm('متأكد إن الزبون ما استلم؟ رح ترجّع الطلب للمحل.')) return;
      await api('POST', `captain/orders/${d.id}/${d.do}`);
      toast({ claim: 'التوصيلة إلك', pickup: 'يلا عالزبون', deliver: 'يعطيك العافية', release: 'رجعت التوصيلة لباقي الكباتن', fail: 'رجّع الطلب للمحل' }[d.do]);
      if (d.do === 'claim') location.hash = '#/mine'; else await render({ quiet: true });
    },
  },
});
