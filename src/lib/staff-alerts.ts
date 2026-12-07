import "server-only";

import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import type { LateRules } from "@/lib/staff-late";
import { sendRestaurantWhatsAppText } from "@/lib/whatsapp-integration";

/**
 * Send a staff alert to the owner's WhatsApp group (WhatsApp Web only) and
 * alert numbers. Best effort: failures are counted, never thrown.
 */
export async function sendStaffAlert(input: {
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
