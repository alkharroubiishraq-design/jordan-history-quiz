// محرّك أحكام التجويد (رواية حفص) — يعمل على نص مصحف المدينة بترميز مجمع الملك فهد.
// في هذا الترميز شكلُ التنوين والسكون نفسه يدلّ على الحكم:
//   ۡ (06E1) سكون = إظهار، النون/الميم العارية = إخفاء أو إدغام، ۢ/ۭ = إقلاب، ْ (0652) = حرف لا يُنطق.
const MARK = /[\u064B-\u065F\u06D6-\u06DC\u06DF-\u06E4\u06E7-\u06ED]/;
const PAUSE = /[\u06D6-\u06DB]/;
const HAMZA = /[ءأإؤئ\u0654\u0655]/;
const CLOSED = /[\u064B\u064C\u064D]/, OPEN = /[\u0656\u0657\u065E]/;
const VOWEL = /[\u064B-\u0650\u0656\u0657\u065E]/;
const FATHA = '\u064E', DAMMA = '\u064F', KASRA = '\u0650', SHADDA = '\u0651', SUKUN = '\u06E1',
  SILENT = '\u0652', MADDAH = '\u0653', IQLAB = /[\u06E2\u06ED]/, SMALL_ALIF = '\u0670';

/** يقسم الكلمة إلى حروف: كل حرف مع حركاته. الألف الخنجرية والواو والياء الصغيرتان حروف مستقلة. */
export function lettersOf(words) {
  const out = [];
  words.forEach((w, wi) => {
    let cur = null;
    [...w].forEach((c, ci) => {
      if (c === '\u06DE' || c === '\u06E9') return;                 // علامتا الحزب والسجدة
      if (MARK.test(c) && cur) { cur.m += c; cur.e = ci + 1; return; }
      if (c === '\u0640') {                                          // التطويل حامل لا حرف
        cur = { b: c, m: '', w: wi, s: ci, e: ci + 1, carrier: true }; out.push(cur); return;
      }
      cur = { b: c, m: '', w: wi, s: ci, e: ci + 1 }; out.push(cur);
    });
  });
  // حامل عليه همزة (مثل ـَٔ) = همزة منطوقة، وإلا يُحذف
  return out.filter(l => !l.carrier || /[\u0654\u0655]/.test(l.m)).map(l => (l.carrier && (l.b = 'ء'), l));
}

const isHamza = l => l && HAMZA.test(l.b + l.m);
const bare = l => !VOWEL.test(l.m) && !l.m.includes(SHADDA) && !l.m.includes(SUKUN) && !l.m.includes(SILENT) && !IQLAB.test(l.m);
const vowelOf = l => !l ? '' : l.m.includes(FATHA) ? 'a' : l.m.includes(DAMMA) ? 'u' : l.m.includes(KASRA) ? 'i' : '';

/** يحلّل آية (مصفوفة كلمات) ويعيد مواضع الأحكام + وزناً زمنياً تقديرياً لكل حرف (بالحركات). */
export function analyse(words) {
  const L = lettersOf(words), sites = [];
  const lastW = words.length - 1;
  const add = (rule, a, z, extra) => sites.push({ rule, a, z, w: L[a].w, ...extra });
  L.forEach(l => { l.t = l.m.includes(SHADDA) ? 1.5 : l.m.includes(SUKUN) ? .7 : 1; });

  // الحروف التي لا تُنطق
  L.forEach((l, i) => {
    const n = L[i + 1], p = L[i - 1];
    if (l.b === 'ٱ') l.silent = i > 0;
    if (l.m.includes(SILENT) || (l.m.includes('\u06E0') && l.w !== lastW)) l.silent = true;
    if (/[وىي]/.test(l.b) && bare(l) && n && n.b === SMALL_ALIF && n.w === l.w) l.silent = true;
    if (/[اى]/.test(l.b) && p && p.w === l.w && (CLOSED.test(p.m) || OPEN.test(p.m) || IQLAB.test(p.m))) { l.silent = true; l.iwad = true; }
    if (l.b === 'ل' && p && p.b === 'ٱ' && bare(l) && n && n.m.includes(SHADDA)) l.silent = true;
    if (l.silent) l.t = 0;
  });
  const next = i => { let j = i + 1; while (j < L.length && L[j].silent) j++; return j < L.length ? j : -1; };
  const crossPause = (a, b) => L.slice(a, b).some(l => PAUSE.test(l.m));
  // الحرف الأخير الموقوف عليه (صلة الهاء تسقط وقفاً)
  let end = L.length - 1;
  while (end > 0 && ((L[end].silent && !L[end].iwad) || /[ۥۦ]/.test(L[end].b))) { L[end].t = 0; L[end].drop = true; end--; }

  // المدود
  const maddLetter = i => {
    const l = L[i]; if (l.silent || l.drop) return false;
    let j = i - 1; while (j >= 0 && L[j].silent) j--;
    const v = j >= 0 && L[j].w === l.w ? vowelOf(L[j]) : '';
    if (l.b === SMALL_ALIF || /[ۥۦ]/.test(l.b)) return true;
    if (!bare(l)) return false;
    return (/[اى]/.test(l.b) && v === 'a') || (l.b === 'و' && v === 'u') || (/[ىي]/.test(l.b) && v === 'i');
  };
  L.forEach((l, i) => { l.madd = maddLetter(i); });
  L.forEach((l, i) => {
    if (isHamza(l) && l.b !== 'ء' && l.m.includes(MADDAH)) { l.t = 2; add('madd_tabii', i, i); return; } // مد البدل (أٓ)
    if (!l.madd) return;
    const n = L[i + 1], sameWord = n && n.w === l.w;
    const from = i > 0 && L[i - 1].w === l.w ? i - 1 : i;
    if (n && !sameWord && n.b === 'ٱ') { l.t = 0; l.madd = false; return; }   // يسقط لالتقاء الساكنين
    if (l.m.includes(MADDAH)) {
      const word = words[l.w];
      const particle = /^(وَ|فَ)?(هَـٰٓ|يَـٰٓ)/.test(word) && L.slice(0, i).filter(x => x.w === l.w).length <= 2;
      const ni = next(i), nn = L[ni];
      const sameWord = nn && nn.w === l.w;
      if (!nn || i >= end) { l.t = 1; add('madd_tabii', from, i); }          // وقفاً: مد طبيعي
      else if (sameWord && isHamza(nn) && !particle) { l.t = 4; add('madd_muttasil', from, i); }
      else if (sameWord && !isHamza(nn)) { l.t = 6; add('madd_lazim', from, i); }
      else { l.t = 4; add('madd_munfasil', from, i, { pause: crossPause(i, i + 1) }); }
    } else if (i === end - 1 && !L[end].iwad && !isHamza(L[end])) { l.t = 4; add('madd_arid', from, i); }
    else if (i === end - 1 && isHamza(L[end])) { l.t = 4; add('madd_muttasil', from, i); }
    else { l.t = 1; add('madd_tabii', from, i); }
  });
  if (L[end].iwad) { L[end].t = 1.5; add('madd_iwad', end - 1, end); }
  const pe = L[end - 1];
  if (pe && /[وي]/.test(pe.b) && pe.m.includes(SUKUN) && vowelOf(L[end - 2]) === 'a') { pe.t = 3; add('madd_lin', end - 2, end - 1); }

  // النون الساكنة والتنوين، والميم الساكنة
  const merged = new Set();
  L.forEach((l, i) => {
    if (i >= end || l.silent) return;
    const tan = CLOSED.test(l.m) || OPEN.test(l.m);
    const nun = l.b === 'ن' && !VOWEL.test(l.m) && !l.m.includes(SHADDA);
    const iq = IQLAB.test(l.m);
    if (tan || nun || iq) {
      const j = next(i); if (j < 0) return;
      const n = L[j], k = { pause: crossPause(i, j) };
      if (n.b === 'ٱ') return;
      if (iq) { l.t = 2.5; add('iqlab', i, j, k); return; }
      if (nun && l.m.includes(SUKUN) || CLOSED.test(l.m)) { if (/[ءأإؤئهعحغخ]/.test(n.b) || isHamza(n)) add('izhar', i, j, k); return; }
      if (/[ينمو]/.test(n.b)) { l.t = tan ? 1.5 : .5; n.t = 2.5; merged.add(j); add('idgham_ghunnah', i, j, k); }
      else if (/[لر]/.test(n.b)) { l.t = tan ? .6 : 0; merged.add(j); add('idgham_bila_ghunnah', i, j, k); }
      else { l.t = tan ? 2.5 : 2; add('ikhfa', i, j, k); }
    } else if (l.b === 'م' && !VOWEL.test(l.m) && !l.m.includes(SHADDA)) {
      const j = next(i); if (j < 0) return; const n = L[j], k = { pause: crossPause(i, j) };
      if (l.m.includes(SUKUN)) add('izhar_shafawi', i, i, k);
      else if (n.b === 'م') { l.t = .5; n.t = 2.5; merged.add(j); add('idgham_shafawi', i, j, k); }
      else if (n.b === 'ب') { l.t = 2; add('ikhfa_shafawi', i, j, k); }
    }
  });
  L.forEach((l, i) => {
    if (/[نم]/.test(l.b) && l.m.includes(SHADDA) && !merged.has(i) && i > 0) { l.t = 2.5; add('ghunnah', i, i); }
    if (/[قطبجد]/.test(l.b)) {
      if (i === end) add('qalqalah_kubra', i, i);
      else if (l.m.includes(SUKUN)) add('qalqalah_sughra', i, i);
    }
  });
  sites.sort((x, y) => x.a - y.a || x.z - y.z);
  return { letters: L, sites };
}
