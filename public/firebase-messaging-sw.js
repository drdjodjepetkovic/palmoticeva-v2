// Palm + Native Web Push Service Worker (v2 - zero external compat SDK dependency)
// Works reliably on Android Chrome, Android installed PWA (Palm +), Desktop Chrome/Edge,
// and iOS 16.4+ installed PWA in BOTH foreground and background without silent-push revocation.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let title = "Palm + · Palmotićeva";
  let body = "Imate novo obaveštenje u Palm + aplikaciji.";
  let link = "/se-lat/my-profile/notifications";
  let tag = "palm-plus-notification";

  if (event.data) {
    try {
      const payload = event.data.json();
      const data = payload.data || {};
      const notif = payload.notification || {};
      const fcmOptions = payload.fcmOptions || {};

      title = data.title || notif.title || title;
      body = data.body || notif.body || body;
      link = String(data.link || fcmOptions.link || link).replace(/^\/se(?=\/|$)/, "/se-lat");
      if (data.tag) tag = data.tag;
    } catch {
      try {
        const text = event.data.text();
        if (text) body = text;
      } catch {
        // fallback to default body
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/pwa/icon-192x192.png",
      badge: "/pwa/icon-192x192-monochrome.png",
      tag,
      renotify: true,
      vibrate: [200, 100, 200],
      data: { link },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawLink = String(
    (event.notification.data && event.notification.data.link) ||
      "/se-lat/my-profile/notifications"
  ).replace(/^\/se(?=\/|$)/, "/se-lat");
  const targetUrl = new URL(rawLink, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of clientList) {
        if ("focus" in client) {
          if ("navigate" in client && client.url !== targetUrl) {
            try {
              await client.navigate(targetUrl);
            } catch {
              // ignore unsupported navigate errors
            }
          }
          await client.focus();
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});
