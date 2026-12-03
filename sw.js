const APP_CACHE = 'czytam-app-v3';
const COVER_CACHE = 'czytam-covers-v1';
const ROOT = new URL('./', self.location.href);
const FILES = [
  './index.html', './images/header.webp', './styles.css', './app.js', './db.js', './books-api.js', './catalog-config.js', './bulk-import.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
].map(path => new URL(path, ROOT).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(APP_CACHE).then(cache => cache.addAll(FILES.map(url => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('czytam-app-') && key !== APP_CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function cachedCover(request) {
  const cache = await caches.open(COVER_CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok || response.type === 'opaque') {
    try { await cache.put(request, response.clone()); } catch { /* The cover can still be displayed. */ }
  }
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.href === ROOT.href || FILES.includes(url.href) || (request.mode === 'navigate' && url.pathname === ROOT.pathname)) {
    const asset = url.pathname === ROOT.pathname ? FILES[0] : url.href;
    event.respondWith(caches.open(APP_CACHE).then(async cache => (await cache.match(asset)) || fetch(request)));
  } else if (request.destination === 'image' && url.protocol === 'https:') {
    event.respondWith(cachedCover(request));
  }
});

self.addEventListener('message', event => {
  if (event.data?.type !== 'covers' || !Array.isArray(event.data.urls)) return;
  event.waitUntil((async () => {
    const urls = event.data.urls.filter(url => typeof url === 'string' && url.startsWith('https://'));
    for (let index = 0; index < urls.length; index += 6) {
      await Promise.allSettled(urls.slice(index, index + 6).map(url => cachedCover(new Request(url,
        { mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer' }))));
    }
  })());
});
