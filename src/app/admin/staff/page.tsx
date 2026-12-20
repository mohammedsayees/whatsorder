import { staffDayCounts } from "@/lib/staff-summary";
import { STAFF_CAPACITY } from "@/lib/staff-product";
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { Banknote, CalendarDays, ChevronRight, Clock, FileText, ListChecks, MessageSquareText, Plane, Plus, Wallet } from "lucide-react";
import { formatRestaurantDate } from "@/lib/date-time";
import {
  STAFF_MANAGEMENT_ROLES,
  STAFF_STATUS_LABELS,
  canViewStaffSalaries,
  documentAlerts,
  documentChecklist,
  documentDisplayName,
  documentExpiryStageLabel,
  expiryPhrase,
  isUrgentStage,
  summarizeChecklist,
  serviceLengthLabel,
  type StaffStatus
} from "@/lib/staff";
import { getPendingDocumentSubmissions, getStaffDirectory, staffToday, type StaffLinkStatus } from "@/lib/staff-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Staff" };

const statusTone: Record<StaffStatus, string> = {
  active: "bg-emerald-50 text-emerald-800",
  on_notice: "bg-amber-100 text-amber-900",
  left: "bg-stone-100 text-stone-600"
};

const linkTone: Record<StaffLinkStatus, string> = {
  none: "bg-amber-50 text-amber-900",
  waiting: "bg-stone-100 text-stone-700",
  active: "bg-emerald-50 text-emerald-800"
};

const linkLabel: Record<StaffLinkStatus, string> = {
  none: "No link",
  waiting: "Link sent",
  active: "Link active"
};

export default async function AdminStaffPage({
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
  const [{ staff, documents, linkFor }, counts, uploadsWaiting] = await Promise.all([
    getStaffDirectory(session.restaurantId),
    restaurant.staff_only ? staffDayCounts(session.restaurantId, today).catch(() => null) : null,
    getPendingDocumentSubmissions(session.restaurantId)
      .then((rows) => rows.length)
      .catch(() => 0)
  ]);
  const alerts = documentAlerts(staff, documents, today);
  const urgentAlerts = alerts.some((alert) => isUrgentStage(alert.stage));
  const documentsByStaff = new Map<string, typeof documents>();
  for (const doc of documents) {
    documentsByStaff.set(doc.staff_id, [...(documentsByStaff.get(doc.staff_id) ?? []), doc]);
  }
  const missingFor = (member: (typeof staff)[number]) =>
    summarizeChecklist(documentChecklist(member.document_profile, documentsByStaff.get(member.id) ?? [], today))
      .missing.length;
  const staffMissingDocuments = staff.filter((member) => member.status !== "left" && missingFor(member) > 0).length;
  const showLeft = query.show === "all";
  const visible = showLeft ? staff : staff.filter((member) => member.status !== "left");
  const leftCount = staff.length - staff.filter((member) => member.status !== "left").length;
  const dateLabel = (value: string) => formatRestaurantDate(`${value}T12:00:00Z`, restaurant);
  const canSeePay = canViewStaffSalaries(session.role);
  const sections = [
    { href: "/admin/staff/roster", label: "Duty roster", Icon: CalendarDays },
    { href: "/admin/staff/attendance", label: "Attendance", Icon: Clock },
    { href: "/admin/staff/checklists", label: "Checklists", Icon: ListChecks },
    { href: "/admin/staff/documents", label: "Documents", Icon: FileText, badge: uploadsWaiting },
    { href: "/admin/staff/leave", label: "Leave", Icon: Plane },
    { href: "/admin/staff/feedback", label: "Feedback", Icon: MessageSquareText },
    ...(canSeePay
      ? [
          { href: "/admin/staff/payroll", label: "Payroll", Icon: Wallet },
          { href: "/admin/staff/advances", label: "Advances", Icon: Banknote }
        ]
      : [])
  ];

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-bold uppercase tracking-wide text-leaf">Team</p>
          <h1 className="text-3xl font-black">Staff</h1>
        </div>
        <Link
          className="focus-ring inline-flex items-center gap-2 rounded-lg bg-stone-900 px-4 py-2 text-sm font-black text-white"
          href="/admin/staff/new"
        >
          <Plus size={16} /> Add staff
        </Link>
      </div>
      <p className="mt-2 max-w-3xl text-sm text-stone-600">Profiles, documents and private staff links for your team.</p>
      {restaurant.staff_only && (
        <section className="mt-5 rounded-2xl border border-stone-200 bg-white p-5" aria-label="Today’s attendance">
          <div className="flex flex-wrap justify-between gap-2 font-bold">
            <h2>Today · {dateLabel(today)}</h2>
            <span>{staff.length - leftCount} of {STAFF_CAPACITY} employees</span>
          </div>
          {counts ? <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[["Scheduled", counts.scheduled], ["Attended", counts.attended], ["Late", counts.late], ["Absent", counts.absent]].map(([label, value]) => (
              <div className="rounded-xl bg-stone-50 p-3" key={label}>
                <dt className="text-sm text-stone-600">{label}</dt>
                <dd className="text-2xl font-black">{value}</dd>
              </div>
            ))}
          </dl> : <p>Attendance totals are temporarily unavailable.</p>}
          {staff.length === 0 && <p className="mt-3 text-sm">Add your first employee, share their private link and set the cafe location under Attendance. WhatsApp is optional.</p>}
          {canSeePay && <Link href="/admin/integrations/whatsapp" className="mt-3 inline-block text-sm font-bold text-leaf">Set up WhatsApp alerts →</Link>}
        </section>
      )}
      <nav
        aria-label="Staff tools"
        className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
      >
        {sections.map(({ href, label, Icon, badge }: { href: string; label: string; Icon: typeof FileText; badge?: number }) => (
          <Link
            className="focus-ring inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-black hover:bg-stone-50"
            href={href}
            key={href}
          >
            <Icon size={16} /> {label}
            {badge ? (
              <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[11px] font-black text-white" title="Uploads to check">
                {badge}
              </span>
            ) : null}
          </Link>
        ))}
      </nav>

      {alerts.length > 0 || staffMissingDocuments > 0 ? (
        <section
          aria-label="Documents to renew"
          className={`mt-6 rounded-lg border p-5 ${
            urgentAlerts ? "border-rose-200 bg-rose-50" : "border-amber-200 bg-amber-50"
          }`}
          id="documents"
        >
          <h2 className={`text-lg font-black ${urgentAlerts ? "text-rose-950" : "text-amber-950"}`}>
            {alerts.length > 0 ? "Documents to renew" : "Staff documents"}
          </h2>
          {alerts.length > 0 ? (
            <ul className="mt-3 divide-y divide-amber-200">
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
          ) : null}
          {staffMissingDocuments > 0 ? (
            <p className="mt-3 text-sm font-bold text-amber-900">
              {staffMissingDocuments} staff member{staffMissingDocuments === 1 ? " is" : "s are"} missing required
              documents. Open a profile to see which.
            </p>
          ) : null}
        </section>
      ) : null}

      <section aria-label="Staff list" className="mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-black">
            {showLeft ? "All staff" : "Current staff"} ({visible.length})
          </h2>
          {leftCount > 0 ? (
            <Link className="text-sm font-bold text-leaf underline" href={showLeft ? "/admin/staff" : "/admin/staff?show=all"}>
              {showLeft ? "Hide staff who left" : `Show ${leftCount} who left`}
            </Link>
          ) : null}
        </div>
        {visible.length === 0 ? (
          <p className="mt-3 text-sm text-stone-600">
            No staff added yet.{" "}
            <Link className="font-bold text-leaf underline" href="/admin/staff/new">
              Add your first staff member
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {visible.map((member) => {
              const link = linkFor(member.id);
              const missing = member.status === "left" ? 0 : missingFor(member);
              return (
                <li key={member.id}>
                  <Link
                    className="focus-ring flex items-center justify-between gap-3 rounded-lg px-2 py-3 hover:bg-stone-50"
                    href={`/admin/staff/${member.id}`}
                  >
                    <div className="min-w-0">
                      <p className="font-black">{member.full_name}</p>
                      <p className="text-xs text-stone-500">
                        {[member.job_title, `Joined ${dateLabel(member.joining_date)}`, serviceLengthLabel(member.joining_date, today)]
                          .filter(Boolean)
                          .map((part, index) => (
                            <Fragment key={index}>
                              {index > 0 ? " · " : null}
                              <span className="whitespace-nowrap">{part}</span>
                            </Fragment>
                          ))}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {missing > 0 ? (
                        <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-black text-amber-900">
                          {missing} doc{missing === 1 ? "" : "s"} missing
                        </span>
                      ) : null}
                      {member.status === "active" ? (
                        <span className={`rounded-full px-3 py-1 text-xs font-black ${linkTone[link.status]}`}>
                          {linkLabel[link.status]}
                        </span>
                      ) : (
                        <span className={`rounded-full px-3 py-1 text-xs font-black ${statusTone[member.status]}`}>
                          {STAFF_STATUS_LABELS[member.status]}
                        </span>
                      )}
                      <ChevronRight className="text-stone-400" size={18} />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

    </main>
  );
}
