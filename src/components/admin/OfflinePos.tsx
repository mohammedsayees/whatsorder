"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CloudOff, RefreshCw } from "lucide-react";
import { StaffOrderEntry } from "@/components/admin/StaffOrderEntry";
import { loadOfflineSnapshot, type OfflinePosSnapshot } from "@/lib/offline-pos";
import { listDrafts } from "@/lib/staff-drafts";

const LIVE_POS_PATH = "/admin/orders/new";
const CHECK_INTERVAL_MS = 10_000;
const CHECK_TIMEOUT_MS = 8_000;

// navigator.onLine only knows about the Wi-Fi, not whether the internet behind
// it works, so ask the site for a tiny file.
async function siteReachable(): Promise<boolean> {
  try {
    const response = await fetch("/manifest.json", {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** New order from the copy saved on this device, shown while there is no internet. */
export function OfflinePos() {
  const [snapshot, setSnapshot] = useState<OfflinePosSnapshot | null | undefined>(undefined);
  const [reachable, setReachable] = useState(false);
  const idleChecks = useRef(0);

  useEffect(() => {
    loadOfflineSnapshot().then(setSnapshot, () => setSnapshot(null));
  }, []);

  const check = useCallback(async () => {
    const online = await siteReachable();
    setReachable(online);
    if (!online || snapshot === undefined) {
      idleChecks.current = 0;
      return;
    }
    // Go back to the live screen by itself, but never while a bill is being
    // punched. Two idle checks in a row so a ticket that just printed is done.
    const drafts = snapshot
      ? await listDrafts(`${snapshot.restaurantId}:${snapshot.userId}:new`).catch(() => [])
      : [];
    const busy = drafts.some((draft) => draft.attempt || Object.keys(draft.lines).length > 0);
    idleChecks.current = busy ? 0 : idleChecks.current + 1;
    if (idleChecks.current >= 2) window.location.assign(LIVE_POS_PATH);
  }, [snapshot]);

  useEffect(() => {
    void check();
    const timer = window.setInterval(() => void check(), CHECK_INTERVAL_MS);
    const onOnline = () => void check();
    window.addEventListener("online", onOnline);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", onOnline);
    };
  }, [check]);

  if (snapshot === undefined) {
    return <p className="p-6 text-center text-sm font-bold text-stone-500">Opening the saved menu…</p>;
  }

  const reconnect = (
    <a
      className="focus-ring inline-flex shrink-0 items-center gap-2 rounded-lg bg-leaf px-4 py-2.5 text-sm font-black text-white"
      href={LIVE_POS_PATH}
    >
      <RefreshCw size={16} />
      {reachable ? "Reconnect now" : "Try again"}
    </a>
  );

  if (!snapshot) {
    return (
      <section className="mx-auto mt-16 max-w-md rounded-xl border border-stone-200 bg-white p-6 text-center shadow-sm">
        <CloudOff className="mx-auto text-amber-700" size={32} />
        <h1 className="mt-3 text-xl font-black">No internet connection</h1>
        <p className="mb-5 mt-2 text-sm text-stone-600">
          This device has no recent saved menu, so it can&apos;t take orders offline yet. Connect to the internet and
          open New order once. After that it also opens without internet.
        </p>
        {reconnect}
      </section>
    );
  }

  const savedAt = new Date(snapshot.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

  return (
    <>
      <header className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 shadow-sm">
        <CloudOff className="shrink-0 text-amber-700" size={20} />
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-black leading-tight">New order · {reachable ? "internet is back" : "offline"}</h1>
          <p className="text-xs font-semibold text-amber-900" role="status">
            {reachable
              ? "Reconnect to send the saved orders. A bill you have started stays on this device."
              : `${snapshot.restaurant.name} · Orders are saved on this device and sent when the internet returns. Menu and prices from ${savedAt}.`}
          </p>
        </div>
        {reconnect}
      </header>
      <StaffOrderEntry
        deliveryFee={snapshot.deliveryFee}
        discountLimitPercent={snapshot.discountLimitPercent}
        menu={snapshot.menu}
        offline
        optionCatalog={snapshot.optionCatalog}
        orderTypes={snapshot.orderTypes}
        restaurant={snapshot.restaurant}
        staffUserId={snapshot.userId}
      />
    </>
  );
}
