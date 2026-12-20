import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));

import { GET } from "./route";

const r1 = "23000000-0000-0000-0000-000000000001";
const s1 = "63000000-0000-4000-8000-000000000001";
const d1 = "73000000-0000-4000-8000-000000000001";

function fake(rows: unknown[], submissionRows: unknown[] = []) {
  const removed: string[][] = [];
  const deletedIds: unknown[] = [];
  const cancelledIds: unknown[] = [];
  const logged: unknown[] = [];
  const rpc = vi.fn(async (name: string) => ({
    data: name === "staff_document_submissions_past_retention" ? submissionRows : rows,
    error: null
  }));
  const admin = {
    rpc,
    storage: {
      from: vi.fn(() => ({
        remove: vi.fn(async (paths: string[]) => {
          removed.push(paths);
          return { error: null };
        })
      }))
    },
    from: vi.fn((table: string) => ({
      delete: () => ({
        in: async (_column: string, ids: unknown[]) => {
          deletedIds.push(...ids);
          return { error: null };
        }
      }),
      update: (values: { status: string }) => ({
        in: (_column: string, ids: unknown[]) => ({
          eq: async () => {
            if (table === "staff_document_submissions" && values.status === "cancelled") cancelledIds.push(...ids);
            return { error: null };
          }
        })
      }),
      insert: async (values: unknown) => {
        if (table === "staff_document_file_events") logged.push(values);
        return { error: null };
      }
    }))
  };
  vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
  return { rpc, removed, deletedIds, cancelledIds, logged };
}

const authorized = () =>
  new Request("https://example.test/api/cron/staff-document-retention", {
    headers: { authorization: "Bearer cron-secret" }
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("CRON_SECRET", "cron-secret");
});
afterEach(() => vi.unstubAllEnvs());

describe("staff document retention cron", () => {
  it("refuses requests without the cron secret, and fails closed when it is unset", async () => {
    const { rpc } = fake([]);
    expect((await GET(new Request("https://example.test"))).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await GET(authorized())).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("deletes scans past retention, logs them, and skips paths outside their own prefix", async () => {
    const own = `${r1}/${s1}/${d1}/f1.webp`;
    const { rpc, removed, deletedIds, logged } = fake([
      { id: "f1", restaurant_id: r1, staff_id: s1, document_id: d1, storage_path: own },
      { id: "f2", restaurant_id: r1, staff_id: s1, document_id: d1, storage_path: "other-restaurant/x/y/f2.webp" }
    ]);
    const response = await GET(authorized());
    expect(await response.json()).toEqual({ ok: true, deleted: 1, skipped: 1, submissionsExpired: 0 });
    expect(rpc).toHaveBeenCalledWith("staff_document_files_past_retention", { retention_days: 90, max_rows: 200 });
    expect(removed).toEqual([[own]]);
    expect(deletedIds).toEqual(["f1"]);
    expect(logged).toEqual([[expect.objectContaining({ file_id: "f1", action: "retention_deleted", actor_user_id: null })]]);
  });

  it("deletes uploads still waiting from staff who left and marks them cancelled", async () => {
    const own = `${r1}/${s1}/submissions/u1.webp`;
    const { removed, cancelledIds, logged } = fake(
      [],
      [
        { id: "u1", restaurant_id: r1, staff_id: s1, storage_path: own },
        { id: "u2", restaurant_id: r1, staff_id: s1, storage_path: `${r1}/someone-else/submissions/u2.webp` }
      ]
    );
    const response = await GET(authorized());
    expect(await response.json()).toEqual({ ok: true, deleted: 0, skipped: 1, submissionsExpired: 1 });
    expect(removed).toEqual([[own]]);
    expect(cancelledIds).toEqual(["u1"]);
    expect(logged).toEqual([[expect.objectContaining({ submission_id: "u1", action: "retention_deleted" })]]);
  });
});
