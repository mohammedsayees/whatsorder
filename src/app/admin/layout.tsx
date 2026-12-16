import { StaffShell } from "@/components/admin/StaffShell";
import { staffWorkspacePath, STAFF_HOME } from "@/lib/staff-product";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { accessTokenCookieName } from "@/lib/auth-cookies";
import { getAutopayFailure, getTenantAccess } from "@/lib/billing-data";
import { canViewBilling } from "@/lib/owner-billing";
import { getUnreadChatConversationIds } from "@/lib/chat-inbox";
import { getNewOrderAlertState } from "@/lib/data";
import { getFinanceAccess } from "@/lib/finance-data";
import { resolveFinanceAccess } from "@/lib/finance";
import { requireRestaurantAdmin } from "@/lib/super-admin-auth";
import { OwnerEmailBanner } from "@/components/admin/OwnerEmailBanner";
import { daysUntil, ownerEmailVerificationState } from "@/lib/owner-email-verification";
import { dashboardAppMetadata } from "@/lib/dashboard-app-metadata";

export const metadata = dashboardAppMetadata;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireRestaurantAdmin({ allowJobsOnly: true, area: "layout" });
  const jobsOnly = session.restaurant.jobs_only === true;
  const pathname = (await headers()).get("x-whatsorder-pathname") ?? "/admin";
  const isJobsPath = pathname === "/admin/jobs" || pathname.startsWith("/admin/jobs/");
  if (jobsOnly && !isJobsPath) {
    redirect("/admin/jobs");
  }

  // Instant-access owners must confirm their email within the grace period.
  const emailState = ownerEmailVerificationState(session.owner);
  if (emailState === "overdue") {
    redirect("/auth/confirm-email-required");
  }
  const showEmailBanner =
    emailState === "pending" &&
    (session.role === "owner" || session.role === "restaurant_admin") &&
    Boolean(session.owner.owner_email);

  if (session.restaurant.staff_only) {
    const owner = canViewBilling(session.role);
    if (session.role === "staff" || pathname === "/admin/staff-unavailable") {
      return <StaffShell name={session.restaurant.name} owner={false}>
        <main className="mx-auto max-w-xl p-6">Use your private staff link or ask your owner to check access.</main>
      </StaffShell>;
    }
    if (!staffWorkspacePath(pathname, owner)) redirect(STAFF_HOME);
    return <StaffShell name={session.restaurant.name} owner={owner}>{children}</StaffShell>;
  }

  const [
    cookieStore,
    initialNewOrderAlertState,
    initialUnreadChatConversationIds,
    access,
    financeAccess,
    autopayFailure
  ] = await Promise.all([
    cookies(),
    jobsOnly
      ? Promise.resolve({ newOrderCount: 0, pendingOrderIds: [] })
      : getNewOrderAlertState(session.restaurantId),
    jobsOnly || session.role === "staff"
      ? Promise.resolve([])
      : getUnreadChatConversationIds(session.restaurantId),
    jobsOnly ? Promise.resolve({ status: null }) : getTenantAccess(session.restaurantId),
    jobsOnly
      ? Promise.resolve(resolveFinanceAccess(false, session.role))
      : getFinanceAccess(session),
    // Owners only: a declined autopay charge needs someone who can pay.
    jobsOnly || !canViewBilling(session.role)
      ? Promise.resolve(null)
      : getAutopayFailure(session.restaurantId)
  ]);
  const realtimeAccessToken = cookieStore.get(accessTokenCookieName)?.value ?? null;

  // Plan features for the menu locks; null = no plan on record (never gated).
  const planFeatures = !jobsOnly && "plan_code" in access && access.plan_code ? access.plan_features : null;

  return (
    <AdminShell
      autopayFailure={autopayFailure}
      billingStatus={access.status}
      financeVisible={financeAccess.view || financeAccess.create}
      initialNewOrderAlertState={initialNewOrderAlertState}
      initialUnreadChatConversationIds={initialUnreadChatConversationIds}
      planFeatures={planFeatures}
      realtimeAccessToken={realtimeAccessToken}
      session={session}
    >
      {showEmailBanner ? (
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
          <OwnerEmailBanner
            daysLeft={daysUntil(String(session.owner.owner_email_verification_due_at))}
            email={String(session.owner.owner_email)}
          />
        </div>
      ) : null}
      {children}
    </AdminShell>
  );
}
