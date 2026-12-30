// يبني data/quran.json من حزمة quran-json (نص مجمع الملك فهد عبر quranenc.com)
import fs from 'node:fs';
const Q = JSON.parse(fs.readFileSync(process.argv[2]));
const S = [1, ...Array.from({ length: 37 }, (_, i) => 78 + i)];
const out = S.map(n => ({ n, name: Q[n - 1].name, ayat: Q[n - 1].verses.map(v => v.text) }));
fs.writeFileSync(new URL('../data/quran.json', import.meta.url), '[\n' + out.map(x => JSON.stringify(x)).join(',\n') + '\n]\n');
console.log(out.length, 'سورة', out.reduce((a, x) => a + x.ayat.length, 0), 'آية');
