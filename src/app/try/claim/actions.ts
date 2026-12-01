"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  checkStoreSlug,
  getClaimableDemo,
  type StoreSlugCheck
} from "@/app/try/claim/claimable-demo";
import { demoClaimCookieName, hashDemoClaimToken } from "@/lib/demo-claim";
import { countryProfileFields, getCountryProfile } from "@/lib/localization";
import { revalidatePublicRestaurantCache } from "@/lib/public-cache";
import { inviteRestaurantUser } from "@/lib/restaurant-invitations";
import { parseGoLiveSettings } from "@/lib/go-live-settings";
import { markOnboardingTasksComplete } from "@/lib/onboarding-progress";
import { sendOwnerVerificationEmail, startInstantOwnerSession } from "@/lib/instant-owner-access";
import { accessTokenCookieName, refreshTokenCookieName } from "@/lib/auth-cookies";
import { normalizeStoreSlug, storeSlugError } from "@/lib/store-slug";
import { getSupabaseAdmin } from "@/lib/supabase";
import { normalizeWhatsAppNumber } from "@/lib/whatsapp";
import { FOUNDER_WHATSAPP_NUMBER } from "@/lib/demo-store";
import { recordOnboardingEvent } from "@/lib/onboarding-events";

// Everything the owner typed, echoed back on error so React's post-action
// form reset restores it instead of wiping a long form. Multi-value fields
// (closed days) are joined with commas.
export type ClaimFormValues = Record<string, string>;

/**
 * Live store-link check for the claim form. Only answers for a browser that
 * holds a valid demo claim, so it can't be used to probe slugs at large.
 */
export async function checkClaimSlugAction(raw: string): Promise<StoreSlugCheck | null> {
  const demo = await getClaimableDemo();
  if (!demo) {
    return null;
  }
  return checkStoreSlug(String(raw ?? "").slice(0, 80), demo.id);
}

export type ClaimFormState = {
  error: string | null;
  values: ClaimFormValues;
};

const echoedFields = [
  "owner_email",
  "whatsapp_number",
  "slug",
  "accepting_orders",
  "delivery_enabled",
  "pickup_enabled",
  "car_pickup_enabled",
  "dine_in_enabled",
  "delivery_fee",
  "minimum_order_amount",
  "delivery_radius_km",
  "latitude",
  "longitude",
  "location_text",
  "address",
  "hours_mode",
  "open_time",
  "close_time"
];

function field(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function safeClaimDatabaseError(message: string | undefined) {
  if (message?.includes("already assigned to another restaurant")) {
    return "This email is already assigned to another restaurant.";
  }
  if (message?.includes("invalid or has expired")) {
    return "This private claim session is invalid or has expired. Build the demo again on this device.";
  }
  if (message?.includes("store link is already taken") || message?.includes("restaurants_slug_key")) {
    return "That store link is already taken. Try another one.";
  }
  if (message?.includes("valid store link")) {
    return "Choose a valid store link: lowercase letters, numbers and hyphens.";
  }
  return "Your restaurant could not be claimed right now. Try again in a moment.";
}

export async function claimDemoRestaurantAction(
  _previous: ClaimFormState,
  formData: FormData
): Promise<ClaimFormState> {
  const values: ClaimFormValues = Object.fromEntries(
    echoedFields.map((name) => [name, field(formData, name).slice(0, 300)])
  );
  values.owner_email = values.owner_email.toLowerCase().slice(0, 254);
  values.whatsapp_number = values.whatsapp_number.slice(0, 20);
  values.slug = normalizeStoreSlug(values.slug);
  values.accepting_orders = formData.get("accepting_orders") === "on" ? "on" : "off";
  values.closed_days = formData.getAll("closed_days").map(String).join(",").slice(0, 100);
  const fail = (error: string): ClaimFormState => ({ error, values });

  const admin = getSupabaseAdmin();
  const demo = await getClaimableDemo();
  if (!admin || !demo) {
    return fail("This private claim session is missing or has expired. Build the demo again on this device.");
  }

  const email = values.owner_email;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return fail("Enter a valid owner email address.");
  }

  // Country is fixed by the demo build: the AI read prices in that currency.
  const country = getCountryProfile(demo.countryCode);
  const whatsappNumber = normalizeWhatsAppNumber(values.whatsapp_number, country.phoneCountryCode);
  if (!whatsappNumber) {
    return fail(`Enter a valid ${country.countryName} WhatsApp number.`);
  }
  if (whatsappNumber === FOUNDER_WHATSAPP_NUMBER) {
    return fail("Enter your restaurant's own WhatsApp number, not the demo number.");
  }

  const slugError = storeSlugError(values.slug);
  if (slugError) {
    return fail(slugError);
  }

  // Validate the go-live settings before claiming, so a typo never leaves a
  // half-configured store behind.
  const goLive = parseGoLiveSettings(formData);
  if (!goLive.ok) {
    return fail(goLive.error);
  }

  // Friendly early check; the RPC re-checks under its lock and the unique
  // constraint is the final guard.
  const { data: slugOwner } = await admin
    .from("restaurants")
    .select("id")
    .eq("slug", values.slug)
    .neq("id", demo.id)
    .maybeSingle();
  if (slugOwner) {
    return fail("That store link is already taken. Try another one.");
  }

  const localization = countryProfileFields(demo.countryCode);
  const { data: restaurantId, error } = await admin.rpc("claim_demo_restaurant", {
    target_restaurant_id: demo.id,
    submitted_claim_token_hash: hashDemoClaimToken(demo.claimToken),
    submitted_owner_email: email,
    submitted_whatsapp_number: whatsappNumber,
    submitted_country_code: localization.country_code,
    submitted_currency_code: localization.currency_code,
    submitted_locale: localization.locale,
    submitted_phone_country_code: localization.phone_country_code,
    submitted_time_zone: localization.time_zone,
    submitted_slug: values.slug
  });

  if (error || !restaurantId) {
    return fail(safeClaimDatabaseError(error?.message));
  }

  await recordOnboardingEvent(
    String(restaurantId),
    "restaurant_claimed",
    "claim_action"
  );

  const cookieStore = await cookies();
  // Cookies set before the review step used path "/try/claim"; those are
  // left to expire. They're inert: the claim RPC already nulled the proof.
  cookieStore.set(demoClaimCookieName, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/try",
    maxAge: 0
  });

  // The claim is committed; apply the go-live settings to the claimed tenant
  // only. A failure here must not undo the claim — the owner can finish in
  // Settings, and the success page says so.
  const { error: settingsError } = await admin
    .from("restaurants")
    .update({ ...goLive.settings,
      accepting_orders: values.accepting_orders === "on",
      updated_at: new Date().toISOString()
    })
    .eq("id", String(restaurantId))
    .eq("is_demo", false);
  if (settingsError) {
    console.error("WhatsOrder go-live settings save failed", {
      restaurantId: String(restaurantId),
      message: settingsError.message
    });
  } else {
    await markOnboardingTasksComplete(String(restaurantId), ["fulfilment_settings"]);
  }

  // Clear both the throwaway demo link and the new permanent one.
  revalidatePublicRestaurantCache({ id: demo.id, slug: demo.slug });
  revalidatePublicRestaurantCache({ id: demo.id, slug: values.slug });
  revalidatePath(`/r/${demo.slug}`);
  revalidatePath(`/r/${values.slug}`);
  revalidatePath("/super-admin/restaurants");

  // Instant access: a brand-new owner goes straight to their dashboard and
  // confirms the email from there. Existing accounts (or any failure) take
  // the original emailed-invite path below.
  const instant = await startInstantOwnerSession(admin, String(restaurantId), email);
  if (instant.ok) {
    const sessionCookie = {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/"
    } as const;
    cookieStore.set(accessTokenCookieName, instant.accessToken, {
      ...sessionCookie,
      maxAge: Math.max(60, instant.expiresIn)
    });
    cookieStore.set(refreshTokenCookieName, instant.refreshToken, {
      ...sessionCookie,
      maxAge: 60 * 60 * 24 * 30
    });
    await sendOwnerVerificationEmail(email);
    // Two short, skippable setup steps (delivery, then logo and hours),
    // then the "You're live" card.
    redirect("/admin/setup");
  }
  console.info("WhatsOrder instant owner access skipped", {
    restaurantId: String(restaurantId),
    reason: instant.reason
  });

  const invitation = await inviteRestaurantUser(
    admin,
    String(restaurantId),
    email,
    "restaurant_admin"
  );

  const linkParam = `&link=${encodeURIComponent(values.slug)}${settingsError ? "&settings=0" : ""}`;
  if (!invitation.ok) {
    redirect(
      `/try/claim?claimed=1${linkParam}&invite_error=${encodeURIComponent(
        "Your restaurant is secured, but the activation email could not be sent. WhatsOrder support can resend it without changing your store."
      )}`
    );
  }

  redirect(`/try/claim?sent=1${linkParam}`);
}
