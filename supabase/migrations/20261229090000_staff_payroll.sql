-- Staff management, phase 5: simple monthly payroll and payslips.
--
--   * staff_payroll_runs: one per restaurant per month. draft -> finalized
--     (payslips visible to staff on their private link) -> paid.
--   * staff_payslips: one per person per run. A snapshot of the salary, the
--     calculated lines (pro-rating, unpaid/sick leave, hours or days worked)
--     and the owner's manual additions and deductions. Amounts in fils.
--
-- Salary data, so reads are owner-only (restaurant_admin, owner), like
-- staff_compensation; no super-admin read. Writes are service-role only. Staff
-- see their own finalized payslips through the staff-link server code.

create table if not exists public.staff_payroll_runs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  period_month date not null check (extract(day from period_month) = 1),
  status text not null default 'draft' check (status in ('draft', 'finalized', 'paid')),
  currency_code text not null default 'AED' check (currency_code ~ '^[A-Z]{3}$'),
  created_by_user_id uuid references auth.users(id) on delete set null,
  finalized_by_user_id uuid references auth.users(id) on delete set null,
  finalized_at timestamptz,
  paid_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_payroll_runs_month_unique unique (restaurant_id, period_month),
  constraint staff_payroll_runs_id_restaurant_unique unique (id, restaurant_id),
  constraint staff_payroll_runs_state check (
    (status = 'draft' and paid_on is null)
    or (status = 'finalized' and finalized_at is not null and paid_on is null)
    or (status = 'paid' and finalized_at is not null and paid_on is not null)
  )
);

drop trigger if exists staff_payroll_runs_set_updated_at on public.staff_payroll_runs;
create trigger staff_payroll_runs_set_updated_at
before update on public.staff_payroll_runs
for each row execute function public.set_updated_at();

create table if not exists public.staff_payslips (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  run_id uuid not null,
  staff_id uuid not null,
  staff_name text not null check (char_length(staff_name) between 1 and 120),
  job_title text check (job_title is null or char_length(job_title) <= 80),
  pay_basis text not null check (pay_basis in ('monthly', 'daily', 'hourly')),
  -- [{id, label, amount_fils, type: earning|deduction, source: auto|manual}]
  lines jsonb not null default '[]'::jsonb check (jsonb_typeof(lines) = 'array'),
  -- Days in month, days employed, leave and attendance counts used.
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  gross_fils bigint not null check (gross_fils >= 0),
  deductions_fils bigint not null check (deductions_fils >= 0),
  net_fils bigint not null check (net_fils >= 0),
  bank_name text check (bank_name is null or char_length(bank_name) <= 80),
  iban_last4 text check (iban_last4 is null or iban_last4 ~ '^[0-9A-Z]{4}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_payslips_totals check (gross_fils - deductions_fils = net_fils),
  constraint staff_payslips_run_staff_unique unique (run_id, staff_id),
  constraint staff_payslips_run_tenant_fk
    foreign key (run_id, restaurant_id)
    references public.staff_payroll_runs(id, restaurant_id)
    on delete cascade,
  constraint staff_payslips_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

create index if not exists idx_staff_payslips_staff
on public.staff_payslips(restaurant_id, staff_id);

drop trigger if exists staff_payslips_set_updated_at on public.staff_payslips;
create trigger staff_payslips_set_updated_at
before update on public.staff_payslips
for each row execute function public.set_updated_at();

alter table public.staff_payroll_runs enable row level security;
alter table public.staff_payslips enable row level security;

drop policy if exists staff_payroll_runs_owner_read on public.staff_payroll_runs;
create policy staff_payroll_runs_owner_read
on public.staff_payroll_runs for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner']));

drop policy if exists staff_payslips_owner_read on public.staff_payslips;
create policy staff_payslips_owner_read
on public.staff_payslips for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner']));

revoke all on table
  public.staff_payroll_runs,
  public.staff_payslips
from public, anon, authenticated;

grant select on table
  public.staff_payroll_runs,
  public.staff_payslips
to authenticated;

grant all on table
  public.staff_payroll_runs,
  public.staff_payslips
to service_role;

comment on table public.staff_payroll_runs is
  'Monthly payroll runs (draft, finalized, paid). Owner-only reads, service-role writes.';
comment on table public.staff_payslips is
  'Payslip snapshots per staff member per payroll run, amounts in fils. Owner-only reads, service-role writes.';

do $staff_payroll_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_payroll_runs', 'staff_payslips')
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'payroll tables must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('staff_payroll_runs', 'staff_payslips')
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'payroll tables must not grant writes to anon/authenticated (found %)', offending;
  end if;

  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_payroll_runs', 'staff_payslips')
    and (qual ilike '%manager%' or qual ilike '%is_super_admin%');
  if offending > 0 then
    raise exception 'payroll must stay owner-only (found % broader policies)', offending;
  end if;
end
$staff_payroll_security_check$;
