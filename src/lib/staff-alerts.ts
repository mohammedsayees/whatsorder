import "server-only";

import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { hasAlertTargets, type LateRules } from "@/lib/staff-late";
import { whatsappStatusFor, type StaffAlertAudience, type StaffAlertKind } from "@/lib/staff-team-alerts";
import {
  finishStaffAlert,
  getTeamAlertReceivers,
  hasTeamAlertReceivers,
  pushTeamAlert,
  recordStaffAlert,
  type TeamAlertReceiver
} from "@/lib/staff-team-alerts-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sendRestaurantWhatsAppText } from "@/lib/whatsapp-integration";

/** What the staff page shows for an alert (see staff-team-alerts.ts). */
export type TeamAlertInput = {
  kind: StaffAlertKind;
  /** Short line for the list and the lock screen: names and kinds only. */
  title: string;
  /** The staff member it is about; they never see or get their own alert. */
  subjectStaffId?: string | null;
  /** owners: salary matters, owners only. Default managers. */
  audience?: StaffAlertAudience;
  restaurantName?: string | null;
  /** For checks that retry WhatsApp: the same key never saves the alert twice. */
  dedupeKey?: string | null;
  /**
   * With a dedupe key: the saved alert is the claim. Send nothing when this
   * key was already used (or the alert couldn't be saved), so overlapping
   * checks never post the same reminder twice. Not retried on failure.
   */
  onlyOnce?: boolean;
};

export type StaffAlertResult = {
  sent: number;
  failed: number;
  /** Saved for the staff page of owners and managers. */
  recorded: boolean;
};

/**
 * True when an alert would reach someone: WhatsApp targets in `rules`, or an
 * owner/manager who gets team alerts on their staff page. Never throws.
 */
export async function staffAlertHasTargets(
  restaurantId: string,
  rules: Pick<LateRules, "alertPhones" | "alertGroupJid">,
  audience: StaffAlertAudience = "managers"
): Promise<boolean> {
  if (hasAlertTargets(rules)) return true;
  return hasTeamAlertReceivers(restaurantId, audience);
}

async function sendWhatsApp(input: {
  restaurantId: string;
  rules: Pick<LateRules, "alertPhones" | "alertGroupJid">;
  phoneCountryCode?: string | null;
  message: string;
}): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  if (input.rules.alertGroupJid) {
    try {
      if (await sendRestaurantWhatsAppText(input.restaurantId, input.rules.alertGroupJid, input.message)) sent += 1;
      else failed += 1;
    } catch {
      failed += 1;
    }
  }
  for (const phone of input.rules.alertPhones) {
    try {
      const result = await sendRiderWhatsApp({
        restaurantId: input.restaurantId,
        phone,
        phoneCountryCode: input.phoneCountryCode,
        message: input.message
      });
      if (result.delivered) sent += 1;
      else failed += 1;
    } catch {
      failed += 1;
    }
  }
  return { sent, failed };
}

/**
 * Send a staff alert to the owner's WhatsApp group (WhatsApp Web only) and
 * alert numbers and, with `team`, save it for the staff page of owners and
 * managers and ring their phones, all at once. WhatsApp's result is recorded
 * on the saved alert. Best effort: failures are counted, never thrown.
 */
export async function sendStaffAlert(input: {
  restaurantId: string;
  rules: Pick<LateRules, "alertPhones" | "alertGroupJid">;
  phoneCountryCode?: string | null;
  message: string;
  team?: TeamAlertInput;
}): Promise<StaffAlertResult> {
  const team = input.team;
  const admin = team ? getSupabaseAdmin() : null;
  if (!team || !admin) {
    return { ...(await sendWhatsApp(input)), recorded: false };
  }

  const audience = team.audience ?? "managers";
  const subjectStaffId = team.subjectStaffId ?? null;
  const willSend = hasAlertTargets(input.rules);
  let saved: { id: string; isNew: boolean } | null = null;
  try {
    saved = await recordStaffAlert(admin, {
      restaurantId: input.restaurantId,
      kind: team.kind,
      audience,
      subjectStaffId,
      title: team.title,
      body: input.message,
      dedupeKey: team.dedupeKey,
      whatsappStatus: willSend ? "pending" : "not_configured"
    });
  } catch {
    saved = null;
  }
  if (team.onlyOnce && team.dedupeKey && !saved?.isNew) {
    return { sent: 0, failed: 0, recorded: false };
  }

  const pushing = (async (): Promise<number | undefined> => {
    if (!saved?.isNew) return undefined;
    try {
      const receivers: TeamAlertReceiver[] = await getTeamAlertReceivers(admin, input.restaurantId);
      return await pushTeamAlert(admin, {
        restaurantId: input.restaurantId,
        restaurantName: team.restaurantName ?? "Staff",
        alertId: saved.id,
        kind: team.kind,
        audience,
        subjectStaffId,
        title: team.title,
        receivers
      });
    } catch {
      return 0;
    }
  })();

  const [whatsapp, pushCount] = await Promise.all([sendWhatsApp(input), pushing]);
  if (saved && (willSend || pushCount !== undefined)) {
    try {
      await finishStaffAlert(admin, {
        restaurantId: input.restaurantId,
        alertId: saved.id,
        whatsappStatus: whatsappStatusFor(whatsapp),
        pushCount
      });
    } catch {
      // The alert is saved; only its WhatsApp note is stale.
    }
  }
  return { ...whatsapp, recorded: Boolean(saved) };
}
