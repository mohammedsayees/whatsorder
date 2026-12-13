"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { formatCurrency } from "@/lib/currency";
import { advanceRequestAlert, parseAdvanceAmount } from "@/lib/staff-advances";
import { getAdvanceRoom } from "@/lib/staff-advances-data";
import { fromFils } from "@/lib/staff-payroll";
import type { RestaurantLocalization } from "@/lib/types";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import { getLateRules } from "@/lib/staff-attendance-data";
import { STAFF_DEVICE_COOKIE, STAFF_TOKEN_PATTERN, resolveStaffForDevice } from "@/lib/staff-portal-data";
import { publicAppUrl } from "@/lib/public-app-url";
import { getSupabaseAdmin } from "@/lib/supabase";

// Salary advance requests from the private staff link. Only the phone the
// link is locked to can request or cancel; requests start as waiting for the
// owner. The alert to managers names the person but never the amount.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StaffAdvanceState = { error?: string; success?: string };

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

async function resolve(token: string) {
  if (!STAFF_TOKEN_PATTERN.test(token)) return null;
  const jar = await cookies();
  return resolveStaffForDevice(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
}

export async function requestAdvanceAction(_previous: StaffAdvanceState, formData: FormData): Promise<StaffAdvanceState> {
  const token = field(formData, "token", 80);
  let staff: Awaited<ReturnType<typeof resolve>>;
  try {
    staff = await resolve(token);
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
  if (!staff) return { error: "This link isn't active on this phone. Ask your manager." };
  const amountFils = parseAdvanceAmount(field(formData, "amount", 14));
  if (!amountFils) return { error: "Enter the amount you need." };
  const reason = field(formData, "reason", 300);
  if (!reason) return { error: "Add a short reason." };
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Something went wrong. Please try again." };

  type RestaurantRow = Partial<RestaurantLocalization> & { name?: string; phone_country_code?: string | null };
  let restaurant = null as RestaurantRow | null;
  try {
    const [room, restaurantResult] = await Promise.all([
      getAdvanceRoom(staff.restaurantId, staff.staffId),
      admin
        .from("restaurants")
        .select("name,country_code,currency_code,locale,phone_country_code,time_zone")
        .eq("id", staff.restaurantId)
        .maybeSingle()
    ]);
    restaurant = (restaurantResult.data ?? null) as RestaurantRow | null;
    if (room) {
      if (!room.salaryKnown) return { error: "Your salary isn't set up yet, so an advance can't be requested here. Ask your manager." };
      if (amountFils > room.availableFils) {
        return {
          error:
            room.availableFils > 0
              ? `You can ask for up to ${formatCurrency(fromFils(room.availableFils), restaurant)} (${room.limitPercent}% of your monthly salary, less what you already owe).`
              : `You've reached the advance limit (${room.limitPercent}% of your monthly salary). You can ask again once more is paid back.`
        };
      }
    }
  } catch {
    return { error: "Something went wrong. Please try again." };
  }

  const { error } = await admin.from("staff_salary_advances").insert({
    restaurant_id: staff.restaurantId,
    staff_id: staff.staffId,
    requested_fils: amountFils,
    reason,
    status: "requested",
    requested_via: "staff_link"
  });
  if (error) {
    return {
      error: error.code === "23505" ? "You already have a request waiting. Cancel it to ask for a different amount." : "Your request could not be sent. Please try again."
    };
  }

  const restaurantId = staff.restaurantId;
  const staffName = staff.fullName;
  const subjectStaffId = staff.staffId;
  const loaded = restaurant as RestaurantRow | null;
  const restaurantName = loaded?.name ?? "Staff";
  const phoneCountryCode = loaded?.phone_country_code;
  after(async () => {
    try {
      // Salary matters: the owner's alert numbers only, never the staff group.
      const rules = await getLateRules(restaurantId);
      const ownerPhones = { alertPhones: rules.alertPhones, alertGroupJid: null };
      if (!(await staffAlertHasTargets(restaurantId, ownerPhones, "owners"))) return;
      await sendStaffAlert({
        restaurantId,
        rules: ownerPhones,
        phoneCountryCode,
        message: advanceRequestAlert({ staffName, restaurantName, appUrl: publicAppUrl() }),
        // Salary matters: owners only. No amount on the lock screen.
        team: {
          kind: "advance_request",
          title: `💵 ${staffName} asks for a salary advance`,
          subjectStaffId,
          audience: "owners",
          restaurantName
        }
      });
    } catch {
      // Best effort: the request is on the Advances page either way.
    }
  });

  revalidatePath(`/staff/${token}`);
  revalidatePath("/admin/staff/advances");
  return { success: "Request sent. You'll get a WhatsApp message when it's decided." };
}

/** Cancel your own request while it is still waiting. */
export async function cancelAdvanceRequestAction(formData: FormData) {
  const token = field(formData, "token", 80);
  const advanceId = field(formData, "advance_id", 80);
  if (!UUID_PATTERN.test(advanceId)) return;
  let staff: Awaited<ReturnType<typeof resolve>>;
  try {
    staff = await resolve(token);
  } catch {
    return;
  }
  if (!staff) return;
  const admin = getSupabaseAdmin();
  if (!admin) return;
  await admin
    .from("staff_salary_advances")
    .update({ status: "cancelled" })
    .eq("id", advanceId)
    .eq("restaurant_id", staff.restaurantId)
    .eq("staff_id", staff.staffId)
    .eq("status", "requested");
  revalidatePath(`/staff/${token}`);
  revalidatePath("/admin/staff/advances");
}
