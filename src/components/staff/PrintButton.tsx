"use client";

import { Printer } from "lucide-react";

export function PrintButton() {
  return (
    <button
      className="focus-ring inline-flex items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-black print:hidden"
      onClick={() => window.print()}
      type="button"
    >
      <Printer size={14} /> Print / save PDF
    </button>
  );
}
