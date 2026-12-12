-- Staff who are not paid through payroll (e.g. partners taking a profit share).
--
-- on_payroll = false: payroll skips them entirely (no payslip, no
-- "No salary set" warning). They still appear on the roster, attendance,
-- leave and checklists. Defaults to true so existing staff are unchanged.
-- Written only by the service role through the owner-only server action;
-- existing RLS on staff_members (tenant-scoped read-only) is untouched.

alter table public.staff_members
  add column if not exists on_payroll boolean not null default true;

comment on column public.staff_members.on_payroll is
  'False when this person is not paid through payroll (e.g. a partner). Payroll skips them.';
