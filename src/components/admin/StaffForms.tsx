"use client";

import { useActionState, useState } from "react";
import { Check, Copy, Loader2, Paperclip, Send } from "lucide-react";
import {
  addStaffDocumentAction,
  approveStaffDocumentSubmissionAction,
  rejectStaffDocumentSubmissionAction,
  createStaffMemberAction,
  linkStaffDashboardLoginAction,
  saveStaffPagePinAction,
  saveStaffCompensationAction,
  setStaffOnPayrollAction,
  sendStaffLinkAction,
  updateStaffMemberAction,
  uploadStaffDocumentFileAction,
  type StaffFormState,
  type StaffLinkState
} from "@/app/admin/staff/actions";
import {
  EMPLOYMENT_TYPES,
  EMPLOYMENT_TYPE_LABELS,
  PAY_BASES,
  PAY_BASIS_LABELS,
  STAFF_DOCUMENT_LABELS,
  STAFF_DOCUMENT_PROFILES,
  STAFF_DOCUMENT_PROFILE_LABELS,
  STAFF_DOCUMENT_TYPES,
  STAFF_STATUSES,
  STAFF_STATUS_LABELS,
  type StaffCompensation,
  type StaffDocumentType,
  type StaffMember
} from "@/lib/staff";
import { COMMON_REJECTION_REASONS, type StaffDocumentSubmission } from "@/lib/staff-document-submissions";
import { WEEKDAY_NAMES } from "@/lib/staff-roster";

const initialState: StaffFormState = {};
const initialLinkState: StaffLinkState = {};

export const staffInputClass =
  "focus-ring mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-semibold";
const labelClass = "text-xs font-bold text-stone-700";
const buttonClass =
  "focus-ring inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-black disabled:opacity-60";

function Feedback({ state }: { state: StaffFormState }) {
  if (state.error) {
    return (
      <p className="text-sm font-semibold text-rose-700" role="alert">
        {state.error}
      </p>
    );
  }
  return state.success ? (
    <p className="text-sm font-semibold text-leaf" role="status">
      {state.success}
    </p>
  ) : null;
}

function SubmitButton({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <button className={`${buttonClass} bg-stone-900 text-white`} disabled={pending} type="submit">
      {pending ? <Loader2 className="animate-spin" size={16} /> : null}
      {children}
    </button>
  );
}

function Field({
  label,
  children,
  hint
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className={labelClass}>
      {label}
      {children}
      {hint ? <span className="mt-1 block text-[11px] font-normal text-stone-500">{hint}</span> : null}
    </label>
  );
}

function ProfileFields({ member, defaultJoiningDate }: { member?: StaffMember; defaultJoiningDate?: string }) {
  return (
    <>
      <Field label="Full name">
        <input className={staffInputClass} defaultValue={member?.full_name} maxLength={120} name="full_name" required />
      </Field>
      <Field label="WhatsApp number" hint="Their private staff link is sent here.">
        <input
          className={staffInputClass}
          defaultValue={member?.phone}
          inputMode="tel"
          maxLength={30}
          name="phone"
          placeholder="05x xxx xxxx"
          required
        />
      </Field>
      <Field label="Job title">
        <input
          className={staffInputClass}
          defaultValue={member?.job_title ?? ""}
          maxLength={80}
          name="job_title"
          placeholder="Barista, cook, cashier…"
        />
      </Field>
      <Field label="Employment">
        <select className={staffInputClass} defaultValue={member?.employment_type ?? "full_time"} name="employment_type">
          {EMPLOYMENT_TYPES.map((type) => (
            <option key={type} value={type}>
              {EMPLOYMENT_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Joining date">
        <input className={staffInputClass} defaultValue={member?.joining_date ?? defaultJoiningDate} name="joining_date" required type="date" />
      </Field>
      <Field label="Usual day off" hint="Used to fill days off on the roster.">
        <select className={staffInputClass} defaultValue={member?.weekly_day_off ?? ""} name="weekly_day_off">
          <option value="">None / varies</option>
          {WEEKDAY_NAMES.map((name, index) => (
            <option key={name} value={index + 1}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Documents checklist" hint="Which UAE documents we remind you to keep on file.">
        <select className={staffInputClass} defaultValue={member?.document_profile ?? "food_handler"} name="document_profile">
          {STAFF_DOCUMENT_PROFILES.map((profile) => (
            <option key={profile} value={profile}>
              {STAFF_DOCUMENT_PROFILE_LABELS[profile]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Probation ends (optional)">
        <input
          className={staffInputClass}
          defaultValue={member?.probation_end_date ?? ""}
          name="probation_end_date"
          type="date"
        />
      </Field>
    </>
  );
}

export function AddStaffForm({ defaultJoiningDate }: { defaultJoiningDate?: string }) {
  const [state, formAction, pending] = useActionState(createStaffMemberAction, initialState);
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      <ProfileFields defaultJoiningDate={defaultJoiningDate} />
      <Field label="Notes (optional)">
        <input className={staffInputClass} maxLength={1000} name="notes" />
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <SubmitButton pending={pending}>Add staff member</SubmitButton>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function StaffProfileForm({ member }: { member: StaffMember }) {
  const [state, formAction, pending] = useActionState(updateStaffMemberAction, initialState);
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      <input name="staff_id" type="hidden" value={member.id} />
      <ProfileFields member={member} />
      <Field label="Status">
        <select className={staffInputClass} defaultValue={member.status} name="status">
          {STAFF_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STAFF_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Last working day" hint="Needed when status is Left. Their staff link stops working.">
        <input className={staffInputClass} defaultValue={member.leaving_date ?? ""} name="leaving_date" type="date" />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Notes">
          <textarea className={staffInputClass} defaultValue={member.notes ?? ""} maxLength={1000} name="notes" rows={2} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <SubmitButton pending={pending}>Save changes</SubmitButton>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function AddStaffDocumentForm({
  staffId,
  defaultType = "emirates_id"
}: {
  staffId: string;
  defaultType?: StaffDocumentType;
}) {
  const [state, formAction, pending] = useActionState(addStaffDocumentAction, initialState);
  const [type, setType] = useState<string>(defaultType);
  return (
    <form action={formAction} className="grid gap-3 rounded-lg bg-stone-50 p-3 sm:grid-cols-2" key={state.success}>
      <input name="staff_id" type="hidden" value={staffId} />
      <Field label="Document">
        <select className={staffInputClass} name="document_type" onChange={(event) => setType(event.target.value)} value={type}>
          {STAFF_DOCUMENT_TYPES.map((docType) => (
            <option key={docType} value={docType}>
              {STAFF_DOCUMENT_LABELS[docType]}
            </option>
          ))}
        </select>
      </Field>
      {type === "other" ? (
        <Field label="Document name">
          <input className={staffInputClass} maxLength={80} name="document_label" required />
        </Field>
      ) : (
        <Field label="Number (optional)">
          <input className={staffInputClass} maxLength={60} name="document_number" />
        </Field>
      )}
      {type === "other" ? (
        <Field label="Number (optional)">
          <input className={staffInputClass} maxLength={60} name="document_number" />
        </Field>
      ) : null}
      <Field label="Issued on (optional)">
        <input className={staffInputClass} name="issued_on" type="date" />
      </Field>
      <Field label="Expires on" hint="You'll be reminded 60, 30 and 7 days before. Renewed? Add the new copy; the old one is marked replaced.">
        <input className={staffInputClass} name="expires_on" type="date" />
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <SubmitButton pending={pending}>Add document</SubmitButton>
        <Feedback state={state} />
      </div>
    </form>
  );
}

/**
 * Review a document a staff member sent: confirm the details and add it, or
 * send it back with a reason. Owners only (the actions check again).
 */
export function ReviewStaffSubmission({
  submission,
  staffId
}: {
  submission: Pick<StaffDocumentSubmission, "id" | "document_type" | "document_label">;
  staffId: string;
}) {
  const [approveState, approveAction, approving] = useActionState(approveStaffDocumentSubmissionAction, initialState);
  const [rejectState, rejectAction, rejecting] = useActionState(rejectStaffDocumentSubmissionAction, initialState);
  const [type, setType] = useState<string>(submission.document_type);
  const [mode, setMode] = useState<"approve" | "reject">("approve");
  const [reason, setReason] = useState("");

  if (approveState.success || rejectState.success) {
    return <Feedback state={approveState.success ? approveState : rejectState} />;
  }

  return (
    <div className="mt-2 grid gap-2">
      <div className="flex gap-2">
        <button
          aria-pressed={mode === "approve"}
          className={`${buttonClass} ${mode === "approve" ? "bg-leaf text-white" : "border border-stone-200 bg-white"}`}
          onClick={() => setMode("approve")}
          type="button"
        >
          Add to documents
        </button>
        <button
          aria-pressed={mode === "reject"}
          className={`${buttonClass} ${mode === "reject" ? "bg-rose-700 text-white" : "border border-stone-200 bg-white"}`}
          onClick={() => setMode("reject")}
          type="button"
        >
          Send back
        </button>
      </div>
      {mode === "approve" ? (
        <form action={approveAction} className="grid gap-3 sm:grid-cols-2">
          <input name="staff_id" type="hidden" value={staffId} />
          <input name="submission_id" type="hidden" value={submission.id} />
          <Field label="Document" hint="Check it matches the photo.">
            <select className={staffInputClass} name="document_type" onChange={(event) => setType(event.target.value)} value={type}>
              {STAFF_DOCUMENT_TYPES.map((docType) => (
                <option key={docType} value={docType}>
                  {STAFF_DOCUMENT_LABELS[docType]}
                </option>
              ))}
            </select>
          </Field>
          {type === "other" ? (
            <Field label="Document name">
              <input
                className={staffInputClass}
                defaultValue={submission.document_label ?? ""}
                maxLength={80}
                name="document_label"
                required
              />
            </Field>
          ) : null}
          <Field label="Number (optional)">
            <input autoComplete="off" className={staffInputClass} maxLength={60} name="document_number" />
          </Field>
          <Field label="Issued on (optional)">
            <input className={staffInputClass} name="issued_on" type="date" />
          </Field>
          <Field label="Expires on" hint="Read it from the photo, so renewal reminders work.">
            <input className={staffInputClass} name="expires_on" type="date" />
          </Field>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <SubmitButton pending={approving}>Add to documents</SubmitButton>
            <Feedback state={approveState} />
          </div>
        </form>
      ) : (
        <form action={rejectAction} className="grid gap-2">
          <input name="staff_id" type="hidden" value={staffId} />
          <input name="submission_id" type="hidden" value={submission.id} />
          <div className="flex flex-wrap gap-2">
            {COMMON_REJECTION_REASONS.map((text) => (
              <button
                className={`rounded-full border px-3 py-1 text-xs font-bold ${
                  reason === text ? "border-rose-300 bg-rose-50 text-rose-800" : "border-stone-200 bg-white text-stone-700"
                }`}
                key={text}
                onClick={() => setReason(text)}
                type="button"
              >
                {text.split(".")[0]}
              </button>
            ))}
          </div>
          <Field label="Reason (sent to them on WhatsApp)">
            <input
              className={staffInputClass}
              maxLength={200}
              name="review_note"
              onChange={(event) => setReason(event.target.value)}
              required
              value={reason}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <button className={`${buttonClass} bg-rose-700 text-white`} disabled={rejecting} type="submit">
              {rejecting ? <Loader2 className="animate-spin" size={16} /> : null}
              Send back
            </button>
            <Feedback state={rejectState} />
          </div>
        </form>
      )}
    </div>
  );
}

type UploadState = StaffFormState & { uploads: number };

/** Attach a photo or PDF scan to one document (owners only). */
export function StaffDocumentFileUploadForm({ staffId, documentId }: { staffId: string; documentId: string }) {
  const [state, formAction, pending] = useActionState(
    async (previous: UploadState, formData: FormData): Promise<UploadState> => {
      const result = await uploadStaffDocumentFileAction(previous, formData);
      return { ...result, uploads: previous.uploads + (result.success ? 1 : 0) };
    },
    { uploads: 0 }
  );
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input name="staff_id" type="hidden" value={staffId} />
      <input name="document_id" type="hidden" value={documentId} />
      {/* Remounts after each successful upload so the picker is empty again. */}
      <FilePicker key={state.uploads} pending={pending} />
      <Feedback state={state} />
    </form>
  );
}

function FilePicker({ pending }: { pending: boolean }) {
  const [picked, setPicked] = useState(false);
  return (
    <>
      <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-dashed border-stone-300 bg-white px-3 py-1.5 text-xs font-black text-stone-700 focus-within:ring-2 focus-within:ring-leaf hover:bg-stone-50">
        <Paperclip size={14} /> {picked ? "File chosen" : "Attach photo or PDF"}
        <input
          accept="image/jpeg,image/png,image/webp,application/pdf"
          className="sr-only"
          name="file"
          onChange={(event) => setPicked(Boolean(event.target.files?.length))}
          required
          type="file"
        />
      </label>
      {picked ? (
        <button
          className="focus-ring inline-flex items-center gap-1 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-black text-white disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? <Loader2 className="animate-spin" size={14} /> : null}
          Upload
        </button>
      ) : null}
    </>
  );
}

export function StaffPayrollSwitch({ staffId, onPayroll }: { staffId: string; onPayroll: boolean }) {
  const [state, formAction, pending] = useActionState(setStaffOnPayrollAction, initialState);
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3">
      <input name="staff_id" type="hidden" value={staffId} />
      <input name="on_payroll" type="hidden" value={onPayroll ? "off" : "on"} />
      <button className="focus-ring inline-flex items-center gap-2 text-sm font-bold" type="submit"
        role="switch" aria-checked={onPayroll} disabled={pending}>
        <span className={`flex w-10 rounded-full p-1 ${onPayroll ? "justify-end bg-leaf" : "bg-stone-400"}`}>
          <span className="h-4 w-4 rounded-full bg-white" />
        </span>
        On payroll
      </button>
      <span className="text-xs text-stone-600">Turn off for unpaid partners. Recalculate open drafts after changing this setting. Finalized payslips stay unchanged.</span>
      {pending ? <Loader2 className="animate-spin text-stone-400" size={16} /> : <Feedback state={state} />}
    </form>
  );
}

export function StaffCompensationForm({
  staffId,
  compensation,
  currency
}: {
  staffId: string;
  compensation: StaffCompensation | null;
  currency: string;
}) {
  const [state, formAction, pending] = useActionState(saveStaffCompensationAction, initialState);
  const amount = (value: number | undefined) => (value ? String(value) : "");
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      <input name="staff_id" type="hidden" value={staffId} />
      <Field label="Paid">
        <select className={staffInputClass} defaultValue={compensation?.pay_basis ?? "monthly"} name="pay_basis">
          {PAY_BASES.map((basis) => (
            <option key={basis} value={basis}>
              {PAY_BASIS_LABELS[basis]}
            </option>
          ))}
        </select>
      </Field>
      <Field label={`Basic salary (${currency})`}>
        <input className={staffInputClass} defaultValue={amount(compensation?.basic_amount)} inputMode="decimal" name="basic_amount" />
      </Field>
      <Field label={`Housing allowance (${currency})`}>
        <input
          className={staffInputClass}
          defaultValue={amount(compensation?.housing_allowance)}
          inputMode="decimal"
          name="housing_allowance"
        />
      </Field>
      <Field label={`Transport allowance (${currency})`}>
        <input
          className={staffInputClass}
          defaultValue={amount(compensation?.transport_allowance)}
          inputMode="decimal"
          name="transport_allowance"
        />
      </Field>
      <Field label={`Other allowance (${currency})`}>
        <input className={staffInputClass} defaultValue={amount(compensation?.other_allowance)} inputMode="decimal" name="other_allowance" />
      </Field>
      <Field label="Effective from (optional)">
        <input className={staffInputClass} defaultValue={compensation?.effective_from ?? ""} name="effective_from" type="date" />
      </Field>
      <Field label="Bank (optional)">
        <input className={staffInputClass} defaultValue={compensation?.bank_name ?? ""} maxLength={80} name="bank_name" />
      </Field>
      <Field label="IBAN (optional)" hint="For WPS salary transfers later.">
        <input
          autoComplete="off"
          className={staffInputClass}
          defaultValue={compensation?.iban ?? ""}
          maxLength={60}
          name="iban"
          placeholder="AE07 0331 2345 6789 0123 456"
        />
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <SubmitButton pending={pending}>Save salary</SubmitButton>
        <Feedback state={state} />
      </div>
    </form>
  );
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className={`${buttonClass} border border-stone-200 bg-white`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
      type="button"
    >
      {copied ? <Check size={16} /> : <Copy size={16} />}
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}

export function SendStaffLinkForm({ staffId, hasLink }: { staffId: string; hasLink: boolean }) {
  const [state, formAction, pending] = useActionState(sendStaffLinkAction, initialLinkState);
  return (
    <div className="grid gap-3">
      <form
        action={formAction}
        onSubmit={(event) => {
          if (hasLink && !window.confirm("Send a new link? The old link and the phone it is on will stop working.")) {
            event.preventDefault();
          }
        }}
      >
        <input name="staff_id" type="hidden" value={staffId} />
        <button className={`${buttonClass} bg-leaf text-white`} disabled={pending} type="submit">
          {pending ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />}
          {hasLink ? "Send a new link" : "Send link on WhatsApp"}
        </button>
      </form>
      <Feedback state={state} />
      {state.manualUrl ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-bold text-amber-900">Share this link with them (shown only once):</p>
          <p className="mt-1 break-all font-mono text-xs">{state.manualUrl}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <CopyButton value={state.manualUrl} />
            {state.manualWhatsAppUrl ? (
              <a
                className={`${buttonClass} bg-leaf text-white`}
                href={state.manualWhatsAppUrl}
                rel="noopener noreferrer"
                target="_blank"
              >
                <Send size={16} /> Open in WhatsApp
              </a>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const TEAM_ROLE_LABELS: Record<string, string> = {
  restaurant_admin: "Owner",
  owner: "Owner",
  manager: "Manager"
};

/** Owners only: link this person's staff page to their dashboard login for team alerts. */
export function StaffTeamLoginForm({
  staffId,
  currentUserId,
  options
}: {
  staffId: string;
  currentUserId: string | null;
  options: ReadonlyArray<{ userId: string; label: string; role: string }>;
}) {
  const [state, formAction, pending] = useActionState(linkStaffDashboardLoginAction, initialState);
  const currentMissing = Boolean(currentUserId && !options.some((option) => option.userId === currentUserId));
  return (
    <form action={formAction} className="grid gap-3">
      <input name="staff_id" type="hidden" value={staffId} />
      <Field
        hint="Only owner and manager logins are listed. Managers don't see salary advance alerts."
        label="Their dashboard login"
      >
        <select className={staffInputClass} defaultValue={currentUserId ?? ""} name="user_id">
          <option value="">Not linked (no team alerts)</option>
          {currentMissing ? (
            <option value={currentUserId as string}>Linked login (no longer an owner or manager)</option>
          ) : null}
          {options.map((option) => (
            <option key={option.userId} value={option.userId}>
              {option.label} · {TEAM_ROLE_LABELS[option.role] ?? option.role}
            </option>
          ))}
        </select>
      </Field>
      <div>
        <button className={`${buttonClass} bg-leaf text-white`} disabled={pending} type="submit">
          {pending ? <Loader2 className="animate-spin" size={16} /> : <Check size={16} />}
          Save
        </button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

/** The signed-in owner's own PIN for deciding salary advances on their staff page. */
export function StaffPagePinForm({ hasPin }: { hasPin: boolean }) {
  const [state, formAction, pending] = useActionState(saveStaffPagePinAction, initialState);
  const pinInput = {
    autoComplete: "new-password",
    className: staffInputClass,
    inputMode: "numeric" as const,
    maxLength: 6,
    pattern: "[0-9]{4,6}",
    type: "password"
  };
  return (
    <form action={formAction} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field hint="4 to 6 digits. Not 1111 or 1234." label={hasPin ? "New PIN" : "PIN"}>
          <input {...pinInput} name="pin" />
        </Field>
        <Field label="Type it again">
          <input {...pinInput} name="pin_confirm" />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={`${buttonClass} bg-leaf text-white`} disabled={pending} type="submit">
          {pending ? <Loader2 className="animate-spin" size={16} /> : <Check size={16} />}
          {hasPin ? "Change PIN" : "Set PIN"}
        </button>
        {hasPin ? (
          <button
            className={`${buttonClass} border border-stone-200 bg-white text-stone-700`}
            disabled={pending}
            formNoValidate
            name="remove"
            type="submit"
            value="1"
          >
            Remove PIN
          </button>
        ) : null}
      </div>
      <Feedback state={state} />
    </form>
  );
}
