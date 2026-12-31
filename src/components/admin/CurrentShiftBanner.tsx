import Link from "next/link";
import { AlertTriangle, ChevronRight, WalletCards } from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import type { CurrentShiftView } from "@/lib/shift-data";
import type { Restaurant } from "@/lib/types";

// One tappable strip: the whole row opens the shifts page.
export function CurrentShiftBanner({
  className = "mt-3",
  currentShift,
  restaurant
}: {
  /** Layout classes from the parent (margin / flex sizing). */
  className?: string;
  currentShift: CurrentShiftView | null;
  restaurant: Restaurant;
}) {
  if (!currentShift) {
    return (
      <Link
        className={`focus-ring ${className} flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 hover:bg-amber-100`}
        href="/admin/shifts"
        title="Completed orders stay unassigned until a shift is opened."
      >
        <AlertTriangle className="shrink-0" size={18} />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-black">No shift open</span>
          <span className="hidden sm:inline"> · completed orders stay unassigned</span>
        </span>
        <span className="shrink-0 font-black">Open shift</span>
        <ChevronRight className="shrink-0" size={18} />
      </Link>
    );
  }

  return (
    <Link
      aria-label={`Current shift: ${currentShift.shift.shift_name}. View shift`}
      className={`focus-ring ${className} flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950 hover:bg-emerald-100`}
      href="/admin/shifts"
    >
      <WalletCards className="shrink-0 text-emerald-700" size={18} />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-black">{currentShift.shift.shift_name}</span>
        {" · "}
        {currentShift.summary.completed_order_count} done
        {/* This strip sits on the counter screen, so with a passcode set it
            never shows the amount, not even during a reveal. */}
        {currentShift.cashHidden || currentShift.passcode.isSet ? null : (
          <>
            {" · "}
            <span className="font-black">
              {formatCurrency(currentShift.summary.expected_cash_amount, restaurant)}
            </span>
            <span className="hidden xl:inline"> expected cash</span>
          </>
        )}
      </span>
      <ChevronRight className="shrink-0 text-emerald-700" size={18} />
    </Link>
  );
}
