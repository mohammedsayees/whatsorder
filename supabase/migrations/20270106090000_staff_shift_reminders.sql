-- Staff shift reminders: a WhatsApp message to each rostered person N minutes
-- before each of their shifts (published weeks only).
--
--   * shift_reminders_enabled / shift_reminder_minutes: set by owners and
--     managers on the duty roster page. Off by default.
--   * staff_shift_reminders: one row per person per shift start once
--     reminded, so the 5-minute check (triggered by the WhatsApp Web
--     connector) never repeats a reminder. Service-role only (no policies,
--     no JWT grants).

alter table public.staff_attendance_settings
  add column if not exists shift_reminders_enabled boolean not null default false,
  add column if not exists shift_reminder_minutes integer not null default 15
    check (shift_reminder_minutes between 5 and 240);

create table if not exists public.staff_shift_reminders (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  shift_start timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (restaurant_id, staff_id, shift_start),
  constraint staff_shift_reminders_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

create index if not exists idx_staff_shift_reminders_shift_start
on public.staff_shift_reminders(shift_start);

alter table public.staff_shift_reminders enable row level security;

revoke all on table public.staff_shift_reminders from public, anon, authenticated;
grant all on table public.staff_shift_reminders to service_role;

comment on table public.staff_shift_reminders is
  'Dedupe log for "your shift starts soon" staff reminders (one per person per shift). Service-role only.';

do $staff_shift_reminders_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public' and tablename = 'staff_shift_reminders';
  if offending > 0 then
    raise exception 'staff_shift_reminders must have no policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'staff_shift_reminders'
    and grantee in ('anon', 'authenticated', 'PUBLIC');
  if offending > 0 then
    raise exception 'staff_shift_reminders must not be granted to anon/authenticated (found %)', offending;
  end if;
end
$staff_shift_reminders_security_check$;
