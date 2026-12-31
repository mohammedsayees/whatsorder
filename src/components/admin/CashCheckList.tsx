import { formatCurrency } from "@/lib/currency";
import type { ShiftCashCheck } from "@/lib/shift-data";
import type { RestaurantLocalization } from "@/lib/types";

/** Saved mid-shift counts, newest first. Expected cash is null while it is hidden. */
export function CashCheckList({
  checks,
  formatDateTime,
  restaurant
}: {
  checks: ShiftCashCheck[];
  formatDateTime: (value: string) => string;
  restaurant: Partial<RestaurantLocalization>;
}) {
  return (
    <ul className="space-y-2">
      {checks.map((check) => (
        <li className="rounded-lg bg-stone-50 p-3 text-sm" key={check.id}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-bold">{formatDateTime(check.recordedAt)}</p>
              {check.recordedBy ? (
                <p className="text-xs text-stone-500">Counted by {check.recordedBy}</p>
              ) : null}
            </div>
            <p className="shrink-0 font-black">{formatCurrency(check.counted, restaurant)}</p>
          </div>
          {check.expected !== null && check.difference !== null ? (
            <p className={`mt-1 text-xs font-bold ${check.difference === 0 ? "text-emerald-700" : "text-amber-700"}`}>
              Expected {formatCurrency(check.expected, restaurant)} · {check.difference === 0
                ? "matches"
                : `${formatCurrency(Math.abs(check.difference), restaurant)} ${check.difference < 0 ? "short" : "over"}`}
            </p>
          ) : null}
          {check.denominations ? (
            <p className="mt-1 text-xs text-stone-500">
              {check.denominations
                .map((row) => `${row.count} × ${formatCurrency(row.minor / 100, restaurant)}`)
                .join(" · ")}
            </p>
          ) : null}
          {check.note ? <p className="mt-1 break-words text-xs text-stone-600">{check.note}</p> : null}
        </li>
      ))}
    </ul>
  );
}
