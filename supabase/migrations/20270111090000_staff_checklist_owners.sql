-- Staff management: checklist owners and cover.
--
--   * staff_checklist_owners: the people a checklist belongs to. A list with
--     owners shows only to them (still subject to its shift). A list with no
--     owners shows to everyone, as before.
--   * staff_checklist_covers: one row per checklist and work date once none of
--     its owners is working (on leave, day off, not on that shift, or not
--     clocked in after the no-show grace). Records when the alert group was
--     told and reminded, and who on the shift took the list for the day
--     ("I'll do it today" on the staff link). absent_note keeps who was off
--     and why, for the results.
--   * staff_checklist_runs.covering: the run belongs to someone covering for
--     the owners that day.
--   * staff_attendance_settings.checklist_owner_alerts_enabled: post to the
--     alert group when a list has no owner on shift (on by default; only
--     lists with owners can trigger it).
--
-- Same security model as the other checklist tables: tenant-consistent
-- foreign keys, service-role-only writes, management-only reads.

create table if not exists public.staff_checklist_owners (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  checklist_id uuid not null,
  staff_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (checklist_id, staff_id),
  constraint staff_checklist_owners_checklist_tenant_fk
    foreign key (checklist_id, restaurant_id)
    references public.staff_checklists(id, restaurant_id)
    on delete cascade,
  constraint staff_checklist_owners_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

create index if not exists idx_staff_checklist_owners_restaurant
on public.staff_checklist_owners(restaurant_id, checklist_id);

create table if not exists public.staff_checklist_covers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  checklist_id uuid not null,
  work_date date not null,
  absent_note text check (absent_note is null or char_length(absent_note) <= 300),
  covered_by_staff_id uuid,
  covered_at timestamptz,
  alerted_at timestamptz,
  reminded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_checklist_covers_one_per_day unique (checklist_id, work_date),
  constraint staff_checklist_covers_taken check (covered_by_staff_id is null or covered_at is not null),
  constraint staff_checklist_covers_reminded_after_alert check (reminded_at is null or alerted_at is not null),
  constraint staff_checklist_covers_checklist_tenant_fk
    foreign key (checklist_id, restaurant_id)
    references public.staff_checklists(id, restaurant_id)
    on delete cascade,
  constraint staff_checklist_covers_staff_tenant_fk
    foreign key (covered_by_staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete set null (covered_by_staff_id)
);

create index if not exists idx_staff_checklist_covers_day
on public.staff_checklist_covers(restaurant_id, work_date desc);

drop trigger if exists staff_checklist_covers_set_updated_at on public.staff_checklist_covers;
create trigger staff_checklist_covers_set_updated_at
before update on public.staff_checklist_covers
for each row execute function public.set_updated_at();

alter table public.staff_checklist_runs
  add column if not exists covering boolean not null default false;

alter table public.staff_attendance_settings
  add column if not exists checklist_owner_alerts_enabled boolean not null default true;

comment on column public.staff_checklist_runs.covering is
  'The person did this list for its owners, who were not working that day.';
comment on column public.staff_attendance_settings.checklist_owner_alerts_enabled is
  'Post to the alert group when a checklist has no owner working that day.';

alter table public.staff_checklist_owners enable row level security;
alter table public.staff_checklist_covers enable row level security;

drop policy if exists staff_checklist_owners_management_read on public.staff_checklist_owners;
create policy staff_checklist_owners_management_read
on public.staff_checklist_owners for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager']));

drop policy if exists staff_checklist_covers_management_read on public.staff_checklist_covers;
create policy staff_checklist_covers_management_read
on public.staff_checklist_covers for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager']));

revoke all on table public.staff_checklist_owners, public.staff_checklist_covers from public, anon, authenticated;
grant select on table public.staff_checklist_owners, public.staff_checklist_covers to authenticated;
grant all on table public.staff_checklist_owners, public.staff_checklist_covers to service_role;

comment on table public.staff_checklist_owners is
  'People a staff checklist belongs to. Service-role writes only.';
comment on table public.staff_checklist_covers is
  'Per checklist and day with no owner working: alerts sent and who covered. Service-role writes only.';

do $staff_checklist_owners_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in (
      'staff_checklists', 'staff_checklist_items', 'staff_checklist_runs', 'staff_checklist_ticks',
      'staff_checklist_owners', 'staff_checklist_covers'
    )
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'checklist tables must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('staff_checklist_owners', 'staff_checklist_covers')
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'checklist tables must not grant writes to anon/authenticated (found %)', offending;
  end if;
end
$staff_checklist_owners_security_check$;
