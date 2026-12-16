import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/super-admin-auth", () => ({ requireRestaurantRole: vi.fn() }));

import { deleteChecklistAction, saveChecklistAction, saveChecklistAlertsAction } from "./actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const checklistId = "73000000-0000-4000-8000-000000000001";
const templateId = "53000000-0000-4000-8000-000000000001";

type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };

function fakeAdmin(results: Record<string, { data?: unknown; error?: unknown; count?: number }> = {}) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const result = () => results[`${table}.${call.op}`] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    for (const op of ["insert", "update", "upsert", "delete"]) {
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
    builder.single = () => Promise.resolve(result());
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return builder;
  });
  return { admin: { from }, calls };
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireRestaurantRole).mockResolvedValue({ restaurantId, userId: "user-1", role: "manager" } as never);
});

describe("saveChecklistAction", () => {
  it("adds a checklist with its duties, scoped to the restaurant", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_checklists.select": { data: null, count: 0 },
      "staff_checklists.insert": { data: { id: checklistId } },
      "staff_checklist_items.select": { data: [] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await saveChecklistAction(
      {},
      form({
        name: " Closing ",
        moment: "clock_out",
        items: "- Gas valve off\nFloor mopped\n",
        active: "on",
        restaurant_id: "other"
      })
    );

    expect(result.success).toContain("Checklist added");
    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner", "manager"], { area: "staff" });
    expect(calls.find((call) => call.table === "staff_checklists" && call.op === "insert")?.args[0]).toEqual({
      restaurant_id: restaurantId,
      name: "Closing",
      moment: "clock_out",
      shift_template_id: null,
      active: true,
      created_by_user_id: "user-1"
    });
    expect(calls.find((call) => call.table === "staff_checklist_items" && call.op === "insert")?.args[0]).toEqual([
      { restaurant_id: restaurantId, checklist_id: checklistId, label: "Gas valve off", sort_order: 0 },
      { restaurant_id: restaurantId, checklist_id: checklistId, label: "Floor mopped", sort_order: 1 }
    ]);
  });

  it("keeps unchanged duties, removes dropped ones and adds new ones", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_checklists.update": { data: [{ id: checklistId }] },
      "staff_checklist_items.select": {
        data: [
          { id: "i1", label: "Gas valve off" },
          { id: "i2", label: "Lights off" }
        ]
      }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await saveChecklistAction(
      {},
      form({ checklist_id: checklistId, name: "Opening", moment: "clock_in", items: "Floor mopped\nGas valve off" })
    );

    expect(result).toEqual({ success: "Saved." });
    const listUpdate = calls.find((call) => call.table === "staff_checklists" && call.op === "update");
    expect(listUpdate?.args[0]).toEqual({ name: "Opening", moment: "clock_in", shift_template_id: null, active: false });
    expect(listUpdate?.filters).toEqual([
      ["id", checklistId],
      ["restaurant_id", restaurantId]
    ]);
    const removal = calls.find((call) => call.table === "staff_checklist_items" && call.op === "delete");
    expect(removal?.filters).toEqual(
      expect.arrayContaining([
        ["restaurant_id", restaurantId],
        ["checklist_id", checklistId],
        ["id", ["i2"]]
      ])
    );
    const kept = calls.find((call) => call.table === "staff_checklist_items" && call.op === "update");
    expect(kept?.args[0]).toEqual({ label: "Gas valve off", sort_order: 1 });
    expect(calls.find((call) => call.table === "staff_checklist_items" && call.op === "insert")?.args[0]).toEqual([
      { restaurant_id: restaurantId, checklist_id: checklistId, label: "Floor mopped", sort_order: 0 }
    ]);
  });

  it("only accepts this restaurant's shifts and checklists", async () => {
    const missingTemplate = fakeAdmin({ "staff_shift_templates.select": { data: null } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(missingTemplate.admin as never);
    const result = await saveChecklistAction({}, form({ name: "Closing", moment: "clock_out", items: "Gas", shift_template_id: templateId }));
    expect(result.error).toContain("shift no longer exists");
    expect(missingTemplate.calls[0].filters).toEqual([
      ["id", templateId],
      ["restaurant_id", restaurantId]
    ]);
    expect(missingTemplate.calls.some((call) => call.op !== "select")).toBe(false);

    const otherList = fakeAdmin({ "staff_checklists.update": { data: [] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(otherList.admin as never);
    expect((await saveChecklistAction({}, form({ checklist_id: checklistId, name: "Closing", moment: "clock_out", items: "Gas" }))).error).toBe(
      "That checklist no longer exists."
    );
    expect(otherList.calls.some((call) => call.table === "staff_checklist_items")).toBe(false);
  });

  it("refuses an empty list, a missing name and more than the checklist limit", async () => {
    vi.mocked(getSupabaseAdmin).mockReturnValue(fakeAdmin().admin as never);
    expect((await saveChecklistAction({}, form({ name: "Closing", items: "\n" }))).error).toContain("at least one duty");
    expect((await saveChecklistAction({}, form({ name: " ", items: "Gas" }))).error).toContain("name");

    vi.mocked(getSupabaseAdmin).mockReturnValue(fakeAdmin({ "staff_checklists.select": { data: null, count: 10 } }).admin as never);
    expect((await saveChecklistAction({}, form({ name: "Closing", moment: "clock_out", items: "Gas" }))).error).toContain(
      "up to 10"
    );
    expect((await saveChecklistAction({}, form({ name: "Closing", moment: "lunch", items: "Gas" }))).error).toBe(
      "Choose start or end of shift."
    );
  });
});

describe("saveChecklistAction owners", () => {
  const ali = "63000000-0000-4000-8000-0000000000aa";
  const sara = "63000000-0000-4000-8000-0000000000bb";
  const omar = "63000000-0000-4000-8000-0000000000cc";
  function ownersForm(ownerIds: string[]) {
    const data = form({ checklist_id: checklistId, name: "Opening", moment: "clock_in", items: "Boiler on", active: "on" });
    for (const id of ownerIds) data.append("owner_ids", id);
    return data;
  }

  it("adds and removes owners, checked to be this restaurant's staff", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_checklists.update": { data: [{ id: checklistId }] },
      "staff_checklist_items.select": { data: [] },
      "staff_members.select": { data: [{ id: ali }, { id: sara }] },
      "staff_checklist_owners.select": { data: [{ staff_id: sara }, { staff_id: omar }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await saveChecklistAction({}, ownersForm([ali, sara, ali]))).success).toBe("Saved.");
    const members = calls.find((call) => call.table === "staff_members");
    expect(members?.filters).toEqual([
      ["restaurant_id", restaurantId],
      ["id", [ali, sara]]
    ]);
    const removed = calls.find((call) => call.table === "staff_checklist_owners" && call.op === "delete");
    expect(removed?.filters).toEqual([
      ["restaurant_id", restaurantId],
      ["checklist_id", checklistId],
      ["staff_id", [omar]]
    ]);
    const added = calls.find((call) => call.table === "staff_checklist_owners" && call.op === "insert");
    expect(added?.args[0]).toEqual([{ restaurant_id: restaurantId, checklist_id: checklistId, staff_id: ali }]);
  });

  it("refuses people from another restaurant and bad ids", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.select": { data: [{ id: ali }] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await saveChecklistAction({}, ownersForm([ali, sara]))).error).toContain("no longer on staff");
    expect((await saveChecklistAction({}, ownersForm(["nope"]))).error).toBeDefined();
    expect(calls.some((call) => call.op !== "select")).toBe(false);
  });
});

describe("deleteChecklistAction and saveChecklistAlertsAction", () => {
  it("deletes only this restaurant's checklist", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(await deleteChecklistAction({}, form({ checklist_id: checklistId }))).toEqual({ success: "Checklist deleted." });
    expect(calls[0]).toMatchObject({
      table: "staff_checklists",
      op: "delete",
      filters: [
        ["id", checklistId],
        ["restaurant_id", restaurantId]
      ]
    });
  });

  it("saves the alert switch on the restaurant's attendance settings", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(await saveChecklistAlertsAction({}, form({ checklist_alerts_enabled: "on" }))).toEqual({ success: "Saved." });
    expect(calls[0].args[0]).toMatchObject({
      restaurant_id: restaurantId,
      checklist_alerts_enabled: true,
      checklist_owner_alerts_enabled: false
    });
    expect(calls[0].args[1]).toEqual({ onConflict: "restaurant_id" });
  });
});
