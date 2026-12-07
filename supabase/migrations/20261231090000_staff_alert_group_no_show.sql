-- Staff alerts: WhatsApp group target and "hasn't clocked in" alerts.
--
--   * late_alert_group_jid / late_alert_group_name: a WhatsApp group (that the
--     restaurant's linked WhatsApp Web number is in) that gets staff alerts,
--     as well as the up-to-3 numbers. Owner-set.
--   * no_show_alerts_enabled / no_show_alert_minutes: alert when someone's
--     first rostered shift started N minutes ago and they still haven't
--     clocked in. Checked every 5 minutes (triggered by the WhatsApp Web
--     connector, so there is no extra scheduler).
--   * staff_no_show_alerts: one row per person per day once alerted, so the
--     5-minute check never repeats an alert. Service-role only (no policies,
--     no JWT grants).

alter table public.staff_attendance_settings
  add column if not exists late_alert_group_jid text
    check (late_alert_group_jid is null or late_alert_group_jid ~ '^[0-9]{5,30}(-[0-9]{1,20})?@g\.us$'),
  add column if not exists late_alert_group_name text
    check (late_alert_group_name is null or char_length(late_alert_group_name) <= 100),
  add column if not exists no_show_alerts_enabled boolean not null default true,
  add column if not exists no_show_alert_minutes integer not null default 15
    check (no_show_alert_minutes between 5 and 240);

create table if not exists public.staff_no_show_alerts (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  work_date date not null,
  shift_start timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (restaurant_id, staff_id, work_date),
  constraint staff_no_show_alerts_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

create index if not exists idx_staff_no_show_alerts_date
on public.staff_no_show_alerts(work_date);

alter table public.staff_no_show_alerts enable row level security;

revoke all on table public.staff_no_show_alerts from public, anon, authenticated;
grant all on table public.staff_no_show_alerts to service_role;

comment on table public.staff_no_show_alerts is
  'Dedupe log for "has not clocked in" staff alerts (one per person per day). Service-role only.';

do $staff_no_show_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public' and tablename = 'staff_no_show_alerts';
  if offending > 0 then
    raise exception 'staff_no_show_alerts must have no policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'staff_no_show_alerts'
    and grantee in ('anon', 'authenticated', 'PUBLIC');
  if offending > 0 then
    raise exception 'staff_no_show_alerts must not be granted to anon/authenticated (found %)', offending;
  end if;
end
$staff_no_show_security_check$;
