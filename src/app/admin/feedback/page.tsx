import Link from "next/link";
import { Check, EyeOff, Star } from "lucide-react";
import { moderateFeedbackAction } from "@/app/feedback/actions";
import { PaginationNav } from "@/components/admin/PaginationNav";
import { formatRestaurantDateTime } from "@/lib/date-time";
import { getRestaurantFeedbackPage, type FeedbackStatusFilter } from "@/lib/feedback";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

const statusTabs: { label: string; value: FeedbackStatusFilter }[] = [
  { label: "All", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Approved", value: "approved" },
  { label: "Hidden", value: "hidden" }
];

const statusBadge: Record<string, string> = {
  pending: "bg-amber-100 text-amber-900",
  approved: "bg-emerald-100 text-emerald-900",
  hidden: "bg-stone-200 text-stone-700"
};

export default async function AdminFeedbackPage({
  searchParams
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const [{ restaurant }, query] = await Promise.all([
    requireRestaurantRole(["restaurant_admin", "owner", "manager"]),
    searchParams
  ]);
  const status = statusTabs.find((tab) => tab.value === query.status)?.value ?? "all";
  const result = await getRestaurantFeedbackPage(restaurant.id, {
    status,
    page: Number(query.page) || 1
  });
  const feedback = result.items;
  const { averageRating } = result.summary;
  const tabCount = (value: FeedbackStatusFilter) =>
    value === "all" ? result.summary.total : result.summary[value];

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-black">Customer feedback</h1>
      <p className="mt-2 text-stone-600">
        Ratings come from completed orders. Approve comments before showing them publicly.
      </p>

      <section className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-stone-200 bg-white p-4">
          <p className="text-sm font-bold text-stone-500">Average rating</p>
          <p className="mt-2 text-2xl font-black">
            {averageRating === null ? "—" : averageRating.toFixed(1)}
          </p>
        </div>
        <div className="rounded-lg border border-stone-200 bg-white p-4">
          <p className="text-sm font-bold text-stone-500">Verified reviews</p>
          <p className="mt-2 text-2xl font-black">{result.summary.total}</p>
        </div>
        <Link
          className="focus-ring rounded-lg border border-amber-200 bg-amber-50 p-4 hover:bg-amber-100"
          href="/admin/feedback?status=pending"
        >
          <p className="text-sm font-bold text-amber-900">Awaiting moderation</p>
          <p className="mt-2 text-2xl font-black text-amber-950">{result.summary.pending}</p>
        </Link>
      </section>

      <nav aria-label="Review status" className="mt-6 flex gap-2 overflow-x-auto pb-1">
        {statusTabs.map((tab) => (
          <Link
            aria-current={status === tab.value ? "page" : undefined}
            className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-black ${
              status === tab.value
                ? "bg-ink text-white shadow-sm"
                : "bg-stone-100 text-stone-600 hover:bg-stone-200"
            }`}
            href={tab.value === "all" ? "/admin/feedback" : `/admin/feedback?status=${tab.value}`}
            key={tab.value}
          >
            {tab.label}
            <span
              className={`ml-2 rounded-full px-2 py-0.5 text-xs ${
                status === tab.value ? "bg-white/20" : "bg-white"
              }`}
            >
              {tabCount(tab.value)}
            </span>
          </Link>
        ))}
      </nav>

      <section className="mt-4 space-y-4">
        {feedback.map((review) => (
          <article
            className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm"
            key={review.id}
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <div className="flex text-amber-400">
                    {Array.from({ length: 5 }, (_, index) => (
                      <Star
                        className={index < review.rating ? "fill-current" : "text-stone-200"}
                        key={index}
                        size={17}
                      />
                    ))}
                  </div>
                  <span className="rounded-full bg-mint/20 px-2 py-1 text-xs font-black text-leaf">
                    Verified completed order
                  </span>
                  <span className={`rounded-full px-2 py-1 text-xs font-black capitalize ${statusBadge[review.moderation_status] ?? "bg-stone-100 text-stone-600"}`}>
                    {review.moderation_status}
                  </span>
                </div>
                <p className="mt-3 font-black">{review.customer_display_name}</p>
                {review.tags.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {review.tags.map((tag) => (
                      <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-bold" key={tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
                {review.comment ? (
                  <p className="mt-3 max-w-3xl leading-7 text-stone-700">{review.comment}</p>
                ) : (
                  <p className="mt-3 text-sm text-stone-500">Rating only</p>
                )}
                <p className="mt-3 text-xs font-semibold text-stone-500">
                  {formatRestaurantDateTime(review.submitted_at, restaurant)}
                </p>
              </div>
              <div className="flex gap-2">
                {review.moderation_status !== "approved" ? (
                <form action={moderateFeedbackAction}>
                  <input name="feedback_id" type="hidden" value={review.id} />
                  <input name="moderation_status" type="hidden" value="approved" />
                  <button className="inline-flex items-center gap-2 rounded-lg bg-leaf px-3 py-2 text-sm font-black text-white">
                    <Check size={15} />
                    {review.moderation_status === "hidden" ? "Show publicly" : "Approve"}
                  </button>
                </form>
                ) : null}
                {review.moderation_status !== "hidden" ? (
                <form action={moderateFeedbackAction}>
                  <input name="feedback_id" type="hidden" value={review.id} />
                  <input name="moderation_status" type="hidden" value="hidden" />
                  <button className="inline-flex items-center gap-2 rounded-lg border border-stone-200 px-3 py-2 text-sm font-black text-stone-600">
                    <EyeOff size={15} />
                    Hide
                  </button>
                </form>
                ) : null}
              </div>
            </div>
          </article>
        ))}
        {feedback.length === 0 ? (
          <div className="rounded-lg border border-dashed border-stone-300 bg-white px-5 py-14 text-center">
            {status === "all" ? (
              <>
                <p className="font-black">No feedback yet</p>
                <p className="mt-1 text-sm text-stone-500">
                  Complete an order, then use Request feedback from the Orders page.
                </p>
              </>
            ) : (
              <p className="font-black">No {status} reviews</p>
            )}
          </div>
        ) : null}
      </section>

      <PaginationNav
        basePath="/admin/feedback"
        page={result.page}
        pageSize={result.pageSize}
        query={{ status: status === "all" ? undefined : status }}
        total={result.total}
        totalPages={result.totalPages}
      />
    </main>
  );
}
