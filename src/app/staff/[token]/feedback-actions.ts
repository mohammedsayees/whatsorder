"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { publicAppUrl } from "@/lib/public-app-url";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import { getLateRules } from "@/lib/staff-attendance-data";
import { FEEDBACK_DAILY_LIMIT, feedbackAlert, utcDayStartIso, validateFeedback } from "@/lib/staff-feedback";
import { countSentToday, feedbackReceiptHash } from "@/lib/staff-feedback-data";
import { STAFF_DEVICE_COOKIE, STAFF_TOKEN_PATTERN, resolveStaffForDevice } from "@/lib/staff-portal-data";
import { getSupabaseAdmin } from "@/lib/supabase";

// Ideas, feedback and complaints from the private staff link. Only the phone
// the link is locked to can send. Anonymous messages store no staff_id (see
// lib/staff-feedback-data.ts) and never trigger an instant alert; neither do
// owner-only ones. Alerts never include the message text.

export type StaffFeedbackState = { error?: string; success?: string };

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").slice(0, maxLength);
}

export async function sendFeedbackAction(_previous: StaffFeedbackState, formData: FormData): Promise<StaffFeedbackState> {
  const token = field(formData, "token", 80).trim();
  if (!STAFF_TOKEN_PATTERN.test(token)) return { error: "This link isn't active on this phone. Ask your manager." };
  let staff: Awaited<ReturnType<typeof resolveStaffForDevice>>;
  try {
    const jar = await cookies();
    staff = await resolveStaffForDevice(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
  if (!staff) return { error: "This link isn't active on this phone. Ask your manager." };

  const parsed = validateFeedback({
    category: field(formData, "category", 20).trim(),
    message: field(formData, "message", 1200),
    anonymous: formData.get("anonymous") === "on",
    ownerOnly: formData.get("owner_only") === "on"
  });
  if (!parsed.ok) return { error: parsed.error };
  const feedback = parsed.value;

  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Something went wrong. Please try again." };

  try {
    if ((await countSentToday(staff.restaurantId, staff.staffId, utcDayStartIso(new Date()))) >= FEEDBACK_DAILY_LIMIT) {
      return { error: `You can send up to ${FEEDBACK_DAILY_LIMIT} messages a day. Please try again tomorrow.` };
    }
  } catch {
    return { error: "Something went wrong. Please try again." };
  }

  const id = randomUUID();
  let receiptHash: string | null = null;
  if (feedback.anonymous) {
    try {
      receiptHash = feedbackReceiptHash(staff.staffId, id);
    } catch {
      return { error: "Something went wrong. Please try again." };
    }
  }
  const { error } = await admin.from("staff_feedback").insert({
    id,
    restaurant_id: staff.restaurantId,
    staff_id: feedback.anonymous ? null : staff.staffId,
    anonymous: feedback.anonymous,
    receipt_hash: receiptHash,
    category: feedback.category,
    message: feedback.message,
    owner_only: feedback.ownerOnly
  });
  if (error) return { error: "Your message could not be sent. Please try again." };

  if (!feedback.anonymous && !feedback.ownerOnly) {
    const restaurantId = staff.restaurantId;
    const staffName = staff.fullName;
    const subjectStaffId = staff.staffId;
    after(async () => {
      try {
        const [rules, restaurantResult] = await Promise.all([
          getLateRules(restaurantId),
          admin.from("restaurants").select("name,phone_country_code").eq("id", restaurantId).maybeSingle()
        ]);
        if (!(await staffAlertHasTargets(restaurantId, rules))) return;
        const restaurant = (restaurantResult.data ?? null) as { name?: string; phone_country_code?: string | null } | null;
        await sendStaffAlert({
          restaurantId,
          rules,
          phoneCountryCode: restaurant?.phone_country_code,
          message: feedbackAlert({
            staffName,
            restaurantName: restaurant?.name ?? "Staff",
            category: feedback.category,
            appUrl: publicAppUrl()
          }),
          team: {
            kind: "feedback",
            title: `💬 New feedback from ${staffName}`,
            subjectStaffId,
            restaurantName: restaurant?.name
          }
        });
      } catch {
        // Best effort: the message is on the Feedback page either way.
      }
    });
  }

  revalidatePath(`/staff/${token}`);
  revalidatePath("/admin/staff/feedback");
  return {
    success: feedback.anonymous
      ? "Sent without your name. You can follow it below."
      : feedback.ownerOnly
        ? "Sent to the owner. You can follow it below."
        : "Sent. You can follow it below."
  };
}
