-- Staff attendance: optional WhatsApp group post for every clock-in/out.
-- Off by default. Only the owner's alert group receives these posts (not the
-- alert numbers); a late clock-in posts the late alert instead.
-- Owner-set through service-role server actions; no policy or grant changes.

alter table public.staff_attendance_settings
  add column if not exists clock_punch_alerts_enabled boolean not null default false;

comment on column public.staff_attendance_settings.clock_punch_alerts_enabled is
  'Post every staff clock-in and clock-out to the alert WhatsApp group.';

do $staff_punch_alerts_check$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'staff_attendance_settings'
      and column_name = 'clock_punch_alerts_enabled'
  ) then
    raise exception 'clock_punch_alerts_enabled was not added';
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'staff_attendance_settings' and cmd <> 'SELECT'
  ) then
    raise exception 'staff_attendance_settings must not have write policies';
  end if;
end
$staff_punch_alerts_check$;
