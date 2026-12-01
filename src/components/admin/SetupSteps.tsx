"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

import {
  saveSetupFulfilmentAction,
  saveSetupHoursAction,
  type SetupStepState
} from "@/app/admin/setup/actions";
import { BrandImageUploader } from "@/components/shared/BrandImageUploader";
import { weekDayLabels, weekDays, type WeekDay } from "@/lib/opening-hours";

const inputClass =
  "focus-ring mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-stone-900";

function StepFooter({ pending, skipHref }: { pending: boolean; skipHref: string }) {
  return (
    <div className="mt-6 flex items-center justify-between gap-3">
      <Link
        className="focus-ring rounded-full border border-stone-200 bg-white px-5 py-2.5 text-sm font-bold text-stone-700"
        href={skipHref}
      >
        Skip
      </Link>
      <button
        className="focus-ring inline-flex items-center gap-2 rounded-full bg-leaf px-6 py-2.5 text-sm font-black text-white disabled:opacity-60"
        disabled={pending}
        type="submit"
      >
        {pending ? <Loader2 className="animate-spin" size={16} /> : null}
        Continue
      </button>
    </div>
  );
}

function Toggle({
  name,
  label,
  hint,
  checked,
  onChange,
  children
}: {
  name: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4">
      <label className="flex cursor-pointer items-center justify-between gap-4">
        <span>
          <span className="block font-bold text-stone-900">{label}</span>
          {hint ? <span className="mt-0.5 block text-sm text-stone-500">{hint}</span> : null}
        </span>
        <input
          checked={checked}
          className="peer sr-only"
          name={name}
          onChange={(event) => onChange(event.target.checked)}
          type="checkbox"
        />
        <span
          aria-hidden="true"
          className="relative h-7 w-12 shrink-0 rounded-full bg-stone-300 transition peer-checked:bg-leaf peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500 after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5"
        />
      </label>
      {checked && children ? <div className="mt-4 border-t border-stone-100 pt-4">{children}</div> : null}
    </div>
  );
}

function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700" role="alert">
      {error}
    </p>
  ) : null;
}

export function SetupFulfilmentStep({
  currencyCode,
  initial
}: {
  currencyCode: string;
  initial: {
    pickup: boolean;
    delivery: boolean;
    carPickup: boolean;
    dineIn: boolean;
    deliveryFee: number;
    minimumOrder: number;
  };
}) {
  const [state, formAction, pending] = useActionState<SetupStepState, FormData>(
    saveSetupFulfilmentAction,
    { error: null }
  );
  const [pickup, setPickup] = useState(initial.pickup);
  const [delivery, setDelivery] = useState(initial.delivery);
  const [carPickup, setCarPickup] = useState(initial.carPickup);
  const [dineIn, setDineIn] = useState(initial.dineIn);

  return (
    <form action={formAction}>
      <div className="space-y-3">
        <Toggle checked={pickup} label="Takeaway" hint="Customers collect at the counter." name="pickup_enabled" onChange={setPickup} />
        <Toggle checked={delivery} label="Delivery" hint="You or your rider deliver." name="delivery_enabled" onChange={setDelivery}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-bold text-stone-800">
              Delivery fee ({currencyCode})
              <input className={inputClass} defaultValue={initial.deliveryFee} inputMode="decimal" min="0" name="delivery_fee" step="0.5" type="number" />
            </label>
            <label className="block text-sm font-bold text-stone-800">
              Minimum order ({currencyCode})
              <input className={inputClass} defaultValue={initial.minimumOrder} inputMode="decimal" min="0" name="minimum_order_amount" step="1" type="number" />
            </label>
          </div>
          <p className="mt-2 text-xs text-stone-500">Use 0 for free delivery or no minimum. Delivery area can be set later in Settings.</p>
        </Toggle>
        <Toggle checked={carPickup} label="Pickup from car" hint="Customers order and wait outside." name="car_pickup_enabled" onChange={setCarPickup} />
        <Toggle checked={dineIn} label="Dine-in" hint="Customers order at the table." name="dine_in_enabled" onChange={setDineIn} />
      </div>
      {/* The fee fields only exist while delivery is on; keep the saved values otherwise. */}
      {!delivery ? (
        <>
          <input name="delivery_fee" type="hidden" value={initial.deliveryFee} />
          <input name="minimum_order_amount" type="hidden" value={initial.minimumOrder} />
        </>
      ) : null}
      <ErrorLine error={state.error} />
      <StepFooter pending={pending} skipHref="/admin/setup?step=2" />
    </form>
  );
}

export function SetupBrandStep({
  logoUrl,
  initial
}: {
  logoUrl: string | null;
  initial: { alwaysOpen: boolean; open: string; close: string; closedDays: WeekDay[] };
}) {
  const [state, formAction, pending] = useActionState<SetupStepState, FormData>(saveSetupHoursAction, {
    error: null
  });
  const [alwaysOpen, setAlwaysOpen] = useState(initial.alwaysOpen);

  return (
    <form action={formAction}>
      <div className="rounded-2xl border border-stone-200 bg-white p-4">
        <BrandImageUploader canWrite currentUrl={logoUrl} kind="logo" />
        <p className="mt-2 text-xs text-stone-500">Shown at the top of your menu. A photo saves as soon as you choose it.</p>
      </div>

      <fieldset className="mt-3 rounded-2xl border border-stone-200 bg-white p-4">
        <legend className="sr-only">Opening hours</legend>
        <p className="font-bold text-stone-900">Opening hours</p>
        <p className="mt-0.5 text-sm text-stone-500">Customers can&apos;t order while you&apos;re closed.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-stone-200 px-3 py-2.5 has-[:checked]:border-leaf has-[:checked]:bg-emerald-50">
            <input checked={alwaysOpen} name="hours_mode" onChange={() => setAlwaysOpen(true)} type="radio" value="always" />
            <span className="text-sm font-bold">Open all day, every day</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-stone-200 px-3 py-2.5 has-[:checked]:border-leaf has-[:checked]:bg-emerald-50">
            <input checked={!alwaysOpen} name="hours_mode" onChange={() => setAlwaysOpen(false)} type="radio" value="set" />
            <span className="text-sm font-bold">Set my hours</span>
          </label>
        </div>
        {!alwaysOpen ? (
          <div className="mt-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-bold text-stone-800">
                Opens
                <input className={inputClass} defaultValue={initial.open} name="open_time" required type="time" />
              </label>
              <label className="block text-sm font-bold text-stone-800">
                Closes
                <input className={inputClass} defaultValue={initial.close} name="close_time" required type="time" />
              </label>
            </div>
            <p className="mt-2 text-xs text-stone-500">Closing after midnight is fine, for example 10:00 to 02:00.</p>
            <p className="mt-4 text-sm font-bold text-stone-800">Closed on</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {weekDays.map((day) => (
                <label
                  className="cursor-pointer rounded-full border border-stone-200 px-3 py-1.5 text-sm has-[:checked]:border-rose-300 has-[:checked]:bg-rose-50 has-[:checked]:text-rose-800"
                  key={day}
                >
                  <input className="sr-only" defaultChecked={initial.closedDays.includes(day)} name="closed_days" type="checkbox" value={day} />
                  {weekDayLabels[day].slice(0, 3)}
                </label>
              ))}
            </div>
          </div>
        ) : null}
      </fieldset>
      <ErrorLine error={state.error} />
      <StepFooter pending={pending} skipHref="/admin?welcome=1" />
    </form>
  );
}
