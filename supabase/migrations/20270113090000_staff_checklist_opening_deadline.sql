-- Staff management: a deadline for start-of-shift checklists.
--
--   * staff_attendance_settings.checklist_opening_deadline_minutes: how long
--     after clocking in a start-of-shift list should be done. When it isn't,
--     the alert group and numbers are told once per list and shift (by the
--     periodic staff check). Null switches the alert off; 45 by default.
--   * staff_checklist_runs.overdue_alerted_at: when that alert was claimed
--     for the run, so overlapping checks never post twice.
--
-- No new tables or policies: the checklist tables keep service-role-only
-- writes and management-only reads.

alter table public.staff_attendance_settings
  add column if not exists checklist_opening_deadline_minutes smallint default 45;

alter table public.staff_attendance_settings
  drop constraint if exists staff_attendance_settings_opening_deadline_range;
alter table public.staff_attendance_settings
  add constraint staff_attendance_settings_opening_deadline_range
  check (checklist_opening_deadline_minutes is null or checklist_opening_deadline_minutes between 10 and 240);

alter table public.staff_checklist_runs
  add column if not exists overdue_alerted_at timestamptz;

comment on column public.staff_attendance_settings.checklist_opening_deadline_minutes is
  'Minutes after clock-in by which start-of-shift lists should be done; null = no alert.';
comment on column public.staff_checklist_runs.overdue_alerted_at is
  'When the "start-of-shift list not done in time" alert was sent for this run.';

do $staff_checklist_deadline_security_check$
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
end
$staff_checklist_deadline_security_check$;
