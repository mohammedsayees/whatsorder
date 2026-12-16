"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { revalidatePublicRestaurantCache } from "@/lib/public-cache";
import { createEphemeralAuthClient, getSupabaseAdmin } from "@/lib/supabase";
import { checkPasswordLoginAttempt, requestClientIp } from "@/lib/password-login-limit";
import { normalizeWhatsAppNumber } from "@/lib/whatsapp";
import { openingHoursFromFormData } from "@/lib/opening-hours";
import {
  refreshTokenCookieName,
  requireSuperAdmin,
  superAdminCookieName
} from "@/lib/super-admin-auth";
import {
  inviteRestaurantUser,
  type RestaurantInviteRole as InviteRole
} from "@/lib/restaurant-invitations";
import type { RestaurantStatus } from "@/lib/types";
import { getTenantAccess } from "@/lib/billing-data";
import { revokeCurrentAuthSession } from "@/lib/auth-session-revocation";
import { longSessionCookieName } from "@/lib/auth-cookies";
import {
  executeStorageCleanup,
  memberUserIds,
  planRestaurantStorageCleanup,
  removeOrphanedMemberAccounts
} from "@/lib/restaurant-deletion";
import {
  linkAuthUserToPhone,
  recordOwnerAuthEvent,
  requestOwnerLoginLink
} from "@/lib/owner-whatsapp-login/server";
import { maskPhone, toE164 } from "@/lib/owner-whatsapp-login/phone";
import {
  countryProfileFields,
  getCountryProfile,
  isCountryCode
} from "@/lib/localization";

const onboardingTaskTemplates = [
  ["restaurant_details", "Restaurant details added"],
  ["whatsapp_number", "WhatsApp number added"],
  ["menu_uploaded", "Menu uploaded or imported"],
  ["categories_created", "Categories created"],
  ["items_added", "Items added"],
  ["images_added", "Images added"],
  ["fulfilment_settings", "Delivery and pickup settings added"],
  ["qr_generated", "QR code generated"],
  ["test_order", "Test order completed"],
  ["restaurant_live", "Restaurant live"]
] as const;

const restaurantStatuses: RestaurantStatus[] = [
  "draft",
  "onboarding",
  "live",
  "paused",
  "cancelled"
];

function stringValue(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function queryError(message: string) {
  return encodeURIComponent(message);
}

export async function loginSuperAdminAction(formData: FormData) {
  const email = stringValue(formData, "email").toLowerCase();
  const password = stringValue(formData, "password");
  const supabase = createEphemeralAuthClient();
  const admin = getSupabaseAdmin();

  if (!supabase || !admin) {
    redirect(
      `/super-admin/login?error=${queryError("Supabase environment variables are not configured.")}`
    );
  }

  const attempt = await checkPasswordLoginAttempt(admin, { ip: await requestClientIp(), email });
  if (!attempt.ok) {
    redirect(`/super-admin/login?error=${queryError(attempt.error)}`);
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error || !data.session || !data.user) {
    redirect(`/super-admin/login?error=${queryError("Invalid email or password.")}`);
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .maybeSingle();

  if (profile?.role !== "super_admin") {
    await supabase.auth.signOut();
    redirect(`/super-admin/login?error=${queryError("This account does not have Super Admin access.")}`);
  }

  const cookieStore = await cookies();
  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/"
  } as const;
  cookieStore.set(superAdminCookieName, data.session.access_token, {
    ...cookieOptions,
    maxAge: Math.max(60, data.session.expires_in)
  });
  cookieStore.set(refreshTokenCookieName, data.session.refresh_token, {
    ...cookieOptions,
    maxAge: 60 * 60 * 24 * 30
  });

  redirect("/super-admin");
}

export async function logoutSuperAdminAction() {
  await revokeCurrentAuthSession();
  const cookieStore = await cookies();
  cookieStore.delete(superAdminCookieName);
  cookieStore.delete(refreshTokenCookieName);
  cookieStore.delete(longSessionCookieName);
  redirect("/super-admin/login");
}

export async function createRestaurantAction(formData: FormData) {
  await requireSuperAdmin();
  const supabase = getSupabaseAdmin();

  if (!supabase) {
    redirect(
      `/super-admin/restaurants/new?error=${queryError("Supabase server access is not configured.")}`
    );
  }

  const name = stringValue(formData, "name");
  const staffOnly = formData.get("product") === "staff";
  const slug = staffOnly ? `team-${crypto.randomUUID()}` : slugify(stringValue(formData, "slug") || name);
  const submittedCountryCode = stringValue(formData, "country_code");
  const countryCode = isCountryCode(submittedCountryCode) ? submittedCountryCode : "AE";
  const countryProfile = getCountryProfile(countryCode);
  const whatsappNumber = normalizeWhatsAppNumber(
    stringValue(formData, "whatsapp_number"),
    countryProfile.phoneCountryCode
  );
  const ownerEmail = stringValue(formData, "owner_email").toLowerCase();
  const statusValue = stringValue(formData, "status") as RestaurantStatus;

  if (staffOnly && (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ownerEmail) || countryCode !== "AE" || !/^9715[0-9]{8}$/.test(whatsappNumber))) {
    redirect("/super-admin/restaurants/new?product=staff&error=Enter+a+valid+owner+email+and+UAE+mobile+number");
  }
  if (!name || !slug || !whatsappNumber) {
    redirect(
      `/super-admin/restaurants/new?error=${queryError("Restaurant name, slug, and WhatsApp number are required.")}`
    );
  }

  const status = staffOnly ? "onboarding" : restaurantStatuses.includes(statusValue) ? statusValue : "draft";

  const { data: restaurant, error } = await supabase
    .from("restaurants")
    .insert({
      name,
      slug,
      whatsapp_number: whatsappNumber,
      ...countryProfileFields(countryCode),
      owner_name: stringValue(formData, "owner_name") || null,
      owner_email: ownerEmail || null,
      owner_phone:
        normalizeWhatsAppNumber(
          stringValue(formData, "owner_phone"),
          countryProfile.phoneCountryCode
        ) || null,
      address: stringValue(formData, "address") || null,
      city: stringValue(formData, "city") || null,
      subtitle: stringValue(formData, "subtitle") || null,
      delivery_fee: Number(stringValue(formData, "delivery_fee") || 0),
      minimum_order_amount: Number(stringValue(formData, "minimum_order_amount") || 0),
      status,
      plan: staffOnly ? "staff" : "trial",
      ...(staffOnly ? { staff_only: true, accepting_orders: false } : {}),
      is_active: status === "live"
    })
    .select("*")
    .single();

  if (error || !restaurant) {
    redirect(
      `/super-admin/restaurants/new?error=${queryError(error?.message ?? "Restaurant could not be created.")}`
    );
  }

  const now = new Date().toISOString();
  const { error: onboardingError } = staffOnly ? { error: null } : await supabase.from("onboarding_tasks").insert(
    onboardingTaskTemplates.map(([taskKey, taskLabel]) => {
      const completed =
        taskKey === "restaurant_details" ||
        (taskKey === "whatsapp_number" && Boolean(whatsappNumber)) ||
        (taskKey === "restaurant_live" && status === "live");

      return {
        restaurant_id: restaurant.id,
        task_key: taskKey,
        task_label: taskLabel,
        is_completed: completed,
        completed_at: completed ? now : null
      };
    })
  );
  if (onboardingError) {
    await supabase.from("restaurants").delete().eq("id", restaurant.id);
    redirect(
      `/super-admin/restaurants/new?error=${queryError(`Onboarding setup failed: ${onboardingError.message}`)}`
    );
  }

  // A pre-launch probe of the public URL may have cached a not-found for this
  // slug — clear it so the new restaurant is reachable immediately.
  revalidatePublicRestaurantCache({ id: restaurant.id, slug });

  if (ownerEmail) {
    const { error: ownerMembershipError } = await supabase.from("restaurant_users").upsert(
      {
        restaurant_id: restaurant.id,
        email: ownerEmail,
        role: "restaurant_admin"
      },
      { onConflict: "restaurant_id,email" }
    );
    if (ownerMembershipError) {
      redirect(
        `/super-admin/restaurants/${restaurant.id}?created=1&invite_error=${queryError(ownerMembershipError.message)}`
      );
    }

    if (formData.get("send_owner_invite") === "on") {
      const inviteResult = await inviteRestaurantUser(
        supabase,
        restaurant.id,
        ownerEmail,
        "restaurant_admin"
      );

      if (!inviteResult.ok) {
        redirect(
          `/super-admin/restaurants/${restaurant.id}?created=1&invite_error=${queryError(inviteResult.error)}`
        );
      }

      redirect(
        `/super-admin/restaurants/${restaurant.id}?created=1&invited=${queryError(inviteResult.message)}`
      );
    }
  }

  redirect(`/super-admin/restaurants/${restaurant.id}?created=1`);
}

// Instant demo stores (funnel Phase 2): promote a self-serve demo tenant to a
// real one in place — same slug, same menu, same order history. Requires the
// restaurant's real WhatsApp number because demo tenants point at the founder
// number; promoting without changing it would misroute customer orders.
export async function promoteDemoRestaurantAction(formData: FormData) {
  await requireSuperAdmin();
  const supabase = getSupabaseAdmin();

  if (!supabase) {
    redirect("/super-admin/restaurants?error=" + queryError("Supabase is not configured."));
  }

  const restaurantId = stringValue(formData, "restaurant_id");
  const detailUrl = `/super-admin/restaurants/${restaurantId}`;

  const { data: demo } = await supabase
    .from("restaurants")
    .select("id, slug, name, country_code, owner_phone")
    .eq("id", restaurantId)
    .eq("is_demo", true)
    .maybeSingle();

  if (!demo) {
    redirect(`${detailUrl}?error=${queryError("This restaurant is not a demo store.")}`);
  }

  const countryProfile = getCountryProfile(demo.country_code);
  const whatsappNumber = normalizeWhatsAppNumber(
    stringValue(formData, "whatsapp_number"),
    countryProfile.phoneCountryCode
  );

  if (!whatsappNumber) {
    redirect(
      `${detailUrl}?error=${queryError("Enter the restaurant's real WhatsApp number to promote it.")}`
    );
  }

  const { error: promoteError } = await supabase
    .from("restaurants")
    .update({
      is_demo: false,
      demo_expires_at: null,
      demo_ip_hash: null,
      whatsapp_number: whatsappNumber,
      subtitle: null,
      status: "onboarding"
    })
    .eq("id", demo.id)
    .eq("is_demo", true);

  if (promoteError) {
    redirect(`${detailUrl}?error=${queryError(promoteError.message)}`);
  }

  // Super Admin promotion is an explicit override. Invalidate any outstanding
  // self-serve proof so the old builder session can never claim afterward.
  await supabase
    .from("demo_restaurant_claims")
    .update({ claim_token_hash: null, claimed_at: new Date().toISOString() })
    .eq("restaurant_id", demo.id)
    .is("claimed_at", null);

  // Seed the same onboarding checklist real tenants get at creation. The demo
  // build already covered the menu steps; mark those done so the checklist
  // reflects reality.
  const now = new Date().toISOString();
  const preCompleted = new Set([
    "restaurant_details",
    "whatsapp_number",
    "menu_uploaded",
    "categories_created",
    "items_added"
  ]);
  await supabase.from("onboarding_tasks").upsert(
    onboardingTaskTemplates.map(([taskKey, taskLabel]) => ({
      restaurant_id: demo.id,
      task_key: taskKey,
      task_label: taskLabel,
      is_completed: preCompleted.has(taskKey),
      completed_at: preCompleted.has(taskKey) ? now : null
    })),
    { onConflict: "restaurant_id,task_key", ignoreDuplicates: true }
  );

  revalidatePublicRestaurantCache({ id: demo.id, slug: demo.slug });
  revalidatePath(`/r/${demo.slug}`);
  revalidatePath("/super-admin/restaurants");
  redirect(`${detailUrl}?saved=1`);
}

export async function inviteRestaurantOwnerAction(formData: FormData) {
  await requireSuperAdmin();
  const supabase = getSupabaseAdmin();
  const restaurantId = stringValue(formData, "restaurant_id");
  const email = stringValue(formData, "owner_email").toLowerCase();

  if (!supabase || !restaurantId || !email) {
    return;
  }

  const result = await inviteRestaurantUser(supabase, restaurantId, email, "restaurant_admin");

  if (!result.ok) {
    redirect(
      `/super-admin/restaurants/${restaurantId}?invite_error=${queryError(result.error)}`
    );
  }

  revalidatePath(`/super-admin/restaurants/${restaurantId}`);
  redirect(
    `/super-admin/restaurants/${restaurantId}?invited=${queryError(result.message)}`
  );
}

export async function inviteRestaurantUserAction(formData: FormData) {
  await requireSuperAdmin();
  const supabase = getSupabaseAdmin();
  const restaurantId = stringValue(formData, "restaurant_id");
  const email = stringValue(formData, "email").toLowerCase();
  const requestedRole = stringValue(formData, "role") as InviteRole;
  const role: InviteRole = ["restaurant_admin", "manager", "staff"].includes(requestedRole)
    ? requestedRole
    : "staff";

  if (!supabase || !restaurantId || !email) {
    return;
  }

  const access = await getTenantAccess(restaurantId);
  if (access.plan_code && access.limits.max_staff !== null) {
    const { data: memberships, error: countError } = await supabase
      .from("restaurant_users")
      .select("email")
      .eq("restaurant_id", restaurantId);
    if (countError) {
      redirect(
        `/super-admin/restaurants/${restaurantId}?invite_error=${queryError(countError.message)}`
      );
    }
    const alreadyHasAccess = (memberships ?? []).some(
      (membership) => String(membership.email).toLowerCase() === email
    );
    if (!alreadyHasAccess && (memberships?.length ?? 0) >= access.limits.max_staff) {
      redirect(
        `/super-admin/restaurants/${restaurantId}?invite_error=${queryError(
          `${access.plan_name ?? "This plan"} allows up to ${access.limits.max_staff} staff accounts. Upgrade the contract before inviting another user.`
        )}`
      );
    }
  }

  const result = await inviteRestaurantUser(supabase, restaurantId, email, role);

  if (!result.ok) {
    redirect(
      `/super-admin/restaurants/${restaurantId}?invite_error=${queryError(result.error)}`
    );
  }

  revalidatePath(`/super-admin/restaurants/${restaurantId}`);
  redirect(
    `/super-admin/restaurants/${restaurantId}?invited=${queryError(result.message)}`
  );
}

export async function revokeRestaurantUserAccessAction(formData: FormData) {
  await requireSuperAdmin();
  const supabase = getSupabaseAdmin();
  const restaurantId = stringValue(formData, "restaurant_id");
  const membershipId = stringValue(formData, "membership_id");

  if (!supabase || !restaurantId || !membershipId) {
    return;
  }

  const { data: membership, error: membershipLookupError } = await supabase
    .from("restaurant_users")
    .select("id,email,phone_e164,role")
    .eq("id", membershipId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();

  if (membershipLookupError || !membership) {
    redirect(
      `/super-admin/restaurants/${restaurantId}?error=${queryError(
        membershipLookupError?.message ?? "Restaurant user could not be found."
      )}`
    );
  }

  if (["restaurant_admin", "owner"].includes(String(membership.role))) {
    redirect(
      `/super-admin/restaurants/${restaurantId}?error=${queryError(
        "Owner access must be transferred before it can be revoked."
      )}`
    );
  }

  const { error } = await supabase
    .from("restaurant_users")
    .delete()
    .eq("id", membershipId)
    .eq("restaurant_id", restaurantId);

  if (error) {
    redirect(
      `/super-admin/restaurants/${restaurantId}?error=${queryError(error.message)}`
    );
  }

  revalidatePath(`/super-admin/restaurants/${restaurantId}`);
  redirect(
    `/super-admin/restaurants/${restaurantId}?access_revoked=${queryError(
      `Access revoked for ${membership.email ?? membership.phone_e164 ?? "this user"}.`
    )}`
  );
}

export async function updateSuperAdminRestaurantAction(formData: FormData) {
  await requireSuperAdmin();
  const supabase = getSupabaseAdmin();
  const restaurantId = stringValue(formData, "restaurant_id");

  if (!supabase || !restaurantId) {
    return;
  }

  const statusValue = stringValue(formData, "status") as RestaurantStatus;
  const status = restaurantStatuses.includes(statusValue) ? statusValue : "draft";
  const slug = slugify(stringValue(formData, "slug"));
  // The slug can change here — capture the current one so the old slug's
  // cached public entry is invalidated alongside the new one. Country is
  // intentionally immutable after onboarding because changing it would
  // reinterpret historical money and phone data without conversion.
  const { data: existingRestaurant } = await supabase
    .from("restaurants")
    .select("slug, country_code")
    .eq("id", restaurantId)
    .maybeSingle();
  const countryCode = isCountryCode(existingRestaurant?.country_code)
    ? existingRestaurant.country_code
    : "AE";
  const countryProfile = getCountryProfile(countryCode);
  const scheduledOrdersEnabled = formData.get("scheduled_orders_enabled") === "on";
  const access = await getTenantAccess(restaurantId);
  if (
    scheduledOrdersEnabled &&
    access.plan_code &&
    !access.plan_features.scheduled_orders
  ) {
    redirect(
      `/super-admin/restaurants/${restaurantId}?tab=settings&error=${queryError(
        `Scheduled orders are not included in the ${access.plan_name ?? access.plan_code} plan.`
      )}`
    );
  }

  const { error } = await supabase
    .from("restaurants")
    .update({
      name: stringValue(formData, "name"),
      slug,
      whatsapp_number: normalizeWhatsAppNumber(
        stringValue(formData, "whatsapp_number"),
        countryProfile.phoneCountryCode
      ),
      ...countryProfileFields(countryCode),
      owner_name: stringValue(formData, "owner_name") || null,
      owner_email: stringValue(formData, "owner_email").toLowerCase() || null,
      owner_phone:
        normalizeWhatsAppNumber(
          stringValue(formData, "owner_phone"),
          countryProfile.phoneCountryCode
        ) || null,
      logo_url: stringValue(formData, "logo_url") || null,
      cover_image_url: stringValue(formData, "cover_image_url") || null,
      address: stringValue(formData, "address") || null,
      city: stringValue(formData, "city") || null,
      subtitle: stringValue(formData, "subtitle") || null,
      delivery_fee: Number(stringValue(formData, "delivery_fee") || 0),
      minimum_order_amount: Number(stringValue(formData, "minimum_order_amount") || 0),
      pickup_enabled: formData.get("pickup_enabled") === "on",
      car_pickup_enabled: formData.get("car_pickup_enabled") === "on",
      dine_in_enabled: formData.get("dine_in_enabled") === "on",
      delivery_enabled: formData.get("delivery_enabled") === "on",
      scheduled_orders_enabled: scheduledOrdersEnabled,
      public_reviews_enabled: formData.get("public_reviews_enabled") === "on",
      accepting_orders: formData.get("accepting_orders") === "on",
      opening_hours_enabled: formData.get("opening_hours_enabled") === "on",
      opening_hours: openingHoursFromFormData(formData),
      status,
      is_active: status === "live"
    })
    .eq("id", restaurantId);

  if (error) {
    redirect(
      `/super-admin/restaurants/${restaurantId}?tab=settings&error=${queryError(error.message)}`
    );
  }

  revalidatePath("/super-admin");
  revalidatePath("/super-admin/restaurants");
  revalidatePath(`/super-admin/restaurants/${restaurantId}`);
  revalidatePath(`/r/${slug}`);
  revalidatePublicRestaurantCache({ id: restaurantId, slug });
  if (existingRestaurant?.slug && existingRestaurant.slug !== slug) {
    revalidatePublicRestaurantCache({
      id: restaurantId,
      slug: existingRestaurant.slug
    });
  }
  redirect(`/super-admin/restaurants/${restaurantId}?tab=settings&saved=1`);
}

export async function toggleOnboardingTaskAction(formData: FormData) {
  await requireSuperAdmin();
  const supabase = getSupabaseAdmin();
  const restaurantId = stringValue(formData, "restaurant_id");
  const taskId = stringValue(formData, "task_id");
  const isCompleted = stringValue(formData, "is_completed") === "true";

  if (!supabase || !restaurantId || !taskId) {
    return;
  }

  const { error } = await supabase
    .from("onboarding_tasks")
    .update({
      is_completed: isCompleted,
      completed_at: isCompleted ? new Date().toISOString() : null
    })
    .eq("id", taskId)
    .eq("restaurant_id", restaurantId);
  if (error) {
    throw new Error(`Onboarding task update failed: ${error.message}`);
  }

  revalidatePath("/super-admin");
  revalidatePath("/super-admin/onboarding");
  revalidatePath(`/super-admin/restaurants/${restaurantId}`);
}

export async function updateRestaurantNotesAction(formData: FormData) {
  await requireSuperAdmin();
  const supabase = getSupabaseAdmin();
  const restaurantId = stringValue(formData, "restaurant_id");

  if (!supabase || !restaurantId) {
    return;
  }

  // Super-admin-only table: restaurant members can read the restaurants row.
  const notes = stringValue(formData, "internal_notes");
  const { error } = notes
    ? await supabase
        .from("restaurant_internal_notes")
        .upsert(
          { restaurant_id: restaurantId, notes, updated_at: new Date().toISOString() },
          { onConflict: "restaurant_id" }
        )
    : await supabase
        .from("restaurant_internal_notes")
        .delete()
        .eq("restaurant_id", restaurantId);
  if (error) {
    redirect(
      `/super-admin/restaurants/${restaurantId}?tab=notes&error=${queryError(error.message)}`
    );
  }

  revalidatePath(`/super-admin/restaurants/${restaurantId}`);
  redirect(`/super-admin/restaurants/${restaurantId}?tab=notes&saved=1`);
}

// Permanent, irreversible deletion of a restaurant and everything it owns:
// database rows (via delete_restaurant_permanently, which also refuses unless
// the restaurant is already Cancelled and the typed store link matches),
// stored files, and team sign-ins that belonged to no other restaurant.
// WhatsOrder's billing records are kept in the deletion audit.
export async function deleteRestaurantPermanentlyAction(formData: FormData) {
  const session = await requireSuperAdmin();
  const supabase = getSupabaseAdmin();
  const restaurantId = stringValue(formData, "restaurant_id");
  const confirmSlug = stringValue(formData, "confirm_slug");
  const dangerUrl = `/super-admin/restaurants/${restaurantId}?tab=settings`;

  if (!supabase) {
    redirect(`${dangerUrl}&error=${queryError("Supabase is not configured.")}`);
  }

  const { data: restaurant } = await supabase
    .from("restaurants")
    .select("id, name, slug, status, logo_url, cover_image_url")
    .eq("id", restaurantId)
    .maybeSingle();

  if (!restaurant) {
    redirect(`/super-admin/restaurants?error=${queryError("That restaurant no longer exists.")}`);
  }
  if (restaurant.status !== "cancelled") {
    redirect(`${dangerUrl}&error=${queryError("Set the status to Cancelled and save before deleting.")}`);
  }
  if (confirmSlug !== restaurant.slug) {
    redirect(`${dangerUrl}&error=${queryError("Type the store link exactly to confirm deletion.")}`);
  }

  // Read what lives outside the database before the rows that map it vanish.
  const [storagePlan, userIds] = await Promise.all([
    planRestaurantStorageCleanup(supabase, restaurant),
    memberUserIds(supabase, restaurant.id)
  ]);

  const { error } = await supabase.rpc("delete_restaurant_permanently", {
    target_restaurant_id: restaurant.id,
    confirm_slug: confirmSlug,
    actor_user_id: session.userId
  });
  if (error) {
    console.error("WhatsOrder restaurant deletion failed", { restaurantId: restaurant.id, message: error.message });
    redirect(`${dangerUrl}&error=${queryError(`Nothing was deleted: ${error.message}`)}`);
  }

  const [files, accounts] = await Promise.all([
    executeStorageCleanup(supabase, storagePlan),
    removeOrphanedMemberAccounts(supabase, userIds)
  ]);
  console.info("WhatsOrder restaurant permanently deleted", {
    restaurantId: restaurant.id,
    by: session.userId,
    filesRemoved: files.removed,
    filesFailed: files.failed,
    accountsRemoved: accounts.removed
  });

  revalidatePublicRestaurantCache({ id: restaurant.id, slug: restaurant.slug });
  revalidatePath(`/r/${restaurant.slug}`);
  revalidatePath("/super-admin/restaurants");
  revalidatePath("/super-admin");

  const note =
    files.failed > 0
      ? ` ${files.failed} stored files couldn't be removed; clear them in Supabase Storage.`
      : "";
  redirect(
    `/super-admin/restaurants?deleted=${encodeURIComponent(restaurant.name)}${
      note ? `&note=${encodeURIComponent(note.trim())}` : ""
    }`
  );
}

// ── Owner WhatsApp login (step 1) ───────────────────────────────────────────
// Super-admin adds and verifies a member's WhatsApp number, adds a member who
// has no email, and sends a one-tap login link. Numbers are only verified when
// the super-admin confirms them with the person; customer phone numbers are
// never used for this.

function teamRedirect(restaurantId: string, key: "invited" | "invite_error" | "error", message: string): never {
  redirect(`/super-admin/restaurants/${restaurantId}?${key}=${queryError(message)}`);
}

export async function saveMemberPhoneAction(formData: FormData) {
  const superAdmin = await requireSuperAdmin();
  const supabase = getSupabaseAdmin();
  const restaurantId = stringValue(formData, "restaurant_id");
  const membershipId = stringValue(formData, "membership_id");
  const rawPhone = stringValue(formData, "phone");
  const confirmed = formData.get("confirmed") === "on";

  if (!supabase || !restaurantId || !membershipId) {
    return;
  }

  const { data: membership, error: lookupError } = await supabase
    .from("restaurant_users")
    .select("id,restaurant_id,user_id,email,role,phone_e164,phone_verified_at")
    .eq("id", membershipId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (lookupError || !membership) {
    teamRedirect(restaurantId, "invite_error", "Restaurant user could not be found.");
  }

  const previousPhone = membership.phone_e164 ? String(membership.phone_e164) : null;

  if (!rawPhone) {
    if (!membership.email) {
      teamRedirect(restaurantId, "invite_error", "This person has no email, so their WhatsApp number cannot be removed. Revoke access instead.");
    }
    const { error } = await supabase
      .from("restaurant_users")
      .update({ phone_e164: null, phone_verified_at: null, phone_verified_by: null })
      .eq("id", membershipId)
      .eq("restaurant_id", restaurantId);
    if (error) {
      teamRedirect(restaurantId, "invite_error", error.message);
    }
    if (previousPhone) {
      await recordOwnerAuthEvent(supabase, {
        restaurantId,
        restaurantUserId: membershipId,
        actorUserId: superAdmin.userId,
        event: "phone_removed",
        channel: "super_admin"
      });
    }
    revalidatePath(`/super-admin/restaurants/${restaurantId}`);
    teamRedirect(restaurantId, "invited", "WhatsApp number removed.");
  }

  const phone = toE164(rawPhone);
  if (!phone) {
    teamRedirect(restaurantId, "invite_error", "Enter a valid WhatsApp number, for example 050 123 4567 or +971501234567.");
  }

  const phoneChanged = phone !== previousPhone;
  const update: Record<string, string | null> = { phone_e164: phone };
  if (phoneChanged) {
    update.phone_verified_at = null;
    update.phone_verified_by = null;
  }

  if (confirmed) {
    const linked = await linkAuthUserToPhone(
      supabase,
      { id: membershipId, user_id: membership.user_id ? String(membership.user_id) : null },
      phone
    );
    if (!linked.ok) {
      teamRedirect(restaurantId, "invite_error", linked.error);
    }
    update.phone_verified_at = new Date().toISOString();
    update.phone_verified_by = superAdmin.userId;
    if (!membership.user_id) {
      update.user_id = linked.userId;
    }
  }

  const { error } = await supabase
    .from("restaurant_users")
    .update(update)
    .eq("id", membershipId)
    .eq("restaurant_id", restaurantId);
  if (error) {
    teamRedirect(
      restaurantId,
      "invite_error",
      error.code === "23505" ? "Another team member at this restaurant already uses this number." : error.message
    );
  }

  if (phoneChanged) {
    await recordOwnerAuthEvent(supabase, {
      restaurantId,
      restaurantUserId: membershipId,
      actorUserId: superAdmin.userId,
      event: previousPhone ? "phone_changed" : "phone_added",
      channel: "super_admin"
    });
  }
  if (confirmed) {
    await recordOwnerAuthEvent(supabase, {
      restaurantId,
      restaurantUserId: membershipId,
      actorUserId: superAdmin.userId,
      event: "phone_verified",
      channel: "super_admin",
      detail: "confirmed by super-admin"
    });
  }

  revalidatePath(`/super-admin/restaurants/${restaurantId}`);
  teamRedirect(
    restaurantId,
    "invited",
    confirmed ? `WhatsApp number ${maskPhone(phone)} saved and verified.` : `WhatsApp number ${maskPhone(phone)} saved. Verify it before sending a login link.`
  );
}

export async function addMemberByPhoneAction(formData: FormData) {
  const superAdmin = await requireSuperAdmin();
  const supabase = getSupabaseAdmin();
  const restaurantId = stringValue(formData, "restaurant_id");
  const phone = toE164(stringValue(formData, "phone"));
  const requestedRole = stringValue(formData, "role");
  const confirmed = formData.get("confirmed") === "on";

  if (!supabase || !restaurantId) {
    return;
  }
  if (!phone) {
    teamRedirect(restaurantId, "invite_error", "Enter a valid WhatsApp number, for example 050 123 4567 or +971501234567.");
  }
  if (!confirmed) {
    teamRedirect(restaurantId, "invite_error", "Confirm the number with the person (for example on a call) before adding them by WhatsApp.");
  }

  const { data: memberships, error: membershipsError } = await supabase
    .from("restaurant_users")
    .select("id,role,phone_e164")
    .eq("restaurant_id", restaurantId);
  if (membershipsError) {
    teamRedirect(restaurantId, "invite_error", membershipsError.message);
  }
  const existing = memberships ?? [];
  if (existing.some((membership) => membership.phone_e164 === phone)) {
    teamRedirect(restaurantId, "invite_error", "Someone at this restaurant already uses this WhatsApp number.");
  }
  const hasOwner = existing.some((membership) =>
    ["restaurant_admin", "owner"].includes(String(membership.role))
  );
  const role =
    requestedRole === "restaurant_admin" && !hasOwner
      ? "restaurant_admin"
      : requestedRole === "manager"
        ? "manager"
        : requestedRole === "restaurant_admin"
          ? null
          : "staff";
  if (!role) {
    teamRedirect(restaurantId, "invite_error", "This restaurant already has an owner. Add this person as a manager or staff member.");
  }

  const access = await getTenantAccess(restaurantId);
  if (access.plan_code && access.limits.max_staff !== null && existing.length >= access.limits.max_staff) {
    teamRedirect(
      restaurantId,
      "invite_error",
      `${access.plan_name ?? "This plan"} allows up to ${access.limits.max_staff} staff accounts. Upgrade the contract before adding another user.`
    );
  }

  const nowIso = new Date().toISOString();
  const { data: inserted, error: insertError } = await supabase
    .from("restaurant_users")
    .insert({
      restaurant_id: restaurantId,
      email: null,
      role,
      phone_e164: phone,
      invited_at: nowIso
    })
    .select("id")
    .single();
  if (insertError || !inserted) {
    teamRedirect(restaurantId, "invite_error", insertError?.message ?? "The team member could not be added.");
  }

  const linked = await linkAuthUserToPhone(supabase, { id: String(inserted.id), user_id: null }, phone);
  if (!linked.ok) {
    // Roll back the half-made membership so the list never shows a member
    // who can't sign in.
    await supabase.from("restaurant_users").delete().eq("id", inserted.id).eq("restaurant_id", restaurantId);
    teamRedirect(restaurantId, "invite_error", linked.error);
  }

  const { error: verifyError } = await supabase
    .from("restaurant_users")
    .update({ user_id: linked.userId, phone_verified_at: nowIso, phone_verified_by: superAdmin.userId })
    .eq("id", inserted.id)
    .eq("restaurant_id", restaurantId);
  if (verifyError) {
    teamRedirect(restaurantId, "invite_error", verifyError.message);
  }

  for (const event of ["phone_added", "phone_verified"] as const) {
    await recordOwnerAuthEvent(supabase, {
      restaurantId,
      restaurantUserId: String(inserted.id),
      actorUserId: superAdmin.userId,
      event,
      channel: "super_admin",
      detail: event === "phone_verified" ? "confirmed by super-admin" : null
    });
  }

  revalidatePath(`/super-admin/restaurants/${restaurantId}`);
  teamRedirect(restaurantId, "invited", `Added ${maskPhone(phone)}. You can now send them a login link on WhatsApp.`);
}

export async function sendOwnerWhatsAppLoginLinkAction(formData: FormData) {
  const superAdmin = await requireSuperAdmin();
  const supabase = getSupabaseAdmin();
  const restaurantId = stringValue(formData, "restaurant_id");
  const membershipId = stringValue(formData, "membership_id");

  if (!supabase || !restaurantId || !membershipId) {
    return;
  }

  const result = await requestOwnerLoginLink(supabase, {
    restaurantId,
    membershipId,
    requestedBy: superAdmin.userId
  });

  revalidatePath(`/super-admin/restaurants/${restaurantId}`);
  if (!result.ok) {
    teamRedirect(restaurantId, "invite_error", result.error);
  }
  teamRedirect(restaurantId, "invited", result.message);
}
