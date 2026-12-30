import Link from "next/link";

import { PageLinks, pageFromParam } from "@/components/admin/PageLinks";
import { UntaggedPaidOuts } from "@/components/admin/UntaggedPaidOuts";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getUntaggedGroups, getUntaggedPaidOuts, getVendorOptions, UNTAGGED_PAGE } from "@/lib/vendor-data";

export const dynamic = "force-dynamic";

const path = "/admin/shifts/vendors/untagged";

export default async function UntaggedPaidOutsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireRestaurantRole(["restaurant_admin", "owner", "manager"]);
  const params = await searchParams;
  const hidden = params.hidden === "1";
  const page = pageFromParam(params.page);
  const text = !hidden && typeof params.text === "string" ? params.text : null;
  const [untagged, payments, vendors] = await Promise.all([
    getUntaggedGroups(session.restaurantId, { hidden, page }),
    text === null ? null : getUntaggedPaidOuts(session.restaurantId, text),
    getVendorOptions(session.restaurantId)
  ]);
  const href = (nextPage: number, nextHidden = hidden) => {
    const query = new URLSearchParams();
    if (nextHidden) query.set("hidden", "1");
    if (nextPage > 1) query.set("page", String(nextPage));
    return query.size ? `${path}?${query}` : path;
  };
  const total = hidden ? untagged.hiddenGroupCount : untagged.groupCount;

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 lg:px-8">
      <Link className="focus-ring text-sm font-bold text-leaf" href="/admin/shifts/vendors">← Back to Vendors</Link>
      <h1 className="mt-3 text-3xl font-black">Payments without a vendor</h1>
      <p className="mt-2 text-stone-600">
        {untagged.payments} {untagged.payments === 1 ? "payment" : "payments"} from closed shifts, grouped by the text the cashier wrote.
        Closed reports won’t change.
      </p>
      {vendors === null ? (
        <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700" role="alert">
          The vendor list could not be loaded. Refresh the page.
        </p>
      ) : null}
      <section className="mt-5 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
          <p className="text-stone-600">
            {hidden ? `Hidden: not a vendor (${total})` : `${total} ${total === 1 ? "group" : "groups"}, biggest first`}
          </p>
          {hidden ? (
            <Link className="focus-ring py-1 text-leaf" href={path}>Back to the list</Link>
          ) : untagged.hiddenGroupCount ? (
            <Link className="focus-ring py-1 text-leaf" href={href(1, true)}>Show hidden ({untagged.hiddenGroupCount})</Link>
          ) : null}
        </div>
        <UntaggedPaidOuts
          groups={untagged.groups}
          hidden={hidden}
          listHref={href(page)}
          open={text !== null && payments ? { textKey: text, payments } : null}
          restaurant={session.restaurant}
          vendors={vendors}
        />
        {untagged.groups.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-stone-200 p-5 text-center text-sm text-stone-500">
            {page > 1 ? "Nothing on this page." : hidden ? "Nothing is hidden." : "Every payment from a closed shift has a vendor or is hidden."}
          </p>
        ) : null}
        <PageLinks href={(next) => href(next)} page={page} pageSize={UNTAGGED_PAGE} total={total} />
      </section>
    </main>
  );
}
