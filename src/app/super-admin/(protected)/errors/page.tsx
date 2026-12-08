import Link from "next/link";
import { formatUaeShortDateTime } from "@/lib/date-time";
import { listErrorGroups, type ErrorGroupStatus } from "@/lib/error-monitoring-data";
import { requireSuperAdmin } from "@/lib/super-admin-auth";
import { setErrorGroupResolvedAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function SuperAdminErrorsPage({
  searchParams
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireSuperAdmin();
  const params = await searchParams;
  const status: ErrorGroupStatus = params.status === "resolved" ? "resolved" : "open";
  const { rows, unavailable } = await listErrorGroups(status);

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
      <p className="text-sm font-black uppercase text-leaf">Monitoring</p>
      <h1 className="mt-1 text-3xl font-black">Errors</h1>
      <p className="mt-2 max-w-3xl text-stone-600">
        Uncaught server errors, browser crashes and handled failures, grouped by cause. Phone numbers, emails and
        link tokens are removed before anything is stored. New errors, and resolved ones that come back, are sent to
        the alert webhook when one is set.
      </p>

      <nav className="mt-6 flex gap-2">
        {(["open", "resolved"] as const).map((tab) => (
          <Link
            aria-current={tab === status ? "page" : undefined}
            className={`focus-ring rounded-full px-4 py-2 text-sm font-bold ${
              tab === status ? "bg-leaf text-white" : "border border-stone-200 bg-white text-stone-600"
            }`}
            href={tab === "open" ? "/super-admin/errors" : "/super-admin/errors?status=resolved"}
            key={tab}
          >
            {tab === "open" ? "Open" : "Resolved"}
          </Link>
        ))}
      </nav>

      {unavailable ? (
        <p className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-900">
          Error monitoring is not available. Check that the error monitoring migration has been applied.
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-6 rounded-lg border border-stone-200 bg-white p-6 text-center text-stone-500">
          {status === "open" ? "No open errors." : "No resolved errors."}
        </p>
      ) : (
        <ul className="mt-6 space-y-3">
          {rows.map((row) => (
            <li className="rounded-lg border border-stone-200 bg-white p-4 shadow-sm" key={row.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span
                      className={`rounded-full px-2 py-0.5 ${
                        row.source === "server" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      {row.source}
                    </span>
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-stone-600">{row.kind}</span>
                    {row.environment ? (
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 text-stone-600">{row.environment}</span>
                    ) : null}
                  </div>
                  <p className="mt-2 break-words font-mono text-sm font-bold">{row.message}</p>
                  <p className="mt-1 break-all text-xs text-stone-500">
                    {[row.route, row.last_path].filter(Boolean).join(" · ") || "No path"}
                  </p>
                </div>
                <div className="text-right text-xs text-stone-500">
                  <p className="text-2xl font-black text-ink">{row.occurrences}</p>
                  <p>times</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-500">
                <p>
                  Last {formatUaeShortDateTime(row.last_seen_at)} · First {formatUaeShortDateTime(row.first_seen_at)}
                  {row.release ? ` · Release ${row.release}` : ""}
                </p>
                <form action={setErrorGroupResolvedAction}>
                  <input name="id" type="hidden" value={row.id} />
                  <input name="resolved" type="hidden" value={row.resolved_at ? "false" : "true"} />
                  <button
                    className="focus-ring rounded-full border border-stone-300 px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
                    type="submit"
                  >
                    {row.resolved_at ? "Reopen" : "Mark resolved"}
                  </button>
                </form>
              </div>
              {row.stack ? (
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs font-bold text-stone-600">Stack trace</summary>
                  <pre className="mt-2 max-h-72 overflow-auto rounded bg-stone-50 p-3 text-xs leading-5 text-stone-700">
                    {row.stack}
                  </pre>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
