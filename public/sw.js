// Offline support. Pages come from the network when it's there (so new versions arrive straight away)
// and from the cache when it isn't. Built assets have content hashes in their names and never change,
// so they're served from the cache once fetched (this includes the card reader's model and runtime, so
// scanning works offline once it has been used). Requests to other sites are never touched.
//
// GitHub Pages serves all of an account's sites from one origin (<owner>.github.io), and they share
// cache storage, so this worker only ever reads, writes and deletes caches with its own prefix.
const PREFIX = 'cribbage-helper-';
const CACHE = `${PREFIX}v1`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // Save the page and the files it loads now, so the app works offline after the first visit.
      try {
        const cache = await caches.open(CACHE);
        const page = await fetch('./', { cache: 'no-cache' });
        if (page.ok) {
          const html = await page.clone().text();
          const files = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
          await cache.put('./', page);
          await Promise.all(
            files.map(async (file) => {
              const response = await fetch(file);
              if (response.ok) await cache.put(file, response);
            }),
          );
        }
      } catch {
        // Offline or a failed download: files are cached as they're used instead.
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      } catch (error) {
        const cached = (await cache.match(request)) ?? (request.mode === 'navigate' ? await cache.match('./') : undefined);
        if (cached) return cached;
        throw error;
      }
    })(),
  );
});
