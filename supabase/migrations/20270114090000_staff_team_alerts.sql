-- Team alerts on the staff page (phase 1).
--
-- Owners and managers who also have a staff page can get every staff alert
-- (late, no-show, leave and advance requests, ...) there, as well as on
-- WhatsApp, so nothing is lost when WhatsApp is down or not set up.
--
--   * staff_members.user_id links a staff profile to its dashboard login. The
--     dashboard role of that login (restaurant_users) decides what the staff
--     page may show; removing the login's membership removes the access. At
--     most one staff profile per login per restaurant.
--   * staff_alerts: one row per alert, with what happened on WhatsApp.
--   * staff_alert_reads: when each receiver last looked at their alerts.
--
-- Both tables are service-role only (no policies, no anon/authenticated
-- grants): the staff page has no JWT, and its server actions verify the link,
-- the phone and the live dashboard role before reading.

-- ── 1) One staff profile per dashboard login ────────────────────────────────

do $staff_user_link_check$
declare
  duplicates integer;
begin
  select count(*) into duplicates
  from (
    select restaurant_id, user_id
    from public.staff_members
    where user_id is not null
    group by restaurant_id, user_id
    having count(*) > 1
  ) as repeated;
  if duplicates > 0 then
    raise exception 'staff_members has % dashboard logins linked to more than one profile; fix them first', duplicates;
  end if;
end
$staff_user_link_check$;

create unique index if not exists staff_members_restaurant_user_unique
  on public.staff_members (restaurant_id, user_id)
  where user_id is not null;

comment on column public.staff_members.user_id is
  'Dashboard login of this person, set by an owner. Its live dashboard role decides the team alerts on their staff page.';

-- ── 2) staff_alerts ─────────────────────────────────────────────────────────

create table if not exists public.staff_alerts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  kind text not null check (kind in (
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
    'checklist_covered'
  )),
  -- managers: owners and managers see it. owners: salary matters, owners only.
  audience text not null default 'managers' check (audience in ('managers', 'owners')),
  -- The person the alert is about (never shown their own alert).
  subject_staff_id uuid,
  title text not null check (char_length(trim(title)) between 1 and 160),
  body text not null check (char_length(trim(body)) between 1 and 4000),
  whatsapp_status text not null default 'pending'
    check (whatsapp_status in ('pending', 'sent', 'partial', 'failed', 'not_configured')),
  push_count integer not null default 0 check (push_count >= 0),
  -- Set by checks that retry WhatsApp, so a retry never saves the alert twice.
  dedupe_key text check (dedupe_key is null or dedupe_key ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_alerts_subject_tenant_fk
    foreign key (subject_staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete set null (subject_staff_id)
);

create index if not exists staff_alerts_restaurant_created_idx
  on public.staff_alerts (restaurant_id, created_at desc);

create unique index if not exists staff_alerts_restaurant_dedupe_unique
  on public.staff_alerts (restaurant_id, dedupe_key)
  where dedupe_key is not null;

alter table public.staff_alerts enable row level security;
revoke all on table public.staff_alerts from public, anon, authenticated;
grant all on table public.staff_alerts to service_role;

comment on table public.staff_alerts is
  'Staff alerts for owners and managers, shown on their staff page alongside WhatsApp. Service role only.';

-- ── 3) staff_alert_reads ────────────────────────────────────────────────────

create table if not exists public.staff_alert_reads (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  last_seen_at timestamptz not null default now(),
  primary key (restaurant_id, staff_id),
  constraint staff_alert_reads_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

alter table public.staff_alert_reads enable row level security;
revoke all on table public.staff_alert_reads from public, anon, authenticated;
grant all on table public.staff_alert_reads to service_role;

comment on table public.staff_alert_reads is
  'When each owner or manager last read their team alerts on the staff page. Service role only.';

-- ── 4) Self-check: no JWT can reach the new tables ──────────────────────────

do $staff_team_alerts_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_alerts', 'staff_alert_reads');
  if offending > 0 then
    raise exception 'staff alert tables must have no policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('staff_alerts', 'staff_alert_reads')
    and grantee in ('anon', 'authenticated', 'PUBLIC');
  if offending > 0 then
    raise exception 'staff alert tables must not be granted to anon/authenticated (found %)', offending;
  end if;
end
$staff_team_alerts_security_check$;
