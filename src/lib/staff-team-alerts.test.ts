import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  STAFF_ALERT_ADMIN_PATHS,
  STAFF_ALERT_KINDS,
  STAFF_ALERT_KIND_LABELS,
  isTeamAlertRole,
  roleSeesAudience,
  staffAlertNeedsRetry,
  staffAlertPushes,
  strongestTeamRole,
  teamAlertPushBody,
  whatsappStatusFor
} from "@/lib/staff-team-alerts";

describe("team alert roles", () => {
  it("gives team alerts to owners and managers only", () => {
    for (const role of ["restaurant_admin", "owner", "manager"]) expect(isTeamAlertRole(role)).toBe(true);
    for (const role of ["staff", "super_admin", "", null, undefined]) expect(isTeamAlertRole(role)).toBe(false);
  });

  it("keeps salary alerts away from managers", () => {
    expect(roleSeesAudience("owner", "owners")).toBe(true);
    expect(roleSeesAudience("restaurant_admin", "owners")).toBe(true);
    expect(roleSeesAudience("manager", "owners")).toBe(false);
    expect(roleSeesAudience("manager", "managers")).toBe(true);
    expect(roleSeesAudience("staff", "managers")).toBe(false);
  });

  it("picks the strongest role of a login with more than one membership row", () => {
    expect(strongestTeamRole(["manager", "owner"])).toBe("owner");
    expect(strongestTeamRole(["staff", "manager"])).toBe("manager");
    expect(strongestTeamRole(["staff"])).toBeNull();
    expect(strongestTeamRole([])).toBeNull();
  });
});

describe("team alert delivery", () => {
  it("describes what WhatsApp did", () => {
    expect(whatsappStatusFor({ sent: 0, failed: 0 })).toBe("not_configured");
    expect(whatsappStatusFor({ sent: 2, failed: 0 })).toBe("sent");
    expect(whatsappStatusFor({ sent: 1, failed: 1 })).toBe("partial");
    expect(whatsappStatusFor({ sent: 0, failed: 2 })).toBe("failed");
  });

  it("retries only when nobody got the alert", () => {
    expect(staffAlertNeedsRetry({ sent: 1, failed: 0, recorded: false })).toBe(false);
    expect(staffAlertNeedsRetry({ sent: 1, failed: 1, recorded: true })).toBe(false);
    // WhatsApp failed: retry it (the staff page copy is deduped).
    expect(staffAlertNeedsRetry({ sent: 0, failed: 1, recorded: true })).toBe(true);
    // No WhatsApp set up, saved for the staff page: done.
    expect(staffAlertNeedsRetry({ sent: 0, failed: 0, recorded: true })).toBe(false);
    // Nothing reached anyone.
    expect(staffAlertNeedsRetry({ sent: 0, failed: 0, recorded: false })).toBe(true);
  });

  it("rings the phone for things that need action, not for routine punches and breaks", () => {
    for (const kind of ["late", "no_show", "leave_request", "advance_request", "clock_request"] as const) {
      expect(staffAlertPushes(kind)).toBe(true);
    }
    for (const kind of ["punch", "break", "rider_trip", "checklist_covered"] as const) {
      expect(staffAlertPushes(kind)).toBe(false);
    }
  });

  it("keeps the lock-screen text free of details", () => {
    expect(teamAlertPushBody("Chai Xpress")).toBe("Chai Xpress · Tap to open your staff page.");
  });

  it("labels every kind and links it to a dashboard page", () => {
    for (const kind of STAFF_ALERT_KINDS) {
      expect(STAFF_ALERT_KIND_LABELS[kind]).toBeTruthy();
      expect(STAFF_ALERT_ADMIN_PATHS[kind]).toMatch(/^\/admin\/staff\//);
    }
  });
});

describe("staff team alerts migration", () => {
  const migration = readFileSync(
    join(process.cwd(), "supabase/migrations/20270114090000_staff_team_alerts.sql"),
    "utf8"
  ).toLowerCase();

  it("allows exactly the kinds the app sends (latest constraint), growing from phase 1", () => {
    const kindsIn = (sql: string, marker: string) => {
      const start = sql.indexOf(marker);
      expect(start).toBeGreaterThan(-1);
      const list = sql.slice(start, sql.indexOf("))", start));
      return [...list.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
    };
    const read = (file: string) => readFileSync(join(process.cwd(), "supabase/migrations", file), "utf8").toLowerCase();
    const marker = "add constraint staff_alerts_kind_check check (kind in (";
    const phase2 = kindsIn(read("20270115090000_staff_decisions_from_staff_page.sql"), marker);
    const phase3Sql = read("20270116090000_staff_page_pin_and_advances.sql");
    expect(phase3Sql).toContain("drop constraint if exists staff_alerts_kind_check");
    const phase3 = kindsIn(phase3Sql, marker);
    const latestSql = read("20270124090000_staff_document_submissions.sql");
    expect(latestSql).toContain("drop constraint if exists staff_alerts_kind_check");
    const latest = kindsIn(latestSql, marker);
    expect([...latest].sort()).toEqual([...STAFF_ALERT_KINDS].sort());
    for (const kind of [...kindsIn(migration, "kind text not null check (kind in ("), ...phase2, ...phase3]) {
      expect(latest).toContain(kind);
    }
  });

  it("keeps both tables tenant-scoped and service-role only", () => {
    for (const table of ["staff_alerts", "staff_alert_reads"]) {
      const start = migration.indexOf(`create table if not exists public.${table}`);
      const body = migration.slice(start, migration.indexOf(");\n", start));
      expect(body).toContain("restaurant_id uuid not null references public.restaurants(id)");
      expect(body).toContain("references public.staff_members(id, restaurant_id)");
      expect(migration).toContain(`alter table public.${table} enable row level security;`);
      expect(migration).toContain(`revoke all on table public.${table} from public, anon, authenticated;`);
    }
    expect(migration).not.toMatch(/create policy/);
    expect(migration).not.toMatch(/grant [^;]* to (anon|authenticated)/);
    expect(migration).toContain("raise exception 'staff alert tables must have no policies");
  });

  it("links a dashboard login to at most one staff profile per restaurant", () => {
    expect(migration).toContain("on public.staff_members (restaurant_id, user_id)");
    expect(migration).toContain("where user_id is not null");
  });

  it("dedupes retried alerts per restaurant", () => {
    expect(migration).toContain("on public.staff_alerts (restaurant_id, dedupe_key)");
  });
});

describe("staff page PIN migration", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20270116090000_staff_page_pin_and_advances.sql"),
    "utf8"
  ).toLowerCase();

  it("keeps PIN hashes tenant-scoped and service-role only", () => {
    const start = sql.indexOf("create table if not exists public.staff_page_pins");
    const body = sql.slice(start, sql.indexOf(");\n", start));
    expect(body).toContain("restaurant_id uuid not null references public.restaurants(id)");
    expect(body).toContain("references public.staff_members(id, restaurant_id)");
    expect(body).toContain("pin_hash text not null");
    expect(sql).toContain("alter table public.staff_page_pins enable row level security;");
    expect(sql).toContain("revoke all on table public.staff_page_pins from public, anon, authenticated;");
    expect(sql).not.toMatch(/create policy/);
    expect(sql).not.toMatch(/grant [^;]* to (anon|authenticated)/);
  });

  it("records where advances were decided and feedback was replied to", () => {
    expect(sql).toContain("alter table public.staff_salary_advances");
    expect(sql).toContain("decided_via");
    expect(sql).toContain("alter table public.staff_feedback");
    expect(sql).toContain("replied_via");
  });
});
