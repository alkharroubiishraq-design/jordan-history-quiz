import { analyse } from './rules.js';
import { RULES, UNITS, GROUPS } from './lessons.js';
import { evaluate, TIMED } from './engine.js';
import * as A from './audio.js';
import * as DB from './store.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const main = $('#main'), dlg = $('#dlg'), pct = x => Math.round(x * 100) + '٪';
let Q, gen = 0;                                      // gen يُبطل العمليات القديمة عند تغيير الصفحة
const prefs = DB.load().prefs, P = Object.assign(prefs, { rec: 0, s: 112, a: 1, b: 1, n: 5, gap: 1, rate: 1, fade: false, ...prefs });
const surah = n => Q.find(x => x.n === n), words = (s, a) => surah(s).ayat[a - 1].split(' ');
const cache = {}, ana = (s, a) => cache[s + ':' + a] ||= analyse(words(s, a));
const sleep = ms => new Promise(r => setTimeout(r, ms));
// ترميز المجمع يستعمل رموزاً خاصة للتنوين المتتابع؛ نحولها إلى رموز يونيكود القياسية التي يرسمها الخط
const glyph = t => t.replace(/[\u0656\u0657\u065E\u0652]/g, c => ({ '\u0657': '\u08F0', '\u065E': '\u08F1', '\u0656': '\u08F2', '\u0652': '\u06DF' })[c]);

/** كلمات الآية ملوّنة بالأحكام */
function ayahHTML(s, a, { only, cls = () => '' } = {}) {
  const W = words(s, a), { letters, sites } = ana(s, a), col = {};
  for (const x of sites) {
    const g = RULES[x.rule].g; if (only ? x.rule !== only : x.rule === 'madd_tabii' || g === 'izhar') continue;
    for (let i = x.a; i <= x.z; i++) if (g !== 'madd' || i > x.a || x.a === x.z) col[i] = g;
  }
  return W.map((w, wi) => {
    let h = '', p = 0;
    letters.forEach((l, i) => { if (l.w !== wi || !col[i]) return; h += esc(glyph(w.slice(p, l.s))) + `<span class="c-${col[i]}">${esc(glyph(w.slice(l.s, l.e)))}</span>`; p = l.e; });
    return `<button type="button" class="w ${cls(wi)}" data-w="${wi}">${h + esc(glyph(w.slice(p)))}</button>`;
  }).join(' ');
}
const num = a => `<span class="num">﴿${a.toLocaleString('ar-EG')}﴾</span>`;
const key = () => `<div class="key">${Object.entries(GROUPS).filter(([g]) => g !== 'izhar').map(([g, n]) => `<span class="c-${g}">● ${n}</span>`).join('')}</div>`;
const recId = () => (A.INDEX[P.rec] || A.INDEX[0]).id;
const recSel = () => `<label>الشيخ<select id="f-rec">${A.INDEX.map((r, i) => `<option value="${i}" ${i === P.rec ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>`;
const surSel = () => `<label>السورة<select id="f-s">${Q.map(x => `<option value="${x.n}" ${x.n === P.s ? 'selected' : ''}>${x.n}. ${esc(x.name)}</option>`).join('')}</select></label>`;
const aySel = (id, l, v) => `<label>${l}<select id="${id}">${surah(P.s).ayat.map((_, i) => `<option ${i + 1 === v ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>`;
const err = e => { console.error(e); const n = $('#msg'); if (n) { n.className = 'note err'; n.textContent = e.name === 'NotAllowedError' ? 'لم يُسمح باستخدام الميكروفون. اسمحي به من إعدادات المتصفح، أو اختاري ملف تسجيل صوتي بدلاً منه.' : e.name === 'NotFoundError' ? 'لا يوجد ميكروفون في هذا الجهاز. يمكنك اختيار ملف تسجيل صوتي.' : 'تعذّر تشغيل الصوت. تأكدي من الاتصال ثم حاولي مرة أخرى.'; } };

async function segRange(s, a, w0, w1) {              // زمن كلمة أو أكثر عند الشيخ
  const g = (await A.timing(recId(), s))[a - 1].w.filter(x => x[0] >= w0 && x[0] <= w1);
  return [g[0][1] / 1000 - .05, g.at(-1)[2] / 1000 + .1];
}
async function playWords(s, a, w0, w1 = w0, rate = 1) { const c = await A.ayahPcm(recId(), s, a); return A.play(c, ...await segRange(s, a, w0, w1), { rate }); }

// ---------- الكتاب ----------
function book() {
  main.innerHTML = `<h1>تعلّمي الحكم، اسمعيه، ثم اقرئيه</h1>
  <p class="soft">اختاري حكماً لتقرئي شرحه وتسمعي أمثلته من جزء عمّ. بعد ذلك سجّلي تلاوتك في «التسميع» ليظهر لك أين تحتاجين إلى تدريب.</p>
  <div class="mushaf">${ayahHTML(114, 4)} ${num(4)}</div>${key()}
  ${UNITS.map(u => `<section class="unit"><h2>${u.name}</h2><div class="tiles">${u.rules.map(r => `<button type="button" class="tile" data-rule="${r}"><b class="c-${RULES[r].g}">${RULES[r].name}</b><small>${RULES[r].letters}</small></button>`).join('')}</div></section>`).join('')}`;
  $$('.tile').forEach(b => b.onclick = () => lesson(b.dataset.rule));
  $$('.mushaf .w').forEach(b => b.onclick = () => playWords(114, 4, +b.dataset.w).catch(err));
}
function examples(rule, max) {
  const out = [], seen = new Set();
  for (const x of [...Q].reverse()) for (let a = 1; a <= x.ayat.length; a++) for (const t of ana(x.n, a).sites) {
    if (t.rule !== rule || t.pause) continue; const w2 = ana(x.n, a).letters[t.z].w, k = words(x.n, a).slice(t.w, w2 + 1).join(' ');
    if (seen.has(k)) continue; seen.add(k); out.push({ s: x.n, a, w: t.w, w2, k }); if (out.length >= max) return out;
  }
  return out;
}
function lesson(rule) {
  gen++; A.stop(); const R = RULES[rule], ex = examples(rule, 60), show = ex.filter((_, i) => i % Math.max(1, Math.floor(ex.length / 6)) === 0).slice(0, 6);
  main.innerHTML = `<p><button type="button" id="back">رجوع إلى الكتاب</button></p><h1 class="c-${R.g}">${R.name}</h1><p>${R.def}</p>
  <div class="facts"><div><h3>الحروف أو العلامة</h3><p>${R.letters}</p></div><div><h3>كيف تطبّقينه</h3><p>${R.how}</p></div><div><h3>الخطأ الشائع</h3><p>${R.miss}</p></div></div>
  <h2>أمثلة مسموعة</h2><div class="row" style="max-width:260px">${recSel()}</div><p id="msg" role="status"></p>
  <ul class="list">${show.map((e, i) => `<li class="item"><span class="grow q">${esc(glyph(e.k))}</span><small>${esc(surah(e.s).name)} ${e.a}</small><button type="button" data-p="${i}">استماع</button><button type="button" data-slow="${i}">ببطء</button><button type="button" class="go" data-t="${i}">اقرئيها</button></li>`).join('')}</ul>
  <h2>أين الحكم؟</h2><p>المسي الكلمة التي يبدأ فيها حكم «${R.name}».</p><div id="quiz"></div>`;
  $('#back').onclick = () => { A.stop(); book(); scrollTo(0, 0); };
  $('#f-rec').onchange = e => { P.rec = +e.target.value; DB.save(); };
  $$('[data-p]').forEach(b => b.onclick = () => { const e = show[b.dataset.p]; playWords(e.s, e.a, e.w, e.w2).catch(err); });
  $$('[data-slow]').forEach(b => b.onclick = () => { const e = show[b.dataset.slow]; playWords(e.s, e.a, e.w, e.w2, .65).catch(err); });
  $$('[data-t]').forEach(b => b.onclick = () => { const e = show[b.dataset.t]; P.s = e.s; P.a = P.b = e.a; DB.save(); location.hash = '#recite'; });
  const pool = ex.filter(e => { const n = words(e.s, e.a).length; return n >= 3 && n <= 12; }); let right = 0, total = 0;
  const ask = () => {
    if (!pool.length) { $('#quiz').textContent = 'أمثلة هذا الحكم قليلة في هذا الجزء، فلا يوجد تمرين له.'; return; }
    const e = pool[Math.floor(Math.random() * pool.length)], ok = new Set(ana(e.s, e.a).sites.filter(x => x.rule === rule).flatMap(x => [x.w])); let first = true;
    $('#quiz').innerHTML = `<div class="mushaf">${words(e.s, e.a).map((w, i) => `<button type="button" class="w" data-w="${i}">${esc(glyph(w))}</button>`).join(' ')} ${num(e.a)}</div><p id="qm" role="status">${total ? `أصبتِ ${right} من ${total}` : ''}</p><button type="button" id="nx">آية أخرى</button>`;
    $$('#quiz .w').forEach(b => b.onclick = () => {
      const y = ok.has(+b.dataset.w); if (first) { total++; right += y; first = false; }
      b.classList.add(y ? 'pick' : 'err'); $('#qm').textContent = (y ? 'صحيح. ' : 'ليس هنا، حاولي مرة أخرى. ') + `أصبتِ ${right} من ${total}`;
      if (y) playWords(e.s, e.a, +b.dataset.w).catch(err);
    });
    $('#nx').onclick = ask;
  };
  ask(); scrollTo(0, 0);
}

// ---------- الحفظ بالتكرار ----------
function hifz() {
  const N = surah(P.s).ayat.length; P.a = Math.min(P.a, N); P.b = Math.min(Math.max(P.b, P.a), N);
  main.innerHTML = `<h1>الحفظ بالتكرار</h1>
  <div class="fields">${recSel()}${surSel()}${aySel('f-a', 'من آية', P.a)}${aySel('f-b', 'إلى آية', P.b)}
  <label>تكرار كل آية<input id="f-n" type="number" min="1" max="50" value="${P.n}" inputmode="numeric"></label>
  <label>وقفة لترديدك<select id="f-gap">${[[0, 'بلا وقفة'], [1, 'بطول الآية'], [1.5, 'أطول قليلاً']].map(([v, t]) => `<option value="${v}" ${v === P.gap ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <label>السرعة<select id="f-rate">${[[.75, 'بطيئة'], [1, 'عادية'], [1.25, 'سريعة']].map(([v, t]) => `<option value="${v}" ${v === P.rate ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
  <label class="check"><input type="checkbox" id="f-fade" ${P.fade ? 'checked' : ''}> أخفي الكلمات تدريجياً مع كل تكرار</label>
  <div class="row"><button type="button" class="go" id="start">ابدئي</button><button type="button" id="halt" disabled>إيقاف</button><span id="msg" role="status"></span></div>
  <div class="mushaf" id="txt"></div>${key()}
  <div class="row"><button type="button" class="rec" id="test">سمّعي هذه الآية</button></div>`;
  const draw = () => { $('#txt').innerHTML = Array.from({ length: P.b - P.a + 1 }, (_, i) => `<span data-a="${P.a + i}">${ayahHTML(P.s, P.a + i)} ${num(P.a + i)}</span>`).join(' ');
    $$('#txt .w').forEach(b => b.onclick = () => { if (b.classList.contains('hide')) b.classList.remove('hide'); else if ($('#halt').disabled) playWords(P.s, +b.parentNode.dataset.a, +b.dataset.w).catch(err); }); };
  draw();
  const bind = (id, k, re) => $(id).onchange = e => { P[k] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; if (k === 's') P.a = P.b = 1; if (k === 'n') e.target.value = P.n = Math.min(50, Math.max(1, Math.round(P.n) || 1)); DB.save(); if (re) { gen++; A.stop(); hifz(); } };
  bind('#f-rec', 'rec'); bind('#f-s', 's', 1); bind('#f-a', 'a', 1); bind('#f-b', 'b', 1); bind('#f-n', 'n'); bind('#f-gap', 'gap'); bind('#f-rate', 'rate'); bind('#f-fade', 'fade');
  $('#test').onclick = () => { location.hash = '#recite'; };
  $('#halt').onclick = () => { gen++; A.stop(); $('#start').disabled = false; $('#halt').disabled = true; $('#msg').textContent = ''; $$('.now').forEach(x => x.classList.remove('now')); };
  $('#start').onclick = async () => {
    const g = ++gen, id = recId(), s = P.s; $('#start').disabled = true; $('#halt').disabled = false; draw(); $('#msg').className = ''; $('#msg').textContent = 'جارٍ تحميل التلاوة…';
    try {
      for (let a = P.a; a <= P.b; a++) {
        const c = await A.ayahPcm(id, s, a), seg = (await A.timing(id, s))[a - 1].w, els = $$(`[data-a="${a}"] .w`);
        const order = els.map((_, i) => i).sort(() => Math.random() - .5);
        for (let k = 1; k <= P.n; k++) {
          if (g !== gen) return; $('#msg').textContent = `الآية ${a}، التكرار ${k} من ${P.n}`;
          if (P.fade && P.n > 1) order.forEach((w, i) => els[w].classList.toggle('hide', i < Math.floor(els.length * (k - 1) / (P.n - 1))));
          els[0].scrollIntoView({ block: 'nearest' });
          await A.play(c, 0, 1e9, { rate: P.rate, onTime: t => { const x = seg.findLast(q => q[1] / 1000 <= t); els.forEach((e, i) => e.classList.toggle('now', !!x && i === x[0])); } });
          if (g !== gen) return; els.forEach(e => e.classList.remove('now'));
          if (P.gap) { $('#msg').textContent = 'ردّدي الآن…'; await sleep(c.pcm.length / c.sr / P.rate * P.gap * 1000); } else await sleep(300);
        }
        if (g !== gen) return; els.forEach(e => e.classList.remove('hide'));
      }
      $('#msg').textContent = 'أتممتِ التكرار. سمّعي الآن لتتأكدي من حفظك.';
    } catch (e) { if (g === gen) err(e); }
    if (g === gen) { $('#start').disabled = false; $('#halt').disabled = true; }
  };
}

// ---------- التسميع والتقييم ----------
let R = null;                                        // التسجيل الجاري
const wordOf = (s, a, x) => glyph(words(s, a).slice(x.w, (x.w2 ?? x.w) + 1).join(' '));
function recite() {
  P.a = Math.min(P.a, surah(P.s).ayat.length);
  main.innerHTML = `<h1>سمّعي واعرفي أين تتدربين</h1>
  <div class="fields">${recSel()}${surSel()}${aySel('f-a', 'الآية', P.a)}</div>
  <label class="check"><input type="checkbox" id="f-hide"> أخفي النص، أريد التسميع غيباً</label>
  <div class="mushaf" id="txt">${ayahHTML(P.s, P.a)} ${num(P.a)}</div>${key()}
  <div class="row"><button type="button" id="hear">استمعي للشيخ</button><button type="button" class="rec" id="rec">ابدئي التسجيل</button><button type="button" id="pick">اختاري ملفاً صوتياً</button><input type="file" id="file" accept="audio/*" hidden><div class="meter" hidden><i></i></div></div>
  <p id="msg" role="status">اقرئي الآية كاملة بنَفَس هادئ في مكان بلا ضجيج، والهاتف قريب منك.</p><div id="res"></div>`;
  const re = (id, k) => $(id).onchange = e => { P[k] = +e.target.value; if (k === 's') P.a = 1; P.b = P.a; DB.save(); gen++; A.stop(); R?.cancel(); R = null; recite(); };
  re('#f-rec', 'rec'); re('#f-s', 's'); re('#f-a', 'a');
  $('#f-hide').onchange = e => $$('#txt .w').forEach(w => w.classList.toggle('hide', e.target.checked));
  $$('#txt .w').forEach(b => b.onclick = () => { if (!R) playWords(P.s, P.a, +b.dataset.w).catch(err); });
  $('#hear').onclick = async () => { try { await A.play(await A.ayahPcm(recId(), P.s, P.a)); } catch (e) { err(e); } };
  $('#pick').onclick = () => $('#file').click();
  $('#file').onchange = async e => { const f = e.target.files[0]; if (!f || !needName()) return; try { await judge(await A.decode(f)); } catch (x) { err(x); } };
  $('#rec').onclick = async () => {
    const b = $('#rec'), g = gen;
    if (R) { const r = R; R = null; b.disabled = true; $('.meter').hidden = true; try { await judge(await r.stop()); } catch (e) { err(e); } b.disabled = false; b.textContent = 'سجّلي مرة أخرى'; return; }
    if (!needName()) return;
    try { const r = await A.record(); if (g !== gen) return r.cancel(); R = r; } catch (e) { return err(e); }
    b.textContent = 'أنهيتُ التلاوة'; $('#res').innerHTML = ''; $('#msg').className = ''; $('#msg').textContent = 'التسجيل يعمل الآن. ابدئي التلاوة.'; $('.meter').hidden = false; $('#hear').disabled = true;
    const tick = () => { if (!R || g !== gen) { const h = $('#hear'); if (h) h.disabled = false; return; } $('.meter i').style.width = Math.min(100, R.level() * 500) + '%'; requestAnimationFrame(tick); }; tick();
  };
}
async function judge(clip) {
  const g = gen, s = P.s, a = P.a, id = recId(); $('#msg').className = ''; $('#msg').textContent = 'جارٍ مقارنة تلاوتك بتلاوة الشيخ…'; await sleep(30);
  if (clip.pcm.length / clip.sr > 150) { $('#msg').className = 'note err'; $('#msg').textContent = 'التسجيل أطول من دقيقتين ونصف. سجّلي آية واحدة فقط.'; return; }
  // المقارنة بكل المشايخ المتوفرين معاً أدق من شيخ واحد
  const ids = [id, ...A.INDEX.map(x => x.id).filter(x => x !== id)];
  const refs = (await Promise.all(ids.map(async (q, i) => { try { const c = await A.ayahPcm(q, s, a); return { pcm: await A.to16k(c.pcm, c.sr), segs: (await A.timing(q, s))[a - 1].w }; } catch (e) { if (!i) throw e; return null; } }))).filter(Boolean);
  const s16 = await A.to16k(clip.pcm, clip.sr); if (g !== gen) return;
  const r = evaluate(refs, s16, ana(s, a));
  if (r.error) { $('#msg').className = 'note err'; $('#msg').textContent = 'الصوت منخفض جداً أو التسجيل قصير. قرّبي الهاتف وأعيدي التسجيل.'; return; }
  if (r.mismatch) { $('#msg').className = 'note err'; $('#msg').textContent = 'لم أستطع مطابقة التسجيل مع هذه الآية. تأكدي من رقم الآية ومن هدوء المكان، ثم أعيدي التسجيل. لم تُحسب هذه المحاولة.'; return; }
  const at = { id: Date.now(), t: Date.now(), s, a, tempo: +r.tempo.toFixed(2), words: r.words.filter(w => w.status !== 'ok').map(w => ({ w: w.w, st: w.status })),
    sites: r.sites.map(x => ({ r: x.rule, w: x.w, a: x.a, ok: x.state === 'listen' || x.state === 'near' ? null : +(x.state === 'ok'), src: 'auto' })) };
  score(at); const prev = DB.student().log.filter(x => x.s === s && x.a === a).at(-1);
  DB.addAttempt(at); result(at, r, clip, prev);
}
function score(at) { const j = at.sites.filter(x => x.ok != null), n = j.length + at.words.length; at.score = n ? j.filter(x => x.ok).length / n : 1; }
function feedback(x) {
  const T = TIMED[x.rule]; if (x.state === 'listen') return 'قارني صوتك بصوت الشيخ ثم احكمي على نفسك.';
  if (x.state === 'near') return `قريبة من الحد الأدنى، والمطلوب ${T.need}. قارني صوتك بصوت الشيخ ثم احكمي.`;
  const e = Math.max(1, Math.round(x.est)), h = e === 1 ? 'حركة واحدة' : e === 2 ? 'حركتين' : `${e} حركات`;
  return x.state === 'short' ? `زمنها عندك نحو ${h}، والمطلوب ${T.need}. ${RULES[x.rule].how}` : x.state === 'long' ? `أطلتِ هنا إلى نحو ${h}، والمطلوب حركتان فقط.` : 'المقدار مناسب.';
}
function result(at, r, clip, prev) {
  const { s, a } = at, bad = r.sites.filter((x, i) => at.sites[i].ok === 0), lis = r.sites.filter(x => /listen|near/.test(x.state) && !/izhar_shafawi|madd_iwad/.test(x.rule)), good = r.sites.filter(x => x.state === 'ok' && x.rule !== 'madd_tabii');
  $('#msg').className = ''; $('#msg').textContent = '';
  const item = x => `<li class="item ${x.state === 'ok' ? 'ok' : /listen|near/.test(x.state) ? '' : 'bad'}" data-i="${x.id}"><span class="q">${esc(wordOf(s, a, x))}</span><span class="grow"><b class="c-${RULES[x.rule].g}">${RULES[x.rule].name}</b><br>${esc(feedback(x))}</span><button type="button" data-ref>الشيخ</button><button type="button" data-me>أنا</button><button type="button" data-v="1" aria-pressed="${at.sites[x.id].ok === 1}">صحيحة</button><button type="button" data-v="0" aria-pressed="${at.sites[x.id].ok === 0}">تحتاج تدريباً</button></li>`;
  const wl = r.words.filter(w => w.status !== 'ok');
  $('#res').innerHTML = `<div class="row"><span class="big" id="sc"></span><span class="grow"><b id="sct"></b><br><small id="cmp"></small></span><button type="button" id="mine">استمعي لتلاوتك</button></div>
  ${wl.length ? `<h2>كلمات راجعيها</h2><ul class="list">${wl.map(w => `<li class="item bad" data-w="${w.w}"><span class="q">${esc(glyph(words(s, a)[w.w]))}</span><span class="grow">${w.status === 'skipped' ? 'يبدو أنك تجاوزتِها أو أسرعتِ فيها كثيراً.' : 'نطقها يختلف عن نطق الشيخ. استمعي وقارني.'}</span><button type="button" data-ref>الشيخ</button><button type="button" data-me>أنا</button><button type="button" data-okw>نطقتُها صحيحة</button></li>`).join('')}</ul>` : ''}
  <h2>${bad.length ? 'أحكام تحتاج إلى تدريب' : 'لم يظهر خطأ في الأحكام المقيسة'}</h2>${bad.length ? `<ul class="list">${bad.map(item).join('')}</ul>` : '<p>أحسنتِ. راجعي الأحكام أدناه بأذنك أيضاً.</p>'}
  ${lis.length ? `<h2>احكمي عليها بأذنك</h2><p class="soft">هذه أحكام لا يقيسها الزمن مثل القلقلة والإظهار، أو نتيجتها غير مؤكدة. استمعي للشيخ ثم لنفسك واختاري.</p><ul class="list">${lis.map(item).join('')}</ul>` : ''}
  ${good.length ? `<details><summary>أحكام مقدارها مناسب (${good.length})</summary><ul class="list">${good.map(item).join('')}</ul></details>` : ''}
  <p class="note">التقييم الآلي يقيس الزمن ويقارن الصوت، وقد يخطئ. حكم معلمتك هو المعتمد، ويمكن تصحيح أي نتيجة بالأزرار.</p>
  ${bad.length ? `<div class="row"><button type="button" class="go" id="train">درّبيني على «${RULES[bad[0].rule].name}»</button></div>` : ''}`;
  const paint = () => {
    score(at); $('#sc').textContent = pct(at.score); $('#sct').textContent = at.score >= .9 ? 'تلاوة متقنة' : at.score >= .7 ? 'جيدة، وبقي القليل' : 'تحتاج إلى تدريب';
    $('#cmp').textContent = prev ? `المحاولة السابقة لهذه الآية: ${pct(prev.score)}` : 'هذه أول محاولة مسجّلة لهذه الآية';
    const E = new Set([...at.words.map(w => w.w), ...at.sites.filter(x => x.ok === 0).map(x => x.w)]); $$('#txt .w').forEach((w, i) => { w.classList.remove('hide'); w.classList.toggle('err', E.has(i)); });
  }; paint();
  const me = (t0, t1) => A.play(clip, t0 - .08, t1 + .12).catch(err);
  $('#mine').onclick = () => A.play(clip).catch(err);
  $$('#res [data-i]').forEach(li => {
    const x = r.sites[li.dataset.i], w0 = r.words.find(w => w.w === x.w), w1 = r.words.find(w => w.w === x.w2);
    $('[data-ref]', li).onclick = () => playWords(s, a, x.w, x.w2).catch(err);
    $('[data-me]', li).onclick = () => me(w0?.from ?? 0, w1?.to ?? 1e9);
    $$('[data-v]', li).forEach(b => b.onclick = () => { const k = at.sites[x.id]; k.ok = +b.dataset.v; k.src = P.teacher ? 'teacher' : 'self'; li.className = 'item ' + (k.ok ? 'ok' : 'bad'); $$('[data-v]', li).forEach(c => c.setAttribute('aria-pressed', c === b)); paint(); DB.save(); });
  });
  $$('#res [data-w]').forEach(li => {
    const w = r.words.find(q => q.w === +li.dataset.w); $('[data-ref]', li).onclick = () => playWords(s, a, w.w).catch(err); $('[data-me]', li).onclick = () => me(w.from, w.to);
    $('[data-okw]', li).onclick = () => { at.words = at.words.filter(q => q.w !== w.w); li.remove(); paint(); DB.save(); };
  });
  const t = $('#train'); if (t) t.onclick = () => lesson(bad[0].rule);
  $('#res').scrollIntoView({ block: 'start' });
}

// ---------- التقدّم ----------
function report(st) {
  const L = DB.analyseLog(st); if (!L.skills.length) return `<p class="note">لا توجد تلاوات مسجّلة بعد. سجّلي آية في «التسميع» وستظهر النتائج هنا.</p>`;
  const f = L.focus[0];
  return `${f ? `<p class="note"><b>المهارة التي تحتاج إلى تدريب الآن: ${RULES[f.r].name}</b><br>الإتقان ${pct(f.now)} من ${f.n} موضعاً.</p><div class="row"><button type="button" class="go" data-l="${f.r}">ابدئي التدريب</button></div>` : '<p class="note">لا يوجد حكم متعثّر حتى الآن. واصلي التلاوة.</p>'}
  <h2>الأحكام ومدى التحسّن</h2>${L.skills.filter(x => RULES[x.r]).map(x => { const d = x.before == null ? null : Math.round((x.now - x.before) * 100); return `<div class="skill"><span><b class="c-${RULES[x.r].g}">${RULES[x.r].name}</b><br><small>${x.bad} خطأ من ${x.n}</small></span><div class="bar"><i style="width:${x.now * 100}%"></i></div><span>${pct(x.now)} ${d == null ? '<small>يظهر التحسّن بعد 6 مواضع</small>' : d > 0 ? `<span class="tag ok">تحسّن ${d}</span>` : d < 0 ? `<span class="tag bad">تراجع ${-d}</span>` : '<small>ثابت</small>'}</span></div>`; }).join('')}
  <h2>أكثر المواضع تكراراً للخطأ</h2>${L.spots.length ? `<ul class="list">${L.spots.slice(0, 8).filter(p => surah(p.s)?.ayat[p.a - 1] && RULES[p.r]).map(p => `<li class="item"><span class="q">${esc(glyph(words(p.s, p.a)[p.w] || ''))}</span><span class="grow">${RULES[p.r].name}<br><small>${esc(surah(p.s).name)}، الآية ${p.a}</small></span><span>أخطأت ${p.bad} من ${p.n}</span><span class="tag ${p.last ? 'ok' : 'bad'}">${p.last ? 'صُحّح في آخر مرة' : 'ما زال قائماً'}</span></li>`).join('')}</ul>` : '<p>لا أخطاء مسجّلة.</p>'}
  <h2>نسبة الإتقان يوماً بيوم</h2><div class="days">${L.days.map(d => `<div style="height:${d.rate * 100}%"><span>${pct(d.rate)}</span></div>`).join('')}</div><div class="dlab">${L.days.map(d => `<span>${+d.d.slice(8)}/${+d.d.slice(5, 7)}</span>`).join('')}</div>`;
}
const bindReport = () => $$('[data-l]').forEach(b => b.onclick = () => lesson(b.dataset.l));
function progress() {
  const st = DB.student(); main.innerHTML = `<h1>${st ? `تقدّم ${esc(st.name)}` : 'تقدّمي'}</h1>${st ? report(st) + `<h2>أرسلي تقريرك للمعلمة</h2><p>انسخي الرمز وأرسليه لمعلمتك لتلصقه في صفحتها. يحتوي على النتائج فقط، بلا أي تسجيل صوتي.</p><button type="button" id="cp">نسخ رمز التقرير</button> <span id="msg" role="status"></span>` : '<p>اكتبي اسمك أولاً لنحفظ نتائجك.</p><button type="button" class="go" id="nm">إضافة اسمي</button>'}`;
  bindReport(); if ($('#nm')) $('#nm').onclick = names;
  if ($('#cp')) $('#cp').onclick = () => copy(DB.exportCode(st));
}
async function copy(t) { try { await navigator.clipboard.writeText(t); $('#msg').textContent = 'نُسخ.'; } catch { $('#msg').innerHTML = '<textarea readonly rows="4"></textarea>'; $('#msg textarea').value = t; $('#msg textarea').select(); } }

// ---------- المعلمة ----------
function teacher(open) {
  const D = DB.load(), rows = D.students.map(s => ({ s, L: DB.analyseLog(s) })), agg = {};
  for (const { L } of rows) for (const x of L.skills) if (RULES[x.r]) { const g = agg[x.r] ||= { n: 0, bad: 0, who: 0 }; g.n += x.n; g.bad += x.bad; if (x.now < .8) g.who++; }
  const top = Object.entries(agg).filter(([, g]) => g.bad).sort((a, b) => b[1].bad / b[1].n - a[1].bad / a[1].n).slice(0, 5), st = D.students.find(x => x.id === open);
  main.innerHTML = `<h1>صفحة المعلمة</h1>
  <label class="check"><input type="checkbox" id="tm" ${P.teacher ? 'checked' : ''}> أنا أراجع الآن: سجّلي أحكامي على التلاوة باسم المعلمة</label>
  ${top.length ? `<h2>ما يحتاج إليه الصف</h2>${top.map(([r, g]) => `<div class="skill"><b class="c-${RULES[r].g}">${RULES[r].name}</b><div class="bar"><i style="width:${(1 - g.bad / g.n) * 100}%"></i></div><span>${pct(1 - g.bad / g.n)} <small>${g.who} دون 80٪</small></span></div>`).join('')}` : ''}
  <h2>الطالبات</h2>${rows.length ? `<ul class="list">${rows.map(({ s, L }) => `<li class="item"><b class="grow">${esc(s.name)}</b><span>${s.log.length} تلاوة</span><small>${L.focus[0] ? 'تحتاج: ' + RULES[L.focus[0].r]?.name : ''}</small><button type="button" data-o="${esc(s.id)}">التقرير</button><button type="button" data-d="${esc(s.id)}">حذف</button></li>`).join('')}</ul>` : '<p class="soft">لا توجد طالبات بعد. الصقي رمز تقرير، أو أضيفي طالبة على هذا الجهاز.</p>'}
  <div class="row"><button type="button" id="nm">إضافة طالبة</button></div>
  <label>رمز تقرير من جهاز طالبة<textarea id="code" rows="3" dir="ltr"></textarea></label><div class="row"><button type="button" class="go" id="imp">استيراد التقرير</button><span id="msg" role="status"></span></div>
  ${st ? `<section id="rep"><h1>${esc(st.name)}</h1>${report(st)}</section>` : ''}`;
  $('#tm').onchange = e => { P.teacher = e.target.checked; DB.save(); }; $('#nm').onclick = names;
  $$('[data-o]').forEach(b => b.onclick = () => { teacher(b.dataset.o); $('#rep').scrollIntoView(); });
  $$('[data-d]').forEach(b => b.onclick = () => { if (b.dataset.sure) { D.students = D.students.filter(x => x.id !== b.dataset.d); if (D.current === b.dataset.d) D.current = null; DB.save(); who(); teacher(); } else { b.dataset.sure = 1; b.textContent = 'تأكيد الحذف'; } });
  $('#imp').onclick = () => { try { const x = DB.importCode($('#code').value); teacher(x.id); $('#rep').scrollIntoView(); } catch { $('#msg').textContent = 'الرمز غير صالح أو ناقص. انسخيه كاملاً مرة أخرى.'; } };
  bindReport();
}

// ---------- الاسم والتنقل ----------
const who = () => { $('#who').textContent = DB.student()?.name || 'اكتبي اسمك'; };
function needName() { if (DB.student()) return true; names(); return false; }
function names() {
  const D = DB.load(); dlg.innerHTML = `<h2 style="margin-top:0">من تقرأ الآن؟</h2>${D.students.length ? `<ul class="list">${D.students.map(s => `<li><button type="button" data-id="${esc(s.id)}" style="width:100%">${esc(s.name)}</button></li>`).join('')}</ul>` : ''}
  <form><label>اسم جديد (الاسم الأول أو لقب يكفي)<input id="nn" maxlength="30" required autocomplete="off"></label><div class="row"><button class="go">حفظ</button><button type="button" id="x">إغلاق</button></div><small>يُحفظ الاسم والنتائج في هذا الجهاز فقط، ولا يُحفظ التسجيل الصوتي ولا يُرسل.</small></form>`;
  const end = () => { dlg.close(); who(); if (/progress|teacher/.test(location.hash)) route(); };
  $$('[data-id]', dlg).forEach(b => b.onclick = () => { D.current = b.dataset.id; DB.save(); end(); });
  $('form', dlg).onsubmit = e => { e.preventDefault(); const v = $('#nn').value.trim(); if (v) { DB.addStudent(v); end(); } };
  $('#x').onclick = () => dlg.close(); dlg.showModal();
}
function route() {
  gen++; A.stop(); R?.cancel(); R = null; const h = location.hash.slice(1) || 'book', V = { book, hifz, recite, progress, teacher: () => teacher() };
  $$('nav a').forEach(a => a.getAttribute('href') === '#' + (V[h] ? h : 'book') ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  (V[h] || book)(); scrollTo(0, 0);
}
$('#who').onclick = names; addEventListener('hashchange', route);
try { [Q] = await Promise.all([fetch('data/quran.json').then(r => r.json()), A.init()]); who(); route(); }
catch (e) { console.error(e); main.innerHTML = '<p class="note err">تعذّر فتح الكتاب. تأكدي من الاتصال ثم أعيدي تحميل الصفحة.</p>'; }
