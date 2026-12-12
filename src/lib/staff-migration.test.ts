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

describe("staff alert group and no-show migration", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20261231090000_staff_alert_group_no_show.sql"),
    "utf8"
  ).toLowerCase();

  it("accepts only WhatsApp group ids and bounded no-show minutes", () => {
    expect(sql).toContain("late_alert_group_jid ~ '^[0-9]{5,30}(-[0-9]{1,20})?@g\\.us$'");
    expect(sql).toContain("check (no_show_alert_minutes between 5 and 240)");
  });

  it("keeps the no-show log tenant-consistent and service-role only", () => {
    expect(sql).toContain("primary key (restaurant_id, staff_id, work_date)");
    expect(sql).toContain("references public.staff_members(id, restaurant_id)");
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("revoke all on table public.staff_no_show_alerts from public, anon, authenticated");
    expect(sql).not.toMatch(/create policy/);
    expect(sql).toContain("raise exception 'staff_no_show_alerts must have no policies");
  });
});

describe("staff salary advances migration", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20270101090000_staff_salary_advances.sql"),
    "utf8"
  ).toLowerCase();

  it("keeps advances owner-only with service-role-only writes", () => {
    expect(sql).toContain("array['restaurant_admin', 'owner']");
    expect(sql).not.toMatch(/for\s+(insert|update|delete|all)\s+to\s+(authenticated|anon)/);
    expect(sql).not.toMatch(/grant\s+(all|insert|update|delete)[^;]*to\s+(authenticated|anon)/);
    expect(sql).toContain("raise exception 'advances must stay owner-only");
  });

  it("is tenant-consistent and links till payouts to the same restaurant", () => {
    expect(sql.match(/references public\.staff_members\(id, restaurant_id\)/g)).toHaveLength(2);
    expect(sql).toContain("references public.shift_cash_paid_outs(id, restaurant_id)");
    expect(sql).toContain("references public.staff_payroll_runs(id, restaurant_id)");
    expect(sql).toContain("where status = 'requested'");
    expect(sql).toContain("on public.staff_advance_repayments(run_id, staff_id)\nwhere source = 'payroll'");
  });

  it("keeps the pay-out function service-role only", () => {
    expect(sql).toContain("revoke all on function public.pay_staff_salary_advance");
    expect(sql).toContain("to service_role;");
    expect(sql).toContain("pay_staff_salary_advance must be service-role only");
  });
});

describe("staff advance limit migration", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20270102090000_staff_advance_limit.sql"),
    "utf8"
  ).toLowerCase();

  it("adds a bounded, nullable limit defaulting to 50% without touching policies or grants", () => {
    expect(sql).toContain("add column if not exists advance_limit_percent integer default 50");
    expect(sql).toContain("advance_limit_percent between 5 and 100");
    expect(sql).not.toMatch(/create policy|^\s*grant /m);
    expect(sql).toContain("raise exception 'staff_attendance_settings must not have write policies'");
  });
});

describe("staff clock location rule migration", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20270103090000_staff_clock_location_rule.sql"),
    "utf8"
  ).toLowerCase();

  it("defaults to flag-only and keeps requests tenant-consistent with one pending per person", () => {
    expect(sql).toContain("add column if not exists clock_location_mode text not null default 'flag'");
    expect(sql).toContain("references public.staff_members(id, restaurant_id)");
    expect(sql).toContain("on public.staff_clock_requests(restaurant_id, staff_id)\nwhere status = 'pending'");
  });

  it("is management-read, service-role-write", () => {
    expect(sql).toContain("array['restaurant_admin', 'owner', 'manager']");
    expect(sql).not.toMatch(/for\s+(insert|update|delete|all)\s+to\s+(authenticated|anon)/);
    expect(sql).not.toMatch(/grant\s+(all|insert|update|delete)[^;]*to\s+(authenticated|anon)/);
    expect(sql).toContain("revoke all on table public.staff_clock_requests from public, anon, authenticated");
  });
});

describe("staff punch alerts migration", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/20270104090000_staff_punch_alerts.sql"), "utf8").toLowerCase();

  it("adds an off-by-default setting without policy or grant changes", () => {
    expect(sql).toContain("add column if not exists clock_punch_alerts_enabled boolean not null default false");
    expect(sql).not.toMatch(/create policy|^\s*grant /m);
  });
});

describe("staff closing checklists migration", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20270109090000_staff_closing_checklists.sql"),
    "utf8"
  ).toLowerCase();
  const tables = ["staff_checklists", "staff_checklist_items", "staff_checklist_runs", "staff_checklist_ticks"];

  it("scopes every table to a restaurant with tenant-consistent foreign keys", () => {
    for (const table of tables) {
      const start = sql.indexOf(`create table if not exists public.${table}`);
      expect(start).toBeGreaterThan(-1);
      const body = sql.slice(start, sql.indexOf(");\n", start));
      expect(body).toContain("restaurant_id uuid not null references public.restaurants(id)");
    }
    expect(sql).toContain("references public.staff_shift_templates(id, restaurant_id)");
    expect(sql).toContain("references public.staff_members(id, restaurant_id)");
    expect(sql).toContain("references public.staff_attendance_sessions(id, restaurant_id)");
    expect(sql).toContain("references public.staff_checklists(id, restaurant_id)");
    expect(sql).toContain("references public.staff_checklist_runs(id, restaurant_id)");
    expect(sql).toContain("references public.staff_checklist_items(id, restaurant_id)");
  });

  it("keeps writes service-role only and reads to management", () => {
    expect(sql).not.toMatch(/for\s+(insert|update|delete|all)\s+to\s+(authenticated|anon)/);
    expect(sql).not.toMatch(/grant\s+(all|insert|update|delete)[^;]*to\s+(authenticated|anon)/);
    expect(sql.match(/array\['restaurant_admin', 'owner', 'manager'\]/g)).toHaveLength(4);
    expect(sql).not.toMatch(/array\[[^\]]*'staff'/);
    expect(sql).toContain("raise exception 'checklist tables must not have write policies");
  });

  it("keeps one run per session and checklist, and a complete snapshot once closed", () => {
    expect(sql).toContain("unique (session_id, checklist_id)");
    expect(sql).toContain("unique (run_id, item_id)");
    expect(sql).toContain("done_count <= item_count");
  });
});

describe("staff opening checklists migration", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20270110090000_staff_opening_checklists.sql"),
    "utf8"
  ).toLowerCase();

  it("allows opening lists and records completion only for fully done, closed runs", () => {
    expect(sql).toContain("check (moment in ('clock_in', 'clock_out'))");
    expect(sql).toContain("completed_at is null or (closed_at is not null and item_count > 0 and done_count = item_count)");
  });

  it("changes no policy or grant", () => {
    expect(sql).not.toMatch(/^\s*(create policy|grant|revoke)\b/m);
    expect(sql).toContain("raise exception 'checklist tables must not have write policies'");
  });
});

describe("staff checklist owners migration", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20270111090000_staff_checklist_owners.sql"),
    "utf8"
  ).toLowerCase();

  it("ties owners and covers to the restaurant with tenant-consistent keys", () => {
    for (const table of ["staff_checklist_owners", "staff_checklist_covers"]) {
      const start = sql.indexOf(`create table if not exists public.${table}`);
      expect(start).toBeGreaterThan(-1);
      const body = sql.slice(start, sql.indexOf(");\n", start));
      expect(body).toContain("restaurant_id uuid not null references public.restaurants(id)");
      expect(body).toContain("references public.staff_checklists(id, restaurant_id)");
      expect(body).toContain("references public.staff_members(id, restaurant_id)");
    }
    expect(sql).toContain("unique (checklist_id, work_date)");
    expect(sql).toContain("covered_by_staff_id is null or covered_at is not null");
  });

  it("keeps writes service-role only and reads to management", () => {
    expect(sql).not.toMatch(/for\s+(insert|update|delete|all)\s+to\s+(authenticated|anon)/);
    expect(sql).not.toMatch(/grant\s+(all|insert|update|delete)[^;]*to\s+(authenticated|anon)/);
    expect(sql.match(/array\['restaurant_admin', 'owner', 'manager'\]/g)).toHaveLength(2);
    expect(sql).not.toMatch(/array\[[^\]]*'staff'/);
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("raise exception 'checklist tables must not have write policies");
    expect(sql).toContain("raise exception 'checklist tables must not grant writes to anon/authenticated");
  });

  it("adds the covering flag and the owner alert switch, on by default", () => {
    expect(sql).toContain("add column if not exists covering boolean not null default false");
    expect(sql).toContain("add column if not exists checklist_owner_alerts_enabled boolean not null default true");
  });
});
