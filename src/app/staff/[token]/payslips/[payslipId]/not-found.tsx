// Payslip missing, or opened on a phone the staff link isn't locked to.
export default function PayslipNotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 py-8">
      <p className="text-xs font-black uppercase tracking-[0.2em] text-leaf">Staff page</p>
      <h1 className="mt-2 text-2xl font-black">This payslip isn&apos;t available</h1>
      <p className="mt-3 text-stone-600">
        Open it from your staff page on the phone you activated it on. If it still doesn&apos;t open, ask your manager.
      </p>
    </main>
  );
}
