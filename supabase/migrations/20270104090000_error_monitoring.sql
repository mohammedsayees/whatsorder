-- Error monitoring: platform-level error groups, readable by super admins only.
--
--   * app_error_groups: one row per distinct error (fingerprint), with an
--     occurrence count, first/last seen, the latest sanitised path, the route pattern and a
--     truncated stack. Messages, stacks and paths are scrubbed of phone
--     numbers, emails and tokens by the app before they reach this table
--     (src/lib/error-monitoring.ts), so no customer PII is stored here.
--   * record_app_error(): the only write path. Upserts the group, reopens a
--     resolved one (a regression), and tells the caller whether to send an
--     alert (new or regressed, at most one alert per group per hour).
--     Creation of new groups is capped per hour so a flood of unique errors
--     (or abuse of the public client-error endpoint) cannot grow the table
--     without bound; old groups are purged as new ones arrive.
--
-- Not tenant-owned (no restaurant_id): this is platform telemetry. No
-- authenticated write policies; service-role-only writes; super-admin reads.

create table if not exists public.app_error_groups (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique check (char_length(fingerprint) between 8 and 64),
  source text not null check (source in ('server', 'client')),
  kind text not null check (char_length(kind) <= 40),
  message text not null check (char_length(message) <= 500),
  stack text check (stack is null or char_length(stack) <= 4000),
  last_path text check (last_path is null or char_length(last_path) <= 300),
  route text check (route is null or char_length(route) <= 200),
  last_digest text check (last_digest is null or char_length(last_digest) <= 80),
  environment text check (environment is null or char_length(environment) <= 40),
  release text check (release is null or char_length(release) <= 60),
  occurrences integer not null default 1 check (occurrences >= 1),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved_at timestamptz,
  alerted_at timestamptz
);

create index if not exists idx_app_error_groups_open
on public.app_error_groups(last_seen_at desc)
where resolved_at is null;

create index if not exists idx_app_error_groups_last_seen
on public.app_error_groups(last_seen_at);

create index if not exists idx_app_error_groups_first_seen
on public.app_error_groups(first_seen_at);

alter table public.app_error_groups enable row level security;

drop policy if exists app_error_groups_super_admin_read on public.app_error_groups;
create policy app_error_groups_super_admin_read
on public.app_error_groups for select to authenticated
using (public.is_super_admin());

revoke all on table public.app_error_groups from public, anon, authenticated;
grant select on table public.app_error_groups to authenticated;
grant all on table public.app_error_groups to service_role;

comment on table public.app_error_groups is
  'Platform error groups (scrubbed of PII by the app). Super-admin reads, service-role writes via record_app_error().';

create or replace function public.record_app_error(
  p_fingerprint text,
  p_source text,
  p_kind text,
  p_message text,
  p_stack text,
  p_path text,
  p_route text,
  p_digest text,
  p_environment text,
  p_release text
)
returns table (group_id uuid, is_new boolean, should_alert boolean)
language plpgsql
security definer
set search_path = public
as $record_app_error$
declare
  existing public.app_error_groups%rowtype;
  regressed boolean := false;
  alert boolean := false;
  recent_new integer;
begin
  select * into existing
  from public.app_error_groups
  where fingerprint = p_fingerprint
  for update;

  if existing.id is null then
    -- Cap new groups per hour: beyond this, new fingerprints are dropped
    -- (existing groups keep counting).
    select count(*) into recent_new
    from public.app_error_groups
    where first_seen_at > now() - interval '1 hour';
    if recent_new >= 300 then
      return;
    end if;

    -- Keep the table small: drop groups not seen for 90 days and resolved
    -- groups not seen for 30 days, a batch at a time.
    delete from public.app_error_groups
    where id in (
      select id from public.app_error_groups
      where last_seen_at < now() - interval '90 days'
         or (resolved_at is not null and last_seen_at < now() - interval '30 days')
      limit 200
    );

    insert into public.app_error_groups (
      fingerprint, source, kind, message, stack, last_path, route,
      last_digest, environment, release, alerted_at
    ) values (
      p_fingerprint,
      p_source,
      left(p_kind, 40),
      left(p_message, 500),
      left(p_stack, 4000),
      left(p_path, 300),
      left(p_route, 200),
      left(p_digest, 80),
      left(p_environment, 40),
      left(p_release, 60),
      now()
    )
    on conflict (fingerprint) do update set
      occurrences = public.app_error_groups.occurrences + 1,
      last_seen_at = now()
    returning id, (xmax = 0) into group_id, is_new;

    should_alert := is_new;
    return next;
    return;
  end if;

  regressed := existing.resolved_at is not null;
  alert := regressed
    and (existing.alerted_at is null or existing.alerted_at < now() - interval '1 hour');

  update public.app_error_groups set
    occurrences = least(occurrences, 2147483646) + 1,
    last_seen_at = now(),
    last_path = coalesce(left(p_path, 300), last_path),
    route = coalesce(left(p_route, 200), route),
    last_digest = coalesce(left(p_digest, 80), last_digest),
    environment = coalesce(left(p_environment, 40), environment),
    release = coalesce(left(p_release, 60), release),
    stack = coalesce(stack, left(p_stack, 4000)),
    resolved_at = null,
    alerted_at = case when alert then now() else alerted_at end
  where id = existing.id;

  group_id := existing.id;
  is_new := false;
  should_alert := alert;
  return next;
end;
$record_app_error$;

revoke all on function public.record_app_error(text, text, text, text, text, text, text, text, text, text)
from public, anon, authenticated;
grant execute on function public.record_app_error(text, text, text, text, text, text, text, text, text, text)
to service_role;

do $error_monitoring_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename = 'app_error_groups'
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'app_error_groups must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'app_error_groups'
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'app_error_groups must not grant writes to anon/authenticated (found %)', offending;
  end if;

  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename = 'app_error_groups'
    and (qual is null or qual not ilike '%is_super_admin%');
  if offending > 0 then
    raise exception 'app_error_groups reads must stay super-admin only (found % broader policies)', offending;
  end if;

  if has_function_privilege('authenticated', 'public.record_app_error(text, text, text, text, text, text, text, text, text, text)', 'execute')
     or has_function_privilege('anon', 'public.record_app_error(text, text, text, text, text, text, text, text, text, text)', 'execute') then
    raise exception 'record_app_error must be service-role only';
  end if;
end
$error_monitoring_security_check$;
