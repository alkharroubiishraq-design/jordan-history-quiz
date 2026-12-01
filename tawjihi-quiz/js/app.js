(function () {
  var LETTERS = ["أ", "ب", "ج", "د"];
  var SUBJECTS = window.SUBJECTS || [];
  var UPCOMING = window.UPCOMING_SUBJECTS || [];
  var app = document.getElementById("app");

  var state = { screen: "home", subject: null };

  /* ---------- أدوات ---------- */
  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function formatQ(text) {
    return escapeHtml(text).replace(/§(.+?)§/g, "<mark>$1</mark>");
  }
  function shuffled(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  /* يخلط ترتيب الخيارات (أ، ب، ج، د) حتى لا يتكرّر موضع الإجابة الصحيحة */
  function shuffleOptions(q) {
    var order = shuffled([0, 1, 2, 3].slice(0, q.o.length));
    return { q: q.q, lesson: q.lesson, o: order.map(function (i) { return q.o[i]; }), c: order.indexOf(q.c) };
  }
  function totalQuestions(S) {
    return S.lessons.reduce(function (n, L) { return n + L.questions.length; }, 0);
  }
  function findSubject(id) {
    for (var i = 0; i < SUBJECTS.length; i++) if (SUBJECTS[i].id === id) return SUBJECTS[i];
    return null;
  }
  function getBest(id) {
    try { var v = localStorage.getItem("best:" + id); return v === null ? null : parseInt(v, 10); } catch (e) { return null; }
  }
  function saveBest(id, pct) {
    try { var b = getBest(id); if (b === null || pct > b) localStorage.setItem("best:" + id, String(pct)); } catch (e) {}
  }
  function toTop() { window.scrollTo({ top: 0, behavior: "smooth" }); }

  function sealSVG() {
    return '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M10 30 L20 12 L28 12 L38 30 L30 30 L24 18 L18 30 Z" fill="currentColor" opacity=".9"/>' +
      '<rect x="14" y="32" width="20" height="4" rx="1.5" fill="currentColor" opacity=".6"/></svg>';
  }
  function checkSVG() {
    return '<svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M3 8.5L6.2 11.5L13 4.5" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function masthead(eyebrow, title, sub, chip) {
    return '<header class="masthead">' +
      '<div class="seal" style="color:var(--gold)">' + sealSVG() + '</div>' +
      '<div class="masthead-text">' +
        '<span class="eyebrow">' + eyebrow + '</span>' +
        '<h1>' + escapeHtml(title) + '</h1>' +
        '<p>' + sub + '</p>' +
      '</div>' + (chip ? '<div class="progress-chip">' + chip + '</div>' : '') +
    '</header>';
  }

  /* ---------- التنقل (hash) ---------- */
  function route() {
    var id = decodeURIComponent((location.hash || "").replace(/^#\/?/, ""));
    var S = id ? findSubject(id) : null;
    if (S) openSubject(S); else { state = { screen: "home", subject: null }; }
    render();
  }
  function openSubject(S) {
    var selected = {};
    S.lessons.forEach(function (L) { selected[L.id] = true; });
    state = {
      screen: "setup", subject: S, selected: selected, lockToAll: true, count: null,
      pool: [], title: "", current: 0, answers: [], submitted: false, confirmArmed: false
    };
  }

  /* ---------- الشاشات ---------- */
  function renderHome() {
    var html = masthead("امتحانات تدريبية إلكترونية", "أسئلة الوزاري",
      "ضع دائرة حول رمز الإجابة الصحيحة — اختر المادة وابدأ التدريب");
    html += '<div class="subject-grid">';
    SUBJECTS.forEach(function (S) {
      var best = getBest(S.id);
      html += '<a class="subject-card" href="#' + encodeURIComponent(S.id) + '">' +
        '<span class="subject-icon">' + S.icon + '</span>' +
        '<b>' + escapeHtml(S.title) + '</b>' +
        '<span class="subject-desc">' + escapeHtml(S.description || "") + '</span>' +
        '<span class="subject-meta">' + S.lessons.length + (S.ordered ? ' امتحان · ' : ' دروس · ') + totalQuestions(S) + ' سؤال' +
          (best !== null ? ' · أفضل نتيجة ' + best + '%' : '') + '</span>' +
      '</a>';
    });
    UPCOMING.forEach(function (U) {
      html += '<div class="subject-card soon" aria-disabled="true">' +
        '<span class="subject-icon">' + U.icon + '</span>' +
        '<b>' + escapeHtml(U.title) + '</b>' +
        '<span class="soon-badge">قريبًا</span>' +
      '</div>';
    });
    html += '</div>';
    app.innerHTML = html;
  }

  function selectedPoolSize() {
    var n = 0;
    state.subject.lessons.forEach(function (L) { if (state.selected[L.id]) n += L.questions.length; });
    return n;
  }

  function renderSetup() {
    var S = state.subject;
    var poolSize = selectedPoolSize();
    if (state.lockToAll || state.count === null || state.count > poolSize) state.count = poolSize;
    var anySelected = poolSize > 0;

    var html = '<a class="back-link" href="#">→ كل المواد</a>';
    html += masthead("امتحان تدريبي إلكتروني", S.title, "اختر الدرس أو الدروس، وحدّد عدد الأسئلة، ثمّ ابدأ");

    html += '<div class="card"><h2>الدروس</h2><p class="card-hint">يمكن اختيار درس واحد أو أكثر معًا.</p><div class="lesson-list">';
    S.lessons.forEach(function (L) {
      var checked = !!state.selected[L.id];
      html += '<label class="lesson-row' + (checked ? ' checked' : '') + '" data-lesson="' + L.id + '">' +
        '<span class="lesson-check">' + checkSVG() + '</span>' +
        '<span class="lesson-info"><b>' + escapeHtml(L.title) + '</b><span>' + escapeHtml(L.subtitle || "") + '</span></span>' +
        '<span class="lesson-count">' + L.questions.length + ' سؤال</span></label>';
    });
    html += '</div></div>';

    html += '<div class="card"><h2>عدد أسئلة الامتحان</h2>';
    html += '<div class="count-readout"><b>' + state.count + '</b><span>سؤالًا من أصل ' + poolSize + ' متاحًا</span></div>';
    html += '<input type="range" id="countSlider" min="' + (poolSize ? Math.min(5, poolSize) : 0) + '" max="' + (poolSize || 1) + '" value="' + state.count + '" ' + (poolSize ? '' : 'disabled') + '>';
    html += '<div class="presets">';
    [10, 20, 30].forEach(function (n) {
      if (n <= poolSize) html += '<button type="button" class="preset-btn' + (!state.lockToAll && state.count === n ? ' active' : '') + '" data-preset="' + n + '">' + n + '</button>';
    });
    html += '<button type="button" class="preset-btn' + (state.lockToAll ? ' active' : '') + '" data-preset="all">الكل (' + poolSize + ')</button></div>';
    if (!anySelected) html += '<p class="setup-warn">اختر درسًا واحدًا على الأقلّ للبدء.</p>';
    html += '<div class="start-row"><button type="button" class="btn btn-gold" id="startBtn" style="width:100%" ' + (anySelected ? '' : 'disabled') + '>ابدأ الامتحان</button></div></div>';

    app.innerHTML = html;
    wireSetupEvents();
  }

  function startExam() {
    var S = state.subject, pool = [];
    S.lessons.forEach(function (L) { if (state.selected[L.id]) pool = pool.concat(L.questions); });
    if (!S.ordered) pool = shuffled(pool).map(shuffleOptions);
    pool = pool.slice(0, Math.min(state.count || pool.length, pool.length));
    state.pool = pool;
    state.title = S.lessons.filter(function (L) { return state.selected[L.id]; }).map(function (L) { return L.title; }).join(" + ");
    state.current = 0;
    state.answers = new Array(pool.length).fill(null);
    state.submitted = false;
    state.confirmArmed = false;
    state.screen = "exam";
  }

  function renderExam() {
    var S = state.subject;
    var TOTAL = state.pool.length;
    var answeredCount = state.answers.filter(function (a) { return a !== null; }).length;
    var pct = TOTAL ? Math.round((answeredCount / TOTAL) * 100) : 0;

    var html = '<a class="back-link" href="#">→ كل المواد</a>';
    html += masthead("ضع دائرة حول رمز الإجابة الصحيحة", S.title,
      escapeHtml(state.title) + ' — ' + TOTAL + ' سؤالًا، اختيار من متعدد',
      state.submitted ? 'انتهى الامتحان' : 'السؤال ' + (state.current + 1) + ' من ' + TOTAL);

    if (!state.submitted) {
      html += '<div class="progress-track" style="max-width:920px;margin-top:14px;"><div class="progress-fill" style="width:' + pct + '%"></div></div>';
    }
    html += '<div class="board"><div class="main-panel">';

    if (!state.submitted) {
      var qq = state.pool[state.current];
      html += '<div class="card"><span class="q-lesson-tag">' + escapeHtml(qq.lesson) + '</span>';
      html += '<div class="q-head"><span class="q-number">' + (state.current + 1) + '</span><p class="q-text">' + formatQ(qq.q) + '</p></div><ul class="options">';
      qq.o.forEach(function (opt, i) {
        var sel = state.answers[state.current] === i;
        html += '<li><button type="button" class="opt' + (sel ? ' selected' : '') + '" data-opt="' + i + '" aria-pressed="' + sel + '">' +
          '<span class="bubble">' + LETTERS[i] + '</span><span>' + escapeHtml(opt) + '</span></button></li>';
      });
      html += '</ul><div class="nav-row">' +
        '<button type="button" class="btn" id="prevBtn" ' + (state.current === 0 ? 'disabled' : '') + '>السؤال السابق</button>' +
        '<button type="button" class="btn btn-primary" id="nextBtn" ' + (state.current === TOTAL - 1 ? 'disabled' : '') + '>السؤال التالي</button>' +
      '</div></div>';

      html += '<div class="submit-box">';
      if (state.confirmArmed && answeredCount < TOTAL) {
        html += '<p class="submit-warn">لم تُجب عن ' + (TOTAL - answeredCount) + ' سؤالًا بعد. اضغط "تأكيد التسليم" للمتابعة رغم ذلك.</p>';
        html += '<button type="button" class="btn btn-gold" id="submitBtn" style="width:100%">تأكيد التسليم</button>';
      } else {
        html += '<button type="button" class="btn btn-gold" id="submitBtn" style="width:100%">تسليم الامتحان</button>';
      }
      html += '</div>';
    } else {
      var correct = 0, wrong = 0, blank = 0;
      state.pool.forEach(function (qq, i) {
        if (state.answers[i] === null) blank++; else if (state.answers[i] === qq.c) correct++; else wrong++;
      });
      var scorePct = TOTAL ? Math.round((correct / TOTAL) * 100) : 0;
      var R = 54, C = 2 * Math.PI * R, dash = (scorePct / 100) * C;

      html += '<div class="card"><h2 style="margin:0 0 16px;font-size:1.25rem;">نتيجتك</h2><div class="results-top">';
      html += '<div class="ring-wrap"><svg viewBox="0 0 120 120">' +
        '<circle cx="60" cy="60" r="' + R + '" fill="none" stroke="var(--line)" stroke-width="10"/>' +
        '<circle cx="60" cy="60" r="' + R + '" fill="none" stroke="var(--gold)" stroke-width="10" stroke-dasharray="' + dash + ' ' + C + '" stroke-linecap="round"/></svg>' +
        '<div class="ring-num"><b>' + scorePct + '%</b><small>' + correct + ' من ' + TOTAL + '</small></div></div>';
      html += '<div class="stat-row">' +
        '<div class="stat success"><b>' + correct + '</b><span>إجابات صحيحة</span></div>' +
        '<div class="stat error"><b>' + wrong + '</b><span>إجابات خاطئة</span></div>' +
        '<div class="stat"><b>' + blank + '</b><span>بدون إجابة</span></div></div></div>';

      html += '<div class="review-list">';
      state.pool.forEach(function (qq, i) {
        var ua = state.answers[i], ok = ua === qq.c;
        html += '<div class="review-item ' + (ok ? 'correct' : 'incorrect') + '"><div class="review-head"><p>' + (i + 1) + '. ' + formatQ(qq.q) + '</p>' +
          '<span class="chip ' + (ok ? 'correct' : 'incorrect') + '">' + (ok ? 'صحيح' : 'خطأ') + '</span></div>';
        if (!ok) {
          html += '<div class="review-answers"><span>إجابتك: ' + (ua === null ? 'لم تُجب' : (LETTERS[ua] + ') ' + escapeHtml(qq.o[ua]))) + '</span>' +
            '<span><b>الإجابة الصحيحة: ' + LETTERS[qq.c] + ') ' + escapeHtml(qq.o[qq.c]) + '</b></span></div>';
        }
        html += '</div>';
      });
      html += '</div></div><div class="retry-row">' +
        '<button type="button" class="btn btn-primary" id="retryBtn">إعادة المحاولة</button>' +
        '<button type="button" class="btn" id="newExamBtn">امتحان جديد</button></div>';
    }
    html += '</div>';

    html += '<div class="side-panel"><div class="palette-card"><p class="palette-title">خريطة الأسئلة</p><div class="palette-grid">';
    state.pool.forEach(function (qq, i) {
      var cls = "pnum";
      if (!state.submitted) {
        if (state.answers[i] !== null) cls += " answered";
        if (i === state.current) cls += " current";
      } else cls += state.answers[i] === qq.c ? " correct" : " incorrect";
      html += '<button type="button" class="' + cls + '" data-jump="' + i + '">' + (i + 1) + '</button>';
    });
    html += '</div>';
    html += state.submitted
      ? '<div class="legend"><span><i class="dot" style="background:var(--success-bg);border-color:var(--success)"></i> صحيحة</span><span><i class="dot" style="background:var(--error-bg);border-color:var(--error)"></i> خاطئة</span></div>'
      : '<div class="legend"><span><i class="dot answered"></i> تمت الإجابة</span><span><i class="dot plain"></i> لم تتم الإجابة بعد</span></div>';
    html += '</div></div></div>';

    app.innerHTML = html;
    wireExamEvents();
  }

  function render() {
    if (state.screen === "home") renderHome();
    else if (state.screen === "setup") renderSetup();
    else renderExam();
  }

  /* ---------- الأحداث ---------- */
  function wireSetupEvents() {
    app.querySelectorAll(".lesson-row").forEach(function (row) {
      row.addEventListener("click", function () {
        var id = row.getAttribute("data-lesson");
        state.selected[id] = !state.selected[id];
        state.lockToAll = true;
        render();
      });
    });
    var slider = document.getElementById("countSlider");
    if (slider) slider.addEventListener("input", function () {
      state.lockToAll = false;
      state.count = parseInt(slider.value, 10);
      render();
    });
    app.querySelectorAll(".preset-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var p = btn.getAttribute("data-preset");
        if (p === "all") state.lockToAll = true;
        else { state.lockToAll = false; state.count = parseInt(p, 10); }
        render();
      });
    });
    var start = document.getElementById("startBtn");
    if (start) start.addEventListener("click", function () { startExam(); render(); toTop(); });
  }

  function wireExamEvents() {
    var TOTAL = state.pool.length;
    app.querySelectorAll(".opt").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.answers[state.current] = parseInt(btn.getAttribute("data-opt"), 10);
        state.confirmArmed = false;
        render();
      });
    });
    var prev = document.getElementById("prevBtn");
    if (prev) prev.addEventListener("click", function () { if (state.current > 0) { state.current--; state.confirmArmed = false; render(); } });
    var next = document.getElementById("nextBtn");
    if (next) next.addEventListener("click", function () { if (state.current < TOTAL - 1) { state.current++; state.confirmArmed = false; render(); } });
    var submit = document.getElementById("submitBtn");
    if (submit) submit.addEventListener("click", function () {
      var answered = state.answers.filter(function (a) { return a !== null; }).length;
      if (answered < TOTAL && !state.confirmArmed) { state.confirmArmed = true; render(); return; }
      state.submitted = true;
      var correct = state.pool.filter(function (q, i) { return state.answers[i] === q.c; }).length;
      saveBest(state.subject.id, TOTAL ? Math.round((correct / TOTAL) * 100) : 0);
      render(); toTop();
    });
    var retry = document.getElementById("retryBtn");
    if (retry) retry.addEventListener("click", function () {
      if (!state.subject.ordered) state.pool = shuffled(state.pool).map(shuffleOptions);
      state.current = 0;
      state.answers = new Array(state.pool.length).fill(null);
      state.submitted = false;
      state.confirmArmed = false;
      render(); toTop();
    });
    var newExam = document.getElementById("newExamBtn");
    if (newExam) newExam.addEventListener("click", function () { state.screen = "setup"; render(); toTop(); });
    app.querySelectorAll(".pnum").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (state.submitted) return;
        state.current = parseInt(btn.getAttribute("data-jump"), 10);
        state.confirmArmed = false;
        render();
      });
    });
  }

  window.addEventListener("hashchange", function () { route(); toTop(); });
  route();
})();
