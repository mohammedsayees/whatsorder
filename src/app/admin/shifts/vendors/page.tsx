import Link from "next/link";

import { VendorDetailsForm, VendorStatusButton } from "@/components/admin/VendorForms";
import { formatCurrency } from "@/lib/currency";
import { formatRestaurantShortDateTime } from "@/lib/date-time";
import { getFinanceAccess, getFinanceCategories } from "@/lib/finance-data";
import { planAllowsOrFalse } from "@/lib/plan-gates";
import { getShiftStaffNames } from "@/lib/shift-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getUntaggedGroups, getVendorPayments, getVendors, type VendorRow } from "@/lib/vendor-data";
import { possibleDuplicates } from "@/lib/vendors";

export const dynamic = "force-dynamic";

export default async function VendorsPage() {
  const session = await requireRestaurantRole(["restaurant_admin", "owner", "manager"]);
  const financeVisible = (await getFinanceAccess(session)).view &&
    await planAllowsOrFalse(session.restaurantId, "finance");
  const [vendors, payments, untagged, categories] = await Promise.all([
    getVendors(session.restaurantId),
    getVendorPayments(session.restaurantId),
    getUntaggedGroups(session.restaurantId, { limit: 0 }),
    // Inactive ones too, so editing never silently drops a vendor's category.
    financeVisible ? getFinanceCategories(session.restaurantId, true) : null
  ]);

  const unchecked = vendors.filter((vendor) => vendor.is_active && !vendor.reviewed_at);
  const active = vendors.filter((vendor) => vendor.is_active && vendor.reviewed_at);
  const inactive = vendors.filter((vendor) => !vendor.is_active);
  const duplicates = possibleDuplicates(vendors.filter((vendor) => vendor.is_active));
  const names = await getShiftStaffNames(
    unchecked.flatMap((vendor) => vendor.created_by ? [{ opened_by_user_id: vendor.created_by }] : [])
  );
  const money = (value: number) => formatCurrency(value, session.restaurant);
  const dateTime = (value: string) => formatRestaurantShortDateTime(value, session.restaurant);
  const month = new Intl.DateTimeFormat("en", {
    month: "long",
    timeZone: session.restaurant.time_zone ?? "Asia/Dubai"
  }).format(new Date());

  const optionsFor = (vendor: VendorRow) => categories
    ?.filter((category) => category.is_active || category.id === vendor.default_category_id)
    .map(({ id, name }) => ({ id, name })) ?? null;
  const details = (vendor: VendorRow) => {
    const paid = payments.get(vendor.id);
    return (
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <Link
            className="focus-ring break-words text-base font-black text-leaf"
            href={`/admin/shifts/vendors/${vendor.id}`}
            prefetch={false}
          >
            {vendor.name}
          </Link>
          <p className="mt-0.5 break-words text-sm text-stone-600">
            {[vendor.phone, paid ? `Last paid ${dateTime(paid.lastPaidAt)}` : "Not paid from a shift yet"]
              .filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="sm:text-right">
          <p className="font-black">{money((paid?.monthCash ?? 0) + (paid?.monthCard ?? 0))}</p>
          <p className="text-xs text-stone-500">
            Cash {money(paid?.monthCash ?? 0)} · Card {money(paid?.monthCard ?? 0)}
          </p>
        </div>
      </div>
    );
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 lg:px-8">
      <Link className="focus-ring text-sm font-bold text-leaf" href="/admin/shifts">← Back to Shifts</Link>
      <h1 className="mt-3 text-3xl font-black">Vendors</h1>
      <p className="mt-2 text-stone-600">Suppliers you pay from the till or with the business card.</p>
      <div className="mt-4">
        <VendorDetailsForm
          categories={categories?.filter((category) => category.is_active).map(({ id, name }) => ({ id, name })) ?? null}
        />
      </div>

      {untagged.payments || untagged.hiddenGroupCount ? (
        <Link
          className="focus-ring mt-6 block rounded-lg border border-stone-200 bg-white p-4 hover:bg-stone-50"
          href="/admin/shifts/vendors/untagged"
        >
          <span className="font-black">Payments without a vendor ({untagged.payments})</span>
          <span className="mt-1 block text-sm text-stone-600">Give old payments a vendor, in groups.</span>
        </Link>
      ) : null}

      {duplicates.length ? (
        <section className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <h2 className="font-black text-amber-900">Possible duplicates</h2>
          <ul className="mt-1 divide-y divide-amber-200">
            {duplicates.map(([first, second]) => (
              <li className="flex flex-wrap items-center justify-between gap-2 py-3" key={`${first.id}-${second.id}`}>
                <p className="min-w-0 break-words text-sm">
                  <strong>{first.name}</strong> and <strong>{second.name}</strong>
                </p>
                <Link
                  aria-label={`Check and merge ${first.name} and ${second.name}`}
                  className="focus-ring rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-black"
                  href={`/admin/shifts/vendors/merge?from=${first.id}&into=${second.id}`}
                  prefetch={false}
                >
                  Check and merge
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {unchecked.length ? (
        <section className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-5">
          <h2 className="font-black text-amber-900">New, to check ({unchecked.length})</h2>
          <ul className="mt-3 space-y-2">
            {unchecked.map((vendor) => (
              <li className="rounded-lg bg-white p-4" key={vendor.id}>
                {details(vendor)}
                <p className="mt-1 text-sm text-stone-500">
                  Added by {(vendor.created_by && names.get(vendor.created_by)) || "a team member"}, {dateTime(vendor.created_at)}
                </p>
                <div className="mt-3 flex flex-wrap items-start gap-2">
                  <VendorStatusButton status="confirm" vendorId={vendor.id} vendorName={vendor.name} />
                  <VendorDetailsForm categories={optionsFor(vendor)} vendor={vendor} />
                  <VendorStatusButton status="deactivate" vendorId={vendor.id} vendorName={vendor.name} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-5 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-black">Active vendors</h2>
        <p className="mt-1 text-sm text-stone-500">
          Paid from shifts in {month}. Bank transfers and bills paid outside a shift are not included.
        </p>
        {active.length ? (
          <ul className="mt-3 divide-y divide-stone-100">
            {active.map((vendor) => (
              <li className="py-4" key={vendor.id}>
                {details(vendor)}
                <div className="mt-2 flex flex-wrap items-start gap-2">
                  <VendorDetailsForm categories={optionsFor(vendor)} vendor={vendor} />
                  <VendorStatusButton status="deactivate" vendorId={vendor.id} vendorName={vendor.name} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 rounded-lg border border-dashed border-stone-200 p-5 text-center text-sm text-stone-500">
            No vendors here yet. Add your regular suppliers so staff can pick them.
          </p>
        )}
      </section>

      {inactive.length ? (
        <details className="mt-5 rounded-lg border border-stone-200 bg-white p-4">
          <summary className="focus-ring cursor-pointer font-bold text-stone-600">Inactive vendors ({inactive.length})</summary>
          <ul className="mt-3 divide-y divide-stone-100">
            {inactive.map((vendor) => (
              <li className="py-4" key={vendor.id}>
                {details(vendor)}
                <div className="mt-2">
                  <VendorStatusButton status="reactivate" vendorId={vendor.id} vendorName={vendor.name} />
                </div>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </main>
  );
}
