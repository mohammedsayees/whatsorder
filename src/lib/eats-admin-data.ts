import "server-only";

import {
  billingDateString,
  firstOfMonth,
  isUsageBilledPlan,
  lastOfMonth,
  usageFreeUntil,
  type Plan
} from "@/lib/billing";
import { countEatsBillableOrders, getTenantAccess } from "@/lib/billing-data";
import { normalizeCuisineTags, type EatsArea, type EatsCuisineTag } from "@/lib/eats";
import {
  EATS_ACCEPT_MINUTES,
  allChecksPass,
  autoPauseReason,
  evaluateEatsEligibility,
  isEatsListingStatus,
  missedOrderWindowStart,
  nextListingStatus,
  ownerCanResume,
  shouldAutoPause,
  type EatsCheck,
  type EatsListingStatus
} from "@/lib/eats-eligibility";
import { resolveDailySummaryPhones } from "@/lib/daily-summary/recipients";
import { sendOwnerMessage } from "@/lib/daily-summary/send";
import { getEatsAreas, revalidateEatsCaches } from "@/lib/eats-data";
import { haversineKm } from "@/lib/geo";
import { getSupabaseAdmin } from "@/lib/supabase";

export type EatsListingActor = "owner" | "system" | "super_admin";

export type EatsListingView = {
  status: EatsListingStatus;
  areaSlug: string | null;
  cuisineTags: EatsCuisineTag[];
  liveSince: string | null;
  pausedAt: string | null;
  pauseReason: string | null;
  /** False after too many automatic pauses: only support can resume. */
  ownerCanResume: boolean;
  checks: EatsCheck[];
  areas: EatsArea[];
};

type RestaurantListingRow = {
  id: string;
  slug: string;
  status: string | null;
  is_active: boolean | null;
  is_demo: boolean | null;
  delivery_enabled: boolean | null;
  latitude: number | null;
  longitude: number | null;
  delivery_radius_km: number | string | null;
  opening_hours_enabled: boolean | null;
  logo_url: string | null;
  cover_image_url: string | null;
  marketplace_status: string;
  marketplace_area_id: string | null;
  cuisine_tags: string[] | null;
  marketplace_live_since: string | null;
  marketplace_paused_at: string | null;
  marketplace_pause_reason: string | null;
};

const LISTING_COLUMNS =
  "id,slug,status,is_active,is_demo,delivery_enabled,latitude,longitude,delivery_radius_km,opening_hours_enabled,logo_url,cover_image_url,marketplace_status,marketplace_area_id,cuisine_tags,marketplace_live_since,marketplace_paused_at,marketplace_pause_reason";

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) {
    throw new Error("WhatsOrder Eats is unavailable.");
  }
  return admin;
}

async function loadRestaurant(restaurantId: string): Promise<RestaurantListingRow> {
  const { data, error } = await requireAdmin()
    .from("restaurants")
    .select(LISTING_COLUMNS)
    .eq("id", restaurantId)
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? "Restaurant not found");
  }
  return data as unknown as RestaurantListingRow;
}

async function loadAreaById(areaId: string | null): Promise<{ id: string; slug: string; centre_lat: number; centre_lng: number } | null> {
  if (!areaId) return null;
  const { data } = await requireAdmin()
    .from("eats_areas")
    .select("id,slug,centre_lat,centre_lng")
    .eq("id", areaId)
    .eq("is_active", true)
    .maybeSingle();
  return (data as { id: string; slug: string; centre_lat: number; centre_lng: number } | null) ?? null;
}

async function evaluate(restaurant: RestaurantListingRow) {
  const admin = requireAdmin();
  const [access, menuTotal, menuWithPhoto, riders, area] = await Promise.all([
    getTenantAccess(restaurant.id),
    admin
      .from("menu_items")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", restaurant.id)
      .eq("is_available", true),
    admin
      .from("menu_items")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", restaurant.id)
      .eq("is_available", true)
      .not("image_url", "is", null)
      .neq("image_url", ""),
    admin
      .from("delivery_riders")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", restaurant.id)
      .eq("is_active", true),
    loadAreaById(restaurant.marketplace_area_id)
  ]);

  const latitude = restaurant.latitude === null ? null : Number(restaurant.latitude);
  const longitude = restaurant.longitude === null ? null : Number(restaurant.longitude);
  const radius = restaurant.delivery_radius_km === null ? null : Number(restaurant.delivery_radius_km);
  const areaDistanceKm =
    area && latitude !== null && longitude !== null
      ? haversineKm(latitude, longitude, Number(area.centre_lat), Number(area.centre_lng))
      : null;

  const checks = evaluateEatsEligibility({
    isDemo: Boolean(restaurant.is_demo),
    isPublic:
      restaurant.is_active === true && ["live", "trial", "paid"].includes(restaurant.status ?? ""),
    planCode: access.plan_code,
    subscriptionStatus: access.status ?? null,
    deliveryEnabled: restaurant.delivery_enabled === true,
    latitude,
    longitude,
    deliveryRadiusKm: radius,
    openingHoursEnabled: restaurant.opening_hours_enabled === true,
    logoUrl: restaurant.logo_url,
    coverImageUrl: restaurant.cover_image_url,
    availableMenuItems: menuTotal.count ?? 0,
    availableMenuItemsWithPhoto: menuWithPhoto.count ?? 0,
    activeRiders: riders.count ?? 0,
    areaDistanceKm
  });

  return { checks, areaSlug: area?.slug ?? null };
}

async function applyStatus(
  restaurant: RestaurantListingRow,
  to: EatsListingStatus,
  actor: EatsListingActor,
  reason: string | null,
  extra: Record<string, unknown> = {}
) {
  const from = isEatsListingStatus(restaurant.marketplace_status) ? restaurant.marketplace_status : "off";
  const changes: Record<string, unknown> = { ...extra };
  if (to !== from) {
    changes.marketplace_status = to;
    if (to === "live" && !restaurant.marketplace_live_since) {
      changes.marketplace_live_since = new Date().toISOString();
    }
    if (from === "paused" && to !== "paused") {
      changes.marketplace_paused_at = null;
      changes.marketplace_pause_reason = null;
    }
  }
  if (Object.keys(changes).length === 0) {
    return from;
  }

  const admin = requireAdmin();
  const { error } = await admin.from("restaurants").update(changes).eq("id", restaurant.id);
  if (error) {
    throw new Error(error.message);
  }
  if (to !== from) {
    await admin.from("eats_listing_events").insert({
      restaurant_id: restaurant.id,
      from_status: from,
      to_status: to,
      reason: reason?.slice(0, 200) ?? null,
      actor
    });
  }
  revalidateEatsCaches();
  return to;
}

/**
 * Re-run the checks and move an opted-in listing between pending and live.
 * Safe to call often (admin page load, after settings changes, from a job).
 */
export async function refreshEatsListing(
  restaurantId: string,
  actor: EatsListingActor = "system"
): Promise<EatsListingStatus> {
  const restaurant = await loadRestaurant(restaurantId);
  const current = isEatsListingStatus(restaurant.marketplace_status) ? restaurant.marketplace_status : "off";
  const { checks } = await evaluate(restaurant);
  const next = nextListingStatus(current, allChecksPass(checks));
  if (next === current) return current;
  const failed = checks.filter((check) => !check.passed).map((check) => check.id).join(",");
  return applyStatus(restaurant, next, actor, next === "pending" ? `checks failed: ${failed}` : "all checks passed");
}

export async function getEatsListingView(restaurantId: string): Promise<EatsListingView> {
  await refreshEatsListing(restaurantId);
  const [restaurant, areas] = await Promise.all([loadRestaurant(restaurantId), getEatsAreas()]);
  const { checks, areaSlug } = await evaluate(restaurant);
  return {
    status: isEatsListingStatus(restaurant.marketplace_status) ? restaurant.marketplace_status : "off",
    areaSlug,
    cuisineTags: normalizeCuisineTags(restaurant.cuisine_tags ?? []),
    liveSince: restaurant.marketplace_live_since,
    pausedAt: restaurant.marketplace_paused_at,
    pauseReason: restaurant.marketplace_pause_reason,
    ownerCanResume: ownerCanResume(await countSystemPauses(restaurantId)),
    checks,
    areas
  };
}

/**
 * Owner saves the Eats panel: listed on/off, home area and cuisine tags.
 * Hidden listings (super admin) can't be changed here; a paused listing is
 * resumed by turning it on again.
 */
export async function saveEatsListing(
  restaurantId: string,
  input: { listed: boolean; areaSlug: string | null; cuisineTags: unknown[] }
): Promise<{ status: EatsListingStatus; error?: string }> {
  const restaurant = await loadRestaurant(restaurantId);
  const current = isEatsListingStatus(restaurant.marketplace_status) ? restaurant.marketplace_status : "off";
  if (current === "hidden") {
    return { status: current, error: "Your listing was hidden by WhatsOrder support. Contact us to restore it." };
  }

  if (current === "paused" && input.listed && !ownerCanResume(await countSystemPauses(restaurantId))) {
    return {
      status: current,
      error: "Your listing was paused automatically several times this month. Contact WhatsOrder support to resume it."
    };
  }

  let areaId: string | null = null;
  if (input.areaSlug) {
    const { data } = await requireAdmin()
      .from("eats_areas")
      .select("id")
      .eq("slug", input.areaSlug)
      .eq("is_active", true)
      .maybeSingle();
    if (!data) {
      return { status: current, error: "Choose one of the listed areas." };
    }
    areaId = (data as { id: string }).id;
  }

  const details = {
    marketplace_area_id: areaId,
    cuisine_tags: normalizeCuisineTags(input.cuisineTags)
  };

  if (!input.listed) {
    return { status: await applyStatus(restaurant, "off", "owner", "owner turned listing off", details) };
  }

  // Evaluate against the details being saved, then set pending/live.
  const updated = { ...restaurant, ...details, marketplace_status: current === "off" || current === "paused" ? "pending" : current };
  const { checks } = await evaluate(updated as RestaurantListingRow);
  const next = allChecksPass(checks) ? "live" : "pending";
  const reason =
    current === "paused" ? "owner resumed listing" : current === "off" ? "owner turned listing on" : "owner updated listing";
  return { status: await applyStatus(restaurant, next, "owner", reason, details) };
}

// ── auto-pause ────────────────────────────────────────────────────────────────

async function countSystemPauses(restaurantId: string): Promise<number> {
  const { count } = await requireAdmin()
    .from("eats_listing_events")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId)
    .eq("to_status", "paused")
    .eq("actor", "system")
    .gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString());
  return count ?? 0;
}

async function lastWentLiveAt(restaurantId: string): Promise<Date | null> {
  const { data } = await requireAdmin()
    .from("eats_listing_events")
    .select("created_at")
    .eq("restaurant_id", restaurantId)
    .eq("to_status", "live")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? new Date((data as { created_at: string }).created_at) : null;
}

async function notifyOwnerOfPause(restaurantId: string, reason: string) {
  try {
    const { data } = await requireAdmin()
      .from("restaurants")
      .select("name,owner_phone,daily_summary_phone,daily_summary_phones,phone_country_code")
      .eq("id", restaurantId)
      .single();
    if (!data) return;
    const restaurant = data as {
      name: string;
      owner_phone: string | null;
      daily_summary_phone: string | null;
      daily_summary_phones: unknown;
      phone_country_code: string | null;
    };
    const [phone] = resolveDailySummaryPhones(restaurant);
    await sendOwnerMessage(
      restaurantId,
      phone ?? null,
      `WhatsOrder Eats: ${restaurant.name} is paused because ${reason}. ` +
        "Accept new orders quickly, then resume your listing in Admin > Settings > WhatsOrder Eats.",
      restaurant.phone_country_code ?? undefined
    );
  } catch (error) {
    // The paused status and reason are shown in admin either way.
    console.error("WhatsOrder Eats pause alert failed", { restaurantId, error: String(error) });
  }
}

/**
 * Pause a live listing when too many Eats orders went unaccepted. Runs after
 * every new Eats order and from the daily job. Returns true when it paused.
 */
export async function checkEatsAutoPause(restaurantId: string): Promise<boolean> {
  const restaurant = await loadRestaurant(restaurantId);
  const status = isEatsListingStatus(restaurant.marketplace_status) ? restaurant.marketplace_status : "off";
  if (status !== "live") return false;

  const since = missedOrderWindowStart(new Date(), await lastWentLiveAt(restaurantId));
  const { data, error } = await requireAdmin().rpc("eats_missed_order_count", {
    target_restaurant_id: restaurantId,
    not_before: since.toISOString(),
    accept_minutes: EATS_ACCEPT_MINUTES
  });
  if (error) throw new Error(error.message);
  const missed = Number(data ?? 0);
  if (!shouldAutoPause(status, missed)) return false;

  const reason = autoPauseReason(missed);
  await applyStatus(restaurant, "paused", "system", reason, {
    marketplace_paused_at: new Date().toISOString(),
    marketplace_pause_reason: reason
  });
  await notifyOwnerOfPause(restaurantId, reason.charAt(0).toLowerCase() + reason.slice(1));
  return true;
}

/** Daily job: refresh every opted-in listing and apply auto-pause. */
export async function runEatsDailyMaintenance(): Promise<{ checked: number; changed: number; paused: number }> {
  const { data, error } = await requireAdmin()
    .from("restaurants")
    .select("id,marketplace_status")
    .in("marketplace_status", ["pending", "live"]);
  if (error) throw new Error(error.message);

  let changed = 0;
  let paused = 0;
  for (const row of (data ?? []) as { id: string; marketplace_status: string }[]) {
    try {
      const next = await refreshEatsListing(row.id, "system");
      if (next !== row.marketplace_status) changed += 1;
      if (next === "live" && (await checkEatsAutoPause(row.id))) paused += 1;
    } catch (failure) {
      console.error("WhatsOrder Eats maintenance failed for a restaurant", {
        restaurantId: row.id,
        error: String(failure)
      });
    }
  }
  return { checked: (data ?? []).length, changed, paused };
}

// ── super admin ───────────────────────────────────────────────────────────────

export type EatsSuperAdminAction = "hide" | "restore" | "resume";

/** Super-admin controls. Restore and resume go back through the checks. */
export async function superAdminUpdateListing(restaurantId: string, action: EatsSuperAdminAction) {
  const restaurant = await loadRestaurant(restaurantId);
  if (action === "hide") {
    await applyStatus(restaurant, "hidden", "super_admin", "hidden by WhatsOrder support");
    return;
  }
  const current = isEatsListingStatus(restaurant.marketplace_status) ? restaurant.marketplace_status : "off";
  if ((action === "restore" && current !== "hidden") || (action === "resume" && current !== "paused")) {
    return;
  }
  await applyStatus(
    restaurant,
    "pending",
    "super_admin",
    action === "restore" ? "restored by WhatsOrder support" : "resumed by WhatsOrder support"
  );
  await refreshEatsListing(restaurantId, "super_admin");
}

export type EatsSuperAdminRow = {
  id: string;
  name: string;
  slug: string;
  status: EatsListingStatus;
  areaSlug: string | null;
  liveSince: string | null;
  pauseReason: string | null;
};

export async function listEatsListingsForSuperAdmin(): Promise<EatsSuperAdminRow[]> {
  const admin = requireAdmin();
  const [{ data, error }, areas] = await Promise.all([
    admin
      .from("restaurants")
      .select("id,name,slug,marketplace_status,marketplace_area_id,marketplace_live_since,marketplace_pause_reason")
      .neq("marketplace_status", "off")
      .order("name"),
    admin.from("eats_areas").select("id,slug")
  ]);
  if (error) throw new Error(error.message);
  const areaSlugs = new Map(((areas.data ?? []) as { id: string; slug: string }[]).map((area) => [area.id, area.slug]));
  return ((data ?? []) as Record<string, string | null>[]).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    status: isEatsListingStatus(row.marketplace_status) ? row.marketplace_status : "off",
    areaSlug: row.marketplace_area_id ? areaSlugs.get(row.marketplace_area_id) ?? null : null,
    liveSince: row.marketplace_live_since,
    pauseReason: row.marketplace_pause_reason
  }));
}

export type EatsGateMetrics = {
  home_restaurants: number;
  live_restaurants: number;
  retention_eligible: number;
  retention_kept: number;
  eats_visits: number;
  eats_orders: number;
  new_customer_orders: number;
  eats_customers: number;
  reordering_customers: number;
  timed_orders: number;
  accepted_in_time: number;
};

export async function getEatsGateMetrics(areaSlug: string, from: Date, to: Date): Promise<EatsGateMetrics> {
  const { data, error } = await requireAdmin()
    .rpc("eats_gate_metrics", {
      target_area_slug: areaSlug,
      range_start: from.toISOString(),
      range_end: to.toISOString()
    })
    .single();
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as Record<string, unknown>;
  const n = (key: keyof EatsGateMetrics) => Number(row[key] ?? 0) || 0;
  return {
    home_restaurants: n("home_restaurants"),
    live_restaurants: n("live_restaurants"),
    retention_eligible: n("retention_eligible"),
    retention_kept: n("retention_kept"),
    eats_visits: n("eats_visits"),
    eats_orders: n("eats_orders"),
    new_customer_orders: n("new_customer_orders"),
    eats_customers: n("eats_customers"),
    reordering_customers: n("reordering_customers"),
    timed_orders: n("timed_orders"),
    accepted_in_time: n("accepted_in_time")
  };
}

export type EatsListingUsage = {
  planName: string;
  price: number;
  currency: string;
  minimumOrders: number;
  introFreeMonths: number;
  ordersThisMonth: number;
  monthStart: string;
  /** First UAE date a month can be billed; null until the listing first goes live. */
  freeUntil: string | null;
};

/**
 * This month's billable Eats orders for a restaurant on a usage plan (the
 * Eats Listing plan). Null on any other plan. Scoped to one restaurant.
 */
export async function getEatsListingUsage(restaurantId: string): Promise<EatsListingUsage | null> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    return null;
  }
  const { data: subscription, error } = await admin
    .from("subscriptions")
    .select("plan_id,status,plans(name,monthly_price,currency,usage_min_orders,intro_free_months)")
    .eq("restaurant_id", restaurantId)
    .neq("status", "cancelled")
    .maybeSingle();
  if (error || !subscription) {
    return null;
  }
  const plan = (subscription as unknown as {
    plans: Pick<Plan, "name" | "monthly_price" | "currency" | "usage_min_orders" | "intro_free_months"> | null;
  }).plans;
  if (!plan || !isUsageBilledPlan(plan)) {
    return null;
  }
  const todayStr = billingDateString();
  const monthStart = firstOfMonth(todayStr);
  const [orders, restaurant] = await Promise.all([
    countEatsBillableOrders(restaurantId, monthStart, lastOfMonth(todayStr), admin),
    admin.from("restaurants").select("marketplace_live_since").eq("id", restaurantId).maybeSingle()
  ]);
  const liveSince =
    (restaurant.data as { marketplace_live_since: string | null } | null)?.marketplace_live_since ?? null;
  return {
    planName: plan.name,
    price: Number(plan.monthly_price),
    currency: plan.currency,
    minimumOrders: Number(plan.usage_min_orders),
    introFreeMonths: Number(plan.intro_free_months ?? 0),
    ordersThisMonth: orders,
    monthStart,
    freeUntil: usageFreeUntil(liveSince, Number(plan.intro_free_months ?? 0))
  };
}
