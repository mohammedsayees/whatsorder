"use client";

import { SlidersHorizontal } from "lucide-react";
import { useState, type ReactNode } from "react";

// Phones: the dropdowns hide behind a "Filters" button so the order list
// starts near the top of the screen. Desktop: they sit inline in the form's
// grid (`lg:contents`). Changing any dropdown applies it straight away.
export function OrderFilterPanel({
  activeCount,
  children
}: {
  activeCount: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        aria-controls="order-filter-panel"
        aria-expanded={open}
        className={`focus-ring inline-flex items-center gap-1.5 rounded-lg border px-3 text-sm font-black lg:hidden ${
          open || activeCount > 0
            ? "border-ink bg-ink text-white"
            : "border-stone-200 bg-white text-stone-700"
        }`}
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <SlidersHorizontal size={16} />
        Filters
        {activeCount > 0 ? (
          <span className="rounded-full bg-white/20 px-1.5 text-xs">{activeCount}</span>
        ) : null}
      </button>
      <div
        className={`${open ? "grid" : "hidden"} col-span-full grid-cols-2 gap-2 lg:contents`}
        id="order-filter-panel"
        onChange={(event) => {
          const target = event.target;
          if (target instanceof HTMLSelectElement) {
            target.form?.requestSubmit();
          }
        }}
      >
        {children}
      </div>
    </>
  );
}
