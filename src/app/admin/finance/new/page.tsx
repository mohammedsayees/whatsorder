import Link from "next/link";
import { FullBillForm } from "@/components/admin/FullBillForm";
import { formatRestaurantShortDateTime } from "@/lib/date-time";
import { getFinanceCategories, getFinanceRecurringCosts, requireFinancePermission } from "@/lib/finance-data";
import { getOpenShiftTill } from "@/lib/finance-paid-out-data";
import { SimpleBillForm } from "@/components/admin/SimpleBillForm";
import { getFinanceMode } from "@/lib/finance-mode";
import { getSupplierMemory } from "@/lib/finance-data";
import { getVendorOptions } from "@/lib/vendor-data";
import { emptySupplierMemory } from "@/lib/vendors";

export default async function NewFinanceExpensePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ session, access }, query] = await Promise.all([requireFinancePermission("create"), searchParams]);
  const [categories, recurring, till, vendors, supplierMemory] = await Promise.all([
    getFinanceCategories(session.restaurantId), getFinanceRecurringCosts(session.restaurantId),
    getOpenShiftTill(session, access.approve).catch(() => null),
    getVendorOptions(session.restaurantId),
    getSupplierMemory(session.restaurantId).catch(() => emptySupplierMemory)
  ]);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: session.restaurant.time_zone ?? "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

  if ((await getFinanceMode(session)) === "simple") {
    return (
      <main className="mx-auto max-w-2xl px-4 py-6">
        <Link className="text-sm font-bold text-leaf" href="/admin/finance">← Back</Link>
        <h1 className="mt-3 text-3xl font-black text-ink">Type in a bill</h1>
        <p className="mt-1 text-sm text-stone-600">Four quick questions. Have a photo? Use “Add a bill” instead.</p>
        {query.error ? <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{query.error}</p> : null}
        <div className="mt-5">
          <SimpleBillForm
            canApprove={access.approve}
            categories={categories.map((category) => ({ id: category.id, name: category.name }))}
            kind="manual"
            till={till ? {
              shiftId: till.shiftId,
              label: `${till.shiftName} shift, opened ${formatRestaurantShortDateTime(till.openedAt, session.restaurant)}`,
              unbilledAmountsFils: till.unbilled.map((row) => row.amountFils)
            } : null}
            supplierMemory={supplierMemory}
            today={today}
            vendors={vendors ?? []}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 lg:px-8">
      <Link className="text-sm font-bold text-leaf" href="/admin/finance">← Back to expenses</Link>
      <h1 className="mt-3 text-3xl font-black text-ink">Add manual expense</h1>
      <p className="mt-2 text-sm text-stone-600">Amounts are stored exactly in fils. Link scheduled payments so cash is recorded without double-counting the recurring accrual.</p>
      {query.error ? <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{query.error}</p> : null}
      <FullBillForm
        canApprove={access.approve}
        categories={categories.map(({ id, name }) => ({ id, name }))}
        recurringCosts={recurring.filter((cost) => cost.is_active).map(({ id, description }) => ({ id, description }))}
        supplierMemory={supplierMemory}
        till={till}
        tillOpenedAtLabel={till ? formatRestaurantShortDateTime(till.openedAt, session.restaurant) : ""}
        today={today}
        vendors={vendors ?? []}
      />
    </main>
  );
}
