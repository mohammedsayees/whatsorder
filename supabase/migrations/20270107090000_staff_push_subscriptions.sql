-- Staff Web Push subscriptions (shift reminder alerts on the staff page).
--
-- Written only by service-role server actions after the staff link AND the
-- phone it is locked to are verified (resolveStaffForDevice). Each row is
-- bound to one restaurant and one staff member. Browser JWTs get no table
-- access: no policies, no anon/authenticated grants.

create table if not exists public.staff_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_success_at timestamptz,
  failure_count integer not null default 0 check (failure_count >= 0),
  disabled_at timestamptz,
  constraint staff_push_subscriptions_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade,
  constraint staff_push_subscriptions_endpoint_length
    check (char_length(endpoint) between 12 and 4096),
  constraint staff_push_subscriptions_key_lengths
    check (char_length(p256dh) between 16 and 512 and char_length(auth) between 8 and 256),
  unique (restaurant_id, staff_id, endpoint)
);

create index if not exists staff_push_subscriptions_active_idx
  on public.staff_push_subscriptions (restaurant_id, staff_id)
  where disabled_at is null;

alter table public.staff_push_subscriptions enable row level security;

revoke all on table public.staff_push_subscriptions from public, anon, authenticated;
grant all on table public.staff_push_subscriptions to service_role;

comment on table public.staff_push_subscriptions is
  'Staff page Web Push subscriptions for shift reminders. Service-role only.';

do $staff_push_subscriptions_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public' and tablename = 'staff_push_subscriptions';
  if offending > 0 then
    raise exception 'staff_push_subscriptions must have no policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'staff_push_subscriptions'
    and grantee in ('anon', 'authenticated', 'PUBLIC');
  if offending > 0 then
    raise exception 'staff_push_subscriptions must not be granted to anon/authenticated (found %)', offending;
  end if;
end
$staff_push_subscriptions_security_check$;

notify pgrst, 'reload schema';
