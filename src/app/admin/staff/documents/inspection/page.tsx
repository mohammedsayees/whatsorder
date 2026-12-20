import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ClipboardCheck } from "lucide-react";
import { PrintPageButton } from "@/components/admin/PrintPageButton";
import { formatRestaurantDate, formatRestaurantShortDateTime } from "@/lib/date-time";
import { STAFF_DOCUMENT_LABELS, STAFF_MANAGEMENT_ROLES, canViewStaffDocumentFiles } from "@/lib/staff";
import { getOpenSessions } from "@/lib/staff-attendance-data";
import { getFirstScanByDocument, getStaffDirectory, staffToday } from "@/lib/staff-data";
import {
  INSPECTION_DOCUMENT_TYPES,
  INSPECTION_STATUS_LABELS,
  buildInspectionPack,
  type InspectionCheck,
  type InspectionStatus
} from "@/lib/staff-inspection";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Inspection pack" };

const statusTone: Record<InspectionStatus, string> = {
  valid: "bg-emerald-50 text-emerald-800 print:bg-transparent",
  renew_soon: "bg-amber-100 text-amber-900 print:bg-transparent",
  expired: "bg-rose-100 text-rose-800 print:bg-transparent",
  missing: "bg-rose-100 text-rose-800 print:bg-transparent"
};

const tabClass = "focus-ring rounded-lg border px-3 py-1.5 text-sm font-black";

/**
 * Inspection pack: each food handler's health card and food safety
 * certificate, ready to show a municipality inspector or print. Numbers of
 * these two documents are shown to managers too, since they are often the
 * ones on site; scans stay owner-only.
 */
export default async function InspectionPackPage({
  searchParams
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const [session, query] = await Promise.all([
    requireRestaurantRole([...STAFF_MANAGEMENT_ROLES], { area: "staff" }),
    searchParams
  ]);
  const restaurant = session.restaurant;
  const today = staffToday(restaurant);
  const onDutyOnly = query.show === "today";
  const canOpenScans = canViewStaffDocumentFiles(session.role);

  const [{ staff, documents }, openSessions, rosterToday, scans] = await Promise.all([
    getStaffDirectory(session.restaurantId),
    getOpenSessions(session.restaurantId).catch(() => []),
    getRosterEntries(session.restaurantId, today, today).catch(() => []),
    canOpenScans ? getFirstScanByDocument(session.restaurantId).catch(() => new Map<string, string>()) : null
  ]);
  const pack = buildInspectionPack({
    staff,
    documents,
    today,
    clockedIn: new Set(openSessions.map((item) => item.staff_id)),
    rostered: new Set(rosterToday.filter((entry) => entry.entry_kind === "shift").map((entry) => entry.staff_id)),
    onDutyOnly
  });
  const dateLabel = (value: string) => formatRestaurantDate(`${value}T12:00:00Z`, restaurant);

  function Cell({ item, staffId }: { item: InspectionCheck; staffId: string }) {
    const scanId = item.document && scans ? scans.get(item.document.id) : undefined;
    return (
      <td className="px-3 py-2 align-top">
        <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-black print:border print:px-1.5 ${statusTone[item.status]}`}>
          {INSPECTION_STATUS_LABELS[item.status]}
        </span>
        {item.document ? (
          <div className="mt-1 text-xs">
            <p className="font-bold">{item.document.document_number ? `No. ${item.document.document_number}` : "No number recorded"}</p>
            <p className="text-stone-600">
              {item.document.expires_on ? `Expires ${dateLabel(item.document.expires_on)}` : "No expiry date recorded"}
            </p>
            {scanId ? (
              <a
                className="font-bold text-leaf underline print:hidden"
                href={`/admin/staff/${staffId}/files/${scanId}`}
                rel="noopener noreferrer"
                target="_blank"
              >
                Open scan
              </a>
            ) : null}
          </div>
        ) : null}
      </td>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 pb-28 sm:px-6 lg:px-8 print:max-w-none print:px-0 print:py-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-leaf" href="/admin/staff/documents">
          <ArrowLeft size={16} /> Staff documents
        </Link>
        <PrintPageButton />
      </div>

      <header className="mt-3 print:mt-0">
        <p className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-leaf print:text-black">
          <ClipboardCheck aria-hidden size={16} /> Inspection pack
        </p>
        <h1 className="text-3xl font-black">{restaurant.name}</h1>
        <p className="mt-1 text-sm text-stone-600 print:text-black">
          Food handlers&apos; {STAFF_DOCUMENT_LABELS.health_card.toLowerCase()} and{" "}
          {STAFF_DOCUMENT_LABELS.food_safety_cert.toLowerCase()} · as of{" "}
          {formatRestaurantShortDateTime(new Date().toISOString(), restaurant)}
          {onDutyOnly ? " · on duty today" : ""}
        </p>
      </header>

      <nav aria-label="Who to show" className="mt-4 flex gap-2 print:hidden">
        <Link
          aria-current={onDutyOnly ? undefined : "page"}
          className={`${tabClass} ${onDutyOnly ? "border-stone-200 bg-white" : "border-stone-900 bg-stone-900 text-white"}`}
          href="/admin/staff/documents/inspection"
        >
          All food handlers
        </Link>
        <Link
          aria-current={onDutyOnly ? "page" : undefined}
          className={`${tabClass} ${onDutyOnly ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white"}`}
          href="/admin/staff/documents/inspection?show=today"
        >
          On duty today
        </Link>
      </nav>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-stone-200 bg-white p-3">
          <dt className="text-xs font-bold uppercase text-stone-500">Food handlers</dt>
          <dd className="text-2xl font-black">{pack.total}</dd>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 print:bg-transparent">
          <dt className="text-xs font-bold uppercase text-emerald-800">Ready</dt>
          <dd className="text-2xl font-black text-emerald-800">{pack.ready}</dd>
        </div>
        <div
          className={`rounded-lg border p-3 print:bg-transparent ${
            pack.needsAttention ? "border-rose-200 bg-rose-50" : "border-stone-200 bg-white"
          }`}
        >
          <dt className={`text-xs font-bold uppercase ${pack.needsAttention ? "text-rose-800" : "text-stone-500"}`}>
            Need attention
          </dt>
          <dd className={`text-2xl font-black ${pack.needsAttention ? "text-rose-800" : ""}`}>{pack.needsAttention}</dd>
        </div>
      </dl>

      {pack.total === 0 ? (
        <p className="mt-6 rounded-lg border border-stone-200 bg-white p-5 text-sm text-stone-600">
          {onDutyOnly
            ? "Nobody with the food handler checklist is clocked in or on today's roster."
            : "No current staff have the food handler checklist. Set it under each staff member's Profile."}
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-lg border border-stone-200 bg-white print:overflow-visible print:border-black">
          <table className="w-full min-w-[640px] text-left text-sm print:min-w-0">
            <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase text-stone-600 print:bg-transparent print:text-black">
              <tr>
                <th className="px-3 py-2" scope="col">Name</th>
                <th className="px-3 py-2" scope="col">Today</th>
                {INSPECTION_DOCUMENT_TYPES.map((type) => (
                  <th className="px-3 py-2" key={type} scope="col">
                    {STAFF_DOCUMENT_LABELS[type]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 print:divide-stone-400">
              {pack.rows.map((row) => (
                <tr className={`break-inside-avoid ${row.ready ? "" : "bg-rose-50/40 print:bg-transparent"}`} key={row.member.id}>
                  <th className="px-3 py-2 align-top font-black" scope="row">
                    <Link className="hover:underline print:no-underline" href={`/admin/staff/${row.member.id}#documents`}>
                      {row.member.full_name}
                    </Link>
                    {row.member.job_title ? (
                      <span className="block text-xs font-normal text-stone-600">{row.member.job_title}</span>
                    ) : null}
                  </th>
                  <td className="px-3 py-2 align-top text-xs font-bold text-stone-700">
                    {row.onDuty === "clocked_in" ? "Clocked in" : row.onDuty === "rostered" ? "On roster" : "–"}
                  </td>
                  {INSPECTION_DOCUMENT_TYPES.map((type) => (
                    <Cell item={row.checks[type]} key={type} staffId={row.member.id} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-4 text-xs text-stone-500 print:text-black">
        From the restaurant&apos;s staff records. Check against the original cards each employee carries. Renew soon:
        expires within 30 days.
      </p>
    </main>
  );
}
