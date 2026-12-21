"use client";

import { useState } from "react";
import { FileDown, Printer } from "lucide-react";
import { printHtmlDocument } from "@/lib/print-ticket";

/**
 * 80 mm prints the receipt-printer version (one continuous slip, single
 * column); A4 prints the on-screen table for a normal printer or PDF.
 */
export function CreditStatementPrintActions({ thermalHtml }: { thermalHtml: string }) {
  const [printError, setPrintError] = useState<string | null>(null);
  return (
    <>
      <button
        className="focus-ring inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-black text-white"
        onClick={() => {
          setPrintError(null);
          // Fixed 80 × 297 mm pages (set in the document), not one page fitted
          // to the content: a long statement would be shrunk to fit the paper.
          printHtmlDocument(thermalHtml, setPrintError);
        }}
        type="button"
      >
        <Printer size={16} />
        Print 80 mm
      </button>
      <button
        className="focus-ring inline-flex items-center gap-2 rounded-lg border border-ink bg-white px-4 py-2.5 text-sm font-black"
        onClick={() => window.print()}
        type="button"
      >
        <FileDown size={16} />
        Print / save A4 PDF
      </button>
      {printError ? (
        <p className="basis-full text-xs font-bold text-rose-700" role="status">{printError}</p>
      ) : null}
    </>
  );
}
