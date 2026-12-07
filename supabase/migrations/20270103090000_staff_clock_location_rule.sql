-- Staff attendance: optionally require being at the cafe to clock in/out.
--
--   * staff_attendance_settings.clock_location_mode: 'flag' (every punch is
--     recorded, doubtful ones flagged: the original behaviour, and the
--     default) or 'require' (punches away from the cafe, or without a
--     location, are refused; the person can ask a manager instead).
--   * staff_clock_requests: those "ask a manager" requests. One waiting
--     request per person. Approving one creates (clock in) or closes (clock
--     out) the attendance session at the time the person asked, with a
--     correction logged. No foreign key to the session, like the corrections
--     log, so removing a session never removes the request history.
--
-- Same security model as attendance: tenant-consistent foreign key,
-- service-role-only writes (staff go through the private-link server action),
-- management-only reads.

alter table public.staff_attendance_settings
  add column if not exists clock_location_mode text not null default 'flag'
    check (clock_location_mode in ('flag', 'require'));

comment on column public.staff_attendance_settings.clock_location_mode is
  'flag = record every punch and flag ones away from the cafe; require = refuse them (staff ask a manager instead).';

create table if not exists public.staff_clock_requests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  intent text not null check (intent in ('in', 'out')),
  requested_at timestamptz not null default now(),
  session_id uuid,
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  accuracy_m real check (accuracy_m is null or accuracy_m >= 0),
  distance_m real check (distance_m is null or distance_m >= 0),
  location_status text not null
    check (location_status in ('inside', 'outside', 'low_accuracy', 'unavailable', 'not_configured')),
  note text check (note is null or char_length(note) <= 200),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by_user_id uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_clock_requests_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade,
  constraint staff_clock_requests_out_session check (intent = 'in' or session_id is not null),
  constraint staff_clock_requests_decided check (
    (status in ('pending', 'cancelled') and decided_at is null)
    or (status in ('approved', 'rejected') and decided_at is not null)
  )
);

create unique index if not exists staff_clock_requests_one_pending
on public.staff_clock_requests(restaurant_id, staff_id)
where status = 'pending';

create index if not exists idx_staff_clock_requests_restaurant
on public.staff_clock_requests(restaurant_id, status, requested_at desc);

drop trigger if exists staff_clock_requests_set_updated_at on public.staff_clock_requests;
create trigger staff_clock_requests_set_updated_at
before update on public.staff_clock_requests
for each row execute function public.set_updated_at();

alter table public.staff_clock_requests enable row level security;

drop policy if exists staff_clock_requests_management_read on public.staff_clock_requests;
create policy staff_clock_requests_management_read
on public.staff_clock_requests for select to authenticated
using (
  public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager'])
  or public.is_super_admin()
);

revoke all on table public.staff_clock_requests from public, anon, authenticated;
grant select on table public.staff_clock_requests to authenticated;
grant all on table public.staff_clock_requests to service_role;

comment on table public.staff_clock_requests is
  'Staff requests to be clocked in/out when the location rule blocked the punch. Management reads, service-role writes.';

do $staff_clock_requests_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_clock_requests', 'staff_attendance_settings')
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'staff_clock_requests/staff_attendance_settings must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'staff_clock_requests'
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'staff_clock_requests must not grant writes to anon/authenticated (found %)', offending;
  end if;
end
$staff_clock_requests_security_check$;
