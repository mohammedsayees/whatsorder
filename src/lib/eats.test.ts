import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  EATS_CUISINE_TAGS,
  EATS_LANGUAGE_STORAGE_KEY,
  eatsAttributionSource,
  isEatsAttributionSource,
  isListingOpen,
  normalizeCuisineTags,
  rankListings,
  type EatsListing
} from "@/lib/eats";
import {
  allChecksPass,
  evaluateEatsEligibility,
  nextListingStatus,
  type EatsEligibilityInput
} from "@/lib/eats-eligibility";
import { sanitizeAttributionSource } from "@/lib/attribution";
import { customerLanguageStorageKey } from "@/lib/customer-i18n";

const eligible: EatsEligibilityInput = {
  isDemo: false,
  isPublic: true,
  planCode: "pro",
  subscriptionStatus: "active",
  deliveryEnabled: true,
  latitude: 25.386188,
  longitude: 55.506188,
  deliveryRadiusKm: 5,
  openingHoursEnabled: true,
  logoUrl: "https://example.com/logo.png",
  coverImageUrl: "https://example.com/cover.png",
  availableMenuItems: 8,
  availableMenuItemsWithPhoto: 4,
  activeRiders: 1,
  areaDistanceKm: 0
};

function failedIds(input: Partial<EatsEligibilityInput>) {
  return evaluateEatsEligibility({ ...eligible, ...input })
    .filter((check) => !check.passed)
    .map((check) => check.id);
}

describe("evaluateEatsEligibility", () => {
  it("passes a restaurant that meets every rule", () => {
    expect(allChecksPass(evaluateEatsEligibility(eligible))).toBe(true);
  });

  it.each([
    [{ isDemo: true }, "store_public"],
    [{ isPublic: false }, "store_public"],
    [{ planCode: null }, "subscription"],
    [{ planCode: "trial" }, "subscription"],
    [{ subscriptionStatus: "suspended" }, "subscription"],
    [{ deliveryEnabled: false }, "delivery"],
    [{ latitude: null }, "location"],
    [{ deliveryRadiusKm: 0.5 }, "radius"],
    [{ deliveryRadiusKm: 20 }, "radius"],
    [{ openingHoursEnabled: false }, "hours"],
    [{ availableMenuItems: 7, availableMenuItemsWithPhoto: 7 }, "menu"],
    [{ availableMenuItems: 10, availableMenuItemsWithPhoto: 2 }, "menu"],
    [{ coverImageUrl: " " }, "branding"],
    [{ activeRiders: 0 }, "riders"],
    [{ areaDistanceKm: null }, "area"],
    [{ areaDistanceKm: 5.1 }, "area"]
  ] as const)("fails %o on %s", (input, id) => {
    expect(failedIds(input)).toContain(id);
  });

  it("passes a menu with a quarter of its items photographed", () => {
    expect(failedIds({ availableMenuItems: 193, availableMenuItemsWithPhoto: 49 })).not.toContain("menu");
    expect(failedIds({ availableMenuItems: 193, availableMenuItemsWithPhoto: 48 })).toContain("menu");
  });

  it("names how many items and photos the menu has", () => {
    const menu = evaluateEatsEligibility({
      ...eligible,
      availableMenuItems: 3,
      availableMenuItemsWithPhoto: 1
    }).find((check) => check.id === "menu");
    expect(menu?.fix).toContain("3 available items, 1 with photos");
  });
});

describe("nextListingStatus", () => {
  it("moves opted-in listings between pending and live", () => {
    expect(nextListingStatus("pending", true)).toBe("live");
    expect(nextListingStatus("live", false)).toBe("pending");
  });

  it("never moves off, paused or hidden listings", () => {
    for (const status of ["off", "paused", "hidden"] as const) {
      expect(nextListingStatus(status, true)).toBe(status);
      expect(nextListingStatus(status, false)).toBe(status);
    }
  });
});

describe("cuisine tags", () => {
  it("keeps valid tags, in list order, max 3", () => {
    expect(normalizeCuisineTags(["pizza", "nope", "coffee", "pizza", "karak-tea", "burgers"])).toEqual([
      "karak-tea",
      "coffee",
      "burgers"
    ]);
  });

  it("matches the database constraint", () => {
    const migration = readFileSync(
      join(process.cwd(), "supabase/migrations/20261220090000_eats_marketplace_phase1.sql"),
      "utf8"
    );
    for (const tag of EATS_CUISINE_TAGS) {
      expect(migration).toContain(`'${tag}'`);
    }
  });
});

describe("language", () => {
  it("shares the storefront's saved language", () => {
    expect(EATS_LANGUAGE_STORAGE_KEY).toBe(customerLanguageStorageKey);
  });

  it("keeps storefront translations and admin checks out of the public bundle", () => {
    for (const file of [
      "src/lib/eats.ts",
      "src/components/eats/EatsAreaListings.tsx",
      "src/components/eats/EatsAreaPicker.tsx"
    ]) {
      const source = readFileSync(join(process.cwd(), file), "utf8");
      expect(source).not.toMatch(/@\/lib\/(customer-i18n|eats-eligibility|eats-admin-data|supabase)"/);
      expect(source).not.toMatch(/@\/components\/(admin|customer)\//);
    }
  });
});

describe("attribution", () => {
  it("builds a source the checkout accepts", () => {
    const source = eatsAttributionSource("ajman-al-rawda-3");
    expect(source).toBe("eats-ajman-al-rawda-3");
    expect(sanitizeAttributionSource(source)).toBe(source);
    expect(isEatsAttributionSource(source)).toBe(true);
    expect(isEatsAttributionSource("share-qr")).toBe(false);
  });
});

function listing(overrides: Partial<EatsListing>): EatsListing {
  return {
    id: "id",
    slug: "slug",
    name: "Name",
    name_ar: null,
    logo_url: null,
    cover_image_url: null,
    cuisine_tags: [],
    delivery_fee: 0,
    minimum_order_amount: 0,
    accepting_orders: true,
    opening_hours_enabled: false,
    opening_hours: null,
    time_zone: "Asia/Dubai",
    latitude: 25.38,
    longitude: 55.5,
    distance_km: 1,
    average_rating: null,
    rating_count: 0,
    ...overrides
  };
}

describe("rankListings", () => {
  const now = new Date("2026-12-02T10:00:00Z");

  it("puts open restaurants first, then nearest, then best rated", () => {
    const ranked = rankListings(
      [
        listing({ id: "closed-near", distance_km: 0.2, accepting_orders: false }),
        listing({ id: "far", distance_km: 3 }),
        listing({ id: "near-low", distance_km: 1, average_rating: 3 }),
        listing({ id: "near-high", distance_km: 1, average_rating: 4.8 })
      ],
      { now }
    );
    expect(ranked.map((entry) => entry.id)).toEqual(["near-high", "near-low", "far", "closed-near"]);
  });

  it("uses the customer's distance when given", () => {
    const ranked = rankListings(
      [listing({ id: "a", distance_km: 1 }), listing({ id: "b", distance_km: 2 })],
      { now, distanceOf: (entry) => (entry.id === "a" ? 4 : 0.5) }
    );
    expect(ranked.map((entry) => entry.id)).toEqual(["b", "a"]);
  });

  it("orders exact ties the same way all day", () => {
    const entries = ["a", "b", "c", "d"].map((id) => listing({ id }));
    const morning = rankListings(entries, { now: new Date("2026-12-02T05:00:00Z") });
    const evening = rankListings([...entries].reverse(), { now: new Date("2026-12-02T20:00:00Z") });
    expect(evening.map((entry) => entry.id)).toEqual(morning.map((entry) => entry.id));
  });

  it("treats accepting_orders = false as closed even inside hours", () => {
    expect(isListingOpen(listing({ accepting_orders: false }), now)).toBe(false);
    expect(isListingOpen(listing({}), now)).toBe(true);
  });
});

describe("auto-pause rules", () => {
  it("pauses a live listing at 3 missed orders only", async () => {
    const { shouldAutoPause } = await import("@/lib/eats-eligibility");
    expect(shouldAutoPause("live", 2)).toBe(false);
    expect(shouldAutoPause("live", 3)).toBe(true);
    expect(shouldAutoPause("pending", 5)).toBe(false);
    expect(shouldAutoPause("paused", 5)).toBe(false);
  });

  it("starts the window at the later of 24 hours ago and the last go-live", async () => {
    const { missedOrderWindowStart } = await import("@/lib/eats-eligibility");
    const now = new Date("2026-12-02T12:00:00Z");
    expect(missedOrderWindowStart(now, null).toISOString()).toBe("2026-12-01T12:00:00.000Z");
    expect(missedOrderWindowStart(now, new Date("2026-11-20T00:00:00Z")).toISOString()).toBe(
      "2026-12-01T12:00:00.000Z"
    );
    expect(missedOrderWindowStart(now, new Date("2026-12-02T09:00:00Z")).toISOString()).toBe(
      "2026-12-02T09:00:00.000Z"
    );
  });

  it("sends the third auto-pause in 30 days to support", async () => {
    const { ownerCanResume } = await import("@/lib/eats-eligibility");
    expect(ownerCanResume(2)).toBe(true);
    expect(ownerCanResume(3)).toBe(false);
  });
});
