import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getWhatsAppIntegration, integrationAllowsFreeForm, sendRestaurantWhatsAppText } from "@/lib/whatsapp-integration";
import { restaurantOwnsCloudNumber } from "@/lib/whatsapp-cloud-tenant";
import { isServiceWindowOpen } from "@/lib/order-notifications";
import { normalizeCustomerPhone } from "@/lib/whatsapp";

export type SendResult = { delivered: boolean; reason: string };

// `delivered` means transport accepted; read/delivery receipts are not inferred.
export async function sendOwnerMessage(
  restaurantId: string, phone: string | null, text: string, phoneCountryCode?: string
): Promise<SendResult> {
  if (!phone) return { delivered: false, reason: "no_phone" };
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Summary delivery unavailable");
  const to = normalizeCustomerPhone(phone, phoneCountryCode);
  const integration = await getWhatsAppIntegration(restaurantId);
  const webReady = integration?.provider === "whatsapp_web" &&
    integration.status === "active" && Boolean(integration.connector_session_id);
  if (!webReady) {
    if (!(await restaurantOwnsCloudNumber(restaurantId))) {
      return { delivered: false, reason: integration?.provider === "whatsapp_web"
        ? "web_disconnected" : "integration_unavailable" };
    }
    const window = await admin.from("whatsapp_service_windows").select("last_inbound_at")
      .eq("restaurant_id", restaurantId).eq("phone", to).maybeSingle();
    if (window.error) throw new Error("Summary service window lookup failed");
    if (!integrationAllowsFreeForm(null, isServiceWindowOpen(window.data?.last_inbound_at))) {
      return { delivered: false, reason: "no_open_service_window" };
    }
  }
  const messageId = await sendRestaurantWhatsAppText(restaurantId, to, text);
  return { delivered: Boolean(messageId), reason: messageId ? "accepted" : "transport_failed" };
}
