import { BellRing, CheckCheck, ExternalLink } from "lucide-react";
import { markTeamAlertsSeenAction } from "@/app/staff/[token]/team-alert-actions";
import {
  STAFF_ALERT_ADMIN_PATHS,
  STAFF_ALERT_KIND_LABELS,
  WHATSAPP_STATUS_NOTES,
  isDecisionAlert,
  type StaffAlertKind,
  type StaffAlertWhatsAppStatus
} from "@/lib/staff-team-alerts";

export type TeamAlertItem = {
  id: string;
  kind: StaffAlertKind;
  title: string;
  body: string;
  whatsappStatus: StaffAlertWhatsAppStatus;
  time: string;
  unread: boolean;
};

const WHATSAPP_NOTE_CLASS: Record<StaffAlertWhatsAppStatus, string> = {
  pending: "text-stone-500",
  sent: "text-stone-500",
  partial: "text-amber-700",
  failed: "text-rose-700",
  not_configured: "text-stone-400"
};

/**
 * Staff page of a linked owner or manager: the team's alerts of the last
 * 2 days (older ones are deleted daily). Acting on them (approving leave, advances, …) stays on the dashboard.
 */
export function TeamAlertsCard({ token, alerts, unread }: { token: string; alerts: TeamAlertItem[]; unread: number }) {
  const whatsappDown = alerts
    .filter((alert) => !isDecisionAlert(alert.kind))
    .slice(0, 5)
    .some((alert) => alert.whatsappStatus === "failed");
  return (
    <section aria-label="Team alerts" className="mt-4 rounded-lg border border-leaf/30 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-black">
          <BellRing size={18} /> Team alerts
          {unread > 0 ? (
            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-black text-white">{unread} new</span>
          ) : null}
        </h2>
        {unread > 0 ? (
          <form action={markTeamAlertsSeenAction}>
            <input name="token" type="hidden" value={token} />
            <button className="focus-ring inline-flex items-center gap-1 rounded text-xs font-bold text-leaf underline" type="submit">
              <CheckCheck size={14} /> Mark all read
            </button>
          </form>
        ) : null}
      </div>
      {whatsappDown ? (
        <p className="mt-2 rounded-lg bg-rose-50 p-2 text-xs font-bold text-rose-800" role="status">
          Recent WhatsApp alerts failed. Check the WhatsApp connection in the dashboard.
        </p>
      ) : null}
      {alerts.length === 0 ? (
        <p className="mt-2 text-sm text-stone-600">No staff alerts in the last 2 days.</p>
      ) : (
        <ul className="mt-2 divide-y divide-stone-100 text-sm">
          {alerts.map((alert) => (
            <li className="py-2" key={alert.id}>
              <div className="flex items-start justify-between gap-3">
                <span className={`font-bold ${alert.unread ? "text-stone-900" : "text-stone-600"}`}>
                  {alert.unread ? <span aria-label="New" className="mr-1 inline-block h-2 w-2 rounded-full bg-rose-600" /> : null}
                  {alert.title}
                </span>
                <span className="shrink-0 text-xs text-stone-500">{alert.time}</span>
              </div>
              <details className="mt-0.5">
                <summary className="cursor-pointer text-xs text-stone-500">
                  {STAFF_ALERT_KIND_LABELS[alert.kind]}
                  {isDecisionAlert(alert.kind) ? null : (
                    <>
                      {" · "}
                      <span className={WHATSAPP_NOTE_CLASS[alert.whatsappStatus]}>
                        {WHATSAPP_STATUS_NOTES[alert.whatsappStatus]}
                      </span>
                    </>
                  )}
                </summary>
                <p className="mt-1 whitespace-pre-line rounded bg-stone-50 p-2 text-xs">{alert.body}</p>
                <a
                  className="focus-ring mt-1 inline-flex items-center gap-1 rounded text-xs font-bold text-leaf underline"
                  href={STAFF_ALERT_ADMIN_PATHS[alert.kind]}
                  rel="noopener"
                  target="_blank"
                >
                  Open in dashboard <ExternalLink size={12} />
                </a>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
