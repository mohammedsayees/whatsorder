-- Staff management, phase 2: duty roster.
--
--   * staff_shift_templates: reusable shifts ("Morning 07:00-15:00").
--   * staff_roster_entries: what each person works on each local date. A day
--     can hold several shifts (split shifts) or one day off. Times are local
--     restaurant times; an end time earlier than the start means the shift
--     runs past midnight.
--   * staff_roster_weeks: which weeks (Monday start) have been published to
--     staff. Staff only ever see published weeks on their private page.
--   * staff_members.weekly_day_off: usual day off (ISO weekday, 1 = Monday).
--
-- Same security model as phase 1: tenant-consistent foreign keys,
-- service-role-only writes, reads for restaurant_admin/owner/manager.

alter table public.staff_members
  add column if not exists weekly_day_off smallint
    check (weekly_day_off is null or weekly_day_off between 1 and 7);

create table if not exists public.staff_shift_templates (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 40),
  start_time time not null,
  end_time time not null,
  break_minutes smallint not null default 0 check (break_minutes between 0 and 240),
  created_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint staff_shift_templates_id_restaurant_unique unique (id, restaurant_id),
  constraint staff_shift_templates_not_empty check (start_time <> end_time)
);

create index if not exists idx_staff_shift_templates_restaurant
on public.staff_shift_templates(restaurant_id, start_time);

create table if not exists public.staff_roster_entries (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  work_date date not null,
  entry_kind text not null check (entry_kind in ('shift', 'day_off')),
  start_time time,
  end_time time,
  break_minutes smallint not null default 0 check (break_minutes between 0 and 240),
  template_id uuid,
  note text check (note is null or char_length(note) <= 200),
  created_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint staff_roster_entries_kind_times check (
    (entry_kind = 'shift' and start_time is not null and end_time is not null and start_time <> end_time)
    or (entry_kind = 'day_off' and start_time is null and end_time is null and break_minutes = 0)
  ),
  constraint staff_roster_entries_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade,
  constraint staff_roster_entries_template_tenant_fk
    foreign key (template_id, restaurant_id)
    references public.staff_shift_templates(id, restaurant_id)
    on delete set null (template_id)
);

create index if not exists idx_staff_roster_entries_week
on public.staff_roster_entries(restaurant_id, work_date, staff_id);

create index if not exists idx_staff_roster_entries_staff
on public.staff_roster_entries(restaurant_id, staff_id, work_date);

create unique index if not exists staff_roster_entries_one_day_off
on public.staff_roster_entries(restaurant_id, staff_id, work_date)
where entry_kind = 'day_off';

create table if not exists public.staff_roster_weeks (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  published_at timestamptz not null default now(),
  published_by_user_id uuid references auth.users(id) on delete set null,
  changed_since_publish boolean not null default false,
  primary key (restaurant_id, week_start)
);

alter table public.staff_shift_templates enable row level security;
alter table public.staff_roster_entries enable row level security;
alter table public.staff_roster_weeks enable row level security;

drop policy if exists staff_shift_templates_management_read on public.staff_shift_templates;
create policy staff_shift_templates_management_read
on public.staff_shift_templates for select to authenticated
using (
  public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager'])
  or public.is_super_admin()
);

drop policy if exists staff_roster_entries_management_read on public.staff_roster_entries;
create policy staff_roster_entries_management_read
on public.staff_roster_entries for select to authenticated
using (
  public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager'])
  or public.is_super_admin()
);

drop policy if exists staff_roster_weeks_management_read on public.staff_roster_weeks;
create policy staff_roster_weeks_management_read
on public.staff_roster_weeks for select to authenticated
using (
  public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager'])
  or public.is_super_admin()
);

revoke all on table
  public.staff_shift_templates,
  public.staff_roster_entries,
  public.staff_roster_weeks
from public, anon, authenticated;

grant select on table
  public.staff_shift_templates,
  public.staff_roster_entries,
  public.staff_roster_weeks
to authenticated;

grant all on table
  public.staff_shift_templates,
  public.staff_roster_entries,
  public.staff_roster_weeks
to service_role;

comment on table public.staff_shift_templates is
  'Reusable shift times for the duty roster. Service-role writes only.';
comment on table public.staff_roster_entries is
  'Duty roster: shifts (split shifts allowed) and days off per staff member per local date.';
comment on table public.staff_roster_weeks is
  'Roster weeks (Monday start) published to staff. Staff see only published weeks.';

do $staff_roster_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_shift_templates', 'staff_roster_entries', 'staff_roster_weeks')
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'roster tables must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('staff_shift_templates', 'staff_roster_entries', 'staff_roster_weeks')
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'roster tables must not grant writes to anon/authenticated (found %)', offending;
  end if;
end
$staff_roster_security_check$;
