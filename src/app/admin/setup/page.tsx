import Link from "next/link";

import { SetupBrandStep, SetupFulfilmentStep } from "@/components/admin/SetupSteps";
import { normalizeOpeningHours, weekDays } from "@/lib/opening-hours";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export const metadata = { title: "Set up your store — WhatsOrder" };

// Two short, skippable steps shown right after an owner claims a store:
// how customers get their order, then logo and opening hours. Both lead to
// the "You're live" dashboard card. Everything here can also be changed
// later in Settings.
export default async function StoreSetupPage({
  searchParams
}: {
  searchParams: Promise<{ step?: string }>;
}) {
  const [query, { restaurant }] = await Promise.all([
    searchParams,
    requireRestaurantRole(["owner", "restaurant_admin"])
  ]);
  const step = query.step === "2" ? 2 : 1;
  const hours = normalizeOpeningHours(restaurant.opening_hours);
  const firstOpenDay = weekDays.find((day) => !hours[day].closed) ?? "monday";

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-bold text-stone-500">Step {step} of 2</p>
        <Link className="text-sm font-bold text-stone-500 underline" href="/admin?welcome=1">
          Finish later
        </Link>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200" aria-hidden="true">
        <div className="h-full rounded-full bg-leaf" style={{ width: step === 1 ? "50%" : "100%" }} />
      </div>

      {step === 1 ? (
        <>
          <h1 className="mt-6 text-2xl font-black text-stone-950">How do customers get their order?</h1>
          <p className="mt-1 text-stone-600">Turn on what you offer. You can change this anytime in Settings.</p>
          <div className="mt-5">
            <SetupFulfilmentStep
              currencyCode={restaurant.currency_code ?? "AED"}
              initial={{
                pickup: restaurant.pickup_enabled !== false,
                delivery: restaurant.delivery_enabled === true,
                carPickup: restaurant.car_pickup_enabled === true,
                dineIn: restaurant.dine_in_enabled === true,
                deliveryFee: Number(restaurant.delivery_fee ?? 0),
                minimumOrder: Number(restaurant.minimum_order_amount ?? 0)
              }}
            />
          </div>
        </>
      ) : (
        <>
          <h1 className="mt-6 text-2xl font-black text-stone-950">Make it yours</h1>
          <p className="mt-1 text-stone-600">Add your logo and tell customers when you&apos;re open.</p>
          <div className="mt-5">
            <SetupBrandStep
              initial={{
                alwaysOpen: restaurant.opening_hours_enabled !== true,
                open: hours[firstOpenDay].open,
                close: hours[firstOpenDay].close,
                closedDays: weekDays.filter((day) => hours[day].closed)
              }}
              logoUrl={restaurant.logo_url}
            />
          </div>
        </>
      )}
    </main>
  );
}
