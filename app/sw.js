// Guarda la app para que abra al instante y sin internet. Nunca toca la cuenta, las listas ni los videos.
const CACHE = 'husky-7';
const SHELL = ['./', 'app.css', 'manifest.webmanifest', ...['main', 'config', 'i18n', 'icons', 'classify', 'api', 'store', 'ui', 'audios', 'player', 'english', 'names', 'group', 'peek', 'voices', 'scenes'].map((x) => `js/${x}.js`), 'img/logo_husky_tv.webp', 'img/husky.webp', 'img/icon-192.png'];
const LIBS = ['https://cdn.jsdelivr.net', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));

const keep = async (req, res) => { if (res.ok) (await caches.open(CACHE)).put(req, res.clone()); return res; };
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url), ours = req.url.startsWith(self.registration.scope);
  if (req.method !== 'GET' || (!ours && !LIBS.includes(url.origin))) return;
  // Imágenes y librerías: lo guardado. El código: siempre lo último, y lo guardado si no hay internet
  if (!ours || url.pathname.includes('/img/')) e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => keep(req, r))));
  else e.respondWith(fetch(req, { cache: 'no-cache' }).then((r) => keep(req, r)).catch(async () => (await caches.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? caches.match('./') : Response.error())));
});
