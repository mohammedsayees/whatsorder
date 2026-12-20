import Link from "next/link";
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

export default function StaffPilotPage() {
  const request = buildWhatsAppUrl(FOUNDER_WHATSAPP_NUMBER,
    "Hi, I would like a free 14-day WhatsOrder Staff trial for my team. Can you help me get started?");
  return (
    <main className="min-h-screen bg-stone-50 text-ink">
      <div className="mx-auto max-w-6xl px-5 pb-14 sm:px-10">
        <header className="flex items-center justify-between border-b border-stone-200 py-6 font-bold">
          <span className="text-leaf">WhatsOrder Staff</span>
          <Link className="focus-ring underline underline-offset-4" href="/admin-login?method=email">Sign in</Link>
        </header>
        <div className="grid items-center gap-9 py-12 lg:grid-cols-[1.4fr_1fr] lg:py-24">
          <section>
            <p className="text-sm font-bold uppercase tracking-widest text-leaf">For UAE cafes, cafeterias and restaurants</p>
            <h1 className="mt-4 max-w-xl text-4xl font-black leading-tight sm:text-6xl">Who is on shift today?</h1>
            <p className="mt-5 max-w-lg text-lg text-stone-700">See who clocked in, who is late and who is on leave. Your team can check their roster and clock in from a private link on their phone.</p>
            <ul className="mt-6 space-y-3 font-semibold">
              <li>✓ Shift planning, GPS attendance and breaks</li>
              <li>✓ Leave requests and daily checklists</li>
              <li>✓ Payroll, advances and payslips</li>
              <li>✓ Optional WhatsApp group alerts</li>
            </ul>
          </section>
          <section className="rounded-3xl bg-emerald-950 p-7 text-white sm:p-10">
            <h2 className="text-xl font-bold">One location · Up to {STAFF_CAPACITY} employees</h2>
            <p className="mt-5"><strong className="text-4xl">AED 49</strong> / month</p>
            <p className="mt-1 text-emerald-100">or AED 490 per year</p>
            <Link className="focus-ring mt-8 block rounded-xl bg-white p-4 text-center font-bold text-emerald-950" href="/staff/start">Start free trial</Link>
            <p className="mt-4 text-sm text-emerald-100">Try it free for 14 days. No card required. Access pauses unless you choose to continue.</p>
            <a className="focus-ring mt-4 inline-block text-sm font-semibold underline underline-offset-4" href={request}>Need help? Chat on WhatsApp</a>
          </section>
        </div>
      </div>
    </main>
  );
}
