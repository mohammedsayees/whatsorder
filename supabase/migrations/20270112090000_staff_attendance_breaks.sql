-- Staff management: breaks, errands and deliveries inside a shift.
--
--   * staff_attendance_breaks: one row per "Start break" / "Out on errand" /
--     "Out for delivery" tap on the staff link, closed by "I'm back". It sits inside an open
--     attendance session, so a break never splits the shift: worked time,
--     late rules and checklists are unchanged (breaks are paid for now).
--     At most one open break per session (unique partial index), so a double
--     tap can never start two. Clocking out (by staff or a manager) closes
--     any open break at the clock-out time (trigger below).
--     allowance_minutes is fixed when the break starts (rostered break left,
--     or the owner's default), so the over-time check needs no roster lookup.
--     overrun_alerted_at records the one "break is over time" group alert.
--   * staff_attendance_settings.break_alerts_mode: what the alert group sees
--     ('all' = every start/back plus over-time alerts, 'overrun' = only
--     over-time alerts, 'off' = nothing).
--   * staff_attendance_settings.break_allowance_minutes / errand_allowance_minutes /
--     delivery_allowance_minutes:
--     how long before an over-time alert (a rostered break length wins for
--     breaks when the person's shift has one).
--   * staff_attendance_settings.rider_trip_alerts_enabled: post "out with
--     order" / "delivered" for clocked-in staff who are also riders.
--
-- Same security model as the other attendance tables: tenant-consistent
-- foreign keys, service-role-only writes, management-only reads.

create table if not exists public.staff_attendance_breaks (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  session_id uuid not null,
  kind text not null check (kind in ('break', 'errand', 'delivery')),
  reason text check (reason is null or char_length(trim(reason)) between 1 and 120),
  allowance_minutes integer not null check (allowance_minutes between 0 and 480),
  started_at timestamptz not null,
  ended_at timestamptz,
  ended_by text check (ended_by is null or ended_by in ('staff', 'clock_out')),
  overrun_alerted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_attendance_breaks_end_after_start check (ended_at is null or ended_at >= started_at),
  constraint staff_attendance_breaks_ended_by check (
    (ended_at is null and ended_by is null) or (ended_at is not null and ended_by is not null)
  ),
  constraint staff_attendance_breaks_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade,
  constraint staff_attendance_breaks_session_tenant_fk
    foreign key (session_id, restaurant_id)
    references public.staff_attendance_sessions(id, restaurant_id)
    on delete cascade
);

create unique index if not exists staff_attendance_breaks_one_open
on public.staff_attendance_breaks(session_id)
where ended_at is null;

create index if not exists idx_staff_attendance_breaks_open
on public.staff_attendance_breaks(restaurant_id)
where ended_at is null;

create index if not exists idx_staff_attendance_breaks_session
on public.staff_attendance_breaks(restaurant_id, session_id, started_at);

drop trigger if exists staff_attendance_breaks_set_updated_at on public.staff_attendance_breaks;
create trigger staff_attendance_breaks_set_updated_at
before update on public.staff_attendance_breaks
for each row execute function public.set_updated_at();

-- Clocking out ends any open break at the clock-out time.
create or replace function public.close_staff_breaks_on_clock_out()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.clock_out_at is not null and (old.clock_out_at is null or old.clock_out_at is distinct from new.clock_out_at) then
    update public.staff_attendance_breaks
    set ended_at = greatest(started_at, new.clock_out_at),
        ended_by = 'clock_out'
    where session_id = new.id
      and restaurant_id = new.restaurant_id
      and ended_at is null;
  end if;
  return new;
end;
$$;

revoke all on function public.close_staff_breaks_on_clock_out() from public, anon, authenticated;

drop trigger if exists staff_attendance_sessions_close_breaks on public.staff_attendance_sessions;
create trigger staff_attendance_sessions_close_breaks
after update of clock_out_at on public.staff_attendance_sessions
for each row execute function public.close_staff_breaks_on_clock_out();

alter table public.staff_attendance_settings
  add column if not exists break_alerts_mode text not null default 'all'
    check (break_alerts_mode in ('off', 'overrun', 'all')),
  add column if not exists break_allowance_minutes integer not null default 15
    check (break_allowance_minutes between 5 and 120),
  add column if not exists errand_allowance_minutes integer not null default 45
    check (errand_allowance_minutes between 5 and 240),
  add column if not exists delivery_allowance_minutes integer not null default 30
    check (delivery_allowance_minutes between 5 and 240),
  add column if not exists rider_trip_alerts_enabled boolean not null default true;

comment on column public.staff_attendance_settings.break_alerts_mode is
  'Alert group posts for staff breaks/errands: all, overrun (only over-time alerts) or off.';
comment on column public.staff_attendance_settings.break_allowance_minutes is
  'Minutes a break may last before an over-time alert, when the roster has no break length.';
comment on column public.staff_attendance_settings.errand_allowance_minutes is
  'Minutes an errand may last before an over-time alert.';
comment on column public.staff_attendance_settings.delivery_allowance_minutes is
  'Minutes a staff "out for delivery" trip may last before an over-time alert.';
comment on column public.staff_attendance_settings.rider_trip_alerts_enabled is
  'Post to the alert group when a clocked-in staff member who is a rider leaves with or delivers an order.';

alter table public.staff_attendance_breaks enable row level security;

drop policy if exists staff_attendance_breaks_management_read on public.staff_attendance_breaks;
create policy staff_attendance_breaks_management_read
on public.staff_attendance_breaks for select to authenticated
using (
  public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager'])
  or public.is_super_admin()
);

revoke all on table public.staff_attendance_breaks from public, anon, authenticated;
grant select on table public.staff_attendance_breaks to authenticated;
grant all on table public.staff_attendance_breaks to service_role;

comment on table public.staff_attendance_breaks is
  'Breaks, errands and deliveries inside a staff attendance session. Service-role writes only.';

do $staff_attendance_breaks_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename = 'staff_attendance_breaks'
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'staff_attendance_breaks must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'staff_attendance_breaks'
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'staff_attendance_breaks must not grant writes to anon/authenticated (found %)', offending;
  end if;
end
$staff_attendance_breaks_security_check$;
