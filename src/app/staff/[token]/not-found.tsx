// Shown when a staff link is unknown: usually because the manager resent it
// (each resend replaces the old link), or the staff member has left.
export default function StaffLinkNotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 py-8">
      <p className="text-xs font-black uppercase tracking-[0.2em] text-leaf">Staff page</p>
      <h1 className="mt-2 text-2xl font-black">This link no longer works</h1>
      <p className="mt-3 text-stone-600">
        Your manager may have sent you a new link. Each new link replaces the old one, so open the latest link in your
        WhatsApp chat.
      </p>
      <p className="mt-4 rounded-lg bg-amber-50 p-4 text-sm font-semibold text-amber-900">
        Can&apos;t find a newer link? Ask your manager to send it again.
      </p>
    </main>
  );
}
