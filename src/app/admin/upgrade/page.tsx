import Link from "next/link";
import { Sparkles } from "lucide-react";

import { isPlanFeatureFlag } from "@/lib/billing";
import { getTenantAccess } from "@/lib/billing-data";
import { BILLING_PAGE_HREF, canViewBilling } from "@/lib/owner-billing";
import { GATED_FEATURE_LABELS, featureUpgradePlanName } from "@/lib/plan-gates";
import { requireRestaurantAdmin } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";

// Starter is the in-store POS; the Eats Listing plan upgrades to it.
const STARTER_INCLUDES = [
  "Counter orders and kitchen tickets on the same Orders screen",
  "Shifts, cash drawer and business-day reports",
  "Customers list, store credit and loyalty",
  "Team accounts and Team · Jobs hiring",
  "Everything you have now: online orders, menu, riders and WhatsOrder Eats"
];

const GROWTH_INCLUDES = [
  "Marketing posters, AI artwork and customer campaigns",
  "WhatsApp chat inbox with AI auto-replies",
  "Finance, recipe costing and bill scanning",
  "Advanced analytics and scheduled orders",
  "10 staff accounts and 100 AI images a month"
];

export default async function UpgradePage({
  searchParams
}: {
  searchParams: Promise<{ feature?: string }>;
}) {
  const [session, query] = await Promise.all([requireRestaurantAdmin(), searchParams]);
  const access = await getTenantAccess(session.restaurantId);
  const feature = query.feature && isPlanFeatureFlag(query.feature) ? query.feature : null;
  const label = feature ? GATED_FEATURE_LABELS[feature] : null;
  const planName = feature ? featureUpgradePlanName(feature) : "Growth";
  const starter = planName === "Starter";

  return (
    <main className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <div className="rounded-lg border border-stone-200 bg-white p-8 shadow-sm">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-mint">
          <Sparkles className="text-leaf" size={22} />
        </div>
        <h1 className="mt-4 text-2xl font-black">
          {label ? `${label} ${starter ? "are" : "is"} part of ${planName}` : `Upgrade to ${planName}`}
        </h1>
        <p className="mt-2 text-stone-600">
          You&apos;re on the {access.plan_name ?? "Starter"} plan.{" "}
          {starter
            ? "Starter is AED 149 a month, or AED 1,490 a year (2 months free)."
            : "Growth is AED 299 a month, or AED 2,990 a year (2 months free)."}
        </p>
        <ul className="mt-5 space-y-2 text-sm text-stone-700">
          {(starter ? STARTER_INCLUDES : GROWTH_INCLUDES).map((item) => (
            <li key={item}>✓ {item}</li>
          ))}
        </ul>
        {starter ? (
          <p className="mt-4 text-sm text-stone-600">
            Nothing moves or changes: your menu, orders, riders and Eats listing stay exactly as they are, and the
            locked sections open as soon as you upgrade.
          </p>
        ) : null}
        <p className="mt-6 rounded-lg bg-mint px-4 py-3 text-sm font-bold text-leaf">
          {canViewBilling(session.role)
            ? "Message WhatsOrder support from your Billing page to upgrade. Your plan, invoices and payment details are all there. Your customer ordering page is unaffected."
            : "Ask your restaurant owner to upgrade from the Billing page. Your customer ordering page is unaffected."}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          {canViewBilling(session.role) ? (
            <Link
              className="focus-ring inline-flex items-center rounded-full bg-ink px-5 py-2.5 text-sm font-black text-white"
              href={BILLING_PAGE_HREF}
            >
              Go to Billing
            </Link>
          ) : null}
          <Link className="inline-block text-sm font-bold text-leaf underline" href={starter ? "/admin/orders" : "/admin"}>
            {starter ? "Back to orders" : "Back to dashboard"}
          </Link>
        </div>
      </div>
    </main>
  );
}
