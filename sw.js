// PicSplit · service worker
// Met toute l'application en cache : elle fonctionne ensuite sans connexion.
// Pour publier une nouvelle version, change le numéro de CACHE (par ex. picsplit-web-v2-10).
const CACHE = 'picsplit-web-v2-11';
const FILES = [
  './', './index.html', './styles.css', './app.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
  './icons/logo.svg',
  './icons/tools/tool-fit.svg', './icons/tools/tool-fit-dark.svg',
  './icons/tools/tool-fill.svg', './icons/tools/tool-fill-dark.svg',
  './icons/tools/tool-rotate.svg', './icons/tools/tool-rotate-dark.svg',
  './icons/tools/tool-layers.svg', './icons/tools/tool-layers-dark.svg',
  './icons/tools/tool-trash.svg', './icons/tools/tool-trash-dark.svg',
  './icons/tools/ui-arrow-left.svg', './icons/tools/ui-arrow-right.svg', './icons/tools/ui-undo-2.svg', './icons/tools/ui-redo-2.svg',
  './icons/tools/ui-grid-3x3.svg', './icons/tools/ui-plus.svg', './icons/tools/ui-check.svg', './icons/tools/ui-x-bold.svg',
  './icons/tools/ui-image.svg', './icons/tools/ui-triangle-alert.svg', './icons/tools/ui-info.svg', './icons/tools/ui-swipe.svg',
  './icons/tools/ui-refresh.svg', './icons/tools/ui-download.svg', './icons/tools/ui-moon.svg', './icons/tools/ui-sun.svg'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Cache d'abord : rien n'est demandé au réseau une fois l'app installée.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
    if (res && res.ok && new URL(e.request.url).origin === self.location.origin) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
    }
    return res;
  })));
});
