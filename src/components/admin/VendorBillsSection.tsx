import Link from "next/link";

import { PageLinks } from "@/components/admin/PageLinks";
import { formatFils } from "@/lib/finance";
import { friendlyDate } from "@/lib/finance-simple";
import { VENDOR_BILLS_PAGE, type SamePayment, type VendorBill, type VendorBills } from "@/lib/vendor-data";

const count = (bills: number) => `${bills} ${bills === 1 ? "bill" : "bills"}`;
const billName = (bill: { invoiceNumber: string | null; description?: string }) =>
  bill.invoiceNumber ? `Invoice ${bill.invoiceNumber}` : bill.description ?? "a bill";

const methodLabels: Record<string, string> = {
  bank_transfer: "Bank transfer", card: "Card", cash: "Cash, not from the till", other: "Other"
};

/** "May be the same payment", on the bill or on the paid-out. */
export function SamePaymentHint({ pair, on, canMatch }: { pair: SamePayment; on: "bill" | "payment"; canMatch: boolean }) {
  return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
      <p>
        <strong>May be the same payment</strong>{" "}
        {on === "bill"
          ? `as the ${formatFils(pair.fils)} ${pair.kind} paid-out on ${friendlyDate(pair.paidOn)}.`
          : `as ${pair.invoiceNumber ? `invoice ${pair.invoiceNumber}` : `the bill of ${friendlyDate(pair.billDate)}`}, ${formatFils(pair.fils)}.`}
      </p>
      {canMatch ? (
        <Link className="focus-ring font-black underline" href={`/admin/finance/paid-outs?paid_out=${pair.paidOutId}&bill=${pair.billId}`} prefetch={false}>
          Match them
        </Link>
      ) : null}
    </div>
  );
}

function billStatus(bill: VendorBill): { label: string; tone: string; detail: string | null } {
  const good = "bg-emerald-100 text-emerald-800";
  const open = "bg-amber-100 text-amber-900";
  const on = bill.paidOn ? `, ${friendlyDate(bill.paidOn)}` : "";
  if (bill.status === "draft") return { label: "Not checked yet", tone: "bg-stone-100 text-stone-700", detail: null };
  if (bill.paymentStatus === "unpaid") return { label: "Not paid yet", tone: open, detail: null };
  if (bill.paymentStatus === "partial") {
    return {
      label: "Partly paid", tone: open,
      detail: `${formatFils(bill.paidAmountFils ?? 0)} paid, ${formatFils(bill.totalFils - (bill.paidAmountFils ?? 0))} left`
    };
  }
  if (bill.paymentCount > 1) return { label: "Paid", tone: good, detail: `${bill.paymentCount} payments, last ${bill.paidOn ? friendlyDate(bill.paidOn) : "without a date"}` };
  return bill.matchedKind
    ? { label: "Paid from shift", tone: good, detail: `${bill.matchedKind === "card" ? "Card" : "Cash"}${on}` }
    : { label: "Paid", tone: good, detail: `${methodLabels[bill.paymentMethod ?? ""] ?? "Method not recorded"}${on}` };
}

/** A vendor's bills. For people with Finance "view" only. */
export function VendorBillsSection({ vendorId, bills, canApprove, page, pageHref }: {
  vendorId: string;
  bills: VendorBills;
  canApprove: boolean;
  page: number;
  pageHref: (page: number) => string;
}) {
  const hintFor = new Map([...bills.samePayment].reverse().map((pair) => [pair.billId, pair]));
  const card = "rounded-lg border border-stone-200 bg-white p-4 shadow-sm";
  return (
    <>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-black" id="bills">Bills</h2>
        {canApprove && bills.unpaid.fils ? (
          <Link className="focus-ring rounded-lg bg-leaf px-4 py-2.5 text-sm font-black text-white" href={`/admin/finance/pay?vendor=${vendorId}`} prefetch={false}>
            Pay this vendor
          </Link>
        ) : null}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <div className={card}>
          <p className="text-sm font-bold text-stone-500">Paid other ways, this year</p>
          <p className="mt-1 text-2xl font-black">{formatFils(bills.paidOtherWays.fils)}</p>
          <p className="mt-0.5 text-xs text-stone-500">{count(bills.paidOtherWays.count)}. Not from a shift</p>
        </div>
        <div className={card}>
          <p className="text-sm font-bold text-stone-500">Not paid yet</p>
          <p className={`mt-1 text-2xl font-black ${bills.unpaid.fils ? "text-amber-900" : ""}`}>{formatFils(bills.unpaid.fils)}</p>
          <p className="mt-0.5 text-xs text-stone-500">
            {count(bills.unpaid.count)}{bills.partlyPaid ? `, plus ${bills.partlyPaid} partly paid` : ""}
          </p>
        </div>
        <p className="self-center text-sm text-stone-600">
          These figures are separate and not added together. This is <strong>not a balance</strong>: amounts owed from before are not included.
        </p>
      </div>
      <section className="mt-5 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-black">All bills</h2>
        <p className="mt-1 text-sm text-stone-500">{bills.total ? `${count(bills.total)}, newest first.` : "No bills from this vendor yet."}</p>
        <ul className="mt-3 divide-y divide-stone-100">
          {bills.bills.map((bill) => {
            const status = billStatus(bill);
            const hint = hintFor.get(bill.id);
            return (
              <li className="py-3" key={bill.id}>
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 sm:flex sm:flex-wrap sm:items-center sm:gap-x-4">
                    <p className="min-w-0 break-words">
                      <span className="mr-4 text-sm">{friendlyDate(bill.billDate)}</span>
                      <Link className="focus-ring font-bold underline decoration-stone-300 underline-offset-4" href={`/admin/finance/bills/${bill.id}`} prefetch={false}>{billName(bill)}</Link>
                    </p>
                    <p className="mt-1 text-sm text-stone-600 sm:mt-0">
                      <span className={`mr-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${status.tone}`}>{status.label}</span>
                      {status.detail}
                    </p>
                  </div>
                  <p className="shrink-0 font-black">{formatFils(bill.totalFils)}</p>
                </div>
                {bill.documentId || (canApprove && bill.status === "approved" && bill.paymentStatus !== "paid") ? (
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    {canApprove && bill.status === "approved" && bill.paymentStatus !== "paid" ? (
                      <Link className="focus-ring rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-black" href={`/admin/finance/pay?bill=${bill.id}&vendor=${vendorId}`} prefetch={false}>
                        {bill.paymentStatus === "partial" ? "Pay the rest" : "Pay"}
                      </Link>
                    ) : null}
                    {bill.documentId ? (
                      <Link className="focus-ring py-1 text-sm font-bold text-leaf" href={`/admin/finance/documents/${bill.documentId}`} prefetch={false}>See bill</Link>
                    ) : null}
                  </div>
                ) : null}
                {hint ? <SamePaymentHint canMatch={canApprove} on="bill" pair={hint} /> : null}
              </li>
            );
          })}
        </ul>
        <PageLinks href={pageHref} page={page} pageSize={VENDOR_BILLS_PAGE} total={bills.total} />
      </section>
    </>
  );
}
