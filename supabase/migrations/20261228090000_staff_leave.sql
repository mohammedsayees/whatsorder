-- Staff management, phase 4: leave.
--
--   * staff_leave_requests: leave asked for by staff (from their private
--     link) or recorded by a manager. Dates are local restaurant dates,
--     inclusive. `days` is the number of leave days counted against the
--     balance (calendar days by default; the manager can adjust it when
--     approving, e.g. to leave out a weekly day off).
--   * staff_leave_adjustments: manual changes to a leave balance (opening
--     balance when the app is first used, carry-forward, corrections).
--
-- Same security model as phases 1-3: tenant-consistent foreign keys,
-- service-role-only writes (staff request through a server action that checks
-- the private link and the phone it is locked to), management-only reads.

create table if not exists public.staff_leave_requests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  leave_type text not null check (
    leave_type in ('annual', 'sick', 'unpaid', 'emergency', 'maternity', 'parental', 'hajj', 'other')
  ),
  start_date date not null,
  end_date date not null,
  days numeric(5, 1) not null check (days > 0 and days <= 366),
  reason text check (reason is null or char_length(reason) <= 500),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  requested_via text not null check (requested_via in ('staff_link', 'manager')),
  requested_by_user_id uuid references auth.users(id) on delete set null,
  decided_by_user_id uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  decision_note text check (decision_note is null or char_length(decision_note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_leave_requests_dates check (end_date >= start_date and end_date - start_date <= 365),
  constraint staff_leave_requests_decided check (
    (status in ('approved', 'rejected') and decided_at is not null)
    or status in ('pending', 'cancelled')
  ),
  constraint staff_leave_requests_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

create index if not exists idx_staff_leave_requests_staff
on public.staff_leave_requests(restaurant_id, staff_id, start_date);

create index if not exists idx_staff_leave_requests_dates
on public.staff_leave_requests(restaurant_id, status, start_date, end_date);

drop trigger if exists staff_leave_requests_set_updated_at on public.staff_leave_requests;
create trigger staff_leave_requests_set_updated_at
before update on public.staff_leave_requests
for each row execute function public.set_updated_at();

create table if not exists public.staff_leave_adjustments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  leave_type text not null default 'annual' check (leave_type in ('annual')),
  days numeric(5, 1) not null check (days <> 0 and days between -366 and 366),
  reason text not null check (char_length(trim(reason)) between 1 and 300),
  created_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint staff_leave_adjustments_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

create index if not exists idx_staff_leave_adjustments_staff
on public.staff_leave_adjustments(restaurant_id, staff_id);

alter table public.staff_leave_requests enable row level security;
alter table public.staff_leave_adjustments enable row level security;

drop policy if exists staff_leave_requests_management_read on public.staff_leave_requests;
create policy staff_leave_requests_management_read
on public.staff_leave_requests for select to authenticated
using (
  public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager'])
  or public.is_super_admin()
);

drop policy if exists staff_leave_adjustments_management_read on public.staff_leave_adjustments;
create policy staff_leave_adjustments_management_read
on public.staff_leave_adjustments for select to authenticated
using (
  public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager'])
  or public.is_super_admin()
);

revoke all on table
  public.staff_leave_requests,
  public.staff_leave_adjustments
from public, anon, authenticated;

grant select on table
  public.staff_leave_requests,
  public.staff_leave_adjustments
to authenticated;

grant all on table
  public.staff_leave_requests,
  public.staff_leave_adjustments
to service_role;

comment on table public.staff_leave_requests is
  'Staff leave requests and manager-recorded leave, with approval status. Service-role writes only.';
comment on table public.staff_leave_adjustments is
  'Manual leave balance adjustments (opening balance, carry-forward, corrections) with reasons.';

do $staff_leave_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_leave_requests', 'staff_leave_adjustments')
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'leave tables must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('staff_leave_requests', 'staff_leave_adjustments')
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'leave tables must not grant writes to anon/authenticated (found %)', offending;
  end if;
end
$staff_leave_security_check$;
