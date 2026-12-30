"use client";

import { useEffect, useReducer } from "react";

import { REDRAW_AFTER_MS } from "@/components/admin/useStickyFormAction";

/**
 * Releases a page that arrived but stays undrawn (see useStickyFormAction): in
 * Next 15.5, following a link to a page with a long list could leave the old
 * page up until the dashboard's 15-second poll. Must sit in a layout, so it
 * is still mounted while the next page loads.
 */
export function RedrawAfterNavigation() {
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    let timers: number[] = [];
    const schedule = (event: Event) => {
      if (event.type === "click" && !(event.target as Element | null)?.closest?.("a[href]")) return;
      timers.forEach((timer) => window.clearTimeout(timer));
      timers = REDRAW_AFTER_MS.map((delay) => window.setTimeout(rerender, delay));
    };
    // Capture: forms and links here stop or handle the event themselves.
    document.addEventListener("click", schedule, true);
    document.addEventListener("submit", schedule, true);
    window.addEventListener("popstate", schedule);
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      document.removeEventListener("click", schedule, true);
      document.removeEventListener("submit", schedule, true);
      window.removeEventListener("popstate", schedule);
    };
  }, []);
  return null;
}
