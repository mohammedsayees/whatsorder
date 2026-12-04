-- Dashboard audit (Dec 2026) database tidy-up. Two changes, no data touched.
--
-- 1. Drop the superseded admin order-queue RPCs (v1-v3). The dashboard has
--    called only get_admin_orders_page_v4 since the source filter shipped
--    (20261113100000); nothing in the database calls v1-v3, and they were
--    executable by service_role only. Fewer SECURITY-relevant entry points
--    to keep in step with v4.
--
-- 2. Merge pairs of permissive SELECT policies into one policy per table
--    (Supabase performance advisor: multiple_permissive_policies). Each new
--    policy is exactly the OR of the two it replaces, for the same roles and
--    command, so access is unchanged: nobody gains or loses a row. No write
--    policies are added; these tables stay service-role-write only.

-- 1. Legacy order-queue RPCs -------------------------------------------------

drop function if exists public.get_admin_orders_page(uuid, text, text, integer, integer);
drop function if exists public.get_admin_orders_page_v2(uuid, text, text, integer, integer, text);
drop function if exists public.get_admin_orders_page_v3(uuid, text, text, integer, integer, text, text);

-- 2. One SELECT policy per table ---------------------------------------------

-- shift_other_income_entries: management sees all of their restaurant's
-- entries; staff see entries on an open shift or a shift they opened.
drop policy if exists "Restaurant management can read own other income"
on public.shift_other_income_entries;
drop policy if exists "Restaurant staff can read current and own other income"
on public.shift_other_income_entries;
drop policy if exists "Restaurant members can read permitted other income"
on public.shift_other_income_entries;
create policy "Restaurant members can read permitted other income"
on public.shift_other_income_entries for select
using (
  public.is_restaurant_member(
    shift_other_income_entries.restaurant_id,
    array['restaurant_admin', 'owner', 'manager']
  )
  or (
    public.is_restaurant_member(
      shift_other_income_entries.restaurant_id,
      array['staff']
    )
    and exists (
      select 1 from public.restaurant_shifts shift
      where shift.id = shift_other_income_entries.shift_id
        and shift.restaurant_id = shift_other_income_entries.restaurant_id
        and (shift.status = 'open' or shift.opened_by_user_id = (select auth.uid()))
    )
  )
);

-- subscription_feature_events: own restaurant's events, or any as super admin.
drop policy if exists "Restaurant members can read own feature events"
on public.subscription_feature_events;
drop policy if exists "Super admins can read all feature events"
on public.subscription_feature_events;
drop policy if exists "Members and super admins can read feature events"
on public.subscription_feature_events;
create policy "Members and super admins can read feature events"
on public.subscription_feature_events for select
using (
  public.is_restaurant_member(subscription_feature_events.restaurant_id)
  or public.is_super_admin()
);

-- subscription_price_events: same shape as feature events.
drop policy if exists "Restaurant members can read own price events"
on public.subscription_price_events;
drop policy if exists "Super admins can read all price events"
on public.subscription_price_events;
drop policy if exists "Members and super admins can read price events"
on public.subscription_price_events;
create policy "Members and super admins can read price events"
on public.subscription_price_events for select
using (
  public.is_restaurant_member(subscription_price_events.restaurant_id)
  or public.is_super_admin()
);

-- Self-verification: fail the migration if the end state is not exactly this.
do $$
declare
  target text;
  select_count integer;
  write_count integer;
begin
  if to_regprocedure('public.get_admin_orders_page(uuid,text,text,integer,integer)') is not null
    or to_regprocedure('public.get_admin_orders_page_v2(uuid,text,text,integer,integer,text)') is not null
    or to_regprocedure('public.get_admin_orders_page_v3(uuid,text,text,integer,integer,text,text)') is not null
  then
    raise exception 'Legacy admin order-queue RPCs still exist.';
  end if;

  if to_regprocedure('public.get_admin_orders_page_v4(uuid,text,text,integer,integer,text,text,text)') is null then
    raise exception 'get_admin_orders_page_v4 is missing; the dashboard depends on it.';
  end if;

  foreach target in array array[
    'shift_other_income_entries',
    'subscription_feature_events',
    'subscription_price_events'
  ] loop
    select
      count(*) filter (where cmd = 'SELECT'),
      count(*) filter (where cmd <> 'SELECT')
    into select_count, write_count
    from pg_policies
    where schemaname = 'public' and tablename = target;

    if select_count <> 1 then
      raise exception '% should have exactly one SELECT policy, found %', target, select_count;
    end if;
    if write_count <> 0 then
      raise exception '% must not have write policies (service-role writes only), found %', target, write_count;
    end if;
  end loop;
end $$;
