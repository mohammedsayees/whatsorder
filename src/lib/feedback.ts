import "server-only";

import { unstable_cache } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase";
import { hashFeedbackToken } from "@/lib/feedback-utils";
import {
  PUBLIC_CACHE_TTL_SECONDS,
  publicFeedbackTag
} from "@/lib/public-cache";
import type {
  CustomerFeedback,
  FeedbackModerationStatus,
  PublicCustomerFeedback,
  PublicFeedbackSummary,
  PublicRestaurant,
  Restaurant
} from "@/lib/types";

export const feedbackTags = [
  "Delicious food",
  "Fast service",
  "Good packaging",
  "Friendly staff",
  "Easy ordering",
  "Great car pickup"
] as const;

// Cached public-review summary for the customer menu page. Failures throw so
// they are never cached; feedback submission/moderation revalidates the tag.
const fetchPublicFeedback = (restaurantId: string) =>
  unstable_cache(
    async (): Promise<PublicFeedbackSummary> => {
      const supabase = getSupabaseAdmin();
      if (!supabase) {
        throw new Error("Supabase is not configured");
      }

      const { data, error } = await supabase
        .from("customer_feedback")
        .select("id,rating,comment,customer_display_name")
        .eq("restaurant_id", restaurantId)
        .eq("moderation_status", "approved")
        .order("submitted_at", { ascending: false });

      if (error || !data) {
        throw new Error(error?.message ?? "Feedback could not be read");
      }

      const feedback = data as PublicCustomerFeedback[];
      const reviewCount = feedback.length;
      const averageRating =
        reviewCount > 0
          ? feedback.reduce((sum, review) => sum + Number(review.rating), 0) / reviewCount
          : null;
      const reviews = feedback
        .filter((review) => Boolean(review.comment?.trim()))
        .slice(0, 3);

      return { averageRating, reviewCount, reviews };
    },
    ["public-feedback", restaurantId],
    {
      revalidate: PUBLIC_CACHE_TTL_SECONDS,
      tags: [publicFeedbackTag(restaurantId)]
    }
  )();

export async function getPublicFeedback(
  restaurant: PublicRestaurant
): Promise<PublicFeedbackSummary> {
  if (!restaurant.public_reviews_enabled) {
    return { averageRating: null, reviewCount: 0, reviews: [] };
  }

  try {
    return await fetchPublicFeedback(restaurant.id);
  } catch {
    // Reviews are decorative on the menu — fail soft, never block the page.
    return { averageRating: null, reviewCount: 0, reviews: [] };
  }
}

export const FEEDBACK_PAGE_SIZE = 20;
export type FeedbackStatusFilter = "all" | FeedbackModerationStatus;

export type RestaurantFeedbackPage = {
  items: CustomerFeedback[];
  page: number;
  pageSize: number;
  /** Rows matching the current filter. */
  total: number;
  totalPages: number;
  summary: {
    averageRating: number | null;
    total: number;
    pending: number;
    approved: number;
    hidden: number;
  };
};

/**
 * One page of a restaurant's reviews (newest first), plus exact summary
 * figures. The summary uses head-only count queries so it stays correct past
 * the 1,000-row API cap without loading every review.
 */
export async function getRestaurantFeedbackPage(
  restaurantId: string,
  options: { status?: FeedbackStatusFilter; page?: number } = {}
): Promise<RestaurantFeedbackPage> {
  const status = options.status ?? "all";
  const page = Number.isInteger(options.page) && (options.page ?? 0) > 0 ? (options.page as number) : 1;
  const empty: RestaurantFeedbackPage = {
    items: [],
    page: 1,
    pageSize: FEEDBACK_PAGE_SIZE,
    total: 0,
    totalPages: 0,
    summary: { averageRating: null, total: 0, pending: 0, approved: 0, hidden: 0 }
  };
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return empty;
  }

  const base = () =>
    supabase
      .from("customer_feedback")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", restaurantId);
  const count = (filter: (query: ReturnType<typeof base>) => ReturnType<typeof base>) =>
    filter(base()).then(({ count: value }) => value ?? 0);

  const ratings = [1, 2, 3, 4, 5] as const;
  const [pending, approved, hidden, ...ratingCounts] = await Promise.all([
    count((query) => query.eq("moderation_status", "pending")),
    count((query) => query.eq("moderation_status", "approved")),
    count((query) => query.eq("moderation_status", "hidden")),
    ...ratings.map((rating) => count((query) => query.eq("rating", rating)))
  ]);
  const ratedTotal = ratingCounts.reduce((sum, value) => sum + value, 0);
  const ratingSum = ratingCounts.reduce((sum, value, index) => sum + value * ratings[index], 0);
  const summary = {
    averageRating: ratedTotal > 0 ? ratingSum / ratedTotal : null,
    total: pending + approved + hidden,
    pending,
    approved,
    hidden
  };
  const total = status === "all" ? summary.total : summary[status];
  const totalPages = Math.ceil(total / FEEDBACK_PAGE_SIZE);
  const safePage = totalPages > 0 ? Math.min(page, totalPages) : 1;
  const from = (safePage - 1) * FEEDBACK_PAGE_SIZE;

  let list = supabase
    .from("customer_feedback")
    .select("*")
    .eq("restaurant_id", restaurantId)
    .order("submitted_at", { ascending: false })
    .range(from, from + FEEDBACK_PAGE_SIZE - 1);
  if (status !== "all") {
    list = list.eq("moderation_status", status);
  }
  const { data, error } = await list;

  return {
    items: error ? [] : ((data ?? []) as CustomerFeedback[]),
    page: safePage,
    pageSize: FEEDBACK_PAGE_SIZE,
    total,
    totalPages,
    summary
  };
}

export async function getFeedbackPageContext(token: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase || !token) {
    return null;
  }

  const { data: request, error } = await supabase
    .from("feedback_requests")
    .select("id,restaurant_id,order_id,expires_at,used_at")
    .eq("token_hash", hashFeedbackToken(token))
    .maybeSingle();

  if (error || !request) {
    return null;
  }

  const [{ data: order }, { data: restaurant }, { data: existingFeedback }] =
    await Promise.all([
      supabase
        .from("orders")
        .select("id,status,customer_name")
        .eq("id", request.order_id)
        .eq("restaurant_id", request.restaurant_id)
        .maybeSingle(),
      supabase
        .from("restaurants")
        .select("*")
        .eq("id", request.restaurant_id)
        .maybeSingle(),
      supabase
        .from("customer_feedback")
        .select("id")
        .eq("restaurant_id", request.restaurant_id)
        .eq("order_id", request.order_id)
        .maybeSingle()
    ]);

  if (!order || !restaurant) {
    return null;
  }

  return {
    request,
    order,
    restaurant: restaurant as Restaurant,
    isCompleted: order.status === "Completed",
    isExpired: new Date(request.expires_at).getTime() < Date.now(),
    isSubmitted: Boolean(request.used_at || existingFeedback)
  };
}
