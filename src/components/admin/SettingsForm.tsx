import { defaultOrderTargets } from "@/lib/order-timing";
import { updateRestaurantSettingsAction } from "@/app/actions";
import { BrandImageUploader } from "@/components/shared/BrandImageUploader";
import { WeeklyHoursFields } from "@/components/shared/WeeklyHoursFields";
import type { Restaurant } from "@/lib/types";
import { getCountryProfile } from "@/lib/localization";
import {
  configuredMarketplaceChannels,
  shiftMarketplaceChannels,
  shiftMarketplaceLabels
} from "@/lib/shift-reconciliation";
import { resolveDailySummaryPhones } from "@/lib/daily-summary/recipients";

export function SettingsForm({
  restaurant,
  canWrite
}: {
  restaurant: Restaurant;
  canWrite: boolean;
}) {
  const countryProfile = getCountryProfile(restaurant.country_code);
  const enabledMarketplaces = configuredMarketplaceChannels(
    restaurant.shift_marketplace_channels
  );
  const dailySummaryPhones = resolveDailySummaryPhones(restaurant);

  return (
    <form action={updateRestaurantSettingsAction} className="max-w-2xl rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
      <fieldset className="mb-6 space-y-3"><legend className="font-black">Order time targets</legend><p className="text-sm text-stone-600">Minutes from submission to completion. Amber at 80% of target; red when the target is reached.</p>{Object.entries(defaultOrderTargets).map(([type, value]) => <label key={type} className="flex items-center justify-between gap-3"><span>{type.replaceAll("_", " ")}</span><input aria-label={`${type} target minutes`} name={`order_target_${type}`} type="number" min="1" max="1440" step="1" required disabled={!canWrite} defaultValue={restaurant.order_target_minutes?.[type as keyof typeof defaultOrderTargets] ?? value} className="w-24 rounded border p-2" /></label>)}</fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <h2 className="text-lg font-black">Brand images</h2>
          <p className="mt-1 text-sm text-stone-500">
            Upload directly from this device. Images are saved to this restaurant only.
          </p>
        </div>
        <BrandImageUploader
          canWrite={canWrite}
          currentUrl={restaurant.logo_url}
          kind="logo"
        />
        <BrandImageUploader
          canWrite={canWrite}
          currentUrl={restaurant.cover_image_url}
          kind="cover"
        />
        <label className="block sm:col-span-2">
          <span className="text-sm font-bold">Restaurant name</span>
          <input className="focus-ring mt-1 w-full rounded-lg border border-stone-200 px-3 py-2" defaultValue={restaurant.name} disabled={!canWrite} name="name" required />
        </label>
        <label className="block sm:col-span-2">
          <span className="text-sm font-bold">Restaurant name in Arabic</span>
          <input className="focus-ring mt-1 w-full rounded-lg border border-stone-200 px-3 py-2 text-right" defaultValue={restaurant.name_ar ?? ""} dir="rtl" disabled={!canWrite} name="name_ar" />
        </label>
        <label className="block">
          <span className="text-sm font-bold">Country profile</span>
          <input
            className="mt-1 w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-stone-600"
            readOnly
            value={`${countryProfile.countryName} · ${countryProfile.currencyCode} · ${countryProfile.timeZone}`}
          />
          <span className="mt-1 block text-xs font-medium text-stone-500">
            Contact WhatsOrder support before changing country because it affects existing order reporting.
          </span>
        </label>
        <label className="block">
          <span className="text-sm font-bold">WhatsApp number</span>
          <input className="focus-ring mt-1 w-full rounded-lg border border-stone-200 px-3 py-2" defaultValue={restaurant.whatsapp_number} disabled={!canWrite} name="whatsapp_number" required />
          <span className="mt-1 block text-xs font-medium text-stone-500">
            Use country code format, for example {countryProfile.phoneExample}. Local {countryProfile.countryName} numbers are converted automatically.
          </span>
        </label>
        <fieldset className="rounded-lg border border-stone-200 p-4 sm:col-span-2">
          <legend className="px-1 text-sm font-bold">Daily Coach WhatsApp report</legend>
          <label className="mt-2 flex items-start gap-3">
            <input
              className="mt-1"
              defaultChecked={restaurant.daily_summary_enabled !== false}
              disabled={!canWrite}
              name="daily_summary_enabled"
              type="checkbox"
            />
            <span>
              <span className="block text-sm font-black">Send the daily owner report</span>
              <span className="mt-1 block text-xs leading-5 text-stone-500">
                Generated each morning from the previous restaurant day.
              </span>
            </span>
          </label>
          <label className="mt-4 block">
            <span className="text-sm font-bold">Owner WhatsApp recipients</span>
            <textarea
              className="focus-ring mt-1 min-h-28 w-full rounded-lg border border-stone-200 px-3 py-2"
              defaultValue={dailySummaryPhones.join("\n")}
              disabled={!canWrite}
              name="daily_summary_phones"
              placeholder={`${countryProfile.phoneExample}\n${countryProfile.phoneExample}`}
            />
            <span className="mt-1 block text-xs font-medium leading-5 text-stone-500">
              Enter one number per line, up to five. Numbers are normalized and duplicates are removed.
              Cloud API recipients must have an open 24-hour reply window; an active WhatsApp Web connection can send directly.
            </span>
          </label>
        </fieldset>
        <fieldset className="rounded-lg border border-stone-200 p-4 sm:col-span-2">
          <legend className="px-1 text-sm font-bold">Available order types</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            {[
              ["delivery_enabled", "Delivery", restaurant.delivery_enabled !== false],
              ["pickup_enabled", "Takeaway", restaurant.pickup_enabled === true],
              [
                "car_pickup_enabled",
                "Bring to My Car",
                restaurant.car_pickup_enabled === true
              ],
              [
                "dine_in_enabled",
                "Dine In",
                restaurant.dine_in_enabled === true
              ]
            ].map(([name, label, checked]) => (
              <label className="flex items-center gap-2 text-sm font-bold" key={String(name)}>
                <input
                  defaultChecked={Boolean(checked)}
                  disabled={!canWrite}
                  name={String(name)}
                  type="checkbox"
                />
                {String(label)}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 sm:col-span-2">
          <input
            className="mt-1"
            defaultChecked={restaurant.accepting_orders !== false}
            disabled={!canWrite}
            name="accepting_orders"
            type="checkbox"
          />
          <span>
            <span className="block text-sm font-black text-amber-950">
              Accept new customer orders
            </span>
            <span className="mt-1 block text-xs leading-5 text-amber-800">
              Turn this off temporarily when the kitchen is closed or unable to accept orders.
              The menu remains visible, but customers cannot add or submit items.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-lg border border-stone-200 p-4 sm:col-span-2">
          <input
            className="mt-1"
            defaultChecked={restaurant.status_notifications_enabled !== false}
            disabled={!canWrite}
            name="status_notifications_enabled"
            type="checkbox"
          />
          <span>
            <span className="block text-sm font-black">
              Send order status updates to customers on WhatsApp
            </span>
            <span className="mt-1 block text-xs leading-5 text-stone-500">
              Customers who ordered via WhatsApp get a free message when their order is
              accepted, ready, out for delivery, completed, or cancelled. Sent only inside
              the free 24-hour reply window — never billed.
            </span>
          </span>
        </label>
        <fieldset className="rounded-lg border border-stone-200 p-4 sm:col-span-2">
          <legend className="px-1 text-sm font-bold">Shift-close marketplaces</legend>
          <p className="mt-1 text-xs leading-5 text-stone-500">
            Select the delivery platforms staff must reconcile before closing a shift.
            These are manual operational totals, not settlement figures.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {shiftMarketplaceChannels.map((channel) => (
              <label className="flex items-center gap-2 text-sm font-bold" key={channel}>
                <input
                  defaultChecked={enabledMarketplaces.includes(channel)}
                  disabled={!canWrite}
                  name="shift_marketplace_channels"
                  type="checkbox"
                  value={channel}
                />
                {shiftMarketplaceLabels[channel]}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-start gap-3 rounded-lg border border-stone-200 p-4 sm:col-span-2">
          <input
            className="mt-1"
            defaultChecked={restaurant.blind_cash_count !== false}
            disabled={!canWrite}
            name="blind_cash_count"
            type="checkbox"
          />
          <span>
            <span className="block text-sm font-black">Blind cash count at shift close</span>
            <span className="mt-1 block text-xs leading-5 text-stone-500">
              Staff count and lock the drawer before they see expected cash, so a count
              can&apos;t be adjusted to match. To hide expected cash from manager and owner logins
              too, set an expected cash passcode below.
            </span>
          </span>
        </label>
        <div className="sm:col-span-2">
          <WeeklyHoursFields
            canWrite={canWrite}
            enabled={restaurant.opening_hours_enabled === true}
            openingHours={restaurant.opening_hours}
            timeZone={restaurant.time_zone}
          />
        </div>
        <label className="flex items-start gap-3 rounded-lg border border-stone-200 p-4 sm:col-span-2">
          <input
            className="mt-1"
            defaultChecked={restaurant.public_reviews_enabled === true}
            disabled={!canWrite}
            name="public_reviews_enabled"
            type="checkbox"
          />
          <span>
            <span className="block text-sm font-black">Show verified reviews publicly</span>
            <span className="mt-1 block text-xs leading-5 text-stone-500">
              The overall rating includes every verified submission. Only approved written comments
              are displayed on the customer menu.
            </span>
          </span>
        </label>
        <label className="block">
          <span className="text-sm font-bold">Active</span>
          <div className="mt-3">
            <input defaultChecked={restaurant.is_active} disabled={!canWrite} name="is_active" type="checkbox" />
          </div>
        </label>
        <label className="block">
          <span className="text-sm font-bold">Delivery fee</span>
          <input className="focus-ring mt-1 w-full rounded-lg border border-stone-200 px-3 py-2" defaultValue={restaurant.delivery_fee} disabled={!canWrite} min="0" name="delivery_fee" step="0.01" type="number" required />
        </label>
        <label className="block">
          <span className="text-sm font-bold">Minimum order</span>
          <input className="focus-ring mt-1 w-full rounded-lg border border-stone-200 px-3 py-2" defaultValue={restaurant.minimum_order_amount} disabled={!canWrite} min="0" name="minimum_order_amount" step="0.01" type="number" required />
        </label>
        <label className="block">
          <span className="text-sm font-bold">Staff discount limit (%)</span>
          <input className="focus-ring mt-1 w-full rounded-lg border border-stone-200 px-3 py-2" defaultValue={restaurant.staff_discount_max_percent ?? 10} disabled={!canWrite} max="100" min="0" name="staff_discount_max_percent" step="0.5" type="number" />
          <span className="mt-1 block text-xs text-stone-500">Most a cashier (staff role) can take off an order at the POS. Owners and managers have no limit.</span>
        </label>
        <label className="block">
          <span className="text-sm font-bold">Aggregator commission rate (%)</span>
          <input
            className="focus-ring mt-1 w-full rounded-lg border border-stone-200 px-3 py-2"
            defaultValue={restaurant.commission_rate ?? ""}
            disabled={!canWrite}
            inputMode="decimal"
            max="100"
            min="0"
            name="commission_rate"
            placeholder="27"
            step="0.5"
            type="number"
          />
          <span className="mt-1 block text-xs font-medium text-stone-500">
            What Talabat used to charge on delivery orders. Drives the
            &ldquo;commission kept&rdquo; figure on your dashboard. Leave blank to
            use the 27% default.
          </span>
        </label>
        <label className="block sm:col-span-2">
          <span className="text-sm font-bold">Address</span>
          <textarea className="focus-ring mt-1 min-h-24 w-full rounded-lg border border-stone-200 px-3 py-2" defaultValue={restaurant.address ?? ""} disabled={!canWrite} name="address" />
        </label>
        <label className="block sm:col-span-2">
          <span className="text-sm font-bold">Address in Arabic</span>
          <textarea className="focus-ring mt-1 min-h-24 w-full rounded-lg border border-stone-200 px-3 py-2 text-right" defaultValue={restaurant.address_ar ?? ""} dir="rtl" disabled={!canWrite} name="address_ar" />
        </label>
        <label className="block sm:col-span-2">
          <span className="text-sm font-bold">Arabic subtitle / cuisine tags</span>
          <input className="focus-ring mt-1 w-full rounded-lg border border-stone-200 px-3 py-2 text-right" defaultValue={restaurant.subtitle_ar ?? ""} dir="rtl" disabled={!canWrite} name="subtitle_ar" placeholder="مثال: كرك، برجر، شاورما" />
        </label>
        <fieldset className="rounded-lg border border-stone-200 p-4 sm:col-span-2">
          <legend className="px-1 text-sm font-bold">Delivery area</legend>
          <p className="mt-1 text-xs leading-5 text-stone-500">
            Set your restaurant location and a delivery radius to block delivery orders from
            customers outside range. To get the coordinates, open{" "}
            <a
              className="font-bold text-leaf underline"
              href="https://www.google.com/maps"
              rel="noreferrer"
              target="_blank"
            >
              Google Maps
            </a>
            , right-click your restaurant and click the latitude, longitude pair to copy it.
            Leave the radius empty for unlimited delivery (default).
          </p>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <label className="block">
              <span className="text-sm font-bold">Latitude</span>
              <input
                className="focus-ring mt-1 w-full rounded-lg border border-stone-200 px-3 py-2"
                defaultValue={restaurant.latitude ?? ""}
                disabled={!canWrite}
                inputMode="decimal"
                name="latitude"
                placeholder="25.4052"
                step="any"
                type="number"
              />
            </label>
            <label className="block">
              <span className="text-sm font-bold">Longitude</span>
              <input
                className="focus-ring mt-1 w-full rounded-lg border border-stone-200 px-3 py-2"
                defaultValue={restaurant.longitude ?? ""}
                disabled={!canWrite}
                inputMode="decimal"
                name="longitude"
                placeholder="55.5136"
                step="any"
                type="number"
              />
            </label>
            <label className="block">
              <span className="text-sm font-bold">Delivery radius (km)</span>
              <input
                className="focus-ring mt-1 w-full rounded-lg border border-stone-200 px-3 py-2"
                defaultValue={restaurant.delivery_radius_km ?? ""}
                disabled={!canWrite}
                inputMode="decimal"
                min="0"
                name="delivery_radius_km"
                placeholder="No limit"
                step="0.1"
                type="number"
              />
            </label>
          </div>
        </fieldset>
      </div>
      <button className="focus-ring mt-5 rounded-lg bg-leaf px-5 py-3 font-bold text-white disabled:opacity-50" disabled={!canWrite} type="submit">
        Save settings
      </button>
      <p className="mt-4 text-sm leading-6 text-stone-500">
        Future subscription billing and multi-branch support can attach to this restaurant settings area.
      </p>
    </form>
  );
}
