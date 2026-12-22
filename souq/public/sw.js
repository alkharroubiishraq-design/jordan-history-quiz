// بيخلي التطبيق يفتح حتى لو النت ضعيف. بيانات الـ API ما بتنحفظ أبداً.
const CACHE = 'souq-v1';
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || /^\/(api|uploads)\//.test(url.pathname)) return;
  const heavy = /\.(woff2|wasm|task)$/.test(url.pathname);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), saved = await cache.match(e.request);
    if (heavy && saved) return saved;
    try {
      const r = await fetch(e.request);
      if (r.ok && !r.redirected) e.waitUntil(cache.put(e.request, r.clone()));
      return r;
    } catch (err) { if (saved) return saved; throw err; }
  })());
});
