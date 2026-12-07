-- Salary advances: the owner's limit, as a percentage of monthly salary.
-- An advance plus what the person still owes (given and approved) can't go
-- over it. Null means no limit. New and existing restaurants start at 50%.
-- Owner-set through service-role server actions; no policy or grant changes.

alter table public.staff_attendance_settings
  add column if not exists advance_limit_percent integer default 50
    check (advance_limit_percent is null or advance_limit_percent between 5 and 100);

comment on column public.staff_attendance_settings.advance_limit_percent is
  'Salary advance limit: percent of monthly salary (advance plus amount still owed). Null = no limit.';

do $staff_advance_limit_check$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'staff_attendance_settings'
      and column_name = 'advance_limit_percent'
  ) then
    raise exception 'advance_limit_percent was not added';
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'staff_attendance_settings' and cmd <> 'SELECT'
  ) then
    raise exception 'staff_attendance_settings must not have write policies';
  end if;
end
$staff_advance_limit_check$;
