"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/supabase";
import { requireSuperAdmin } from "@/lib/super-admin-auth";
import {
  assignPlan,
  changeStatusManually,
  issueCurrentPeriodInvoice,
  recordPayment,
  updateFeatureOverrides,
  voidInvoice,
  type BillingActor
} from "@/lib/billing-data";
import {
  OVERRIDABLE_FEATURES,
  PAYMENT_METHODS,
  type AiImageOverrideChoice,
  type FeatureOverrideChoice,
  type PlanFeatureFlag,
  type BillingInterval,
  type PaymentMethod,
  type SubscriptionStatus
} from "@/lib/billing";

const SUBSCRIPTION_STATUSES: SubscriptionStatus[] = [
  "trialing",
  "active",
  "past_due",
  "suspended",
  "cancelled"
];
const BILLING_INTERVALS: BillingInterval[] = ["monthly", "yearly"];

function field(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function queryError(message: string): string {
  return encodeURIComponent(message);
}

async function actorFromSession(): Promise<BillingActor> {
  const session = await requireSuperAdmin();
  return { userId: session.userId, role: "super_admin" };
}

function revalidateBilling(restaurantId: string) {
  revalidatePath("/super-admin/billing");
  revalidatePath(`/super-admin/billing/${restaurantId}`);
}

function finish(restaurantId: string, result: { ok: boolean; error?: string }, tab: string) {
  if (!result.ok) {
    redirect(
      `/super-admin/billing/${restaurantId}?error=${queryError(result.error ?? "Action failed.")}`
    );
  }
  revalidateBilling(restaurantId);
  redirect(`/super-admin/billing/${restaurantId}?saved=${tab}`);
}

export async function activateFoundingAction(formData: FormData) {
  const actor = await actorFromSession();
  const id = field(formData, "restaurant_id");
  const admin = getSupabaseAdmin();
  if (!admin || !actor.userId || !/^[a-f0-9-]{36}$/i.test(id) || field(formData, "confirmed") !== "on") {
    redirect("/super-admin/billing?error=Confirmation+required");
  }
  const { error } = await admin.rpc("activate_founding_starter", {
    p_restaurant: id, p_actor: actor.userId
  });
  finish(id, error ? { ok: false, error: error.message } : { ok: true }, "plan");
}

export async function assignPlanAction(formData: FormData) {
  const actor = await actorFromSession();
  const restaurantId = field(formData, "restaurant_id");
  const planId = field(formData, "plan_id");
  const intervalValue = field(formData, "billing_interval") as BillingInterval;
  const billingInterval = BILLING_INTERVALS.includes(intervalValue)
    ? intervalValue
    : "monthly";
  const startTrial = formData.get("start_trial") === "on";
  const priceOverrideRaw = field(formData, "price_override");
  const priceOverride = priceOverrideRaw ? Number(priceOverrideRaw) : null;
  const priceOverrideReason = field(formData, "price_override_reason");
  const priceOverrideEndsAt = field(formData, "price_override_ends_at");

  if (!restaurantId || !planId) {
    redirect(`/super-admin/billing?error=${queryError("Restaurant and plan are required.")}`);
  }
  if (priceOverrideRaw && (!Number.isFinite(priceOverride) || (priceOverride as number) < 0)) {
    redirect(
      `/super-admin/billing/${restaurantId}?error=${queryError("Enter a valid contract price.")}`
    );
  }

  const result = await assignPlan(restaurantId, planId, {
    startTrial,
    billingInterval,
    priceOverride,
    priceOverrideReason,
    priceOverrideEndsAt,
    actor
  });
  finish(restaurantId, result, "plan");
}

export async function issueInvoiceAction(formData: FormData) {
  const actor = await actorFromSession();
  const restaurantId = field(formData, "restaurant_id");
  const amountRaw = field(formData, "unit_amount");
  const description = field(formData, "description");

  if (!restaurantId) {
    return;
  }

  const unitAmount = amountRaw ? Number(amountRaw) : undefined;
  if (amountRaw && (!Number.isFinite(unitAmount) || (unitAmount as number) < 0)) {
    redirect(
      `/super-admin/billing/${restaurantId}?error=${queryError("Enter a valid invoice amount.")}`
    );
  }

  const result = await issueCurrentPeriodInvoice(restaurantId, {
    unitAmount,
    description,
    actor
  });
  finish(restaurantId, result, "invoice");
}

export async function recordPaymentAction(formData: FormData) {
  const actor = await actorFromSession();
  const restaurantId = field(formData, "restaurant_id");
  const invoiceId = field(formData, "invoice_id");
  const amount = Number(field(formData, "amount"));
  const methodRaw = field(formData, "method") as PaymentMethod;
  const method = PAYMENT_METHODS.includes(methodRaw) ? methodRaw : "bank_transfer";
  const reference = field(formData, "reference");
  const receivedAt = field(formData, "received_at");
  const idempotencyKey = field(formData, "payment_idempotency_key");

  if (!restaurantId || !invoiceId) {
    return;
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    redirect(
      `/super-admin/billing/${restaurantId}?error=${queryError("Enter a valid payment amount.")}`
    );
  }

  const result = await recordPayment(restaurantId, invoiceId, {
    amount,
    method,
    reference,
    receivedAt: receivedAt || undefined,
    idempotencyKey,
    actor
  });
  finish(restaurantId, result, "payment");
}

export async function voidInvoiceAction(formData: FormData) {
  const actor = await actorFromSession();
  const restaurantId = field(formData, "restaurant_id");
  const invoiceId = field(formData, "invoice_id");
  const reason = field(formData, "reason");

  if (!restaurantId || !invoiceId) {
    return;
  }

  if (!reason) {
    redirect(
      `/super-admin/billing/${restaurantId}?error=${queryError("A reason is required to void an invoice.")}`
    );
  }

  const result = await voidInvoice(restaurantId, invoiceId, reason, actor);
  finish(restaurantId, result, "void");
}

export async function changeStatusAction(formData: FormData) {
  const actor = await actorFromSession();
  const restaurantId = field(formData, "restaurant_id");
  const statusRaw = field(formData, "status") as SubscriptionStatus;
  const reason = field(formData, "reason");

  if (!restaurantId || !SUBSCRIPTION_STATUSES.includes(statusRaw)) {
    redirect(`/super-admin/billing/${restaurantId}?error=${queryError("Choose a valid status.")}`);
  }

  const result = await changeStatusManually(restaurantId, statusRaw, reason, actor);
  finish(restaurantId, result, "status");
}

const FEATURE_CHOICES: FeatureOverrideChoice[] = ["plan", "on", "off"];
const AI_IMAGE_CHOICES: AiImageOverrideChoice[] = ["plan", "custom", "unlimited"];

export async function updateFeatureOverridesAction(formData: FormData) {
  const actor = await actorFromSession();
  const restaurantId = field(formData, "restaurant_id");
  if (!restaurantId) {
    return;
  }

  const features: Partial<Record<PlanFeatureFlag, FeatureOverrideChoice>> = {};
  for (const { flag } of OVERRIDABLE_FEATURES) {
    const value = field(formData, `feature_${flag}`) as FeatureOverrideChoice;
    features[flag] = FEATURE_CHOICES.includes(value) ? value : "plan";
  }
  const aiValue = field(formData, "ai_images") as AiImageOverrideChoice;
  const aiImages = AI_IMAGE_CHOICES.includes(aiValue) ? aiValue : "plan";
  const aiLimitRaw = field(formData, "ai_image_limit");
  const aiImageLimit = aiLimitRaw ? Number(aiLimitRaw) : null;

  const result = await updateFeatureOverrides(restaurantId, {
    features,
    aiImages,
    aiImageLimit,
    reason: field(formData, "reason"),
    actor
  });
  finish(restaurantId, result, "features");
}
