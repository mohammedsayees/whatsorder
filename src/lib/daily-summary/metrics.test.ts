import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { computeDailyNumbers } from "./metrics";
import type { DailyNumbers } from "./types";

const legacyNumbers: DailyNumbers = {
  summary_date: "2026-11-09",
  order_count: 4,
  gross_revenue: 80,
  avg_order_value: 20,
  prev_count: 3,
  last_week_count: 5,
  delta_vs_prev: 1,
  delta_vs_last_week: -1,
  dow_avg_count: 4,
  cancelled_count: 0,
  contact_capture_rate: 0.5,
  marketable_count: 1,
  top_item: { name: "Karak Tea", qty: 3 },
  top_combo: null,
  item_riser: null,
  item_faller: null,
  aov_this_week: 20,
  aov_prev_week: 20,
  busiest_hour: 9,
  deadest_hour: 15
};

describe("computeDailyNumbers", () => {
  it("combines coaching, top-item, and payment facts for one tenant day", async () => {
    const rpc = vi.fn(async (name: string) => {
      if (name === "daily_summary_numbers") {
        return { data: legacyNumbers, error: null };
      }
      if (name === "daily_coach_insights") {
        return {
          data: {
            summary_date: "2026-11-09",
            completed_order_count: 4,
            completed_sales: 80,
            avg_order_value: 20,
            previous_day_count: 3,
            last_week_count: 5,
            same_weekday_average: 4,
            same_weekday_trading_days: 3,
            cancelled_count: 1,
            unfinished_order_count: 2,
            contact_count: 2,
            marketable_count: 1,
            repeat_customer_orders: 2,
            new_customer_orders: 1,
            periods: [],
            location_insights: []
          },
          error: null
        };
      }
      return {
        data: {
          top_items: [
            { name: "Karak Tea", qty: 3 },
            { name: "Samosa", qty: 2 }
          ],
          payment_breakdown: {
            "Cash on Delivery": { orders: 3, sales: 60 },
            "Card on Delivery": { orders: 1, sales: 20 }
          },
          credit: {
            outstanding: 125,
            overdue: 25,
            issued: 20,
            collected: 10
          }
        },
        error: null
      };
    });
    const admin = { rpc } as unknown as SupabaseClient;

    const result = await computeDailyNumbers(admin, "restaurant-1", "2026-11-09");

    expect(result).toMatchObject({
      order_count: 4,
      dow_avg_count: 4,
      dow_trading_days: 3,
      unfinished_order_count: 2,
      cancelled_count: 1,
      repeat_customer_orders: 2,
      new_customer_orders: 1,
      top_items: [
        { name: "Karak Tea", qty: 3 },
        { name: "Samosa", qty: 2 }
      ],
      payment_breakdown: {
        "Cash on Delivery": { orders: 3, sales: 60 },
        "Card on Delivery": { orders: 1, sales: 20 }
      },
      credit: {
        outstanding: 125,
        overdue: 25,
        issued: 20,
        collected: 10
      }
    });
    expect(rpc).toHaveBeenCalledWith("daily_owner_report_insights", {
      rid: "restaurant-1",
      target_day: "2026-11-09"
    });
  });

  it("tolerates a coach payload from before the trading-day migration", async () => {
    const rpc = vi.fn(async (name: string) => {
      if (name === "daily_summary_numbers") {
        return { data: legacyNumbers, error: null };
      }
      if (name === "daily_coach_insights") {
        return {
          data: {
            summary_date: "2026-11-09",
            completed_order_count: 4,
            completed_sales: 80,
            avg_order_value: 20,
            previous_day_count: 3,
            last_week_count: 5,
            same_weekday_average: 4,
            cancelled_count: 0,
            contact_count: 2,
            marketable_count: 1,
            repeat_customer_orders: 2,
            new_customer_orders: 1,
            periods: [],
            location_insights: []
          },
          error: null
        };
      }
      return { data: { top_items: [], payment_breakdown: {} }, error: null };
    });
    const admin = { rpc } as unknown as SupabaseClient;

    const result = await computeDailyNumbers(admin, "restaurant-1", "2026-11-09");

    expect(result.unfinished_order_count).toBe(0);
    expect(result.dow_trading_days).toBeUndefined();
    expect(result.day_basis).toBeUndefined();
    expect(result.dow_avg_sales).toBeUndefined();
  });

  it("maps business-day sales comparisons from the coach payload", async () => {
    const rpc = vi.fn(async (name: string) => {
      if (name === "daily_summary_numbers") {
        return { data: legacyNumbers, error: null };
      }
      if (name === "daily_coach_insights") {
        return {
          data: {
            summary_date: "2026-11-27",
            day_basis: "business_day",
            completed_order_count: 82,
            completed_sales: 843.5,
            avg_order_value: 10.29,
            previous_day_count: 71,
            previous_day_sales: 720,
            last_week_count: 70,
            last_week_sales: 700,
            same_weekday_average: 80,
            same_weekday_average_sales: 958,
            same_weekday_trading_days: 4,
            cancelled_count: 0,
            contact_count: 2,
            marketable_count: 1,
            repeat_customer_orders: 2,
            new_customer_orders: 1,
            periods: [],
            location_insights: []
          },
          error: null
        };
      }
      return { data: { top_items: [], payment_breakdown: {} }, error: null };
    });
    const admin = { rpc } as unknown as SupabaseClient;

    const result = await computeDailyNumbers(admin, "restaurant-1", "2026-11-27");

    expect(result).toMatchObject({
      day_basis: "business_day",
      gross_revenue: 843.5,
      prev_sales: 720,
      last_week_sales: 700,
      dow_avg_sales: 958,
      dow_trading_days: 4
    });
  });

  it("uses the all-source total as sales and keeps billed-order sales apart", async () => {
    const rpc = vi.fn(async (name: string) => {
      if (name === "daily_summary_numbers") {
        return { data: legacyNumbers, error: null };
      }
      if (name === "daily_coach_insights") {
        return {
          data: {
            summary_date: "2026-12-15",
            day_basis: "business_day",
            completed_order_count: 51,
            completed_sales: 579,
            order_sales: 579,
            total_sales: "785.25",
            marketplace_sales: {
              total: 64,
              orders: 2,
              channels: [{ channel: "keeta", sales: 64, orders: 2 }],
              unconfirmed_channels: []
            },
            unbilled_sales: { total: 142.25, entries: 2, by_payment: { cash: 59.75 } },
            business_hours: {
              opened_at: "2026-12-15T07:14:43Z",
              closed_at: "2026-12-16T03:01:17Z",
              is_open: false,
              irregular: false,
              first_order_at: null,
              last_order_at: null
            },
            excluded_comparison_days: ["2026-11-17"],
            avg_order_value: 11.35,
            previous_day_count: 63,
            last_week_count: 40,
            same_weekday_average: 45,
            cancelled_count: 0,
            contact_count: 0,
            marketable_count: 0,
            repeat_customer_orders: 0,
            new_customer_orders: 0,
            periods: [],
            location_insights: []
          },
          error: null
        };
      }
      return { data: { top_items: [], payment_breakdown: {} }, error: null };
    });
    const admin = { rpc } as unknown as SupabaseClient;

    const result = await computeDailyNumbers(admin, "restaurant-1", "2026-12-15");

    expect(result.gross_revenue).toBe(785.25);
    expect(result.order_sales).toBe(579);
    expect(result.marketplace_sales?.total).toBe(64);
    expect(result.unbilled_sales?.total).toBe(142.25);
    expect(result.business_hours?.opened_at).toBe("2026-12-15T07:14:43Z");
    expect(result.excluded_comparison_days).toEqual(["2026-11-17"]);
  });
});
