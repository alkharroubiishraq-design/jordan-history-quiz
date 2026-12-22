// أدوات مشتركة بين كل التطبيقات
const native = globalThis.SOUQ_API ?? ''; // بتطبيق التليفون: عنوان السيرفر، وبالموقع: فاضي
export const role = document.documentElement.dataset.app;
export const src = path => (path?.startsWith('/uploads/') ? native + path : path);

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const put = v => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(put).join('') : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, c => ESC[c]));
/** كل قيمة بتنحط جوّا html`` بتتنظّف تلقائياً */
export const html = (parts, ...vals) => new Raw(parts.reduce((s, p, i) => s + put(vals[i - 1]) + p));

export const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* التخزين مقفول */ } },
};
const TOKEN = `token_${role}`;

export async function api(method, path, body) {
  const token = native && store.get(TOKEN);
  let r;
  try {
    r = await fetch(`${native}/api/${path}`, {
      method, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
      headers: { 'x-app': role, ...(method !== 'GET' && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
    });
  } catch { throw new Error('ما في اتصال بالإنترنت، تأكد من الشبكة وجرّب كمان مرة'); }
  const data = await r.json().catch(() => ({ error: 'السيرفر ما ردّ، جرّب كمان شوي' }));
  if (!r.ok) throw Object.assign(new Error(data.error), { status: r.status });
  return data;
}

export const money = f => html`<span class="num ltr">${(f / 1000).toFixed(2)}</span> د.أ`;
export const fils = v => Math.round(Number(String(v).replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[٫,]/g, '.')) * 1000);
export const when = ms => new Date(ms).toLocaleString('ar-JO-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const tel = p => html`<a class="btn plain" href="tel:${p}">اتصال <span class="ltr num">${p}</span></a>`;
export const map = (...parts) => html`<a class="btn plain" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([...parts, 'الأردن'].join('، '))}">افتح الخريطة</a>`;

const STATUS = {
  new: ['بانتظار المحل', 'hot', 1], accepted: ['المحل بجهّز الطلب', 'hot', 2], ready: ['جاهز، بانتظار كابتن', 'hot', 3], assigned: ['كابتن بالطريق للمحل', 'hot', 3],
  picked: ['بالطريق للزبون', 'hot', 4], delivered: ['تم التوصيل', 'good', 5], cancelled: ['ملغي', '', 0], returning: ['راجع للمحل', 'hot', 0], returned: ['رجع للمحل', '', 0],
};
export const statusTag = s => html`<span class="status ${STATUS[s][1]}">${STATUS[s][0]}</span>`;
export const steps = s => STATUS[s][2] ? html`<div class="steps" aria-hidden="true">${[1, 2, 3, 4, 5].map(i => html`<i class="${i <= STATUS[s][2] ? 'on' : ''}"></i>`)}</div>` : '';
export const itemRows = items => items.map(i => html`<div class="item"><img src="${src(i.image)}" alt="">
  <div><h3>${i.name}</h3><span class="soft small">${[i.size, i.color].filter(Boolean).join('، ')}</span></div>
  <div><span class="num">${i.qty}</span> × ${money(i.price)}</div></div>`);
export const sumRow = (label, amount, cls = '') => html`<div class="sum ${cls}"><span>${label}</span><span>${money(amount)}</span></div>`;
export const empty = (title, body, action = '') => html`<div class="empty"><h2>${title}</h2><p>${body}</p>${action}</div>`;
export const options = (list, selected) => list.map(v => html`<option ${v === selected ? 'selected' : ''}>${v}</option>`);
export const field = (label, name, attrs = '', value = '') => html`<label class="f">${label}<input name="${name}" value="${value}" ${new Raw(attrs)}></label>`;

const svg = d => new Raw(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`);
export const icons = {
  home: svg('<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>'), bag: svg('<path d="M5 8h14l1 12H4zM9 8V6a3 3 0 016 0v2"/>'),
  list: svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>'), user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>'),
  shirt: svg('<path d="M8 3L2 7l2 5 3-1v10h10V11l3 1 2-5-6-4c-1 3-7 3-8 0z"/>'), bike: svg('<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17l4-7h5l3 7M14 6h3l1 4M9 17h6"/>'),
  cash: svg('<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="3"/>'),
  camera: svg('<path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M9.5 8L7 10l1 2 1-.5V16h6v-4.500l1 .5 1-2-2.500-2c-1 1.500-4 1.500-5 0z"/>'),
};

let toastTimer;
export function toast(message) {
  document.querySelector('.toast')?.remove();
  const el = Object.assign(document.createElement('div'), { className: 'toast', textContent: message });
  el.setAttribute('role', 'status');
  (document.querySelector('dialog[open]') ?? document.body).append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 3500);
}

export const state = { user: null, config: null };
export const go = path => { if (location.hash === `#/${path}`) render(); else location.hash = `#/${path}`; };

let app, seq = 0;
const current = () => location.hash.replace(/^#\/?/, '').split('/');
export async function render({ quiet = false } = {}) {
  const [name, arg] = current(), id = ++seq, main = document.querySelector('main');
  const view = Object.hasOwn(app.routes, name) ? app.routes[name] : app.routes[''];
  drawTabs(name);
  let out;
  try { out = await view(arg); } catch (err) {
    if (quiet) return;
    if (err.status === 401) { state.user = null; out = authView(); } else out = empty('ما قدرنا نفتح الصفحة', err.message, html`<button class="btn" data-act="retry">جرّب كمان مرة</button>`);
  }
  if (id !== seq) return;
  main.innerHTML = out;
  if (!quiet) scrollTo(0, 0);
}
export function drawTabs(name = current()[0]) {
  document.querySelector('nav.tabs').innerHTML = html`${app.tabs().map(([path, label, icon, count]) =>
    html`<a href="#/${path}" ${path === name ? 'aria-current=page' : ''}>${icons[icon]}<span>${label}</span>${count ? html`<span class="count num">${count}</span>` : ''}</a>`)}`;
}

// ---------- الدخول والتسجيل ----------
let registering = false;
export function authView(intro = typeof app.intro === 'function' ? app.intro(state.config) : app.intro) {
  const cities = state.config.cities;
  return html`<div class="stack" style="max-width:420px;margin:auto">
    <div><h1>${registering ? 'حساب جديد' : 'تسجيل الدخول'}</h1>${intro ? html`<p class="soft">${intro}</p>` : ''}</div>
    <form data-form="${registering ? 'register' : 'login'}">
      ${registering ? field('الاسم الكامل', 'name', 'required autocomplete="name"') : ''}
      ${field('رقم التليفون', 'phone', 'required type="tel" inputmode="tel" dir="ltr" placeholder="07XXXXXXXX" autocomplete="tel"')}
      ${registering ? html`<label class="f">المحافظة<select name="city">${options(cities)}</select></label>` : ''}
      ${registering && role === 'merchant' ? html`${field('اسم المحل', 'shop', 'required')}${field('عنوان المحل بالتفصيل', 'address', 'required placeholder="المنطقة، الشارع، رقم المحل"')}` : ''}
      ${field(registering ? 'كلمة السر (8 أحرف أو أكثر)' : 'كلمة السر', 'password', `required type="password" ${registering ? 'minlength="8" autocomplete="new-password"' : 'autocomplete="current-password"'}`)}
      <p class="err" role="alert"></p>
      <button class="btn wide">${registering ? 'إنشاء الحساب' : 'دخول'}</button>
    </form>
    ${role === 'admin' ? '' : html`<button class="link" data-act="authMode">${registering ? 'عندي حساب، بدي أدخل' : 'ما عندي حساب، بدي أسجّل'}</button>`}
  </div>`;
}
export const pendingView = () => html`<p class="note">حسابك قيد المراجعة. الإدارة رح تتأكد من بياناتك وتفعّله.</p>`;
export const accountPanel = () => html`<div class="panel row between"><div><h3>${state.user.name}</h3><span class="ltr num soft">${state.user.phone}</span></div><button class="btn plain" data-act="logout">تسجيل الخروج</button></div>`;

const actions = {
  retry: () => render(),
  authMode: () => { registering = !registering; return render(); },
  logout: async () => { await api('POST', 'logout'); store.set(TOKEN, null); state.user = null; go(''); },
};
const signIn = path => async data => {
  const r = await api('POST', path, { ...data, role });
  if (r.token) store.set(TOKEN, r.token);
  state.user = r.user;
  registering = false;
  await render();
};
const forms = { login: signIn('login'), register: signIn('register') };

async function guarded(el, fn) {
  if (el.dataset.busy) return;
  el.dataset.busy = '1';
  if ('disabled' in el) el.disabled = true;
  try { await fn(); } finally { delete el.dataset.busy; if ('disabled' in el) el.disabled = false; }
}

/** poll: أسماء الصفحات اللي بتتحدث لحالها كل 10 ثواني */
export async function start(definition) {
  app = definition;
  Object.assign(actions, app.actions);
  Object.assign(forms, app.forms);
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (el) guarded(el, () => actions[el.dataset.act](el.dataset, el)).catch(err => { toast(err.message); if (err.status === 409) render({ quiet: true }); });
  });
  document.addEventListener('submit', e => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    const err = form.querySelector('.err');
    if (err) err.textContent = '';
    guarded(e.submitter ?? form, () => forms[form.dataset.form](Object.fromEntries(new FormData(form)), form))
      .catch(x => { if (err) err.textContent = x.message; else toast(x.message); });
  });
  const boot = async () => {
    try { [state.config, { user: state.user }] = await Promise.all([api('GET', 'config'), api('GET', 'me')]); } catch (err) {
      document.querySelector('main').innerHTML = empty('ما قدرنا نتصل', err.message, html`<button class="btn" id="boot">جرّب كمان مرة</button>`);
      document.querySelector('#boot').onclick = boot;
      return;
    }
    addEventListener('hashchange', () => render());
    setInterval(() => { if (!document.hidden && state.user && app.poll?.includes(current()[0])) render({ quiet: true }); }, 10_000);
    await render();
  };
  await boot();
  if (!native && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}
