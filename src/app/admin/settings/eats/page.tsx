import Link from "next/link";
import { BillingSoftBlock } from "@/components/admin/BillingSoftBlock";
import { isManagementBlocked } from "@/lib/billing";
import { getTenantAccess } from "@/lib/billing-data";
import { EATS_CUISINE_LABELS, EATS_CUISINE_TAGS, EATS_MAX_CUISINE_TAGS, eatsAttributionSource } from "@/lib/eats";
import { getEatsListingView } from "@/lib/eats-admin-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { saveEatsListingAction } from "./actions";

const STATUS_COPY = {
  off: { label: "Not listed", tone: "bg-stone-100 text-stone-700", text: "Turn on listing to appear on WhatsOrder Eats." },
  pending: {
    label: "Waiting on checks",
    tone: "bg-amber-50 text-amber-800",
    text: "You're opted in. Your listing goes live automatically once every check below passes."
  },
  live: { label: "Live", tone: "bg-mint text-leaf", text: "Customers in your area can find you on WhatsOrder Eats." },
  paused: {
    label: "Paused",
    tone: "bg-amber-50 text-amber-800",
    text: "Your listing is paused. Save with listing on to resume it."
  },
  hidden: {
    label: "Hidden by WhatsOrder",
    tone: "bg-red-50 text-red-700",
    text: "Your listing was hidden by WhatsOrder support. Contact us to restore it."
  }
} as const;

export default async function EatsSettingsPage({
  searchParams
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const query = await searchParams;
  const session = await requireRestaurantRole(["owner", "restaurant_admin"]);
  const access = await getTenantAccess(session.restaurantId);
  if (isManagementBlocked(access.access)) {
    return <BillingSoftBlock surface="WhatsOrder Eats" />;
  }

  const view = await getEatsListingView(session.restaurantId);
  const status = STATUS_COPY[view.status];
  const listed = view.status === "pending" || view.status === "live";
  const area = view.areas.find((entry) => entry.slug === view.areaSlug) ?? null;

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 lg:px-8">
      <Link className="text-sm font-bold text-leaf hover:underline" href="/admin/settings">
        ← Settings
      </Link>
      <h1 className="mt-2 text-3xl font-black">WhatsOrder Eats</h1>
      <p className="mt-2 text-stone-600">
        Get found by customers in your area. They order on your own store page at your prices, and your rider
        delivers. No commission.
      </p>

      {query.error ? (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {String(query.error).slice(0, 200)}
        </p>
      ) : query.saved ? (
        <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          Saved.
        </p>
      ) : null}

      <section className="mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <span className={`rounded-full px-3 py-1 text-sm font-bold ${status.tone}`}>{status.label}</span>
          {view.status === "live" && area ? (
            <a
              className="text-sm font-bold text-leaf hover:underline"
              href={`/eats/${area.slug}`}
              rel="noreferrer"
              target="_blank"
            >
              See your area page
            </a>
          ) : null}
        </div>
        <p className="mt-2 text-sm text-stone-600">{status.text}</p>
        {view.status === "paused" && view.pauseReason ? (
          <p className="mt-1 text-sm text-stone-500">Reason: {view.pauseReason}.</p>
        ) : null}
        {view.status === "paused" && !view.ownerCanResume ? (
          <p className="mt-1 text-sm font-semibold text-amber-800">
            This listing was paused automatically several times in 30 days. Contact WhatsOrder support to resume it.
          </p>
        ) : null}
      </section>

      <form action={saveEatsListingAction} className="mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black">Listing</h2>
        <label className="mt-4 flex items-center gap-3 font-semibold">
          <input
            className="h-5 w-5"
            defaultChecked={listed}
            disabled={view.status === "hidden"}
            name="listed"
            type="checkbox"
          />
          List my restaurant on WhatsOrder Eats
        </label>

        <label className="mt-5 block text-sm font-bold" htmlFor="eats-area">
          Area
        </label>
        <select
          className="focus-ring mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
          defaultValue={view.areaSlug ?? ""}
          id="eats-area"
          name="area"
        >
          <option value="">Choose your area</option>
          {view.areas.map((entry) => (
            <option key={entry.slug} value={entry.slug}>
              {entry.name}, {entry.city}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-stone-500">
          You also appear in nearby areas your delivery radius reaches.
        </p>

        <fieldset className="mt-5">
          <legend className="text-sm font-bold">Cuisine (up to {EATS_MAX_CUISINE_TAGS})</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {EATS_CUISINE_TAGS.map((tag) => (
              <label
                className="flex items-center gap-2 rounded-full border border-stone-300 px-3 py-1.5 text-sm"
                key={tag}
              >
                <input defaultChecked={view.cuisineTags.includes(tag)} name="cuisine" type="checkbox" value={tag} />
                {EATS_CUISINE_LABELS[tag].en}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-stone-500">Only the first {EATS_MAX_CUISINE_TAGS} ticked are saved.</p>
        </fieldset>

        <button
          className="focus-ring mt-6 rounded-lg bg-leaf px-4 py-2 font-bold text-white disabled:opacity-50"
          disabled={view.status === "hidden"}
          type="submit"
        >
          Save
        </button>
      </form>

      <section className="mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black">Checks</h2>
        <p className="mt-1 text-sm text-stone-500">All of these must pass before your listing goes live.</p>
        <ul className="mt-4 grid gap-3">
          {view.checks.map((check) => (
            <li className="flex items-start gap-3" key={check.id}>
              <span
                aria-label={check.passed ? "Passed" : "Not yet"}
                className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                  check.passed ? "bg-mint text-leaf" : "bg-amber-100 text-amber-800"
                }`}
              >
                {check.passed ? "✓" : "!"}
              </span>
              <div>
                <p className="font-semibold">{check.label}</p>
                {!check.passed ? (
                  <p className="text-sm text-stone-600">
                    {check.fix}{" "}
                    <Link className="font-bold text-leaf hover:underline" href={check.href}>
                      Fix
                    </Link>
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-6 text-xs text-stone-500">
        Orders from Eats are tagged <code>{eatsAttributionSource(view.areaSlug ?? "<area>")}</code> in your order
        sources report.
      </p>
    </main>
  );
}
