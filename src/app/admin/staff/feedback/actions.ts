"use server";

import { revalidatePath } from "next/cache";
import { STAFF_MANAGEMENT_ROLES, canViewStaffSalaries } from "@/lib/staff";
import { FEEDBACK_REPLY_MAX, isFeedbackStatus } from "@/lib/staff-feedback";
import { saveFeedbackUpdate } from "@/lib/staff-feedback-reply";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

// Manager feedback writes: status, reply, "acted on". Owner-only messages are
// readable and writable by owner roles only. Every query is scoped by the
// session's restaurant_id.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FeedbackFormState = { error?: string; success?: string; warning?: string; manualWhatsAppUrl?: string };

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

export async function updateFeedbackAction(_previous: FeedbackFormState, formData: FormData): Promise<FeedbackFormState> {
  const session = await requireRestaurantRole([...STAFF_MANAGEMENT_ROLES], { area: "staff" });
  const feedbackId = field(formData, "feedback_id", 80);
  if (!UUID_PATTERN.test(feedbackId)) return { error: "Message not found." };
  const chosenStatus = field(formData, "status", 20);
  if (!isFeedbackStatus(chosenStatus)) return { error: "Choose a status." };
  const reply = String(formData.get("reply") ?? "").replace(/\r\n/g, "\n").trim();
  if (reply.length > FEEDBACK_REPLY_MAX) return { error: `Keep the reply under ${FEEDBACK_REPLY_MAX} characters.` };
  if (!getSupabaseAdmin()) return { error: "Feedback is unavailable." };

  const result = await saveFeedbackUpdate(
    {
      restaurantId: session.restaurantId,
      userId: session.userId,
      via: "dashboard",
      restaurant: session.restaurant,
      includeOwnerOnly: canViewStaffSalaries(session.role)
    },
    { feedbackId, chosenStatus, reply, actedOn: formData.get("acted_on") === "on" }
  );
  if (!result.error) {
    revalidatePath("/admin/staff/feedback");
    revalidatePath("/admin");
  }
  return result;
}
