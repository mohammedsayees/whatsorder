-- Staff management: opening checklists.
--
--   * staff_checklists.moment may now be 'clock_in' as well as 'clock_out'.
--     An opening ('clock_in') list shows on the staff link right after
--     clocking in (start-of-shift duties: lights on, fridge temperatures
--     checked, float counted); a closing ('clock_out') list is for the end
--     of the shift. Both stay visible while clocked in and are recorded at
--     clock-out, exactly like before.
--   * staff_checklist_runs.completed_at: when the last duty of a fully done
--     list was ticked, set at clock-out. Shows the manager how soon after
--     clocking in the opening duties were done.
--
-- No new table and no policy or grant change: writes stay service-role only.

alter table public.staff_checklists
  drop constraint if exists staff_checklists_moment_check;
alter table public.staff_checklists
  add constraint staff_checklists_moment_check check (moment in ('clock_in', 'clock_out'));

alter table public.staff_checklist_runs
  add column if not exists completed_at timestamptz;

alter table public.staff_checklist_runs
  drop constraint if exists staff_checklist_runs_completed;
alter table public.staff_checklist_runs
  add constraint staff_checklist_runs_completed check (
    completed_at is null or (closed_at is not null and item_count > 0 and done_count = item_count)
  );

comment on column public.staff_checklists.moment is
  'clock_in: opening duties shown after clocking in; clock_out: closing duties to tick before clocking out.';
comment on column public.staff_checklist_runs.completed_at is
  'When the last duty was ticked, for lists fully done at clock-out.';

do $staff_opening_checklists_check$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'staff_checklist_runs' and column_name = 'completed_at'
  ) then
    raise exception 'staff_checklist_runs.completed_at was not added';
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename in ('staff_checklists', 'staff_checklist_items', 'staff_checklist_runs', 'staff_checklist_ticks')
      and cmd <> 'SELECT'
  ) then
    raise exception 'checklist tables must not have write policies';
  end if;
end
$staff_opening_checklists_check$;
