// Service worker for the web version (GitHub Pages): keeps the app working offline once opened.
// The page itself is fetched from the network first whenever there is a connection, so a new release shows up on the
// very next start; the cached copy is only used offline. Icons and the manifest are served from the cache.
// Chess.com and GitHub requests are never handled here (the app caches Chess.com data itself).
const CACHE = 'chess-analyzer-v2';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const page = req.mode === 'navigate' || /\/(index\.html)?$/.test(url.pathname);
  e.respondWith(caches.open(CACHE).then(async c => {
    if (page) {
      try { const r = await fetch(req, { cache: 'no-store' }); if (r.ok) c.put('./index.html', r.clone()); return r; }
      catch (err) { return (await c.match('./index.html')) || (await c.match('./')) || Response.error(); }
    }
    const hit = await c.match(req, { ignoreSearch: true });
    return hit || fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; });
  }));
});
