import "server-only";

import { getTenantAccess } from "@/lib/billing-data";
import { normalizeCuisineTags, type EatsArea, type EatsCuisineTag } from "@/lib/eats";
import {
  allChecksPass,
  evaluateEatsEligibility,
  isEatsListingStatus,
  nextListingStatus,
  type EatsCheck,
  type EatsListingStatus
} from "@/lib/eats-eligibility";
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
