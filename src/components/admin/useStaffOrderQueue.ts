"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { recordOrderPrintEventsAction } from "@/app/actions";
import { submitStaffOrderAction } from "@/app/admin/orders/actions";
import {
  enqueueOrder,
  isOutboxSupported,
  listQueuedOrders,
  removeQueuedOrder,
  updateQueuedOrder,
  type QueuedStaffOrder
} from "@/lib/offline-outbox";
import { outboxResultUpdate, queuedRetryUpdate } from "@/lib/outbox-retry";
import type { StaffOrderPayload } from "@/lib/staff-order-payload";

// Sync replays wait longer than a live punch: nothing is blocked on them, and
// slow connections deserve the extra patience before we call it unreachable.
const SYNC_TIMEOUT_MS = 15_000;
const SYNC_RETRY_INTERVAL_MS = 20_000;

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Request timed out")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (reason) => {
        clearTimeout(timer);
        reject(reason);
      }
    );
  });
}

/**
 * `paused` shows the queue without sending it: the offline page can't know
 * whether the login is still valid, so the live dashboard does it.
 */
export function useStaffOrderQueue(restaurantId: string, paused = false) {
  const [queue, setQueue] = useState<QueuedStaffOrder[]>([]);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const flushing = useRef(false);

  const refresh = useCallback(async () => {
    if (!isOutboxSupported()) {
      return;
    }
    setQueue(await listQueuedOrders(restaurantId));
  }, [restaurantId]);

  const flush = useCallback(async () => {
    if (paused || !isOutboxSupported() || flushing.current) {
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return;
    }

    flushing.current = true;

    const sendPending = async () => {
      const pending = (await listQueuedOrders(restaurantId)).filter(
        (entry) => entry.status === "queued" && (entry.nextAttemptAt ?? 0) <= Date.now()
      );

      for (const entry of pending) {
        setSyncingId(entry.clientOrderId);

        try {
          const result = await withTimeout(
            submitStaffOrderAction(entry.payload),
            SYNC_TIMEOUT_MS
          );

          const update = outboxResultUpdate(result, entry.attempts);
          if (update) await updateQueuedOrder(entry.clientOrderId, update);
          else {
            await removeQueuedOrder(entry.clientOrderId);
            if (entry.kotPrinted && result.order) {
              void recordOrderPrintEventsAction(
                result.order.id,
                [{ kind: "kot", isReprint: false }],
                navigator.userAgent
              ).catch(() => {});
            }
          }
        } catch {
          // Still unreachable — keep the entry queued and stop this round.
          await updateQueuedOrder(entry.clientOrderId,
            queuedRetryUpdate(entry.attempts, "Connection interrupted. Retrying automatically."));
          break;
        }
      }
    };

    try {
      // One sender per device: another dashboard tab may be sending already.
      if (navigator.locks) {
        await navigator.locks.request("whatsorder-outbox", { ifAvailable: true }, (lock) =>
          lock ? sendPending() : undefined
        );
      } else {
        await sendPending();
      }
    } finally {
      flushing.current = false;
      setSyncingId(null);
      await refresh();
    }
  }, [paused, refresh, restaurantId]);

  const enqueue = useCallback(
    async (payload: StaffOrderPayload, displayTotal: number, kotPrinted = false) => {
      if (!isOutboxSupported()) {
        throw new Error("offline-outbox-unsupported");
      }
      await enqueueOrder(payload, displayTotal, kotPrinted);
      await refresh();
    },
    [refresh]
  );

  const retry = useCallback(
    async (clientOrderId: string) => {
      await updateQueuedOrder(clientOrderId, { status: "queued", lastError: null, nextAttemptAt: 0 });
      await refresh();
      void flush();
    },
    [flush, refresh]
  );

  const discard = useCallback(
    async (clientOrderId: string) => {
      await removeQueuedOrder(clientOrderId);
      await refresh();
    },
    [refresh]
  );

  const markKotPrinted = useCallback(
    async (clientOrderId: string) => {
      await updateQueuedOrder(clientOrderId, { kotPrinted: true });
      await refresh();
    },
    [refresh]
  );

  useEffect(() => {
    void refresh().then(() => flush());

    const handleOnline = () => void flush();
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [flush, refresh]);

  // Keep retrying while anything is queued — covers "online but flaky", where
  // the browser never fires an offline/online transition.
  const hasQueued = queue.some((entry) => entry.status === "queued");

  useEffect(() => {
    if (!hasQueued) {
      return;
    }
    const timer = setInterval(() => void flush(), SYNC_RETRY_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [flush, hasQueued]);

  return { queue, syncingId, enqueue, retry, discard, markKotPrinted };
}
