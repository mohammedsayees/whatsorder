import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ClipboardCheck } from "lucide-react";
import { StaffSubmissionCard } from "@/components/admin/StaffSubmissionCard";
import { formatRestaurantShortDateTime } from "@/lib/date-time";
import {
  STAFF_DOCUMENT_LABELS,
  STAFF_MANAGEMENT_ROLES,
  canViewStaffDocumentFiles,
  documentAlerts,
  documentChecklist,
  documentDisplayName,
  documentExpiryStageLabel,
  expiryPhrase,
  isUrgentStage,
  summarizeChecklist
} from "@/lib/staff";
import { getPendingDocumentSubmissions, getStaffDirectory, staffToday } from "@/lib/staff-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Staff documents" };

const cardClass = "mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm";

/** Everything about staff documents that needs someone: uploads to check, renewals, gaps. */
export default async function StaffDocumentsPage() {
  const session = await requireRestaurantRole([...STAFF_MANAGEMENT_ROLES], { area: "staff" });
  const restaurant = session.restaurant;
  const today = staffToday(restaurant);
  const canReview = canViewStaffDocumentFiles(session.role);
  const [{ staff, documents }, submissions] = await Promise.all([
    getStaffDirectory(session.restaurantId),
    getPendingDocumentSubmissions(session.restaurantId)
  ]);
  const current = staff.filter((member) => member.status !== "left");
  const alerts = documentAlerts(staff, documents, today);
  const gaps = current
    .map((member) => ({
      member,
      missing: summarizeChecklist(
        documentChecklist(
          member.document_profile,
          documents.filter((doc) => doc.staff_id === member.id),
          today
        )
      ).missing
    }))
    .filter((row) => row.missing.length > 0);

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
      <Link className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-leaf" href="/admin/staff">
        <ArrowLeft size={16} /> All staff
      </Link>
      <h1 className="mt-2 text-3xl font-black">Staff documents</h1>
      <p className="mt-1 text-sm text-stone-600">
        Documents staff sent from their staff page, renewals coming up, and what is still missing.
      </p>
      <Link
        className="focus-ring mt-4 flex items-center justify-between gap-3 rounded-lg border border-leaf/30 bg-mint px-4 py-3 text-sm font-black text-leaf"
        href="/admin/staff/documents/inspection"
      >
        <span className="flex items-center gap-2">
          <ClipboardCheck aria-hidden size={18} /> Inspection pack: health cards and food safety certificates
        </span>
        <span className="underline">Open</span>
      </Link>

      <section aria-label="Uploads to review" className={cardClass}>
        <h2 className="text-lg font-black">Sent by staff ({submissions.length})</h2>
        {!canReview && submissions.length > 0 ? (
          <p className="mt-1 text-xs text-stone-500">Only owners can open and approve uploads.</p>
        ) : null}
        {submissions.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">
            Nothing waiting. Staff can send a photo of a document from their staff page.
          </p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {submissions.map((submission) => (
              <StaffSubmissionCard
                canReview={canReview}
                key={submission.id}
                sentLabel={formatRestaurantShortDateTime(submission.created_at, restaurant)}
                staffName={submission.staff_name}
                submission={submission}
              />
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Documents to renew" className={cardClass}>
        <h2 className="text-lg font-black">To renew ({alerts.length})</h2>
        {alerts.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">Nothing expires in the next 60 days.</p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {alerts.map((alert) => (
              <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" key={alert.document.id}>
                <Link className="font-bold underline-offset-2 hover:underline" href={`/admin/staff/${alert.staff.id}#documents`}>
                  {alert.staff.full_name} · {documentDisplayName(alert.document)}
                </Link>
                <span className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-black ${
                      isUrgentStage(alert.stage) ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {documentExpiryStageLabel(alert.stage)}
                  </span>
                  <span className={`font-black ${isUrgentStage(alert.stage) ? "text-rose-700" : "text-amber-800"}`}>
                    {expiryPhrase(alert.document.expires_on as string, today)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Missing documents" className={cardClass}>
        <h2 className="text-lg font-black">Missing ({gaps.length} staff)</h2>
        {gaps.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">Everyone has their required documents on file.</p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {gaps.map(({ member, missing }) => (
              <li className="py-2 text-sm" key={member.id}>
                <Link className="font-bold underline-offset-2 hover:underline" href={`/admin/staff/${member.id}#documents`}>
                  {member.full_name}
                </Link>
                <p className="text-xs text-stone-600">{missing.map((type) => STAFF_DOCUMENT_LABELS[type]).join(", ")}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
