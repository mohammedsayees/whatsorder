"use client";

import { formatFils } from "@/lib/finance";
import { typedFils } from "@/lib/vendor-payments";

export type ShareRow = { id: string; title: string; detail: string; openFils: number; note?: string };
/** What is typed for each ticked bill. */
export type Shares = Record<string, string>;

/** The ticked bills with their amounts; `fils` is null where an amount is missing or too high. */
export function readShares(rows: { id: string; openFils: number }[], shares: Shares) {
  const ticked = rows.filter((row) => row.id in shares).map((row) => {
    const fils = typedFils(shares[row.id]);
    return { id: row.id, fils: fils !== null && fils <= row.openFils ? fils : null };
  });
  return {
    ticked,
    totalFils: ticked.reduce((sum, row) => sum + (row.fils ?? 0), 0),
    valid: ticked.length > 0 && ticked.every((row) => row.fils !== null)
  };
}

/** Bills to tick, each with how much of it is paid. */
export function BillShares({ rows, shares, onToggle, onAmount }: {
  rows: ShareRow[];
  shares: Shares;
  onToggle: (id: string, ticked: boolean) => void;
  onAmount: (id: string, value: string) => void;
}) {
  return (
    <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white">
      {rows.map((row) => {
        const ticked = row.id in shares;
        const fils = ticked ? typedFils(shares[row.id]) : null;
        return (
          <li className={`px-3 py-3 ${ticked ? "bg-mint/40" : ""}`} key={row.id}>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <label className="flex min-w-0 flex-1 basis-32 cursor-pointer items-start gap-3">
                <input
                  checked={ticked}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-leaf"
                  onChange={(event) => onToggle(row.id, event.target.checked)}
                  type="checkbox"
                />
                <span className="min-w-0">
                  <span className="block break-words text-sm font-black text-ink">{row.title}</span>
                  <span className="block break-words text-xs text-stone-600">{row.detail}</span>
                </span>
              </label>
              {ticked ? (
                <label className="flex items-center gap-1.5 text-xs font-bold text-stone-600">
                  AED
                  <input
                    aria-label={`Amount for ${row.title}`}
                    className="focus-ring w-24 rounded-lg border border-stone-300 bg-white px-2 py-2 text-right text-base font-black text-ink"
                    inputMode="decimal"
                    onChange={(event) => onAmount(row.id, event.target.value)}
                    value={shares[row.id]}
                  />
                </label>
              ) : <span className="text-sm font-black">{formatFils(row.openFils)}</span>}
            </div>
            {ticked && fils !== null && fils > row.openFils ? (
              <p className="mt-1 text-right text-xs font-bold text-red-700">Only {formatFils(row.openFils)} can go here</p>
            ) : ticked && fils !== null && fils < row.openFils ? (
              <p className="mt-1 text-right text-xs font-bold text-amber-900">{formatFils(row.openFils - fils)} will be left</p>
            ) : null}
            {ticked && row.note ? <p className="mt-1 text-xs font-bold text-amber-900">{row.note}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}
