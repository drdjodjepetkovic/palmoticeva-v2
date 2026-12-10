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
      link = data.link || fcmOptions.link || link;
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
      badge: "/pwa/icon-72x72.png",
      tag,
      renotify: true,
      vibrate: [200, 100, 200],
      data: { link },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawLink =
    (event.notification.data && event.notification.data.link) ||
    "/se-lat/my-profile/notifications";
  const targetUrl = new URL(rawLink, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          if ("navigate" in client && client.url !== targetUrl) {
            client.navigate(targetUrl).catch(() => {});
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
