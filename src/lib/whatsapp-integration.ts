import { connectorHttpError } from "@/lib/connector-error";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sendWhatsAppText } from "@/lib/customer-auth/whatsapp-cloud";
import {
  CONNECTOR_SIGNATURE_HEADER,
  CONNECTOR_TIMESTAMP_HEADER,
  signConnectorPayload
} from "@/lib/whatsapp-web-signing";
import { restaurantOwnsCloudNumber } from "@/lib/whatsapp-cloud-tenant";

export type WhatsAppIntegration = {
  restaurant_id: string;
  provider: "whatsapp_web" | "cloud_api";
  status: "disconnected" | "connecting" | "qr_ready" | "active" | "error";
  phone_number: string | null;
  display_name: string | null;
  connector_session_id: string | null;
  qr_payload: string | null;
  qr_expires_at: string | null;
  connected_at: string | null;
  last_seen_at: string | null;
  last_error: string | null;
};

export async function getWhatsAppIntegration(
  restaurantId: string
): Promise<WhatsAppIntegration | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;

  const { data, error } = await admin
    .from("whatsapp_integrations")
    .select(
      "restaurant_id, provider, status, phone_number, display_name, connector_session_id, qr_payload, qr_expires_at, connected_at, last_seen_at, last_error"
    )
    .eq("restaurant_id", restaurantId)
    .maybeSingle();

  if (error) {
    console.error("WhatsOrder WhatsApp integration lookup failed", error.code);
    return null;
  }
  return data as WhatsAppIntegration | null;
}

export async function callWhatsAppWebConnector(
  path: string,
  method: "POST" | "DELETE",
  payload: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const baseUrl = process.env.WHATSAPP_WEB_CONNECTOR_URL?.replace(/\/$/, "");
  const secret = process.env.WHATSAPP_WEB_CONNECTOR_SECRET;
  if (!baseUrl || !secret) {
    return { ok: false, error: "WhatsApp Web connector is not configured." };
  }

  const body = JSON.stringify(payload);
  const timestamp = String(Date.now());
  const target = `${method}:${path}`;
  const signature = signConnectorPayload(body, timestamp, secret, target);

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      signal: AbortSignal.timeout(10000),
      headers: {
        "content-type": "application/json",
        [CONNECTOR_TIMESTAMP_HEADER]: timestamp,
        [CONNECTOR_SIGNATURE_HEADER]: signature
      },
      body,
      cache: "no-store"
    });
    if (!response.ok) {
      return { ok: false, error: connectorHttpError(response.status) };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Connector request failed."
    };
  }
}

export type WhatsAppGroup = { id: string; name: string; size: number };

/**
 * Groups the restaurant's linked WhatsApp Web number is in (for picking where
 * staff alerts go). Needs an active WhatsApp Web connection and a connector
 * version that supports groups.
 */
export async function listWhatsAppWebGroups(
  restaurantId: string
): Promise<{ ok: true; groups: WhatsAppGroup[] } | { ok: false; error: string }> {
  const integration = await getWhatsAppIntegration(restaurantId);
  if (integration?.provider !== "whatsapp_web" || integration.status !== "active" || !integration.connector_session_id) {
    return { ok: false, error: "Connect WhatsApp (Settings → WhatsApp) to choose a group." };
  }
  const baseUrl = process.env.WHATSAPP_WEB_CONNECTOR_URL?.replace(/\/$/, "");
  const secret = process.env.WHATSAPP_WEB_CONNECTOR_SECRET;
  if (!baseUrl || !secret) return { ok: false, error: "WhatsApp Web connector is not configured." };

  const path = `/sessions/${encodeURIComponent(integration.connector_session_id)}/groups`;
  const body = JSON.stringify({ restaurantId });
  const timestamp = String(Date.now());
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      signal: AbortSignal.timeout(15000),
      headers: {
        "content-type": "application/json",
        [CONNECTOR_TIMESTAMP_HEADER]: timestamp,
        [CONNECTOR_SIGNATURE_HEADER]: signConnectorPayload(body, timestamp, secret, `POST:${path}`)
      },
      body,
      cache: "no-store"
    });
    if (response.status === 404) {
      return { ok: false, error: "The WhatsApp connector needs updating before groups can be used." };
    }
    if (!response.ok) return { ok: false, error: connectorHttpError(response.status) };
    const data = (await response.json()) as { groups?: unknown };
    const groups = (Array.isArray(data.groups) ? data.groups : [])
      .filter(
        (group): group is WhatsAppGroup =>
          Boolean(group) &&
          typeof (group as WhatsAppGroup).id === "string" &&
          /^\d{5,30}(-\d{1,20})?@g\.us$/.test((group as WhatsAppGroup).id)
      )
      .map((group) => ({ id: group.id, name: String(group.name ?? "").slice(0, 100), size: Number(group.size) || 0 }));
    return { ok: true, groups };
  } catch {
    return { ok: false, error: "Couldn't reach the WhatsApp connector. Try again." };
  }
}

/**
 * Send through the restaurant's active transport. Falls back to the shared
 * Cloud API number only for the restaurant that owns it — any other tenant
 * sending from it would route customer replies into the owner's inbox.
 */
export async function sendRestaurantWhatsAppText(
  restaurantId: string,
  to: string,
  body: string
): Promise<string | null> {
  const integration = await getWhatsAppIntegration(restaurantId);
  if (
    integration?.provider === "whatsapp_web" &&
    integration.status === "active" &&
    integration.connector_session_id
  ) {
    const messageId = crypto.randomUUID();
    const result = await callWhatsAppWebConnector(
      `/sessions/${encodeURIComponent(integration.connector_session_id)}/messages`,
      "POST",
      { to, body, clientMessageId: messageId }
    );
    return result.ok ? `web:${messageId}` : null;
  }

  if (to.endsWith("@g.us")) return null;
  if (!(await restaurantOwnsCloudNumber(restaurantId))) {
    return null;
  }
  return sendWhatsAppText(to, body);
}

export function integrationAllowsFreeForm(
  integration: WhatsAppIntegration | null,
  cloudWindowOpen: boolean
): boolean {
  return integration?.provider === "whatsapp_web" && integration.status === "active"
    ? true
    : cloudWindowOpen;
}
