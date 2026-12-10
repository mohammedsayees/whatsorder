// Dashboard service worker (new-order alerts). Registered by the dashboard
// with scope /admin, separate from the customer worker (/sw.js) and the staff
// worker (/staff-sw.js).

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const ADMIN_PATH = /^\/admin(\/|\?|$)/;

function safeUrl(value) {
  try {
    const url = new URL(typeof value === "string" ? value : "/admin/orders", self.location.origin);
    if (url.origin !== self.location.origin || !ADMIN_PATH.test(url.pathname + url.search)) {
      return new URL("/admin/orders", self.location.origin).href;
    }
    return url.href;
  } catch {
    return new URL("/admin/orders", self.location.origin).href;
  }
}

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload;
  try {
    payload = event.data.json();
  } catch {
    return;
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || "New order", {
      body: payload.body || "Tap to open orders.",
      icon: "/icons/dashboard-icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.tag || "new-order",
      renotify: true,
      requireInteraction: true,
      vibrate: [300, 120, 300, 120, 300],
      data: { url: safeUrl(payload.url) }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destination = safeUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((client) => ADMIN_PATH.test(new URL(client.url).pathname));
      if (open) {
        try {
          const navigated = await open.navigate(destination);
          await (navigated || open).focus();
          return;
        } catch {
          // navigate() fails for windows this worker doesn't control.
          await open.focus();
          return;
        }
      }
      await self.clients.openWindow(destination);
    })()
  );
});
