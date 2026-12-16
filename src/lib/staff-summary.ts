import "server-only";
import { dayAttendance } from "@/lib/staff-attendance";
import { getAttendanceSessions } from "@/lib/staff-attendance-data";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { getApprovedLeave } from "@/lib/staff-leave-data";
import { approvedLeaveByDate } from "@/lib/staff-leave";
import { addDays } from "@/lib/staff-roster";
import { getRestaurantDateKey } from "@/lib/date-time";
import { getRestaurantLocalization } from "@/lib/localization";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sendRestaurantWhatsAppText } from "@/lib/whatsapp-integration";

// The pilot is UAE-only. Use the same grace, split shifts and leave rules as Attendance.
const profile = getRestaurantLocalization({ country_code: "AE" });

export async function staffDayCounts(restaurantId: string, date: string, now = new Date()) {
  const [sessions, entries, leave] = await Promise.all([
    getAttendanceSessions(restaurantId, date, date),
    getRosterEntries(restaurantId, date, date),
    getApprovedLeave(restaurantId, date, date)
  ]);
  const approved = approvedLeaveByDate(leave, date, date);
  const people = new Set([...entries, ...sessions, ...leave].map(row => row.staff_id));
  const counts = { scheduled: 0, attended: 0, late: 0, absent: 0, onLeave: 0, working: 0 };
  for (const id of people) {
    const shifts = entries.filter(row => row.staff_id === id);
    const punches = sessions.filter(row => row.staff_id === id);
    const day = dayAttendance({
      date, entries: shifts, sessions: punches, leaveType: approved.get(id)?.get(date),
      utcOffset: profile.utcOffset, nowIso: now.toISOString()
    });
    if (shifts.some(row => row.entry_kind === "shift")) counts.scheduled++;
    if (punches.length) counts.attended++;
    if (day.status === "working") counts.working++;
    if (day.lateMinutes) counts.late++;
    if (day.status === "absent") counts.absent++;
    if (day.status === "on_leave") counts.onLeave++;
  }
  return counts;
}

// Existing morning cron has three passes. A unique claim protects against
// concurrent sends. Never retry an ambiguous WhatsApp delivery automatically.
export async function runStaffSummaries(now = new Date()) {
  const db = getSupabaseAdmin();
  if (!db) return;
  const date = addDays(getRestaurantDateKey(now, profile), -1);
  const { data, error } = await db.rpc("pending_staff_summaries", { target_date: date });
  if (error) throw new Error("Staff summary queue unavailable");
  const targets = (data ?? []) as { restaurant_id: string; group_jid: string }[];
  for (let offset = 0; offset < targets.length; offset += 4) {
    await Promise.all(targets.slice(offset, offset + 4).map(async target => {
      const id = target.restaurant_id;
      const key = { restaurant_id: id, work_date: date };
      try {
        const counts = await staffDayCounts(id, date, now);
        const claim = await db.from("staff_summary_deliveries").insert(key);
        if (claim.error?.code === "23505") return;
        if (claim.error) throw new Error("Claim failed");
        const message = [
          `Staff attendance · ${date}`,
          `Scheduled ${counts.scheduled} · Attended ${counts.attended}`,
          `Late ${counts.late} · Absent ${counts.absent} · On leave ${counts.onLeave}`
        ].join("\n");
        const sent = await sendRestaurantWhatsAppText(id, target.group_jid, message).catch(() => null);
        const result = await db.from("staff_summary_deliveries").update({ status: sent ? "sent" : "failed" }).match(key);
        if (result.error || !sent) throw new Error("Delivery failed");
      } catch {
        console.warn("Staff summary could not be completed", { restaurantId: id, date });
      }
    }));
  }
}
