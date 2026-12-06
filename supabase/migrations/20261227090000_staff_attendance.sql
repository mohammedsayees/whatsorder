-- Staff management, phase 3: clock in / clock out.
--
--   * staff_attendance_settings: where the cafe is for the location check
--     (falls back to restaurants.latitude/longitude) and the allowed radius.
--   * staff_attendance_sessions: one row per clock-in, closed by a clock-out.
--     At most one open session per person (unique partial index), so a double
--     tap can never clock someone in twice. Each punch keeps the phone's
--     reported position, accuracy, distance from the cafe and a status. Punches
--     are always recorded; doubtful ones are flagged for the manager instead of
--     being rejected (indoor GPS is often off by 30-100 m).
--   * staff_attendance_corrections: append-only log of every manager change
--     (added, edited, clocked out, removed) with the reason and old/new times.
--
-- Same security model as phases 1-2: tenant-consistent foreign keys,
-- service-role-only writes (staff punch through a server action that checks
-- the private link and the phone it is locked to), management-only reads.

create table if not exists public.staff_attendance_settings (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  radius_m integer not null default 100 check (radius_m between 25 and 2000),
  updated_by_user_id uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint staff_attendance_settings_point check (
    (latitude is null and longitude is null) or (latitude is not null and longitude is not null)
  )
);

create table if not exists public.staff_attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  work_date date not null,
  clock_in_at timestamptz not null,
  clock_out_at timestamptz,
  in_source text not null check (in_source in ('staff_link', 'manager')),
  out_source text check (out_source is null or out_source in ('staff_link', 'manager')),
  in_latitude double precision check (in_latitude is null or in_latitude between -90 and 90),
  in_longitude double precision check (in_longitude is null or in_longitude between -180 and 180),
  in_accuracy_m real check (in_accuracy_m is null or in_accuracy_m >= 0),
  in_distance_m real check (in_distance_m is null or in_distance_m >= 0),
  in_location_status text check (
    in_location_status is null
    or in_location_status in ('inside', 'outside', 'low_accuracy', 'unavailable', 'not_configured')
  ),
  out_latitude double precision check (out_latitude is null or out_latitude between -90 and 90),
  out_longitude double precision check (out_longitude is null or out_longitude between -180 and 180),
  out_accuracy_m real check (out_accuracy_m is null or out_accuracy_m >= 0),
  out_distance_m real check (out_distance_m is null or out_distance_m >= 0),
  out_location_status text check (
    out_location_status is null
    or out_location_status in ('inside', 'outside', 'low_accuracy', 'unavailable', 'not_configured')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_attendance_sessions_id_restaurant_unique unique (id, restaurant_id),
  constraint staff_attendance_sessions_out_after_in check (
    clock_out_at is null or clock_out_at > clock_in_at
  ),
  constraint staff_attendance_sessions_out_source check (
    (clock_out_at is null and out_source is null) or (clock_out_at is not null and out_source is not null)
  ),
  constraint staff_attendance_sessions_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

create unique index if not exists staff_attendance_sessions_one_open
on public.staff_attendance_sessions(restaurant_id, staff_id)
where clock_out_at is null;

create index if not exists idx_staff_attendance_sessions_day
on public.staff_attendance_sessions(restaurant_id, work_date, staff_id);

create index if not exists idx_staff_attendance_sessions_staff
on public.staff_attendance_sessions(restaurant_id, staff_id, clock_in_at desc);

drop trigger if exists staff_attendance_sessions_set_updated_at on public.staff_attendance_sessions;
create trigger staff_attendance_sessions_set_updated_at
before update on public.staff_attendance_sessions
for each row execute function public.set_updated_at();

-- No foreign key to the session: the log must survive a removed session.
create table if not exists public.staff_attendance_corrections (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  session_id uuid not null,
  action text not null check (action in ('added', 'edited', 'clocked_out', 'removed')),
  old_clock_in_at timestamptz,
  old_clock_out_at timestamptz,
  new_clock_in_at timestamptz,
  new_clock_out_at timestamptz,
  reason text not null check (char_length(trim(reason)) between 1 and 300),
  corrected_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint staff_attendance_corrections_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

create index if not exists idx_staff_attendance_corrections_restaurant
on public.staff_attendance_corrections(restaurant_id, created_at desc);

create index if not exists idx_staff_attendance_corrections_session
on public.staff_attendance_corrections(restaurant_id, session_id);

alter table public.staff_attendance_settings enable row level security;
alter table public.staff_attendance_sessions enable row level security;
alter table public.staff_attendance_corrections enable row level security;

drop policy if exists staff_attendance_settings_management_read on public.staff_attendance_settings;
create policy staff_attendance_settings_management_read
on public.staff_attendance_settings for select to authenticated
using (
  public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager'])
  or public.is_super_admin()
);

drop policy if exists staff_attendance_sessions_management_read on public.staff_attendance_sessions;
create policy staff_attendance_sessions_management_read
on public.staff_attendance_sessions for select to authenticated
using (
  public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager'])
  or public.is_super_admin()
);

drop policy if exists staff_attendance_corrections_management_read on public.staff_attendance_corrections;
create policy staff_attendance_corrections_management_read
on public.staff_attendance_corrections for select to authenticated
using (
  public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager'])
  or public.is_super_admin()
);

revoke all on table
  public.staff_attendance_settings,
  public.staff_attendance_sessions,
  public.staff_attendance_corrections
from public, anon, authenticated;

grant select on table
  public.staff_attendance_settings,
  public.staff_attendance_sessions,
  public.staff_attendance_corrections
to authenticated;

grant all on table
  public.staff_attendance_settings,
  public.staff_attendance_sessions,
  public.staff_attendance_corrections
to service_role;

comment on table public.staff_attendance_settings is
  'Cafe location and radius for the staff clock-in location check.';
comment on table public.staff_attendance_sessions is
  'Staff clock-in/clock-out sessions with the reported location of each punch. One open session per person.';
comment on table public.staff_attendance_corrections is
  'Append-only log of manager changes to attendance, with reasons.';

do $staff_attendance_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_attendance_settings', 'staff_attendance_sessions', 'staff_attendance_corrections')
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'attendance tables must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('staff_attendance_settings', 'staff_attendance_sessions', 'staff_attendance_corrections')
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'attendance tables must not grant writes to anon/authenticated (found %)', offending;
  end if;
end
$staff_attendance_security_check$;
