"use client";

import { useEffect } from "react";
import { clearOfflineSnapshotUnless } from "@/lib/offline-pos";

/**
 * Removes the menu saved for offline billing when this device is signed out
 * (no ids) or now used by a different login or restaurant. Orders waiting to
 * sync are kept: they are stored separately.
 */
export function OfflinePosGuard({ restaurantId, userId }: { restaurantId?: string; userId?: string }) {
  useEffect(() => {
    if (typeof indexedDB === "undefined") return;
    void clearOfflineSnapshotUnless(restaurantId && userId ? { restaurantId, userId } : null).catch(() => {});
  }, [restaurantId, userId]);
  return null;
}
