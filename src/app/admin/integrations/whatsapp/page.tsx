import Link from "next/link";
import QRCode from "qrcode";
import { WhatsAppIntegrationPanel } from "@/components/admin/WhatsAppIntegrationPanel";
import { WhatsAppSectionNav } from "@/components/admin/WhatsAppSectionNav";
import { getWhatsAppChatbotSettings } from "@/lib/whatsapp-ai";
import { getWhatsAppIntegration } from "@/lib/whatsapp-integration";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";

export default async function WhatsAppIntegrationPage() {
  const session = await requireRestaurantRole(["restaurant_admin", "owner"], { area: "connection" });
  const [integration, settings] = await Promise.all([
    getWhatsAppIntegration(session.restaurantId),
    session.restaurant.staff_only ? null : getWhatsAppChatbotSettings(session.restaurantId)
  ]);

  const qrIsCurrent =
    integration?.qr_payload &&
    integration.qr_expires_at &&
    Date.parse(integration.qr_expires_at) > Date.now();
  const qrDataUrl = qrIsCurrent
    ? await QRCode.toDataURL(integration.qr_payload as string, {
        margin: 1,
        width: 440
      })
    : null;

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      {session.restaurant.staff_only ? (
        <div>
          <h1 className="text-2xl font-black">Operations group</h1>
          <p className="mt-2">Link the restaurant number, then choose a private group under <Link href="/admin/staff/attendance" className="underline">Attendance → Late &amp; no-show rules</Link>. Staff can use their private links without WhatsApp.</p>
          <p className="mt-2 text-sm text-amber-900">This unofficial connector may disconnect or lead to account restrictions. Use a group restricted to authorised managers. Alerts may name employees.</p>
        </div>
      ) : <WhatsAppSectionNav
        active="automation"
        canManageAutomation
        integration={integration}
      />}
      <div className="mt-4">
        <WhatsAppIntegrationPanel
          connectorConfigured={Boolean(
            process.env.WHATSAPP_WEB_CONNECTOR_URL &&
              process.env.WHATSAPP_WEB_CONNECTOR_SECRET
          )}
          integration={integration}
          qrDataUrl={qrDataUrl}
          settings={settings}
        />
      </div>
    </main>
  );
}
