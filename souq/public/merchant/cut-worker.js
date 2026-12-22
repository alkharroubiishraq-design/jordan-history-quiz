// بيشغّل نموذج فصل القطعة عن الخلفية بخيط لحاله، حتى الشاشة ما تعلّق
// مكتبة التتبّع بتحاول تبعت إحصائيات لبرا، فمنسمح بس بملفات التطبيق نفسه
const realFetch = self.fetch.bind(self);
self.fetch = (input, init) => (new URL(input.url ?? input, location.href).origin === location.origin ? realFetch(input, init) : Promise.reject(new Error('blocked')));
let engine;
const load = async () => {
  const { InteractiveSegmenter } = await import('/assets/vision/vision_bundle.mjs');
  return InteractiveSegmenter.createFromOptions(
    { wasmLoaderPath: '/assets/vision/vision_wasm_internal.js', wasmBinaryPath: '/assets/vision/vision_wasm_internal.wasm' },
    { baseOptions: { modelAssetPath: '/assets/vision/segment.task', delegate: 'CPU' } },
  );
};
onmessage = async ({ data: { id, image, points } }) => {
  try {
    const seg = await (engine ??= load().catch(e => { engine = undefined; throw e; }));
    if (image) seg.setImage(image);
    // 1 = هاد من القطعة، 2 = هاد مش منها
    const mask = seg.segment(points.map(p => ({ brushMode: p.keep ? 1 : 2, point: [{ x: p.x, y: p.y }], isCompleted: true })));
    const values = mask.getAsFloat32Array().slice();
    postMessage({ id, values, width: mask.width, height: mask.height }, [values.buffer]);
    mask.close();
  } catch (e) { console.error(e); postMessage({ id, error: true }); }
};
