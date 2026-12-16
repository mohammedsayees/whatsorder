import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Lock, UserX } from "lucide-react";
import { FeedbackUpdateForm } from "@/components/admin/FeedbackForms";
import { formatRestaurantDate, formatRestaurantTime } from "@/lib/date-time";
import { STAFF_MANAGEMENT_ROLES, canViewStaffSalaries } from "@/lib/staff";
import { getStaffDirectory } from "@/lib/staff-data";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_STATUSES,
  FEEDBACK_STATUS_LABELS,
  isFeedbackCategory,
  isFeedbackStatus,
  formatFeedbackShare,
  summarizeFeedback
} from "@/lib/staff-feedback";
import { getFeedbackForManagers } from "@/lib/staff-feedback-data";
import { shortDate } from "@/lib/staff-roster";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Staff feedback" };

const card = "mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm";
const chip = "focus-ring flex-none whitespace-nowrap rounded-full border px-3 py-1 text-xs font-black";
// One scrolling row on phones so messages start on the first screen; wraps on wider screens.
const chipRow = "-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0";

export default async function StaffFeedbackPage({
  searchParams
}: {
  searchParams: Promise<{ status?: string; category?: string }>
}) {
  const session = await requireRestaurantRole([...STAFF_MANAGEMENT_ROLES], { area: "staff" });
  const query = await searchParams;
  const status = query.status && (query.status === "all" || isFeedbackStatus(query.status)) ? query.status : "open";
  const category = query.category && isFeedbackCategory(query.category) ? query.category : null;
  const includeOwnerOnly = canViewStaffSalaries(session.role);
  const [{ staff }, rows] = await Promise.all([
    getStaffDirectory(session.restaurantId),
    getFeedbackForManagers(session.restaurantId, { includeOwnerOnly })
  ]);
  const names = new Map(staff.map((member) => [member.id, member.full_name]));
  const summary = summarizeFeedback(rows, new Date());
  const shown = rows
    .filter((row) =>
      status === "all" ? true : status === "open" ? row.status === "new" || row.status === "looking" : row.status === status
    )
    .filter((row) => !category || row.category === category);

  const href = (next: { status?: string; category?: string | null }) => {
    const params = new URLSearchParams();
    const nextStatus = next.status ?? status;
    const nextCategory = next.category === undefined ? category : next.category;
    if (nextStatus !== "open") params.set("status", nextStatus);
    if (nextCategory) params.set("category", nextCategory);
    const text = params.toString();
    return text ? `/admin/staff/feedback?${text}` : "/admin/staff/feedback";
  };
  const statusFilters = [
    { value: "open", label: "Open" },
    ...FEEDBACK_STATUSES.map((value) => ({ value, label: FEEDBACK_STATUS_LABELS[value] })),
    { value: "all", label: "All" }
  ];

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
      <Link className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-leaf" href="/admin/staff">
        <ArrowLeft size={16} /> Staff
      </Link>
      <h1 className="mt-2 text-3xl font-black">Staff feedback</h1>
      <p className="mt-2 max-w-3xl text-sm text-stone-600">
        Ideas, process problems, customer feedback and complaints your team sends from their private staff link. Anonymous
        messages show the date only, and nobody here can see who sent them.
        {includeOwnerOnly
          ? " Messages marked owner only are hidden from managers."
          : " Messages sent to the owner only are not shown to managers."}{" "}
        Staff see the status and your reply on their page, so keep it moving.
      </p>

      <section aria-label="Last 30 days" className={card}>
        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs font-bold uppercase text-stone-500">Waiting for you</dt>
            <dd className="text-2xl font-black">{summary.waiting}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold uppercase text-stone-500">Messages, 30 days</dt>
            <dd className="text-2xl font-black">{summary.total}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold uppercase text-stone-500">Sent anonymously</dt>
            <dd className="text-2xl font-black">{formatFeedbackShare(summary.anonymousCount, summary.total)}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold uppercase text-stone-500">Acted on</dt>
            <dd className="text-2xl font-black">{formatFeedbackShare(summary.actedOnCount, summary.total)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-stone-500">
          Fewer anonymous messages over time usually means people feel safer speaking up.
        </p>
      </section>

      <nav aria-label="Filter messages" className={`mt-6 ${chipRow}`}>
        {statusFilters.map((filter) => (
          <Link
            className={`${chip} ${filter.value === status ? "border-leaf bg-leaf text-white" : "border-stone-200 bg-white"}`}
            href={href({ status: filter.value })}
            key={filter.value}
          >
            {filter.label}
          </Link>
        ))}
      </nav>
      <nav aria-label="Filter by type" className={`mt-2 ${chipRow}`}>
        <Link
          className={`${chip} ${!category ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white"}`}
          href={href({ category: null })}
        >
          Every type
        </Link>
        {FEEDBACK_CATEGORIES.map((value) => (
          <Link
            className={`${chip} ${value === category ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white"}`}
            href={href({ category: value })}
            key={value}
          >
            {FEEDBACK_CATEGORY_LABELS[value]}
          </Link>
        ))}
      </nav>

      {shown.length === 0 ? (
        <section className={card}>
          <p className="text-sm text-stone-600">
            {rows.length === 0
              ? "No messages yet. Staff send them from the Ideas & feedback section of their staff link."
              : "Nothing matches this filter."}
          </p>
        </section>
      ) : (
        shown.map((item) => (
          <article className={card} key={item.id}>
            <div className="flex flex-wrap items-center gap-2 text-xs font-black">
              <span className="rounded-full bg-stone-100 px-2 py-0.5">{FEEDBACK_CATEGORY_LABELS[item.category]}</span>
              <span
                className={`rounded-full px-2 py-0.5 ${
                  item.status === "new"
                    ? "bg-amber-100 text-amber-900"
                    : item.status === "done"
                      ? "bg-mint text-leaf"
                      : "bg-stone-100 text-stone-700"
                }`}
              >
                {FEEDBACK_STATUS_LABELS[item.status]}
              </span>
              {item.owner_only ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-sky-900">
                  <Lock size={12} /> Owner only
                </span>
              ) : null}
              {item.acted_on ? <span className="rounded-full bg-mint px-2 py-0.5 text-leaf">Acted on</span> : null}
            </div>
            <p className="mt-2 text-sm font-bold text-stone-600">
              {item.anonymous ? (
                <span className="inline-flex items-center gap-1">
                  <UserX size={14} /> Anonymous · {shortDate(item.created_at.slice(0, 10))}
                </span>
              ) : (
                <>
                  {(item.staff_id && names.get(item.staff_id)) ?? "Former staff member"} ·{" "}
                  {formatRestaurantDate(item.created_at, session.restaurant)}, {formatRestaurantTime(item.created_at, session.restaurant)}
                </>
              )}
            </p>
            <p className="mt-2 whitespace-pre-line break-words">{item.message}</p>
            <FeedbackUpdateForm
              actedOn={item.acted_on}
              anonymous={item.anonymous || !item.staff_id}
              feedbackId={item.id}
              reply={item.reply}
              status={item.status}
            />
          </article>
        ))
      )}
    </main>
  );
}
