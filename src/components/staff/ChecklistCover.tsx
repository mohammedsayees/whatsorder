"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HandHelping, Loader2, UserCheck } from "lucide-react";
import { takeChecklistAction } from "@/app/staff/[token]/checklist-actions";
import type { SessionChecklists } from "@/lib/staff-checklist";

/**
 * Lists whose owners aren't working today: anyone on the shift can take one
 * ("I'll do it today"); it then shows up in their checklists. Owners see who
 * is doing their list instead.
 */
export function ChecklistCover({
  token,
  takeable,
  coveredByOthers
}: {
  token: string;
  takeable: SessionChecklists["takeable"];
  coveredByOthers: SessionChecklists["coveredByOthers"];
}) {
  const router = useRouter();
  const [takingId, setTakingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  if (takeable.length === 0 && coveredByOthers.length === 0) return null;

  function take(checklistId: string) {
    if (takingId) return;
    setError(null);
    setTakingId(checklistId);
    const data = new FormData();
    data.set("token", token);
    data.set("checklist_id", checklistId);
    takeChecklistAction(data)
      .then((result) => {
        if (result.error) setError(result.error);
        startTransition(() => router.refresh());
      })
      .catch(() => setError("Couldn't save. Check your connection and try again."))
      .finally(() => setTakingId(null));
  }

  return (
    <div className="mt-4 grid gap-2">
      {takeable.map((list) => (
        <div className="rounded-lg border border-sky-300 bg-sky-50 p-3" key={list.id}>
          <p className="text-sm font-black text-sky-950">Nobody is on {list.name} today</p>
          <p className="mt-0.5 text-xs font-semibold text-sky-900">
            {list.absentNote}. {list.itemCount === 1 ? "1 duty" : `${list.itemCount} duties`}.
          </p>
          <button
            className="focus-ring mt-2 inline-flex min-h-10 items-center gap-2 rounded-lg bg-sky-900 px-4 text-sm font-black text-white disabled:opacity-60"
            disabled={Boolean(takingId)}
            onClick={() => take(list.id)}
            type="button"
          >
            {takingId === list.id ? <Loader2 className="animate-spin" size={16} /> : <HandHelping size={16} />}
            I&apos;ll do it today
          </button>
        </div>
      ))}
      {coveredByOthers.map((list) => (
        <p
          className="flex items-center gap-2 rounded-lg bg-stone-100 px-3 py-2 text-sm font-semibold text-stone-700"
          key={list.id}
        >
          <UserCheck className="shrink-0" size={16} /> {list.coveredByName} is doing {list.name} today.
        </p>
      ))}
      {error ? (
        <p className="text-sm font-semibold text-rose-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
