"use client";

import { useEffect, useRef } from "react";
import { finishStaffTrial } from "./actions";

export function GoogleReturn({ code }: { code: string }) {
  const form = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);
  useEffect(() => {
    if (submitted.current || !form.current) return;
    submitted.current = true;
    form.current.requestSubmit();
  }, []);
  return (
    <form action={finishStaffTrial} ref={form} className="space-y-4">
      <input type="hidden" name="code" value={code} />
      <h1 className="text-xl font-bold" role="status">Finishing Google sign-in…</h1>
      <noscript><button className="underline">Continue</button></noscript>
    </form>
  );
}
