"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CircleCheck, CloudOff, RefreshCw } from "lucide-react";
import { useStaffOrderQueue } from "@/components/admin/useStaffOrderQueue";

const SENT_MESSAGE_MS = 10_000;

const orders = (count: number) => `${count} order${count === 1 ? "" : "s"}`;

/**
 * On every dashboard page: sends orders punched offline on this device and
 * says how many are still waiting, so sales are never missing unnoticed.
 */
export function UnsentOrdersNotice({ restaurantId }: { restaurantId: string }) {
  const { queue, syncingId } = useStaffOrderQueue(restaurantId);
  const [allSent, setAllSent] = useState(false);
  const previous = useRef(0);

  useEffect(() => {
    if (previous.current > 0 && queue.length === 0) setAllSent(true);
    if (queue.length > 0) setAllSent(false);
    previous.current = queue.length;
  }, [queue.length]);

  useEffect(() => {
    if (!allSent) return;
    const timer = window.setTimeout(() => setAllSent(false), SENT_MESSAGE_MS);
    return () => window.clearTimeout(timer);
  }, [allSent]);

  const failed = queue.filter((entry) => entry.status === "failed").length;
  const waiting = queue.length - failed;

  return (
    <div className="print:hidden" role="status">
      {queue.length > 0 ? (
        <div
          className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3 text-sm font-bold sm:px-6 lg:px-8 ${
            failed > 0 ? "border-rose-200 bg-rose-50 text-rose-800" : "border-amber-300 bg-amber-50 text-amber-900"
          }`}
        >
          {syncingId ? (
            <RefreshCw className="shrink-0 animate-spin" size={18} />
          ) : (
            <CloudOff className="shrink-0" size={18} />
          )}
          <p className="min-w-0 flex-1">
            {failed > 0 ? `${orders(failed)} saved offline could not be sent and need${failed === 1 ? "s" : ""} checking. ` : ""}
            {waiting > 0
              ? syncingId
                ? `Sending ${orders(waiting)} saved offline on this device…`
                : `${orders(waiting)} saved offline on this device, waiting to send. Not in Orders or shift totals yet.`
              : ""}
          </p>
          <Link className="focus-ring shrink-0 rounded-lg border border-current px-3 py-1.5 font-black" href="/admin/orders/new">
            {failed > 0 ? "Check orders" : "View"}
          </Link>
        </div>
      ) : allSent ? (
        <p className="flex items-center gap-2 border-b border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800 sm:px-6 lg:px-8">
          <CircleCheck className="shrink-0" size={18} />
          All orders saved offline have been sent.
        </p>
      ) : null}
    </div>
  );
}
