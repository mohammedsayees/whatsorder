import type {
  FulfilmentType,
  MenuOptionCatalog,
  MenuWithCategories,
  Restaurant
} from "@/lib/types";

// Lets New order open with no internet (browser only). Two things are kept on
// the device whenever New order is opened online:
//  1. the "shell": the static /pos-offline page and its JS/CSS, in the Cache
//     API. It holds no tenant data and no login. /dashboard-sw.js serves it
//     when a /admin page can't be reached.
//  2. the "snapshot": menu, options and the ticket settings for this
//     restaurant, in IndexedDB. No customers and no owner details; it is
//     removed when the device is signed out or used by another login.
// Orders punched on it go to the normal outbox (lib/offline-outbox.ts) and the
// server re-prices and re-checks them when they sync.

export const OFFLINE_POS_PATH = "/pos-offline";
// Also named in public/dashboard-sw.js.
export const OFFLINE_POS_CACHE = "whatsorder-offline-pos";
/** Present in the real offline page, so a maintenance or error page is never kept. */
export const OFFLINE_POS_MARKER = "data-offline-pos";

const SNAPSHOT_VERSION = 1;
// Same as the server's limit for back-dating a queued order (clampPunchedAt).
const SNAPSHOT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type OfflinePosSnapshot = {
  version: number;
  savedAt: string;
  restaurantId: string;
  userId: string;
  restaurant: Restaurant;
  menu: MenuWithCategories;
  optionCatalog?: MenuOptionCatalog;
  orderTypes: FulfilmentType[];
  deliveryFee: number;
  discountLimitPercent: number | null;
};

/** Only what the ticket and its printouts need; never owner or billing fields. */
export function offlineRestaurant(restaurant: Restaurant): Restaurant {
  return {
    id: restaurant.id,
    name: restaurant.name,
    slug: restaurant.slug,
    logo_url: null,
    whatsapp_number: restaurant.whatsapp_number,
    address: restaurant.address,
    delivery_fee: restaurant.delivery_fee,
    minimum_order_amount: restaurant.minimum_order_amount,
    country_code: restaurant.country_code,
    currency_code: restaurant.currency_code,
    locale: restaurant.locale,
    phone_country_code: restaurant.phone_country_code,
    time_zone: restaurant.time_zone,
    is_active: restaurant.is_active,
    created_at: restaurant.created_at
  };
}

export function usableSnapshot(value: unknown, now = Date.now()): OfflinePosSnapshot | null {
  const snapshot = value as OfflinePosSnapshot | undefined;
  if (!snapshot || snapshot.version !== SNAPSHOT_VERSION) return null;
  const age = now - Date.parse(snapshot.savedAt);
  // A clock that moved backwards still opens; an unreadable date doesn't.
  return Number.isNaN(age) || age > SNAPSHOT_MAX_AGE_MS ? null : snapshot;
}

async function withSnapshotStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("whatsorder-offline-pos", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("snapshot");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction("snapshot", mode);
      const request = run(transaction.objectStore("snapshot"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error ?? request.error);
      transaction.onabort = () => reject(transaction.error ?? request.error);
    });
  } finally {
    db.close();
  }
}

export async function saveOfflineSnapshot(
  data: Omit<OfflinePosSnapshot, "version" | "savedAt">
): Promise<void> {
  const snapshot: OfflinePosSnapshot = {
    ...data,
    restaurant: offlineRestaurant(data.restaurant),
    version: SNAPSHOT_VERSION,
    savedAt: new Date().toISOString()
  };
  await withSnapshotStore("readwrite", (store) => store.put(snapshot, "current"));
}

export async function loadOfflineSnapshot(): Promise<OfflinePosSnapshot | null> {
  return usableSnapshot(await withSnapshotStore<unknown>("readonly", (store) => store.get("current")));
}

/** Removes the snapshot unless it belongs to this login (null = signed out). */
export async function clearOfflineSnapshotUnless(
  owner: { restaurantId: string; userId: string } | null
): Promise<void> {
  // Read and delete in one transaction: New order may be saving a new one now.
  await withSnapshotStore<unknown>("readwrite", (store) => {
    const request = store.get("current");
    request.onsuccess = () => {
      const saved = request.result as OfflinePosSnapshot | undefined;
      if (!saved) return;
      if (owner && saved.restaurantId === owner.restaurantId && saved.userId === owner.userId) return;
      store.delete("current");
    };
    return request;
  });
}

/** Every JS/CSS file the page needs, from its tags and its embedded RSC data. */
export function shellAssetPaths(html: string): string[] {
  const found = html.matchAll(/static\/(?:chunks|css)\/[^"'\\\s<>]+?\.(?:js|css)(?:\?[^"'\\\s<>]*)?/g);
  return [...new Set([...found].map((match) => `/_next/${match[0].replaceAll("&amp;", "&")}`))];
}

/**
 * Saves the current build's offline page. Files first, page last, old files
 * after that: if the connection drops halfway, the previous copy still works.
 */
export async function refreshOfflineShell(): Promise<boolean> {
  const response = await fetch(OFFLINE_POS_PATH, { cache: "no-store" });
  if (!response.ok || response.redirected) return false;
  const html = await response.clone().text();
  if (!html.includes(OFFLINE_POS_MARKER)) return false;

  const cache = await caches.open(OFFLINE_POS_CACHE);
  const assets = shellAssetPaths(html);
  await Promise.all(
    assets.map(async (path) => {
      if (await cache.match(path, { ignoreVary: true })) return;
      const asset = await fetch(path);
      if (!asset.ok) throw new Error(`Offline file unavailable: ${path}`);
      await cache.put(path, asset);
    })
  );
  await cache.put(OFFLINE_POS_PATH, response);

  const keep = new Set([OFFLINE_POS_PATH, ...assets]);
  for (const request of await cache.keys()) {
    const url = new URL(request.url);
    if (!keep.has(url.pathname + url.search)) await cache.delete(request, { ignoreVary: true });
  }
  return true;
}

/** Keeps this device ready to open New order offline. Best effort: never throws. */
export async function prepareOfflinePos(
  data: Omit<OfflinePosSnapshot, "version" | "savedAt">
): Promise<void> {
  if (!("serviceWorker" in navigator) || !("caches" in window) || !("indexedDB" in window)) return;
  try {
    await saveOfflineSnapshot(data);
    // The same worker as "New order alerts" (DashboardAppCards).
    await navigator.serviceWorker.register("/dashboard-sw.js", { scope: "/admin" });
    await refreshOfflineShell();
    // Ask the browser not to clear queued orders or this copy to free space.
    await navigator.storage?.persist?.();
  } catch {
    // Storage blocked or connection lost: billing online is unaffected.
  }
}
