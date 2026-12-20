"use client";

import { useActionState, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import {
  submitStaffDocumentAction,
  type StaffDocumentUploadState
} from "@/app/staff/[token]/document-actions";
import { STAFF_DOCUMENT_LABELS, STAFF_DOCUMENT_TYPES, type StaffDocumentType } from "@/lib/staff";

const inputClass = "focus-ring mt-1 block w-full rounded-lg border border-stone-200 px-3 py-2 text-base font-semibold";

type State = StaffDocumentUploadState & { sent: number };

/**
 * Send a photo or PDF of a document to the owner. Documents still missing
 * from their checklist are listed first.
 */
export function DocumentUploadForm({ token, missing }: { token: string; missing: StaffDocumentType[] }) {
  const [state, formAction, pending] = useActionState(
    async (previous: State, formData: FormData): Promise<State> => {
      const result = await submitStaffDocumentAction(previous, formData);
      return { ...result, sent: previous.sent + (result.success ? 1 : 0) };
    },
    { sent: 0 }
  );
  // Holds the send count when the form was opened; a successful send closes it.
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const showForm = openedAt !== null && openedAt === state.sent;

  if (!showForm) {
    return (
      <>
        {state.success && openedAt !== null ? (
          <p className="mt-3 rounded-lg bg-mint p-3 text-sm font-bold text-leaf" role="status">
            {state.success}
          </p>
        ) : null}
        <button
          className="focus-ring mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-leaf px-4 py-2.5 font-black text-leaf"
          onClick={() => setOpenedAt(state.sent)}
          type="button"
        >
          <Camera size={18} /> Send a document photo
        </button>
      </>
    );
  }

  return (
    <form action={formAction} className="mt-3 grid gap-3 rounded-lg bg-stone-50 p-3">
      <input name="token" type="hidden" value={token} />
      <UploadFields missing={missing} />
      <p className="text-xs text-stone-500">
        Only the owner can see it. Show all four corners and make sure the writing is clear.
      </p>
      {state.error ? (
        <p className="text-sm font-semibold text-rose-700" role="alert">
          {state.error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button
          className="focus-ring inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-leaf px-4 py-2.5 font-black text-white disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? <Loader2 className="animate-spin" size={18} /> : null}
          Send to owner
        </button>
        <button
          className="focus-ring rounded-lg border border-stone-200 bg-white px-4 py-2.5 font-black text-stone-700"
          onClick={() => setOpenedAt(null)}
          type="button"
        >
          Close
        </button>
      </div>
    </form>
  );
}

function UploadFields({ missing }: { missing: StaffDocumentType[] }) {
  const ordered = [
    ...missing,
    ...STAFF_DOCUMENT_TYPES.filter((type) => !missing.includes(type))
  ];
  const [type, setType] = useState<string>(ordered[0] ?? "emirates_id");
  return (
    <>
      <label className="text-sm font-bold">
        Which document?
        <select className={inputClass} name="document_type" onChange={(event) => setType(event.target.value)} value={type}>
          {missing.length > 0 ? (
            <optgroup label="Still needed">
              {missing.map((docType) => (
                <option key={docType} value={docType}>
                  {STAFF_DOCUMENT_LABELS[docType]}
                </option>
              ))}
            </optgroup>
          ) : null}
          <optgroup label={missing.length > 0 ? "Other documents" : "Documents"}>
            {STAFF_DOCUMENT_TYPES.filter((docType) => !missing.includes(docType)).map((docType) => (
              <option key={docType} value={docType}>
                {STAFF_DOCUMENT_LABELS[docType]}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      {type === "other" ? (
        <label className="text-sm font-bold">
          Document name
          <input className={inputClass} maxLength={80} name="document_label" required />
        </label>
      ) : null}
      <label className="text-sm font-bold">
        Photo or PDF
        <input
          accept="image/jpeg,image/png,image/webp,application/pdf"
          className="mt-1 block w-full text-sm"
          name="file"
          required
          type="file"
        />
      </label>
      <label className="text-sm font-bold">
        Note for the owner (optional)
        <input className={inputClass} maxLength={200} name="staff_note" placeholder="e.g. back side, renewed card" />
      </label>
    </>
  );
}
