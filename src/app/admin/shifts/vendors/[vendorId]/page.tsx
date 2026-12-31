import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { PageLinks, pageFromParam } from "@/components/admin/PageLinks";
import { SamePaymentHint, VendorBillsSection } from "@/components/admin/VendorBillsSection";
import { VendorDetailsForm, VendorStatusButton } from "@/components/admin/VendorForms";
import { formatCurrency } from "@/lib/currency";
import { formatRestaurantShortDateTime, getRestaurantDateKey } from "@/lib/date-time";
import { getFinanceAccess, getFinanceCategories } from "@/lib/finance-data";
import { planAllowsOrFalse } from "@/lib/plan-gates";
import { getShiftStaffNames } from "@/lib/shift-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getVendor, getVendorBills, getVendorHistory, VENDOR_HISTORY_PAGE } from "@/lib/vendor-data";

export const dynamic = "force-dynamic";

const monthName = (month: string) => month === "all"
  ? "All months"
  : new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${month}-01T00:00:00Z`));

export default async function VendorPage({ params, searchParams }: {
  params: Promise<{ vendorId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireRestaurantRole(["restaurant_admin", "owner", "manager"]);
  const { vendorId } = await params;
  const query = await searchParams;
  const vendor = await getVendor(session.restaurantId, vendorId);
  if (!vendor) notFound();
  if (vendor.merged_into_id) redirect(`/admin/shifts/vendors/${vendor.merged_into_id}`);

  const page = pageFromParam(query.page);
  const billsPage = pageFromParam(query.bills);
  const access = await getFinanceAccess(session);
  const financeVisible = access.view &&
    await planAllowsOrFalse(session.restaurantId, "finance");
  // Bills are kept in AED only.
  const billsVisible = financeVisible && session.restaurant.currency_code === "AED";
  const [history, categories, bills] = await Promise.all([
    getVendorHistory(session.restaurantId, vendor.id, {
      month: typeof query.month === "string" ? query.month : null, page
    }),
    financeVisible ? getFinanceCategories(session.restaurantId, true) : null,
    billsVisible ? getVendorBills(session.restaurantId, vendor.id, { page: billsPage }) : null
  ]);
  const names = await getShiftStaffNames(
    history.payments.map((payment) => ({ opened_by_user_id: payment.recordedBy }))
  );

  const path = `/admin/shifts/vendors/${vendor.id}`;
  const thisMonth = getRestaurantDateKey(new Date(), session.restaurant).slice(0, 7);
  const lastMonth = new Date(Date.UTC(Number(thisMonth.slice(0, 4)), Number(thisMonth.slice(5)) - 2, 1))
    .toISOString().slice(0, 7);
  const money = (value: number) => formatCurrency(value, session.restaurant);
  const shownIn = history.month === "all" ? "in total" : `in ${monthName(history.month)}`;
  const months = [...new Set([...(history.month === "all" ? [] : [history.month]), ...history.months])]
    .sort().reverse();
  const merged = typeof query.merged === "string" && /^\d{1,7}$/.test(query.merged) ? Number(query.merged) : null;
  const mergedBills = bills && typeof query.merged_bills === "string" && /^[1-9]\d{0,6}$/.test(query.merged_bills)
    ? Number(query.merged_bills) : 0;
  const hintFor = new Map([...(bills?.samePayment ?? [])].reverse().map((pair) => [`${pair.kind}-${pair.paidOutId}`, pair]));
  const contact = [vendor.phone, vendor.tax_number ? `Tax number ${vendor.tax_number}` : null].filter(Boolean).join(" · ");
  const status = !vendor.is_active ? "Inactive" : vendor.reviewed_at ? null : "New, to check";

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 lg:px-8">
      <Link className="focus-ring text-sm font-bold text-leaf" href="/admin/shifts/vendors">← Back to Vendors</Link>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="min-w-0 break-words text-3xl font-black">{vendor.name}</h1>
        {status ? <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">{status}</span> : null}
      </div>
      {contact ? <p className="mt-1 break-words text-stone-600">{contact}</p> : null}
      {vendor.otherNames.length ? (
        <p className="mt-1 break-words text-sm text-stone-600">Also written as: {vendor.otherNames.join(", ")}</p>
      ) : null}
      {vendor.notes ? <p className="mt-1 whitespace-pre-line break-words text-sm text-stone-500">{vendor.notes}</p> : null}
      {merged !== null ? (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800" role="status">
          Merged. {merged} {merged === 1 ? "payment" : "payments"}
          {mergedBills ? ` and ${mergedBills} ${mergedBills === 1 ? "bill" : "bills"}` : ""} moved.
        </p>
      ) : null}
      {typeof query.success === "string" ? (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800" role="status">✓ {query.success}</p>
      ) : null}
      <div className="mt-4 flex flex-wrap items-start gap-2">
        {vendor.is_active && !vendor.reviewed_at ? (
          <VendorStatusButton status="confirm" vendorId={vendor.id} vendorName={vendor.name} />
        ) : null}
        <VendorDetailsForm
          categories={categories
            ?.filter((category) => category.is_active || category.id === vendor.default_category_id)
            .map(({ id, name }) => ({ id, name })) ?? null}
          vendor={vendor}
        />
        <Link
          className="focus-ring rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-black"
          href={`/admin/shifts/vendors/merge?from=${vendor.id}`}
        >
          Merge
        </Link>
        <VendorStatusButton
          status={vendor.is_active ? "deactivate" : "reactivate"}
          vendorId={vendor.id}
          vendorName={vendor.name}
        />
      </div>

      <h2 className="mt-7 text-xl font-black">Paid from shifts</h2>
      <p className="mt-1 text-sm text-stone-500">Bank transfers and other payments made outside a shift are not included.</p>
      <dl className="mt-3 grid gap-3 sm:grid-cols-3">
        {([[monthName(thisMonth), history.thisMonth], [monthName(lastMonth), history.lastMonth], ["This year", history.thisYear]] as const)
          .map(([label, total]) => (
            <div className="rounded-lg border border-stone-200 bg-white p-4 shadow-sm" key={label}>
              <dt className="text-sm font-bold text-stone-500">{label}</dt>
              <dd className="mt-1 text-2xl font-black">{money(total.cash + total.card)}</dd>
              <dd className="mt-0.5 text-xs text-stone-500">Cash {money(total.cash)} · Card {money(total.card)}</dd>
            </div>
          ))}
      </dl>

      {bills ? (
        <VendorBillsSection
          bills={bills}
          canApprove={access.approve}
          page={billsPage}
          pageHref={(next) => `${path}?month=${history.month}&bills=${next}#bills`}
          vendorId={vendor.id}
        />
      ) : null}

      <section className="mt-5 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-black">Payments</h2>
            <p className="mt-1 text-sm text-stone-500">
              {history.shown.count} {history.shown.count === 1 ? "payment" : "payments"} {shownIn}, {money(history.shown.amount)}.
              {" "}Voided payments are not counted.
            </p>
          </div>
          {history.months.length ? (
            <form className="flex items-end gap-2">
              <label className="text-sm font-bold text-stone-700">
                <span className="sr-only">Month</span>
                <select
                  className="focus-ring rounded-lg border border-stone-200 bg-white px-3 py-2 font-normal"
                  defaultValue={history.month}
                  key={history.month}
                  name="month"
                >
                  {months.map((month) => <option key={month} value={month}>{monthName(month)}</option>)}
                  <option value="all">All months</option>
                </select>
              </label>
              <button className="focus-ring rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-black" type="submit">Show</button>
            </form>
          ) : null}
        </div>
        {history.payments.length ? (
          <ul className="mt-3 divide-y divide-stone-100">
            {history.payments.map((payment) => {
              const when = formatRestaurantShortDateTime(payment.recordedAt, session.restaurant);
              const kind = payment.kind === "card" ? "Card" : "Cash";
              const who = names.get(payment.recordedBy) ?? "Team member";
              const hint = hintFor.get(`${payment.kind}-${payment.id}`);
              const faded = payment.voided ? "text-stone-500" : "";
              const shift = (
                <Link
                  className="focus-ring font-bold text-leaf"
                  href={payment.shiftClosed ? `/admin/shifts/${payment.shiftId}/report` : "/admin/shifts"}
                  prefetch={false}
                >
                  {payment.shiftClosed ? "Shift report" : "Open shift"}
                </Link>
              );
              return (
                <li
                  className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-3 md:grid-cols-[10rem_3rem_minmax(0,1fr)_6rem_6rem_6rem] ${faded}`}
                  key={`${payment.kind}-${payment.id}`}
                >
                  <span className="hidden text-sm md:block">{when}</span>
                  <span className="hidden text-sm font-bold md:block">{kind}</span>
                  <p className="min-w-0 break-words font-bold">
                    <span className={payment.voided ? "line-through" : ""}>{payment.reason}</span>
                    {payment.voided ? <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-xs">Voided</span> : null}
                  </p>
                  <span className="hidden break-words text-sm md:block">{who}</span>
                  <span className="hidden text-sm md:block">{shift}</span>
                  <p className={`text-right font-black ${payment.voided ? "line-through" : ""}`}>{money(payment.amount)}</p>
                  <p className="col-span-2 mt-0.5 text-sm text-stone-500 md:hidden">{when} · {kind} · {who} · {shift}</p>
                  {hint ? <div className="col-span-full"><SamePaymentHint canMatch={access.approve} on="payment" pair={hint} /></div> : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-4 rounded-lg border border-dashed border-stone-200 p-5 text-center text-sm text-stone-500">
            {history.months.length ? "No payments here." : "No payments from a shift yet."}
          </p>
        )}
        <PageLinks
          href={(next) => `${path}?month=${history.month}&page=${next}`}
          page={page}
          pageSize={VENDOR_HISTORY_PAGE}
          total={history.shown.rows}
        />
      </section>
    </main>
  );
}
