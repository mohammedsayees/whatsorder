// Dashboard service worker (new-order alerts, and opening New order without
// internet). Registered by the dashboard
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

// Offline New order: the page and files saved by src/lib/offline-pos.ts. Used
// only when the network fails; dashboard pages themselves are never cached.
const OFFLINE_POS_CACHE = "whatsorder-offline-pos";
const OFFLINE_POS_PATH = "/pos-offline";

async function savedOfflineFile(key) {
  try {
    const cache = await caches.open(OFFLINE_POS_CACHE);
    return await cache.match(key, { ignoreVary: true });
  } catch {
    return undefined;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && ADMIN_PATH.test(url.pathname)) {
    event.respondWith(
      fetch(request).catch(async (error) => {
        const shell = await savedOfflineFile(OFFLINE_POS_PATH);
        if (shell) return shell;
        throw error;
      })
    );
  } else if (url.pathname.startsWith("/_next/static/")) {
    // Build files have unique names, so a saved copy is always the right one.
    event.respondWith(savedOfflineFile(request).then((saved) => saved || fetch(request)));
  }
});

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
