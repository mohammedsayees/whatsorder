import "server-only";

import { getSupabaseAdmin } from "@/lib/supabase";

export type ErrorGroupRow = {
  id: string;
  source: "server" | "client";
  kind: string;
  message: string;
  stack: string | null;
  last_path: string | null;
  route: string | null;
  environment: string | null;
  release: string | null;
  occurrences: number;
  first_seen_at: string;
  last_seen_at: string;
  resolved_at: string | null;
};

export type ErrorGroupStatus = "open" | "resolved";

/** Super admin only: callers must have run requireSuperAdmin(). */
export async function listErrorGroups(
  status: ErrorGroupStatus
): Promise<{ rows: ErrorGroupRow[]; unavailable: boolean }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return { rows: [], unavailable: true };
  }
  let query = supabase
    .from("app_error_groups")
    .select(
      "id, source, kind, message, stack, last_path, route, environment, release, occurrences, first_seen_at, last_seen_at, resolved_at"
    )
    .order("last_seen_at", { ascending: false })
    .limit(200);
  query = status === "open" ? query.is("resolved_at", null) : query.not("resolved_at", "is", null);
  const { data, error } = await query;
  if (error) {
    return { rows: [], unavailable: true };
  }
  return { rows: (data ?? []) as ErrorGroupRow[], unavailable: false };
}

/** Super admin only: callers must have run requireSuperAdmin(). */
export async function setErrorGroupResolved(id: string, resolved: boolean): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return;
  }
  await supabase
    .from("app_error_groups")
    .update({ resolved_at: resolved ? new Date().toISOString() : null })
    .eq("id", id);
}

/** Super admin only: open groups seen in the last 24 hours. */
export async function countRecentOpenErrorGroups(): Promise<number | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return null;
  }
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await supabase
    .from("app_error_groups")
    .select("id", { count: "exact", head: true })
    .is("resolved_at", null)
    .gte("last_seen_at", since);
  return error ? null : count ?? 0;
}
