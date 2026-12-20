import Link from "next/link";
import { cookies } from "next/headers";
import { STAFF_PENDING, parseStaffContact, parseStaffRegistration, signupErrors, type StaffSignupError } from "@/lib/staff-registration";
import { GoogleReturn } from "./GoogleReturn";
import { requestStaffTrial, finishStaffTrial, startGoogleTrial } from "./actions";

const description = "Free 14-day trial. Shifts, attendance, leave and payroll for your cafe or restaurant team. No card required.";
export const metadata = {
  title: "Start a free trial | WhatsOrder Staff",
  description,
  // WhatsApp and other apps build the link preview from these tags.
  openGraph: {
    title: "Start your free trial | WhatsOrder Staff",
    description,
    url: "/staff/start",
    // A page's own openGraph replaces the parent's, so name the /staff picture here.
    images: [{ url: "/staff/opengraph-image", width: 1200, height: 630, alt: "WhatsOrder Staff" }],
    siteName: "WhatsOrder",
    type: "website" as const
  },
  robots: { index: false },
  referrer: "no-referrer" as const
};
const field = "focus-ring mt-1 w-full rounded-lg border border-stone-300 px-3 py-3 font-normal";
const button = "focus-ring w-full rounded-xl bg-emerald-950 px-4 py-4 font-bold text-white";

export default async function StaffStart({ searchParams }: {
  searchParams: Promise<{ code?: string; sent?: string; error?: string; error_description?: string }>
}) {
  const query = await searchParams;
  const saved = (await cookies()).get(STAFF_PENDING)?.value;
  let savedData;
  try { savedData = JSON.parse(saved ?? "null"); } catch { /* Restart setup. */ }
  const google = savedData?.mode === "google-trial" || savedData?.mode === "google-login";
  const pending = parseStaffRegistration(savedData);
  const contact = parseStaffContact(savedData);
  const code = typeof query.code === "string" ? query.code : "";
  const error = google && (query.error_description || query.error === "access_denied") ? signupErrors.google
    : query.error_description ? "This link expired. Request a new verification email."
    : code && !pending && !google ? "Open the email in the browser where you started, or request a new link below."
    : typeof query.error === "string" && Object.hasOwn(signupErrors, query.error)
      ? signupErrors[query.error as StaffSignupError] : undefined;
  return (
    <main className="min-h-screen bg-stone-50 px-4 py-8 text-ink">
      <div className="mx-auto max-w-md">
        <header className="flex justify-between font-bold">
          <Link href="/staff" className="text-leaf">WhatsOrder Staff</Link>
          <Link href="/admin-login?method=email" className="underline">Sign in</Link>
        </header>
        <section className="mt-8 space-y-5 rounded-3xl border bg-white p-6">
          {code && google && !error ? <GoogleReturn code={code} /> : code && pending && !error ? (
            <form action={finishStaffTrial} className="space-y-5">
              <h1 className="text-2xl font-black">Ready to start?</h1>
              <p className="break-words">Continue as {pending.email} for {pending.business}. Your free trial lasts 14 days. No card required.</p>
              <input type="hidden" name="code" value={code} />
              <button className={button}>Verify email and continue</button>
              <Link className="block text-center underline" href="/staff/start">Change details</Link>
            </form>
          ) : query.sent && pending && !error ? (
            <>
              <h1 className="text-2xl font-black">Check your email</h1>
              <p className="break-words">We sent a link to {pending.email}. Open it in this browser within 30 minutes to continue.</p>
              <Link className="block font-bold text-leaf underline" href="/staff/start">Change details or request a new link</Link>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-black">Start your free 14-day trial</h1>
              <p className="text-sm">One UAE location, up to 25 employees. No card required. Continue for AED 49 a month or AED 490 a year.</p>
              {error && <p className="break-words text-sm text-rose-800" role="alert">{error}</p>}
              <form action={startGoogleTrial} className="space-y-4 font-semibold">
                <label className="block">Restaurant name<input className={field} name="business" autoComplete="organization" defaultValue={contact?.business} minLength={2} maxLength={100} required /></label>
                <label className="block">Owner name<input className={field} name="owner" autoComplete="name" defaultValue={contact?.owner} minLength={2} maxLength={100} required /></label>
                <label className="block">UAE mobile number<input className={field} name="mobile" type="tel" autoComplete="tel" placeholder="050 123 4567" defaultValue={contact?.mobile} maxLength={25} required /></label>
                <p className="text-sm font-normal">Your trial starts when you confirm your account. Access pauses after 14 days unless you continue.</p>
                <button type="submit" className={button}>Continue with Google</button>
                <details open={Boolean(error && !google)} className="space-y-3">
                  <summary className="cursor-pointer text-center text-leaf">Use email instead</summary>
                  <label className="block">Owner email<input className={field} name="email" type="email" autoComplete="email" defaultValue={pending?.email} maxLength={254} /></label>
                  <button type="submit" formAction={requestStaffTrial} className="focus-ring w-full rounded-xl border border-leaf py-3 font-bold text-leaf">Send verification email</button>
                </details>
              </form>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
