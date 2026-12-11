"use server";

import { cookies } from "next/headers";
import { getOpenSession } from "@/lib/staff-attendance-data";
import { setChecklistTick } from "@/lib/staff-checklist-data";
import { STAFF_DEVICE_COOKIE, STAFF_TOKEN_PATTERN, resolveStaffForDevice } from "@/lib/staff-portal-data";

export type ChecklistTickState = { ok?: boolean; error?: string };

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
