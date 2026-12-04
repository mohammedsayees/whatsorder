-- WhatsOrder Eats — Phase 1, step 6: the Listing plan.
--
--   * plans.usage_min_orders / plans.intro_free_months
--       A plan with usage_min_orders set is billed in arrears, per calendar
--       month, and only for a month in which the restaurant had at least that
--       many completed Eats orders. intro_free_months: months after the
--       restaurant first went live on Eats that are never billed.
--   * plans row 'listing': AED 49/month, 10 Eats orders, 3 months free.
--       Every gated feature off and no AI images.
--   * restaurants_plan_check now allows 'listing' (the sync trigger mirrors
--     the subscription's plan code onto restaurants.plan).
--   * eats_billable_order_count(restaurant, period_start, period_end)
--       Completed Eats orders (attribution 'eats-%') created in the period,
--       with dates read in UAE time. Service-role only.
--
-- No policy changes; RLS is untouched. Existing plans keep
-- usage_min_orders = null, so their billing is unchanged.

alter table public.plans
  add column if not exists usage_min_orders integer,
  add column if not exists intro_free_months integer not null default 0;

do $plans_usage_constraints$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'plans_usage_min_orders_positive' and conrelid = 'public.plans'::regclass
  ) then
    alter table public.plans
      add constraint plans_usage_min_orders_positive
      check (usage_min_orders is null or usage_min_orders > 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'plans_intro_free_months_range' and conrelid = 'public.plans'::regclass
  ) then
    alter table public.plans
      add constraint plans_intro_free_months_range
      check (intro_free_months between 0 and 24);
  end if;
end;
$plans_usage_constraints$;

comment on column public.plans.usage_min_orders is
  'When set, the plan bills monthly in arrears and only for months with at least this many completed WhatsOrder Eats orders.';
comment on column public.plans.intro_free_months is
  'Months after the restaurant first went live on WhatsOrder Eats that are never billed (usage plans only).';

alter table public.restaurants drop constraint if exists restaurants_plan_check;
alter table public.restaurants
add constraint restaurants_plan_check
check (plan in ('trial', 'listing', 'starter', 'growth', 'pro', 'multi_branch', 'custom'));

insert into public.plans (
  code, name, name_ar, monthly_price, annual_price, currency,
  max_branches, max_staff, monthly_ai_image_limit, features, is_active,
  usage_min_orders, intro_free_months
)
values (
  'listing', 'Eats Listing', 'قائمة إيتس', 49.00, 588.00, 'AED',
  1, 3, 0,
  jsonb_build_object(
    'campaigns', false,
    'advanced_analytics', false,
    'scheduled_orders', false,
    'multi_branch', false,
    'group_reporting', false,
    'shared_menu', false,
    'chat_inbox', false,
    'finance', false
  ),
  true, 10, 3
)
on conflict (code) do update set
  name = excluded.name,
  name_ar = excluded.name_ar,
  monthly_price = excluded.monthly_price,
  annual_price = excluded.annual_price,
  max_branches = excluded.max_branches,
  max_staff = excluded.max_staff,
  monthly_ai_image_limit = excluded.monthly_ai_image_limit,
  features = excluded.features,
  usage_min_orders = excluded.usage_min_orders,
  intro_free_months = excluded.intro_free_months,
  updated_at = now();

create or replace function public.eats_billable_order_count(
  target_restaurant_id uuid,
  period_start date,
  period_end date
)
returns integer
language sql
stable
security definer
set search_path = public
as $eats_billable_order_count$
  select count(*)::integer
  from public.orders o
  where o.restaurant_id = target_restaurant_id
    and o.attribution_source like 'eats-%'
    and o.status = 'Completed'
    and o.created_at >= (period_start::timestamp at time zone 'Asia/Dubai')
    and o.created_at < ((period_end + 1)::timestamp at time zone 'Asia/Dubai');
$eats_billable_order_count$;

revoke all on function public.eats_billable_order_count(uuid, date, date)
from public, anon, authenticated;
grant execute on function public.eats_billable_order_count(uuid, date, date)
to service_role;

do $verify_eats_step6$
begin
  if not exists (
    select 1 from public.plans
    where code = 'listing' and monthly_price = 49 and usage_min_orders = 10 and intro_free_months = 3
  ) then
    raise exception 'Listing plan missing or misconfigured';
  end if;
  if exists (
    select 1 from public.plans where code <> 'listing' and usage_min_orders is not null
  ) then
    raise exception 'Only the Listing plan may be usage-billed';
  end if;
  if has_function_privilege('authenticated', 'public.eats_billable_order_count(uuid,date,date)', 'execute')
    or has_function_privilege('anon', 'public.eats_billable_order_count(uuid,date,date)', 'execute') then
    raise exception 'Eats billable count must be server-side only';
  end if;
end;
$verify_eats_step6$;

notify pgrst, 'reload schema';
