-- Staff management: late arrivals.
--
-- Owner-set rules on the existing staff_attendance_settings row:
--   * late_alert_phones / late_alert_minutes: WhatsApp the manager(s) when
--     someone clocks in more than N minutes after their first rostered shift.
--   * late_deduction_*: optional payroll deduction, e.g. half a day's pay when
--     someone is more than 15 minutes late 3 times in a month (optionally for
--     every further 3 late arrivals). Off by default.
--
-- No new table and no policy change: the table keeps its management-only read
-- policy and service-role-only writes. The owner-only rule on who can change
-- these columns is enforced in the server action.

alter table public.staff_attendance_settings
  add column if not exists late_alert_phones text[] not null default '{}'::text[]
    check (cardinality(late_alert_phones) <= 3),
  add column if not exists late_alert_minutes integer not null default 5
    check (late_alert_minutes between 1 and 240),
  add column if not exists late_deduction_enabled boolean not null default false,
  add column if not exists late_deduction_after_minutes integer not null default 15
    check (late_deduction_after_minutes between 5 and 240),
  add column if not exists late_deduction_count integer not null default 3
    check (late_deduction_count between 1 and 31),
  add column if not exists late_deduction_days numeric(3, 1) not null default 0.5
    check (late_deduction_days between 0.5 and 5 and late_deduction_days * 2 = round(late_deduction_days * 2)),
  add column if not exists late_deduction_repeats boolean not null default true;

comment on column public.staff_attendance_settings.late_alert_phones is
  'Up to 3 WhatsApp numbers told when staff clock in late (owner-set).';
comment on column public.staff_attendance_settings.late_deduction_enabled is
  'Owner switch: deduct pay in payroll for repeated late arrivals.';
