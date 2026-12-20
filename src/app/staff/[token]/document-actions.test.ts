import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveStaffForDevice } from "@/lib/staff-portal-data";
import { sendStaffAlert } from "@/lib/staff-alerts";
import { getLateRules } from "@/lib/staff-attendance-data";
import { DEFAULT_LATE_RULES } from "@/lib/staff-late";

const afterTasks: Array<() => Promise<void>> = [];
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => afterTasks.push(task) }));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: () => ({ value: "device-secret" }) }))
}));
vi.mock("@/lib/public-app-url", () => ({ publicAppUrl: () => "https://app.example" }));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/staff-alerts", () => ({
  sendStaffAlert: vi.fn(),
  staffAlertHasTargets: vi.fn(
    async (_restaurantId: string, rules: { alertPhones: string[]; alertGroupJid: string | null }) =>
      Boolean(rules.alertGroupJid) || rules.alertPhones.length > 0
  )
}));
vi.mock("@/lib/staff-attendance-data", () => ({ getLateRules: vi.fn() }));
vi.mock("@/lib/staff-portal-data", () => ({
  STAFF_DEVICE_COOKIE: "wo_staff_device",
  STAFF_TOKEN_PATTERN: /^[A-Za-z0-9_-]{30,64}$/,
  resolveStaffForDevice: vi.fn()
}));

import { cancelStaffDocumentSubmissionAction, submitStaffDocumentAction } from "./document-actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const submissionId = "93000000-0000-4000-8000-000000000001";
const token = "A".repeat(32);
const ownPath = `${restaurantId}/${staffId}/submissions/${submissionId}.webp`;

type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };
type Result = { data?: unknown; error?: unknown; count?: number };

function fakeAdmin(results: Record<string, Result | Result[]> = {}) {
  const calls: Call[] = [];
  const storageCalls: { op: string; args: unknown[] }[] = [];
  const used: Record<string, number> = {};
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const result = () => {
      const key = `${table}.${call.op}`;
      const entry = results[key];
      if (Array.isArray(entry)) {
        const index = used[key] ?? 0;
        used[key] = index + 1;
        return entry[Math.min(index, entry.length - 1)];
      }
      return entry ?? { data: null, error: null };
    };
    const builder: Record<string, unknown> = {};
    for (const op of ["insert", "update", "delete"]) {
      builder[op] = (...args: unknown[]) => {
        call.op = op;
        call.args = args;
        return builder;
      };
    }
    builder.select = () => builder;
    builder.eq = (column: string, value: unknown) => {
      call.filters.push([column, value]);
      return builder;
    };
    builder.neq = builder.eq;
    builder.gte = builder.eq;
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result()).then(resolve, reject);
    return builder;
  });
  const bucket = {
    upload: vi.fn(async (...args: unknown[]) => {
      storageCalls.push({ op: "upload", args });
      return { error: null };
    }),
    remove: vi.fn(async (...args: unknown[]) => {
      storageCalls.push({ op: "remove", args });
      return { error: null };
    })
  };
  return { admin: { from, storage: { from: vi.fn(() => bucket) } }, calls, storageCalls };
}

async function photo() {
  const bytes = await sharp({ create: { width: 80, height: 50, channels: 3, background: "white" } }).png().toBuffer();
  return new File([Uint8Array.from(bytes)], "eid.png", { type: "image/png" });
}

async function form(values: Record<string, string> = {}, file?: File | null) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ token, document_type: "health_card", ...values })) data.set(key, value);
  if (file !== null) data.set("file", file ?? (await photo()));
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  afterTasks.length = 0;
  vi.mocked(resolveStaffForDevice).mockResolvedValue({ restaurantId, staffId, fullName: "Ali Khan" });
  vi.mocked(getLateRules).mockResolvedValue({ ...DEFAULT_LATE_RULES, alertPhones: ["971500000001"], alertGroupJid: "group@g.us" });
});

describe("submitStaffDocumentAction", () => {
  it("only accepts uploads from the phone the link is locked to", async () => {
    vi.mocked(resolveStaffForDevice).mockResolvedValue(null);
    const fake = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    expect((await submitStaffDocumentAction({}, await form())).error).toContain("isn't active on this phone");
    expect(fake.calls).toEqual([]);
    expect(fake.storageCalls).toEqual([]);
  });

  it("stores the upload privately under the staff member's own prefix and alerts owners only", async () => {
    const fake = fakeAdmin({ "staff_document_submissions.select": { count: 0, error: null } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);

    const result = await submitStaffDocumentAction({}, await form({ staff_note: "renewed card" }));
    expect(result.success).toContain("The owner will check it");

    const upload = fake.storageCalls.find((call) => call.op === "upload");
    expect(String(upload?.args[0])).toMatch(new RegExp(`^${restaurantId}/${staffId}/submissions/[0-9a-f-]{36}\\.webp$`));
    const insert = fake.calls.find((call) => call.table === "staff_document_submissions" && call.op === "insert");
    expect(insert?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      staff_id: staffId,
      document_type: "health_card",
      document_label: null,
      staff_note: "renewed card",
      mime_type: "image/webp"
    });
    const counts = fake.calls.filter((call) => call.table === "staff_document_submissions" && call.op === "select");
    for (const call of counts) {
      expect(call.filters).toEqual(expect.arrayContaining([["restaurant_id", restaurantId], ["staff_id", staffId]]));
    }

    await Promise.all(afterTasks.map((task) => task()));
    expect(sendStaffAlert).toHaveBeenCalledTimes(1);
    const alert = vi.mocked(sendStaffAlert).mock.calls[0][0];
    // ID documents: owner alert numbers only, never the staff WhatsApp group.
    expect(alert.rules).toEqual({ alertPhones: ["971500000001"], alertGroupJid: null });
    expect(alert.team).toMatchObject({ kind: "document_submitted", audience: "owners", subjectStaffId: staffId });
    expect(alert.message).toContain("Ali Khan sent their Health card (food handler)");
    expect(alert.message).toContain("https://app.example/admin/staff/documents");
  });

  it("limits uploads waiting at once and per day", async () => {
    let fake = fakeAdmin({ "staff_document_submissions.select": [{ count: 5 }, { count: 5 }] });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    expect((await submitStaffDocumentAction({}, await form())).error).toContain("5 documents waiting");

    fake = fakeAdmin({ "staff_document_submissions.select": [{ count: 1 }, { count: 10 }] });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    expect((await submitStaffDocumentAction({}, await form())).error).toContain("up to 10 documents a day");
    expect(fake.storageCalls).toEqual([]);
  });

  it("asks for a name for other documents and for a file", async () => {
    const fake = fakeAdmin({ "staff_document_submissions.select": { count: 0 } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    expect((await submitStaffDocumentAction({}, await form({ document_type: "other" }))).error).toContain("name of the document");
    expect((await submitStaffDocumentAction({}, await form({}, null))).error).toContain("Take a photo");
    expect((await submitStaffDocumentAction({}, await form({ document_type: "salary_slip" }))).error).toContain("Choose which");
  });

  it("removes the file when the upload cannot be recorded", async () => {
    const fake = fakeAdmin({
      "staff_document_submissions.select": { count: 0 },
      "staff_document_submissions.insert": { error: { code: "23514" } }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    expect((await submitStaffDocumentAction({}, await form())).error).toContain("could not be sent");
    const uploaded = fake.storageCalls.find((call) => call.op === "upload")?.args[0];
    expect(fake.storageCalls.find((call) => call.op === "remove")?.args[0]).toEqual([uploaded]);
    expect(afterTasks).toEqual([]);
  });
});

describe("cancelStaffDocumentSubmissionAction", () => {
  function cancelForm() {
    const data = new FormData();
    data.set("token", token);
    data.set("submission_id", submissionId);
    return data;
  }

  it("cancels only their own waiting upload, then deletes the file", async () => {
    const fake = fakeAdmin({
      "staff_document_submissions.select": { data: { id: submissionId, storage_path: ownPath } },
      "staff_document_submissions.update": { data: [{ id: submissionId }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    await cancelStaffDocumentSubmissionAction(cancelForm());

    const update = fake.calls.find((call) => call.op === "update");
    expect(update?.args[0]).toMatchObject({ status: "cancelled" });
    expect(update?.filters).toEqual(
      expect.arrayContaining([["staff_id", staffId], ["restaurant_id", restaurantId], ["status", "pending"]])
    );
    expect(fake.storageCalls).toEqual([{ op: "remove", args: [[ownPath]] }]);
  });

  it("does nothing when the upload was already decided", async () => {
    const fake = fakeAdmin({
      "staff_document_submissions.select": { data: { id: submissionId, storage_path: ownPath } },
      "staff_document_submissions.update": { data: [] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    await cancelStaffDocumentSubmissionAction(cancelForm());
    expect(fake.storageCalls).toEqual([]);
  });
});
