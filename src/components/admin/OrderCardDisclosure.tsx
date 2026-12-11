"use client";

import { ChevronDown, MoreHorizontal } from "lucide-react";
import { createContext, useContext, useId, useState, type ReactNode } from "react";

// An order card's "More" panel. The toggle sits inside the card body (next to
// the item count) instead of on its own strip, so a collapsed card stays
// short; the panel itself renders below the body. Server-rendered content is
// passed in as children, so the order list stays a server component.

type DisclosureState = { open: boolean; panelId: string; toggle: () => void };

const OrderCardDisclosureContext = createContext<DisclosureState | null>(null);

function useDisclosure(component: string) {
  const state = useContext(OrderCardDisclosureContext);
  if (!state) throw new Error(`${component} must be inside OrderCardDisclosure`);
  return state;
}

export function OrderCardDisclosure({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <OrderCardDisclosureContext.Provider
      value={{ open, panelId, toggle: () => setOpen((value) => !value) }}
    >
      {/* group/order + data-more-open let server markup react to the state,
          e.g. hide the short item preview while the full list is shown. */}
      <div className="group/order" data-more-open={open ? "" : undefined}>
        {children}
      </div>
    </OrderCardDisclosureContext.Provider>
  );
}

export function OrderCardMoreButton() {
  const { open, panelId, toggle } = useDisclosure("OrderCardMoreButton");

  return (
    <button
      aria-controls={panelId}
      aria-expanded={open}
      className="focus-ring inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-black text-stone-600 hover:bg-stone-100"
      onClick={toggle}
      type="button"
    >
      <MoreHorizontal aria-hidden="true" size={15} />
      {open ? "Less" : "More"}
      <ChevronDown
        aria-hidden="true"
        className={`transition-transform ${open ? "rotate-180" : ""}`}
        size={14}
      />
    </button>
  );
}

export function OrderCardMorePanel({ children }: { children: ReactNode }) {
  const { open, panelId } = useDisclosure("OrderCardMorePanel");

  // Kept mounted while closed so print/tax/discount state survives a toggle.
  return (
    <div hidden={!open} id={panelId}>
      {children}
    </div>
  );
}
