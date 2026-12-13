-- Salary advances and feedback replies from the staff page (phase 3).
--
-- A linked owner can approve or reject salary advance requests from their own
-- staff page after typing their PIN. The staff page has no login (a link
-- locked to one phone), so money decisions there need something only the
-- owner knows. Each owner sets their own PIN while logged in to the dashboard.
--
--   * staff_page_pins: salted scrypt hash of the PIN, wrong-try counter and
--     lock. Service role only.
--   * decided_via on staff_salary_advances, replied_via on staff_feedback:
--     where the decision or reply was made.
--   * staff_alerts: 'advance_decided' for the other owners.
--
-- Needs 20270115090000_staff_decisions_from_staff_page.sql first.

-- ── 1) staff_page_pins ──────────────────────────────────────────────────────

create table if not exists public.staff_page_pins (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  pin_hash text not null check (pin_hash ~ '^scrypt\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$'),
  failed_attempts integer not null default 0 check (failed_attempts between 0 and 10),
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (restaurant_id, staff_id),
  constraint staff_page_pins_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

alter table public.staff_page_pins enable row level security;
revoke all on table public.staff_page_pins from public, anon, authenticated;
grant all on table public.staff_page_pins to service_role;

comment on table public.staff_page_pins is
  'Hashed PIN an owner types on their staff page before deciding salary advances. Service role only.';

-- ── 2) Where decisions and replies were made ────────────────────────────────

alter table public.staff_salary_advances
  add column if not exists decided_via text
    check (decided_via is null or decided_via in ('dashboard', 'staff_page'));

alter table public.staff_feedback
  add column if not exists replied_via text
    check (replied_via is null or replied_via in ('dashboard', 'staff_page'));

comment on column public.staff_salary_advances.decided_via is
  'Where the decision was made: the dashboard or the owner''s staff page (with PIN).';
comment on column public.staff_feedback.replied_via is
  'Where the latest reply was written: the dashboard or the replier''s staff page.';

-- ── 3) "Advance approved by …" for the other owners ─────────────────────────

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
    'clock_request_decided',
    'advance_decided'
  ));

-- ── 4) Self-check: no JWT can reach the PIN table ───────────────────────────

do $staff_page_pins_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename = 'staff_page_pins';
  if offending > 0 then
    raise exception 'staff_page_pins must have no policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'staff_page_pins'
    and grantee in ('anon', 'authenticated', 'PUBLIC');
  if offending > 0 then
    raise exception 'staff_page_pins must not be granted to anon/authenticated (found %)', offending;
  end if;
end
$staff_page_pins_security_check$;
