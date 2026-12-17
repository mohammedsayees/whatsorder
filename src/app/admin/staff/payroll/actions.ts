"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getRestaurantLocalization } from "@/lib/localization";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { STAFF_SALARY_ROLES, parseDateKey } from "@/lib/staff";
import { staffToday } from "@/lib/staff-data";
import {
  canPrepareMonth,
  monthKeyOf,
  parsePayrollMonth,
  payslipReadyMessage,
  payslipTotals,
  type PayslipLine
} from "@/lib/staff-payroll";
import {
  buildPayrollCandidates,
  getPayrollRunById,
  getPayslip,
  getPayslipsForRun,
  type PayrollCandidate
} from "@/lib/staff-payroll-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { ADVANCE_LINE_ID, advanceBalances } from "@/lib/staff-advances";
import { getAdvances, getRepayments } from "@/lib/staff-advances-data";

// Payroll writes. Owner roles only (restaurant_admin, owner): salary data.
// Payslips can only change while their month's payroll is a draft. Every
// query is scoped by the session's restaurant_id.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PayrollFormState = {
  error?: string;
  success?: string;
  manual?: Array<{ name: string; url: string }>;
};

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

function owners() {
  return requireRestaurantRole([...STAFF_SALARY_ROLES], { area: "staff" });
}

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Payroll is unavailable.");
  return admin;
}

function revalidatePayroll() {
  revalidatePath("/admin/staff/payroll", "layout");
}

function payslipRow(restaurantId: string, runId: string, candidate: PayrollCandidate) {
  const iban = candidate.compensation.iban;
  return {
    restaurant_id: restaurantId,
    run_id: runId,
    staff_id: candidate.member.id,
    staff_name: candidate.member.full_name,
    job_title: candidate.member.job_title,
    pay_basis: candidate.compensation.pay_basis,
    lines: candidate.calculation.lines,
    details: candidate.calculation.details,
    gross_fils: candidate.calculation.grossFils,
    deductions_fils: candidate.calculation.deductionsFils,
    net_fils: candidate.calculation.netFils,
    bank_name: candidate.compensation.bank_name,
    iban_last4: iban ? iban.slice(-4) : null
  };
}

function negativeNames(candidates: PayrollCandidate[]) {
  return candidates.filter((candidate) => candidate.calculation.netFils < 0).map((candidate) => candidate.member.full_name);
}

/** Create the month's draft payroll with a calculated payslip for each paid staff member. */
export async function preparePayrollAction(_previous: PayrollFormState, formData: FormData): Promise<PayrollFormState> {
  const session = await owners();
  const admin = requireAdmin();
  const month = parsePayrollMonth(field(formData, "month", 7));
  if (!month) return { error: "Choose a month." };
  if (!canPrepareMonth(month, staffToday(session.restaurant))) {
    return { error: "Payroll can't be prepared for a future month." };
  }

  const { utcOffset } = getRestaurantLocalization(session.restaurant);
  const { candidates } = await buildPayrollCandidates(session.restaurantId, month, utcOffset);
  if (candidates.length === 0) return { error: "No eligible salaries for this month. Check payroll inclusion and salaries on staff profiles." };

  const { data: run, error } = await admin
    .from("staff_payroll_runs")
    .insert({
      restaurant_id: session.restaurantId,
      period_month: month.start,
      status: "draft",
      currency_code: getRestaurantLocalization(session.restaurant).currency_code,
      created_by_user_id: session.userId
    })
    .select("id")
    .single();
  if (error || !run) {
    return { error: error?.code === "23505" ? "Payroll for this month already exists." : "Payroll could not be created. Please try again." };
  }
  const { error: slipError } = await admin
    .from("staff_payslips")
    .insert(candidates.map((candidate) => payslipRow(session.restaurantId, run.id as string, candidate)));
  if (slipError) {
    await admin.from("staff_payroll_runs").delete().eq("id", run.id).eq("restaurant_id", session.restaurantId);
    return { error: "Payslips could not be created. Please try again." };
  }
  revalidatePayroll();
  return { success: `Draft payroll ready: ${candidates.length} payslip${candidates.length === 1 ? "" : "s"}.` };
}

async function loadDraftRun(restaurantId: string, runId: string) {
  if (!UUID_PATTERN.test(runId)) return null;
  const run = await getPayrollRunById(restaurantId, runId);
  return run && run.status === "draft" ? run : null;
}

/** Re-read salaries, leave and attendance into a draft, keeping manual lines. */
export async function recalculatePayrollAction(_previous: PayrollFormState, formData: FormData): Promise<PayrollFormState> {
  const session = await owners();
  const admin = requireAdmin();
  const run = await loadDraftRun(session.restaurantId, field(formData, "run_id", 80));
  if (!run) return { error: "Only a draft payroll can be recalculated." };
  const month = parsePayrollMonth(monthKeyOf(run.period_month));
  if (!month) return { error: "Payroll month is invalid." };

  const existing = await getPayslipsForRun(session.restaurantId, run.id);
  const manual = new Map(existing.map((slip) => [slip.staff_id, slip.lines.filter((line) => line.source === "manual")]));
  const { candidates } = await buildPayrollCandidates(
    session.restaurantId,
    month,
    getRestaurantLocalization(session.restaurant).utcOffset,
    (staffId) => manual.get(staffId) ?? []
  );
  const negative = negativeNames(candidates);
  if (negative.length > 0) {
    return { error: `Deductions are more than the pay for ${negative.join(", ")}. Remove a manual deduction first.` };
  }

  if (candidates.length > 0) {
    const { error } = await admin
      .from("staff_payslips")
      .upsert(
        candidates.map((candidate) => payslipRow(session.restaurantId, run.id, candidate)),
        { onConflict: "run_id,staff_id" }
      );
    if (error) return { error: "Payroll could not be recalculated. Please try again." };
  }
  const keep = new Set(candidates.map((candidate) => candidate.member.id));
  const stale = existing.filter((slip) => !keep.has(slip.staff_id)).map((slip) => slip.id);
  if (stale.length > 0) {
    const { error } = await admin.from("staff_payslips").delete().eq("restaurant_id", session.restaurantId).eq("run_id", run.id).in("id", stale);
    if (error) return { error: "Some outdated payslips could not be removed. Recalculate again before finalizing." };
  }
  revalidatePayroll();
  return { success: "Payroll recalculated from the latest salaries, leave and attendance." };
}

async function loadDraftPayslip(restaurantId: string, payslipId: string) {
  if (!UUID_PATTERN.test(payslipId)) return null;
  const payslip = await getPayslip(restaurantId, payslipId);
  if (!payslip) return null;
  const run = await loadDraftRun(restaurantId, payslip.run_id);
  return run ? payslip : null;
}

async function saveLines(restaurantId: string, payslipId: string, lines: PayslipLine[]) {
  const totals = payslipTotals(lines);
  if (totals.netFils < 0) return "Deductions can't be more than the pay.";
  const { error } = await requireAdmin()
    .from("staff_payslips")
    .update({ lines, gross_fils: totals.grossFils, deductions_fils: totals.deductionsFils, net_fils: totals.netFils })
    .eq("id", payslipId)
    .eq("restaurant_id", restaurantId);
  return error ? "The payslip could not be saved. Please try again." : null;
}

/** Add an addition (overtime, bonus) or a deduction (e.g. a fine) to a draft payslip. Advances are deducted automatically. */
export async function addPayslipLineAction(_previous: PayrollFormState, formData: FormData): Promise<PayrollFormState> {
  const session = await owners();
  const payslip = await loadDraftPayslip(session.restaurantId, field(formData, "payslip_id", 80));
  if (!payslip) return { error: "Only payslips in a draft payroll can be changed." };
  const type = field(formData, "type", 12);
  if (type !== "earning" && type !== "deduction") return { error: "Choose addition or deduction." };
  const label = field(formData, "label", 80);
  if (!label) return { error: "Describe the line, e.g. “Overtime” or “Uniform”." };
  const amountRaw = field(formData, "amount", 14).replace(/,/g, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(amountRaw) || Number(amountRaw) <= 0) return { error: "Enter an amount above zero." };
  const amountFils = Math.round(Number(amountRaw) * 100);
  if (payslip.lines.filter((line) => line.source === "manual").length >= 20) return { error: "Too many manual lines." };

  const error = await saveLines(session.restaurantId, payslip.id, [
    ...payslip.lines,
    { id: randomUUID(), label, amount_fils: amountFils, type, source: "manual" }
  ]);
  if (error) return { error };
  revalidatePayroll();
  return { success: type === "earning" ? "Addition saved." : "Deduction saved." };
}

export async function removePayslipLineAction(formData: FormData) {
  const session = await owners();
  const payslip = await loadDraftPayslip(session.restaurantId, field(formData, "payslip_id", 80));
  const lineId = field(formData, "line_id", 80);
  if (!payslip) return;
  const lines = payslip.lines.filter((line) => !(line.id === lineId && line.source === "manual"));
  if (lines.length === payslip.lines.length) return;
  await saveLines(session.restaurantId, payslip.id, lines);
  revalidatePayroll();
}

/** Lock the payroll, release payslips to staff links and tell each person on WhatsApp. */
export async function finalizePayrollAction(_previous: PayrollFormState, formData: FormData): Promise<PayrollFormState> {
  const session = await owners();
  const admin = requireAdmin();
  const run = await loadDraftRun(session.restaurantId, field(formData, "run_id", 80));
  if (!run) return { error: "This payroll is not a draft." };
  const payslips = await getPayslipsForRun(session.restaurantId, run.id);
  if (payslips.length === 0) return { error: "There are no payslips to finalise." };

  // A draft can predate an owner's payroll change. Check before recording repayments.
  const { data: members, error: membershipError } = await admin.from("staff_members")
    .select("id,on_payroll")
    .eq("restaurant_id", session.restaurantId)
    .in("id", payslips.map(slip => slip.staff_id));
  if (membershipError || !members) return { error: "Could not verify payroll eligibility. Please try again." };
  const eligible = new Set(members.filter(member => member.on_payroll === true).map(member => member.id));
  if (payslips.some(slip => !eligible.has(slip.staff_id))) {
    return { error: "A staff member is no longer on payroll. Recalculate the draft before finalizing." };
  }

  // Salary advance deductions become repayments when the payroll is final.
  const repayments = payslips
    .map((slip) => ({
      staffId: slip.staff_id,
      name: slip.staff_name,
      fils: slip.lines.find((line) => line.id === ADVANCE_LINE_ID && line.source === "auto")?.amount_fils ?? 0
    }))
    .filter((row) => row.fils > 0);
  if (repayments.length > 0) {
    const [advances, repaid] = await Promise.all([getAdvances(session.restaurantId), getRepayments(session.restaurantId)]);
    const owed = advanceBalances(advances, repaid, parsePayrollMonth(monthKeyOf(run.period_month))?.end);
    const over = repayments.filter((row) => row.fils > (owed.get(row.staffId)?.outstandingFils ?? 0));
    if (over.length > 0) {
      return {
        error: `The advance owed by ${over.map((row) => row.name).join(", ")} has changed. Recalculate the payroll first.`
      };
    }
    const { error: repaymentError } = await admin.from("staff_advance_repayments").insert(
      repayments.map((row) => ({
        restaurant_id: session.restaurantId,
        staff_id: row.staffId,
        amount_fils: row.fils,
        source: "payroll",
        run_id: run.id,
        recorded_by_user_id: session.userId
      }))
    );
    if (repaymentError) return { error: "Payroll could not be finalised. Please try again." };
  }

  const { data, error } = await admin
    .from("staff_payroll_runs")
    .update({ status: "finalized", finalized_at: new Date().toISOString(), finalized_by_user_id: session.userId })
    .eq("id", run.id)
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "draft")
    .select("id");
  if (error || !data || data.length === 0) {
    if (repayments.length > 0) await removeRunRepayments(session.restaurantId, run.id);
    return { error: error ? "Payroll could not be finalised. Please try again." : "This payroll is not a draft." };
  }
  revalidatePayroll();
  revalidatePath("/admin/staff/advances");

  if (formData.get("notify") !== "on") return { success: "Payroll finalised. Payslips are on each person's staff page." };

  const { data: phones } = await admin
    .from("staff_members")
    .select("id,phone")
    .eq("restaurant_id", session.restaurantId)
    .in(
      "id",
      payslips.map((slip) => slip.staff_id)
    );
  const phoneFor = new Map(((phones ?? []) as Array<{ id: string; phone: string }>).map((row) => [row.id, row.phone]));
  const manual: Array<{ name: string; url: string }> = [];
  let sent = 0;
  for (const slip of payslips) {
    const phone = phoneFor.get(slip.staff_id);
    if (!phone) continue;
    const message = payslipReadyMessage({
      staffName: slip.staff_name,
      restaurantName: session.restaurant.name,
      monthKey: monthKeyOf(run.period_month)
    });
    try {
      const result = await sendRiderWhatsApp({
        restaurantId: session.restaurantId,
        phone,
        phoneCountryCode: session.restaurant.phone_country_code,
        message
      });
      if (result.delivered) {
        sent += 1;
        continue;
      }
    } catch {
      // Falls through to the manual link.
    }
    manual.push({ name: slip.staff_name, url: buildWhatsAppUrl(phone, message, session.restaurant.phone_country_code) });
  }
  return {
    success: `Payroll finalised. ${sent} of ${payslips.length} told on WhatsApp.`,
    ...(manual.length ? { manual } : {})
  };
}

async function removeRunRepayments(restaurantId: string, runId: string) {
  await requireAdmin()
    .from("staff_advance_repayments")
    .delete()
    .eq("restaurant_id", restaurantId)
    .eq("run_id", runId)
    .eq("source", "payroll");
}

/**
 * Take a finalised (unpaid) payroll back to draft; payslips disappear from
 * staff links until finalised again, and its advance repayments are undone.
 */
export async function reopenPayrollAction(formData: FormData) {
  const session = await owners();
  const runId = field(formData, "run_id", 80);
  if (!UUID_PATTERN.test(runId)) return;
  const { data } = await requireAdmin()
    .from("staff_payroll_runs")
    .update({ status: "draft", finalized_at: null, finalized_by_user_id: null })
    .eq("id", runId)
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "finalized")
    .select("id");
  if (data && data.length > 0) await removeRunRepayments(session.restaurantId, runId);
  revalidatePayroll();
  revalidatePath("/admin/staff/advances");
}

export async function markPayrollPaidAction(_previous: PayrollFormState, formData: FormData): Promise<PayrollFormState> {
  const session = await owners();
  const runId = field(formData, "run_id", 80);
  const paidOn = parseDateKey(field(formData, "paid_on", 10));
  if (!UUID_PATTERN.test(runId)) return { error: "Refresh the page and try again." };
  if (!paidOn) return { error: "Choose the date salaries were paid." };
  if (paidOn > staffToday(session.restaurant)) return { error: "The paid date can't be in the future." };
  const { data, error } = await requireAdmin()
    .from("staff_payroll_runs")
    .update({ status: "paid", paid_on: paidOn })
    .eq("id", runId)
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "finalized")
    .select("id");
  if (error) return { error: "Could not mark as paid. Please try again." };
  if (!data || data.length === 0) return { error: "Finalise the payroll before marking it paid." };
  revalidatePayroll();
  return { success: "Marked as paid." };
}

/** Delete a draft payroll (e.g. prepared for the wrong month). */
export async function deleteDraftPayrollAction(formData: FormData) {
  const session = await owners();
  const runId = field(formData, "run_id", 80);
  if (!UUID_PATTERN.test(runId)) return;
  await requireAdmin()
    .from("staff_payroll_runs")
    .delete()
    .eq("id", runId)
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "draft");
  revalidatePayroll();
}
