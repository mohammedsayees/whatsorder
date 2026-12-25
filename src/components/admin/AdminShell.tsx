import Link from "next/link";
import { LogOut } from "lucide-react";
import { logoutRestaurantAdminAction } from "@/app/admin-login/actions";
import { AdminNav, type AdminNavIcon } from "@/components/admin/AdminNav";
import { AdminShellFrame } from "@/components/admin/AdminShellFrame";
import { OfflinePosGuard } from "@/components/admin/OfflinePosGuard";
import { ChatUnreadNavBadge } from "@/components/admin/ChatUnreadNavBadge";
import { WhatsOrderBrand } from "@/components/shared/WhatsOrderBrand";
import type { PlanFeatures, SubscriptionStatus } from "@/lib/billing";
import { navLockFlag } from "@/lib/admin-nav";
import type { NewOrderAlertState } from "@/lib/data";
import type { RestaurantAdminSession } from "@/lib/super-admin-auth";
import { isGuidedAdminSetup } from "@/lib/admin-shell";
import { BILLING_PAGE_HREF, canViewBilling } from "@/lib/owner-billing";

const setupNavHrefs = new Set([
  "/admin",
  "/admin/orders",
  "/admin/menu",
  "/admin/settings"
]);

const navItems: {
  href: string;
  label: string;
  icon: AdminNavIcon;
  staff: boolean;
  finance?: boolean;
  billing?: boolean;
}[] = [
  { href: "/admin", label: "Dashboard", icon: "dashboard", staff: true },
  { href: "/admin/orders", label: "Orders", icon: "orders", staff: true },
  { href: "/admin/shifts", label: "Shifts", icon: "shifts", staff: true },
  { href: "/admin/riders", label: "Riders", icon: "riders", staff: true },
  { href: "/admin/menu", label: "Menu", icon: "menu", staff: true },
  { href: "/admin/customers", label: "Customers", icon: "customers", staff: false },
  { href: "/admin/chats", label: "WhatsApp", icon: "chats", staff: false },
  { href: "/admin/staff", label: "Staff", icon: "staff", staff: false },
  { href: "/admin/jobs", label: "Team · Jobs", icon: "jobs", staff: false },
  { href: "/admin/marketing", label: "Marketing", icon: "marketing", staff: false },
  { href: "/admin/reports", label: "Reports", icon: "reports", staff: false },
  { href: "/admin/finance", label: "Finance", icon: "finance", staff: true, finance: true },
  { href: "/admin/feedback", label: "Feedback", icon: "feedback", staff: false },
  { href: "/admin/settings", label: "Settings", icon: "settings", staff: false },
  // Restaurant admins/owners only (not managers or staff): see canViewBilling.
  { href: BILLING_PAGE_HREF, label: "Billing", icon: "billing", staff: false, billing: true }
];

export function AdminShell({
  autopayFailure = null,
  children,
  billingStatus,
  financeVisible,
  initialUnreadChatConversationIds,
  initialNewOrderAlertState,
  planFeatures = null,
  realtimeAccessToken,
  session
}: {
  autopayFailure?: string | null;
  children: React.ReactNode;
  billingStatus?: SubscriptionStatus | null;
  financeVisible: boolean;
  initialUnreadChatConversationIds: string[];
  initialNewOrderAlertState: NewOrderAlertState;
  /** Plan features; null = no plan on record, nothing is locked. */
  planFeatures?: PlanFeatures | null;
  realtimeAccessToken: string | null;
  session: RestaurantAdminSession;
}) {
  const jobsOnly = session.restaurant.jobs_only === true;
  const guidedSetup = isGuidedAdminSetup(session.restaurant, session.role);
  const billingVisible = canViewBilling(session.role);
  // A plan without the POS (Eats Listing) opens on Orders, and sections outside
  // the plan stay in the menu with a lock, after the open ones.
  const posPlan = !planFeatures || planFeatures.pos;
  const visibleNavItems = navItems
    .filter((item) => {
      if (jobsOnly) return item.href === "/admin/jobs";
      if (guidedSetup && !setupNavHrefs.has(item.href)) return false;
      if (!posPlan && item.href === "/admin") return false;
      if (item.finance && !financeVisible && posPlan) return false;
      if (item.billing && !billingVisible) return false;
      return session.role !== "staff" || item.staff;
    })
    .map((item) => {
      const lock = jobsOnly ? null : navLockFlag(item.href, planFeatures);
      return { ...item, lockedHref: lock ? `/admin/upgrade?feature=${lock}` : undefined };
    })
    .sort((a, b) => Number(Boolean(a.lockedHref)) - Number(Boolean(b.lockedHref)));

  const sidebar = (
      <aside className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white print:hidden lg:inset-y-0 lg:left-0 lg:right-auto lg:flex lg:h-dvh lg:w-64 lg:flex-col lg:overflow-hidden lg:border-r lg:border-t-0">
        <div className="hidden shrink-0 px-6 py-6 lg:block">
          <Link
            className="text-xl font-black text-ink"
            href={jobsOnly ? "/admin/jobs" : posPlan ? "/admin" : "/admin/orders"}
          >
            <WhatsOrderBrand imageClassName="h-10 w-10" />
          </Link>
          <p className="mt-1 truncate text-sm font-bold text-stone-700">{session.restaurant.name}</p>
          <p className="mt-0.5 text-xs capitalize text-stone-500">
            {jobsOnly
              ? "Jobs employer account"
              : guidedSetup
                ? "Setup mode · 4 essentials"
                : session.role.replace("_", " ")}
          </p>
        </div>
        <AdminNav
          chatBadge={
            <ChatUnreadNavBadge
              initialUnreadConversationIds={initialUnreadChatConversationIds}
              realtimeAccessToken={realtimeAccessToken}
              restaurantId={session.restaurantId}
            />
          }
          moreFooter={
            <form action={logoutRestaurantAdminAction}>
              <p className="mb-2 truncate px-1 text-xs font-semibold text-stone-500">{session.email}</p>
              <button
                className="focus-ring flex w-full items-center justify-center gap-2 rounded-xl border border-stone-200 px-3 py-3 text-sm font-bold text-stone-700 hover:bg-stone-50"
                type="submit"
              >
                <LogOut size={17} />
                Sign out
              </button>
            </form>
          }
          items={visibleNavItems.map(({ href, icon, label, lockedHref }) => ({
            href,
            icon,
            label,
            lockedHref
          }))}
        />
        <form action={logoutRestaurantAdminAction} className="hidden shrink-0 border-t border-stone-100 bg-white px-3 py-4 lg:block">
          <p className="mb-3 truncate px-3 text-xs font-semibold text-stone-500">{session.email}</p>
          <button className="focus-ring flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold text-stone-500 hover:bg-stone-100" type="submit">
            <LogOut size={17} />
            Sign out
          </button>
        </form>
      </aside>
  );

  return (
    <AdminShellFrame
      autopayFailure={autopayFailure}
      billingHref={billingVisible ? BILLING_PAGE_HREF : null}
      billingStatus={billingStatus}
      initialNewOrderAlertState={initialNewOrderAlertState}
      jobsOnly={jobsOnly}
      realtimeAccessToken={realtimeAccessToken}
      restaurantId={session.restaurantId}
      sidebar={sidebar}
    >
      <OfflinePosGuard restaurantId={session.restaurantId} userId={session.userId} />
      {children}
    </AdminShellFrame>
  );
}
