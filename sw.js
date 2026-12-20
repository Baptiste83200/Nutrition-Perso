// Mode hors ligne : tout ce qui est local est mis en cache, mis à jour en arrière-plan.
const CACHE = 'nutrition-perso-v17';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/main.js', 'js/views.js', 'js/calc.js', 'js/foods.js', 'js/recipes.js', 'js/store.js', 'js/ui.js', 'js/scan.js', 'js/agent.js', 'js/voice.js', 'js/coach.js', 'js/athlete.js', 'js/healthimport.js', 'js/version.js', 'js/fx.js', 'fonts/manrope-latin-var.woff2', 'js/metrics.js', 'img/scene-mountain.svg', 'img/scene-dawn.svg', 'img/scene-night.svg',
  'vendor/zxing.min.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'fonts/fraunces-latin-600-normal.woff2', 'fonts/fraunces-latin-700-normal.woff2',
  'fonts/nunito-sans-latin-400-normal.woff2', 'fonts/nunito-sans-latin-600-normal.woff2',
  'fonts/nunito-sans-latin-700-normal.woff2', 'fonts/nunito-sans-latin-800-normal.woff2',
];
self.addEventListener('install', (e) => { // 'reload' : on contourne le cache HTTP du navigateur, sinon on pourrait remettre en cache d'anciens fichiers.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => fetch(u, { cache: 'reload' }).then((r) => { if (!r.ok) throw new Error(u); return c.put(u, r); })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req, { cache: 'no-cache' }).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit || (req.mode === 'navigate' ? cache.match('index.html') : undefined));
    return hit || net;
  }));
});
