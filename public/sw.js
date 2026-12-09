const CACHE = 'extinction1-dev';
const PREFIX = 'extinction1-';
// The production build fills this list with its versioned scripts and styles.
const BUILD_ASSETS = [];
const CORE = ['/maps/countries.geo.json', '/', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/maskable-512.png', '/icons/apple-touch-icon.png', '/species/guara.jpg', '/species/mico.jpg', '/species/onca.jpg', '/species/arara.jpg', '/species/tamandua.jpg', '/species/araucaria.jpg', ...BUILD_ASSETS];
const privatePath = path => path.startsWith('/api/') || ['/signin-with-chatgpt', '/signout-with-chatgpt', '/callback'].some(p => path.startsWith(p));
const usable = response => response.ok && !response.redirected && response.type === 'basic';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(CORE.map(async url => {
      try {
        const response = await fetch(new Request(new URL(url, self.location.origin), { credentials: 'same-origin', cache: 'reload' }));
        if (usable(response)) await cache.put(url, response);
      } catch {}
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || privatePath(url.pathname)) return;
  const navigation = request.mode === 'navigate';
  const asset = ['script', 'style', 'font', 'image'].includes(request.destination) || CORE.includes(url.pathname);
  if (!navigation && !asset) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (usable(response)) event.waitUntil(cache.put(navigation ? '/' : request, response.clone()));
      return response;
    } catch {
      return await cache.match(navigation ? '/' : request) || Response.error();
    }
  })());
});
