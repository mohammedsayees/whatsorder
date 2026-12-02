-- WhatsOrder Eats — Phase 1, step 5: auto-pause and gate metrics.
--
--   * eats_missed_order_count(restaurant, not_before, accept_minutes)
--       Eats orders (attribution_source 'eats-%') created since `not_before`,
--       at least `accept_minutes` old, that did not leave 'New' within
--       `accept_minutes` (per order_status_events). Drives auto-pause.
--   * eats_gate_metrics(area_slug, from, to)
--       Aggregate counts for the Phase 1 success gates. Counts only: no
--       customer names or phones leave the database. "New customer" and
--       "reorder" are computed inside each restaurant (never across tenants).
--
-- Both are security definer and service-role only (called from server
-- actions, the daily cron and the checkout action). No table or policy
-- changes; RLS is untouched.

create index if not exists orders_eats_attribution_idx
  on public.orders (restaurant_id, created_at)
  where attribution_source like 'eats-%';

create or replace function public.eats_missed_order_count(
  target_restaurant_id uuid,
  not_before timestamptz,
  accept_minutes integer default 10
)
returns integer
language sql
stable
security definer
set search_path = public
as $eats_missed_order_count$
  select count(*)::integer
  from public.orders o
  where o.restaurant_id = target_restaurant_id
    and o.attribution_source like 'eats-%'
    and o.created_at >= not_before
    and o.created_at <= now() - make_interval(mins => accept_minutes)
    and not exists (
      select 1
      from public.order_status_events e
      where e.order_id = o.id
        and e.restaurant_id = o.restaurant_id
        and e.from_status = 'New'
        and e.created_at <= o.created_at + make_interval(mins => accept_minutes)
    );
$eats_missed_order_count$;

revoke all on function public.eats_missed_order_count(uuid, timestamptz, integer)
from public, anon, authenticated;
grant execute on function public.eats_missed_order_count(uuid, timestamptz, integer)
to service_role;

create or replace function public.eats_gate_metrics(
  target_area_slug text,
  range_start timestamptz,
  range_end timestamptz
)
returns table (
  home_restaurants integer,
  live_restaurants integer,
  retention_eligible integer,
  retention_kept integer,
  eats_visits integer,
  eats_orders integer,
  new_customer_orders integer,
  eats_customers integer,
  reordering_customers integer,
  timed_orders integer,
  accepted_in_time integer
)
language sql
stable
security definer
set search_path = public
as $eats_gate_metrics$
  with area as (
    select id, slug from public.eats_areas where slug = lower(trim(target_area_slug))
  ),
  home as (
    select r.id, r.marketplace_status
    from public.restaurants r
    join area on r.marketplace_area_id = area.id
    where coalesce(r.is_demo, false) = false
  ),
  first_live as (
    select ev.restaurant_id, min(ev.created_at) as first_live_at
    from public.eats_listing_events ev
    join home on home.id = ev.restaurant_id
    where ev.to_status = 'live'
    group by ev.restaurant_id
  ),
  eats_orders as (
    select o.id, o.restaurant_id, o.customer_phone, o.created_at
    from public.orders o
    cross join area
    where o.attribution_source = 'eats-' || area.slug
      and o.status <> 'Cancelled'
      and o.created_at >= range_start
      and o.created_at < range_end
  ),
  firsts as (
    select eo.id
    from eats_orders eo
    where nullif(eo.customer_phone, '') is null
       or not exists (
         select 1 from public.orders earlier
         where earlier.restaurant_id = eo.restaurant_id
           and earlier.customer_phone = eo.customer_phone
           and earlier.created_at < eo.created_at
       )
  ),
  customers as (
    select eo.restaurant_id, eo.customer_phone, min(eo.created_at) as first_eats_at
    from eats_orders eo
    where nullif(eo.customer_phone, '') is not null
    group by eo.restaurant_id, eo.customer_phone
  ),
  timed as (
    select eo.id,
      exists (
        select 1 from public.order_status_events e
        where e.order_id = eo.id
          and e.restaurant_id = eo.restaurant_id
          and e.from_status = 'New'
          and e.created_at <= eo.created_at + interval '10 minutes'
      ) as in_time
    from eats_orders eo
    where eo.created_at <= now() - interval '10 minutes'
  )
  select
    (select count(*)::integer from home),
    (select count(*)::integer from home where marketplace_status = 'live'),
    (select count(*)::integer from first_live where first_live_at <= now() - interval '60 days'),
    (select count(*)::integer
       from first_live fl join home h on h.id = fl.restaurant_id
      where fl.first_live_at <= now() - interval '60 days' and h.marketplace_status = 'live'),
    (select count(distinct (f.restaurant_id, f.session_id))::integer
       from public.customer_funnel_events f
       join home h on h.id = f.restaurant_id
      where f.event_name = 'menu_view' and f.detail = 'eats'
        and f.created_at >= range_start and f.created_at < range_end),
    (select count(*)::integer from eats_orders),
    (select count(*)::integer from firsts),
    (select count(*)::integer from customers),
    (select count(*)::integer from customers c
      where exists (
        select 1 from public.orders later
        where later.restaurant_id = c.restaurant_id
          and later.customer_phone = c.customer_phone
          and later.status <> 'Cancelled'
          and later.created_at > c.first_eats_at
          and later.created_at <= c.first_eats_at + interval '30 days'
      )),
    (select count(*)::integer from timed),
    (select count(*)::integer from timed where in_time);
$eats_gate_metrics$;

revoke all on function public.eats_gate_metrics(text, timestamptz, timestamptz)
from public, anon, authenticated;
grant execute on function public.eats_gate_metrics(text, timestamptz, timestamptz)
to service_role;

do $verify_eats_step5$
begin
  if has_function_privilege('authenticated', 'public.eats_missed_order_count(uuid,timestamptz,integer)', 'execute')
    or has_function_privilege('anon', 'public.eats_missed_order_count(uuid,timestamptz,integer)', 'execute')
    or has_function_privilege('authenticated', 'public.eats_gate_metrics(text,timestamptz,timestamptz)', 'execute')
    or has_function_privilege('anon', 'public.eats_gate_metrics(text,timestamptz,timestamptz)', 'execute') then
    raise exception 'Eats metrics must be server-side only';
  end if;
end;
$verify_eats_step5$;

notify pgrst, 'reload schema';
