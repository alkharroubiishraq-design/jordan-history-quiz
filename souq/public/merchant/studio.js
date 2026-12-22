// استوديو الصور: بيفصل القطعة عن خلفيتها بالذكاء الاصطناعي وبيحطها على خلفية مرتبة.
// كل الشغل على جهاز التاجر. القطعة نفسها ما بتتغير، حتى الزبون يشوف اللي رح يوصله.
import { html, toast } from '/assets/shared.js';

const W = 1000, H = 1250;
const BACKDROPS = { white: ['أبيض', '#ffffff', '#eceaef'], sand: ['رملي', '#f4eadb', '#dfcdb4'], rose: ['وردي', '#fbe6ea', '#eec6cf'], sky: ['سماوي', '#e3f0f7', '#bfd8e6'], olive: ['زيتوني', '#e9ecdd', '#cbd2b4'], night: ['غامق', '#3d3a47', '#1f1d26'] };
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const base64 = (c, type, q) => c.toDataURL(type, q).split(',')[1];

async function open(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error('ما قدرنا نفتح الصورة، جرّب صورة JPG أو PNG'); }
  const k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height)), c = canvas(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

let worker, nextId = 0;
const waiting = new Map();
function segment(image, points) {
  if (!worker) {
    worker = new Worker('/merchant/cut-worker.js');
    worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id); };
    worker.onerror = () => { waiting.forEach(done => done({ error: true })); waiting.clear(); worker = null; };
  }
  return new Promise((ok, no) => {
    const id = nextId++;
    waiting.set(id, r => (r.error ? no(new Error('ما قدرنا نحسّن الصورة على هالجهاز. بتقدر تستخدمها زي ما هي.')) : ok(r)));
    worker.postMessage({ id, image, points });
  });
}

/** بيشيل البقع الصغيرة الطايرة: أي قطعة مساحتها أقل من 3% من أكبر قطعة */
function dropSpecks({ values: v, width: w, height: h }) {
  const label = new Int32Array(w * h), sizes = [0], stack = [];
  for (let s = 0; s < v.length; s++) {
    if (v[s] < 0.4 || label[s]) continue;
    const n = sizes.push(0) - 1;
    label[s] = n;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      sizes[n]++;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < v.length && v[j] >= 0.4 && !label[j]) { label[j] = n; stack.push(j); }
    }
  }
  const min = Math.max(...sizes) * 0.03;
  for (let i = 0; i < v.length; i++) if (label[i] && sizes[label[i]] < min) v[i] = 0;
}

/** بيقص القطعة لحالها وبيظبط إضاءتها شوي */
function cut(photo, mask) {
  dropSpecks(mask);
  const { width: w, height: h } = photo, m = canvas(mask.width, mask.height), mg = m.getContext('2d'), alpha = mg.createImageData(m.width, m.height);
  for (let i = 0; i < mask.values.length; i++) { const t = Math.min(1, Math.max(0, (mask.values[i] - 0.4) / 0.35)); alpha.data[i * 4 + 3] = 255 * t * t * (3 - 2 * t); }
  mg.putImageData(alpha, 0, 0);
  const c = canvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(m, 0, 0, w, h);
  g.globalCompositeOperation = 'source-in';
  g.drawImage(photo, 0, 0);
  const px = g.getImageData(0, 0, w, h), d = px.data, hist = new Uint32Array(256);
  let l = w, t = h, r = -1, b = -1, count = 0;
  for (let i = 0; i < w * h; i++) {
    if (d[i * 4 + 3] < 40) continue;
    const x = i % w, y = (i / w) | 0;
    l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
    hist[Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])]++;
    count++;
  }
  if (count < w * h * 0.01) return null;
  // تفتيح الصور المعتمة: نفس النسبة لكل الألوان حتى اللون ما يتغير، وبحد أقصى 25%
  let top = 255;
  for (let n = 0; top > 0 && (n += hist[top]) < count * 0.02;) top--;
  const gain = top < 110 ? 1.12 : Math.min(1.25, Math.max(1, 238 / top)); // القطعة الغامقة بتضل غامقة
  if (gain > 1.01) for (let i = 0; i < d.length; i++) if (i % 4 !== 3) d[i] *= gain;
  const out = canvas(r - l + 1, b - t + 1);
  out.getContext('2d').putImageData(px, -l, -t);
  return out;
}

function compose(piece, key) {
  const c = canvas(W, H), g = c.getContext('2d'), [, light, dark] = BACKDROPS[key];
  const bg = g.createRadialGradient(W / 2, H * 0.42, 80, W / 2, H * 0.5, H * 0.75);
  bg.addColorStop(0, light);
  bg.addColorStop(1, dark);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const k = Math.min((W * 0.82) / piece.width, (H * 0.8) / piece.height), w = piece.width * k, h = piece.height * k;
  g.shadowColor = 'rgba(25,15,30,.32)';
  g.shadowBlur = 42;
  g.shadowOffsetY = 24;
  g.imageSmoothingQuality = 'high';
  g.drawImage(piece, (W - w) / 2, (H - h) / 2, w, h);
  return c;
}

/** بترجع { image, piece } بصيغة base64، أو null إذا التاجر سكّر الشاشة */
export async function openStudio(file) {
  const photo = await open(file), dlg = document.createElement('dialog');
  dlg.className = 'studio';
  dlg.setAttribute('aria-label', 'استوديو الصور');
  let points = [{ x: 0.5, y: 0.5, keep: true }], piece = null, backdrop = 'white', busy = false, keep = true, sent = false, result = null, tried = false;
  const chip = (act, v, on, label) => html`<button class="chip" data-s="${act}" data-v="${v}" aria-pressed="${on}">${label}</button>`;

  function draw() {
    dlg.innerHTML = html`<div class="stack"><div class="row between"><h2>حسّن صورة القطعة</h2><button class="btn plain" data-s="close">إلغاء</button></div>
      <div class="shots"><figure><div class="slot" id="after">${busy ? html`<p role="status">${sent ? 'عم نحدّث القص…' : 'عم نرتّب الصورة… أول مرة بتاخذ وقت أطول شوي.'}</p>` : ''}</div><figcaption>شكلها بالتطبيق</figcaption></figure>
        <figure><div class="slot" id="before"></div><figcaption>صورتك. اضغط عليها لتعدّل القص</figcaption></figure></div>
      ${piece && !busy ? html`<div class="row" role="group" aria-label="الخلفية">${Object.entries(BACKDROPS).map(([k, [name]]) => chip('bg', k, backdrop === k, name))}</div>
        <div class="row"><span class="small">لما أضغط على صورتي:</span>${chip('mode', 'add', keep, 'ضيف هالجزء')}${chip('mode', 'del', !keep, 'شيل هالجزء')}${points.length > 1 ? html`<button class="link" data-s="undo">تراجع</button>` : ''}</div>
        <label class="row"><input type="checkbox" id="wear" ${tried ? 'checked' : ''} style="width:22px;height:22px"> بلوزة أو فستان: خلّي الزبون يجرّبها بالكاميرا</label>
        <button class="btn wide" data-s="use">استخدم الصورة المحسّنة</button>` : ''}
      <button class="btn plain wide" data-s="raw">استخدم صورتي زي ما هي</button></div>`;
    const before = dlg.querySelector('#before');
    before.append(photo);
    for (const p of points.slice(1)) before.insertAdjacentHTML('beforeend', `<i class="${p.keep ? '' : 'minus'}" style="left:${p.x * 100}%;top:${p.y * 100}%"></i>`);
    if (piece && !busy) dlg.querySelector('#after').append(compose(piece, backdrop));
  }
  async function run() {
    busy = true;
    draw();
    try {
      const mask = await segment(sent ? undefined : photo.getContext('2d').getImageData(0, 0, photo.width, photo.height), points);
      sent = true;
      const next = cut(photo, mask);
      if (next) piece = next; else { toast('ما لقينا القطعة. اضغط عليها بالصورة.'); if (points.length > 1) points.pop(); }
    } catch (e) { toast(e.message); }
    busy = false;
    if (dlg.open) draw();
  }
  photo.onclick = e => {
    if (busy || !sent) return;
    const b = photo.getBoundingClientRect(), p = { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height, keep };
    points = [...points, p];
    run();
  };
  dlg.onclick = e => {
    const el = e.target.closest('[data-s]');
    if (e.target.id === 'wear') tried = e.target.checked;
    if (!el) return;
    const { s, v } = el.dataset;
    if (s === 'close') dlg.close();
    else if (s === 'bg') { backdrop = v; draw(); } else if (s === 'mode') { keep = v === 'add'; draw(); } else if (s === 'undo') { points.pop(); run(); } else {
      const shot = s === 'use' ? compose(piece, backdrop) : photo;
      let small = null;
      if (s === 'use' && tried) { const k = Math.min(1, 800 / Math.max(piece.width, piece.height)); small = canvas(Math.round(piece.width * k), Math.round(piece.height * k)); small.getContext('2d').drawImage(piece, 0, 0, small.width, small.height); }
      result = { image: base64(shot, 'image/jpeg', 0.86), piece: small && base64(small, 'image/png') };
      dlg.close();
    }
  };
  document.body.append(dlg);
  dlg.showModal();
  run();
  await new Promise(done => dlg.addEventListener('close', done, { once: true }));
  dlg.remove();
  return result;
}
