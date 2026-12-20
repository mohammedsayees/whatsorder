import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertCircle, ArrowLeft, BellRing, CheckCircle2, CircleDashed, FileText, Image as ImageIcon, KeyRound, Lock } from "lucide-react";
import {
  deleteStaffDocumentAction,
  deleteStaffDocumentFileAction,
  resetStaffLinkDeviceAction,
  revokeStaffLinkAction
} from "@/app/admin/staff/actions";
import {
  AddStaffDocumentForm,
  StaffDocumentFileUploadForm,
  SendStaffLinkForm,
  StaffCompensationForm,
  StaffPayrollSwitch,
  StaffProfileForm,
  StaffPagePinForm,
  StaffTeamLoginForm
} from "@/components/admin/StaffForms";
import { StaffSubmissionCard } from "@/components/admin/StaffSubmissionCard";
import { formatCurrency } from "@/lib/currency";
import { formatRestaurantDate, formatRestaurantShortDateTime } from "@/lib/date-time";
import {
  MAX_FILES_PER_STAFF_DOCUMENT,
  PAY_BASIS_LABELS,
  STAFF_DOCUMENT_FILE_RETENTION_DAYS,
  STAFF_DOCUMENT_LABELS,
  STAFF_DOCUMENT_PROFILE_LABELS,
  STAFF_MANAGEMENT_ROLES,
  STAFF_STATUS_LABELS,
  canViewStaffDocumentFiles,
  canViewStaffSalaries,
  currentDocumentIds,
  daysUntil,
  documentChecklist,
  documentDisplayName,
  documentExpiryStage,
  documentExpiryState,
  expiryPhrase,
  fileSizeLabel,
  isUrgentStage,
  maskDocumentNumber,
  summarizeChecklist,
  maskIban,
  monthlyGross,
  serviceLengthLabel
} from "@/lib/staff";
import { getStaffMemberDetail, staffToday } from "@/lib/staff-data";
import { LEAVE_TYPE_LABELS, annualBalance, formatDays, sickDaysInYear } from "@/lib/staff-leave";
import { getLeaveAdjustments, getLeaveRequests } from "@/lib/staff-leave-data";
import { shortDate } from "@/lib/staff-roster";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { hasStaffPagePin } from "@/lib/staff-page-pin";
import { getTeamLoginOptions, type TeamLoginOption } from "@/lib/staff-team-alerts-data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Staff member" };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const cardClass = "mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm";
const smallButton =
  "focus-ring rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-black text-stone-700 hover:bg-stone-50";

export default async function AdminStaffMemberPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ added?: string }>;
}) {
  const [session, { id }, query] = await Promise.all([
    requireRestaurantRole([...STAFF_MANAGEMENT_ROLES], { area: "staff" }),
    params,
    searchParams
  ]);
  if (!UUID_PATTERN.test(id)) notFound();

  const restaurant = session.restaurant;
  const salaryVisible = canViewStaffSalaries(session.role);
  const [detail, leaveRequests, leaveAdjustments] = await Promise.all([
    getStaffMemberDetail(session.restaurantId, id, { includeCompensation: salaryVisible }),
    getLeaveRequests(session.restaurantId, id),
    getLeaveAdjustments(session.restaurantId, id)
  ]);
  if (!detail) notFound();
  // Owners decide who gets team alerts (salary advances among them).
  let loginOptions: TeamLoginOption[] = [];
  if (salaryVisible) {
    try {
      loginOptions = await getTeamLoginOptions(session.restaurantId);
    } catch {
      loginOptions = [];
    }
  }

  const { member, documents, files, pendingSubmissions, link, compensation } = detail;
  const filesVisible = canViewStaffDocumentFiles(session.role);
  const filesByDocument = new Map<string, typeof files>();
  for (const file of files) {
    filesByDocument.set(file.document_id, [...(filesByDocument.get(file.document_id) ?? []), file]);
  }
  // An owner viewing their own profile can set the PIN for deciding advances on their staff page.
  const ownPinProfile = salaryVisible && member.user_id === session.userId && member.status !== "left";
  let hasPin = false;
  if (ownPinProfile) {
    try {
      hasPin = await hasStaffPagePin(session.restaurantId, member.id);
    } catch {
      hasPin = false;
    }
  }
  const today = staffToday(restaurant);
  const checklist = documentChecklist(member.document_profile, documents, today);
  const checklistSummary = summarizeChecklist(checklist);
  const currentIds = currentDocumentIds(documents);
  const dateLabel = (value: string) => formatRestaurantDate(`${value}T12:00:00Z`, restaurant);
  const money = (value: number) => formatCurrency(value, restaurant);
  const currency = restaurant.currency_code ?? "AED";
  const leaveBalance = annualBalance({
    today,
    requests: leaveRequests,
    adjustments: leaveAdjustments
  });
  const sickThisYear = sickDaysInYear(leaveRequests, Number(today.slice(0, 4)));
  const nextLeave = leaveRequests
    .filter((request) => (request.status === "approved" || request.status === "pending") && request.end_date >= today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date))[0];

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
      <Link className="focus-ring inline-flex items-center gap-1 rounded text-sm font-bold text-leaf" href="/admin/staff">
        <ArrowLeft size={16} /> All staff
      </Link>
      <h1 className="mt-2 text-3xl font-black">{member.full_name}</h1>
      <p className="mt-1 text-stone-600">
        {[
          member.job_title,
          STAFF_STATUS_LABELS[member.status],
          `Joined ${dateLabel(member.joining_date)}`,
          serviceLengthLabel(member.joining_date, today)
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {query.added ? (
        <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">
          {member.full_name} added. Next: add their documents and send their staff link.
        </p>
      ) : null}

      <section aria-label="Staff link" className={cardClass}>
        <h2 className="text-lg font-black">Private staff link</h2>
        <p className="mt-1 text-sm text-stone-600">
          Their personal page, opened from WhatsApp without a login. It works only on the first phone that opens it.
        </p>
        {member.status === "left" ? (
          <p className="mt-3 text-sm font-semibold text-stone-500">Staff who have left cannot use a staff link.</p>
        ) : (
          <>
            <p className="mt-3 text-sm">
              {link.status === "none" ? (
                <span className="font-bold text-stone-500">No link sent yet.</span>
              ) : link.status === "waiting" ? (
                <span className="font-bold text-amber-800">
                  Sent {formatRestaurantShortDateTime(link.createdAt as string, restaurant)} · not opened on a phone yet
                </span>
              ) : (
                <span className="font-bold text-leaf">
                  Active on their phone since {formatRestaurantShortDateTime(link.boundAt as string, restaurant)}
                  {link.lastSeenAt ? ` · last opened ${formatRestaurantShortDateTime(link.lastSeenAt, restaurant)}` : ""}
                </span>
              )}
            </p>
            <div className="mt-3">
              <SendStaffLinkForm hasLink={link.status !== "none"} staffId={member.id} />
            </div>
            {link.status !== "none" ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {link.status === "active" ? (
                  <form action={resetStaffLinkDeviceAction}>
                    <input name="staff_id" type="hidden" value={member.id} />
                    <button className={smallButton} type="submit">
                      Changed phone? Let them open it on a new phone
                    </button>
                  </form>
                ) : null}
                <form action={revokeStaffLinkAction}>
                  <input name="staff_id" type="hidden" value={member.id} />
                  <button className={`${smallButton} text-rose-700`} type="submit">
                    Turn off link
                  </button>
                </form>
              </div>
            ) : null}
          </>
        )}
      </section>

      {salaryVisible && member.status !== "left" ? (
        <section aria-label="Team alerts" className={cardClass}>
          <h2 className="flex items-center gap-2 text-lg font-black">
            <BellRing size={16} /> Team alerts on their staff page
          </h2>
          <p className="mt-1 text-sm text-stone-600">
            For an owner or manager who also works here. Link their dashboard login and their staff page shows every
            staff alert (late, no-show, leave and advance requests, …) with a phone notification, as well as WhatsApp.
            They never see alerts about themselves.
          </p>
          <div className="mt-3">
            <StaffTeamLoginForm currentUserId={member.user_id} options={loginOptions} staffId={member.id} />
          </div>
          {ownPinProfile ? (
            <div className="mt-4 border-t border-stone-100 pt-4">
              <h3 className="flex items-center gap-2 text-sm font-black">
                <KeyRound size={14} /> Your staff page PIN {hasPin ? <span className="text-leaf">· set</span> : null}
              </h3>
              <p className="mt-1 text-sm text-stone-600">
                You enter this PIN to approve or reject salary advances from your staff page. After 5 wrong tries it
                locks for 15 minutes.
              </p>
              <div className="mt-3">
                <StaffPagePinForm hasPin={hasPin} />
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <section aria-label="Leave" className={cardClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-black">Leave</h2>
          <Link className="text-sm font-bold text-leaf underline" href="/admin/staff/leave">
            Manage leave
          </Link>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs font-bold uppercase text-stone-500">Annual left (of {leaveBalance.given} given)</dt>
            <dd className={`font-black ${leaveBalance.balance < 0 ? "text-rose-700" : ""}`}>{formatDays(leaveBalance.balance)}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold uppercase text-stone-500">Taken</dt>
            <dd className="font-black">{formatDays(leaveBalance.taken)}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold uppercase text-stone-500">Booked</dt>
            <dd className="font-black">{formatDays(leaveBalance.booked)}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold uppercase text-stone-500">Sick this year</dt>
            <dd className="font-black">{formatDays(sickThisYear)}</dd>
          </div>
        </dl>
        {nextLeave ? (
          <p className="mt-3 text-sm text-stone-600">
            {nextLeave.status === "pending" ? "Asked for" : "Next"}: {LEAVE_TYPE_LABELS[nextLeave.leave_type]},{" "}
            {nextLeave.start_date === nextLeave.end_date
              ? shortDate(nextLeave.start_date)
              : `${shortDate(nextLeave.start_date)} – ${shortDate(nextLeave.end_date)}`}
          </p>
        ) : null}
      </section>

      <section aria-label="Documents" className={cardClass} id="documents">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-black">Documents</h2>
          {checklistSummary.required > 0 ? (
            <p
              className={`text-sm font-black ${
                checklistSummary.onFile === checklistSummary.required ? "text-leaf" : "text-amber-800"
              }`}
            >
              {checklistSummary.onFile} of {checklistSummary.required} required on file
            </p>
          ) : null}
        </div>
        <p className="mt-1 text-xs text-stone-500">
          Checklist: {STAFF_DOCUMENT_PROFILE_LABELS[member.document_profile]}. Change it under Profile. Keep copies only:
          UAE law does not let employers hold an employee&apos;s original passport.
        </p>
        <p className="mt-1 flex items-center gap-1 text-xs text-stone-500">
          <Lock aria-hidden size={12} />
          {filesVisible
            ? `Scans are private: only owners can open them, every view is logged, and they are deleted ${STAFF_DOCUMENT_FILE_RETENTION_DAYS} days after someone leaves.`
            : "Only owners can see document scans and full ID numbers."}
        </p>
        {pendingSubmissions.length > 0 ? (
          <div className="mt-3">
            <h3 className="text-sm font-black text-sky-900">
              Sent by {member.full_name.split(/\s+/)[0]} for review ({pendingSubmissions.length})
            </h3>
            <ul className="mt-2 grid gap-2">
              {pendingSubmissions.map((submission) => (
                <StaffSubmissionCard
                  canReview={filesVisible}
                  key={submission.id}
                  sentLabel={formatRestaurantShortDateTime(submission.created_at, restaurant)}
                  submission={submission}
                />
              ))}
            </ul>
          </div>
        ) : null}
        {checklist.length > 0 ? (
          <ul aria-label="Required documents" className="mt-3 grid gap-2 sm:grid-cols-2">
            {checklist.map((item) => (
              <li
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                  item.status === "ok"
                    ? "border-emerald-100 bg-emerald-50/60"
                    : item.status === "expired"
                      ? "border-rose-200 bg-rose-50"
                      : "border-amber-200 bg-amber-50"
                }`}
                key={item.type}
              >
                {item.status === "ok" ? (
                  <CheckCircle2 aria-hidden className="shrink-0 text-leaf" size={16} />
                ) : item.status === "expired" ? (
                  <AlertCircle aria-hidden className="shrink-0 text-rose-700" size={16} />
                ) : (
                  <CircleDashed aria-hidden className="shrink-0 text-amber-700" size={16} />
                )}
                <span className="min-w-0 flex-1 font-bold">{STAFF_DOCUMENT_LABELS[item.type]}</span>
                <span
                  className={`shrink-0 text-xs font-black ${
                    item.status === "ok" ? "text-leaf" : item.status === "expired" ? "text-rose-700" : "text-amber-800"
                  }`}
                >
                  {item.status === "ok" ? "On file" : item.status === "expired" ? "Expired" : "Missing"}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {documents.length === 0 ? (
          <p className="mt-3 text-sm text-stone-600">No documents yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {documents.map((doc) => {
              const replaced = !currentIds.has(doc.id);
              const state = documentExpiryState(doc.expires_on, today);
              const stage = doc.expires_on ? documentExpiryStage(daysUntil(doc.expires_on, today)) : null;
              const docFiles = filesByDocument.get(doc.id) ?? [];
              const number = filesVisible ? doc.document_number : maskDocumentNumber(doc.document_number);
              return (
                <li className="py-2 text-sm" key={doc.id}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className={`min-w-0 ${replaced ? "opacity-60" : ""}`}>
                      <p className="font-black">{documentDisplayName(doc)}</p>
                      <p className="text-xs text-stone-500">
                        {[
                          number ? `No. ${number}` : null,
                          doc.issued_on ? `Issued ${dateLabel(doc.issued_on)}` : null,
                          doc.expires_on ? `Expires ${dateLabel(doc.expires_on)}` : "No expiry date",
                          !filesVisible && docFiles.length > 0
                            ? `${docFiles.length} scan${docFiles.length === 1 ? "" : "s"} (owners only)`
                            : null
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {replaced ? (
                        <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-black text-stone-600">Replaced</span>
                      ) : doc.expires_on ? (
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-black ${
                            isUrgentStage(stage)
                              ? "bg-rose-50 text-rose-700"
                              : state === "expiring"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-emerald-50 text-emerald-800"
                          }`}
                        >
                          {state === "valid" ? "Valid" : expiryPhrase(doc.expires_on, today)}
                        </span>
                      ) : null}
                      {filesVisible || docFiles.length === 0 ? (
                        <form action={deleteStaffDocumentAction}>
                          <input name="staff_id" type="hidden" value={member.id} />
                          <input name="document_id" type="hidden" value={doc.id} />
                          <button className={`${smallButton} text-rose-700`} type="submit">
                            Remove
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </div>
                  {filesVisible ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {docFiles.map((file, index) => (
                        <span
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 py-1 pl-2 pr-1 text-xs"
                          key={file.id}
                        >
                          {file.mime_type === "application/pdf" ? (
                            <FileText aria-hidden size={14} />
                          ) : (
                            <ImageIcon aria-hidden size={14} />
                          )}
                          <a
                            className="font-bold text-leaf underline-offset-2 hover:underline"
                            href={`/admin/staff/${member.id}/files/${file.id}`}
                            rel="noopener noreferrer"
                            target="_blank"
                          >
                            {file.mime_type === "application/pdf"
                              ? `PDF ${index + 1}${file.page_count > 1 ? ` (${file.page_count} pages)` : ""}`
                              : `Photo ${index + 1}`}
                          </a>
                          <span className="text-stone-500">{fileSizeLabel(file.byte_size)}</span>
                          <form action={deleteStaffDocumentFileAction}>
                            <input name="staff_id" type="hidden" value={member.id} />
                            <input name="file_id" type="hidden" value={file.id} />
                            <button
                              aria-label="Delete this scan"
                              className="focus-ring rounded px-1 font-black text-rose-700 hover:bg-rose-50"
                              type="submit"
                            >
                              ×
                            </button>
                          </form>
                        </span>
                      ))}
                      {docFiles.length < MAX_FILES_PER_STAFF_DOCUMENT ? (
                        <StaffDocumentFileUploadForm documentId={doc.id} staffId={member.id} />
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4">
          <AddStaffDocumentForm
            defaultType={checklistSummary.missing[0]}
            key={checklistSummary.missing[0] ?? "all"}
            staffId={member.id}
          />
        </div>
      </section>

      {salaryVisible ? (
        <section aria-label="Salary" className={cardClass}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-black">
              <Lock size={16} /> Salary
            </h2>
            <p className="text-xs font-bold text-stone-500">Only owners can see this</p>
          </div>
          <div className="mt-3">
            <StaffPayrollSwitch onPayroll={member.on_payroll !== false} staffId={member.id} />
          </div>
          {compensation ? (
            <p className="mt-2 text-sm">
              <span className="font-black">
                {money(monthlyGross(compensation))} {PAY_BASIS_LABELS[compensation.pay_basis].toLowerCase()}
              </span>
              <span className="text-stone-500"> · IBAN {maskIban(compensation.iban)}</span>
            </p>
          ) : (
            <p className="mt-2 text-sm text-stone-600">No salary recorded yet.</p>
          )}
          <div className="mt-4">
            <StaffCompensationForm compensation={compensation} currency={currency} staffId={member.id} />
          </div>
        </section>
      ) : null}

      <section aria-label="Profile" className={cardClass}>
        <h2 className="text-lg font-black">Profile</h2>
        <div className="mt-4">
          <StaffProfileForm member={member} />
        </div>
      </section>
    </main>
  );
}
