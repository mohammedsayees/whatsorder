import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { CalendarDays, FileText, Plane, ReceiptText } from "lucide-react";
import { ActivateStaffLink } from "@/components/staff/ActivateStaffLink";
import { ClockCard } from "@/components/staff/ClockCard";
import { getOpenSession } from "@/lib/staff-attendance-data";
import { formatRestaurantDate, formatRestaurantTime, getRestaurantDateKey } from "@/lib/date-time";
import {
  EMPLOYMENT_TYPE_LABELS,
  documentDisplayName,
  documentExpiryState,
  expiryPhrase,
  serviceLengthLabel
} from "@/lib/staff";
import { STAFF_DEVICE_COOKIE, getStaffPortalView } from "@/lib/staff-portal-data";
import { addDays, dayLines, mondayOf, weekRangeLabel } from "@/lib/staff-roster";
import { getPublishedRosterForStaff } from "@/lib/staff-roster-data";

// Private page a staff member opens from the WhatsApp link (no login).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My staff page",
  robots: { index: false, follow: false }
};

const upcoming = [
  { icon: Plane, label: "Leave requests and balance" },
  { icon: ReceiptText, label: "Payslips" }
];

export default async function StaffPortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const jar = await cookies();
  let view: Awaited<ReturnType<typeof getStaffPortalView>> = null;
  try {
    view = await getStaffPortalView(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
  } catch {
    view = null;
  }
  if (!view) notFound();

  const { restaurant, staff } = view;

  if (view.access !== "this_device") {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 py-8">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-leaf">{restaurant.name}</p>
        <h1 className="mt-2 text-2xl font-black">Hi {staff.full_name}</h1>
        {view.access === "unbound" ? (
          <>
            <p className="mt-3 text-stone-600">
              This is your personal staff page. It will work only on the phone you open it on first, so open it on
              your own phone.
            </p>
            <ActivateStaffLink token={token} />
          </>
        ) : (
          <p className="mt-4 rounded-lg bg-amber-50 p-4 text-sm font-semibold text-amber-900" role="alert">
            This link is already active on another phone. If you changed your phone, ask your manager to reset your
            link.
          </p>
        )}
      </main>
    );
  }

  const today = getRestaurantDateKey(new Date(), restaurant);
  const thisWeek = mondayOf(today);
  let roster: Awaited<ReturnType<typeof getPublishedRosterForStaff>> = [];
  let openSession: Awaited<ReturnType<typeof getOpenSession>> = null;
  try {
    [roster, openSession] = await Promise.all([
      getPublishedRosterForStaff(restaurant.id, staff.id, [thisWeek, addDays(thisWeek, 7)]),
      getOpenSession(restaurant.id, staff.id)
    ]);
  } catch {
    roster = [];
  }
  const todayLine = roster
    .flatMap((week) => dayLines(week.weekStart, week.entries))
    .find((line) => line.date === today);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 py-8">
      <p className="text-xs font-black uppercase tracking-[0.2em] text-leaf">{restaurant.name}</p>
      <h1 className="mt-2 text-2xl font-black">{staff.full_name}</h1>
      <p className="text-stone-600">
        {[staff.job_title, EMPLOYMENT_TYPE_LABELS[staff.employment_type]].filter(Boolean).join(" · ")}
      </p>

      <ClockCard
        clockedInSince={openSession ? formatRestaurantTime(openSession.clock_in_at, restaurant) : null}
        todayRoster={todayLine && todayLine.text !== "Not scheduled" ? todayLine.text : null}
        token={token}
      />

      <section className="mt-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs font-bold uppercase text-stone-500">Joined</dt>
            <dd className="font-black">{formatRestaurantDate(`${staff.joining_date}T12:00:00Z`, restaurant)}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold uppercase text-stone-500">With us for</dt>
            <dd className="font-black">{serviceLengthLabel(staff.joining_date, today)}</dd>
          </div>
        </dl>
      </section>

      <section className="mt-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-2 font-black">
          <CalendarDays size={18} /> My duty roster
        </h2>
        {roster.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">Your roster will appear here once your manager publishes it.</p>
        ) : (
          roster.map((week) => (
            <div className="mt-3" key={week.weekStart}>
              <p className="text-xs font-black uppercase text-stone-500">
                {week.weekStart === thisWeek ? "This week" : "Next week"} · {weekRangeLabel(week.weekStart)}
              </p>
              <ul className="mt-1 divide-y divide-stone-100 text-sm">
                {dayLines(week.weekStart, week.entries).map((line) => (
                  <li
                    className={`flex justify-between gap-3 py-1.5 ${line.date === today ? "font-black text-leaf" : ""}`}
                    key={line.date}
                  >
                    <span className="shrink-0 font-bold">{line.label}</span>
                    <span className={`text-right ${line.text === "Not scheduled" ? "text-stone-400" : ""}`}>{line.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      <section className="mt-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-2 font-black">
          <FileText size={18} /> My documents
        </h2>
        {view.documents.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">No documents recorded yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-stone-100 text-sm">
            {view.documents.map((doc) => {
              const state = documentExpiryState(doc.expires_on, today);
              return (
                <li className="flex items-center justify-between gap-3 py-2" key={doc.id}>
                  <span className="font-bold">{documentDisplayName(doc)}</span>
                  <span
                    className={`text-xs font-black ${
                      state === "expired" ? "text-rose-700" : state === "expiring" ? "text-amber-700" : "text-stone-500"
                    }`}
                  >
                    {doc.expires_on ? expiryPhrase(doc.expires_on, today) : "No expiry date"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-2 text-xs text-stone-500">If a document is about to expire, please renew it and tell your manager.</p>
      </section>

      <section className="mt-4 rounded-lg bg-stone-50 p-4">
        <h2 className="text-sm font-black text-stone-700">Coming to this page soon</h2>
        <ul className="mt-2 grid gap-2 text-sm text-stone-600">
          {upcoming.map(({ icon: Icon, label }) => (
            <li className="flex items-center gap-2" key={label}>
              <Icon size={16} /> {label}
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-6 text-center text-xs text-stone-400">Keep this link private. Save it to your home screen for quick access.</p>
    </main>
  );
}
