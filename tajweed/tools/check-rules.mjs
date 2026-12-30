// يقارن محرّك الأحكام بملف cpfair/quran-tajweed المرجعي: node check-rules.mjs quran.json tajweed.json
import fs from 'node:fs';
import { analyse } from '../js/rules.js';
const Q = JSON.parse(fs.readFileSync(process.argv[2])), T = JSON.parse(fs.readFileSync(process.argv[3]));
const surahs = [1, ...Array.from({ length: 37 }, (_, i) => 78 + i)];
const M = { ghunnah: 'ghunnah', idghaam_ghunnah: 'idgham_ghunnah', idghaam_no_ghunnah: 'idgham_bila_ghunnah', idghaam_shafawi: 'idgham_shafawi',
  ikhfa: 'ikhfa', ikhfa_shafawi: 'ikhfa_shafawi', iqlab: 'iqlab', madd_muttasil: 'madd_muttasil', madd_munfasil: 'madd_munfasil', madd_6: 'madd_lazim', qalqalah: 'qalqalah', madd_246: 'madd_stop' };
const norm = { qalqalah_kubra: 'qalqalah', qalqalah_sughra: 'qalqalah', madd_arid: 'madd_stop', madd_lin: 'madd_stop' };
let same = 0, diff = {};
for (const s of surahs) for (const v of Q[s - 1].verses) {
  const mine = {}, ref = {};
  for (const x of analyse(v.text.split(' ')).sites) { const r = norm[x.rule] || x.rule; if (Object.values(M).includes(r)) mine[r] = (mine[r] || 0) + 1; }
  const t = T.find(x => x.surah === s && x.ayah === v.id);
  const bas = v.id === 1 && s !== 1 ? 39 : 0; // البسملة مدمجة في الآية الأولى هناك
  for (const a of t.annotations) if (a.start >= bas && M[a.rule]) ref[M[a.rule]] = (ref[M[a.rule]] || 0) + 1;
  for (const r of new Set(Object.values(M))) {
    const d = (mine[r] || 0) - (ref[r] || 0);
    if (d) (diff[r] ||= []).push(`${s}:${v.id} ${d > 0 ? '+' : ''}${d} ${v.text}`); else same++;
  }
}
console.log('match', same);
for (const [r, l] of Object.entries(diff)) { console.log('\n', r, l.length); l.slice(0, 9).forEach(x => console.log('  ', x)); }
