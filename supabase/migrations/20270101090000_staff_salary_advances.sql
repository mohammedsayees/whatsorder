-- Staff management: salary advances.
--
--   * staff_salary_advances: a request (from the staff link, or recorded by
--     the owner) -> approved by the owner -> given (paid out). Rejected and
--     cancelled requests are kept. Amounts in fils.
--   * staff_advance_repayments: what has been paid back. Payroll repayments
--     are recorded when a payroll is finalised (one row per person per run)
--     and removed if it is reopened; cash repayments and write-offs are
--     recorded by the owner with a note.
--   * Outstanding balance = advances given - repayments.
--   * pay_staff_salary_advance(): marks an approved advance as given. Cash
--     from the till records a paid-out on the open shift in the same
--     transaction, so the drawer still balances.
--
-- Salary data: reads are owner-only (restaurant_admin, owner), like payroll;
-- no manager or super-admin read. Writes are service-role only. Staff see
-- their own advances through the staff-link server code.

create table if not exists public.staff_salary_advances (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  requested_fils bigint not null check (requested_fils > 0 and requested_fils <= 10000000000),
  amount_fils bigint check (amount_fils is null or (amount_fils > 0 and amount_fils <= 10000000000)),
  reason text check (reason is null or char_length(reason) <= 300),
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'paid', 'rejected', 'cancelled')),
  requested_via text not null check (requested_via in ('staff_link', 'owner')),
  requested_by_user_id uuid references auth.users(id) on delete set null,
  decided_by_user_id uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  decision_note text check (decision_note is null or char_length(decision_note) <= 300),
  payment_method text check (payment_method is null or payment_method in ('cash_till', 'bank_transfer', 'cash_other')),
  paid_on date,
  paid_by_user_id uuid references auth.users(id) on delete set null,
  paid_at timestamptz,
  shift_paid_out_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_salary_advances_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade,
  constraint staff_salary_advances_paid_out_tenant_fk
    foreign key (shift_paid_out_id, restaurant_id)
    references public.shift_cash_paid_outs(id, restaurant_id)
    on delete restrict,
  constraint staff_salary_advances_state check (
    (status = 'requested' and amount_fils is null and decided_at is null and paid_on is null)
    or (status = 'rejected' and amount_fils is null and decided_at is not null and paid_on is null)
    or (status = 'cancelled' and paid_on is null)
    or (status = 'approved' and amount_fils is not null and decided_at is not null and paid_on is null)
    or (status = 'paid' and amount_fils is not null and decided_at is not null
        and paid_on is not null and paid_at is not null and payment_method is not null)
  ),
  constraint staff_salary_advances_till_link check (
    (payment_method = 'cash_till') = (shift_paid_out_id is not null)
    or (payment_method is null and shift_paid_out_id is null)
  )
);

-- One open request per person at a time.
create unique index if not exists idx_staff_salary_advances_one_request
on public.staff_salary_advances(restaurant_id, staff_id)
where status = 'requested';

create index if not exists idx_staff_salary_advances_staff
on public.staff_salary_advances(restaurant_id, staff_id, created_at desc);

drop trigger if exists staff_salary_advances_set_updated_at on public.staff_salary_advances;
create trigger staff_salary_advances_set_updated_at
before update on public.staff_salary_advances
for each row execute function public.set_updated_at();

create table if not exists public.staff_advance_repayments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  amount_fils bigint not null check (amount_fils > 0 and amount_fils <= 10000000000),
  source text not null check (source in ('payroll', 'cash', 'write_off')),
  run_id uuid,
  note text check (note is null or char_length(note) <= 300),
  recorded_by_user_id uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default now(),
  constraint staff_advance_repayments_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade,
  constraint staff_advance_repayments_run_tenant_fk
    foreign key (run_id, restaurant_id)
    references public.staff_payroll_runs(id, restaurant_id)
    on delete cascade,
  constraint staff_advance_repayments_source check (
    (source = 'payroll' and run_id is not null)
    or (source in ('cash', 'write_off') and run_id is null and note is not null and char_length(trim(note)) > 0)
  )
);

create unique index if not exists idx_staff_advance_repayments_run_staff
on public.staff_advance_repayments(run_id, staff_id)
where source = 'payroll';

create index if not exists idx_staff_advance_repayments_staff
on public.staff_advance_repayments(restaurant_id, staff_id, recorded_at desc);

alter table public.staff_salary_advances enable row level security;
alter table public.staff_advance_repayments enable row level security;

drop policy if exists staff_salary_advances_owner_read on public.staff_salary_advances;
create policy staff_salary_advances_owner_read
on public.staff_salary_advances for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner']));

drop policy if exists staff_advance_repayments_owner_read on public.staff_advance_repayments;
create policy staff_advance_repayments_owner_read
on public.staff_advance_repayments for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner']));

revoke all on table
  public.staff_salary_advances,
  public.staff_advance_repayments
from public, anon, authenticated;

grant select on table
  public.staff_salary_advances,
  public.staff_advance_repayments
to authenticated;

grant all on table
  public.staff_salary_advances,
  public.staff_advance_repayments
to service_role;

comment on table public.staff_salary_advances is
  'Salary advances (requested, approved, paid, rejected, cancelled), amounts in fils. Owner-only reads, service-role writes.';
comment on table public.staff_advance_repayments is
  'Salary advance repayments (payroll, cash, write-off), amounts in fils. Owner-only reads, service-role writes.';

-- Mark an approved advance as given. With cash from the till, the paid-out
-- is added to the open shift in the same transaction.
create or replace function public.pay_staff_salary_advance(
  target_restaurant_id uuid,
  target_advance_id uuid,
  requested_method text,
  requested_paid_on date,
  target_shift_id uuid,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $pay_advance$
declare
  advance_row public.staff_salary_advances%rowtype;
  staff_name text;
  paid_out_id uuid;
begin
  if requested_method not in ('cash_till', 'bank_transfer', 'cash_other') then
    raise exception 'Choose how the advance was paid';
  end if;
  if requested_paid_on is null then
    raise exception 'Choose the date the advance was paid';
  end if;

  select * into advance_row
  from public.staff_salary_advances
  where id = target_advance_id
    and restaurant_id = target_restaurant_id
  for update;
  if advance_row.id is null or advance_row.status <> 'approved' then
    raise exception 'Advance is not waiting to be paid';
  end if;

  if requested_method = 'cash_till' then
    if target_shift_id is null then
      raise exception 'Open a shift to pay from the till';
    end if;
    select full_name into staff_name
    from public.staff_members
    where id = advance_row.staff_id and restaurant_id = target_restaurant_id;
    paid_out_id := public.add_shift_cash_paid_out(
      target_restaurant_id,
      target_shift_id,
      round(advance_row.amount_fils / 100.0, 2),
      left('Salary advance: ' || coalesce(staff_name, 'staff member'), 300),
      event_actor_user_id
    );
  end if;

  update public.staff_salary_advances set
    status = 'paid',
    payment_method = requested_method,
    paid_on = requested_paid_on,
    paid_at = now(),
    paid_by_user_id = event_actor_user_id,
    shift_paid_out_id = paid_out_id
  where id = target_advance_id
    and restaurant_id = target_restaurant_id;

  return paid_out_id;
end;
$pay_advance$;

revoke all on function public.pay_staff_salary_advance(uuid, uuid, text, date, uuid, uuid)
from public, anon, authenticated;
grant execute on function public.pay_staff_salary_advance(uuid, uuid, text, date, uuid, uuid)
to service_role;

do $staff_advances_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_salary_advances', 'staff_advance_repayments')
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'advance tables must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('staff_salary_advances', 'staff_advance_repayments')
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'advance tables must not grant writes to anon/authenticated (found %)', offending;
  end if;

  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_salary_advances', 'staff_advance_repayments')
    and (qual ilike '%manager%' or qual ilike '%is_super_admin%');
  if offending > 0 then
    raise exception 'advances must stay owner-only (found % broader policies)', offending;
  end if;

  if has_function_privilege('authenticated', 'public.pay_staff_salary_advance(uuid, uuid, text, date, uuid, uuid)', 'execute')
     or has_function_privilege('anon', 'public.pay_staff_salary_advance(uuid, uuid, text, date, uuid, uuid)', 'execute') then
    raise exception 'pay_staff_salary_advance must be service-role only';
  end if;
end
$staff_advances_security_check$;
