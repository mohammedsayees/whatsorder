import { getEatsAreas } from "@/lib/eats-data";
import {
  getEatsGateMetrics,
  listEatsListingsForSuperAdmin,
  type EatsGateMetrics
} from "@/lib/eats-admin-data";
import { requireSuperAdmin } from "@/lib/super-admin-auth";
import { updateEatsListingAction } from "./actions";

export const dynamic = "force-dynamic";

const STATUS_TONE: Record<string, string> = {
  live: "bg-mint text-leaf",
  pending: "bg-amber-50 text-amber-800",
  paused: "bg-amber-50 text-amber-800",
  hidden: "bg-red-50 text-red-700"
};

function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

type Gate = { label: string; target: string; value: string; met: boolean | null; basis: string };

/** The Phase 1 success gates from the spec, computed from aggregate counts. */
function gates(metrics: EatsGateMetrics): Gate[] {
  const retention = percent(metrics.retention_kept, metrics.retention_eligible);
  const conversion = percent(metrics.eats_orders, metrics.eats_visits);
  const newShare = percent(metrics.new_customer_orders, metrics.eats_orders);
  const reorder = percent(metrics.reordering_customers, metrics.eats_customers);
  const acceptance = percent(metrics.accepted_in_time, metrics.timed_orders);
  const show = (value: number | null) => (value === null ? "—" : `${value}%`);
  return [
    {
      label: "Restaurants listed in the area",
      target: "≥ 30",
      value: `${metrics.live_restaurants} live of ${metrics.home_restaurants} opted in`,
      met: metrics.live_restaurants >= 30,
      basis: "Home-area restaurants"
    },
    {
      label: "Still listed after 60 days",
      target: "≥ 70%",
      value: show(retention),
      met: retention === null ? null : retention >= 70,
      basis: `${metrics.retention_kept} of ${metrics.retention_eligible} live for 60+ days`
    },
    {
      label: "Visit → order",
      target: "≥ 15%",
      value: show(conversion),
      met: conversion === null ? null : conversion >= 15,
      basis: `${metrics.eats_orders} orders / ${metrics.eats_visits} store visits from Eats`
    },
    {
      label: "Orders from customers new to the restaurant",
      target: "≥ 40%",
      value: show(newShare),
      met: newShare === null ? null : newShare >= 40,
      basis: `${metrics.new_customer_orders} of ${metrics.eats_orders} Eats orders`
    },
    {
      label: "Customers reordering within 30 days",
      target: "≥ 30%",
      value: show(reorder),
      met: reorder === null ? null : reorder >= 30,
      basis: `${metrics.reordering_customers} of ${metrics.eats_customers} Eats customers`
    },
    {
      label: "Orders accepted within 10 minutes",
      target: "≥ 90%",
      value: show(acceptance),
      met: acceptance === null ? null : acceptance >= 90,
      basis: `${metrics.accepted_in_time} of ${metrics.timed_orders} Eats orders`
    }
  ];
}

export default async function SuperAdminEatsPage() {
  await requireSuperAdmin();
  const to = new Date();
  const from = new Date(to.getTime() - 84 * 86_400_000);
  const [areas, listings] = await Promise.all([getEatsAreas(), listEatsListingsForSuperAdmin()]);
  const metricsByArea = await Promise.all(
    areas.map(async (area) => ({ area, metrics: await getEatsGateMetrics(area.slug, from, to) }))
  );

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
      <p className="text-sm font-black uppercase text-leaf">WhatsOrder Eats</p>
      <h1 className="mt-1 text-3xl font-black">Phase 1 gates</h1>
      <p className="mt-2 text-stone-600">
        Last 12 weeks. Counts only; customer details never leave each restaurant.
      </p>

      {metricsByArea.map(({ area, metrics }) => (
        <section className="mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm" key={area.slug}>
          <h2 className="text-lg font-black">
            {area.name}, {area.city}{" "}
            <a className="text-sm font-bold text-leaf hover:underline" href={`/eats/${area.slug}`} rel="noreferrer" target="_blank">
              Open area page
            </a>
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-xs uppercase text-stone-500">
                <tr>
                  <th className="py-2 pr-4">Gate</th>
                  <th className="py-2 pr-4">Target</th>
                  <th className="py-2 pr-4">Now</th>
                  <th className="py-2">Basis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {gates(metrics).map((gate) => (
                  <tr key={gate.label}>
                    <td className="py-2 pr-4 font-semibold">{gate.label}</td>
                    <td className="py-2 pr-4 text-stone-600">{gate.target}</td>
                    <td
                      className={`py-2 pr-4 font-black ${
                        gate.met === null ? "text-stone-400" : gate.met ? "text-leaf" : "text-amber-700"
                      }`}
                    >
                      {gate.value}
                    </td>
                    <td className="py-2 text-stone-500">{gate.basis}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <section className="mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black">Listings</h2>
        {listings.length === 0 ? (
          <p className="mt-2 text-sm text-stone-500">No restaurant has opted in yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs uppercase text-stone-500">
                <tr>
                  <th className="py-2 pr-4">Restaurant</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Area</th>
                  <th className="py-2 pr-4">Live since</th>
                  <th className="py-2 pr-4">Pause reason</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {listings.map((listing) => (
                  <tr key={listing.id}>
                    <td className="py-2 pr-4 font-semibold">
                      <a className="hover:underline" href={`/r/${listing.slug}`} rel="noreferrer" target="_blank">
                        {listing.name}
                      </a>
                    </td>
                    <td className="py-2 pr-4">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_TONE[listing.status] ?? ""}`}>
                        {listing.status}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-stone-600">{listing.areaSlug ?? "—"}</td>
                    <td className="py-2 pr-4 text-stone-600">
                      {listing.liveSince ? new Date(listing.liveSince).toISOString().slice(0, 10) : "—"}
                    </td>
                    <td className="py-2 pr-4 text-stone-600">{listing.pauseReason ?? "—"}</td>
                    <td className="py-2">
                      <form action={updateEatsListingAction} className="flex gap-2">
                        <input name="restaurant_id" type="hidden" value={listing.id} />
                        {listing.status === "hidden" ? (
                          <button className="font-bold text-leaf hover:underline" name="action" type="submit" value="restore">
                            Restore
                          </button>
                        ) : (
                          <button className="font-bold text-red-700 hover:underline" name="action" type="submit" value="hide">
                            Hide
                          </button>
                        )}
                        {listing.status === "paused" ? (
                          <button className="font-bold text-leaf hover:underline" name="action" type="submit" value="resume">
                            Resume
                          </button>
                        ) : null}
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
