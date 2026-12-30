// يبني audio/ من تلاوات everyayah.com وتوقيت الكلمات من api.quran.com
// node tools/build-audio.mjs WORKDIR   (WORKDIR/raw/ID/SSSAAA.f32 بتردد 16k، WORKDIR/mp3/ID/SSSAAA.mp3، WORKDIR/seg/ID-S.json)
import fs from 'node:fs'; import { execFile } from 'node:child_process'; import { promisify } from 'node:util';
import { spectra, speechBounds, FRAME } from '../js/engine.js';
const run = promisify(execFile), W = process.argv[2], out = new URL('../audio/', import.meta.url).pathname;
const REC = [[6, 'husary', 'محمود خليل الحصري (مرتّل)'], [12, 'muallim', 'محمود خليل الحصري (المصحف المعلّم)'], [7, 'afasy', 'مشاري راشد العفاسي']];
const Q = JSON.parse(fs.readFileSync(new URL('../data/quran.json', import.meta.url)));
const id = (s, a) => String(s).padStart(3, 0) + (a ? String(a).padStart(3, 0) : ''), SR = 24000, jobs = [];
export function segments(W, r, s, a) {
  const b = new Uint8Array(fs.readFileSync(`${W}/raw/${r}/${id(s, a)}.f32`)), pcm = new Float32Array(b.buffer), q = speechBounds(spectra(pcm).db);
  const g = JSON.parse(fs.readFileSync(`${W}/seg/${r}-${s}.json`)).audio_files[a - 1].segments.map(x => [x[0], x[2], x[3]]);
  g[0][1] = Math.min(g[0][1], q.from * FRAME * 1000); g.at(-1)[2] = Math.max(g.at(-1)[2], q.to * FRAME * 1000);
  for (let i = 1; i < g.length; i++) g[i][1] = g[i - 1][2];
  return { pcm, g, from: Math.max(0, Math.min(q.from * FRAME, g[0][1] / 1000) - .1), to: Math.min(pcm.length / 16000, g.at(-1)[2] / 1000 + .3) };
}
if (process.argv[1].endsWith('build-audio.mjs')) {
  for (const [r, name] of REC) { fs.mkdirSync(out + name, { recursive: true }); const idx = [];
    for (const x of Q) { let t = 0; const ayat = [], parts = [];
      x.ayat.forEach((_, i) => { const k = segments(W, r, x.n, i + 1), d = Math.round((k.to - k.from) * SR) / SR;
        ayat.push({ t: [+t.toFixed(3), +(t + d).toFixed(3)], w: k.g.map(([w, a, b]) => [w, Math.max(0, Math.round(a - k.from * 1000)), Math.round(b - k.from * 1000)]) }); t += d;
        parts.push([`${W}/mp3/${r}/${id(x.n, i + 1)}.mp3`, k.from, d]); });
      idx.push({ s: x.n, ayat });
      jobs.push([...parts.flatMap(([f]) => ['-i', f]), '-filter_complex', parts.map(([, a, d], i) => `[${i}:a]aresample=${SR},aformat=channel_layouts=mono,apad,atrim=start_sample=${Math.round(a * SR)}:end_sample=${Math.round(a * SR) + Math.round(d * SR)},asetpts=PTS-STARTPTS[a${i}]`).join(';') + ';' + parts.map((_, i) => `[a${i}]`).join('') + `concat=n=${parts.length}:v=0:a=1[o]`, '-map', '[o]', '-ac', '1', '-b:a', '40k', '-map_metadata', '-1', `${out}${name}/${id(x.n)}.mp3`]);
    }
    fs.writeFileSync(`${out}${name}.json`, '[\n' + idx.map(x => JSON.stringify(x)).join(',\n') + '\n]\n');
  }
  fs.writeFileSync(out + 'index.json', JSON.stringify(REC.map(([, id, name]) => ({ id, name }))));
  await Promise.all([0, 1, 2, 3].map(async () => { for (let j; j = jobs.pop();) await run('ffmpeg', ['-v', 'error', '-y', ...j]); }));
  console.log('تم');
}
