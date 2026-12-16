import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  DailyCoachRpcResult,
  DailyNumbers,
  DailyOwnerReportRpcResult
} from "./types";

// numeric columns can arrive as strings; keep absent values absent.
function optionalNumber(value: unknown): number | undefined {
  if (value === null || value === undefined) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

/**
 * Returns yesterday's deterministic numbers for one restaurant by delegating to
 * the public.daily_summary_numbers SQL function. ALL figures are computed in
 * Postgres — this layer only forwards the restaurant id (and an optional target
 * day for spot-checking a known past date) and returns the jsonb verbatim.
 *
 * The query is explicitly scoped to `rid` inside the SQL function. The cron job
 * runs with the service role (RLS bypassed), so explicit scoping is the only
 * tenant guard — never aggregate across restaurants here.
 */
export async function computeDailyNumbers(
  admin: SupabaseClient,
  restaurantId: string,
  targetDay?: string
): Promise<DailyNumbers> {
  const params: { rid: string; target_day?: string } = { rid: restaurantId };
  if (targetDay) {
    params.target_day = targetDay;
  }

  const summaryPromise = admin.rpc("daily_summary_numbers", params);
  const [summaryResult, coachResult, ownerReportResult] = targetDay
    ? await Promise.all([
        summaryPromise,
        admin.rpc("daily_coach_insights", {
          rid: restaurantId,
          target_day: targetDay
        }),
        admin.rpc("daily_owner_report_insights", {
          rid: restaurantId,
          target_day: targetDay
        })
      ])
    : await (async () => {
        const summary = await summaryPromise;
        const summaryDate = (summary.data as { summary_date?: string } | null)
          ?.summary_date;
        if (!summaryDate) {
          const missing = { data: null, error: new Error("Missing summary date") };
          return [summary, missing, missing] as const;
        }
        const [coach, ownerReport] = await Promise.all([
          admin.rpc("daily_coach_insights", {
            rid: restaurantId,
            target_day: summaryDate
          }),
          admin.rpc("daily_owner_report_insights", {
            rid: restaurantId,
            target_day: summaryDate
          })
        ]);
        return [summary, coach, ownerReport] as const;
      })();

  if (summaryResult.error) {
    throw new Error(`daily_summary_numbers failed: ${summaryResult.error.message}`);
  }
  if (!summaryResult.data) {
    throw new Error("daily_summary_numbers returned no data");
  }
  if (coachResult.error) {
    throw new Error(`daily_coach_insights failed: ${coachResult.error.message}`);
  }
  if (!coachResult.data) {
    throw new Error("daily_coach_insights returned no data");
  }
  if (ownerReportResult.error) {
    throw new Error(
      `daily_owner_report_insights failed: ${ownerReportResult.error.message}`
    );
  }
  if (!ownerReportResult.data) {
    throw new Error("daily_owner_report_insights returned no data");
  }

  const legacy = summaryResult.data as DailyNumbers;
  const coach = coachResult.data as DailyCoachRpcResult;
  const ownerReport = ownerReportResult.data as DailyOwnerReportRpcResult;
  const contactCaptureRate =
    coach.completed_order_count > 0
      ? coach.contact_count / coach.completed_order_count
      : null;

  return {
    ...legacy,
    summary_date: coach.summary_date,
    order_count: coach.completed_order_count,
    // All-source total when the payload has it, so the coach matches the
    // shift close report; billed orders alone on older payloads.
    gross_revenue: optionalNumber(coach.total_sales) ?? coach.completed_sales,
    order_sales: optionalNumber(coach.order_sales) ?? optionalNumber(coach.completed_sales),
    marketplace_sales: coach.marketplace_sales,
    unbilled_sales: coach.unbilled_sales,
    business_hours: coach.business_hours,
    excluded_comparison_days: coach.excluded_comparison_days,
    avg_order_value: coach.avg_order_value,
    prev_count: coach.previous_day_count,
    last_week_count: coach.last_week_count,
    delta_vs_prev: coach.completed_order_count - coach.previous_day_count,
    delta_vs_last_week: coach.completed_order_count - coach.last_week_count,
    dow_avg_count: coach.same_weekday_average,
    // Optional until the trading-day migration is applied; undefined is
    // handled by the coach and message builder.
    dow_trading_days: coach.same_weekday_trading_days,
    day_basis: coach.day_basis,
    prev_sales: optionalNumber(coach.previous_day_sales),
    last_week_sales: optionalNumber(coach.last_week_sales),
    dow_avg_sales: optionalNumber(coach.same_weekday_average_sales),
    cancelled_count: coach.cancelled_count,
    unfinished_order_count: coach.unfinished_order_count ?? 0,
    contact_capture_rate: contactCaptureRate,
    marketable_count: coach.marketable_count,
    repeat_customer_orders: coach.repeat_customer_orders,
    new_customer_orders: coach.new_customer_orders,
    top_items: ownerReport.top_items,
    payment_breakdown: ownerReport.payment_breakdown,
    credit: ownerReport.credit,
    periods: coach.periods,
    location_insights: coach.location_insights
  };
}
