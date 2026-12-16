-- Staff management: automatic clock-out for forgotten clock-outs.
--
--   * staff_attendance_sessions.out_source may now be 'auto': the shift was
--     still open N hours after the person's rostered shift ended, so the
--     periodic staff check (or a page load) closed it AT THE ROSTERED SHIFT
--     END. Managers see it marked and can Fix it if they stayed later.
--   * staff_attendance_settings.auto_clock_out_hours: N, 2..12, default 6.
--     Null switches automatic clock-out off.
--
-- No new tables or policies: sessions and settings keep service-role-only
-- writes and tenant-scoped reads.

alter table public.staff_attendance_sessions
  drop constraint if exists staff_attendance_sessions_out_source_check;
alter table public.staff_attendance_sessions
  add constraint staff_attendance_sessions_out_source_check
  check (out_source is null or out_source in ('staff_link', 'manager', 'auto'));

alter table public.staff_attendance_settings
  add column if not exists auto_clock_out_hours smallint default 6;

alter table public.staff_attendance_settings
  drop constraint if exists staff_attendance_settings_auto_clock_out_range;
alter table public.staff_attendance_settings
  add constraint staff_attendance_settings_auto_clock_out_range
  check (auto_clock_out_hours is null or auto_clock_out_hours between 2 and 12);

comment on column public.staff_attendance_settings.auto_clock_out_hours is
  'Hours after the rostered shift end before an open shift is closed automatically (at the shift end); null = off.';

do $staff_auto_clock_out_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_attendance_sessions', 'staff_attendance_settings')
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'attendance tables must not have write policies (found %)', offending;
  end if;
end
$staff_auto_clock_out_security_check$;
