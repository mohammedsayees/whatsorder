import Link from "next/link";
import { getRestaurantTaxSettings } from "@/lib/tax-invoice-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { saveVatSettingsAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function VatSettingsPage({
  searchParams
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const query = await searchParams;
  const session = await requireRestaurantRole(["owner", "restaurant_admin"]);
  const uae = !session.restaurant.country_code || session.restaurant.country_code === "AE";
  const settings = await getRestaurantTaxSettings(session.restaurantId);
  const error = query.error ? String(query.error).slice(0, 200) : null;

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 lg:px-8">
      <Link className="text-sm font-bold text-leaf hover:underline" href="/admin/settings">
        ← Settings
      </Link>
      <h1 className="mt-2 text-3xl font-black">VAT &amp; tax invoices</h1>
      <p className="mt-2 text-stone-600">
        If your business is registered for UAE VAT, customer receipts print as simplified tax invoices with your
        TRN, a sequential invoice number and the 5% VAT included in the total. Cancelling an invoiced order, or
        removing items from it, issues a tax credit note automatically.
      </p>

      {!uae ? (
        <p className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-900">
          Tax invoices are available for UAE restaurants only.
        </p>
      ) : (
        <form action={saveVatSettingsAction} className="mt-6 space-y-5 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
          {query.saved === "1" ? (
            <p className="rounded-lg bg-mint px-3 py-2 text-sm font-bold text-leaf">VAT settings saved.</p>
          ) : null}
          {error ? (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700" role="alert">
              {error}
            </p>
          ) : null}

          <label className="flex items-start gap-3">
            <input
              className="mt-1 h-4 w-4"
              defaultChecked={settings.vat_registered}
              name="vat_registered"
              type="checkbox"
            />
            <span>
              <span className="block font-black">We are registered for VAT</span>
              <span className="block text-sm text-stone-500">
                Turn on to print tax invoices. Your menu prices must already include VAT.
              </span>
            </span>
          </label>

          <label className="block">
            <span className="text-sm font-black">Tax Registration Number (TRN)</span>
            <input
              className="focus-ring mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono"
              defaultValue={settings.trn ?? ""}
              inputMode="numeric"
              maxLength={20}
              name="trn"
              placeholder="15 digits, e.g. 100123456700003"
            />
          </label>

          <label className="block">
            <span className="text-sm font-black">Legal name</span>
            <span className="block text-xs text-stone-500">As on your VAT registration certificate.</span>
            <input
              className="focus-ring mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
              defaultValue={settings.legal_name ?? ""}
              maxLength={200}
              name="legal_name"
            />
          </label>

          <label className="block">
            <span className="text-sm font-black">Registered address</span>
            <textarea
              className="focus-ring mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
              defaultValue={settings.tax_address ?? ""}
              maxLength={300}
              name="tax_address"
              rows={2}
            />
          </label>

          <p className="text-xs text-stone-500">
            Changes apply to invoices issued from now on. Invoices already issued keep the details they were
            printed with. Invoices are numbered INV-000001, INV-000002… and credit notes CN-000001… per
            restaurant, with no gaps. Find them under each order: <strong>Tax invoices &amp; credit notes</strong>.
          </p>

          <button className="focus-ring rounded-full bg-leaf px-5 py-2.5 text-sm font-black text-white" type="submit">
            Save VAT settings
          </button>
        </form>
      )}
    </main>
  );
}
