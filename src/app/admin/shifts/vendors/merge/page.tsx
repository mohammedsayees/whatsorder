import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { MergeVendorsForm, type MergeVendor } from "@/components/admin/MergeVendorsForm";
import { getFinanceAccess } from "@/lib/finance-data";
import { planAllowsOrFalse } from "@/lib/plan-gates";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getVendor, getVendorBills, getVendorHistory, getVendors } from "@/lib/vendor-data";
import { possibleDuplicates } from "@/lib/vendors";

export const dynamic = "force-dynamic";

export default async function MergeVendorsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireRestaurantRole(["restaurant_admin", "owner", "manager"]);
  const params = await searchParams;
  const [duplicate, kept] = await Promise.all([params.from, params.into].map((id) =>
    typeof id === "string" && id ? getVendor(session.restaurantId, id) : null));
  if (!duplicate) notFound();
  // Someone merged it already: show where its payments are now.
  if (duplicate.merged_into_id) redirect(`/admin/shifts/vendors/${duplicate.merged_into_id}`);

  const canKeep = kept && kept.id !== duplicate.id && kept.is_active;
  let content;
  if (canKeep) {
    // Bills always move. The number is only for people who can see Finance.
    const billsVisible = session.restaurant.currency_code === "AED" &&
      (await getFinanceAccess(session)).view && await planAllowsOrFalse(session.restaurantId, "finance");
    const [moving, staying] = await Promise.all([duplicate, kept].map(async (vendor): Promise<MergeVendor> => {
      const [{ allTime }, bills] = await Promise.all([
        getVendorHistory(session.restaurantId, vendor.id, { limit: 0 }),
        billsVisible ? getVendorBills(session.restaurantId, vendor.id, { limit: 0 }) : null
      ]);
      return {
        id: vendor.id, name: vendor.name, isActive: vendor.is_active,
        payments: allTime.count, amount: allTime.amount, bills: bills?.total ?? 0
      };
    }));
    content = <MergeVendorsForm duplicate={moving} kept={staying} restaurant={session.restaurant} />;
  } else {
    const others = (await getVendors(session.restaurantId))
      .filter((vendor) => vendor.is_active && vendor.id !== duplicate.id);
    const similar = others.filter((vendor) => possibleDuplicates([duplicate, vendor]).length > 0);
    const rest = others.filter((vendor) => !similar.includes(vendor));
    const options = (vendors: typeof others) =>
      vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>);
    content = others.length ? (
      <form action="/admin/shifts/vendors/merge" className="mt-5">
        <input name="from" type="hidden" value={duplicate.id} />
        <label className="block text-sm font-bold text-stone-700">
          Which vendor is “{duplicate.name}” the same as?
          <select
            className="focus-ring mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 font-normal"
            defaultValue=""
            name="into"
            required
          >
            <option disabled value="">Choose a vendor</option>
            {similar.length ? <optgroup label="Similar names">{options(similar)}</optgroup> : null}
            {rest.length ? <optgroup label="All vendors">{options(rest)}</optgroup> : null}
          </select>
        </label>
        <button className="focus-ring mt-4 w-full rounded-lg bg-ink px-4 py-3 text-sm font-black text-white" type="submit">
          Continue
        </button>
        <Link
          className="focus-ring mt-2 block rounded-lg border border-stone-300 bg-white px-4 py-3 text-center text-sm font-black"
          href={`/admin/shifts/vendors/${duplicate.id}`}
        >
          Cancel
        </Link>
      </form>
    ) : (
      <p className="mt-5 text-stone-600">There is no other active vendor to merge with.</p>
    );
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-6">
      <Link className="focus-ring text-sm font-bold text-leaf" href="/admin/shifts/vendors">← Back to Vendors</Link>
      <h1 className="mt-3 text-3xl font-black">Merge vendors</h1>
      {content}
    </main>
  );
}
