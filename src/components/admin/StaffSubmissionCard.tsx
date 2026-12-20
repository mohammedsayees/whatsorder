import { ExternalLink, FileText, Image as ImageIcon } from "lucide-react";
import { ReviewStaffSubmission } from "@/components/admin/StaffForms";
import { fileSizeLabel } from "@/lib/staff";
import { submissionDisplayName, type StaffDocumentSubmission } from "@/lib/staff-document-submissions";

/**
 * A document a staff member sent from their staff page. Owners can open it
 * (logged, short-lived link) and approve or send it back; managers only see
 * that it is waiting.
 */
export function StaffSubmissionCard({
  submission,
  canReview,
  sentLabel,
  staffName
}: {
  submission: StaffDocumentSubmission;
  canReview: boolean;
  sentLabel: string;
  staffName?: string;
}) {
  const isPdf = submission.mime_type === "application/pdf";
  return (
    <li className="rounded-lg border border-sky-200 bg-sky-50/60 p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-black">
            {staffName ? `${staffName} · ` : null}
            {submissionDisplayName(submission)}
          </p>
          <p className="text-xs text-stone-600">
            Sent {sentLabel} · {isPdf ? `PDF, ${submission.page_count} page${submission.page_count === 1 ? "" : "s"}` : "Photo"} ·{" "}
            {fileSizeLabel(submission.byte_size)}
          </p>
          {submission.staff_note ? <p className="mt-1 text-xs italic text-stone-700">“{submission.staff_note}”</p> : null}
        </div>
        {canReview ? (
          <a
            className="focus-ring inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-black text-leaf"
            href={`/admin/staff/${submission.staff_id}/submissions/${submission.id}`}
            rel="noopener noreferrer"
            target="_blank"
          >
            {isPdf ? <FileText aria-hidden size={14} /> : <ImageIcon aria-hidden size={14} />} Open
            <ExternalLink aria-hidden size={12} />
          </a>
        ) : (
          <span className="rounded-full bg-white px-3 py-1 text-xs font-black text-stone-600">Waiting for an owner</span>
        )}
      </div>
      {canReview ? <ReviewStaffSubmission staffId={submission.staff_id} submission={submission} /> : null}
    </li>
  );
}
