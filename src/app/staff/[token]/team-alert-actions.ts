"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { STAFF_DEVICE_COOKIE, STAFF_TOKEN_PATTERN, resolveStaffForDevice } from "@/lib/staff-portal-data";
import { getTeamRoleForStaff, markTeamAlertsSeen } from "@/lib/staff-team-alerts-data";

// Team alerts on the staff page of a linked owner or manager. Only the phone
// the link is locked to can act, and only while the linked dashboard login
// is still an owner or manager of the restaurant.

/** Mark every team alert up to now as read. */
export async function markTeamAlertsSeenAction(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "").trim();
  if (!STAFF_TOKEN_PATTERN.test(token)) return;
  const jar = await cookies();
  try {
    const staff = await resolveStaffForDevice(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
    if (!staff) return;
    if (!(await getTeamRoleForStaff(staff.restaurantId, staff.staffId))) return;
    await markTeamAlertsSeen(staff.restaurantId, staff.staffId);
  } catch {
    return;
  }
  revalidatePath(`/staff/${token}`);
}
