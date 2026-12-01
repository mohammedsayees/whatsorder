import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle } from "lucide-react";

import { getLaunchMilestoneState } from "@/lib/onboarding-progress";
import type { OnboardingProgress } from "@/lib/types";

type LaunchStep = {
  key: "storeReady" | "testOrderComplete" | "storeShared";
  title: string;
  description: string;
  action: string;
  href: string;
  newTab?: boolean;
};

export function OnboardingProgressCard({
  progress,
  restaurantSlug,
  acceptingOrders
}: {
  progress: OnboardingProgress;
  restaurantSlug: string;
  acceptingOrders: boolean;
}) {
  if (progress.total === 0) {
    return null;
  }

  const state = getLaunchMilestoneState(progress);
  const steps: LaunchStep[] = [
    {
      key: "storeReady",
      title: "Store ready",
      description: "Your menu and WhatsApp number are connected.",
      action: "View store",
      href: `/r/${restaurantSlug}`,
      newTab: true
    },
    {
      key: "testOrderComplete",
      title: acceptingOrders ? "Complete one test order" : "Turn on orders and test",
      description: acceptingOrders
        ? "Order from your menu, then accept it in the dashboard."
        : "Enable ordering in Settings before placing your test order.",
      action: state.testOrderComplete
        ? "View orders"
        : acceptingOrders
          ? "Place test order"
          : "Turn on orders",
      href: state.testOrderComplete
        ? "/admin/orders"
        : acceptingOrders
          ? `/r/${restaurantSlug}?onboarding=test-order`
          : "/admin/settings",
      newTab: !state.testOrderComplete && acceptingOrders
    },
    {
      key: "storeShared",
      title: "Share with customers",
      description: "Download your QR code or copy the permanent store link.",
      action: "Get QR and link",
      href: "/admin/share"
    }
  ];
  const completed = steps.filter((step) => state[step.key]).length;

  if (completed === steps.length) {
    return null;
  }

  const nextStep = steps.find((step) => !state[step.key]);

  return (
    <section className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-ink">Launch your store</h2>
          <p className="mt-1 text-sm text-stone-600">
            {completed} of {steps.length} done. Advanced settings can wait until after your first order.
          </p>
        </div>
      </div>
      <div
        aria-hidden="true"
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-emerald-100"
      >
        <div
          className="h-full rounded-full bg-leaf"
          style={{ width: `${Math.round((completed / steps.length) * 100)}%` }}
        />
      </div>

      <ol className="mt-4 divide-y divide-emerald-100 overflow-hidden rounded-xl border border-emerald-100 bg-white">
        {steps.map((step) => {
          const isComplete = state[step.key];
          const isNext = nextStep?.key === step.key;

          return (
            <li className="flex items-start gap-3 p-4" key={step.key}>
              {isComplete ? (
                <CheckCircle2 aria-label="Done" className="mt-0.5 shrink-0 text-leaf" size={20} />
              ) : (
                <Circle aria-label="To do" className="mt-0.5 shrink-0 text-stone-300" size={20} />
              )}
              <div className="min-w-0 flex-1">
                <h3 className={`font-semibold ${isComplete ? "text-stone-500" : "text-ink"}`}>
                  {step.title}
                </h3>
                {isComplete ? null : (
                  <p className="mt-0.5 text-sm text-stone-600">{step.description}</p>
                )}
                {isNext ? (
                  <Link
                    className="focus-ring mt-3 inline-flex items-center gap-1.5 rounded-full bg-leaf px-4 py-2 text-sm font-semibold text-white"
                    href={step.href}
                    rel={step.newTab ? "noopener" : undefined}
                    target={step.newTab ? "_blank" : undefined}
                  >
                    {step.action}
                    <ArrowRight size={15} />
                  </Link>
                ) : null}
              </div>
              {isComplete ? (
                <Link
                  className="focus-ring inline-flex shrink-0 items-center gap-1 rounded text-sm font-semibold text-stone-500"
                  href={step.href}
                  rel={step.newTab ? "noopener" : undefined}
                  target={step.newTab ? "_blank" : undefined}
                >
                  {step.action}
                  <ArrowRight size={14} />
                </Link>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
