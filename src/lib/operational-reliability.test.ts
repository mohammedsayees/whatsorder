import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

describe("restaurant operational reliability boundaries", () => {
  it("prints independently of audit telemetry persistence", () => {
    const printActions = source("src/components/admin/OrderPrintActions.tsx");
    const printFunction = printActions.slice(printActions.indexOf("function print("));
    const printSchedule = printFunction.indexOf("window.setTimeout(() =>");
    const trackingCall = printFunction.indexOf("void recordOrderPrintEventsAction(");

    expect(printSchedule).toBeGreaterThan(-1);
    expect(trackingCall).toBeGreaterThan(printSchedule);
    expect(printActions).toContain(
      'setPrintError("The print opened, but tracking could not be saved.")'
    );
  });

  it("keeps browser storage failures from crashing cart hydration and writes", () => {
    const cartProvider = source("src/components/customer/CartProvider.tsx");

    expect(cartProvider).toContain("parseAndValidateCart(saved)");
    expect(cartProvider).toContain("window.localStorage.removeItem(storageKey)");
    expect(cartProvider).toContain("setIsReady(true)");
    expect(cartProvider).toContain('window.addEventListener("storage", handleStorage)');
  });

  it("keeps the shared customer menu edge-cacheable and defers personalization", () => {
    const page = source("src/app/r/[restaurantSlug]/page.tsx");
    const menu = source("src/components/customer/RestaurantMenu.tsx");
    const contextRoute = source("src/app/api/customer/context/route.ts");

    expect(page).toContain('export const dynamic = "force-static"');
    expect(page).toContain("export const revalidate = 300");
    expect(page).not.toContain("loadCustomerContext");
    expect(page).not.toContain("searchParams");
    expect(menu).toContain('scope: "menu"');
    expect(menu).toContain("new URLSearchParams(window.location.search)");
    expect(contextRoute).toContain('"Cache-Control": "private, no-store"');
  });

  it("serializes only the public feedback DTO", () => {
    const feedback = source("src/lib/feedback.ts");
    const types = source("src/lib/types.ts");

    expect(feedback).toContain(
      '.select("id,rating,comment,customer_display_name")'
    );
    expect(types).toContain("export type PublicCustomerFeedback = Pick<");
    expect(types).toContain("reviews: PublicCustomerFeedback[]");
  });

  it("polls for new orders within the 15-second fallback window when realtime is down", () => {
    const alerts = source("src/components/admin/NewOrderAlerts.tsx");

    expect(alerts).toContain("const reconcileIntervalFallbackMs = 15_000");
    const refreshEffect = alerts.slice(
      alerts.indexOf("const initialRefreshTimer"),
      alerts.indexOf("const handleWake")
    );
    expect(refreshEffect).toContain(
      'connectionState === "live" ? reconcileIntervalLiveMs : reconcileIntervalFallbackMs'
    );
  });

  it("stops alert reconciliation from polling aggressively while realtime is live", () => {
    const alerts = source("src/components/admin/NewOrderAlerts.tsx");

    expect(alerts).toContain("const reconcileIntervalLiveMs = 5 * 60 * 1_000");
    // Hidden tabs must not reconcile; the wake handler catches up on focus.
    expect(alerts).toContain('if (document.visibilityState === "hidden")');
    expect(alerts).toContain(
      'document.addEventListener("visibilitychange", handleWake)'
    );
    // The repeat-alert nag loop may only call the server while orders are pending.
    expect(alerts).toContain(
      "if (!repeatEnabled || !soundEnabled || newOrderCount === 0)"
    );
  });

  it("requires confirmation before destructive menu actions", () => {
    const menu = source("src/components/admin/MenuManager.tsx");
    const offers = source("src/components/admin/OffersManager.tsx");
    const options = source("src/components/admin/OptionGroupsManager.tsx");

    expect(menu).toContain("window.confirm");
    expect(offers).toContain("window.confirm");
    expect(options).toContain("window.confirm(`Delete");
  });

  it("revokes authenticated sessions before clearing logout cookies", () => {
    const restaurantLogin = source("src/app/admin-login/actions.ts");
    const superAdmin = source("src/app/super-admin/actions.ts");

    const logoutStart = restaurantLogin.indexOf("logoutRestaurantAdminAction");
    expect(restaurantLogin.indexOf("await revokeCurrentAuthSession()", logoutStart)).toBeLessThan(
      restaurantLogin.indexOf("await clearAuthCookies()", logoutStart)
    );
    expect(superAdmin).toContain("await revokeCurrentAuthSession()");
  });

  it("does not create public storage buckets from request-time actions", () => {
    expect(source("src/app/actions.ts")).not.toContain("storage.createBucket");
    expect(source("src/app/admin/menu/ai-image/actions.ts")).not.toContain(
      "storage.createBucket"
    );
  });

  it("sets baseline browser security headers", () => {
    const config = source("next.config.ts");

    expect(config).toContain("Content-Security-Policy");
    expect(config).toContain("frame-ancestors 'none'");
    expect(config).toContain("X-Content-Type-Options");
    expect(config).toContain("Permissions-Policy");
    expect(config).not.toContain('hostname: "**.supabase.co"');
  });

  it("keeps post-claim setup writes owner-only and scoped to the session's restaurant", () => {
    const actions = source("src/app/admin/setup/actions.ts");
    expect(actions).toContain('const SETUP_ROLES = ["owner", "restaurant_admin"] as const;');
    expect(actions).toContain("requireRestaurantRole([...SETUP_ROLES])");
    expect(actions).toContain('.eq("id", restaurant.id)');
    expect(actions).not.toContain("formData.get(\"restaurant_id\")");
  });

  it("tags owners' guided test orders and leaves them out of order-source reports", () => {
    const checkout = source("src/app/r/[restaurantSlug]/checkout/actions.ts");
    expect(checkout).toContain("const attributionSource = onboardingTest\n    ? ONBOARDING_TEST_SOURCE");
    // A customer link can't hide an order by claiming the test tag.
    expect(checkout).toContain("linkSource === ONBOARDING_TEST_SOURCE\n      ? null");
    expect(source("src/lib/store-order-sources.ts")).toContain(
      ".filter((source) => source !== ONBOARDING_TEST_SOURCE)"
    );
  });

  it("keeps the dashboard's new-order strip on the header's live count", () => {
    expect(source("src/components/admin/NewOrderAlerts.tsx")).toContain(
      "publishNewOrderCount(newOrderCount)"
    );
    expect(source("src/components/admin/DashboardAttentionStrip.tsx")).toContain(
      "const newOrders = liveNewOrders ?? serverNewOrders;"
    );
  });

  it("lets a restaurant be deleted without the finance audit trigger blocking the cascade", () => {
    const migration = source("supabase/migrations/20261216090000_finance_audit_allow_restaurant_delete.sql");
    expect(migration).toContain("create or replace function public.capture_finance_audit_event()");
    expect(migration).toContain(
      "if tg_op = 'DELETE' and not exists (\n    select 1 from public.restaurants\n    where id = (target_row->>'restaurant_id')::uuid\n  ) then\n    return old;"
    );
    // Everything else is still audited.
    expect(migration).toContain("insert into public.finance_audit_events (");
  });

  it("serves the PDF menu worker from our own origin, which the CSP allows", () => {
    // A worker loaded from a CDN is blocked by script-src 'self', which broke
    // every PDF menu upload in production.
    const loader = source("src/lib/pdfjs.ts");
    expect(loader).toContain('new URL(\n    "pdfjs-dist/build/pdf.worker.min.mjs",\n    import.meta.url');
    for (const path of ["src/components/try/InstantDemoBuilder.tsx", "src/components/admin/MenuImport.tsx"]) {
      const file = source(path);
      expect(file).toContain("loadPdfjs()");
      expect(file).not.toContain("workerSrc");
    }
    expect(source("next.config.ts")).not.toContain("unpkg.com");
  });

  it("fails closed when production order throttling is unavailable", () => {
    const actions = source("src/app/r/[restaurantSlug]/checkout/actions.ts");
    const limiter = actions.slice(
      actions.indexOf("async function checkOrderRateLimit"),
      actions.indexOf("export async function createOrderAction")
    );

    expect(limiter).toContain('process.env.NODE_ENV === "production" ? "unavailable"');
    expect(actions).toContain('if (rateLimit === "unavailable")');
    expect(actions).not.toContain("rate-limit check failed open");
  });

  it("keeps the edge-cached customer menu out of per-order revalidation", () => {
    const actions = source("src/app/r/[restaurantSlug]/checkout/actions.ts");
    const createOrder = actions.slice(actions.indexOf("export async function createOrderAction"));
    expect(createOrder).toContain('revalidatePath("/admin/orders")');
    expect(createOrder).not.toMatch(/revalidatePath\(`\/r\//);
    expect(source("src/app/r/[restaurantSlug]/page.tsx")).toContain('export const dynamic = "force-static"');
  });

  it("requires 12-character passwords on both invite setup boundaries", () => {
    expect(source("src/app/auth/invite/actions.ts")).toContain("password.length < 12");
    expect(source("src/app/auth/setup-password/page.tsx").match(/minLength=\{12\}/g)).toHaveLength(2);
  });

  it("blocks shift closure at both the UI and transactional RPC boundaries", () => {
    const migration = source(
      "supabase/migrations/20260714120000_prevent_shift_close_with_active_orders.sql"
    );
    const shiftData = source("src/lib/shift-data.ts");
    const shiftForm = source("src/components/admin/ShiftForms.tsx");

    expect(migration).toContain("Cannot close shift while active orders remain");
    expect(migration).toContain("restaurant_id = target_restaurant_id");
    expect(migration).toContain("'Ready to Serve'");
    expect(migration).toContain("'Out for Delivery'");
    expect(shiftData).toContain('.in("status", [...activeOrderStatuses])');
    expect(shiftForm).toContain("activeOrderCount > 0");
  });

  it("creates shift reports atomically and keeps correction history", () => {
    const migration = source(
      "supabase/migrations/20260715130000_shift_close_reconciliation_reports.sql"
    );
    const action = source("src/app/admin/shifts/actions.ts");
    const reportData = source("src/lib/shift-data.ts");

    expect(migration).toContain("create or replace function public.close_restaurant_shift_v2");
    expect(migration).toContain("insert into public.shift_close_reports");
    expect(migration).toContain("Cannot close shift while active orders remain");
    expect(migration).toContain("constraint shift_close_reports_shift_tenant_fkey");
    expect(migration).toContain("Only restaurant management can correct a closed shift report");
    // v4 adds the blind-count check and then runs v3, which writes the report.
    expect(action).toContain('supabase.rpc("close_restaurant_shift_v5"');
    expect(source("supabase/migrations/20261121120000_blind_cash_count.sql"))
      .toContain("return public.close_restaurant_shift_v3(");
    expect(action).toContain("session.restaurantId");
    expect(reportData).toContain('.eq("restaurant_id", session.restaurantId)');
  });

  it("keeps other income and business-day closure tenant-scoped and service-role-only", () => {
    const migration = source(
      "supabase/migrations/20260722120000_other_income_business_days.sql"
    );
    const actions = source("src/app/admin/shifts/actions.ts");

    expect(migration).toContain("alter table public.business_days enable row level security");
    expect(migration).toContain("alter table public.shift_other_income_entries enable row level security");
    expect(migration).toContain("revoke all on table public.shift_other_income_entries from anon, authenticated");
    expect(migration).toContain("grant execute on function public.add_shift_other_income");
    expect(migration).toContain("to service_role");
    expect(migration).toContain("business_day_id, restaurant_id");
    expect(migration).toContain("and restaurant_id = target_restaurant_id");
    expect(migration).toContain("Close every shift before closing the business day");
    expect(migration).toContain("and shift_id is null and created_at >= target_day.opened_at");
    expect(actions).toContain('supabase.rpc("add_shift_other_income"');
    expect(actions).toContain('supabase.rpc("close_business_day"');
    expect(actions).toContain("session.restaurantId");
  });

  it("adds items through a tenant-scoped, idempotent online staff workflow", () => {
    const action = source("src/app/admin/orders/actions.ts");
    const entry = source("src/components/admin/StaffOrderEntry.tsx");
    const list = source("src/components/admin/OrderList.tsx");
    const route = source("src/app/admin/orders/[id]/add-items/page.tsx");

    expect(action).toContain('eq("restaurant_id", session.restaurantId)');
    expect(action).toContain('supabase.rpc("add_items_to_restaurant_order"');
    expect(action).toContain("verifyCombinedOfferLimits");
    expect(entry).toContain("additionAttemptIdRef.current ?? crypto.randomUUID()");
    expect(entry).toContain("Retry this unchanged ticket when online");
    expect(entry).not.toContain("enqueue(addItemsToOrderAction");
    expect(list).toContain("Add items");
    expect(route).toContain("getOrderForAdmin(session.restaurantId, id)");
  });

  it("keeps the staff order queue compact and action-focused", () => {
    const page = source("src/app/admin/orders/page.tsx");
    const list = source("src/components/admin/OrderList.tsx");
    const actions = source("src/components/admin/OrderStatusActions.tsx");

    expect(page).toContain('placeholder="Order #, customer or phone"');
    expect(page).toContain('{ label: "Preparing", value: "preparing" }');
    // Only the live queue shows a count; lifetime completed/cancelled totals are noise.
    expect(page).toContain("ordersPage.statusCounts.active");
    expect(page).toContain('{ label: "Active", value: "active" }');
    expect(page).toContain('name="fulfilment"');
    expect(page).toContain('name="sort"');
    expect(list).not.toContain("Order details");
    expect(list).toContain("More");
    expect(list).toContain("urgent={timing.tone === \"red\"}");
    expect(actions).toContain("Complete & collect payment");
    expect(list).toContain("showCancel={false}");
  });

  it("keeps the staff order route in a focused POS workspace", () => {
    const shell = source("src/components/admin/AdminShell.tsx");
    const frame = source("src/components/admin/AdminShellFrame.tsx");
    const entry = source("src/components/admin/StaffOrderEntry.tsx");

    expect(shell).toContain("<AdminShellFrame");
    expect(frame).toContain('import { usePathname } from "next/navigation"');
    expect(frame).toContain("isAdminPosPathname(pathname)");
    expect(frame).toContain("compact={posMode}");
    expect(entry).toContain("Open bills");
    expect(entry).toContain("New bill");
    expect(entry).toContain('aria-current={draft?.id === row.id ? "page" : undefined}');
    expect(entry).toContain("Collect payment");
    expect(entry).toContain("Send KOT");
  });

  it("auto-prints on submit, with Print KOT / Print customer bill tickboxes on Pay", () => {
    const entry = source("src/components/admin/StaffOrderEntry.tsx");

    expect(entry).toContain("submitPrintKinds({ action, printKot, printCustomerBill })");
    expect(entry).toContain("printSavedOrder(result.order, kinds, stampClaimQr)");
    expect(entry).toContain("Print customer bill");
    expect(entry).not.toContain("Print for order");
  });
});
