-- Dashboard Web Push subscriptions ("new order" alerts for the dashboard app).
--
-- One row per signed-in dashboard user, restaurant and browser. Written only
-- by service-role server actions after requireRestaurantAdmin() has resolved
-- the user's live membership of that restaurant. Sends re-check membership
-- against restaurant_users, so a removed user stops getting alerts even if
-- their row is still here. Browser JWTs get no table access: no policies, no
-- anon/authenticated grants.

create table if not exists public.dashboard_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_success_at timestamptz,
  failure_count integer not null default 0 check (failure_count >= 0),
  disabled_at timestamptz,
  constraint dashboard_push_subscriptions_endpoint_length
    check (char_length(endpoint) between 12 and 4096),
  constraint dashboard_push_subscriptions_key_lengths
    check (char_length(p256dh) between 16 and 512 and char_length(auth) between 8 and 256),
  unique (restaurant_id, user_id, endpoint)
);

create index if not exists dashboard_push_subscriptions_active_idx
  on public.dashboard_push_subscriptions (restaurant_id)
  where disabled_at is null;

alter table public.dashboard_push_subscriptions enable row level security;

revoke all on table public.dashboard_push_subscriptions from public, anon, authenticated;
grant all on table public.dashboard_push_subscriptions to service_role;

comment on table public.dashboard_push_subscriptions is
  'Dashboard Web Push subscriptions for new-order alerts. Service-role only.';

do $dashboard_push_subscriptions_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public' and tablename = 'dashboard_push_subscriptions';
  if offending > 0 then
    raise exception 'dashboard_push_subscriptions must have no policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'dashboard_push_subscriptions'
    and grantee in ('anon', 'authenticated', 'PUBLIC');
  if offending > 0 then
    raise exception 'dashboard_push_subscriptions must not be granted to anon/authenticated (found %)', offending;
  end if;
end
$dashboard_push_subscriptions_security_check$;

notify pgrst, 'reload schema';
