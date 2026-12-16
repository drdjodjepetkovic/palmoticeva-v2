// Palm + Service Worker (v2)
// 1. Clears outdated Workbox / legacy caches so returning patients immediately receive
//    fresh Next.js chunks, manifest, and Clinical Atelier UI.
// 2. Precaches branded multilingual /offline.html so Android TWA & PWA users never see
//    a raw Chrome Dino error screen when launching offline.

const SW_VERSION = 'palm-plus-sw-v3';
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SW_VERSION)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
      .catch(() => {
        // Ignore transient offline install failure; activate will still proceed
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames.map((name) => {
          if (name !== SW_VERSION) {
            return caches.delete(name);
          }
          return Promise.resolve(false);
        })
      );

      if (self.registration.navigationPreload) {
        try {
          await self.registration.navigationPreload.enable();
        } catch {
          // Ignore if unsupported
        }
      }

      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.mode !== 'navigate' || request.method !== 'GET') {
    return;
  }

  let pathname = '';
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return;
  }

  // Never intercept Firebase Auth handler or API routes
  if (pathname.startsWith('/__/') || pathname.startsWith('/api/')) {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        const preloadResponse = await event.preloadResponse;
        if (preloadResponse) {
          return preloadResponse;
        }
        return await fetch(request);
      } catch {
        const cache = await caches.open(SW_VERSION);
        const cachedOffline = await cache.match(OFFLINE_URL);
        if (cachedOffline) {
          return cachedOffline;
        }
        return new Response('Offline', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }
    })()
  );
});
