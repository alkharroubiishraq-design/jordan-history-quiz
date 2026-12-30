// محرّك تقييم التلاوة — يعمل كله داخل جهاز الطالبة ولا يرسل صوتها إلى أي خادم.
// الفكرة: محاذاة زمنية (DTW) بين تلاوة الطالبة وتلاوة الشيخ للآية نفسها، ثم قياس
// زمن كل موضع حكم عند الطالبة نسبةً إلى سرعتها هي، ومقارنته بزمنه عند الشيخ.
export const SR = 16000;
const HOP = 320, WIN = 512, NMEL = 26, NC = 12;
export const FRAME = HOP / SR;
const RUN = .9;                                      // عتبة تشابه الطيف داخل الصوت الممتد

// ---------- الخصائص الصوتية (MFCC) ----------
const hann = Float32Array.from({ length: WIN }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (WIN - 1)));
const mel = f => 2595 * Math.log10(1 + f / 700), imel = m => 700 * (10 ** (m / 2595) - 1);
const dct = Array.from({ length: NC }, (_, k) => Float32Array.from({ length: NMEL }, (_, n) => Math.cos(Math.PI * (k + 1) * (n + .5) / NMEL)));

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1;
    for (let i = 0; i < n; i += len) for (let k = 0, cr = 1, ci = 0; k < h; k++) {
      const p = i + k, q = p + h, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
      re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
      const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
    }
  }
}

/** أطياف القدرة لكل إطار + الطاقة بالديسيبل */
export function spectra(pcm) {
  const n = Math.max(0, Math.floor((pcm.length - WIN) / HOP) + 1), P = [], db = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    const re = new Float32Array(WIN), im = new Float32Array(WIN), o = f * HOP; let e = 1e-10;
    for (let i = 0; i < WIN; i++) { const x = pcm[o + i]; e += x * x; re[i] = (x - .97 * (pcm[o + i - 1] || 0)) * hann[i]; }
    fft(re, im);
    const p = new Float32Array(WIN / 2 + 1); for (let i = 0; i < p.length; i++) p[i] = re[i] * re[i] + im[i] * im[i];
    P.push(p); db[f] = 10 * Math.log10(e / WIN);
  }
  return { P, db };
}

/** warp يعوّض اختلاف طول المسار الصوتي بين الشيخ والطالبة */
export function mfcc(sp, from, to, warp = 1) {
  const edges = Array.from({ length: NMEL + 2 }, (_, i) => Math.min(255, imel(mel(100) + (mel(6000) - mel(100)) * i / (NMEL + 1)) * warp / SR * WIN));
  const T = to - from, C = Array.from({ length: T }, () => new Float32Array(NC * 2));
  const lm = new Float32Array(NMEL);
  for (let t = 0; t < T; t++) {
    const p = sp.P[from + t];
    for (let m = 0; m < NMEL; m++) {
      const [a, b, c] = [edges[m], edges[m + 1], edges[m + 2]]; let s = 1e-8, w = 1e-8;
      for (let k = Math.max(0, Math.floor(a)); k <= Math.ceil(c) && k < p.length; k++) {
        const g = k < b ? (k - a) / (b - a) : (c - k) / (c - b); if (g > 0) { s += g * p[k]; w += g; }
      }
      lm[m] = Math.log(s / w + 1e-7);
    }
    for (let k = 0; k < NC; k++) { let s = 0; const d = dct[k]; for (let m = 0; m < NMEL; m++) s += d[m] * lm[m]; C[t][k] = s; }
  }
  for (let k = 0; k < NC; k++) {                                     // تسوية المتوسط والتباين
    let m = 0, v = 0; for (const c of C) m += c[k]; m /= T; for (const c of C) v += (c[k] - m) ** 2; v = Math.sqrt(v / T) + 1e-6;
    for (const c of C) c[k] = (c[k] - m) / v;
  }
  for (let t = 0; t < T; t++) for (let k = 0; k < NC; k++)
    C[t][NC + k] = .6 * (C[Math.min(T - 1, t + 2)][k] - C[Math.max(0, t - 2)][k]);
  return C;
}

/** حدود الكلام بعد حذف الصمت من الطرفين */
export function speechBounds(db) {
  if (!db.length) return null;
  const s = [...db].sort((a, b) => a - b), hi = s[Math.floor(s.length * .95)], lo = s[Math.floor(s.length * .05)];
  const th = Math.max(hi - 32, Math.min(lo + 8, hi - 12));
  let a = 0, b = db.length;
  const on = i => db[i] > th && db[Math.min(i + 1, db.length - 1)] > th && db[Math.min(i + 2, db.length - 1)] > th;
  while (a < b && !on(a)) a++;
  while (b > a && db[b - 1] <= th) b--;
  return { from: Math.max(0, a - 1), to: Math.min(db.length, b + 1), peak: hi, floor: lo };
}

/** يحذف الصمت من الطرفين والوقفات الداخلية (≥ 0.2 ث) كي لا يفسد نَفَسُ الطالبة المقارنة */
function voiced(pcm) {
  const all = spectra(pcm), q = speechBounds(all.db); if (!q) return null;
  const th = Math.max(q.peak - 34, Math.min(q.floor + 7, q.peak - 14)), keep = [];
  for (let i = q.from; i < q.to;) {
    let j = i; while (j < q.to && all.db[j] <= th) j++;
    if (j - i >= 10) { keep.push(i, i + 1); i = j - 2; for (; i < j; i++) keep.push(i); } else if (j > i) for (; i < j; i++) keep.push(i);
    while (i < q.to && all.db[i] > th) keep.push(i++);
  }
  const at = new Int32Array(all.db.length + 1); let k = 0; for (let i = 0; i < at.length; i++) { while (k < keep.length && keep[k] < i) k++; at[i] = k; }
  return {
    P: keep.map(i => all.P[i]), db: Float32Array.from(keep, i => all.db[i]), n: keep.length, peak: q.peak,
    toKept: t => { const x = Math.min(at.length - 1.001, Math.max(0, t / FRAME)), i = Math.floor(x), a = at[i]; return (a + (at[i + 1] - a) * (x - i)) * FRAME; },
    toOrig: t => { const x = Math.min(keep.length - .001, Math.max(0, t / FRAME)), i = Math.floor(x); return (keep[i] + x - i) * FRAME; },
  };
}

// ---------- المحاذاة ----------
export function dtw(A, B) {
  const n = A.length, m = B.length, D = new Float32Array(n * m), S = new Uint8Array(n * m), dim = A[0].length;
  const dist = (x, y) => { let s = 0; for (let k = 0; k < dim; k++) { const d = x[k] - y[k]; s += d * d; } return Math.sqrt(s / dim); };
  const loc = new Float32Array(n * m);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const c = i * m + j, d = loc[c] = dist(A[i], B[j]);
    if (!i && !j) { D[c] = d; continue; }
    const dg = i && j ? D[c - m - 1] + d * 1.6 : 1e30, up = i ? D[c - m] + d + .06 : 1e30, lf = j ? D[c - 1] + d + .06 : 1e30;
    if (dg <= up && dg <= lf) { D[c] = dg; } else if (up <= lf) { D[c] = up; S[c] = 1; } else { D[c] = lf; S[c] = 2; }
  }
  const path = []; let i = n - 1, j = m - 1;
  for (;;) { path.push([i, j, loc[i * m + j]]); if (!i && !j) break; const s = S[i * m + j]; if (!i) j--; else if (!j) i--; else if (s === 1) i--; else if (s === 2) j--; else { i--; j--; } }
  path.reverse();
  return { path, cost: path.reduce((a, p) => a + p[2], 0) / path.length };
}

const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

/** يحاذي التسجيلين ويعيد دالة تحويل زمن الشيخ إلى زمن الطالبة (ثوانٍ بعد حذف الوقفات) */
export function align(refPcm, stuPcm) {
  const R = voiced(refPcm), S = voiced(stuPcm);
  if (!S || S.n * FRAME < .5 || S.peak < -55) return { error: 'quiet' };
  const rb = { from: 0, to: R.n, peak: R.peak }, sb = { from: 0, to: S.n };
  const A = mfcc(R, rb.from, rb.to);
  const half = X => X.filter((_, i) => i % 3 === 0);
  let best = null; const Ah = half(A);
  for (const w of [.86, .93, 1, 1.08, 1.16, 1.25]) {
    const c = dtw(Ah, half(mfcc(S, sb.from, sb.to, w))).cost; if (!best || c < best.c) best = { c, w };
  }
  const B = mfcc(S, sb.from, sb.to, best.w), r = dtw(A, B);
  const base = dtw(half([...A].reverse()), half(B)).cost;             // محاذاة عشوائية للمقارنة
  const n = rb.to - rb.from, lo = new Float32Array(n).fill(1e9), hi = new Float32Array(n), cs = new Float32Array(n), ct = new Uint16Array(n);
  for (const [i, j, d] of r.path) { lo[i] = Math.min(lo[i], j); hi[i] = Math.max(hi[i], j + 1); cs[i] += d; ct[i]++; }
  const map = t => {
    const x = Math.min(n - .001, Math.max(0, t / FRAME - rb.from)), i = Math.floor(x);
    return (sb.from + lo[i] + (hi[i] - lo[i]) * (x - i)) * FRAME;
  };
  const cost = (t0, t1) => {
    let s = 0, c = 0; const a = Math.max(0, Math.floor(t0 / FRAME - rb.from)), b = Math.min(n, Math.ceil(t1 / FRAME - rb.from));
    for (let i = a; i < b; i++) { s += cs[i]; c += ct[i]; } return c ? s / c : r.cost;
  };
  // مقدار تغيّر الطيف: صغير في الأصوات الممتدة (المد والغنّة)
  const flux = A.map((_, i) => { let s = 0; for (let k = NC; k < NC * 2; k++) s += A[i][k] ** 2; return Math.sqrt(s / NC); });
  const steady = (t0, t1, lo0, hi0) => {                              // أثبت نافذة قرب الموضع المقدّر
    const L = Math.max(2, Math.round((t1 - t0) / FRAME)), c = t0 / FRAME - rb.from; let bst = null;
    for (let i = Math.max(0, Math.round(lo0 / FRAME - rb.from)); i + L <= Math.min(n, Math.round(hi0 / FRAME - rb.from)); i++) {
      let s = 0; for (let k = i; k < i + L; k++) s += flux[k] - .02 * Math.min(12, (R.db[rb.from + k] - rb.peak + 30) / 3);
      const v = s / L + .5 * Math.abs(i - c) / Math.max(L, 12); if (!bst || v < bst.v) bst = { v, i };
    }
    return bst ? [(bst.i + rb.from) * FRAME, (bst.i + L + rb.from) * FRAME] : [t0, t1];
  };
  // طول الصوت الممتد نفسه: نبدأ من أثبت إطار ونتوسع ما دام الطيف متشابهاً
  const runLen = (F, off, db, t0, t1) => {
    const a = Math.max(1, Math.round(t0 / FRAME - off)), b = Math.min(F.length - 2, Math.round(t1 / FRAME - off)); if (b < a) return 0;
    let c = a, bv = 1e9; for (let i = a; i <= b; i++) { let v = 0; for (let k = NC; k < NC * 2; k++) v += F[i][k] ** 2; if (v < bv) { bv = v; c = i; } }
    const m = new Float32Array(NC); for (let i = c - 1; i <= c + 1; i++) for (let k = 0; k < NC; k++) m[k] += F[i][k] / 3;
    const near = i => { let s = 0; for (let k = 0; k < NC; k++) s += (F[i][k] - m[k]) ** 2; return Math.sqrt(s / NC) < RUN; };
    let l = c, h = c, miss = 0; for (let i = c - 1; i >= 0 && miss < 2; i--) if (near(i)) { l = i; miss = 0; } else miss++;
    miss = 0; for (let i = c + 1; i < F.length && miss < 2; i++) if (near(i)) { h = i; miss = 0; } else miss++;
    return (h - l + 1) * FRAME;
  };
  const runs = (t0, t1) => [runLen(A, rb.from, R.db, t0, t1), runLen(B, sb.from, S.db, map(t0), map(t1))];
  return { map, cost, runs, steady, refT: R.toKept, stuT: S.toOrig, rel: Ah.length ? best.c / base : 1, total: r.cost, warp: best.w };
}

// ---------- أحكام تُقاس زمنياً ----------
// need: المقدار المطلوب بالحركات، n: المقدار المعتمد في التقدير، free: يجوز فيه القصر فلا يُحسب خطأ
export const TIMED = {
  madd_muttasil: { need: '4–5', n: 4 }, madd_munfasil: { need: '4–5', n: 4 }, madd_lazim: { need: '6', n: 6 },
  madd_arid: { need: '2 أو 4 أو 6', n: 4, free: 1 }, madd_lin: { need: '2 أو 4 أو 6', n: 4, free: 1 },
  ghunnah: { need: '2', n: 2 }, ikhfa: { need: '2', n: 2 }, idgham_ghunnah: { need: '2', n: 2 },
  iqlab: { need: '2', n: 2 }, ikhfa_shafawi: { need: '2', n: 2 }, idgham_shafawi: { need: '2', n: 2 },
  madd_tabii: { need: '2', n: 2, max: 2.6 },
};
// الحدود مضبوطة على تلاوات قرّاء حقيقيين (انظر tools/bench.mjs)
export const LIMITS = { mismatch: .97, skip: .42, wordZ: 3.2, wordMin: 1, short: .65, near: .85 };

/** بداية ونهاية كل حرف في تلاوة الشيخ: توزيع زمن الكلمة على حروفها بأوزان الحركات */
export function letterTimes(letters, segs) {
  const out = letters.map(() => null);
  for (const [w, t0, t1] of segs) {
    const idx = letters.map((l, i) => i).filter(i => letters[i].w === w), sum = idx.reduce((a, i) => a + letters[i].t, 0) || 1;
    let t = t0 / 1000; for (const i of idx) { const d = (t1 - t0) / 1000 * letters[i].t / sum; out[i] = [t, t + d]; t += d; }
  }
  return out;
}

/** مقارنة بشيخ واحد. segs = [[رقم الكلمة، بداية ms، نهاية ms]] */
function compare(refPcm, stuPcm, ana, segs) {
  const al = align(refPcm, stuPcm); if (al.error) return al;
  segs = segs.map(([w, a, b]) => [w, al.refT(a / 1000) * 1000, Math.max(al.refT(b / 1000), al.refT(a / 1000) + FRAME) * 1000]);
  const lt = letterTimes(ana.letters, segs), len = (a, b) => al.map(b) - al.map(a);
  const words = segs.map(([w, a, b]) => { a /= 1000; b /= 1000; return { w, a, b, from: al.map(a), to: al.map(b), ref: b - a, cost: al.cost(a, b) }; });
  const tempo = median(words.flatMap(o => Array(Math.max(1, Math.round(o.ref * 5))).fill((o.to - o.from) / o.ref)).filter(x => x > .1)) || 1;
  const mc = median(words.map(o => o.cost)), mad = median(words.map(o => Math.abs(o.cost - mc))) + .05;
  for (const o of words) { o.speed = (o.to - o.from) / o.ref / tempo; o.z = o.cost > LIMITS.wordMin ? (o.cost - mc) / mad : 0; }
  const sites = ana.sites.map(s => {
    const T = TIMED[s.rule], x = lt[s.a], y = lt[s.z]; if (!T || !x || !y || s.pause) return null;
    const wa = words.find(o => o.w === s.w), wz = words.find(o => o.w === ana.letters[s.z].w), L = y[1] - x[0]; let c = [x[0], y[1]];
    if (!T.max) c = al.steady(x[0] + L * .1, y[1] - L * .1, Math.max(wa.a, x[0] - .35), Math.min(wz.b, y[1] + .35));
    const stretch = len(...c) / (c[1] - c[0]) / tempo, [ra, rs] = al.runs(...c), run = rs / Math.max(ra, .04) / tempo;
    return { ratio: Math.max(.05, T.max ? stretch : Math.sqrt(stretch * run)), from: al.stuT(al.map(c[0])), to: al.stuT(al.map(c[1])) };
  });
  const sd = Math.sqrt(words.reduce((a, o) => a + Math.log(Math.max(.1, o.speed)) ** 2, 0) / words.length);
  for (const o of words) { o.from = al.stuT(o.from); o.to = al.stuT(o.to); }
  return { tempo, words, sites, odd: al.rel + .1 * sd };
}

/** التقييم الكامل: refs = [{pcm, segs}] تلاوات عدة مشايخ للآية نفسها؛ الأول هو الشيخ المختار */
export function evaluate(refs, stuPcm, ana) {
  const C = []; for (const r of refs) { const c = compare(r.pcm, stuPcm, ana, r.segs); if (c.error) return c; C.push(c); }
  const gm = l => Math.exp(l.reduce((a, x) => a + Math.log(Math.max(.05, x)), 0) / l.length), avg = l => l.reduce((a, x) => a + x, 0) / l.length;
  const words = C[0].words.map((o, i) => {
    const l = C.map(c => c.words.find(x => x.w === o.w)).filter(Boolean), speed = gm(l.map(x => x.speed)), z = median(l.map(x => x.z));
    return { w: o.w, from: median(l.map(x => x.from)), to: median(l.map(x => x.to)), speed, status: speed < LIMITS.skip ? 'skipped' : z > LIMITS.wordZ ? 'unclear' : 'ok' };
  });
  const bad = new Set(words.filter(o => o.status === 'skipped').map(o => o.w));
  const sites = ana.sites.map((s, id) => {
    const r = { id, rule: s.rule, w: s.w, w2: ana.letters[s.z].w, a: s.a, z: s.z, state: 'listen' }, T = TIMED[s.rule], l = C.map(c => c.sites[id]).filter(Boolean);
    if (!l.length || bad.has(r.w) || bad.has(r.w2)) return r;
    r.ratio = gm(l.map(x => x.ratio)); r.from = median(l.map(x => x.from)); r.to = median(l.map(x => x.to)); r.est = Math.max(.5, T.n * r.ratio);
    r.state = T.max ? (r.ratio > T.max ? 'long' : 'ok') : T.free ? 'ok' : r.ratio < LIMITS.short ? 'short' : r.ratio < LIMITS.near ? 'near' : 'ok';
    return r;
  });
  return { words, sites, tempo: C[0].tempo, odd: avg(C.map(c => c.odd)), mismatch: avg(C.map(c => c.odd)) > LIMITS.mismatch };
}
