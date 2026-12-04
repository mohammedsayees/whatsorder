// WhatsOrder Eats listing status and eligibility checks. Admin/server side
// only (kept out of src/lib/eats.ts so the public /eats bundle stays small).

// ── listing status ────────────────────────────────────────────────────────────

export const EATS_LISTING_STATUSES = ["off", "pending", "live", "paused", "hidden"] as const;
export type EatsListingStatus = (typeof EATS_LISTING_STATUSES)[number];

export function isEatsListingStatus(value: unknown): value is EatsListingStatus {
  return typeof value === "string" && (EATS_LISTING_STATUSES as readonly string[]).includes(value);
}

// ── eligibility ───────────────────────────────────────────────────────────────

export const EATS_MIN_MENU_ITEMS = 8;
export const EATS_MIN_PHOTO_SHARE = 0.25;
export const EATS_MIN_RADIUS_KM = 1;
export const EATS_MAX_RADIUS_KM = 15;

// Plans whose subscription may be listed. `listing` is added with the Listing
// plan (Phase 1, step 6); the check accepts it already.
const EATS_LISTABLE_PLANS = new Set(["listing", "starter", "growth", "pro", "multi_branch", "custom"]);
const EATS_LISTABLE_SUBSCRIPTION_STATUSES = new Set(["trialing", "active"]);

export type EatsEligibilityInput = {
  isDemo: boolean;
  isPublic: boolean;
  planCode: string | null;
  subscriptionStatus: string | null;
  deliveryEnabled: boolean;
  latitude: number | null;
  longitude: number | null;
  deliveryRadiusKm: number | null;
  openingHoursEnabled: boolean;
  logoUrl: string | null;
  coverImageUrl: string | null;
  availableMenuItems: number;
  availableMenuItemsWithPhoto: number;
  activeRiders: number;
  /** Distance from the restaurant to the chosen area's centre, null when no area. */
  areaDistanceKm: number | null;
};

export const EATS_CHECK_IDS = [
  "store_public",
  "subscription",
  "delivery",
  "location",
  "radius",
  "hours",
  "menu",
  "branding",
  "riders",
  "area"
] as const;

export type EatsCheckId = (typeof EATS_CHECK_IDS)[number];

export type EatsCheck = {
  id: EatsCheckId;
  passed: boolean;
  label: string;
  /** What to do when it fails; shown under the label. */
  fix: string;
  /** Admin page that fixes it. */
  href: string;
};

function finite(value: number | null): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Every check a restaurant must pass before its WhatsOrder Eats listing can go
 * live. Pure: the server action gathers the input and acts on the result.
 */
export function evaluateEatsEligibility(input: EatsEligibilityInput): EatsCheck[] {
  const hasLocation = finite(input.latitude) && finite(input.longitude);
  const radius = finite(input.deliveryRadiusKm) ? input.deliveryRadiusKm : null;
  const photoShare =
    input.availableMenuItems > 0
      ? input.availableMenuItemsWithPhoto / input.availableMenuItems
      : 0;

  return [
    {
      id: "store_public",
      passed: !input.isDemo && input.isPublic,
      label: "Live store (not a demo)",
      fix: "Finish setup and make your store live.",
      href: "/admin/setup"
    },
    {
      id: "subscription",
      passed:
        input.planCode !== null &&
        EATS_LISTABLE_PLANS.has(input.planCode) &&
        input.subscriptionStatus !== null &&
        EATS_LISTABLE_SUBSCRIPTION_STATUSES.has(input.subscriptionStatus),
      label: "Active WhatsOrder plan",
      fix: "Start or renew a plan.",
      href: "/admin/billing"
    },
    {
      id: "delivery",
      passed: input.deliveryEnabled,
      label: "Delivery switched on",
      fix: "Turn on delivery in your ordering settings.",
      href: "/admin/settings"
    },
    {
      id: "location",
      passed: hasLocation,
      label: "Store location pinned",
      fix: "Set your store's map location.",
      href: "/admin/settings"
    },
    {
      id: "radius",
      passed: radius !== null && radius >= EATS_MIN_RADIUS_KM && radius <= EATS_MAX_RADIUS_KM,
      label: `Delivery radius ${EATS_MIN_RADIUS_KM}–${EATS_MAX_RADIUS_KM} km`,
      fix: "Set how far you deliver.",
      href: "/admin/settings"
    },
    {
      id: "hours",
      passed: input.openingHoursEnabled,
      label: "Opening hours set",
      fix: "Turn on opening hours so customers see when you're open.",
      href: "/admin/settings"
    },
    {
      id: "menu",
      passed:
        input.availableMenuItems >= EATS_MIN_MENU_ITEMS && photoShare >= EATS_MIN_PHOTO_SHARE,
      label: `At least ${EATS_MIN_MENU_ITEMS} items, ${Math.round(EATS_MIN_PHOTO_SHARE * 100)}% with photos`,
      fix: `You have ${input.availableMenuItems} available items, ${input.availableMenuItemsWithPhoto} with photos.`,
      href: "/admin/menu"
    },
    {
      id: "branding",
      passed: Boolean(input.logoUrl?.trim()) && Boolean(input.coverImageUrl?.trim()),
      label: "Logo and cover photo",
      fix: "Upload a logo and a cover photo.",
      href: "/admin/settings"
    },
    {
      id: "riders",
      passed: input.activeRiders >= 1,
      label: "At least one active rider",
      fix: "Add the rider who delivers your orders.",
      href: "/admin/riders"
    },
    {
      id: "area",
      passed:
        input.areaDistanceKm !== null &&
        radius !== null &&
        input.areaDistanceKm <= radius,
      label: "Area inside your delivery radius",
      fix: "Pick your area, or widen your delivery radius to reach it.",
      href: "/admin/settings/eats"
    }
  ];
}

export function allChecksPass(checks: EatsCheck[]): boolean {
  return checks.every((check) => check.passed);
}

/**
 * Status after re-evaluating checks. Owner-off, super-admin-hidden and paused
 * listings are never moved by the checks; an opted-in listing goes live when
 * everything passes and back to pending when something breaks.
 */
export function nextListingStatus(
  current: EatsListingStatus,
  checksPass: boolean
): EatsListingStatus {
  if (current === "off" || current === "hidden" || current === "paused") {
    return current;
  }
  return checksPass ? "live" : "pending";
}

// ── auto-pause ────────────────────────────────────────────────────────────────

/** Eats orders not accepted within this many minutes count as missed. */
export const EATS_ACCEPT_MINUTES = 10;
/** Missed orders within the window that pause a live listing. */
export const EATS_MISSED_ORDERS_TO_PAUSE = 3;
export const EATS_MISSED_WINDOW_HOURS = 24;
/** From this many automatic pauses in 30 days, only a super admin can resume. */
export const EATS_PAUSES_BEFORE_SUPPORT = 3;

/**
 * Start of the missed-order window: the last 24 hours, but never before the
 * listing last went live, so a resumed listing starts with a clean slate.
 */
export function missedOrderWindowStart(now: Date, lastLiveAt: Date | null): Date {
  const dayAgo = new Date(now.getTime() - EATS_MISSED_WINDOW_HOURS * 3_600_000);
  return lastLiveAt && lastLiveAt > dayAgo ? lastLiveAt : dayAgo;
}

export function shouldAutoPause(status: EatsListingStatus, missedOrders: number): boolean {
  return status === "live" && missedOrders >= EATS_MISSED_ORDERS_TO_PAUSE;
}

/** Owner may resume a paused listing unless it was auto-paused too often. */
export function ownerCanResume(systemPausesLast30Days: number): boolean {
  return systemPausesLast30Days < EATS_PAUSES_BEFORE_SUPPORT;
}

export function autoPauseReason(missedOrders: number): string {
  return `${missedOrders} WhatsOrder Eats orders were not accepted within ${EATS_ACCEPT_MINUTES} minutes`;
}
