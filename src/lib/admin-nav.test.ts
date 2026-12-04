import { describe, expect, it } from "vitest";
import { activeAdminNavHref, isPosSectionPath, navLockFlag, splitMobileNav } from "@/lib/admin-nav";

const ownerHrefs = [
  "/admin",
  "/admin/orders",
  "/admin/shifts",
  "/admin/riders",
  "/admin/menu",
  "/admin/customers",
  "/admin/chats",
  "/admin/jobs",
  "/admin/marketing",
  "/admin/reports",
  "/admin/finance",
  "/admin/feedback",
  "/admin/settings",
  "/admin/billing"
];

describe("activeAdminNavHref", () => {
  it("only marks Dashboard on the dashboard itself", () => {
    expect(activeAdminNavHref("/admin", ownerHrefs)).toBe("/admin");
    expect(activeAdminNavHref("/admin/orders", ownerHrefs)).toBe("/admin/orders");
  });

  it("keeps the section lit on nested pages", () => {
    expect(activeAdminNavHref("/admin/orders/new", ownerHrefs)).toBe("/admin/orders");
    expect(activeAdminNavHref("/admin/finance/paid-outs", ownerHrefs)).toBe("/admin/finance");
    expect(activeAdminNavHref("/admin/menu/import", ownerHrefs)).toBe("/admin/menu");
  });

  it("maps pages outside their section's path to the right item", () => {
    expect(activeAdminNavHref("/admin/campaigns/new", ownerHrefs)).toBe("/admin/marketing");
    expect(activeAdminNavHref("/admin/share", ownerHrefs)).toBe("/admin/menu");
    expect(activeAdminNavHref("/admin/integrations/whatsapp", ownerHrefs)).toBe("/admin/chats");
    expect(activeAdminNavHref("/admin/business-days/x/report", ownerHrefs)).toBe("/admin/shifts");
  });

  it("does not match on a shared prefix that is not a path segment", () => {
    expect(activeAdminNavHref("/admin/ordersx", ownerHrefs)).toBeNull();
  });

  it("returns null when the section is not in the visible nav", () => {
    expect(activeAdminNavHref("/admin/billing", ["/admin", "/admin/orders"])).toBeNull();
  });
});

describe("splitMobileNav", () => {
  const items = (hrefs: string[]) => hrefs.map((href) => ({ href }));

  it("shows everything when five or fewer sections fit", () => {
    const setup = items(["/admin", "/admin/orders", "/admin/menu", "/admin/settings"]);
    expect(splitMobileNav(setup)).toEqual({ primary: setup, secondary: [] });
  });

  it("keeps the busiest owner sections on the bar, in nav order", () => {
    const { primary, secondary } = splitMobileNav(items(ownerHrefs));
    expect(primary.map((item) => item.href)).toEqual([
      "/admin",
      "/admin/orders",
      "/admin/menu",
      "/admin/chats"
    ]);
    expect(secondary).toHaveLength(ownerHrefs.length - 4);
    expect(secondary.map((item) => item.href)).toContain("/admin/settings");
  });

  it("falls back to staff-visible sections when chats is hidden", () => {
    const staff = items([
      "/admin",
      "/admin/orders",
      "/admin/shifts",
      "/admin/riders",
      "/admin/menu",
      "/admin/finance"
    ]);
    const { primary, secondary } = splitMobileNav(staff);
    expect(primary.map((item) => item.href)).toEqual([
      "/admin",
      "/admin/orders",
      "/admin/shifts",
      "/admin/menu"
    ]);
    expect(secondary.map((item) => item.href)).toEqual(["/admin/riders", "/admin/finance"]);
  });
});

describe("plan locks (Eats Listing plan)", () => {
  const listing = { pos: false, chat_inbox: false, campaigns: false, finance: false };
  const starter = { pos: true, chat_inbox: false, campaigns: false, finance: false };

  it("locks the POS sections behind Starter and paid sections behind their flag", () => {
    expect(navLockFlag("/admin/shifts", listing)).toBe("pos");
    expect(navLockFlag("/admin/customers", listing)).toBe("pos");
    expect(navLockFlag("/admin/jobs", listing)).toBe("pos");
    expect(navLockFlag("/admin/chats", listing)).toBe("chat_inbox");
    expect(navLockFlag("/admin/marketing", listing)).toBe("campaigns");
    expect(navLockFlag("/admin/finance", listing)).toBe("finance");
  });

  it("keeps the Listing plan's own sections open", () => {
    for (const href of ["/admin/orders", "/admin/menu", "/admin/riders", "/admin/reports", "/admin/feedback", "/admin/settings", "/admin/billing"]) {
      expect(navLockFlag(href, listing)).toBeNull();
    }
  });

  it("never changes the menu of a plan with the POS, or of a tenant with no plan", () => {
    expect(navLockFlag("/admin/chats", starter)).toBeNull();
    expect(navLockFlag("/admin/shifts", starter)).toBeNull();
    expect(navLockFlag("/admin/shifts", null)).toBeNull();
  });

  it("treats counter orders and business days as POS paths", () => {
    expect(isPosSectionPath("/admin/orders/new")).toBe(true);
    expect(isPosSectionPath("/admin/business-days/abc/report")).toBe(true);
    expect(isPosSectionPath("/admin/orders")).toBe(false);
    expect(isPosSectionPath("/admin/orders/abc")).toBe(false);
  });

  it("keeps locked items out of the phone bottom bar", () => {
    const items = [
      { href: "/admin/orders" },
      { href: "/admin/shifts", locked: true },
      { href: "/admin/chats", locked: true },
      { href: "/admin/menu" },
      { href: "/admin/riders" },
      { href: "/admin/reports" },
      { href: "/admin/settings" }
    ];
    const { primary } = splitMobileNav(items);
    expect(primary.map((item) => item.href)).not.toContain("/admin/shifts");
    expect(primary.map((item) => item.href)).not.toContain("/admin/chats");
  });
});
