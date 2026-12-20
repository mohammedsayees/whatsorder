import Link from "next/link";
import {
  BellRing,
  CalendarDays,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  FileBadge,
  MapPin,
  MessageSquareText,
  Smartphone,
  Umbrella,
  Wallet,
  type LucideIcon
} from "lucide-react";
import { FOUNDER_WHATSAPP_NUMBER } from "@/lib/demo-store";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { STAFF_CAPACITY } from "@/lib/staff-product";

const title = "WhatsOrder Staff | Team management for UAE cafes, cafeterias and restaurants";
const description = "Manage shifts, attendance and pay for one location from AED 49 a month.";

export const metadata = {
  title,
  description,
  // WhatsApp and other apps build the link preview from these tags.
  openGraph: { title: "WhatsOrder Staff", description, url: "/staff", siteName: "WhatsOrder", type: "website" as const }
};

const features: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: CalendarDays, title: "Shift planning", text: "Plan the week's roster. Each person sees their own shifts on their phone." },
  { icon: MapPin, title: "GPS clock-in and breaks", text: "Staff clock in at the shop, not from home. See who is late or on a break." },
  { icon: Umbrella, title: "Leave requests", text: "Staff ask for leave from their phone. Approve or decline in one tap." },
  { icon: ClipboardList, title: "Daily checklists", text: "Opening, closing and cleaning lists, ticked off by the person on shift." },
  { icon: Wallet, title: "Payroll, advances and payslips", text: "Add overtime or bonuses, and advances are deducted for you. Staff see their payslip on their phone." },
  { icon: FileBadge, title: "Staff documents", text: "Emirates ID, visa, labour card and health card, with reminders before they expire." },
  { icon: Camera, title: "Staff send their own documents", text: "Staff upload a photo of a renewed card. You check it and approve it." },
  { icon: ClipboardCheck, title: "Inspection pack", text: "Every health card and food safety certificate on one printable page for the inspector." },
  { icon: CheckCircle2, title: "Approve from your phone", text: "Managers approve leave, advances and missed clock-ins wherever they are." },
  { icon: MessageSquareText, title: "Staff feedback", text: "Staff share ideas or problems privately. You reply and keep track." },
  { icon: BellRing, title: "WhatsApp alerts", text: "Optional alerts to you or your manager's WhatsApp group when something needs attention." },
  { icon: Smartphone, title: "An app on every phone", text: "Staff add their private page to the home screen. No app store or password." }
];

const steps = [
  { title: "Add your team", text: "Enter names, roles and phone numbers. It takes a few minutes." },
  { title: "Share their link", text: "Each person gets a private link on WhatsApp and opens it on their phone." },
  { title: "See everything", text: "Rosters, attendance, leave, pay and documents in one place." }
];

function PriceCard({ request }: { request: string }) {
  return (
    <section className="rounded-3xl bg-emerald-950 p-7 text-white shadow-xl sm:p-10">
      <h2 className="text-xl font-bold">One location · Up to {STAFF_CAPACITY} employees</h2>
      <p className="mt-5"><strong className="text-4xl">AED 49</strong> / month</p>
      <p className="mt-1 text-emerald-100">or AED 490 per year</p>
      <Link className="focus-ring mt-8 block rounded-xl bg-white p-4 text-center font-bold text-emerald-950" href="/staff/start">
        Start free trial
      </Link>
      <p className="mt-4 text-sm text-emerald-100">Try it free for 14 days. No card required. Access pauses unless you choose to continue.</p>
      <a className="focus-ring mt-4 inline-block text-sm font-semibold underline underline-offset-4" href={request}>
        Need help? Chat on WhatsApp
      </a>
    </section>
  );
}

/** An example of today's attendance, as the owner sees it on their phone. */
function TodayPreview() {
  const rows = [
    { name: "Ravi", detail: "Clocked in 6:58", tone: "bg-emerald-100 text-emerald-800", status: "On shift" },
    { name: "Aisha", detail: "Shift from 7:00", tone: "bg-amber-100 text-amber-900", status: "Late 12 min" },
    { name: "Joseph", detail: "Back at 15:30", tone: "bg-sky-100 text-sky-900", status: "On break" },
    { name: "Fatima", detail: "Annual leave", tone: "bg-stone-100 text-stone-700", status: "On leave" }
  ];
  return (
    <div aria-label="Example of today's attendance screen" className="mx-auto w-full max-w-xs rounded-[2rem] border-[6px] border-ink bg-white p-4 shadow-2xl" role="img">
      <p className="text-xs font-bold uppercase tracking-wide text-leaf">Today</p>
      <p className="mt-1 text-lg font-black">2 at work · 1 late</p>
      <ul className="mt-3 divide-y divide-stone-100">
        {rows.map((row) => (
          <li className="flex items-center justify-between gap-2 py-2.5" key={row.name}>
            <span>
              <span className="block text-sm font-bold">{row.name}</span>
              <span className="block text-xs text-stone-500">{row.detail}</span>
            </span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${row.tone}`}>{row.status}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">Health card for Ravi expires in 21 days</p>
    </div>
  );
}

export default function StaffPilotPage() {
  const request = buildWhatsAppUrl(FOUNDER_WHATSAPP_NUMBER,
    "Hi, I would like a free 14-day WhatsOrder Staff trial for my team. Can you help me get started?");
  return (
    <main className="min-h-screen bg-stone-50 text-ink">
      <div className="mx-auto max-w-6xl px-5 sm:px-10">
        <header className="flex items-center justify-between border-b border-stone-200 py-6 font-bold">
          <span className="text-leaf">WhatsOrder Staff</span>
          <nav className="flex items-center gap-5">
            <Link className="focus-ring hidden rounded-lg bg-leaf px-4 py-2 text-white sm:inline-block" href="/staff/start">Start free trial</Link>
            <Link className="focus-ring underline underline-offset-4" href="/admin-login?method=email">Sign in</Link>
          </nav>
        </header>

        <div className="grid items-center gap-10 py-12 lg:grid-cols-[1.3fr_1fr] lg:py-20">
          <section>
            <p className="text-sm font-bold uppercase tracking-widest text-leaf">For UAE cafes, cafeterias and restaurants</p>
            <h1 className="mt-4 max-w-xl text-4xl font-black leading-tight sm:text-6xl">Who is on shift today?</h1>
            <p className="mt-5 max-w-lg text-lg text-stone-700">
              See who clocked in, who is late and who is on leave. Rosters, pay and staff documents in one place. Your team uses a private link on their phone.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link className="focus-ring rounded-xl bg-leaf px-6 py-4 font-bold text-white shadow" href="/staff/start">Start free trial</Link>
              <span className="text-sm font-semibold text-stone-600">14 days free · No card required</span>
            </div>
          </section>
          <TodayPreview />
        </div>
      </div>

      <section className="border-y border-stone-200 bg-white py-14 sm:py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-10">
          <h2 className="text-3xl font-black sm:text-4xl">Everything to run your team</h2>
          <p className="mt-3 max-w-2xl text-stone-600">Made for small UAE food businesses. Simple enough for every member of your team.</p>
          <ul className="mt-8 grid gap-3 sm:mt-10 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {features.map(({ icon: Icon, title: name, text }) => (
              <li className="flex gap-4 rounded-2xl border border-stone-200 bg-stone-50 p-4 sm:block sm:p-5" key={name}>
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mint text-leaf">
                  <Icon aria-hidden size={20} />
                </span>
                <div>
                  <h3 className="font-black sm:mt-4">{name}</h3>
                  <p className="mt-1 text-sm text-stone-600">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 py-14 sm:px-10 sm:py-20">
        <h2 className="text-3xl font-black sm:text-4xl">How it works</h2>
        <ol className="mt-8 grid gap-4 sm:grid-cols-3">
          {steps.map((step, index) => (
            <li className="rounded-2xl border border-stone-200 bg-white p-6" key={step.title}>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-leaf font-black text-white">{index + 1}</span>
              <h3 className="mt-4 text-lg font-black">{step.title}</h3>
              <p className="mt-1 text-sm text-stone-600">{step.text}</p>
            </li>
          ))}
        </ol>

        <div className="mt-14 grid items-center gap-10 lg:grid-cols-[1.3fr_1fr]">
          <section>
            <h2 className="text-3xl font-black sm:text-4xl">Simple pricing</h2>
            <p className="mt-3 max-w-lg text-stone-600">
              One price for every feature above. Start free for 14 days, then continue monthly or save with a yearly plan.
            </p>
          </section>
          <PriceCard request={request} />
        </div>
      </div>
    </main>
  );
}
