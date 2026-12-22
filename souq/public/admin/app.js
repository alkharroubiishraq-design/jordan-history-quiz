import { accountPanel, api, authView, empty, html, money, render, start, state, statusTag, toast, when } from '/assets/shared.js';

const ROLE = { customer: 'زبون', merchant: 'محل', captain: 'كابتن' };
const person = u => html`<div class="panel row between"><div><h3>${u.shop ?? u.name} <span class="soft small">${ROLE[u.role]}</span></h3>
  <span class="soft">${u.shop ? `${u.name}، ` : ''}${u.city}${u.address ? `، ${u.address}` : ''}، <a class="ltr num" href="tel:${u.phone}">${u.phone}</a></span></div>
  <div class="row">${u.status === 'active' ? '' : html`<button class="btn" data-act="set" data-id="${u.id}" data-do="activate">${u.status === 'pending' ? 'موافقة' : 'إعادة تفعيل'}</button>`}
  ${u.status === 'blocked' ? '' : html`<button class="btn plain" data-act="set" data-id="${u.id}" data-do="block">${u.status === 'pending' ? 'رفض' : 'إيقاف'}</button>`}</div></div>`;
const load = view => async () => (state.user ? view(await api('GET', 'admin/overview')) : authView());

start({
  tabs: () => [['', 'المراجعة', 'list'], ['people', 'الحسابات', 'user'], ['orders', 'الطلبات', 'bag']],
  poll: ['', 'orders'],
  routes: {
    '': load(({ users, stats }) => {
      const pending = users.filter(u => u.status === 'pending');
      return html`<div class="stack"><div class="figures">${[['محلات', stats.shops], ['كباتن', stats.captains], ['زبائن', stats.customers], ['طلبات', stats.orders]].map(([l, n]) => html`<div><span class="soft">${l}</span><b class="num">${n}</b></div>`)}<div><span class="soft">مبيعات المحلات</span><b>${money(stats.sales)}</b></div></div>
        <h1>بانتظار الموافقة</h1>${pending.length ? pending.map(person) : empty('ما في إشي ينتظر', 'المحلات والكباتن الجداد بيظهروا هون.')}</div>`;
    }),
    people: load(({ users }) => html`<div class="stack"><h1>الحسابات</h1>${users.filter(u => u.status !== 'pending').map(person)}${accountPanel()}</div>`),
    orders: load(({ orders }) => html`<div class="stack"><h1>آخر الطلبات</h1>${orders.map(o => html`<div class="panel row between"><div><h3>طلب <span class="num">${o.id}</span>: ${o.shop} إلى ${o.name}</h3>
      <span class="soft small">${when(o.created_at)}، ${o.city}، ${o.area}${o.captain ? `، الكابتن ${o.captain}` : ''}</span></div><div class="row"><b>${money(o.subtotal + o.fee)}</b>${statusTag(o.status)}</div></div>`)}</div>`),
  },
  actions: {
    async set(d) {
      if (d.do === 'block' && !confirm('متأكد؟ الحساب رح يوقف فوراً.')) return;
      await api('POST', `admin/users/${d.id}/${d.do}`);
      toast('انحفظ التغيير');
      await render({ quiet: true });
    },
  },
});
