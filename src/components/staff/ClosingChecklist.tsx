"use client";

import { CheckSquare, Loader2, Square } from "lucide-react";
import type { ChecklistView } from "@/lib/staff-checklist";

/**
 * The duties to tick before clocking out. Ticks are saved one by one, so the
 * list survives closing the page; state lives in the clock card, which needs
 * it to ask for a reason when something is left undone.
 */
export function ClosingChecklist({
  checklists,
  saving,
  error,
  onToggle
}: {
  checklists: ChecklistView[];
  /** Item ids whose tick is being saved. */
  saving: Set<string>;
  error: string | null;
  onToggle: (checklistId: string, itemId: string, done: boolean) => void;
}) {
  if (checklists.length === 0) return null;
  return (
    <div className="mt-4 grid gap-3">
      {checklists.map((checklist) => {
        const done = checklist.items.filter((item) => item.done).length;
        return (
          <div className="rounded-lg border border-stone-200 p-3" key={checklist.id}>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-black">{checklist.name}: before you clock out</h3>
              <span className={`text-xs font-black ${done === checklist.items.length ? "text-leaf" : "text-stone-500"}`}>
                {done}/{checklist.items.length}
              </span>
            </div>
            <ul className="mt-2 grid gap-1">
              {checklist.items.map((item) => (
                <li key={item.id}>
                  <button
                    aria-pressed={item.done}
                    className={`focus-ring flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-sm font-semibold ${
                      item.done ? "bg-emerald-50 text-stone-500 line-through" : "bg-stone-50 text-stone-900"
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
                    {item.label}
                  </button>
                </li>
              ))}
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
