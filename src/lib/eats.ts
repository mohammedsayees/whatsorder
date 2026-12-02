// WhatsOrder Eats — Phase 1 (area directory). Pure, dependency-light helpers
// shared by the public /eats pages, the admin opt-in panel and their server
// actions. Keep this file free of server-only imports: the /eats client island
// imports the ranking and label helpers.

import { isRestaurantOpen } from "@/lib/opening-hours";

export type EatsLanguage = "en" | "ar";

/**
 * Same localStorage key as the storefront (customerLanguageStorageKey), so a
 * customer who chose Arabic on a store sees Arabic here too. Duplicated, not
 * imported, to keep the storefront translations out of the /eats bundle;
 * eats.test.ts checks the two stay equal.
 */
export const EATS_LANGUAGE_STORAGE_KEY = "whatsorder-language";

// Keep in sync with restaurants_cuisine_tags_check in
// supabase/migrations/20261220090000_eats_marketplace_phase1.sql.
export const EATS_CUISINE_TAGS = [
  "karak-tea",
  "coffee",
  "cafeteria",
  "breakfast",
  "bakery",
  "sandwiches",
  "shawarma",
  "grills",
  "arabic",
  "indian",
  "pakistani",
  "filipino",
  "chinese",
  "burgers",
  "pizza",
  "seafood",
  "healthy",
  "juices",
  "desserts"
] as const;

export type EatsCuisineTag = (typeof EATS_CUISINE_TAGS)[number];

export const EATS_MAX_CUISINE_TAGS = 3;

export const EATS_CUISINE_LABELS: Record<EatsCuisineTag, { en: string; ar: string }> = {
  "karak-tea": { en: "Karak & tea", ar: "كرك وشاي" },
  coffee: { en: "Coffee", ar: "قهوة" },
  cafeteria: { en: "Cafeteria", ar: "كافتيريا" },
  breakfast: { en: "Breakfast", ar: "فطور" },
  bakery: { en: "Bakery", ar: "مخبوزات" },
  sandwiches: { en: "Sandwiches", ar: "سندويشات" },
  shawarma: { en: "Shawarma", ar: "شاورما" },
  grills: { en: "Grills", ar: "مشاوي" },
  arabic: { en: "Arabic", ar: "عربي" },
  indian: { en: "Indian", ar: "هندي" },
  pakistani: { en: "Pakistani", ar: "باكستاني" },
  filipino: { en: "Filipino", ar: "فلبيني" },
  chinese: { en: "Chinese", ar: "صيني" },
  burgers: { en: "Burgers", ar: "برجر" },
  pizza: { en: "Pizza", ar: "بيتزا" },
  seafood: { en: "Seafood", ar: "مأكولات بحرية" },
  healthy: { en: "Healthy", ar: "صحي" },
  juices: { en: "Juices", ar: "عصائر" },
  desserts: { en: "Desserts", ar: "حلويات" }
};

export function isEatsCuisineTag(value: unknown): value is EatsCuisineTag {
  return typeof value === "string" && (EATS_CUISINE_TAGS as readonly string[]).includes(value);
}

/** Valid, de-duplicated tags in the fixed order, at most 3. */
export function normalizeCuisineTags(values: unknown[]): EatsCuisineTag[] {
  const chosen = new Set(values.filter(isEatsCuisineTag));
  return EATS_CUISINE_TAGS.filter((tag) => chosen.has(tag)).slice(0, EATS_MAX_CUISINE_TAGS);
}

// ── attribution ───────────────────────────────────────────────────────────────

/** `?src=` token stamped on Eats card links: `eats-<area slug>`, ≤ 64 chars. */
export function eatsAttributionSource(areaSlug: string): string {
  return `eats-${areaSlug}`.slice(0, 64);
}

export function isEatsAttributionSource(source: string | null | undefined): boolean {
  return typeof source === "string" && source.startsWith("eats-");
}

// ── listings on the area page ─────────────────────────────────────────────────

export type EatsArea = {
  slug: string;
  name: string;
  name_ar: string | null;
  city: string;
  city_ar: string | null;
  centre_lat: number;
  centre_lng: number;
};

export type EatsListing = {
  id: string;
  slug: string;
  name: string;
  name_ar: string | null;
  logo_url: string | null;
  cover_image_url: string | null;
  cuisine_tags: string[];
  delivery_fee: number | null;
  minimum_order_amount: number | null;
  accepting_orders: boolean | null;
  opening_hours_enabled: boolean | null;
  opening_hours: unknown;
  time_zone: string | null;
  latitude: number;
  longitude: number;
  distance_km: number;
  average_rating: number | null;
  rating_count: number;
};

export function isListingOpen(listing: EatsListing, now: Date = new Date()): boolean {
  if (listing.accepting_orders === false) {
    return false;
  }
  return isRestaurantOpen(
    listing.opening_hours_enabled,
    listing.opening_hours,
    now,
    listing.time_zone ?? undefined
  );
}

/** Small, stable per-day number so equal listings don't always sit in the same order. */
function dailyShuffleKey(id: string, day: string): number {
  let hash = 2166136261;
  for (const char of `${day}:${id}`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Open first, then nearest (to the customer when `distanceOf` is given, else to
 * the area centre), then highest rating, then a daily shuffle. No paid ranking.
 */
export function rankListings(
  listings: EatsListing[],
  {
    now = new Date(),
    distanceOf
  }: { now?: Date; distanceOf?: (listing: EatsListing) => number } = {}
): EatsListing[] {
  const day = now.toISOString().slice(0, 10);
  const decorated = listings.map((listing) => ({
    listing,
    open: isListingOpen(listing, now),
    // Round to 100 m so tiny differences don't override rating.
    distance: Math.round((distanceOf ? distanceOf(listing) : Number(listing.distance_km)) * 10),
    rating: listing.average_rating ?? 0,
    shuffle: dailyShuffleKey(listing.id, day)
  }));

  decorated.sort(
    (a, b) =>
      Number(b.open) - Number(a.open) ||
      a.distance - b.distance ||
      b.rating - a.rating ||
      a.shuffle - b.shuffle
  );

  return decorated.map((entry) => entry.listing);
}

export function areaName(area: Pick<EatsArea, "name" | "name_ar">, language: EatsLanguage): string {
  return language === "ar" && area.name_ar ? area.name_ar : area.name;
}

export function listingName(listing: Pick<EatsListing, "name" | "name_ar">, language: EatsLanguage): string {
  return language === "ar" && listing.name_ar ? listing.name_ar : listing.name;
}

export function cuisineLabel(tag: string, language: EatsLanguage): string | null {
  return isEatsCuisineTag(tag) ? EATS_CUISINE_LABELS[tag][language] : null;
}
