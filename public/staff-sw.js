// Staff page service worker (shift reminder alerts). Registered by the staff
// page with scope /staff/, separate from the customer worker (/sw.js).
//
// The push payload never carries the staff link (links are stored hashed on
// the server). The page tells this worker its own address, which is kept in
// Cache Storage so a tapped notification can reopen it.

const STORE = "wo-staff-page";
const KEY = "/__wo_staff_page_url";
const STAFF_PATH = /^\/staff\/[A-Za-z0-9_-]{30,64}$/;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("message", (event) => {
  const path = event.data && event.data.type === "staff-page" ? event.data.path : null;
  if (typeof path !== "string" || !STAFF_PATH.test(path)) return;
  event.waitUntil(caches.open(STORE).then((cache) => cache.put(KEY, new Response(path))));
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
    self.registration.showNotification(payload.title || "Shift reminder", {
      body: payload.body || "Your shift starts soon.",
      icon: "/icons/staff-icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.tag || "shift-reminder",
      renotify: true,
      requireInteraction: true,
      vibrate: [400, 150, 400, 150, 800],
      data: { kind: "shift" }
    })
  );
});

async function staffPagePath() {
  try {
    const cache = await caches.open(STORE);
    const saved = await cache.match(KEY);
    const path = saved ? await saved.text() : null;
    return path && STAFF_PATH.test(path) ? path : null;
  } catch {
    return null;
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).pathname.startsWith("/staff/"));
      if (open) {
        await open.focus();
        return;
      }
      const path = await staffPagePath();
      if (path) await self.clients.openWindow(path);
    })()
  );
});
