import Link from "next/link";
import { redirect } from "next/navigation";
import { ChartNoAxesCombined, CookingPot, Plus, Repeat2, Settings2, WalletCards, Wheat } from "lucide-react";
import {
  createFinanceCategoryAction,
  transitionFinanceExpenseAction
} from "@/app/admin/finance/actions";
import { PaginationNav } from "@/components/admin/PaginationNav";
import { uploadFinanceDocumentAction } from "@/app/admin/finance/documents/actions";
import {
  FINANCE_CLASSIFICATIONS,
  formatFils,
  isIsoDate,
  type FinanceClassification
} from "@/lib/finance";
import {
  getFinanceAccess,
  getFinanceCategories,
  getFinanceExpenses,
  getFinanceExpenseSummary,
  getFinanceRecurringCosts
} from "@/lib/finance-data";
import { formatRestaurantShortDateTime } from "@/lib/date-time";
import { getFinanceDocuments } from "@/lib/finance-document-data";
import { requireRestaurantAdmin } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";
// The bill upload action posts from this page and reads the bill with Gemini in
// after(), which shares this budget. Match the review page's retry budget.
export const maxDuration = 60;

const classificationLabels: Record<FinanceClassification, string> = {
  operating: "Operating expense",
  purchase: "Purchase spend",
  capex: "Equipment / capex",
  loan: "Loan movement",
  owner: "Owner movement",
  tax: "Tax",
  other: "Other"
};

function financePageNumber(value?: string) {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 && page <= 80_000_000 ? page : 1;
}

export default async function AdminFinancePage({
  searchParams
}: {
  searchParams: Promise<{ error?: string; success?: string; start?: string; end?: string; page?: string; bills?: string }>;
}) {
  const [session, query] = await Promise.all([requireRestaurantAdmin(), searchParams]);
  const access = await getFinanceAccess(session);

  if (session.restaurant.finance_enabled !== true) {
    if (session.role !== "owner" && session.role !== "restaurant_admin") redirect("/admin");
    return (
      <main className="mx-auto max-w-5xl px-4 py-8 lg:px-8">
        <p className="text-sm font-black text-leaf">Finance</p>
        <h1 className="mt-1 text-3xl font-black text-ink">Smart Finance is not enabled</h1>
        <p className="mt-3 max-w-2xl text-stone-600">
          The foundation is installed behind a tenant feature flag. Enable it only after applying the migration and confirming role access for this restaurant.
        </p>
      </main>
    );
  }
  if (!access.view && !access.create) redirect("/admin?error=You%20do%20not%20have%20Finance%20permission.");

  if (!access.view) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8 lg:px-8">
        <p className="text-sm font-black text-leaf">Finance upload</p>
        <h1 className="mt-1 text-3xl font-black text-ink">Submit a bill for review</h1>
        <p className="mt-2 text-sm text-stone-600">Your role can upload bills but cannot view supplier costs, extracted fields, or finance reports.</p>
        {query.error ? <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{query.error}</p> : null}
        {query.success ? <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">{query.success}</p> : null}
        <section className="mt-6 rounded-xl border border-leaf/20 bg-mint/40 p-4"><h2 className="font-black text-ink">Scan or upload a bill</h2><p className="mt-1 text-sm text-stone-600">Private JPG, PNG, WebP, or PDF up to 10 MB and 10 pages.</p><form action={uploadFinanceDocumentAction} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end"><label className="flex-1 text-sm font-bold">Bill file<input accept="application/pdf,image/jpeg,image/png,image/webp" capture="environment" className="focus-ring mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5" name="bill" required type="file" /></label><button className="focus-ring rounded-lg bg-ink px-4 py-3 text-sm font-black text-white" type="submit">Submit securely</button></form></section>
      </main>
    );
  }

  const start = typeof query.start === "string" ? query.start : "";
  const end = typeof query.end === "string" ? query.end : "";
  const invalidRange = (start && !isIsoDate(start)) || (end && !isIsoDate(end)) || (start && end && start > end);
  if (invalidRange) {
    redirect("/admin/finance?error=Enter%20a%20valid%20expense%20date%20range.");
  }

  const page = financePageNumber(query.page);
  const billPage = financePageNumber(query.bills);
  const range = { start, end };
  const [categories, history, totals, recurring, billQueue] = await Promise.all([
    getFinanceCategories(session.restaurantId),
    getFinanceExpenses(session.restaurantId, range, page),
    getFinanceExpenseSummary(session.restaurantId, range),
    getFinanceRecurringCosts(session.restaurantId),
    getFinanceDocuments(session.restaurantId, billPage)
  ]);
  const { expenses, total, totalPages, pageSize } = history;
  const { documents } = billQueue;
  const lastExpensePage = Math.max(1, totalPages);
  const lastBillPage = Math.max(1, billQueue.totalPages);
  if (page > lastExpensePage || billPage > lastBillPage) {
    const params = new URLSearchParams({
      page: String(Math.min(page, lastExpensePage)),
      bills: String(Math.min(billPage, lastBillPage))
    });
    if (start) params.set("start", start);
    if (end) params.set("end", end);
    redirect(`/admin/finance?${params}`);
  }

  const recurringMonthly = recurring
    .filter((cost) => cost.is_active)
    .reduce((sum, cost) => sum + Math.floor(Number(cost.amount_fils) / cost.allocation_months), 0);

  const expenseHistoryFields = (
    <>
      <input name="start" type="hidden" value={start} />
      <input name="end" type="hidden" value={end} />
      <input name="page" type="hidden" value={page} />
      <input name="bills" type="hidden" value={billPage} />
    </>
  );

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-black text-leaf">Finance foundation</p>
          <h1 className="text-3xl font-black text-ink">Expenses</h1>
          <p className="mt-2 max-w-3xl text-sm text-stone-600">
            Track cash paid and operating costs separately. Purchase spend is not treated as consumed COGS or profit impact here.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {access.manage_permissions ? <Link className="focus-ring inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-3 text-sm font-black" href="/admin/finance/settings"><Settings2 size={17} /> Access</Link> : null}
          {access.manage_recurring ? <Link className="focus-ring inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-3 text-sm font-black" href="/admin/finance/recurring"><Repeat2 size={17} /> Recurring</Link> : null}
          {access.manage_costing ? <Link className="focus-ring inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-3 text-sm font-black" href="/admin/finance/ingredients"><Wheat size={17} /> Ingredients</Link> : null}
          {access.manage_costing ? <Link className="focus-ring inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-3 text-sm font-black" href="/admin/finance/recipes"><CookingPot size={17} /> Recipes</Link> : null}
          {access.view_reports ? <Link className="focus-ring inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-3 text-sm font-black" href="/admin/finance/overview"><ChartNoAxesCombined size={17} /> Insights</Link> : null}
          {access.create ? <Link className="focus-ring inline-flex items-center gap-2 rounded-lg bg-leaf px-4 py-3 text-sm font-black text-white" href="/admin/finance/new"><Plus size={17} /> Add expense</Link> : null}
        </div>
      </div>

      {query.error ? <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{query.error}</p> : null}
      {query.success ? <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">{query.success}</p> : null}

      {access.create ? <section className="mt-6 rounded-xl border border-leaf/20 bg-mint/40 p-4"><h2 className="font-black text-ink">Scan or upload a bill</h2><p className="mt-1 text-sm text-stone-600">Private JPG, PNG, WebP, or PDF up to 10 MB and 10 pages. AI output always requires review.</p><form action={uploadFinanceDocumentAction} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end"><label className="flex-1 text-sm font-bold">Bill file<input accept="application/pdf,image/jpeg,image/png,image/webp" capture="environment" className="focus-ring mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5" name="bill" required type="file" /></label><button className="focus-ring rounded-lg bg-ink px-4 py-3 text-sm font-black text-white" type="submit">Upload securely</button></form></section> : null}

      <section id="bill-review-queue" className="mt-6 scroll-mt-4 rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-black">Bill review queue</h2>
        {documents.length ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {documents.map((document) => (
              <Link
                className="focus-ring min-w-0 rounded-lg border border-stone-200 p-3 hover:border-leaf"
                href={`/admin/finance/documents/${document.id}?bills=${billPage}`}
                key={document.id}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 break-words text-sm font-black">{document.original_name}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${document.status === "extracted" ? "bg-amber-100 text-amber-800" : document.status === "reviewed" ? "bg-emerald-100 text-emerald-800" : document.status === "failed" ? "bg-red-100 text-red-800" : "bg-stone-100 text-stone-600"}`}>
                    {document.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-stone-500">
                  {formatRestaurantShortDateTime(document.created_at, session.restaurant)}
                  {document.duplicate_of_document_id ? " · exact duplicate flagged" : ""}
                </p>
              </Link>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-stone-500">No bills uploaded yet.</p>
        )}
        <PaginationNav
          anchor="bill-review-queue"
          basePath="/admin/finance"
          page={billPage}
          pageParam="bills"
          pageSize={billQueue.pageSize}
          query={{ ...range, page: String(page) }}
          total={billQueue.total}
          totalPages={billQueue.totalPages}
        />
      </section>

      <form action="/admin/finance" className="mt-6 flex flex-wrap items-end gap-3" aria-label="Filter expense dates">
        <input name="bills" type="hidden" value={billPage} />
        <label className="text-sm font-bold">
          From expense date
          <input className="focus-ring mt-1 block rounded-lg border border-stone-300 bg-white px-3 py-2" type="date" name="start" defaultValue={start} />
        </label>
        <label className="text-sm font-bold">
          To expense date
          <input className="focus-ring mt-1 block rounded-lg border border-stone-300 bg-white px-3 py-2" type="date" name="end" defaultValue={end} />
        </label>
        <button className="focus-ring rounded-lg bg-ink px-4 py-2 text-sm font-black text-white" type="submit">Apply dates</button>
        {start || end ? <Link className="focus-ring rounded-lg px-3 py-2 text-sm font-bold" href={`/admin/finance?bills=${billPage}`}>Clear dates</Link> : null}
      </form>

      <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Finance summary">
        <article className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold uppercase tracking-wide text-stone-500">Approved operating costs</p><p className="mt-2 text-2xl font-black">{formatFils(totals.operating)}</p></article>
        <article className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold uppercase tracking-wide text-stone-500">Purchase spend</p><p className="mt-2 text-2xl font-black">{formatFils(totals.purchase)}</p><p className="mt-1 text-xs text-stone-500">Not consumed COGS</p></article>
        <article className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold uppercase tracking-wide text-stone-500">Active monthly allocation</p><p className="mt-2 text-2xl font-black">{formatFils(recurringMonthly)}</p><p className="mt-1 text-xs text-stone-500">Current recurring costs across all dates</p></article>
        <article className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold uppercase tracking-wide text-stone-500">Drafts awaiting review</p><p className="mt-2 text-2xl font-black">{totals.drafts}</p></article>
      </section>

      <section className="mt-6 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm">
        <div className="border-b border-stone-100 px-4 py-4"><h2 className="text-lg font-black">Expense history</h2><p className="mt-1 text-sm text-stone-500">{start || end ? "Expenses in the selected date range." : "Expenses across all dates."}</p></div>
        {expenses.length === 0 ? (
          <div className="px-6 py-14 text-center"><WalletCards className="mx-auto text-stone-400" size={34} /><p className="mt-3 font-black">{start || end ? "No expenses match these dates" : "No expenses yet"}</p><p className="mt-1 text-sm text-stone-500">{start || end ? "Try a wider date range." : "Add an expense to start tracking costs."}</p></div>
        ) : (
          <div className="divide-y divide-stone-100">
            {expenses.map((expense) => (
              <article className="grid gap-3 px-4 py-4 sm:grid-cols-[1fr_auto] sm:items-center" key={expense.id}>
                <div>
                  <div className="flex flex-wrap items-center gap-2"><h3 className="font-black text-ink">{expense.description}</h3><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${expense.status === "approved" ? "bg-emerald-100 text-emerald-800" : expense.status === "void" ? "bg-stone-100 text-stone-500" : "bg-amber-100 text-amber-800"}`}>{expense.status}</span></div>
                  <p className="mt-1 text-sm text-stone-500">{expense.incurred_on} · {expense.finance_categories?.name ?? "Unknown category"}{expense.supplier_name ? ` · ${expense.supplier_name}` : ""}</p>
                  <p className="mt-1 text-xs text-stone-500">{classificationLabels[expense.finance_categories?.classification ?? "other"]} · {expense.payment_status}</p>
                </div>
                <div className="flex items-center justify-between gap-3 sm:justify-end"><p className="text-lg font-black">{formatFils(Number(expense.total_fils))}</p>{access.approve && expense.status !== "void" ? <div className="flex gap-2">{expense.status === "draft" ? <form action={transitionFinanceExpenseAction}>{expenseHistoryFields}<input name="expense_id" type="hidden" value={expense.id} /><button className="focus-ring rounded-lg bg-leaf px-3 py-2 text-xs font-black text-white" name="status" value="approved">Approve</button></form> : null}<form action={transitionFinanceExpenseAction}>{expenseHistoryFields}<input name="expense_id" type="hidden" value={expense.id} /><button className="focus-ring rounded-lg border border-red-200 px-3 py-2 text-xs font-black text-red-700" name="status" value="void">Void</button></form></div> : null}</div>
              </article>
            ))}
          </div>
        )}
      </section>

      <PaginationNav basePath="/admin/finance" page={page} pageSize={pageSize} query={{ ...range, bills: String(billPage) }} total={total} totalPages={totalPages} />

      {access.manage_categories ? (
        <section className="mt-6 rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
          <h2 className="text-lg font-black">Expense categories</h2>
          <div className="mt-3 flex flex-wrap gap-2">{categories.map((category) => <span className="rounded-full bg-stone-100 px-3 py-1.5 text-xs font-bold text-stone-700" key={category.id}>{category.name} · {classificationLabels[category.classification]}</span>)}</div>
          <form action={createFinanceCategoryAction} className="mt-4 grid gap-3 border-t border-stone-100 pt-4 md:grid-cols-[1fr_1fr_150px_auto]">
            <label className="text-sm font-bold">Name<input className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5" maxLength={80} name="name" required /></label>
            <label className="text-sm font-bold">Classification<select className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5" name="classification">{FINANCE_CLASSIFICATIONS.map((item) => <option key={item} value={item}>{classificationLabels[item]}</option>)}</select></label>
            <label className="text-sm font-bold">Allocate months<input className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2.5" defaultValue="1" max="120" min="1" name="default_allocation_months" required type="number" /></label>
            <button className="focus-ring self-end rounded-lg bg-ink px-4 py-3 text-sm font-black text-white" type="submit">Add category</button>
          </form>
        </section>
      ) : null}
    </main>
  );
}
