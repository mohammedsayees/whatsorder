import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  join(process.cwd(), "supabase/migrations/20261225090000_staff_management_phase1.sql"),
  "utf8"
).toLowerCase();

function policyBody(name: string) {
  const start = migration.indexOf(`create policy ${name}`);
  expect(start).toBeGreaterThan(-1);
  return migration.slice(start, migration.indexOf(";", start));
}

describe("staff management migration", () => {
  it("scopes every table to a restaurant with tenant-consistent foreign keys", () => {
    for (const table of ["staff_members", "staff_documents", "staff_compensation", "staff_portal_links"]) {
      const start = migration.indexOf(`create table if not exists public.${table}`);
      const body = migration.slice(start, migration.indexOf(");\n", start));
      expect(body).toContain("restaurant_id uuid not null references public.restaurants(id)");
    }
    expect(migration.match(/references public\.staff_members\(id, restaurant_id\)/g)).toHaveLength(3);
    expect(migration).toContain("references public.delivery_riders(id, restaurant_id)");
  });

  it("never grants anon/authenticated writes", () => {
    expect(migration).not.toMatch(/for\s+(insert|update|delete|all)\s+to\s+(authenticated|anon)/);
    expect(migration).not.toMatch(/grant\s+(all|insert|update|delete)[^;]*to\s+(authenticated|anon)/);
    expect(migration).toContain("raise exception 'staff tables must not have write policies");
  });

  it("limits salaries to owners and keeps managers and super admins out", () => {
    const policy = policyBody("staff_compensation_owner_read");
    expect(policy).toContain("array['restaurant_admin', 'owner']");
    expect(policy).not.toContain("manager");
    expect(policy).not.toContain("is_super_admin");
  });

  it("keeps profiles and documents away from the staff dashboard role", () => {
    for (const name of ["staff_members_management_read", "staff_documents_management_read"]) {
      const policy = policyBody(name);
      expect(policy).toContain("array['restaurant_admin', 'owner', 'manager']");
      expect(policy).not.toContain("'staff'");
    }
  });

  it("stores the private link only as hashes and exposes it to no JWT", () => {
    expect(migration).toContain("token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$')");
    expect(migration).not.toMatch(/create policy \w+\s+on public\.staff_portal_links/);
    const grantSelect = migration.slice(migration.indexOf("grant select on table"));
    expect(grantSelect.slice(0, grantSelect.indexOf(";"))).not.toContain("staff_portal_links");
  });
});

describe("staff roster migration", () => {
  const roster = readFileSync(
    join(process.cwd(), "supabase/migrations/20261226090000_staff_roster.sql"),
    "utf8"
  ).toLowerCase();

  it("keeps roster tables tenant-scoped with service-role-only writes", () => {
    expect(roster).toContain("references public.staff_members(id, restaurant_id)");
    expect(roster).toContain("references public.staff_shift_templates(id, restaurant_id)");
    expect(roster).not.toMatch(/for\s+(insert|update|delete|all)\s+to\s+(authenticated|anon)/);
    expect(roster).not.toMatch(/grant\s+(all|insert|update|delete)[^;]*to\s+(authenticated|anon)/);
    expect(roster.match(/array\['restaurant_admin', 'owner', 'manager'\]/g)).toHaveLength(3);
    expect(roster).toContain("raise exception 'roster tables must not have write policies");
  });

  it("allows one day off per person per date and only Monday week starts", () => {
    expect(roster).toContain("where entry_kind = 'day_off'");
    expect(roster).toContain("check (extract(isodow from week_start) = 1)");
  });
});

describe("staff attendance migration", () => {
  const attendance = readFileSync(
    join(process.cwd(), "supabase/migrations/20261227090000_staff_attendance.sql"),
    "utf8"
  ).toLowerCase();

  it("keeps attendance tenant-scoped with service-role-only writes", () => {
    expect(attendance.match(/references public\.staff_members\(id, restaurant_id\)/g)).toHaveLength(2);
    expect(attendance).not.toMatch(/for\s+(insert|update|delete|all)\s+to\s+(authenticated|anon)/);
    expect(attendance).not.toMatch(/grant\s+(all|insert|update|delete)[^;]*to\s+(authenticated|anon)/);
    expect(attendance.match(/array\['restaurant_admin', 'owner', 'manager'\]/g)).toHaveLength(3);
    expect(attendance).toContain("raise exception 'attendance tables must not have write policies");
  });

  it("allows only one open session per person and requires a reason for corrections", () => {
    expect(attendance).toContain("staff_attendance_sessions_one_open");
    expect(attendance).toContain("where clock_out_at is null");
    expect(attendance).toContain("reason text not null check (char_length(trim(reason)) between 1 and 300)");
  });
});

describe("staff leave migration", () => {
  const leave = readFileSync(
    join(process.cwd(), "supabase/migrations/20261228090000_staff_leave.sql"),
    "utf8"
  ).toLowerCase();

  it("keeps leave tenant-scoped with service-role-only writes", () => {
    expect(leave.match(/references public\.staff_members\(id, restaurant_id\)/g)).toHaveLength(2);
    expect(leave).not.toMatch(/for\s+(insert|update|delete|all)\s+to\s+(authenticated|anon)/);
    expect(leave).not.toMatch(/grant\s+(all|insert|update|delete)[^;]*to\s+(authenticated|anon)/);
    expect(leave.match(/array\['restaurant_admin', 'owner', 'manager'\]/g)).toHaveLength(2);
    expect(leave).toContain("raise exception 'leave tables must not have write policies");
  });

  it("requires a decision time for decided requests and a reason for adjustments", () => {
    expect(leave).toContain("staff_leave_requests_decided");
    expect(leave).toContain("check (end_date >= start_date");
    expect(leave).toContain("reason text not null check (char_length(trim(reason)) between 1 and 300)");
  });
});

describe("staff payroll migration", () => {
  const payroll = readFileSync(
    join(process.cwd(), "supabase/migrations/20261229090000_staff_payroll.sql"),
    "utf8"
  ).toLowerCase();

  it("keeps payroll owner-only with service-role-only writes", () => {
    expect(payroll.match(/array\['restaurant_admin', 'owner'\]\)/g)).toHaveLength(2);
    expect(payroll).not.toContain("'manager'");
    expect(payroll).not.toMatch(/using \([^;]*is_super_admin/);
    expect(payroll).not.toMatch(/for\s+(insert|update|delete|all)\s+to\s+(authenticated|anon)/);
    expect(payroll).not.toMatch(/grant\s+(all|insert|update|delete)[^;]*to\s+(authenticated|anon)/);
    expect(payroll).toContain("raise exception 'payroll must stay owner-only");
  });

  it("keeps payslips tenant-consistent and their totals balanced", () => {
    expect(payroll).toContain("references public.staff_payroll_runs(id, restaurant_id)");
    expect(payroll).toContain("references public.staff_members(id, restaurant_id)");
    expect(payroll).toContain("check (gross_fils - deductions_fils = net_fils)");
    expect(payroll).toContain("unique (restaurant_id, period_month)");
  });
});

describe("staff late rules migration", () => {
  const late = readFileSync(
    join(process.cwd(), "supabase/migrations/20261230090000_staff_late_rules.sql"),
    "utf8"
  ).toLowerCase();

  it("only adds bounded columns, with the deduction off by default and no policy or grant changes", () => {
    expect(late).toContain("alter table public.staff_attendance_settings");
    expect(late).toContain("late_deduction_enabled boolean not null default false");
    expect(late).toContain("check (cardinality(late_alert_phones) <= 3)");
    expect(late).not.toMatch(/create policy|grant |revoke /);
  });
});
