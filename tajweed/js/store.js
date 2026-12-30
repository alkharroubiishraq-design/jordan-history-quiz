// سجل الطالبات — محفوظ في هذا الجهاز فقط (localStorage)
const KEY = 'tajweed-book-v1';
let mem = null;
export function load() {
  if (mem) return mem;
  try { mem = JSON.parse(localStorage.getItem(KEY)); } catch { }
  return mem ||= { students: [], current: null, prefs: {} };
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); return true; } catch { return false; } }
export const student = () => load().students.find(s => s.id === mem.current) || null;
export function addStudent(name) {
  const s = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, log: [] };
  load().students.push(s); mem.current = s.id; save(); return s;
}
/** محاولة = {id,t,s,a,score,tempo,words:[{w,st}],sites:[{r,w,a,ok,src,x}]}؛ ok: 1 صحيح، 0 خطأ، null لم يُحكم عليه */
export function addAttempt(at) { const s = student(); s.log.push(at); if (s.log.length > 600) s.log.shift(); save(); }

const rate = l => l.length ? l.filter(x => x.ok).length / l.length : null;
export function analyseLog(st) {
  const rules = {}, spots = {}, days = {};
  for (const at of st.log) {
    const d = new Date(at.t), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    for (const x of at.sites) {
      if (x.ok == null) continue;
      (rules[x.r] ||= []).push({ ok: x.ok, t: at.t }); (days[day] ||= []).push(x);
      const k = [at.s, at.a, x.w, x.r, x.a].join(':'), p = spots[k] ||= { s: at.s, a: at.a, w: x.w, r: x.r, n: 0, bad: 0, last: 1 };
      p.n++; if (!x.ok) p.bad++; p.last = x.ok;
    }
  }
  const skills = Object.entries(rules).map(([r, l]) => {
    const h = l.length >> 1;
    return { r, n: l.length, bad: l.filter(x => !x.ok).length, rate: rate(l), before: l.length >= 6 ? rate(l.slice(0, h)) : null, now: l.length >= 6 ? rate(l.slice(h)) : rate(l) };
  }).sort((a, b) => a.now - b.now || b.n - a.n);
  return {
    skills, spots: Object.values(spots).filter(p => p.bad).sort((a, b) => b.bad - a.bad || a.last - b.last),
    days: Object.entries(days).sort().slice(-14).map(([d, l]) => ({ d, rate: rate(l), n: l.length })),
    focus: skills.filter(x => x.n >= 3 && x.now < .8).slice(0, 3),
  };
}
export const exportCode = st => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ v: 1, st }))));
export function importCode(code) {
  const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.trim()), c => c.charCodeAt(0)))), x = o.st;
  if (o.v !== 1 || typeof x?.id !== 'string' || typeof x.name !== 'string' || !Array.isArray(x.log)) throw Error('bad');
  const num = v => Number.isFinite(v) ? v : 0, ok = v => v === 1 || v === 0 ? v : null;
  const st = { id: x.id.slice(0, 40), name: x.name.slice(0, 40), log: x.log.slice(-600).map(a => ({ id: num(a.id), t: num(a.t), s: num(a.s), a: num(a.a), score: num(a.score), words: (a.words || []).map(w => ({ w: num(w.w), st: String(w.st) })), sites: (a.sites || []).map(y => ({ r: String(y.r), w: num(y.w), a: num(y.a), ok: ok(y.ok), src: String(y.src) })) })) };
  const L = load().students, i = L.findIndex(y => y.id === st.id); if (i >= 0) L[i] = st; else L.push(st); save(); return st;
}
