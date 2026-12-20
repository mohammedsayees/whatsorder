import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";

const afterTasks: Array<() => Promise<void>> = [];

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => Promise<void>) => afterTasks.push(task)
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  })
}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/super-admin-auth", () => ({ requireRestaurantRole: vi.fn() }));
vi.mock("@/lib/rider-whatsapp", () => ({ sendRiderWhatsApp: vi.fn() }));
vi.mock("@/lib/staff-team-alerts-data", () => ({ isTeamLogin: vi.fn() }));

import { GET as openFile } from "./[id]/files/[fileId]/route";
import { GET as openSubmission } from "./[id]/submissions/[submissionId]/route";
import {
  approveStaffDocumentSubmissionAction,
  deleteStaffDocumentAction,
  deleteStaffDocumentFileAction,
  rejectStaffDocumentSubmissionAction,
  uploadStaffDocumentFileAction
} from "./actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const documentId = "73000000-0000-4000-8000-000000000001";
const fileId = "83000000-0000-4000-8000-000000000001";
const ownPath = `${restaurantId}/${staffId}/${documentId}/${fileId}.webp`;
const submissionId = "93000000-0000-4000-8000-000000000001";
const submissionPath = `${restaurantId}/${staffId}/submissions/${submissionId}.webp`;

type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };
type Result = { data?: unknown; error?: unknown; count?: number };

/** Chainable Supabase stand-in recording table calls and storage calls. */
function fakeAdmin(
  results: Record<string, Result> = {},
  storageErrors: Record<string, unknown> = {},
  rpcResult: { error: unknown } = { error: null }
) {
  const calls: Call[] = [];
  const storageCalls: { op: string; args: unknown[] }[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const result = () => results[`${table}.${call.op}`] ?? { data: null, error: null };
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
    builder.in = builder.eq;
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result()).then(resolve, reject);
    return builder;
  });
  const bucket = {
    upload: vi.fn(async (...args: unknown[]) => {
      storageCalls.push({ op: "upload", args });
      return { error: storageErrors.upload ?? null };
    }),
    remove: vi.fn(async (...args: unknown[]) => {
      storageCalls.push({ op: "remove", args });
      return { error: storageErrors.remove ?? null };
    }),
    move: vi.fn(async (...args: unknown[]) => {
      storageCalls.push({ op: "move", args });
      return { error: storageErrors.move ?? null };
    }),
    createSignedUrl: vi.fn(async (...args: unknown[]) => {
      storageCalls.push({ op: "sign", args });
      return { data: { signedUrl: "https://storage.example/signed?token=abc" }, error: null };
    })
  };
  const storage = { from: vi.fn(() => bucket) };
  const rpc = vi.fn(async () => rpcResult);
  return { admin: { from, storage, rpc }, calls, storageCalls, storage, rpc };
}

function session(role: string) {
  return {
    restaurantId,
    userId: "user-1",
    role,
    restaurant: { id: restaurantId, name: "Chai Xpress", phone_country_code: "971" }
  };
}

async function pngFile() {
  const bytes = await sharp({ create: { width: 60, height: 40, channels: 3, background: "white" } }).png().toBuffer();
  return new File([Uint8Array.from(bytes)], "eid.png", { type: "image/png" });
}

async function uploadForm(file?: File) {
  const data = new FormData();
  data.set("staff_id", staffId);
  data.set("document_id", documentId);
  data.set("file", file ?? (await pngFile()));
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  afterTasks.length = 0;
  vi.mocked(requireRestaurantRole).mockResolvedValue(session("owner") as never);
});

describe("uploadStaffDocumentFileAction", () => {
  it("is limited to owners and stores a re-encoded image under the tenant's prefix", async () => {
    const fake = fakeAdmin({
      "staff_documents.select": { data: { id: documentId } },
      "staff_document_files.select": { count: 1, error: null }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);

    const result = await uploadStaffDocumentFileAction({}, await uploadForm());

    expect(result).toEqual({ success: "Scan added." });
    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"], { area: "staff" });
    expect(fake.storage.from).toHaveBeenCalledWith("staff-documents");
    const upload = fake.storageCalls.find((call) => call.op === "upload");
    expect(String(upload?.args[0])).toMatch(new RegExp(`^${restaurantId}/${staffId}/${documentId}/[0-9a-f-]{36}\\.webp$`));
    expect(upload?.args[2]).toMatchObject({ contentType: "image/webp", upsert: false });

    const lookup = fake.calls.find((call) => call.table === "staff_documents");
    expect(lookup?.filters).toEqual(
      expect.arrayContaining([
        ["id", documentId],
        ["staff_id", staffId],
        ["restaurant_id", restaurantId]
      ])
    );
    const insert = fake.calls.find((call) => call.table === "staff_document_files" && call.op === "insert");
    expect(insert?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      staff_id: staffId,
      document_id: documentId,
      mime_type: "image/webp",
      uploaded_by_user_id: "user-1"
    });
    const log = fake.calls.find((call) => call.table === "staff_document_file_events");
    expect(log?.args[0]).toEqual([expect.objectContaining({ action: "uploaded", actor_user_id: "user-1" })]);
  });

  it("refuses a document from another restaurant without touching storage", async () => {
    const fake = fakeAdmin({ "staff_documents.select": { data: null } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    expect(await uploadStaffDocumentFileAction({}, await uploadForm())).toEqual({ error: "Document not found." });
    expect(fake.storageCalls).toEqual([]);
  });

  it("caps files per document", async () => {
    const fake = fakeAdmin({
      "staff_documents.select": { data: { id: documentId } },
      "staff_document_files.select": { count: 4, error: null }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    const result = await uploadStaffDocumentFileAction({}, await uploadForm());
    expect(result.error).toContain("Up to 4 files");
    expect(fake.storageCalls).toEqual([]);
  });

  it("rejects a file that is not a real image or PDF", async () => {
    const fake = fakeAdmin({
      "staff_documents.select": { data: { id: documentId } },
      "staff_document_files.select": { count: 0, error: null }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    const fakeImage = new File([Uint8Array.from(Buffer.from("not an image"))], "eid.jpg", { type: "image/jpeg" });
    const result = await uploadStaffDocumentFileAction({}, await uploadForm(fakeImage));
    expect(result.error).toContain("not a valid JPG, PNG, or WebP image");
    expect(fake.storageCalls).toEqual([]);
  });

  it("removes the uploaded object when the record cannot be saved", async () => {
    const fake = fakeAdmin({
      "staff_documents.select": { data: { id: documentId } },
      "staff_document_files.select": { count: 0, error: null },
      "staff_document_files.insert": { error: { code: "23514" } }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    const result = await uploadStaffDocumentFileAction({}, await uploadForm());
    expect(result.error).toContain("could not be saved");
    const uploaded = fake.storageCalls.find((call) => call.op === "upload")?.args[0];
    expect(fake.storageCalls.find((call) => call.op === "remove")?.args[0]).toEqual([uploaded]);
  });
});

describe("deleteStaffDocumentFileAction", () => {
  it("removes the object, then the row, scoped to the session's restaurant", async () => {
    const fake = fakeAdmin({
      "staff_document_files.select": { data: { id: fileId, document_id: documentId, storage_path: ownPath } }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    const data = new FormData();
    data.set("staff_id", staffId);
    data.set("file_id", fileId);
    await deleteStaffDocumentFileAction(data);

    expect(fake.storageCalls).toEqual([{ op: "remove", args: [[ownPath]] }]);
    const del = fake.calls.find((call) => call.table === "staff_document_files" && call.op === "delete");
    expect(del?.filters).toEqual(expect.arrayContaining([["restaurant_id", restaurantId]]));
    const log = fake.calls.find((call) => call.table === "staff_document_file_events");
    expect(log?.args[0]).toEqual([expect.objectContaining({ action: "deleted", file_id: fileId })]);
  });
});

describe("deleteStaffDocumentAction with scans", () => {
  function deleteForm() {
    const data = new FormData();
    data.set("staff_id", staffId);
    data.set("document_id", documentId);
    return data;
  }

  it("stops a manager from removing a document that has scans", async () => {
    vi.mocked(requireRestaurantRole).mockResolvedValue(session("manager") as never);
    const fake = fakeAdmin({ "staff_document_files.select": { data: [{ id: fileId, storage_path: ownPath }] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    await expect(deleteStaffDocumentAction(deleteForm())).rejects.toThrow("Only an owner");
    expect(fake.storageCalls).toEqual([]);
    expect(fake.calls.some((call) => call.op === "delete")).toBe(false);
  });

  it("removes the scans from storage before the document for an owner", async () => {
    const fake = fakeAdmin({ "staff_document_files.select": { data: [{ id: fileId, storage_path: ownPath }] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    await deleteStaffDocumentAction(deleteForm());
    expect(fake.storageCalls).toEqual([{ op: "remove", args: [[ownPath]] }]);
    expect(fake.calls.find((call) => call.op === "delete")?.table).toBe("staff_documents");
  });

  it("still lets a manager remove a document without scans", async () => {
    vi.mocked(requireRestaurantRole).mockResolvedValue(session("manager") as never);
    const fake = fakeAdmin({ "staff_document_files.select": { data: [] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    await deleteStaffDocumentAction(deleteForm());
    expect(fake.storageCalls).toEqual([]);
    expect(fake.calls.find((call) => call.op === "delete")?.table).toBe("staff_documents");
  });
});

describe("opening a scan", () => {
  const params = (id = staffId, file = fileId) => ({ params: Promise.resolve({ id, fileId: file }) });

  it("logs the view, then redirects to a one-minute signed URL that is never cached", async () => {
    const fake = fakeAdmin({
      "staff_document_files.select": { data: { id: fileId, document_id: documentId, storage_path: ownPath } }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);

    const response = await openFile(new Request("https://example.test"), params());

    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"], { area: "staff" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://storage.example/signed?token=abc");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(fake.storageCalls).toEqual([{ op: "sign", args: [ownPath, 60] }]);
    const log = fake.calls.find((call) => call.table === "staff_document_file_events");
    expect(log?.args[0]).toMatchObject({ action: "viewed", file_id: fileId, actor_user_id: "user-1" });
  });

  it("does not sign a URL when the view cannot be logged", async () => {
    const fake = fakeAdmin({
      "staff_document_files.select": { data: { id: fileId, document_id: documentId, storage_path: ownPath } },
      "staff_document_file_events.insert": { error: { code: "57014" } }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    const response = await openFile(new Request("https://example.test"), params());
    expect(response.status).toBe(503);
    expect(fake.storageCalls).toEqual([]);
  });

  it("returns 404 for a file outside the session's restaurant", async () => {
    const fake = fakeAdmin({ "staff_document_files.select": { data: null } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    const response = await openFile(new Request("https://example.test"), params());
    expect(response.status).toBe(404);
    const lookup = fake.calls.find((call) => call.table === "staff_document_files");
    expect(lookup?.filters).toEqual(expect.arrayContaining([["restaurant_id", restaurantId]]));
    expect(fake.storageCalls).toEqual([]);
  });

  it("returns 404 for a malformed id without querying", async () => {
    const fake = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    const response = await openFile(new Request("https://example.test"), params(staffId, "../../etc"));
    expect(response.status).toBe(404);
    expect(fake.calls).toEqual([]);
  });
});

describe("reviewing documents staff sent", () => {
  const pending = {
    id: submissionId,
    staff_id: staffId,
    document_type: "emirates_id",
    document_label: null,
    storage_path: submissionPath,
    mime_type: "image/webp"
  };

  function reviewForm(values: Record<string, string>) {
    const data = new FormData();
    for (const [key, value] of Object.entries({ staff_id: staffId, submission_id: submissionId, ...values })) {
      data.set(key, value);
    }
    return data;
  }

  it("approves by moving the file under a new document and writing everything in one call", async () => {
    const fake = fakeAdmin({ "staff_document_submissions.select": { data: pending } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);

    const result = await approveStaffDocumentSubmissionAction(
      {},
      reviewForm({ document_type: "emirates_id", document_number: "784-1990-1234567-1", expires_on: "2028-05-01" })
    );

    expect(result).toEqual({ success: "Added to their documents." });
    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"], { area: "staff" });
    const lookup = fake.calls.find((call) => call.table === "staff_document_submissions");
    expect(lookup?.filters).toEqual(
      expect.arrayContaining([["restaurant_id", restaurantId], ["staff_id", staffId], ["status", "pending"]])
    );
    const move = fake.storageCalls.find((call) => call.op === "move");
    expect(move?.args[0]).toBe(submissionPath);
    const newPath = String(move?.args[1]);
    expect(newPath).toMatch(new RegExp(`^${restaurantId}/${staffId}/[0-9a-f-]{36}/[0-9a-f-]{36}\\.webp$`));
    expect(fake.rpc).toHaveBeenCalledWith(
      "approve_staff_document_submission",
      expect.objectContaining({
        target_restaurant_id: restaurantId,
        target_submission_id: submissionId,
        requested_storage_path: newPath,
        requested_document_type: "emirates_id",
        requested_document_number: "784-1990-1234567-1",
        requested_expires_on: "2028-05-01",
        actor_user_id: "user-1"
      })
    );
  });

  it("puts the file back when the approval cannot be written", async () => {
    const fake = fakeAdmin({ "staff_document_submissions.select": { data: pending } }, {}, { error: { code: "P0002" } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    const result = await approveStaffDocumentSubmissionAction({}, reviewForm({ document_type: "emirates_id" }));
    expect(result.error).toContain("already handled");
    const moves = fake.storageCalls.filter((call) => call.op === "move");
    expect(moves).toHaveLength(2);
    expect(moves[1].args).toEqual([moves[0].args[1], submissionPath]);
  });

  it("refuses an upload that is no longer waiting, or bad dates, without touching storage", async () => {
    let fake = fakeAdmin({ "staff_document_submissions.select": { data: null } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    expect((await approveStaffDocumentSubmissionAction({}, reviewForm({ document_type: "emirates_id" }))).error).toContain(
      "already handled"
    );
    fake = fakeAdmin({ "staff_document_submissions.select": { data: pending } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    expect(
      (
        await approveStaffDocumentSubmissionAction(
          {},
          reviewForm({ document_type: "emirates_id", issued_on: "2027-01-01", expires_on: "2026-01-01" })
        )
      ).error
    ).toContain("cannot be before");
    expect(fake.storageCalls).toEqual([]);
  });

  it("rejects with a reason, deletes the file and tells the staff member on WhatsApp", async () => {
    const fake = fakeAdmin({
      "staff_document_submissions.select": { data: pending },
      "staff_document_submissions.update": { data: [{ id: submissionId }] },
      "staff_members.select": { data: { full_name: "Ali Khan", phone: "971501234567", status: "active" } }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    vi.mocked(sendRiderWhatsApp).mockResolvedValue({ delivered: true } as never);

    const result = await rejectStaffDocumentSubmissionAction({}, reviewForm({ review_note: "Photo is blurry." }));
    expect(result).toEqual({ success: "Sent back with your reason." });
    const update = fake.calls.find((call) => call.op === "update");
    expect(update?.args[0]).toMatchObject({ status: "rejected", review_note: "Photo is blurry.", reviewed_by_user_id: "user-1" });
    expect(update?.filters).toEqual(expect.arrayContaining([["restaurant_id", restaurantId], ["status", "pending"]]));
    expect(fake.storageCalls).toEqual([{ op: "remove", args: [[submissionPath]] }]);

    await Promise.all(afterTasks.map((task) => task()));
    expect(sendRiderWhatsApp).toHaveBeenCalledWith(
      expect.objectContaining({
        restaurantId,
        phone: "971501234567",
        message: expect.stringContaining("Emirates ID you sent to Chai Xpress was not accepted")
      })
    );
  });

  it("needs a reason to send an upload back", async () => {
    const fake = fakeAdmin({ "staff_document_submissions.select": { data: pending } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    expect((await rejectStaffDocumentSubmissionAction({}, reviewForm({ review_note: "  " }))).error).toContain("Tell them why");
    expect(fake.calls).toEqual([]);
  });

  it("opens a waiting upload for an owner only after logging the view", async () => {
    const fake = fakeAdmin({ "staff_document_submissions.select": { data: { id: submissionId, storage_path: submissionPath } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    const response = await openSubmission(new Request("https://example.test"), {
      params: Promise.resolve({ id: staffId, submissionId })
    });
    expect(response.status).toBe(303);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"], { area: "staff" });
    const log = fake.calls.find((call) => call.table === "staff_document_file_events");
    expect(log?.args[0]).toMatchObject({ action: "submission_viewed", submission_id: submissionId, actor_user_id: "user-1" });
    expect(fake.storageCalls).toEqual([{ op: "sign", args: [submissionPath, 60] }]);
  });
});
