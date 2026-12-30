// قياس دقة المحرّك: قارئ خارج المراجع يؤدي دور الطالبة، سليماً ثم بأخطاء مصطنعة.
// node tools/bench.mjs WORKDIR STUDENT_ID SPLIT(0-3)
import fs from 'node:fs'; import { evaluate, TIMED } from '../js/engine.js'; import { analyse } from '../js/rules.js'; import { segments } from './build-audio.mjs';
const [, , W, S, split] = process.argv, Q = JSON.parse(fs.readFileSync(new URL('../data/quran.json', import.meta.url))), all = [];
for (const x of Q) x.ayat.forEach((t, i) => all.push([x.n, i + 1, t]));
const c = {}, inc = (k, ok) => { (c[k] ||= [0, 0])[1]++; if (ok) c[k][0]++; }, cut = (p, a, b) => { a = Math.floor(a * 16000); b = Math.floor(b * 16000); const n = new Float32Array(p.length - (b - a)); n.set(p.subarray(0, a)); n.set(p.subarray(b), a); return n; };
const refsOf = (s, a) => [6, 12, 7].map(r => { const k = segments(W, r, s, a); return { pcm: k.pcm, segs: k.g }; });
all.forEach(([s, a, t], k) => {
  if (k % 4 !== +split || k % 8 > 5 && k % 3) return; const me = segments(W, S, s, a), ana = analyse(t.split(' ')); if (me.pcm.length > 16000 * 14) return;
  const refs = refsOf(s, a), r = evaluate(refs, me.pcm, ana); inc('سليم: رُفض خطأً', r.mismatch); if (r.mismatch) return;
  r.words.forEach(w => inc('سليم: كلمة أُبلغ عنها', w.status !== 'ok'));
  r.sites.forEach(x => { const T = TIMED[x.rule]; if (!T || x.state === 'listen') return; const g = /madd/.test(x.rule) ? 'مد' : 'غنة'; if (T.max) inc('سليم: طبيعي عُدّ طويلاً', x.state === 'long'); else if (!T.free) { inc(`سليم: ${g} عُدّ قصيراً`, x.state === 'short'); inc(`سليم: ${g} قريب`, x.state === 'near'); } });
  const [s2, a2] = all[(k + 9) % all.length], o = segments(W, S, s2, a2).pcm; if (o.length < 16000 * 14) inc('آية أخرى: اكتُشفت', evaluate(refs, o, ana).mismatch);
  if (me.g.length > 3) { const i = 1 + k % (me.g.length - 2), q = evaluate(refs, cut(me.pcm, me.g[i][1] / 1000, me.g[i][2] / 1000), ana); inc('كلمة محذوفة: اكتُشفت', q.mismatch || q.words.some(w => w.status !== 'ok' && Math.abs(w.w - i) <= 1)); }
  // الموضع يُحدَّد من توقيت القارئ نفسه لا من نتيجة المحاذاة بالمشايخ
  const self = evaluate([{ pcm: me.pcm, segs: me.g }], me.pcm, ana).sites.filter(x => x.ratio && TIMED[x.rule] && !TIMED[x.rule].max && !TIMED[x.rule].free);
  if (self.length) { const x = self[k % self.length], L = x.to - x.from, y = evaluate(refs, cut(me.pcm, x.from + L * .2, x.to - L * .2), ana).sites[x.id], g = /madd/.test(x.rule) ? 'مد' : 'غنة'; inc(`${g} مقصوص 60٪: قصير`, y.state === 'short'); inc(`${g} مقصوص 60٪: قصير أو قريب`, /short|near|listen/.test(y.state)); }
});
console.log(JSON.stringify(c));
