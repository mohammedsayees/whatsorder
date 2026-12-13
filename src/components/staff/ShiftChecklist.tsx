"use client";

import { useState } from "react";
import { CheckCircle2, CheckSquare, Loader2, Square } from "lucide-react";
import type { ChecklistView } from "@/lib/staff-checklist";

const HEADINGS: Record<ChecklistView["moment"], string> = {
  clock_in: "start of shift",
  clock_out: "tick as you go · all done by clock-out"
};

/** How tick times read on the staff page. */
export type TickClock = { locale: string; timeZone: string };

/**
 * The shift's duties: opening lists (to do right after clocking in) first,
 * then closing lists. Ticks are saved one by one, so the lists survive
 * closing the page; state lives in the clock card, which needs it to ask for
 * a reason when something is left undone at clock-out.
 */
export function ShiftChecklist({
  checklists,
  saving,
  error,
  onToggle,
  clock
}: {
  checklists: ChecklistView[];
  /** Item ids whose tick is being saved. */
  saving: Set<string>;
  error: string | null;
  onToggle: (checklistId: string, itemId: string, done: boolean) => void;
  /** Shows when each duty was ticked; left out, no times show. */
  clock?: TickClock;
}) {
  const timeOf = (iso: string | null) => {
    if (!iso || !clock) return null;
    try {
      return new Intl.DateTimeFormat(clock.locale, { timeStyle: "short", timeZone: clock.timeZone }).format(new Date(iso));
    } catch {
      return null;
    }
  };
  // Finished opening lists fold away so the closing duties come first on screen.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  if (checklists.length === 0) return null;
  return (
    <div className="mt-4 grid gap-3">
      {checklists.map((checklist) => {
        const done = checklist.items.filter((item) => item.done).length;
        const allDone = done === checklist.items.length;
        if (checklist.moment === "clock_in" && allDone && !expanded.has(checklist.id)) {
          return (
            <button
              className="focus-ring flex w-full items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-left text-sm font-black text-emerald-900"
              key={checklist.id}
              onClick={() => setExpanded((current) => new Set(current).add(checklist.id))}
              type="button"
            >
              <span className="flex items-center gap-2">
                <CheckCircle2 size={18} /> {checklist.name}: all {checklist.items.length} done
              </span>
              <span className="text-xs font-bold underline">Show</span>
            </button>
          );
        }
        return (
          <div
            className={`rounded-lg border p-3 ${checklist.moment === "clock_in" && !allDone ? "border-amber-300" : "border-stone-200"}`}
            key={checklist.id}
          >
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-black">
                {checklist.name}: {HEADINGS[checklist.moment]}
              </h3>
              <span className={`text-xs font-black ${allDone ? "text-leaf" : "text-stone-500"}`}>
                {done}/{checklist.items.length}
              </span>
            </div>
            {checklist.coveringFor ? (
              <p className="mt-0.5 text-xs font-semibold text-sky-800">You&apos;re covering today ({checklist.coveringFor}).</p>
            ) : null}
            <ul className="mt-2 grid gap-1">
              {checklist.items.map((item) => {
                const tickedAt = item.done ? timeOf(item.doneAt) : null;
                return (
                <li key={item.id}>
                  <button
                    aria-pressed={item.done}
                    className={`focus-ring flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-sm font-semibold ${
                      item.done ? "bg-emerald-50 text-stone-500" : "bg-stone-50 text-stone-900"
                    }`}
                    onClick={() => onToggle(checklist.id, item.id, !item.done)}
                    type="button"
                  >
                    {saving.has(item.id) ? (
                      <Loader2 className="shrink-0 animate-spin text-stone-400" size={20} />
                    ) : item.done ? (
                      <CheckSquare className="shrink-0 text-leaf" size={20} />
                    ) : (
                      <Square className="shrink-0 text-stone-400" size={20} />
                    )}
                    <span className={`min-w-0 flex-1 ${item.done ? "line-through" : ""}`}>{item.label}</span>
                    {tickedAt ? (
                      <span className="shrink-0 text-xs font-bold text-leaf">
                        <span className="sr-only">ticked at </span>
                        {tickedAt}
                      </span>
                    ) : null}
                  </button>
                </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {error ? (
        <p className="text-sm font-semibold text-rose-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
