import type { Metadata } from "next";
import Link from "next/link";
import { Banknote, CalendarDays, ChevronRight, Clock, ListChecks, MessageSquareText, Plane, Wallet } from "lucide-react";
import { AddStaffForm } from "@/components/admin/StaffForms";
import { formatRestaurantDate } from "@/lib/date-time";
import {
  STAFF_MANAGEMENT_ROLES,
  STAFF_STATUS_LABELS,
  canViewStaffSalaries,
  documentAlerts,
  documentDisplayName,
  expiryPhrase,
  serviceLengthLabel,
  type StaffStatus
} from "@/lib/staff";
import { getStaffDirectory, staffToday, type StaffLinkStatus } from "@/lib/staff-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Staff" };

const statusTone: Record<StaffStatus, string> = {
  active: "bg-emerald-50 text-emerald-800",
  on_notice: "bg-amber-100 text-amber-900",
  left: "bg-stone-100 text-stone-600"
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
    requireRestaurantRole([...STAFF_MANAGEMENT_ROLES]),
    searchParams
  ]);
  const restaurant = session.restaurant;
  const today = staffToday(restaurant);
  const { staff, documents, linkFor } = await getStaffDirectory(session.restaurantId);
  const alerts = documentAlerts(staff, documents, today);
  const showLeft = query.show === "all";
  const visible = showLeft ? staff : staff.filter((member) => member.status !== "left");
  const leftCount = staff.length - staff.filter((member) => member.status !== "left").length;
  const dateLabel = (value: string) => formatRestaurantDate(`${value}T12:00:00Z`, restaurant);

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
      <p className="text-sm font-bold uppercase tracking-wide text-leaf">Team</p>
      <h1 className="text-3xl font-black">Staff</h1>
      <p className="mt-2 max-w-3xl text-stone-600">
        Keep each person&apos;s joining date, documents, duty roster, attendance, opening and closing checklists, leave, payroll, salary advances, staff feedback and private staff link in
        one place.
      </p>
      <Link
        className="focus-ring mt-4 inline-flex items-center gap-2 rounded-lg bg-stone-900 px-4 py-2 text-sm font-black text-white"
        href="/admin/staff/roster"
      >
        <CalendarDays size={16} /> Duty roster
      </Link>
      <Link
        className="focus-ring ml-2 mt-4 inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-black"
        href="/admin/staff/attendance"
      >
        <Clock size={16} /> Attendance
      </Link>
      <Link
        className="focus-ring ml-2 mt-4 inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-black"
        href="/admin/staff/checklists"
      >
        <ListChecks size={16} /> Checklists
      </Link>
      <Link
        className="focus-ring ml-2 mt-4 inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-black"
        href="/admin/staff/leave"
      >
        <Plane size={16} /> Leave
      </Link>
      <Link
        className="focus-ring ml-2 mt-4 inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-black"
        href="/admin/staff/feedback"
      >
        <MessageSquareText size={16} /> Feedback
      </Link>
      {canViewStaffSalaries(session.role) ? (
        <Link
          className="focus-ring ml-2 mt-4 inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-black"
          href="/admin/staff/payroll"
        >
          <Wallet size={16} /> Payroll
        </Link>
      ) : null}
      {canViewStaffSalaries(session.role) ? (
        <Link
          className="focus-ring ml-2 mt-4 inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-black"
          href="/admin/staff/advances"
        >
          <Banknote size={16} /> Advances
        </Link>
      ) : null}

      {alerts.length > 0 ? (
        <section
          aria-label="Documents to renew"
          className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-5"
          id="documents"
        >
          <h2 className="text-lg font-black text-amber-950">Documents to renew</h2>
          <ul className="mt-3 divide-y divide-amber-200">
            {alerts.map((alert) => (
              <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" key={alert.document.id}>
                <Link className="font-bold underline-offset-2 hover:underline" href={`/admin/staff/${alert.staff.id}`}>
                  {alert.staff.full_name} · {documentDisplayName(alert.document)}
                </Link>
                <span className={`font-black ${alert.state === "expired" ? "text-rose-700" : "text-amber-800"}`}>
                  {expiryPhrase(alert.document.expires_on as string, today)}
                </span>
              </li>
            ))}
          </ul>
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
          <p className="mt-3 text-sm text-stone-600">No staff added yet. Add your first staff member below.</p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {visible.map((member) => {
              const link = linkFor(member.id);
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
                          .join(" · ")}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="hidden text-xs font-bold text-stone-500 sm:inline">{linkLabel[link.status]}</span>
                      <span className={`rounded-full px-3 py-1 text-xs font-black ${statusTone[member.status]}`}>
                        {STAFF_STATUS_LABELS[member.status]}
                      </span>
                      <ChevronRight className="text-stone-400" size={18} />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="Add staff member" className="mt-6 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black">Add staff member</h2>
        <p className="mt-1 text-sm text-stone-600">
          Staff don&apos;t need a dashboard login. After adding them you can send their private link on WhatsApp.
        </p>
        <div className="mt-4">
          <AddStaffForm />
        </div>
      </section>
    </main>
  );
}
