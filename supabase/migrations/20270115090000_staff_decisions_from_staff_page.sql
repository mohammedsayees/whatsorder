-- Deciding leave and clock requests from the staff page (phase 2).
--
-- A linked owner or manager can approve or reject leave and clock in/out
-- requests from their own staff page. The decision is still recorded under
-- their dashboard login (decided_by_user_id); decided_via says where it was
-- made. Every write stays in service-role server actions.
--
-- Needs 20270114090000_staff_team_alerts.sql first.

alter table public.staff_leave_requests
  add column if not exists decided_via text
    check (decided_via is null or decided_via in ('dashboard', 'staff_page'));

alter table public.staff_clock_requests
  add column if not exists decided_via text
    check (decided_via is null or decided_via in ('dashboard', 'staff_page'));

comment on column public.staff_leave_requests.decided_via is
  'Where the decision was made: the dashboard or the decider''s staff page.';
comment on column public.staff_clock_requests.decided_via is
  'Where the decision was made: the dashboard or the decider''s staff page.';

-- "Approved by …" entries for the other owners and managers.
alter table public.staff_alerts drop constraint if exists staff_alerts_kind_check;
alter table public.staff_alerts
  add constraint staff_alerts_kind_check check (kind in (
    'late',
    'no_show',
    'punch',
    'clock_request',
    'break',
    'break_overrun',
    'rider_trip',
    'leave_request',
    'advance_request',
    'feedback',
    'feedback_digest',
    'checklist_missed',
    'checklist_overdue',
    'checklist_uncovered',
    'checklist_covered',
    'leave_decided',
    'clock_request_decided'
  ));
