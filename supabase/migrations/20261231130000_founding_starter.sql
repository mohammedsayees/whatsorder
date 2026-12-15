-- Historical founding agreements must be reconciled into this register before rollout.
create table public.starter_founding_slots (
  slot smallint primary key check (slot between 1 and 50),
  restaurant_id uuid not null unique,
  activated_on date not null,
  ends_on date not null check (ends_on >= activated_on)
);
alter table public.starter_founding_slots enable row level security;
revoke all on public.starter_founding_slots from public, anon, authenticated;

create function public.activate_founding_starter(p_restaurant uuid, p_actor uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  s public.subscriptions%rowtype;
  d date := (now() at time zone 'Asia/Dubai')::date;
  expiry date := (d + interval '1 year')::date - 1;
  n integer;
  label constant text := 'Founding Starter - first year';
begin
  if p_actor is null then raise exception 'Admin required'; end if;
  select * into strict s from public.subscriptions where restaurant_id=p_restaurant for update;
  if exists(select 1 from public.billing_test_restaurants where restaurant_id=p_restaurant)
    or exists(select 1 from public.restaurants where id=p_restaurant and is_demo)
    or s.status not in ('trialing','suspended') or s.trial_ends_at is null
    or s.billing_interval <> 'monthly' or s.price_override is not null
    or s.cancel_at_period_end or s.grace_until is not null
    or not exists (select 1 from public.plans where id=s.plan_id and code='starter'
                   and currency='AED' and monthly_price=149)
    or exists (select 1 from public.invoices where restaurant_id=p_restaurant and status <> 'void')
  then raise exception 'Review subscription and invoice history before activation'; end if;

  lock table public.starter_founding_slots in share row exclusive mode;
  select min(i) into n from generate_series(1,50) i
    where not exists (select 1 from public.starter_founding_slots where slot=i);
  if n is null then raise exception 'All 50 founding places have been allocated'; end if;
  insert into public.starter_founding_slots values (n,p_restaurant,d,expiry);
  update public.subscriptions set status='active', trial_ends_at=null,
    billing_cycle_start=d, billing_cycle_end=(date_trunc('month',d) + interval '1 month')::date - 1,
    price_override=99, price_override_reason=label, price_override_ends_at=expiry,
    price_override_created_by=p_actor, price_override_updated_at=now()
    where id=s.id;
  insert into public.subscription_price_events
    (restaurant_id,subscription_id,previous_price,new_price,billing_interval,reason,ends_at,actor_user_id,actor_role)
    values (p_restaurant,s.id,null,99,'monthly',label,expiry,p_actor,'super_admin');
  insert into public.subscription_status_events
    (restaurant_id,subscription_id,from_status,to_status,reason,actor_user_id,actor_role)
    values (p_restaurant,s.id,s.status,'active',label,p_actor,'super_admin');
end $$;
revoke execute on function public.activate_founding_starter(uuid,uuid) from public, anon, authenticated;
grant execute on function public.activate_founding_starter(uuid,uuid) to service_role;
grant select, insert, update on public.starter_founding_slots to service_role;
