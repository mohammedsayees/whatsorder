import "server-only";

import { revalidateTag, unstable_cache } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { EatsArea, EatsListing } from "@/lib/eats";

// Area pages are shared public content: one cached read per area per minute,
// whatever the traffic. Listing changes revalidate the tags below.
export const EATS_CACHE_TTL_SECONDS = 60;
export const EATS_AREAS_TAG = "eats-areas";

export function eatsAreaTag(areaSlug: string) {
  return `eats-area:${areaSlug}`;
}

/** Call after any listing change so area pages refresh within seconds. */
export function revalidateEatsCaches() {
  revalidateTag(EATS_AREAS_TAG);
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

const fetchEatsAreas = unstable_cache(
  async (): Promise<EatsArea[]> => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return [];
    }
    const { data, error } = await supabase.rpc("get_eats_areas");
    if (error) {
      throw new Error(error.message);
    }
    return ((data ?? []) as EatsArea[]).map((area) => ({
      ...area,
      centre_lat: Number(area.centre_lat),
      centre_lng: Number(area.centre_lng)
    }));
  },
  ["eats-areas"],
  { revalidate: 3600, tags: [EATS_AREAS_TAG] }
);

export async function getEatsAreas(): Promise<EatsArea[]> {
  try {
    return await fetchEatsAreas();
  } catch (error) {
    console.error("Eats areas could not be read", error);
    return [];
  }
}

export async function getEatsArea(areaSlug: string): Promise<EatsArea | null> {
  const areas = await getEatsAreas();
  return areas.find((area) => area.slug === areaSlug) ?? null;
}

const fetchEatsAreaListings = (areaSlug: string) =>
  unstable_cache(
    async (): Promise<EatsListing[]> => {
      const supabase = getSupabaseAdmin();
      if (!supabase) {
        return [];
      }
      const { data, error } = await supabase.rpc("get_eats_area_listings", {
        target_area_slug: areaSlug
      });
      if (error) {
        throw new Error(error.message);
      }
      return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
        id: String(row.id),
        slug: String(row.slug),
        name: String(row.name),
        name_ar: (row.name_ar as string | null) ?? null,
        logo_url: (row.logo_url as string | null) ?? null,
        cover_image_url: (row.cover_image_url as string | null) ?? null,
        cuisine_tags: Array.isArray(row.cuisine_tags) ? (row.cuisine_tags as string[]) : [],
        delivery_fee: toNumber(row.delivery_fee),
        minimum_order_amount: toNumber(row.minimum_order_amount),
        accepting_orders: (row.accepting_orders as boolean | null) ?? null,
        opening_hours_enabled: (row.opening_hours_enabled as boolean | null) ?? null,
        opening_hours: row.opening_hours ?? null,
        time_zone: (row.time_zone as string | null) ?? null,
        latitude: Number(row.latitude),
        longitude: Number(row.longitude),
        distance_km: toNumber(row.distance_km) ?? 0,
        average_rating: toNumber(row.average_rating),
        rating_count: toNumber(row.rating_count) ?? 0
      }));
    },
    ["eats-area-listings", areaSlug],
    { revalidate: EATS_CACHE_TTL_SECONDS, tags: [EATS_AREAS_TAG, eatsAreaTag(areaSlug)] }
  )();

export async function getEatsAreaListings(areaSlug: string): Promise<EatsListing[]> {
  try {
    return await fetchEatsAreaListings(areaSlug);
  } catch (error) {
    console.error("Eats listings could not be read", error);
    return [];
  }
}
