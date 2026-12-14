// Lets the dashboard open like an app and show the last loaded page when offline.
// Pages are always fetched fresh first; the saved copy is only used if the network fails.
// Football data comes from the data Worker (another address) and is never cached here.
const CACHE = 'pl-dashboard-v4';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      // Only keep real pages, never a sign-in redirect.
      if (response.ok && !response.redirected && response.type === 'basic') {
        const cache = await caches.open(CACHE);
        cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await caches.match(request, {ignoreSearch: true});
      if (cached) return cached;
      throw error;
    }
  })());
});
