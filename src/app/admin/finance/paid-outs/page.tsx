import Link from "next/link";
import { dismissPaidOutAction, unlinkPaidOutAction } from "@/app/admin/finance/paid-outs/actions";
import { SaveAsBillForm, UseOnBillsForm } from "@/components/admin/PaidOutMatchForms";
import { formatFils } from "@/lib/finance";
import { getFinanceCategories, getSupplierMemory, requireFinancePermission } from "@/lib/finance-data";
import {
  candidatesForPaidOut,
  getPaidOutLinkCandidatePool,
  getRecentPaidOutLinks,
  getPendingPaidOutReceipts,
  getUnbilledPaidOuts,
  paidOutLinkingAvailable,
  type UnbilledPaidOut
} from "@/lib/finance-paid-out-data";
import { getPaidOutVendors, getVendorOptions } from "@/lib/vendor-data";
import { emptySupplierMemory, UUID } from "@/lib/vendors";
import { formatRestaurantShortDateTime } from "@/lib/date-time";

export const dynamic = "force-dynamic";

const STALE_DAYS = 7;
const input = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5 text-sm font-normal";

export default async function FinancePaidOutsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ session }, query] = await Promise.all([requireFinancePermission("approve"), searchParams]);
  const available = await paidOutLinkingAvailable(session);

  if (!available) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-6 lg:px-8">
        <Link className="text-sm font-bold text-leaf" href="/admin/finance">← Back to Finance</Link>
        <h1 className="mt-3 text-3xl font-black text-ink">Paid-outs</h1>
        <p className="mt-3 text-sm text-stone-600">Linking shift paid-outs to bills is available for AED restaurants with Finance enabled.</p>
      </main>
    );
  }

  // From "Match them" on a vendor's page: that payment first, its bill chosen.
  const id = (value: string | string[] | undefined) => typeof value === "string" && UUID.test(value) ? value : null;
  const wantedPaidOutId = id(query.paid_out);
  const wantedBillId = id(query.bill);
  const load = async (kind: "cash" | "card") =>
    (await getUnbilledPaidOuts(session.restaurantId, wantedPaidOutId ? 500 : 200, kind))
      .filter((paidOut, index) => index < 200 || paidOut.paidOutId === wantedPaidOutId);
  const [unbilled, unbilledCard, pool, categories, recent] = await Promise.all([
    load("cash"),
    load("card"),
    getPaidOutLinkCandidatePool(session.restaurantId, wantedBillId),
    getFinanceCategories(session.restaurantId),
    getRecentPaidOutLinks(session.restaurantId)
  ]);
  const recentIds = (kind: "cash" | "card") => recent.filter((link) => link.kind === kind).map((link) => link.paid_out_id);
  const [pendingReceipts, pendingCardReceipts, cashVendors, cardVendors, vendors, supplierMemory] = await Promise.all([
    getPendingPaidOutReceipts(session.restaurantId, unbilled.map((paidOut) => paidOut.paidOutId))
      .catch(() => new Map<string, string>()),
    getPendingPaidOutReceipts(session.restaurantId, unbilledCard.map((paidOut) => paidOut.paidOutId), "card")
      .catch(() => new Map<string, string>()),
    getPaidOutVendors(session.restaurantId, [...unbilled.map((paidOut) => paidOut.paidOutId), ...recentIds("cash")], "cash"),
    getPaidOutVendors(session.restaurantId, [...unbilledCard.map((paidOut) => paidOut.paidOutId), ...recentIds("card")], "card"),
    getVendorOptions(session.restaurantId),
    getSupplierMemory(session.restaurantId).catch(() => emptySupplierMemory)
  ]);
  const dateTime = (value: string) => formatRestaurantShortDateTime(value, session.restaurant);
  const now = Date.now();
  const categoryOptions = categories.map(({ id, name }) => ({ id, name }));
  const wanted = [...unbilled, ...unbilledCard].find((paidOut) => paidOut.paidOutId === wantedPaidOutId);
  const others = (rows: UnbilledPaidOut[]) => rows.filter((paidOut) => paidOut !== wanted);

  const renderPaidOut = (paidOut: UnbilledPaidOut) => {
    const ageDays = Math.floor((now - Date.parse(paidOut.recordedAt)) / 86_400_000);
    const receiptId = (paidOut.kind === "card" ? pendingCardReceipts : pendingReceipts).get(paidOut.paidOutId);
    const vendor = (paidOut.kind === "card" ? cardVendors : cashVendors).get(paidOut.paidOutId) ?? null;
    const wantedBill = paidOut === wanted ? pool.find((bill) => bill.id === wantedBillId) : undefined;
    const ranked = candidatesForPaidOut(pool, paidOut, vendor?.id ?? null);
    const candidates = wantedBill ? [wantedBill, ...ranked.filter((bill) => bill !== wantedBill)] : ranked;
    return (
      <article className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm" key={`${paidOut.kind}-${paidOut.paidOutId}`}>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="break-words font-black">{paidOut.reason}</h3>
            {vendor ? <p className="mt-1 break-words text-sm font-bold text-leaf">Vendor: {vendor.name}</p> : null}
            <p className="mt-1 text-sm text-stone-500">
              {dateTime(paidOut.recordedAt)} · business day {paidOut.businessDate} · shift {paidOut.shiftStatus}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {ageDays >= STALE_DAYS ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">{ageDays} days old</span> : null}
            <span className="text-right">
              <span className="block text-lg font-black text-rose-700">{formatFils(paidOut.openFils)}</span>
              {paidOut.openFils < paidOut.amountFils ? <span className="block text-xs text-stone-500">left of {formatFils(paidOut.amountFils)}</span> : null}
            </span>
          </div>
        </div>

        {receiptId ? (
          <Link
            className="focus-ring mt-3 flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm font-black text-sky-900"
            href={`/admin/finance/documents/${receiptId}`}
          >
            <span>Receipt attached at the till</span>
            <span>Review and post →</span>
          </Link>
        ) : null}
        <div className="mt-3 grid gap-2">
          <details className="rounded-lg border border-stone-200 p-3" open={paidOut === wanted}>
            <summary className="cursor-pointer text-sm font-black">Use on bills</summary>
            <UseOnBillsForm candidates={candidates} paidOut={paidOut} vendor={vendor} wantedBillId={wantedBill?.id} />
          </details>

          <details className="rounded-lg border border-stone-200 p-3">
            <summary className="cursor-pointer text-sm font-black">Save it as a bill (no receipt)</summary>
            <SaveAsBillForm
              categories={categoryOptions}
              paidOut={paidOut}
              supplierMemory={supplierMemory}
              vendor={vendor}
              vendors={vendors ?? []}
            />
          </details>

          <details className="rounded-lg border border-stone-200 p-3">
            <summary className="cursor-pointer text-sm font-black">Not a business cost</summary>
            <form action={dismissPaidOutAction} className="mt-3 grid gap-3">
              <input name="paid_out_id" type="hidden" value={paidOut.paidOutId} />
              <input name="kind" type="hidden" value={paidOut.kind} />
              <label className="text-sm font-bold">Reason
                <input className={input} maxLength={300} name="reason" placeholder={paidOut.kind === "card" ? "e.g. personal purchase, refunded to card" : "e.g. cash advance to staff, moved to safe"} required />
              </label>
              <button className="focus-ring justify-self-start rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-black" type="submit">Mark as not a business cost</button>
            </form>
          </details>
        </div>
      </article>
    );
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 lg:px-8">
      <Link className="text-sm font-bold text-leaf" href="/admin/finance">← Back to Finance</Link>
      <h1 className="mt-3 text-3xl font-black text-ink">Paid-outs without a bill</h1>
      <p className="mt-2 max-w-3xl text-sm text-stone-600">
        Cash taken from the till and suppliers paid with the business card during a shift.
        For each one: use it on one or more bills, save it as a bill without a receipt, or mark it as not a business cost (for example a staff advance).
        This never changes shift totals or close reports.
      </p>
      {query.error ? <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{query.error}</p> : null}
      {query.success ? <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">{query.success}</p> : null}

      {wanted ? (
        <section className="mt-6 space-y-3">
          <h2 className="text-xl font-black">Match this payment</h2>
          {renderPaidOut(wanted)}
        </section>
      ) : wantedPaidOutId && !query.success ? (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950">That payment already has a bill, or is too old to show here.</p>
      ) : null}

      <section className="mt-6 space-y-3">
        <h2 className="text-xl font-black">Cash from the till</h2>
        {unbilled.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
            Every cash paid-out has a bill or has been reviewed.
          </p>
        ) : others(unbilled).map((paidOut) => renderPaidOut(paidOut))}
      </section>

      <section className="mt-8 space-y-3">
        <h2 className="text-xl font-black">Paid with the business card</h2>
        {unbilledCard.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
            Every card paid-out has a bill or has been reviewed.
          </p>
        ) : others(unbilledCard).map((paidOut) => renderPaidOut(paidOut))}
      </section>

      {recent.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-xl font-black">Recently resolved</h2>
          <div className="mt-3 space-y-2">
            {recent.map((link) => {
              const vendor = (link.kind === "card" ? cardVendors : cashVendors).get(link.paid_out_id);
              return (
              <article className="rounded-xl border border-stone-200 bg-white p-4" key={link.id}>
                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="break-words font-bold">
                      {link.paidOutReason ?? "Paid-out"}
                      <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-xs font-bold text-stone-600">{link.kind === "card" ? "Card" : "Cash"}</span>
                    </p>
                    {vendor ? <p className="mt-1 break-words text-sm font-bold text-leaf">Vendor: {vendor.name}</p> : null}
                    <p className="mt-1 text-sm text-stone-500">
                      {link.status === "linked"
                        ? <>{formatFils(link.applied_fils)} used on <Link className="font-bold text-leaf" href={`/admin/finance/bills/${link.expense_id}`} prefetch={false}>{link.expenseDescription ?? "a bill"}</Link>{link.expense_total_fils !== null ? ` (${formatFils(link.expense_total_fils)})` : ""}</>
                        : <>{link.unused_fils < link.paid_out_amount_fils ? `${formatFils(link.unused_fils)} not` : "Not"} a business cost: {link.dismiss_reason}</>}
                    </p>
                    {link.mismatch_reason ? (
                      <p className="mt-1 text-sm font-bold text-amber-800">
                        {link.unused_fils ? `Other ${formatFils(link.unused_fils)}: ` : ""}{link.mismatch_reason}
                      </p>
                    ) : null}
                  </div>
                  <span className="shrink-0 font-black">{formatFils(link.paid_out_amount_fils)}</span>
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-bold text-stone-500">Undo</summary>
                  <form action={unlinkPaidOutAction} className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end">
                    <input name="link_id" type="hidden" value={link.id} />
                    <label className="flex-1 text-sm font-bold">Reason
                      <input className={input} maxLength={300} name="reason" required />
                    </label>
                    <button className="focus-ring rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-black" type="submit">Undo</button>
                  </form>
                  <p className="mt-1 text-xs text-stone-500">{link.status === "linked" ? "The bill goes back to not paid for this amount, and the payment comes back to this list." : "The payment comes back to this list."} The shift doesn’t change.</p>
                </details>
              </article>
              );
            })}
          </div>
        </section>
      ) : null}
    </main>
  );
}
