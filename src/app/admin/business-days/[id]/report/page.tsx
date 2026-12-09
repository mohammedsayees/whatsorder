import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BusinessDayReportActions } from "@/components/admin/BusinessDayReportActions";
import { BusinessDayReportDocument } from "@/components/admin/BusinessDayReportDocument";
import { unbilledFromReport } from "@/lib/unbilled-sales";
import {
  getBusinessDayReportView,
  getCardPaidOutsForShifts,
  getLateOrdersAfterDayClose,
  getUnbilledSalesForShifts
} from "@/lib/business-day-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import type { BusinessDayCloseReportSnapshot } from "@/lib/types";

export default async function BusinessDayReportPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const [session, { id }] = await Promise.all([
    requireRestaurantRole(["restaurant_admin", "owner", "manager"]),
    params
  ]);
  const view = await getBusinessDayReportView(session, id);
  if (!view) notFound();
  const report = view.reports[0].snapshot as BusinessDayCloseReportSnapshot;
  // Unbilled sales are stored as receipts but reported as sales.
  const unbilledTotal = unbilledFromReport(report).total;
  const shiftIds = report.shifts.map((shift) => shift.id);
  const [unbilledSales, cardPaidOuts, lateOrders] = await Promise.all([
    unbilledTotal > 0
      ? getUnbilledSalesForShifts(session, shiftIds)
      : Promise.resolve({ total: 0, byMethod: {} }),
    getCardPaidOutsForShifts(session, shiftIds),
    // The day report is final: orders synced after it closed are listed apart.
    getLateOrdersAfterDayClose(session, shiftIds, report.report_generated_at)
  ]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 print:max-w-none print:px-0 print:py-0">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <Link className="focus-ring inline-flex items-center gap-2 text-sm font-black text-leaf" href="/admin/shifts">
          <ArrowLeft size={16} /> Back to shifts
        </Link>
        <BusinessDayReportActions
          cardPaidOuts={cardPaidOuts}
          lateOrders={lateOrders}
          report={report}
          unbilledSales={unbilledSales}
          unbilledTotal={unbilledTotal}
        />
      </div>
      <BusinessDayReportDocument
        cardPaidOuts={cardPaidOuts}
        lateOrders={lateOrders}
        report={report}
        unbilledSales={unbilledSales}
        unbilledTotal={unbilledTotal}
      />
    </main>
  );
}
