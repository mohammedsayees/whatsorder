"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { ONBOARDING_TEST_SOURCE, sanitizeAttributionSource } from "@/lib/attribution";
import { isEatsAttributionSource } from "@/lib/eats";
import { checkEatsAutoPause } from "@/lib/eats-admin-data";
import { reportError } from "@/lib/error-monitoring";
import { sendNewOrderDashboardPush } from "@/lib/dashboard-push";
import {
  getMenu,
  getMenuOffers,
  getMenuOptionCatalog,
  getRestaurantBySlug
} from "@/lib/data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { checkPendingOrderCaps } from "@/lib/pending-order-caps";
import {
  buildWhatsAppAppUrl,
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  normalizeCustomerPhone
} from "@/lib/whatsapp";
import { getCustomerLanguage } from "@/lib/customer-i18n";
import { isRestaurantOpen } from "@/lib/opening-hours";
import { isValidCustomerPhone, parseAndValidateCart } from "@/lib/security";
import { verifyCartAgainstMenu } from "@/lib/order-pricing";
import { evaluatePromoCode } from "@/lib/promo-code-data";
import {
  normalizePromoCode,
  promoErrorFromDatabase,
  PROMO_ERRORS,
  type PromoTerms
} from "@/lib/promo-codes";
import { loyaltyLineForOrder } from "@/lib/loyalty-progress";
import {
  getConfiguredWebPushPublicKey,
  setOrderPushAuthorization
} from "@/lib/push-auth";
import { isFulfilmentEnabled } from "@/lib/fulfilment";
import { evaluateDeliveryRange } from "@/lib/geo";
import { formatCurrency } from "@/lib/currency";
import { getRestaurantAdminSession } from "@/lib/super-admin-auth";
import { requestOrigin } from "@/lib/request-origin";
import { checkoutUrlForOrder, getOnlinePaymentAccount } from "@/lib/stripe/order-payments";
import {
  meetsOnlinePaymentMinimum,
  ONLINE_PAYMENT_METHOD,
  onlinePaymentMinimum
} from "@/lib/stripe/order-payment-rules";
import type { CartLine, FulfilmentType, PaymentMethod } from "@/lib/types";

type CreateOrderResult =
  | {
      ok: true;
      onboardingTest: boolean;
      orderId: string;
      confirmationUrl: string | null;
      /** Stripe Checkout page for "Pay online" orders. */
      paymentUrl: string | null;
      webPushPublicKey: string | null;
      whatsappUrl: string;
      whatsappAppUrl: string;
    }
  | { ok: false; error: string; fallbackWhatsappUrl?: string };

function stringValue(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function limitedStringValue(formData: FormData, key: string, maxLength: number) {
  return stringValue(formData, key).slice(0, maxLength);
}

function decimalValue(formData: FormData, key: string) {
  const raw = stringValue(formData, key);
  if (!raw) {
    return null;
  }

  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

type OrderRateLimitResult = "allowed" | "blocked" | "unavailable";

async function checkOrderRateLimit(
  restaurantId: string,
  scope: "order" | "promo" = "order"
): Promise<OrderRateLimitResult> {
  const requestHeaders = await headers();
  const forwardedFor = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = requestHeaders.get("x-real-ip")?.trim();
  // Vercel supplies x-real-ip; use forwarded-for only as a compatibility
  // fallback for non-Vercel deployments.
  const clientIp = realIp || forwardedFor;

  if (!clientIp) {
    return process.env.NODE_ENV === "production" ? "unavailable" : "allowed";
  }

  const supabase = getSupabaseAdmin();

  if (!supabase) {
    return process.env.NODE_ENV === "production" ? "unavailable" : "allowed";
  }

  // Promo checks use their own bucket so trying a code never eats into the
  // order allowance (and vice versa), and codes cannot be guessed quickly.
  const fingerprint = createHash("sha256")
    .update(scope === "order" ? `${restaurantId}:${clientIp}` : `${restaurantId}:promo:${clientIp}`)
    .digest("hex");
  const { data, error } = await supabase.rpc("check_order_submission_rate_limit", {
    target_restaurant_id: restaurantId,
    target_client_fingerprint: fingerprint,
    attempt_limit: scope === "order" ? 8 : 15,
    window_size_seconds: 600
  });

  if (error) {
    console.error("WhatsOrder order rate-limit check unavailable", {
      code: error.code,
      message: error.message,
      restaurantId
    });
    return process.env.NODE_ENV === "production" ? "unavailable" : "allowed";
  }

  return data === true ? "allowed" : "blocked";
}

export async function createOrderAction(
  restaurantSlug: string,
  formData: FormData
): Promise<CreateOrderResult> {
  const restaurant = await getRestaurantBySlug(restaurantSlug);

  if (!restaurant) {
    return { ok: false, error: "Restaurant not found." };
  }

  const onboardingRequested = stringValue(formData, "onboarding_test") === "true";
  const onboardingSession = onboardingRequested
    ? await getRestaurantAdminSession()
    : null;
  const onboardingTest =
    onboardingSession?.restaurantId === restaurant.id &&
    onboardingSession.role !== "staff";

  if (restaurant.accepting_orders === false) {
    return {
      ok: false,
      error: "This restaurant is temporarily not accepting new orders."
    };
  }

  if (
    !isRestaurantOpen(
      restaurant.opening_hours_enabled,
      restaurant.opening_hours,
      new Date(),
      restaurant.time_zone
    )
  ) {
    return {
      ok: false,
      error: "This restaurant is currently closed. Please order during opening hours."
    };
  }

  let items: CartLine[] = [];

  try {
    items = parseAndValidateCart(stringValue(formData, "items"));
  } catch {
    return { ok: false, error: "Your cart could not be read. Please refresh and try again." };
  }

  if (items.length === 0) {
    return { ok: false, error: "Your cart is empty or exceeds the allowed order size." };
  }

  const rateLimit = await checkOrderRateLimit(restaurant.id);
  if (rateLimit === "blocked") {
    return {
      ok: false,
      error: "Too many order attempts were received. Please wait a few minutes and try again."
    };
  }
  if (rateLimit === "unavailable") {
    return {
      ok: false,
      error: "Ordering is temporarily unavailable. Please try again in a moment."
    };
  }

  let menu: Awaited<ReturnType<typeof getMenu>>;
  let offers: Awaited<ReturnType<typeof getMenuOffers>>;
  let optionCatalog: Awaited<ReturnType<typeof getMenuOptionCatalog>>;
  try {
    // failClosed: never price an order against an empty option catalog.
    [menu, offers, optionCatalog] = await Promise.all([
      getMenu(restaurant.id),
      getMenuOffers(restaurant.id),
      getMenuOptionCatalog(restaurant.id, { failClosed: true })
    ]);
  } catch {
    return {
      ok: false,
      error: "Ordering is temporarily unavailable. Please try again in a moment."
    };
  }
  const verifiedCart = verifyCartAgainstMenu(items, menu, offers, optionCatalog);

  if (!verifiedCart.ok) {
    return { ok: false, error: verifiedCart.error };
  }

  const verifiedItems = verifiedCart.items;

  const customerName = limitedStringValue(formData, "customer_name", 120);
  const submittedCustomerPhone = limitedStringValue(
    formData,
    "customer_phone",
    24
  );
  const customerPhone = normalizeCustomerPhone(
    submittedCustomerPhone,
    restaurant.phone_country_code
  );
  const fulfilmentType = limitedStringValue(
    formData,
    "fulfilment_type",
    30
  ) as FulfilmentType;
  const carPlateNumber = limitedStringValue(formData, "car_plate_number", 40);
  const carDescription = limitedStringValue(formData, "car_description", 120);
  const tableNumber = limitedStringValue(formData, "table_number", 40);
  const deliveryArea = limitedStringValue(formData, "delivery_area", 120);
  const deliveryAddress = limitedStringValue(formData, "delivery_address", 500);
  const deliveryLandmark = limitedStringValue(formData, "delivery_landmark", 250);
  const deliveryLatitude = decimalValue(formData, "delivery_latitude");
  const deliveryLongitude = decimalValue(formData, "delivery_longitude");
  const submittedMapsUrl = limitedStringValue(formData, "delivery_google_maps_url", 500);
  const deliveryGoogleMapsUrl =
    submittedMapsUrl ||
    (deliveryLatitude !== null && deliveryLongitude !== null
      ? `https://www.google.com/maps?q=${deliveryLatitude},${deliveryLongitude}`
      : "");
  const deliveryPlaceId = limitedStringValue(formData, "delivery_place_id", 250);
  // Future Google Places Autocomplete can populate delivery_address_text and delivery_place_id here.
  const deliveryAddressText =
    limitedStringValue(formData, "delivery_address_text", 500) || deliveryAddress;
  const notes = limitedStringValue(formData, "notes", 1000);
  const paymentMethod = stringValue(formData, "payment_method") as PaymentMethod;
  const orderLanguage = getCustomerLanguage(formData.get("order_language"));
  // The owner's own guided test order is tagged so reports can leave it out;
  // a customer link can never claim that tag.
  const linkSource = sanitizeAttributionSource(formData.get("attribution_source"));
  const attributionSource = onboardingTest
    ? ONBOARDING_TEST_SOURCE
    : linkSource === ONBOARDING_TEST_SOURCE
      ? null
      : linkSource;
  const consentOrderProcessing = formData.get("consent_order_processing") === "on";
  const consentMarketing = formData.get("consent_marketing") === "on";
  const submissionToken = limitedStringValue(formData, "submission_token", 100);

  if (!customerName || !customerPhone) {
    return { ok: false, error: "Please complete your contact details." };
  }

  if (
    !isValidCustomerPhone(submittedCustomerPhone) ||
    !isValidCustomerPhone(customerPhone)
  ) {
    return { ok: false, error: "Please enter a valid phone number." };
  }

  if (!isFulfilmentEnabled(restaurant, fulfilmentType)) {
    return { ok: false, error: "Please choose an available order type." };
  }

  if (fulfilmentType === "delivery" && (!deliveryArea || !deliveryAddress)) {
    return { ok: false, error: "Please complete your delivery details." };
  }

  // Optional delivery-radius gate. This is the real enforcement — the client
  // check is UX only and can be bypassed. No-op when the restaurant has no
  // radius set (backward-compatible).
  if (fulfilmentType === "delivery") {
    const range = evaluateDeliveryRange(restaurant, {
      latitude: deliveryLatitude,
      longitude: deliveryLongitude
    });

    if (range.enforced && !range.withinRange) {
      const radiusKm = restaurant.delivery_radius_km ?? 0;
      const error =
        range.distanceKm === null
          ? `${restaurant.name} only delivers within ${radiusKm} km. Please share your current location to confirm you're in range, or choose pickup or dine-in.`
          : `Sorry — you're outside ${restaurant.name}'s delivery area (${radiusKm} km). You're about ${range.distanceKm.toFixed(
              1
            )} km away. You can still order for pickup or dine-in.`;
      return { ok: false, error };
    }
  }

  if (fulfilmentType === "car_pickup" && !carPlateNumber) {
    return { ok: false, error: "Please enter your car plate number." };
  }

  if (fulfilmentType === "dine_in" && !tableNumber) {
    return { ok: false, error: "Please enter your table number." };
  }

  const allowedPaymentMethods: PaymentMethod[] =
    restaurant.country_code === "IN"
      ? ["Cash on Delivery", "Card on Delivery", "UPI"]
      : ["Cash on Delivery", "Card on Delivery"];
  const payOnline = paymentMethod === ONLINE_PAYMENT_METHOD;

  if (payOnline) {
    // Server-side gate: only when the restaurant's own Stripe account can
    // take card payments right now.
    if (!(await getOnlinePaymentAccount(restaurant))) {
      return {
        ok: false,
        error: "Online payment isn't available right now. Please choose another payment method."
      };
    }
  } else if (!allowedPaymentMethods.includes(paymentMethod)) {
    return { ok: false, error: "Please choose a payment method." };
  }

  if (!consentOrderProcessing) {
    return { ok: false, error: "Please accept order processing consent to continue." };
  }

  if (!submissionToken) {
    return { ok: false, error: "This checkout session is invalid. Please refresh and try again." };
  }

  const subtotal = verifiedItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

  if (subtotal < restaurant.minimum_order_amount) {
    return {
      ok: false,
      error: `Minimum order amount is ${formatCurrency(
        restaurant.minimum_order_amount,
        restaurant
      )}.`
    };
  }

  const appliedDeliveryFee = fulfilmentType === "delivery" ? restaurant.delivery_fee : 0;

  // Promo code: checked on the server-priced subtotal (after the minimum
  // order check, which uses the pre-discount subtotal) and for this phone.
  // create_order_with_customer_v6 re-checks it under a lock when saving.
  const promoCode = normalizePromoCode(stringValue(formData, "promo_code"));
  let promo: { code: string; amount: number } | null = null;
  if (promoCode) {
    const evaluation = await evaluatePromoCode(restaurant.id, promoCode, subtotal, customerPhone);
    if (!evaluation.ok) {
      return {
        ok: false,
        error: evaluation.unavailable
          ? evaluation.error
          : `${evaluation.error} Remove the code to order without it.`
      };
    }
    promo = { code: evaluation.promo.code, amount: evaluation.amount };
  }
  const promoAmount = promo?.amount ?? 0;
  const total = Math.round((subtotal - promoAmount + appliedDeliveryFee) * 100) / 100;
  // Stripe cannot charge below its minimum (AED 2.00): refuse before saving,
  // so the customer never ends up with an order that can't be paid.
  if (payOnline && !meetsOnlinePaymentMinimum(total, restaurant.currency_code)) {
    return {
      ok: false,
      error: `Online payment starts from ${formatCurrency(
        onlinePaymentMinimum(restaurant.currency_code),
        restaurant
      )}. Please choose cash or card instead.`
    };
  }
  // Future payment gateway support can reserve an unpaid payment intent here before WhatsApp opens.
  const message = buildWhatsAppMessage({
    restaurant,
    customerName,
    customerPhone,
    fulfilmentType,
    carPlateNumber,
    carDescription,
    tableNumber,
    deliveryArea,
    deliveryAddress,
    deliveryLandmark,
    deliveryGoogleMapsUrl,
    notes,
    paymentMethod,
    items: verifiedItems,
    subtotal,
    deliveryFee: appliedDeliveryFee,
    total,
    promo,
    language: orderLanguage
  });
  const consentTimestamp = new Date().toISOString();
  const supabase = getSupabaseAdmin();

  if (!supabase) {
    return {
      ok: false,
      error: "This order was not saved to the dashboard. You can send it directly on WhatsApp.",
      fallbackWhatsappUrl: buildWhatsAppUrl(
        restaurant.whatsapp_number,
        message,
        restaurant.phone_country_code
      )
    };
  }

  // The cap check and the stamp-card line are independent reads, so they share
  // one round trip instead of two. The loyalty read returns no PII and is only
  // used once the caps allow the order (it is "" when loyalty is disabled).
  const [cap, loyaltyLine] = await Promise.all([
    checkPendingOrderCaps(supabase, {
      restaurantId: restaurant.id,
      customerPhone,
      submissionToken
    }),
    loyaltyLineForOrder(supabase, restaurant.id, customerPhone)
  ]);
  if (cap === "phone_limit") {
    return {
      ok: false,
      error: `You already have orders waiting for ${restaurant.name} to accept. Please wait for them to be confirmed before placing another.`
    };
  }
  if (cap === "restaurant_limit" || cap === "unavailable") {
    return {
      ok: false,
      error: "This restaurant is very busy right now. Please try again in a few minutes.",
      fallbackWhatsappUrl: buildWhatsAppUrl(
        restaurant.whatsapp_number,
        message,
        restaurant.phone_country_code
      )
    };
  }

  // Stamp-card progress line for the confirmation message — free-form, inside the 24h
  // WhatsApp service window.
  const whatsappMessage = loyaltyLine ? `${message}\n\n${loyaltyLine}` : message;

  const { data, error } = await supabase.rpc("create_order_with_customer_v6", {
    target_restaurant_id: restaurant.id,
    order_customer_name: customerName,
    order_customer_phone: customerPhone,
    order_fulfilment_type: fulfilmentType,
    order_car_plate_number: carPlateNumber || null,
    order_car_description: carDescription || null,
    order_table_number: tableNumber || null,
    order_delivery_area: fulfilmentType === "delivery" ? deliveryArea : null,
    order_delivery_address: fulfilmentType === "delivery" ? deliveryAddress : null,
    order_delivery_latitude: fulfilmentType === "delivery" ? deliveryLatitude : null,
    order_delivery_longitude: fulfilmentType === "delivery" ? deliveryLongitude : null,
    order_delivery_google_maps_url:
      fulfilmentType === "delivery" ? deliveryGoogleMapsUrl || null : null,
    order_delivery_place_id: fulfilmentType === "delivery" ? deliveryPlaceId || null : null,
    order_delivery_address_text:
      fulfilmentType === "delivery" ? deliveryAddressText || null : null,
    order_delivery_landmark: fulfilmentType === "delivery" ? deliveryLandmark || null : null,
    order_notes: notes || null,
    // Online orders start unpaid; the signed Stripe webhook records the payment.
    order_payment_method: payOnline ? null : paymentMethod,
    order_items: verifiedItems,
    order_subtotal: subtotal,
    order_delivery_fee: appliedDeliveryFee,
    order_total: total,
    order_whatsapp_message: whatsappMessage,
    order_consent_processing: consentOrderProcessing,
    order_consent_marketing: consentMarketing,
    order_consent_timestamp: consentTimestamp,
    order_submission_token: submissionToken,
    order_promo_code: promo?.code ?? null,
    order_discount_amount: promoAmount
  });

  // A promo the database refused (used up meanwhile, already used, changed):
  // nothing was saved. No WhatsApp fallback — its text carries the discount.
  const promoError = error ? promoErrorFromDatabase(error.message) : null;
  if (promoError) {
    return {
      ok: false,
      error: promoError === PROMO_ERRORS.changed
        ? promoError
        : `${promoError} Remove the code to order without it.`
    };
  }

  if (error) {
    console.error("WhatsOrder order persistence failed", {
      code: error.code,
      message: error.message,
      restaurantId: restaurant.id
    });
    const slug = restaurant.slug;
    after(() => reportError(error, { kind: "checkout.persist", path: `/r/${slug}/checkout` }));

    if (error.code === "PGRST202" || error.message.includes("Could not find the function")) {
      return {
        ok: false,
        error:
          "This order was not saved because a database update is pending. You can send it directly on WhatsApp.",
        fallbackWhatsappUrl: buildWhatsAppUrl(
          restaurant.whatsapp_number,
          whatsappMessage,
          restaurant.phone_country_code
        )
      };
    }

    return {
      ok: false,
      error: "This order was not saved to the dashboard. You can retry or send it directly on WhatsApp.",
      fallbackWhatsappUrl: buildWhatsAppUrl(
        restaurant.whatsapp_number,
        whatsappMessage,
        restaurant.phone_country_code
      )
    };
  }

  const persistedOrder = data as {
    order_id?: string;
    whatsapp_message?: string | null;
  } | null;
  const orderId = String(persistedOrder?.order_id ?? "");
  if (!orderId) {
    return {
      ok: false,
      error: "This order was saved, but its confirmation could not be loaded. Please contact the restaurant."
    };
  }
  if (attributionSource) {
    // Marketing attribution (e.g. a poster link). Deliberately outside the
    // order RPC: it runs after the response, is first-touch only (never
    // overwrites), and can never fail or slow the order.
    after(() => recordOrderAttribution(restaurant.id, orderId, attributionSource));
    if (isEatsAttributionSource(attributionSource)) {
      // WhatsOrder Eats auto-pause: earlier Eats orders left unaccepted for
      // 10+ minutes are counted now. After the response; never blocks or
      // fails the order.
      after(() =>
        checkEatsAutoPause(restaurant.id).catch((error) =>
          console.error("WhatsOrder Eats auto-pause check failed", { restaurantId: restaurant.id, error: String(error) })
        )
      );
    }
  }
  // "New order" alert on the dashboard app (owners/staff who turned it on).
  // After the response; never blocks or fails the order.
  after(() =>
    sendNewOrderDashboardPush({
      admin: getSupabaseAdmin(),
      restaurant,
      orderId,
      fulfilmentType,
      total
    }).catch(() => undefined)
  );
  const confirmationAuthorized = await setOrderPushAuthorization({
    orderId,
    restaurantId: restaurant.id
  });
  const persistedMessage = String(
    persistedOrder?.whatsapp_message ?? whatsappMessage
  );
  // Do not revalidate /r/[slug] here: the menu is edge-cached (force-static,
  // revalidate 300) and nothing on it depends on orders. Purging it on every
  // order made the next menu visitor wait for a full re-render from the origin.
  const paymentUrl = payOnline && confirmationAuthorized
    ? await startOnlinePayment(restaurant, orderId)
    : null;
  revalidatePath("/admin");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/customers");

  return {
    ok: true,
    onboardingTest,
    // Future WhatsApp Business API support can replace this click-to-WhatsApp URL with a template send.
    orderId,
    confirmationUrl: confirmationAuthorized
      ? `/r/${restaurant.slug}/thank-you?order=${encodeURIComponent(orderId)}`
      : null,
    paymentUrl,
    webPushPublicKey: getConfiguredWebPushPublicKey(),
    whatsappUrl: buildWhatsAppUrl(
      restaurant.whatsapp_number,
      persistedMessage,
      restaurant.phone_country_code
    ),
    whatsappAppUrl: buildWhatsAppAppUrl(
      restaurant.whatsapp_number,
      persistedMessage,
      restaurant.phone_country_code
    )
  };
}

/**
 * Marks the order as "Pay online" and opens a Stripe Checkout Session on the
 * restaurant's account. A Stripe failure never loses the order: the customer
 * lands on the order page, which offers "Pay now" again.
 */
async function startOnlinePayment(
  restaurant: NonNullable<Awaited<ReturnType<typeof getRestaurantBySlug>>>,
  orderId: string
): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { error } = await supabase
    .from("orders")
    .update({ online_payment_status: "pending" })
    .eq("restaurant_id", restaurant.id)
    .eq("id", orderId)
    .is("online_payment_status", null)
    .is("payment_method", null);
  if (error) {
    console.error("WhatsOrder online payment start failed", { code: error.code, restaurantId: restaurant.id });
    return null;
  }
  try {
    return await checkoutUrlForOrder({ restaurant, orderId, origin: await requestOrigin() });
  } catch (stripeError) {
    console.error("WhatsOrder Checkout Session failed", {
      restaurantId: restaurant.id,
      message: stripeError instanceof Error ? stripeError.message : "unknown"
    });
    const slug = restaurant.slug;
    after(() => reportError(stripeError, { kind: "checkout.stripe-session", path: `/r/${slug}/checkout` }));
    return null;
  }
}

async function recordOrderAttribution(
  restaurantId: string,
  orderId: string,
  source: string
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return;
  }
  const { error } = await supabase
    .from("orders")
    .update({ attribution_source: source })
    .eq("restaurant_id", restaurantId)
    .eq("id", orderId)
    .is("attribution_source", null);
  if (error) {
    console.error("WhatsOrder order attribution failed", {
      code: error.code,
      restaurantId
    });
  }
}

export type CheckPromoCodeResult =
  | { ok: true; terms: PromoTerms; amount: number }
  | { ok: false; error: string };

// The checkout's "Apply" button. Re-prices the cart like createOrderAction
// so the preview uses trusted prices; nothing is saved. Per-customer rules
// (already used, first order only) are checked again when the order is sent.
export async function checkPromoCodeAction(
  restaurantSlug: string,
  rawCode: string,
  itemsJson: string
): Promise<CheckPromoCodeResult> {
  const restaurant = await getRestaurantBySlug(restaurantSlug);
  if (!restaurant) {
    return { ok: false, error: "Restaurant not found." };
  }

  const code = normalizePromoCode(rawCode);
  if (!code) {
    return { ok: false, error: "Enter a promo code." };
  }

  const rateLimit = await checkOrderRateLimit(restaurant.id, "promo");
  if (rateLimit !== "allowed") {
    return { ok: false, error: "Too many attempts. Please wait a few minutes and try again." };
  }

  let items: CartLine[];
  try {
    items = parseAndValidateCart(itemsJson);
  } catch {
    return { ok: false, error: "Your cart could not be read. Please refresh and try again." };
  }
  if (items.length === 0) {
    return { ok: false, error: "Add items before applying a promo code." };
  }

  const [menu, offers, optionCatalog] = await Promise.all([
    getMenu(restaurant.id),
    getMenuOffers(restaurant.id),
    getMenuOptionCatalog(restaurant.id, { failClosed: true })
  ]);
  const verified = verifyCartAgainstMenu(items, menu, offers, optionCatalog);
  if (!verified.ok) {
    return { ok: false, error: verified.error };
  }

  const evaluation = await evaluatePromoCode(restaurant.id, code, verified.subtotal, null);
  if (!evaluation.ok) {
    return { ok: false, error: evaluation.error };
  }

  return { ok: true, terms: evaluation.terms, amount: evaluation.amount };
}
