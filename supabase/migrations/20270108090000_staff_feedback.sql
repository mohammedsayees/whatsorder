-- Staff management: ideas, feedback and complaints from the staff link.
--
--   * staff_feedback: one row per message. status: new -> looking -> done /
--     not_now, with an optional reply and an "acted on" tick.
--   * Anonymous messages store no staff_id. Instead receipt_hash, a keyed
--     hash of (staff id, message id) made by the server, lets the sender's own
--     staff page find them; the restaurant can't link it to anyone. Their
--     created_at is cut to the UTC day so the time of sending can't identify
--     the sender.
--   * owner_only messages are hidden from managers.
--   * digest_sent_at: when the message was counted in the morning summary to
--     the owner's alert numbers (anonymous and owner-only messages only).
--
-- Reads: owners (restaurant_admin, owner) see every row of their restaurant;
-- managers see rows that aren't owner_only. No super-admin read. Writes are
-- service-role only. Staff see their own messages through staff-link server
-- code.

create table if not exists public.staff_feedback (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid,
  anonymous boolean not null default false,
  receipt_hash text check (receipt_hash is null or receipt_hash ~ '^[0-9a-f]{64}$'),
  category text not null check (category in ('idea', 'process', 'customer', 'complaint', 'other')),
  message text not null check (char_length(trim(message)) between 1 and 1000),
  owner_only boolean not null default false,
  status text not null default 'new' check (status in ('new', 'looking', 'done', 'not_now')),
  reply text check (reply is null or char_length(reply) <= 500),
  replied_at timestamptz,
  replied_by_user_id uuid references auth.users(id) on delete set null,
  acted_on boolean not null default false,
  digest_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_feedback_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete set null (staff_id),
  constraint staff_feedback_sender check (
    (anonymous and staff_id is null and receipt_hash is not null)
    or (not anonymous and receipt_hash is null)
  ),
  constraint staff_feedback_reply check ((reply is null) = (replied_at is null))
);

create index if not exists idx_staff_feedback_restaurant
on public.staff_feedback(restaurant_id, created_at desc);

create index if not exists idx_staff_feedback_staff
on public.staff_feedback(restaurant_id, staff_id, created_at desc)
where staff_id is not null;

create index if not exists idx_staff_feedback_digest
on public.staff_feedback(restaurant_id)
where digest_sent_at is null and (anonymous or owner_only);

drop trigger if exists staff_feedback_set_updated_at on public.staff_feedback;
create trigger staff_feedback_set_updated_at
before update on public.staff_feedback
for each row execute function public.set_updated_at();

-- Anonymous messages keep the day they were sent, never the time.
create or replace function public.staff_feedback_blur_anonymous_time()
returns trigger
language plpgsql
set search_path = public
as $blur$
begin
  if new.anonymous then
    new.created_at := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  end if;
  return new;
end;
$blur$;

revoke all on function public.staff_feedback_blur_anonymous_time() from public, anon, authenticated;

drop trigger if exists staff_feedback_blur_anonymous_time on public.staff_feedback;
create trigger staff_feedback_blur_anonymous_time
before insert on public.staff_feedback
for each row execute function public.staff_feedback_blur_anonymous_time();

alter table public.staff_feedback enable row level security;

drop policy if exists staff_feedback_owner_read on public.staff_feedback;
create policy staff_feedback_owner_read
on public.staff_feedback for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner']));

drop policy if exists staff_feedback_manager_read on public.staff_feedback;
create policy staff_feedback_manager_read
on public.staff_feedback for select to authenticated
using (not owner_only and public.is_restaurant_member(restaurant_id, array['manager']));

revoke all on table public.staff_feedback from public, anon, authenticated;
grant select on table public.staff_feedback to authenticated;
grant all on table public.staff_feedback to service_role;

comment on table public.staff_feedback is
  'Staff ideas, feedback and complaints (optionally anonymous or owner-only). Owners read all; managers read non-owner-only. Service-role writes.';

do $staff_feedback_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename = 'staff_feedback'
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'staff_feedback must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'staff_feedback'
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'staff_feedback must not grant writes to anon/authenticated (found %)', offending;
  end if;

  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename = 'staff_feedback'
    and qual ilike '%is_super_admin%';
  if offending > 0 then
    raise exception 'staff_feedback must not be readable by super admins (found %)', offending;
  end if;

  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename = 'staff_feedback'
    and qual ilike '%manager%'
    and qual not ilike '%owner_only%';
  if offending > 0 then
    raise exception 'managers must not read owner-only staff feedback (found %)', offending;
  end if;
end
$staff_feedback_security_check$;
