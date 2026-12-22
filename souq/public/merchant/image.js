// تجهيز الصور على جهاز التاجر قبل الرفع
async function draw(file, max) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error('ما قدرنا نفتح الصورة، جرّب صورة JPG أو PNG'); }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}
const base64 = (canvas, type, quality) => canvas.toDataURL(type, quality).split(',')[1];

export async function shrink(file) {
  const c = await draw(file, 1200), out = document.createElement('canvas');
  out.width = c.width; out.height = c.height;
  const g = out.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(c, 0, 0);
  return base64(out, 'image/jpeg', 0.85);
}

/**
 * بيشيل الخلفية: بيبلش من أطراف الصورة وبيمسح كل إشي قريب من لون الطرف وموصول فيه.
 * بيزبط على خلفية بلون واحد، وما بيمسح لون مشابه جوّا القطعة نفسها.
 */
export function removeBackground({ data, width: w, height: h }) {
  const edge = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  if (edge.filter(i => data[i * 4 + 3] < 20).length < edge.length / 2) {
    const median = k => edge.map(i => data[i * 4 + k]).sort((a, b) => a - b)[edge.length >> 1];
    const bg = [median(0), median(1), median(2)];
    const dist = i => Math.hypot(data[i * 4] - bg[0], data[i * 4 + 1] - bg[1], data[i * 4 + 2] - bg[2]);
    const seen = new Uint8Array(w * h), stack = [];
    const visit = i => { if (!seen[i] && dist(i) < 46) { seen[i] = 1; stack.push(i); } };
    edge.forEach(visit);
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      if (x) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i < w * (h - 1)) visit(i + w);
    }
    for (let i = 0; i < seen.length; i++) {
      if (seen[i]) data[i * 4 + 3] = 0;
      else if (seen[i - 1] || seen[i + 1] || seen[i - w] || seen[i + w]) data[i * 4 + 3] = 130; // تنعيم الحواف
    }
  }
  let [l, t, r, b, kept] = [w, h, -1, -1, 0];
  for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] > 40) { const x = i % w, y = (i / w) | 0; kept++; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  return kept < w * h * 0.03 || kept > w * h * 0.97 ? null : { x: l, y: t, w: r - l + 1, h: b - t + 1 };
}

export async function cutout(file) {
  const c = await draw(file, 900), g = c.getContext('2d'), px = g.getImageData(0, 0, c.width, c.height);
  const box = removeBackground(px);
  if (!box) throw new Error('ما قدرنا نفصل القطعة عن الخلفية. صوّرها على أرضية بلون واحد واضح الفرق.');
  const out = document.createElement('canvas');
  out.width = box.w; out.height = box.h;
  out.getContext('2d').putImageData(px, -box.x, -box.y);
  return base64(out, 'image/png');
}
