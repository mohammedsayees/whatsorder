import { AlertTriangle, Banknote, CalendarCheck, CircleDollarSign, CreditCard, QrCode, ReceiptText, WalletCards } from "lucide-react";
import Link from "next/link";
import { LateShiftReceipts } from "@/components/admin/LateShiftReceipts";
import { getLateShiftReceipts, previousShiftsPageSize } from "@/lib/shift-data";
import { PaginationNav } from "@/components/admin/PaginationNav";
import { CashCheckList } from "@/components/admin/CashCheckList";
import { CashRevealForm, CashRevealTimer } from "@/components/admin/CashPasscodeForms";
import { CASH_REVEAL_MINUTES } from "@/lib/cash-passcode";
import {
  AssignUnassignedOrdersForm,
  CashCheckForm,
  CloseShiftForm,
  CloseBusinessDayButton,
  DeclareCashCountForm,
  OpenShiftForm,
  OtherIncomeForm,
  PaidOutForm,
  PaidOutVendorForm,
  UnbilledSaleForm,
  VoidOtherIncomeForm,
  VoidPaidOutForm,
  PaidOutReceiptForm
} from "@/components/admin/ShiftForms";
import { otherIncomeCategoryLabels, otherIncomePaymentLabels } from "@/lib/business-day";
import { getClosedBusinessDayIds, getOpenBusinessDay, getPreviousBusinessDays } from "@/lib/business-day-data";
import { formatCurrency } from "@/lib/currency";
import { formatRestaurantShortDateTime } from "@/lib/date-time";
import {
  getCurrentShiftView,
  cashVarianceDays,
  getCashVarianceShifts,
  getLastClosedCount,
  getPreviousShifts,
  getShiftCashChecks,
  getShiftStaffNames,
  getUnassignedCompletedOrders
} from "@/lib/shift-data";
import { requireRestaurantAdmin } from "@/lib/super-admin-auth";
import { configuredMarketplaceChannels } from "@/lib/shift-reconciliation";
import { getPaidOutBillStatuses } from "@/lib/finance-paid-out-data";
import { getSalaryAdvancePaidOutIds, getVendorOptions } from "@/lib/vendor-data";
import { PaidOutBillBadge } from "@/components/admin/PaidOutBillBadge";
import { summarizeCashVariance } from "@/lib/shift-variance";
import { detectPaymentMixup } from "@/lib/payment-mixup";
import { UNBILLED_SALE, unbilledFromEntries } from "@/lib/unbilled-sales";

function formatShiftDuration(openedAt: string, closedAt: string | null) {
  if (!closedAt) {
    return "";
  }
  const ms = new Date(closedAt).getTime() - new Date(openedAt).getTime();
  if (!Number.isFinite(ms) || ms <= 0) {
    return "";
  }
  const totalMinutes = Math.round(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours === 0 ? `${minutes}m` : `${hours}h ${minutes}m`;
}

const fulfilmentLabels: Record<string, string> = {
  car_pickup: "Bring to My Car",
  delivery: "Delivery",
  dine_in: "Dine-in",
  takeaway: "Takeaway"
};

const paymentMethodLabels: Record<string, string> = {
  "Cash on Delivery": "Cash",
  "Card on Delivery": "Card",
  UPI: "UPI",
  "Online Payment": "Online"
};

// Same tolerance the close form and printed report use for "balanced".
function differenceTone(value: number | null) {
  return Math.abs(Number(value ?? 0)) < 0.005 ? "text-emerald-700" : "text-amber-700";
}

// Attaching a receipt reads it with Gemini in after(), within this budget.
export const maxDuration = 60;

export default async function AdminShiftsPage({
  searchParams
}: {
  searchParams: Promise<{ from?: string; to?: string; page?: string }>;
}) {
  const [session, query] = await Promise.all([requireRestaurantAdmin(), searchParams]);
  const money = (value: number) => formatCurrency(value, session.restaurant);
  const formatDateTime = (value: string | Date) =>
    formatRestaurantShortDateTime(value, session.restaurant);
  const [currentShift, previousPage, unassignedOrders, openBusinessDay, previousBusinessDays] =
    await Promise.all([
      getCurrentShiftView(session),
      getPreviousShifts(session, {
        from: typeof query.from === "string" ? query.from : null,
        to: typeof query.to === "string" ? query.to : null,
        page: Number(query.page) || 1
      }),
      getUnassignedCompletedOrders(session.restaurantId),
      getOpenBusinessDay(session),
      getPreviousBusinessDays(session)
    ]);
  // Finance bill status per paid-out; null (no badges) unless Finance applies.
  const paidOutBillStatuses = currentShift
    ? await getPaidOutBillStatuses(
      session,
      currentShift.paidOuts.filter((paidOut) => !paidOut.voided_at).map((paidOut) => paidOut.id)
    ).catch(() => null)
    : null;
  const cardPaidOutBillStatuses = currentShift
    ? await getPaidOutBillStatuses(
      session,
      currentShift.cardPaidOuts.filter((paidOut) => !paidOut.voided_at).map((paidOut) => paidOut.id),
      "card"
    ).catch(() => null)
    : null;

  const [vendors, advancePaidOutIds, cashChecks] = currentShift
    ? await Promise.all([
        currentShift.canManage ? getVendorOptions(session.restaurantId) : null,
        getSalaryAdvancePaidOutIds(
          session.restaurantId,
          currentShift.paidOuts.map((paidOut) => paidOut.id)
        ),
        getShiftCashChecks(session, currentShift.shift.id, !currentShift.cashHidden)
      ])
    : [null, new Set<string>(), []];

  const previousShifts = previousPage.shifts;
  const filtered = Boolean(previousPage.from || previousPage.to);
  const [lateReceipts, varianceShifts, lastCount, closedDayIds] = await Promise.all([
    getLateShiftReceipts(session),
    getCashVarianceShifts(session),
    currentShift ? Promise.resolve(null) : getLastClosedCount(session),
    // Each closed shift links to its business day's report once the day is closed.
    getClosedBusinessDayIds(session, previousShifts.map((shift) => shift.business_day_id))
  ]);
  const cashVariance = summarizeCashVariance(varianceShifts);
  const staffNames = await getShiftStaffNames([
    ...previousShifts,
    ...varianceShifts.map((shift) => ({ opened_by_user_id: shift.opened_by_user_id }))
  ]);
  const staffName = (userId: string | null) =>
    userId ? (userId === session.userId ? "you" : staffNames.get(userId) ?? "a team member") : null;
  const showUpi = session.restaurant.country_code === "IN";
  const renderedAt = new Date().getTime();
  const assignableOrders = unassignedOrders.assignable.map((order) => ({
    id: order.id,
    completedLabel: `Completed ${formatDateTime(order.completed_at)}`,
    detailLabel: [
      `#${order.id.slice(0, 8)}`,
      paymentMethodLabels[order.payment_method ?? ""] ?? "Payment not recorded",
      fulfilmentLabels[order.fulfilment_type] ?? order.fulfilment_type
    ].join(" · "),
    total: order.total,
    isCash: order.payment_method === "Cash on Delivery"
  }));
  const assignableCount = assignableOrders.length;
  // Unbilled sales are stored as shift receipts but shown as sales.
  const unbilledEntries = (currentShift?.otherIncomeEntries ?? [])
    .filter((entry) => entry.category === UNBILLED_SALE);
  const otherIncomeOnly = (currentShift?.otherIncomeEntries ?? [])
    .filter((entry) => entry.category !== UNBILLED_SALE);
  const liveUnbilled = unbilledFromEntries(
    unbilledEntries.map((entry) => ({ ...entry, amount: Number(entry.amount) }))
  );
  // After a staff member locks a blind count, they can no longer change expected cash.
  const canChangeCash = Boolean(currentShift?.canManage) &&
    !(session.role === "staff" && currentShift?.declaredCash !== null);

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-bold uppercase tracking-wide text-leaf">
            Shift operations
          </p>
          {session.role !== "staff" ? (
            <Link
              className="focus-ring rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-black"
              href="/admin/shifts/vendors"
            >
              Vendors
            </Link>
          ) : null}
        </div>
        <h1 className="text-3xl font-black">Shift Reconciliation</h1>
        <p className="mt-2 max-w-3xl text-stone-600">
          Check cash, card, UPI and enabled delivery-platform totals, then create
          a printable close report. This is an operational summary, not an accounting ledger.
        </p>
      </div>

      <LateShiftReceipts receipts={lateReceipts} restaurant={session.restaurant} />
      {openBusinessDay ? (
        <section className="mt-5 rounded-lg border border-sky-200 bg-sky-50 p-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CalendarCheck className="mt-0.5 shrink-0 text-sky-700" size={21} />
              <div>
                <p className="font-black text-sky-950">Business day {openBusinessDay.day.business_date}</p>
                <p className="mt-1 text-sm text-sky-800">
                  {openBusinessDay.shifts.length} shift{openBusinessDay.shifts.length === 1 ? "" : "s"} attached. It remains the same operating day even after midnight.
                </p>
              </div>
            </div>
            {!currentShift && session.role !== "staff" && openBusinessDay.shifts.length > 0 ? (
              assignableCount > 0 ? (
                <p className="w-full rounded-lg bg-white/70 p-3 text-sm font-bold text-sky-900 sm:w-72">
                  {assignableCount} completed order{assignableCount === 1 ? " needs" : "s need"} a
                  shift first. Open a shift, assign {assignableCount === 1 ? "it" : "them"} and close
                  the shift, then close the business day.
                </p>
              ) : (
                <div className="w-full sm:w-72">
                  <CloseBusinessDayButton businessDayId={openBusinessDay.day.id} />
                </div>
              )
            ) : null}
          </div>
        </section>
      ) : null}

      {assignableCount > 0 ? (
        <div className="mt-5 flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <AlertTriangle className="mt-0.5 shrink-0" size={20} />
          <div className="min-w-0 flex-1">
            <p className="font-black">
              {assignableCount} completed order{assignableCount === 1 ? "" : "s"} unassigned
            </p>
            <p className="text-sm">
              These orders were completed while no shift was open, so they are not in any
              shift&apos;s expected cash. Assign only orders whose money is in this drawer.
            </p>
            {currentShift?.canManage ? (
              <div className="mt-3">
                <AssignUnassignedOrdersForm
                  key={assignableOrders.map((order) => order.id).join(",")}
                  orders={assignableOrders}
                  restaurant={session.restaurant}
                  shiftId={currentShift.shift.id}
                />
              </div>
            ) : (
              <p className="mt-2 text-xs font-bold">
                {currentShift
                  ? "The shift opener or a manager can assign these orders to the current shift."
                  : "Open a shift to assign these orders to it."}
              </p>
            )}
          </div>
        </div>
      ) : null}
      {unassignedOrders.olderCount > 0 && session.role !== "staff" ? (
        <p className="mt-3 text-xs text-stone-500">
          {unassignedOrders.olderCount} older unassigned completed order
          {unassignedOrders.olderCount === 1 ? " was" : "s were"} completed before the current
          business day and {unassignedOrders.olderCount === 1 ? "is" : "are"} not offered for the
          current shift, so old sales can&apos;t inflate tonight&apos;s expected cash.
        </p>
      ) : null}

      {!currentShift ? (
        <section className="mt-6 max-w-xl rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
          <div className="mb-5 flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-mint text-leaf">
              <WalletCards size={22} />
            </span>
            <div>
              <h2 className="text-xl font-black">Open a shift</h2>
              <p className="text-sm text-stone-500">
                Only one shift can be open for this restaurant.
              </p>
            </div>
          </div>
          <OpenShiftForm
            lastCount={lastCount ? {
              amount: lastCount.amount,
              label: `${lastCount.shiftName}, closed ${formatDateTime(lastCount.closedAt)}`
            } : null}
            restaurant={session.restaurant}
          />
        </section>
      ) : (
        <>
          <section className="mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-black uppercase tracking-wide text-emerald-800">
                  Open
                </span>
                <h2 className="mt-3 text-2xl font-black">
                  {currentShift.shift.shift_name}
                </h2>
                <p className="mt-1 text-sm text-stone-500">
                  Opened {formatDateTime(currentShift.shift.opened_at)}
                  {currentShift.shift.opened_by_user_id === session.userId
                    ? " by you"
                    : " by another team member"}
                </p>
                {currentShift.shift.opening_note ? (
                  <p className="mt-3 rounded-lg bg-stone-50 p-3 text-sm text-stone-600">
                    {currentShift.shift.opening_note}
                  </p>
                ) : null}
              </div>
              {!currentShift.canManage ? (
                <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm font-bold text-stone-600">
                  Only the opener or a manager can record paid-outs and close
                  this shift.
                </p>
              ) : null}
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  icon: WalletCards,
                  label: "Opening cash",
                  value: money(Number(currentShift.shift.opening_cash_amount))
                },
                ...(currentShift.cashHidden
                  ? []
                  : [{
                      icon: Banknote,
                      label: "Completed cash orders",
                      value: money(currentShift.summary.completed_cash_order_total)
                    }]),
                {
                  icon: ReceiptText,
                  label: "Cash paid-outs",
                  value: money(currentShift.summary.cash_paid_out_total)
                },
                ...(liveUnbilled.total > 0
                  ? [{
                      icon: ReceiptText,
                      label: "Unbilled sales",
                      value: money(liveUnbilled.total)
                    }]
                  : []),
                {
                  icon: CircleDollarSign,
                  label: "Other income",
                  value: money(currentShift.summary.other_income_total - liveUnbilled.total)
                },
                {
                  icon: CreditCard,
                  label: "Card on delivery",
                  value: money(currentShift.summary.card_on_delivery_total)
                },
                ...(session.restaurant.country_code === "IN"
                  ? [{
                      icon: QrCode,
                      label: "UPI",
                      value: money(currentShift.summary.upi_total)
                    }]
                  : []),
                // Not cash, so it reveals nothing during a blind count.
                ...(currentShift.creditSales.count > 0
                  ? [{
                      icon: WalletCards,
                      label: `Sold on credit (${currentShift.creditSales.count})`,
                      value: money(currentShift.creditSales.total)
                    }]
                  : [])
              ].map(({ icon: Icon, label, value }) => (
                <div className="rounded-lg bg-stone-50 p-4" key={label}>
                  <Icon className="text-leaf" size={18} />
                  <p className="mt-3 text-xs font-bold uppercase tracking-wide text-stone-500">
                    {label}
                  </p>
                  <p className="mt-1 text-xl font-black">{value}</p>
                </div>
              ))}
            </div>

            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              {currentShift.cashHidden && currentShift.passcode.isSet ? (
                <div className="rounded-lg border border-stone-200 bg-stone-50 p-4">
                  <p className="text-sm font-bold text-stone-700">Expected cash</p>
                  <p className="mt-1 text-xl font-black text-stone-500">Hidden</p>
                  <CashRevealForm minutes={CASH_REVEAL_MINUTES} />
                </div>
              ) : currentShift.cashHidden ? (
                <div className="rounded-lg border border-stone-200 bg-stone-50 p-4">
                  <p className="text-sm font-bold text-stone-700">Expected cash</p>
                  <p className="mt-1 text-xl font-black text-stone-500">Shown after your count</p>
                  <p className="mt-2 text-xs font-semibold text-stone-500">
                    This restaurant uses a blind cash count: lock your drawer count when
                    closing, then the expected amount and any difference are shown.
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                  <p className="text-sm font-bold text-emerald-800">
                    Expected cash
                  </p>
                  <p className="mt-1 text-3xl font-black text-emerald-950">
                    {money(currentShift.summary.expected_cash_amount)}
                  </p>
                  <p className="mt-2 text-xs font-semibold text-emerald-800">
                    Opening cash + cash order sales + cash other income − cash paid-outs
                  </p>
                  {currentShift.declaredCash !== null ? (
                    <p className="mt-2 text-xs font-bold text-emerald-900">
                      Cash count locked: {money(currentShift.declaredCash)}
                    </p>
                  ) : null}
                  {currentShift.passcode.revealedUntil !== null ? (
                    <CashRevealTimer
                      remainingMs={currentShift.passcode.revealedUntil - renderedAt}
                      until={currentShift.passcode.revealedUntil}
                    />
                  ) : null}
                  {!currentShift.passcode.isSet && ["owner", "restaurant_admin"].includes(session.role) ? (
                    <p className="mt-2 text-xs text-emerald-900">
                      <Link className="font-black underline underline-offset-2" href="/admin/settings#cash-passcode">
                        Set a passcode
                      </Link>{" "}
                      to hide this from other staff.
                    </p>
                  ) : null}
                </div>
              )}
              <div className="rounded-lg border border-stone-200 p-4">
                <p className="text-sm font-black">Shift activity</p>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-stone-500">Completed orders</dt>
                    <dd className="font-black">
                      {currentShift.summary.completed_order_count}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-stone-500">Completed sales</dt>
                    <dd className="font-black">
                      {currentShift.cashHidden
                        ? currentShift.passcode.isSet ? "Hidden" : "After count"
                        : money(currentShift.summary.completed_sales)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-stone-500">Cancelled in window</dt>
                    <dd className="font-black">
                      {currentShift.summary.cancelled_order_count}
                    </dd>
                  </div>
                </dl>
                <div className="mt-3 border-t border-stone-100 pt-3 text-sm">
                  {Object.entries(
                    currentShift.summary.fulfilment_breakdown
                  ).map(([type, values]) => (
                    <p
                      className="flex justify-between gap-3 py-1"
                      key={type}
                    >
                      <span className="text-stone-500">
                        {fulfilmentLabels[type] ?? type}
                      </span>
                      <span className="font-bold">
                        {values?.orders ?? 0} ·{" "}
                        {money(Number(values?.sales ?? 0))}
                      </span>
                    </p>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
              <h2 className="text-xl font-black">Cash paid-outs</h2>
              <p className="mt-1 text-sm text-stone-500">
                Record only cash physically taken from this shift.
              </p>
              {canChangeCash ? (
                <div className="mt-4">
                  <PaidOutForm restaurant={session.restaurant} shiftId={currentShift.shift.id} vendors={vendors} />
                </div>
              ) : null}
              <div className="mt-5 space-y-2">
                {currentShift.paidOuts.length > 0 ? (
                  currentShift.paidOuts.map((paidOut) => {
                    const voided = Boolean(paidOut.voided_at);
                    return (
                      <div
                        className={`flex items-start justify-between gap-3 rounded-lg p-3 ${voided ? "bg-stone-100 opacity-70" : "bg-stone-50"}`}
                        key={paidOut.id}
                      >
                        <div className="min-w-0 flex-1">
                          <p className={`break-words font-bold ${voided ? "line-through" : ""}`}>{paidOut.reason}</p>
                          <p className="text-xs text-stone-500">
                            {formatDateTime(paidOut.recorded_at)}
                          </p>
                          {voided ? (
                            <p className="mt-1 text-xs font-bold text-stone-600">
                              Voided{paidOut.void_reason ? `: ${paidOut.void_reason}` : ""} — not counted in expected cash
                            </p>
                          ) : (
                            <>
                              {paidOutBillStatuses ? (
                                <PaidOutBillBadge status={paidOutBillStatuses.get(paidOut.id) ?? "none"} />
                              ) : null}
                              {paidOutBillStatuses && currentShift.canManage &&
                                (paidOutBillStatuses.get(paidOut.id) ?? "none") === "none" ? (
                                <PaidOutReceiptForm paidOutId={paidOut.id} />
                              ) : null}
                              {canChangeCash ? (
                                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
                                  {vendors && !advancePaidOutIds.has(paidOut.id) &&
                                    !(session.role === "staff" && paidOut.reason.startsWith("Bill: ")) ? (
                                    <PaidOutVendorForm
                                      hasVendor={Boolean(paidOut.vendor_id)}
                                      paidOutId={paidOut.id}
                                      textLocked={paidOut.reason.startsWith("Bill: ")}
                                      vendors={vendors}
                                    />
                                  ) : null}
                                  <VoidPaidOutForm paidOutId={paidOut.id} shiftId={currentShift.shift.id} />
                                </div>
                              ) : null}
                            </>
                          )}
                        </div>
                        <p className={`shrink-0 font-black ${voided ? "text-stone-500 line-through" : "text-rose-700"}`}>
                          −{money(Number(paidOut.amount))}
                        </p>
                      </div>
                    );
                  })
                ) : (
                  <p className="rounded-lg border border-dashed border-stone-200 p-5 text-center text-sm text-stone-500">
                    No cash paid-outs recorded.
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
              <h2 className="text-xl font-black">Card paid-outs</h2>
              <p className="mt-1 text-sm text-stone-500">
                Suppliers paid with the business card during this shift. Not taken from
                the till, so expected cash and the card terminal total don&apos;t change.
              </p>
              {currentShift.canManage ? (
                <div className="mt-4">
                  <PaidOutForm kind="card" restaurant={session.restaurant} shiftId={currentShift.shift.id} vendors={vendors} />
                </div>
              ) : null}
              <div className="mt-5 space-y-2">
                {currentShift.cardPaidOuts.length > 0 ? (
                  currentShift.cardPaidOuts.map((paidOut) => {
                    const voided = Boolean(paidOut.voided_at);
                    return (
                      <div
                        className={`flex items-start justify-between gap-3 rounded-lg p-3 ${voided ? "bg-stone-100 opacity-70" : "bg-stone-50"}`}
                        key={paidOut.id}
                      >
                        <div className="min-w-0 flex-1">
                          <p className={`break-words font-bold ${voided ? "line-through" : ""}`}>{paidOut.reason}</p>
                          <p className="text-xs text-stone-500">
                            {formatDateTime(paidOut.recorded_at)}
                          </p>
                          {voided ? (
                            <p className="mt-1 text-xs font-bold text-stone-600">
                              Voided{paidOut.void_reason ? `: ${paidOut.void_reason}` : ""}
                            </p>
                          ) : (
                            <>
                              {cardPaidOutBillStatuses ? (
                                <PaidOutBillBadge status={cardPaidOutBillStatuses.get(paidOut.id) ?? "none"} />
                              ) : null}
                              {cardPaidOutBillStatuses && currentShift.canManage &&
                                (cardPaidOutBillStatuses.get(paidOut.id) ?? "none") === "none" ? (
                                <PaidOutReceiptForm kind="card" paidOutId={paidOut.id} />
                              ) : null}
                              {currentShift.canManage ? (
                                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
                                  {vendors ? (
                                    <PaidOutVendorForm
                                      hasVendor={Boolean(paidOut.vendor_id)}
                                      kind="card"
                                      paidOutId={paidOut.id}
                                      vendors={vendors}
                                    />
                                  ) : null}
                                  <VoidPaidOutForm kind="card" paidOutId={paidOut.id} shiftId={currentShift.shift.id} />
                                </div>
                              ) : null}
                            </>
                          )}
                        </div>
                        <p className={`shrink-0 font-black ${voided ? "text-stone-500 line-through" : "text-stone-800"}`}>
                          {money(Number(paidOut.amount))}
                        </p>
                      </div>
                    );
                  })
                ) : (
                  <p className="rounded-lg border border-dashed border-stone-200 p-5 text-center text-sm text-stone-500">
                    No card paid-outs recorded.
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-lg border border-amber-200 bg-white p-5 shadow-sm">
              <h2 className="text-xl font-black">Unbilled sales</h2>
              <p className="mt-1 text-sm text-stone-500">
                Money taken without an order. If you know the items, enter the order instead
                (New order lets you set an earlier time). Counted as sales and in the drawer.
              </p>
              {canChangeCash ? (
                <div className="mt-4">
                  <UnbilledSaleForm restaurant={session.restaurant} shiftId={currentShift.shift.id} />
                </div>
              ) : null}
              <div className="mt-5 space-y-2">
                {unbilledEntries.length ? unbilledEntries.map((entry) => (
                  <div className="rounded-lg bg-amber-50 p-3" key={entry.id}>
                    <div className="flex justify-between gap-3">
                      <div className="min-w-0">
                        <p className="break-words font-bold">{entry.description}</p>
                        <p className="mt-1 text-xs text-stone-500">
                          {otherIncomePaymentLabels[entry.payment_method]} · {formatDateTime(entry.recorded_at)}
                        </p>
                        {canChangeCash ? (
                          <VoidOtherIncomeForm entryId={entry.id} shiftId={currentShift.shift.id} />
                        ) : null}
                      </div>
                      <p className="shrink-0 font-black text-amber-800">+{money(Number(entry.amount))}</p>
                    </div>
                  </div>
                )) : (
                  <p className="rounded-lg border border-dashed border-stone-200 p-5 text-center text-sm text-stone-500">No unbilled sales recorded.</p>
                )}
              </div>
            </section>

            <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
              <h2 className="text-xl font-black">Other income</h2>
              <p className="mt-1 text-sm text-stone-500">
                Record receipts that are not customer-order sales. Cash entries increase expected drawer cash.
              </p>
              {canChangeCash ? (
                <div className="mt-4">
                  <OtherIncomeForm restaurant={session.restaurant} shiftId={currentShift.shift.id} />
                </div>
              ) : null}
              <div className="mt-5 space-y-2">
                {otherIncomeOnly.length ? otherIncomeOnly.map((entry) => (
                  <div className="rounded-lg bg-stone-50 p-3" key={entry.id}>
                    <div className="flex justify-between gap-3">
                      <div>
                        <p className="font-bold">{otherIncomeCategoryLabels[entry.category]}</p>
                        <p className="text-xs text-stone-500">{entry.description}</p>
                        <p className="mt-1 text-xs text-stone-500">
                          {otherIncomePaymentLabels[entry.payment_method]} · {formatDateTime(entry.recorded_at)}
                          {entry.reference ? ` · ${entry.reference}` : ""}
                        </p>
                        {canChangeCash && entry.category !== "customer_credit_repayment" ? (
                          <VoidOtherIncomeForm entryId={entry.id} shiftId={currentShift.shift.id} />
                        ) : null}
                      </div>
                      <p className="shrink-0 font-black text-emerald-700">+{money(Number(entry.amount))}</p>
                    </div>
                  </div>
                )) : (
                  <p className="rounded-lg border border-dashed border-stone-200 p-5 text-center text-sm text-stone-500">No other income recorded.</p>
                )}
              </div>
            </section>

            {session.role !== "staff" ? (
              <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
                <h2 className="text-xl font-black">Cash check</h2>
                <p className="mt-1 text-sm text-stone-500">
                  Count the drawer during the shift and save it, for example at a handover.
                  The shift stays open. A saved check can&apos;t be changed or deleted.
                </p>
                {currentShift.declaredCash === null ? (
                  <div className="mt-4">
                    <CashCheckForm restaurant={session.restaurant} shiftId={currentShift.shift.id} />
                  </div>
                ) : null}
                <div className="mt-5">
                  {cashChecks.length ? (
                    <>
                      <CashCheckList
                        checks={cashChecks}
                        formatDateTime={formatDateTime}
                        restaurant={session.restaurant}
                      />
                      {currentShift.cashHidden ? (
                        <p className="mt-2 text-xs text-stone-500">
                          Type the passcode under Expected cash to see the differences.
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p className="rounded-lg border border-dashed border-stone-200 p-5 text-center text-sm text-stone-500">
                      No cash checks saved in this shift.
                    </p>
                  )}
                </div>
              </section>
            ) : null}

            <section className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm md:col-span-2 xl:col-span-1">
              <h2 className="text-xl font-black">Close shift</h2>
              <p className="mt-1 text-sm text-stone-500">
                Count the physical cash after all paid-outs are recorded.
              </p>
              {currentShift.canManage ? (
                <div className="mt-4">
                  {currentShift.countFirst ? (
                    <DeclareCashCountForm
                      activeOrderCount={currentShift.activeOrderCount}
                      restaurant={session.restaurant}
                      shiftId={currentShift.shift.id}
                    />
                  ) : (
                  <CloseShiftForm
                    activeOrderCount={currentShift.activeOrderCount}
                    declaredCash={currentShift.declaredCash}
                    expectedCard={currentShift.summary.card_on_delivery_total}
                    expectedCash={currentShift.summary.expected_cash_amount}
                    expectedUpi={currentShift.summary.upi_total}
                    marketplaceChannels={configuredMarketplaceChannels(
                      session.restaurant.shift_marketplace_channels
                    )}
                    restaurant={session.restaurant}
                    shiftId={currentShift.shift.id}
                  />
                  )}
                </div>
              ) : (
                <p className="mt-4 rounded-lg bg-stone-100 p-4 text-sm font-bold text-stone-600">
                  This shift can be closed by its opener, a manager or the
                  restaurant owner.
                </p>
              )}
            </section>
          </div>
        </>
      )}

      <section className="mt-8 scroll-mt-4" id="previous-shifts">
        <h2 className="text-xl font-black">Previous shifts</h2>
        <p className="mt-1 text-sm text-stone-500">
          {session.role === "staff" ? "Your closed shifts" : "Closed shifts for this restaurant"}
          {" · "}
          {previousPage.total} shift{previousPage.total === 1 ? "" : "s"}
          {filtered ? " in the chosen dates" : ""}, newest first
        </p>
        <form action="/admin/shifts#previous-shifts" className="mt-3 flex flex-wrap items-end gap-3" method="get">
          <label className="text-xs font-bold text-stone-600">
            Opened from
            <input
              className="focus-ring mt-1 block rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm"
              defaultValue={previousPage.from ?? ""}
              name="from"
              type="date"
            />
          </label>
          <label className="text-xs font-bold text-stone-600">
            to
            <input
              className="focus-ring mt-1 block rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm"
              defaultValue={previousPage.to ?? ""}
              name="to"
              type="date"
            />
          </label>
          <button className="focus-ring rounded-lg bg-ink px-4 py-2 text-sm font-black text-white" type="submit">
            Show
          </button>
          {filtered ? (
            <Link className="focus-ring rounded-lg border border-stone-200 px-4 py-2 text-sm font-black" href="/admin/shifts#previous-shifts">
              Clear dates
            </Link>
          ) : null}
        </form>
        <div className="mt-4 overflow-hidden rounded-lg border border-stone-200 bg-white shadow-sm">
          {previousShifts.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                  <tr>
                    <th className="px-4 py-3">Shift</th>
                    <th className="px-4 py-3">Completed sales</th>
                    <th className="px-4 py-3">Expected</th>
                    <th className="px-4 py-3">Counted</th>
                    <th className="px-4 py-3">Cash diff.</th>
                    <th className="px-4 py-3">Card diff.</th>
                    {showUpi ? <th className="px-4 py-3">UPI diff.</th> : null}
                    <th className="px-4 py-3">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {previousShifts.map((shift) => (
                    <tr key={shift.id}>
                      <td className="px-4 py-3">
                        <p className="font-black">{shift.shift_name}</p>
                        <p className="whitespace-nowrap text-xs text-stone-500">
                          {formatDateTime(shift.opened_at)}
                          {shift.closed_at
                            ? ` → ${formatDateTime(shift.closed_at)}`
                            : ""}
                        </p>
                        {shift.closed_at ? (
                          <p className="whitespace-nowrap text-xs font-semibold text-stone-500">
                            {formatShiftDuration(shift.opened_at, shift.closed_at)} shift
                          </p>
                        ) : null}
                        <p className="whitespace-nowrap text-xs text-stone-500">
                          Opened by {staffName(shift.opened_by_user_id)}
                          {shift.closed_by_user_id && shift.closed_by_user_id !== shift.opened_by_user_id
                            ? ` · closed by ${staffName(shift.closed_by_user_id)}`
                            : ""}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-bold">
                        {money(Number(shift.completed_sales))}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {money(Number(shift.expected_cash_amount ?? 0))}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {money(Number(shift.cash_counted_amount ?? 0))}
                      </td>
                      <td className={`whitespace-nowrap px-4 py-3 font-black ${differenceTone(shift.difference_amount)}`}>
                        {money(Number(shift.difference_amount ?? 0))}
                      </td>
                      <td className={`whitespace-nowrap px-4 py-3 font-black ${differenceTone(shift.card_difference_amount)}`}>
                        {shift.card_difference_amount === null ? "—" : money(Number(shift.card_difference_amount))}
                      </td>
                      {showUpi ? (
                        <td className={`whitespace-nowrap px-4 py-3 font-black ${differenceTone(shift.upi_difference_amount)}`}>
                          {shift.upi_difference_amount === null ? "—" : money(Number(shift.upi_difference_amount))}
                        </td>
                      ) : null}
                      <td className="whitespace-nowrap px-4 py-3">
                        {shift.close_report_version > 0 ? (
                          <>
                          <Link
                            className="focus-ring rounded-lg border border-stone-200 px-3 py-2 text-xs font-black text-leaf"
                            href={`/admin/shifts/${shift.id}/report`}
                          >
                            View v{shift.close_report_version}
                          </Link>
                          {shift.business_day_id && closedDayIds.has(shift.business_day_id) ? (
                            <Link
                              className="focus-ring ml-2 rounded-lg border border-stone-200 px-3 py-2 text-xs font-black text-ink"
                              href={`/admin/business-days/${shift.business_day_id}/report`}
                            >
                              Day report
                            </Link>
                          ) : null}
                          {shift.close_report_version > 1 ? (
                            <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-black uppercase tracking-wide text-amber-800">
                              Corrected
                            </span>
                          ) : null}
                          {session.role !== "staff" && openBusinessDay &&
                            shift.business_day_id === openBusinessDay.day.id &&
                            detectPaymentMixup({
                              cash: shift.difference_amount,
                              card: shift.card_difference_amount,
                              upi: shift.upi_difference_amount
                            }) ? (
                            <Link
                              className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-black uppercase tracking-wide text-rose-800"
                              href={`/admin/shifts/${shift.id}/report`}
                            >
                              Check payments
                            </Link>
                          ) : null}
                          </>
                        ) : (
                          <span className="text-xs font-semibold text-stone-500">
                            Legacy shift
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="p-8 text-center text-sm text-stone-500">
              {filtered ? "No shifts were opened in these dates." : "No closed shifts yet."}
            </p>
          )}
        </div>
        <PaginationNav
          basePath="/admin/shifts"
          hash="previous-shifts"
          page={previousPage.page}
          pageSize={previousShiftsPageSize}
          query={{ from: previousPage.from ?? undefined, to: previousPage.to ?? undefined }}
          total={previousPage.total}
          totalPages={previousPage.pageCount}
        />
      </section>

      {session.role !== "staff" ? (
        <section className="mt-8">
          <h2 className="text-xl font-black">Cash over/short by staff</h2>
          <p className="mt-1 text-sm text-stone-500">
            Closed shifts in the last {cashVarianceDays} days, counted against the person who
            opened the shift. Differences under 0.01 count as balanced.
          </p>
          <div className="mt-4 overflow-hidden rounded-lg border border-stone-200 bg-white shadow-sm">
            {cashVariance.length ? (
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                    <tr>
                      <th className="px-4 py-3">Staff</th>
                      <th className="px-4 py-3">Shifts</th>
                      <th className="px-4 py-3">Balanced</th>
                      <th className="px-4 py-3">Short</th>
                      <th className="px-4 py-3">Over</th>
                      <th className="px-4 py-3">Net</th>
                      <th className="px-4 py-3">Largest short</th>
                      <th className="px-4 py-3">Card mismatches</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {cashVariance.map((row) => (
                      <tr key={row.userId}>
                        <td className="whitespace-nowrap px-4 py-3 font-black">
                          {row.userId === session.userId ? "You" : staffNames.get(row.userId) ?? "A team member"}
                        </td>
                        <td className="px-4 py-3">{row.shiftCount}</td>
                        <td className="px-4 py-3">{row.balancedCount}</td>
                        <td className={`whitespace-nowrap px-4 py-3 ${row.shortCount ? "font-black text-rose-700" : ""}`}>
                          {row.shortCount ? `${row.shortCount} · ${money(row.shortTotal)}` : "—"}
                        </td>
                        <td className={`whitespace-nowrap px-4 py-3 ${row.overCount ? "font-bold text-amber-700" : ""}`}>
                          {row.overCount ? `${row.overCount} · ${money(row.overTotal)}` : "—"}
                        </td>
                        <td className={`whitespace-nowrap px-4 py-3 font-black ${differenceTone(row.net)}`}>
                          {money(row.net)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          {row.largestShort > 0 ? money(row.largestShort) : "—"}
                        </td>
                        <td className="px-4 py-3">{row.cardMismatchCount || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="p-5 text-sm text-stone-500">
                No shifts closed in the last {cashVarianceDays} days.
              </p>
            )}
          </div>
        </section>
      ) : null}

      {session.role !== "staff" ? (
        <section className="mt-8">
          <h2 className="text-xl font-black">Closed business days</h2>
          <p className="mt-1 text-sm text-stone-500">Combined reports across all shifts in each operating day.</p>
          <div className="mt-4 overflow-hidden rounded-lg border border-stone-200 bg-white shadow-sm">
            {previousBusinessDays.length ? (
              <div className="divide-y divide-stone-100">
                {previousBusinessDays.map((day) => (
                  <div className="flex items-center justify-between gap-4 p-4" key={day.id}>
                    <div>
                      <p className="font-black">Business day {day.business_date}</p>
                      <p className="text-xs text-stone-500">Closed {day.closed_at ? formatDateTime(day.closed_at) : ""}</p>
                    </div>
                    <Link className="focus-ring rounded-lg border border-stone-200 px-3 py-2 text-sm font-black" href={`/admin/business-days/${day.id}/report`}>
                      View combined report
                    </Link>
                  </div>
                ))}
              </div>
            ) : <p className="p-5 text-sm text-stone-500">No business day has been closed yet.</p>}
          </div>
        </section>
      ) : null}
    </main>
  );
}
