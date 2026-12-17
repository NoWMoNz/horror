/* Offline support for the home-screen app.
   Game files: network first (revalidated, so a 304 costs almost nothing), cache as the fallback — updates show up on the next launch online.
   Images and fonts: cache first. */
const CACHE = 'tumai-v2';
const CORE = [
  './', 'index.html', 'style.css', 'game.js', 'sfx.js', 'manifest.webmanifest', 'lib/pixi.min.js',
  'assets/ghost1.png', 'assets/ghost2.png', 'assets/ghost3.png',
  'assets/tex/wall.jpg', 'assets/tex/peel.jpg', 'assets/tex/wood.jpg', 'assets/tex/paint.jpg',
  'assets/tex/concrete.jpg', 'assets/tex/ground.jpg', 'assets/tex/tile.jpg',
  'assets/icons/icon-180.png', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (url.origin !== location.origin && !font) return;
  const cacheFirst = font || /\.(png|jpg|woff2?)$/.test(url.pathname) || url.pathname.includes('/lib/');
  if (cacheFirst) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
      return res;
    })));
    return;
  }
  e.respondWith(fetch(req, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('index.html'))));
});
