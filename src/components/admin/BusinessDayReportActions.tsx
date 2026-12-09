"use client";

import { useCallback, useState } from "react";
import { FileDown, Printer } from "lucide-react";
import { renderBusinessDayThermalReport, type BusinessDayThermalOptions } from "@/lib/business-day-report-print";
import { printHtmlDocument } from "@/lib/print-ticket";
import type { BusinessDayCloseReportSnapshot } from "@/lib/types";

export function BusinessDayReportActions({
  report,
  ...options
}: BusinessDayThermalOptions & { report: BusinessDayCloseReportSnapshot }) {
  const [printError, setPrintError] = useState<string | null>(null);
  const { unbilledTotal, unbilledSales, cardPaidOuts, lateOrders } = options;

  const printThermal = useCallback(() => {
    setPrintError(null);
    printHtmlDocument(
      renderBusinessDayThermalReport(report, { unbilledTotal, unbilledSales, cardPaidOuts, lateOrders }),
      setPrintError,
      // One continuous slip on the KOT printer, however long the day was.
      { singlePageWidthMm: 80 }
    );
  }, [report, unbilledTotal, unbilledSales, cardPaidOuts, lateOrders]);

  return (
    <div className="print:hidden">
      <div className="flex flex-wrap justify-end gap-2">
        <button
          className="focus-ring inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-black text-white"
          onClick={printThermal}
          type="button"
        >
          <Printer size={16} />
          Print 80 mm slip
        </button>
        <button
          className="focus-ring inline-flex items-center gap-2 rounded-lg border border-ink px-4 py-2.5 text-sm font-black"
          onClick={() => window.print()}
          type="button"
        >
          <FileDown size={16} />
          Print / save A4 PDF
        </button>
      </div>
      {printError ? (
        <p className="mt-2 text-xs font-bold text-rose-700" role="status">{printError}</p>
      ) : null}
    </div>
  );
}
