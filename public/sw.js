// Palm + minimal self-cleaning Service Worker (replaces legacy Workbox precache SW)
// Clears outdated workbox/next-pwa caches so returning patients immediately receive
// the latest Palm + manifest, mascot icons, and London UI without stale assets.

const SW_VERSION = 'palm-plus-sw-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames.map((name) => {
            if (name !== SW_VERSION) {
              return caches.delete(name);
            }
            return Promise.resolve(false);
          })
        )
      )
      .then(() => self.clients.claim())
  );
});
