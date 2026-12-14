// Service worker for the web version (GitHub Pages): keeps the app working offline once opened.
//
// The page (~4.4 MB) is checked with the server on every start, but it never keeps the app waiting on a slow or stuck
// connection (3.18.1): with a saved copy, the network gets PAGE_WAIT ms, then the saved copy is shown and the check
// finishes in the background, so a new release is used on the next start. On an iPhone a navigation that hangs, fails
// or gets a server error shows a blank white screen in a home-screen app (there is no browser page to show the error),
// which is what used to happen on a weak connection: the page was fetched with 'no-store', in full, before anything
// appeared. The check is now a conditional request ('no-cache': the browser sends the page's ETag and GitHub Pages
// answers "304 Not Modified"), so an unchanged page is not downloaded again, and the saved copy is only rewritten when
// the page really changed. Without a saved copy (the very first start) the page is simply fetched.
// Icons and the manifest are served from the cache. Chess.com and GitHub requests are never handled here.
const CACHE = 'chess-analyzer-v4', PAGE_WAIT = 3000;
const FILES = ['./index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const version = r => r && (r.headers.get('etag') || r.headers.get('last-modified'));
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

async function pageResponse(e) {
  const keep = p => { try { e.waitUntil(p); } catch (err) { /* the event is over: nothing left to wait for */ } };
  let c = null, saved = null;
  try { c = await caches.open(CACHE); saved = (await c.match('./index.html')) || (await c.match('./')) || null; } catch (err) { c = null; }   // storage unavailable: network only
  const net = fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok && c) { const copy = r.clone(); keep(c.match('./index.html').then(old => (version(old) && version(old) === version(copy) ? null : c.put('./index.html', copy))).catch(() => {})); }
    return r;
  });
  if (!saved) return net;
  keep(net.catch(() => {}));
  const fresh = net.then(r => (r.ok ? r : saved), () => saved);   // a server error or no connection: the saved copy
  return Promise.race([fresh, new Promise(res => setTimeout(() => res(saved), PAGE_WAIT))]);
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate' || /\/(index\.html)?$/.test(url.pathname)) { e.respondWith(pageResponse(e)); return; }
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true });
    return hit || fetch(req).then(r => { if (r.ok) c.put(req, r.clone()).catch(() => {}); return r; });
  }).catch(() => fetch(req)));
});
