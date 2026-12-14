-- Temporary access for new monthly Starter trials only. Do not flip the
-- permanent restaurant flag or change any user, role or contract permissions.
alter table public.subscriptions add column growth_trial_until timestamptz;

create function public.record_growth_trial() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.status = 'trialing' and new.trial_ends_at is not null
    and new.billing_interval = 'monthly'
    and exists (select 1 from public.plans where id=new.plan_id and code='starter')
  then
    new.growth_trial_until := least(new.trial_ends_at, now() + interval '336 hours');
  end if;
  return new;
end $$;
revoke all on function public.record_growth_trial() from public, anon, authenticated;
create trigger record_growth_trial before insert on public.subscriptions
for each row execute function public.record_growth_trial();

create function public.growth_trial_finance(target_id uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.subscriptions s join public.plans p on s.plan_id=p.id
    where s.restaurant_id=target_id and p.code='starter' and s.billing_interval='monthly'
      and s.status='trialing' and s.growth_trial_until > now() and s.trial_ends_at > now()
      and coalesce(s.feature_overrides->'finance', 'true'::jsonb) = 'true'::jsonb
  );
$$;
revoke all on function public.growth_trial_finance(uuid) from public, anon, authenticated;
grant execute on function public.growth_trial_finance(uuid) to service_role;

-- Keep deployed function bodies, grants, role checks and search paths. Change
-- only the tenant switch. Abort on missing, overloaded or changed predicates.
do $upgrade$
declare
  rule record;
  original text;
begin
  for rule in select * from (values
    ('has_finance_permission','restaurant.finance_enabled = true','(restaurant.finance_enabled = true or public.growth_trial_finance(restaurant.id))'),
    ('snapshot_finance_completed_order','id = new.restaurant_id and finance_enabled','id = new.restaurant_id and (finance_enabled or public.growth_trial_finance(new.restaurant_id))'),
    ('create_finance_document_job','id = target_restaurant_id and finance_enabled','id = target_restaurant_id and (finance_enabled or public.growth_trial_finance(target_restaurant_id))'),
    ('set_finance_quick_item_cost','id = target_restaurant_id and finance_enabled','id = target_restaurant_id and (finance_enabled or public.growth_trial_finance(target_restaurant_id))'),
    ('finance_paid_out_context','restaurant_row.finance_enabled is not true','(restaurant_row.finance_enabled is not true and not public.growth_trial_finance(restaurant_row.id))'),
    ('finance_card_paid_out_context','restaurant_row.finance_enabled is not true','(restaurant_row.finance_enabled is not true and not public.growth_trial_finance(restaurant_row.id))'),
    ('create_paid_out_receipt_job','restaurant_row.finance_enabled is not true','(restaurant_row.finance_enabled is not true and not public.growth_trial_finance(restaurant_row.id))'),
    ('create_card_paid_out_receipt_job','restaurant_row.finance_enabled is not true','(restaurant_row.finance_enabled is not true and not public.growth_trial_finance(restaurant_row.id))')
  ) as rules(fn, prior, replacement)
  loop
    select pg_get_functiondef(p.oid) into strict original from pg_proc p
      where p.pronamespace='public'::regnamespace and p.proname=rule.fn;
    if array_length(string_to_array(original,rule.prior),1) is distinct from 2 then
      raise exception 'Review Finance predicate for %',rule.fn;
    end if;
    execute replace(original, rule.prior, rule.replacement);
  end loop;
end $upgrade$;
