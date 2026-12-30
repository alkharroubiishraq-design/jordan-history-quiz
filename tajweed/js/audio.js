// تشغيل مقاطع الشيخ وتسجيل الطالبة
import { SR } from './engine.js';
export let INDEX = null;                    // audio/index.json: [{id,name}]
const meta = {}, buf = new Map();
let ctx; const AC = () => ctx ||= new (window.AudioContext || window.webkitAudioContext)();
export async function init() { INDEX = await (await fetch('audio/index.json')).json(); return INDEX; }
export async function timing(rec, s) { meta[rec] ||= fetch(`audio/${rec}.json`).then(r => r.json()); return (await meta[rec]).find(x => x.s === s).ayat; }
async function surah(rec, s) {
  const k = rec + s;
  if (!buf.has(k)) {
    if (buf.size > 5) buf.delete(buf.keys().next().value);
    const p = fetch(`audio/${rec}/${String(s).padStart(3, '0')}.mp3`).then(r => { if (!r.ok) throw Error('audio'); return r.arrayBuffer(); }).then(b => AC().decodeAudioData(b));
    buf.set(k, p); p.catch(() => buf.delete(k));
  }
  return buf.get(k);
}
/** عيّنات آية واحدة من تلاوة الشيخ */
export async function ayahPcm(rec, s, a) {
  const b = await surah(rec, s), [t0, t1] = (await timing(rec, s))[a - 1].t;
  return { pcm: b.getChannelData(0).subarray(Math.floor(t0 * b.sampleRate), Math.floor(t1 * b.sampleRate)), sr: b.sampleRate };
}
export async function to16k(pcm, sr) {
  if (sr === SR) return Float32Array.from(pcm);
  const o = new OfflineAudioContext(1, Math.ceil(pcm.length * SR / sr), SR), b = o.createBuffer(1, pcm.length, sr);
  b.copyToChannel(Float32Array.from(pcm), 0); const n = o.createBufferSource(); n.buffer = b; n.connect(o.destination); n.start();
  return (await o.startRendering()).getChannelData(0);
}
function wav(pcm, sr) {
  const v = new DataView(new ArrayBuffer(44 + pcm.length * 2)), W = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  W(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); W(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); W(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return new Blob([v], { type: 'audio/wav' });
}
const el = new Audio(); el.preservesPitch = true; let done = null, url;
export function stop() { el.pause(); done?.(false); done = null; }
/** يشغّل مقطعاً ويعيد true إذا اكتمل */
export function play({ pcm, sr }, t0 = 0, t1 = 1e9, { rate = 1, onTime } = {}) {
  stop(); URL.revokeObjectURL(url);
  const part = pcm.subarray(Math.max(0, Math.floor(t0 * sr)), Math.min(pcm.length, Math.floor(t1 * sr)));
  el.src = url = URL.createObjectURL(wav(part, sr)); el.playbackRate = rate;
  return new Promise((ok, no) => {
    done = ok; let live = true;
    const tick = () => { if (!live || done !== ok) return; onTime?.(t0 + el.currentTime); requestAnimationFrame(tick); };
    el.onended = () => { live = false; if (done === ok) done = null; ok(true); };
    el.play().then(tick, e => { live = false; if (done === ok) { done = null; no(e); } });
  });
}
export async function decode(blob) {
  const b = await AC().decodeAudioData(await blob.arrayBuffer()), m = new Float32Array(b.length);
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < m.length; i++) m[i] += d[i] / b.numberOfChannels; }
  return { pcm: m, sr: b.sampleRate };
}
/** يبدأ التسجيل ويعيد {stop()->clip, level()} */
export async function record() {
  stop();
  // إلغاء الضجيج يشوّه الغنّة والمد الطويل، لذلك هو مغلق
  const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
  await AC().resume(); const an = AC().createAnalyser(); an.fftSize = 1024; const src = AC().createMediaStreamSource(st); src.connect(an);
  const mr = new MediaRecorder(st), ch = []; mr.ondataavailable = e => ch.push(e.data); mr.start(250);
  const d = new Float32Array(1024);
  const end = () => { src.disconnect(); st.getTracks().forEach(t => t.stop()); };
  return {
    level() { an.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((a, x) => a + x * x, 0) / d.length); },
    stop: () => new Promise((ok, no) => { mr.onstop = () => { end(); decode(new Blob(ch, { type: mr.mimeType })).then(ok, no); }; mr.stop(); }),
    cancel() { mr.ondataavailable = mr.onstop = null; if (mr.state !== 'inactive') mr.stop(); end(); },
  };
}
