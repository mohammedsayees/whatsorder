"use server";

import { revalidatePath } from "next/cache";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { STAFF_MANAGEMENT_ROLES, parseDateKey } from "@/lib/staff";
import {
  addDays,
  buildRosterGroupMessage,
  buildRosterMessage,
  isoWeekday,
  mondayOf,
  shiftsOverlap,
  validateShift,
  weekDates,
  worksOn,
  type RosterEntry,
  type ShiftTemplate
} from "@/lib/staff-roster";
import { ROSTER_ENTRY_COLUMNS, getRosterEntries, getRosterStaff } from "@/lib/staff-roster-data";
import { LEAVE_TYPE_LABELS, approvedLeaveByDate } from "@/lib/staff-leave";
import { getApprovedLeave } from "@/lib/staff-leave-data";
import { getLateRules } from "@/lib/staff-attendance-data";
import { parseShiftReminderSettings } from "@/lib/staff-shift-reminder";
import { sendRestaurantWhatsAppText } from "@/lib/whatsapp-integration";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { buildWhatsAppUrl } from "@/lib/whatsapp";

// Duty roster writes. Every action re-checks the role and scopes each query
// by the session's restaurant_id.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RosterFormState = { error?: string; success?: string };

export type PublishRosterState = {
  error?: string;
  success?: string;
  /** People WhatsApp could not reach: send from this phone instead. */
  manual?: { name: string; whatsAppUrl: string }[];
};

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

function managers() {
  return requireRestaurantRole([...STAFF_MANAGEMENT_ROLES], { area: "staff" });
}

function revalidateRoster() {
  revalidatePath("/admin/staff/roster");
}

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("The roster is unavailable.");
  return admin;
}

/** Staff see published weeks; flag that the published copy is now out of date. */
async function markWeekChanged(restaurantId: string, workDate: string) {
  await requireAdmin()
    .from("staff_roster_weeks")
    .update({ changed_since_publish: true })
    .eq("restaurant_id", restaurantId)
    .eq("week_start", mondayOf(workDate));
}

async function loadMember(restaurantId: string, staffId: string) {
  const { data, error } = await requireAdmin()
    .from("staff_members")
    .select("id,full_name,status,joining_date,leaving_date")
    .eq("id", staffId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error || !data) return null;
  return data as { id: string; full_name: string; status: string; joining_date: string; leaving_date: string | null };
}

/** The approved leave type on that date, if the person is on leave. */
async function leaveOn(restaurantId: string, staffId: string, workDate: string) {
  const leave = await getApprovedLeave(restaurantId, workDate, workDate, staffId);
  return approvedLeaveByDate(leave, workDate, workDate).get(staffId)?.get(workDate) ?? null;
}

async function dayEntries(restaurantId: string, staffId: string, workDate: string) {
  const { data, error } = await requireAdmin()
    .from("staff_roster_entries")
    .select(ROSTER_ENTRY_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId)
    .eq("work_date", workDate);
  if (error) throw new Error("The roster could not be loaded.");
  return (data ?? []) as RosterEntry[];
}

// ---------------------------------------------------------------------------
// Shift templates
// ---------------------------------------------------------------------------

export async function createShiftTemplateAction(
  _previous: RosterFormState,
  formData: FormData
): Promise<RosterFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "The roster is unavailable." };

  const name = field(formData, "name", 40);
  if (!name) return { error: "Name the shift, like Morning." };
  const shift = validateShift({
    start: field(formData, "start_time", 8),
    end: field(formData, "end_time", 8),
    breakMinutes: field(formData, "break_minutes", 4)
  });
  if (!shift.ok) return { error: shift.error };

  const { error } = await admin.from("staff_shift_templates").insert({
    restaurant_id: session.restaurantId,
    name,
    start_time: shift.value.start,
    end_time: shift.value.end,
    break_minutes: shift.value.breakMinutes,
    created_by_user_id: session.userId
  });
  if (error) return { error: "The shift could not be saved. Please try again." };
  revalidateRoster();
  return { success: `${name} saved.` };
}

export async function deleteShiftTemplateAction(formData: FormData) {
  const session = await managers();
  const templateId = field(formData, "template_id", 80);
  if (!UUID_PATTERN.test(templateId)) return;
  // Roster entries keep their times; only the template link is cleared.
  const { error } = await requireAdmin()
    .from("staff_shift_templates")
    .delete()
    .eq("id", templateId)
    .eq("restaurant_id", session.restaurantId);
  if (error) throw new Error("The shift could not be removed.");
  revalidateRoster();
}

// ---------------------------------------------------------------------------
// Roster entries
// ---------------------------------------------------------------------------

export async function addRosterShiftAction(
  _previous: RosterFormState,
  formData: FormData
): Promise<RosterFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "The roster is unavailable." };

  const staffId = field(formData, "staff_id", 80);
  const workDate = parseDateKey(field(formData, "work_date", 20));
  const templateId = field(formData, "template_id", 80);
  const note = field(formData, "note", 200);
  if (!UUID_PATTERN.test(staffId) || !workDate) return { error: "Refresh the roster and try again." };

  let template: ShiftTemplate | null = null;
  if (templateId && templateId !== "custom") {
    if (!UUID_PATTERN.test(templateId)) return { error: "Choose a shift." };
    const { data } = await admin
      .from("staff_shift_templates")
      .select("id,name,start_time,end_time,break_minutes")
      .eq("id", templateId)
      .eq("restaurant_id", session.restaurantId)
      .maybeSingle();
    if (!data) return { error: "That shift no longer exists." };
    template = data as ShiftTemplate;
  }

  const shift = validateShift(
    template
      ? { start: template.start_time, end: template.end_time, breakMinutes: String(template.break_minutes) }
      : {
          start: field(formData, "start_time", 8),
          end: field(formData, "end_time", 8),
          breakMinutes: field(formData, "break_minutes", 4)
        }
  );
  if (!shift.ok) return { error: shift.error };

  const member = await loadMember(session.restaurantId, staffId);
  if (!member) return { error: "Staff member not found." };
  if (!worksOn(member, workDate)) return { error: `${member.full_name} is not employed on that date.` };
  const onLeave = await leaveOn(session.restaurantId, staffId, workDate);
  if (onLeave) return { error: `${member.full_name} is on ${LEAVE_TYPE_LABELS[onLeave].toLowerCase()} that day.` };

  const existing = await dayEntries(session.restaurantId, staffId, workDate);
  if (existing.some((entry) => entry.entry_kind === "day_off")) {
    return { error: "That day is marked as a day off. Remove the day off first." };
  }
  const clash = existing.find(
    (entry) =>
      entry.start_time &&
      entry.end_time &&
      shiftsOverlap({ start: entry.start_time, end: entry.end_time }, { start: shift.value.start, end: shift.value.end })
  );
  if (clash) return { error: "This overlaps another shift on the same day." };

  const { error } = await admin.from("staff_roster_entries").insert({
    restaurant_id: session.restaurantId,
    staff_id: staffId,
    work_date: workDate,
    entry_kind: "shift",
    start_time: shift.value.start,
    end_time: shift.value.end,
    break_minutes: shift.value.breakMinutes,
    template_id: template?.id ?? null,
    note: note || null,
    created_by_user_id: session.userId
  });
  if (error) return { error: "The shift could not be added. Please try again." };

  await markWeekChanged(session.restaurantId, workDate);
  revalidateRoster();
  return { success: "Shift added." };
}

/** Mark a day off, replacing any shifts that day. */
export async function setRosterDayOffAction(formData: FormData) {
  const session = await managers();
  const admin = requireAdmin();
  const staffId = field(formData, "staff_id", 80);
  const workDate = parseDateKey(field(formData, "work_date", 20));
  if (!UUID_PATTERN.test(staffId) || !workDate) return;

  const member = await loadMember(session.restaurantId, staffId);
  if (!member || !worksOn(member, workDate)) return;
  if (await leaveOn(session.restaurantId, staffId, workDate)) return;

  const removed = await admin
    .from("staff_roster_entries")
    .delete()
    .eq("restaurant_id", session.restaurantId)
    .eq("staff_id", staffId)
    .eq("work_date", workDate);
  if (removed.error) throw new Error("The day off could not be saved.");
  const { error } = await admin.from("staff_roster_entries").insert({
    restaurant_id: session.restaurantId,
    staff_id: staffId,
    work_date: workDate,
    entry_kind: "day_off",
    created_by_user_id: session.userId
  });
  if (error) throw new Error("The day off could not be saved.");

  await markWeekChanged(session.restaurantId, workDate);
  revalidateRoster();
}

export async function deleteRosterEntryAction(formData: FormData) {
  const session = await managers();
  const entryId = field(formData, "entry_id", 80);
  if (!UUID_PATTERN.test(entryId)) return;
  const { data, error } = await requireAdmin()
    .from("staff_roster_entries")
    .delete()
    .eq("id", entryId)
    .eq("restaurant_id", session.restaurantId)
    .select("work_date");
  if (error) throw new Error("The entry could not be removed.");
  const removed = (data ?? [])[0] as { work_date: string } | undefined;
  if (removed) await markWeekChanged(session.restaurantId, removed.work_date);
  revalidateRoster();
}

// ---------------------------------------------------------------------------
// Whole-week shortcuts
// ---------------------------------------------------------------------------

function weekStartFrom(formData: FormData) {
  const parsed = parseDateKey(field(formData, "week_start", 20));
  return parsed && isoWeekday(parsed) === 1 ? parsed : null;
}

/**
 * Copy last week's roster into this week for everyone who has nothing
 * scheduled this week yet. People with entries this week are left alone.
 */
export async function copyPreviousWeekAction(
  _previous: RosterFormState,
  formData: FormData
): Promise<RosterFormState> {
  const session = await managers();
  const weekStart = weekStartFrom(formData);
  if (!weekStart) return { error: "Refresh the roster and try again." };
  const previousStart = addDays(weekStart, -7);

  const [staff, previous, current, leave] = await Promise.all([
    getRosterStaff(session.restaurantId, weekStart),
    getRosterEntries(session.restaurantId, previousStart, addDays(previousStart, 6)),
    getRosterEntries(session.restaurantId, weekStart, addDays(weekStart, 6)),
    getApprovedLeave(session.restaurantId, weekStart, addDays(weekStart, 6))
  ]);
  const onLeave = approvedLeaveByDate(leave, weekStart, addDays(weekStart, 6));
  const busy = new Set(current.map((entry) => entry.staff_id));
  const members = new Map(staff.map((member) => [member.id, member]));
  const rows = previous
    .filter((entry) => !busy.has(entry.staff_id))
    .map((entry) => ({ entry, member: members.get(entry.staff_id), workDate: addDays(entry.work_date, 7) }))
    .filter(
      ({ entry, member, workDate }) =>
        member && member.status !== "left" && worksOn(member, workDate) && !onLeave.get(entry.staff_id)?.has(workDate)
    )
    .map(({ entry, workDate }) => ({
      restaurant_id: session.restaurantId,
      staff_id: entry.staff_id,
      work_date: workDate,
      entry_kind: entry.entry_kind,
      start_time: entry.start_time,
      end_time: entry.end_time,
      break_minutes: entry.break_minutes,
      template_id: entry.template_id,
      note: entry.note,
      created_by_user_id: session.userId
    }));

  if (rows.length === 0) {
    return {
      error:
        previous.length === 0
          ? "Last week's roster is empty."
          : "Everyone on last week's roster already has shifts this week."
    };
  }
  const { error } = await requireAdmin().from("staff_roster_entries").insert(rows);
  if (error) return { error: "Last week could not be copied. Please try again." };

  await markWeekChanged(session.restaurantId, weekStart);
  revalidateRoster();
  const people = new Set(rows.map((row) => row.staff_id)).size;
  return { success: `Copied last week for ${people} ${people === 1 ? "person" : "people"}.` };
}

/** Add each person's usual day off where that day is still empty. */
export async function fillDaysOffAction(
  _previous: RosterFormState,
  formData: FormData
): Promise<RosterFormState> {
  const session = await managers();
  const weekStart = weekStartFrom(formData);
  if (!weekStart) return { error: "Refresh the roster and try again." };

  const [staff, current, leave] = await Promise.all([
    getRosterStaff(session.restaurantId, weekStart),
    getRosterEntries(session.restaurantId, weekStart, addDays(weekStart, 6)),
    getApprovedLeave(session.restaurantId, weekStart, addDays(weekStart, 6))
  ]);
  const taken = new Set(current.map((entry) => `${entry.staff_id}:${entry.work_date}`));
  for (const [staffId, dates] of approvedLeaveByDate(leave, weekStart, addDays(weekStart, 6))) {
    for (const date of dates.keys()) taken.add(`${staffId}:${date}`);
  }
  const rows = staff
    .filter((member) => member.status !== "left" && member.weekly_day_off)
    .map((member) => ({ member, workDate: addDays(weekStart, (member.weekly_day_off as number) - 1) }))
    .filter(({ member, workDate }) => worksOn(member, workDate) && !taken.has(`${member.id}:${workDate}`))
    .map(({ member, workDate }) => ({
      restaurant_id: session.restaurantId,
      staff_id: member.id,
      work_date: workDate,
      entry_kind: "day_off" as const,
      created_by_user_id: session.userId
    }));

  if (rows.length === 0) {
    return {
      error: staff.some((member) => member.weekly_day_off)
        ? "Usual days off are already filled (or those days already have shifts)."
        : "No one has a usual day off yet. Set it on each person's profile."
    };
  }
  const { error } = await requireAdmin().from("staff_roster_entries").insert(rows);
  if (error) return { error: "Days off could not be added. Please try again." };

  await markWeekChanged(session.restaurantId, weekStart);
  revalidateRoster();
  return { success: `Added ${rows.length} day${rows.length === 1 ? "" : "s"} off.` };
}

/**
 * Publish the week: staff can see it on their page, and each scheduled person
 * gets their week on WhatsApp. Where WhatsApp can't deliver, the manager gets
 * a ready-to-send link per person. With "send_to_group" ticked, the whole
 * week is also posted to the owner's staff alert group (Attendance settings).
 */
export async function publishRosterWeekAction(
  _previous: PublishRosterState,
  formData: FormData
): Promise<PublishRosterState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  const weekStart = weekStartFrom(formData);
  if (!admin) return { error: "The roster is unavailable." };
  if (!weekStart) return { error: "Refresh the roster and try again." };

  const [staff, entries, leave, existing] = await Promise.all([
    getRosterStaff(session.restaurantId, weekStart),
    getRosterEntries(session.restaurantId, weekStart, addDays(weekStart, 6)),
    getApprovedLeave(session.restaurantId, weekStart, addDays(weekStart, 6)),
    admin
      .from("staff_roster_weeks")
      .select("week_start")
      .eq("restaurant_id", session.restaurantId)
      .eq("week_start", weekStart)
      .maybeSingle()
  ]);
  if (entries.length === 0) return { error: "Add some shifts before publishing." };

  const { error } = await admin.from("staff_roster_weeks").upsert(
    {
      restaurant_id: session.restaurantId,
      week_start: weekStart,
      published_at: new Date().toISOString(),
      published_by_user_id: session.userId,
      changed_since_publish: false
    },
    { onConflict: "restaurant_id,week_start" }
  );
  if (error) return { error: "The roster could not be published. Please try again." };
  revalidateRoster();

  const updated = Boolean(existing.data);
  const leaveByStaff = approvedLeaveByDate(leave, weekStart, addDays(weekStart, 6));
  const scheduled = staff.filter(
    (member) =>
      member.status !== "left" &&
      (entries.some((entry) => entry.staff_id === member.id) || leaveByStaff.has(member.id))
  );
  const sent: string[] = [];
  const manual: { name: string; whatsAppUrl: string }[] = [];
  const dates = new Set(weekDates(weekStart));

  for (const member of scheduled) {
    const message = buildRosterMessage({
      staffName: member.full_name,
      restaurantName: session.restaurant.name,
      weekStart,
      entries: entries.filter((entry) => entry.staff_id === member.id && dates.has(entry.work_date)),
      updated,
      leave: leaveByStaff.get(member.id)
    });
    let delivered = false;
    try {
      const result = await sendRiderWhatsApp({
        restaurantId: session.restaurantId,
        phone: member.phone,
        phoneCountryCode: session.restaurant.phone_country_code,
        message
      });
      delivered = result.delivered;
    } catch {
      delivered = false;
    }
    if (delivered) sent.push(member.full_name);
    else {
      manual.push({
        name: member.full_name,
        whatsAppUrl: buildWhatsAppUrl(member.phone, message, session.restaurant.phone_country_code)
      });
    }
  }

  const parts = [`Published. Staff can see this week on their staff page.`];
  if (sent.length) parts.push(`Sent on WhatsApp to ${sent.length} ${sent.length === 1 ? "person" : "people"}.`);
  if (manual.length) parts.push(`WhatsApp couldn't reach ${manual.length}; send theirs below.`);

  if (formData.get("send_to_group") === "1") {
    let group: { jid: string; name: string } | null = null;
    try {
      const rules = await getLateRules(session.restaurantId);
      if (rules.alertGroupJid) group = { jid: rules.alertGroupJid, name: rules.alertGroupName || "staff group" };
    } catch {
      group = null;
    }
    if (!group) {
      parts.push("No staff WhatsApp group is set, so nothing was posted to a group.");
    } else {
      const groupMessage = buildRosterGroupMessage({
        restaurantName: session.restaurant.name,
        weekStart,
        updated,
        people: scheduled.map((member) => ({
          name: member.full_name,
          entries: entries.filter((entry) => entry.staff_id === member.id && dates.has(entry.work_date)),
          leave: leaveByStaff.get(member.id)
        }))
      });
      let posted = false;
      try {
        posted = Boolean(await sendRestaurantWhatsAppText(session.restaurantId, group.jid, groupMessage));
      } catch {
        posted = false;
      }
      parts.push(
        posted
          ? `Posted to the “${group.name}” group.`
          : `Couldn't post to the “${group.name}” group. Check that WhatsApp is connected in Settings.`
      );
    }
  }
  return { success: parts.join(" "), manual };
}

/** Owners and managers: WhatsApp each person N minutes before their shifts. */
export async function saveShiftRemindersAction(_previous: RosterFormState, formData: FormData): Promise<RosterFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "The roster is unavailable." };
  const parsed = parseShiftReminderSettings({
    enabled: formData.get("shift_reminders_enabled") === "on",
    minutes: field(formData, "shift_reminder_minutes", 4)
  });
  if (!parsed.ok) return { error: parsed.error };

  const { error } = await admin.from("staff_attendance_settings").upsert(
    {
      restaurant_id: session.restaurantId,
      shift_reminders_enabled: parsed.value.enabled,
      shift_reminder_minutes: parsed.value.minutes,
      updated_by_user_id: session.userId,
      updated_at: new Date().toISOString()
    },
    { onConflict: "restaurant_id" }
  );
  if (error) return { error: "Shift reminders could not be saved. Please try again." };
  revalidateRoster();
  return {
    success: parsed.value.enabled
      ? `Saved. Staff get a WhatsApp reminder ${parsed.value.minutes} minutes before each shift.`
      : "Saved. Shift reminders are off."
  };
}
