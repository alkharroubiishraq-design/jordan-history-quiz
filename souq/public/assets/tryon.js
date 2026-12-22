// تجربة اللبس بالكاميرا. كل المعالجة على جهاز الزبون: ما في صورة أو فيديو بينحفظ أو بينرفع.
import { PoseLandmarker } from '/assets/vision/vision_bundle.mjs';

const LEFT = 11, RIGHT = 12; // نقاط الكتفين بنموذج MediaPipe
const SEAM = 1.22; // خياطة الكتف أعرض من مفصل الكتف
let detector;

async function loadDetector() {
  const files = { wasmLoaderPath: '/assets/vision/vision_wasm_internal.js', wasmBinaryPath: '/assets/vision/vision_wasm_internal.wasm' };
  const make = delegate => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: '/assets/vision/pose.task', delegate }, runningMode: 'VIDEO', numPoses: 1 });
  return make('GPU').catch(() => make('CPU'));
}
const loadImage = url => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('ما قدرنا نحمّل صورة القطعة')); i.src = url; });
const CAMERA_ERRORS = { NotAllowedError: 'الكاميرا مقفولة. اسمح للتطبيق يستخدم الكاميرا من الإعدادات وجرّب كمان مرة.', NotFoundError: 'ما لقينا كاميرا على هالجهاز.', NotReadableError: 'الكاميرا مشغولة بتطبيق ثاني.' };

/** وين ترسم القطعة: بترجع مركز الكتفين والميلان والتكبير. a و b نقطتين الكتفين على الشاشة */
export function place(a, b, image, anchor, scale) {
  const [l, r] = a.x < b.x ? [a, b] : [b, a];
  const ax = (anchor[2] - anchor[0]) * image.width, ay = (anchor[3] - anchor[1]) * image.height;
  const span = Math.hypot(r.x - l.x, r.y - l.y);
  return { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 - span * 0.13, angle: Math.atan2(r.y - l.y, r.x - l.x) - Math.atan2(ay, ax), k: (span * SEAM * scale) / Math.hypot(ax, ay) };
}

export async function openTryOn({ name, image: url, anchor }) {
  const dlg = document.createElement('dialog');
  dlg.className = 'tryon';
  dlg.setAttribute('aria-label', 'تجربة اللبس بالكاميرا');
  dlg.innerHTML = `<canvas></canvas><video playsinline muted hidden></video>
    <div class="head"><span></span><button data-flip>اقلب الكاميرا</button><button data-close>إغلاق</button></div>
    <div class="foot"><div class="pill" role="status"></div><label class="pill size">أصغر <input type="range" min="0.75" max="1.4" step="0.01" value="1" aria-label="حجم القطعة" dir="rtl"> أكبر</label>
    <small class="pill">الكاميرا شغالة على جهازك بس، وما منحفظ ولا منرفع أي صورة. الشكل تقريبي، والقياس من جدول المحل.</small></div>`;
  const $ = s => dlg.querySelector(s), video = $('video'), canvas = $('canvas'), g = canvas.getContext('2d'), status = $('[role=status]');
  let stream, facing = 'environment', closed = false, scale = 1, smooth = null, lost = 0, lastTime = -1, opening = false;
  const say = t => { if (status.textContent !== t) status.textContent = t; status.hidden = !t; };
  const stop = () => stream?.getTracks().forEach(t => t.stop());

  async function openCamera() {
    if (opening) return;
    opening = true;
    try {
      stop();
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('المتصفح ما بيقدر يفتح الكاميرا هون');
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (closed) return s.getTracks().forEach(t => t.stop());
      stream = s;
      video.srcObject = s;
      smooth = null;
      await video.play();
    } finally { opening = false; }
  }
  function frame() {
    if (closed) return;
    requestAnimationFrame(frame);
    if (video.readyState < 2 || video.currentTime === lastTime) return;
    lastTime = video.currentTime;
    const w = canvas.width = video.videoWidth, h = canvas.height = video.videoHeight, mirror = facing === 'user';
    g.save();
    if (mirror) { g.translate(w, 0); g.scale(-1, 1); }
    g.drawImage(video, 0, 0, w, h);
    g.restore();
    const pose = detector.detectForVideo(video, performance.now()).landmarks[0];
    const visible = pose && pose[LEFT].visibility > 0.55 && pose[RIGHT].visibility > 0.55;
    if (visible) {
      const at = p => ({ x: (mirror ? 1 - p.x : p.x) * w, y: p.y * h });
      const next = [at(pose[LEFT]), at(pose[RIGHT])];
      // تنعيم حتى ما ترجف القطعة
      smooth = smooth ? smooth.map((p, i) => ({ x: p.x + (next[i].x - p.x) * 0.45, y: p.y + (next[i].y - p.y) * 0.45 })) : next;
      lost = 0;
    } else if (++lost > 8) smooth = null;
    say(smooth ? '' : 'وجّه الكاميرا على الشخص من قدّام، وخلّي كتافه وخصره ظاهرين.');
    if (!smooth) return;
    const p = place(smooth[0], smooth[1], garment, anchor, scale);
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.angle);
    g.scale(p.k, p.k);
    g.drawImage(garment, -((anchor[0] + anchor[2]) / 2) * garment.width, -((anchor[1] + anchor[3]) / 2) * garment.height);
    g.restore();
  }

  let garment;
  $('.head span').textContent = name;
  $('[data-close]').onclick = () => dlg.close();
  $('[data-flip]').onclick = () => { facing = facing === 'user' ? 'environment' : 'user'; openCamera().catch(e => say(CAMERA_ERRORS[e.name] ?? e.message)); };
  $('input').oninput = e => { scale = Number(e.target.value); };
  const leave = () => dlg.close();
  addEventListener('hashchange', leave);
  dlg.addEventListener('close', () => { closed = true; stop(); removeEventListener('hashchange', leave); dlg.remove(); });
  document.body.append(dlg);
  dlg.showModal();
  say('عم نجهّز الكاميرا…');
  try {
    detector ??= loadDetector().catch(e => { detector = undefined; console.error(e); throw new Error('ما قدرنا نشغّل التجربة على هالجهاز'); });
    const [d, img] = await Promise.all([detector, loadImage(url), openCamera()]);
    detector = d;
    garment = img;
    frame();
  } catch (e) { say(CAMERA_ERRORS[e.name] ?? e.message); }
}
