// Pure helpers for the admin sidebar / bottom bar, kept out of the client
// component so they can be unit-tested.

// Pages that live under a different top-level href than their nav section.
const sectionAliases: { prefix: string; href: string }[] = [
  { prefix: "/admin/campaigns", href: "/admin/marketing" },
  { prefix: "/admin/share", href: "/admin/menu" },
  { prefix: "/admin/integrations", href: "/admin/chats" },
  { prefix: "/admin/business-days", href: "/admin/shifts" },
  { prefix: "/admin/upgrade", href: "/admin/billing" },
  { prefix: "/admin/setup", href: "/admin" }
];

function matchesPrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** The nav href that should show as current for this pathname, if any. */
export function activeAdminNavHref(pathname: string, hrefs: readonly string[]) {
  const alias = sectionAliases.find((entry) => matchesPrefix(pathname, entry.prefix));
  const target = alias ? alias.href : pathname;

  // Longest match wins; "/admin" itself only matches exactly so it does not
  // light up on every admin page.
  let best: string | null = null;
  for (const href of hrefs) {
    const hit = href === "/admin" ? target === "/admin" : matchesPrefix(target, href);
    if (hit && (!best || href.length > best.length)) {
      best = href;
    }
  }
  return best;
}

// Phone bottom bar: these sections stay on screen (in this priority order,
// shown in nav order); everything else goes behind "More".
const mobilePrimaryPriority = [
  "/admin",
  "/admin/orders",
  "/admin/menu",
  "/admin/chats",
  "/admin/shifts",
  "/admin/riders"
];
export const MOBILE_PRIMARY_LIMIT = 4;

export function splitMobileNav<T extends { href: string; locked?: boolean }>(items: readonly T[]) {
  // Five or fewer fit without a More button.
  if (items.length <= MOBILE_PRIMARY_LIMIT + 1) {
    return { primary: [...items], secondary: [] as T[] };
  }

  // Locked items (not in the plan) never take a bottom-bar slot.
  const open = items.filter((item) => !item.locked);
  const chosen = new Set(
    mobilePrimaryPriority
      .filter((href) => open.some((item) => item.href === href))
      .slice(0, MOBILE_PRIMARY_LIMIT)
  );
  for (const item of open) {
    if (chosen.size >= MOBILE_PRIMARY_LIMIT) break;
    chosen.add(item.href);
  }

  return {
    primary: items.filter((item) => chosen.has(item.href)),
    secondary: items.filter((item) => !chosen.has(item.href))
  };
}

// ---------------------------------------------------------------------------
// Plan locks. Only a plan without the POS (Eats Listing) sees locks; every
// other plan's menu is unchanged. A locked item stays in the menu with a lock
// and opens the upgrade page for the plan that includes it.
// ---------------------------------------------------------------------------
export type NavLockFlag = "pos" | "chat_inbox" | "campaigns" | "finance";

/** Sections that are part of the in-store POS (Starter and up). */
export const POS_SECTION_HREFS = [
  "/admin/orders/new",
  "/admin/shifts",
  "/admin/business-days",
  "/admin/customers",
  "/admin/jobs",
  "/admin/staff"
] as const;

const GROWTH_SECTION_FLAGS: Record<string, NavLockFlag> = {
  "/admin/chats": "chat_inbox",
  "/admin/marketing": "campaigns",
  "/admin/finance": "finance"
};

/** Whether a pathname belongs to the POS (a Listing-plan restaurant can't open it). */
export function isPosSectionPath(pathname: string): boolean {
  return POS_SECTION_HREFS.some((href) => matchesPrefix(pathname, href));
}

/**
 * The flag a nav item is locked behind for this plan, or null when it is open.
 * `features` null = no plan on record (an un-enrolled pilot): nothing locks.
 */
export function navLockFlag(
  href: string,
  features: { pos: boolean; chat_inbox: boolean; campaigns: boolean; finance: boolean } | null
): NavLockFlag | null {
  if (!features || features.pos) {
    return null;
  }
  if (isPosSectionPath(href)) {
    return "pos";
  }
  const growthFlag = GROWTH_SECTION_FLAGS[href];
  return growthFlag && !features[growthFlag] ? growthFlag : null;
}
