import config from "../../../../../vercel.json";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runDailySummary = vi.fn(async () => ({ processed: 1 }));
const runStaffSummaries = vi.fn(async () => undefined);
const deleteOldStaffAlerts = vi.fn(async () => 0);

vi.mock("@/lib/daily-summary/run", () => ({ runDailySummary }));
vi.mock("@/lib/staff-summary", () => ({ runStaffSummaries }));
vi.mock("@/lib/staff-team-alerts-data", () => ({ deleteOldStaffAlerts }));

const { GET } = await import("./route");

function call(query = "") {
  return GET(
    new Request(`https://example.test/api/cron/daily-summary${query}`, {
      headers: { authorization: "Bearer secret" }
    })
  );
}

describe("daily-summary cron jobs", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "secret");
    runDailySummary.mockClear();
    runStaffSummaries.mockClear();
    deleteOldStaffAlerts.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("runs only the Daily Coach for job=coach (12:00 GST)", async () => {
    const response = await call("?job=coach&pass=2");
    expect(response.status).toBe(200);
    expect(runDailySummary).toHaveBeenCalledTimes(1);
    expect(runStaffSummaries).not.toHaveBeenCalled();
    expect(deleteOldStaffAlerts).not.toHaveBeenCalled();
  });

  it("runs only the staff attendance summary for job=staff (07:00 GST)", async () => {
    const response = await call("?job=staff");
    expect(response.status).toBe(200);
    expect(runStaffSummaries).toHaveBeenCalledTimes(1);
    expect(deleteOldStaffAlerts).toHaveBeenCalledTimes(1);
    expect(runDailySummary).not.toHaveBeenCalled();
  });

  it("still answers ok when the alert clean-up fails", async () => {
    deleteOldStaffAlerts.mockRejectedValueOnce(new Error("down"));
    const response = await call("?job=staff");
    expect(response.status).toBe(200);
  });

  it("runs three Staff passes without running Daily Coach", async () => {
    const jobs = config.crons.filter(job => job.path.startsWith("/api/cron/daily-summary?job=staff"));
    expect(jobs.map(job => job.schedule)).toEqual(["0 3 * * *", "20 3 * * *", "40 3 * * *"]);
    for (const job of jobs) await call(job.path.slice(job.path.indexOf("?")));
    expect(runStaffSummaries).toHaveBeenCalledTimes(3);
    expect(runDailySummary).not.toHaveBeenCalled();
  });

  it("runs both without a job parameter", async () => {
    await call();
    expect(runDailySummary).toHaveBeenCalledTimes(1);
    expect(runStaffSummaries).toHaveBeenCalledTimes(1);
  });

  it("rejects a request without the cron secret", async () => {
    const response = await GET(new Request("https://example.test/api/cron/daily-summary?job=coach"));
    expect(response.status).toBe(401);
    expect(runDailySummary).not.toHaveBeenCalled();
  });
});
