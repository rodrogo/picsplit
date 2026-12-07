// PicSplit · service worker (Version 2, web)
// Met toute l'application en cache : elle fonctionne ensuite sans connexion.
// Pour publier une nouvelle version, change le numéro de CACHE (par ex. picsplit-web-v2-2).
const CACHE = 'picsplit-debug-2';
const FILES = [
  './icons/tools/ui-arrow-left.svg', './icons/tools/ui-arrow-right.svg', './icons/tools/ui-undo-2.svg', './icons/tools/ui-redo-2.svg', './icons/tools/ui-grid-3x3.svg', './icons/tools/ui-plus.svg', './icons/tools/ui-check.svg', './icons/tools/ui-x.svg', './icons/tools/ui-image.svg', './icons/tools/ui-triangle-alert.svg', './icons/tools/ui-info.svg', './icons/tools/ui-hand.svg', './icons/tools/ui-rotate-cw.svg', './icons/tools/ui-download.svg', './icons/tools/ui-moon.svg', './icons/tools/ui-sun.svg',
  './', './index.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
  './icons/tools/tool-fit.svg', './icons/tools/tool-fit-dark.svg',
  './icons/tools/tool-fill.svg', './icons/tools/tool-fill-dark.svg',
  './icons/tools/tool-rotate.svg', './icons/tools/tool-rotate-dark.svg',
  './icons/tools/tool-layers.svg', './icons/tools/tool-layers-dark.svg',
  './icons/tools/tool-trash.svg', './icons/tools/tool-trash-dark.svg', './debug.js'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Version debug : réseau d'abord, cache seulement hors connexion.
self.addEventListener('fetch', e => {
  // Version debug : réseau d'abord (les nouvelles versions arrivent tout de suite), cache si hors connexion.
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.ok) caches.open(CACHE).then(c => c.put(req, res.clone()));
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});
