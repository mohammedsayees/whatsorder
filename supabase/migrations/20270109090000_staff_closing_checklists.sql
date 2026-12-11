-- Staff management: closing checklists.
--
--   * staff_checklists: a named list of duties shown on the staff link while
--     someone is clocked in, to tick before clocking out. Optionally tied to a
--     shift template (e.g. "Closing"): then it shows only to people rostered on
--     that shift that day; with no template it shows to everyone.
--   * staff_checklist_items: the duties, in order.
--   * staff_checklist_runs: one per attendance session and checklist. Made on
--     the first tick or at clock-out. Closed at clock-out with a snapshot of
--     what was done and missed (labels, so later edits never rewrite history)
--     and the reason the person gave for anything left undone.
--   * staff_checklist_ticks: one row per ticked duty, with the time it was
--     ticked and the duty's label at that moment.
--   * staff_attendance_settings.checklist_alerts_enabled: tell the owner's
--     alert group / numbers when someone clocks out with duties not done.
--
-- A checklist never blocks a punch: clock-out always goes through.
--
-- Same security model as the other staff tables: tenant-consistent foreign
-- keys, service-role-only writes (staff tick through a server action that
-- checks the private link and the phone it is locked to), management-only
-- reads.

create table if not exists public.staff_checklists (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  moment text not null default 'clock_out' check (moment in ('clock_out')),
  shift_template_id uuid,
  active boolean not null default true,
  created_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_checklists_id_restaurant_unique unique (id, restaurant_id),
  constraint staff_checklists_template_tenant_fk
    foreign key (shift_template_id, restaurant_id)
    references public.staff_shift_templates(id, restaurant_id)
    on delete set null (shift_template_id)
);

create index if not exists idx_staff_checklists_restaurant
on public.staff_checklists(restaurant_id, created_at);

create table if not exists public.staff_checklist_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  checklist_id uuid not null,
  label text not null check (char_length(trim(label)) between 1 and 120),
  sort_order smallint not null default 0 check (sort_order between 0 and 99),
  created_at timestamptz not null default now(),
  constraint staff_checklist_items_id_restaurant_unique unique (id, restaurant_id),
  constraint staff_checklist_items_checklist_tenant_fk
    foreign key (checklist_id, restaurant_id)
    references public.staff_checklists(id, restaurant_id)
    on delete cascade
);

create index if not exists idx_staff_checklist_items_checklist
on public.staff_checklist_items(restaurant_id, checklist_id, sort_order);

create table if not exists public.staff_checklist_runs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  session_id uuid not null,
  work_date date not null,
  checklist_id uuid,
  checklist_name text not null check (char_length(trim(checklist_name)) between 1 and 60),
  item_count smallint check (item_count is null or item_count between 0 and 99),
  done_count smallint check (done_count is null or done_count between 0 and 99),
  missed_items text[],
  skip_reason text check (skip_reason is null or char_length(skip_reason) <= 200),
  closed_at timestamptz,
  closed_by text check (closed_by is null or closed_by in ('staff', 'manager')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_checklist_runs_id_restaurant_unique unique (id, restaurant_id),
  constraint staff_checklist_runs_one_per_session unique (session_id, checklist_id),
  constraint staff_checklist_runs_closed check (
    (closed_at is null and closed_by is null and item_count is null and done_count is null and missed_items is null)
    or (closed_at is not null and closed_by is not null and item_count is not null and done_count is not null
        and missed_items is not null and done_count <= item_count)
  ),
  constraint staff_checklist_runs_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade,
  constraint staff_checklist_runs_session_tenant_fk
    foreign key (session_id, restaurant_id)
    references public.staff_attendance_sessions(id, restaurant_id)
    on delete cascade,
  constraint staff_checklist_runs_checklist_tenant_fk
    foreign key (checklist_id, restaurant_id)
    references public.staff_checklists(id, restaurant_id)
    on delete set null (checklist_id)
);

create index if not exists idx_staff_checklist_runs_day
on public.staff_checklist_runs(restaurant_id, work_date desc);

drop trigger if exists staff_checklists_set_updated_at on public.staff_checklists;
create trigger staff_checklists_set_updated_at
before update on public.staff_checklists
for each row execute function public.set_updated_at();

drop trigger if exists staff_checklist_runs_set_updated_at on public.staff_checklist_runs;
create trigger staff_checklist_runs_set_updated_at
before update on public.staff_checklist_runs
for each row execute function public.set_updated_at();

create table if not exists public.staff_checklist_ticks (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  run_id uuid not null,
  item_id uuid,
  label text not null check (char_length(trim(label)) between 1 and 120),
  checked_at timestamptz not null default now(),
  constraint staff_checklist_ticks_one_per_item unique (run_id, item_id),
  constraint staff_checklist_ticks_run_tenant_fk
    foreign key (run_id, restaurant_id)
    references public.staff_checklist_runs(id, restaurant_id)
    on delete cascade,
  constraint staff_checklist_ticks_item_tenant_fk
    foreign key (item_id, restaurant_id)
    references public.staff_checklist_items(id, restaurant_id)
    on delete set null (item_id)
);

create index if not exists idx_staff_checklist_ticks_run
on public.staff_checklist_ticks(restaurant_id, run_id);

alter table public.staff_attendance_settings
  add column if not exists checklist_alerts_enabled boolean not null default false;

comment on column public.staff_attendance_settings.checklist_alerts_enabled is
  'Tell the alert group and numbers when someone clocks out with checklist duties not done.';

alter table public.staff_checklists enable row level security;
alter table public.staff_checklist_items enable row level security;
alter table public.staff_checklist_runs enable row level security;
alter table public.staff_checklist_ticks enable row level security;

drop policy if exists staff_checklists_management_read on public.staff_checklists;
create policy staff_checklists_management_read
on public.staff_checklists for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager']));

drop policy if exists staff_checklist_items_management_read on public.staff_checklist_items;
create policy staff_checklist_items_management_read
on public.staff_checklist_items for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager']));

drop policy if exists staff_checklist_runs_management_read on public.staff_checklist_runs;
create policy staff_checklist_runs_management_read
on public.staff_checklist_runs for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager']));

drop policy if exists staff_checklist_ticks_management_read on public.staff_checklist_ticks;
create policy staff_checklist_ticks_management_read
on public.staff_checklist_ticks for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager']));

revoke all on table
  public.staff_checklists,
  public.staff_checklist_items,
  public.staff_checklist_runs,
  public.staff_checklist_ticks
from public, anon, authenticated;

grant select on table
  public.staff_checklists,
  public.staff_checklist_items,
  public.staff_checklist_runs,
  public.staff_checklist_ticks
to authenticated;

grant all on table
  public.staff_checklists,
  public.staff_checklist_items,
  public.staff_checklist_runs,
  public.staff_checklist_ticks
to service_role;

comment on table public.staff_checklists is
  'Closing checklists shown on the staff link before clock-out. Service-role writes only.';
comment on table public.staff_checklist_items is
  'Duties on a staff checklist, in order. Service-role writes only.';
comment on table public.staff_checklist_runs is
  'One checklist per attendance session: what was done and missed at clock-out. Service-role writes only.';
comment on table public.staff_checklist_ticks is
  'Each ticked checklist duty with its time. Service-role writes only.';

do $staff_checklists_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_checklists', 'staff_checklist_items', 'staff_checklist_runs', 'staff_checklist_ticks')
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'checklist tables must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('staff_checklists', 'staff_checklist_items', 'staff_checklist_runs', 'staff_checklist_ticks')
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'checklist tables must not grant writes to anon/authenticated (found %)', offending;
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'staff_attendance_settings' and cmd <> 'SELECT'
  ) then
    raise exception 'staff_attendance_settings must not have write policies';
  end if;
end
$staff_checklists_security_check$;
