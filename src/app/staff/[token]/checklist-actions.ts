"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import { getLateRules, getOpenSession } from "@/lib/staff-attendance-data";
import { coverTakenMessage } from "@/lib/staff-checklist";
import { setChecklistTick, takeChecklistCover } from "@/lib/staff-checklist-data";
import { STAFF_DEVICE_COOKIE, STAFF_TOKEN_PATTERN, resolveStaffForDevice } from "@/lib/staff-portal-data";
import { getSupabaseAdmin } from "@/lib/supabase";

export type ChecklistTickState = { ok?: boolean; error?: string };
export type ChecklistTakeState = { ok?: boolean; error?: string };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

/**
 * Tick or untick one checklist duty from the private staff link. Only works
 * on the phone the link is locked to, while clocked in, for a duty on a
 * checklist of today's shift.
 */
export async function tickChecklistItemAction(formData: FormData): Promise<ChecklistTickState> {
  const token = field(formData, "token", 80);
  const checklistId = field(formData, "checklist_id", 40);
  const itemId = field(formData, "item_id", 40);
  const done = field(formData, "done", 5);
  if (
    !STAFF_TOKEN_PATTERN.test(token) ||
    !UUID_PATTERN.test(checklistId) ||
    !UUID_PATTERN.test(itemId) ||
    (done !== "true" && done !== "false")
  ) {
    return { error: "Refresh the page and try again." };
  }
  try {
    const jar = await cookies();
    const staff = await resolveStaffForDevice(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
    if (!staff) return { error: "This link isn't active on this phone. Ask your manager." };
    const session = await getOpenSession(staff.restaurantId, staff.staffId);
    if (!session) return { error: "You're not clocked in. Refresh the page." };
    const saved = await setChecklistTick({
      restaurantId: staff.restaurantId,
      staffId: staff.staffId,
      session,
      checklistId,
      itemId,
      done: done === "true"
    });
    return saved ? { ok: true } : { error: "This checklist changed. Refresh the page." };
  } catch {
    return { error: "Couldn't save. Check your connection and try again." };
  }
}

/**
 * "I'll do it today": take a checklist none of whose owners is working, from
 * the private staff link while clocked in. The first person to tap gets it;
 * if the alert group was told about the list, it hears who took it.
 */
export async function takeChecklistAction(formData: FormData): Promise<ChecklistTakeState> {
  const token = field(formData, "token", 80);
  const checklistId = field(formData, "checklist_id", 40);
  if (!STAFF_TOKEN_PATTERN.test(token) || !UUID_PATTERN.test(checklistId)) {
    return { error: "Refresh the page and try again." };
  }
  try {
    const jar = await cookies();
    const staff = await resolveStaffForDevice(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
    if (!staff) return { error: "This link isn't active on this phone. Ask your manager." };
    const session = await getOpenSession(staff.restaurantId, staff.staffId);
    if (!session) return { error: "You're not clocked in. Refresh the page." };
    const result = await takeChecklistCover({
      restaurantId: staff.restaurantId,
      staffId: staff.staffId,
      workDate: session.work_date,
      checklistId
    });
    revalidatePath(`/staff/${token}`);
    if (!result.ok) {
      return {
        error:
          result.reason === "taken"
            ? `${result.takenByName ?? "Someone"} is already doing this list today.`
            : "This list doesn't need anyone now. Refresh the page."
      };
    }
    if (result.groupWasTold) {
      const restaurantId = staff.restaurantId;
      after(async () => {
        try {
          const rules = await getLateRules(restaurantId);
          const groupOnly = { alertPhones: [], alertGroupJid: rules.alertGroupJid };
          if (!(await staffAlertHasTargets(restaurantId, groupOnly))) return;
          const admin = getSupabaseAdmin();
          if (!admin) return;
          const { data: restaurant } = await admin.from("restaurants").select("name").eq("id", restaurantId).maybeSingle();
          await sendStaffAlert({
            restaurantId,
            rules: groupOnly,
            team: {
              kind: "checklist_covered",
              title: `✅ ${staff.fullName} took over ${result.checklistName}`,
              subjectStaffId: staff.staffId,
              restaurantName: (restaurant as { name?: string } | null)?.name
            },
            message: coverTakenMessage({
              restaurantName: (restaurant as { name?: string } | null)?.name ?? "Staff",
              staffName: staff.fullName,
              checklistName: result.checklistName,
              absentNote: result.absentNote
            })
          });
        } catch {
          // The take is saved; the group post is a courtesy.
        }
      });
    }
    return { ok: true };
  } catch {
    return { error: "Couldn't save. Check your connection and try again." };
  }
}
