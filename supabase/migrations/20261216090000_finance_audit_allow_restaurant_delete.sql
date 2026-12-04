-- Deleting a restaurant failed for every tenant: the cascade removes its
-- finance rows (settings and categories are seeded for every restaurant),
-- and the finance audit trigger then tried to record each removal against a
-- restaurant row that was already gone, violating
-- finance_audit_events_restaurant_id_fkey. That blocked the expired-demo
-- cleanup cron and the super-admin "Delete permanently" action.
--
-- Fix: when a finance row is deleted because its restaurant is being deleted,
-- skip the audit row (it would be cascade-deleted with the restaurant anyway).
-- Every other insert/update/delete is audited exactly as before.

create or replace function public.capture_finance_audit_event()
returns trigger language plpgsql security definer set search_path = public
as $capture_finance_audit_event$
declare
  before_row jsonb; after_row jsonb; target_row jsonb; audit_entity_type text; audit_actor_id uuid;
begin
  before_row := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  after_row := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  target_row := coalesce(after_row, before_row);

  if tg_op = 'DELETE' and not exists (
    select 1 from public.restaurants
    where id = (target_row->>'restaurant_id')::uuid
  ) then
    return old;
  end if;

  audit_entity_type := case tg_table_name
    when 'finance_expenses' then 'expense' when 'finance_categories' then 'category'
    when 'finance_recurring_costs' then 'recurring_cost' when 'finance_role_permissions' then 'role_permissions'
    when 'finance_settings' then 'finance_settings' when 'finance_ingredients' then 'ingredient'
    when 'finance_purchase_prices' then 'purchase_price' when 'finance_recipes' then 'recipe'
    when 'finance_order_channels' then 'order_channel'
    when 'finance_paid_out_links' then 'paid_out_link' end;
  audit_actor_id := coalesce(nullif(target_row->>'updated_by', '')::uuid,
    nullif(target_row->>'confirmed_by', '')::uuid, nullif(target_row->>'created_by', '')::uuid,
    nullif(target_row->>'approved_by', '')::uuid);
  insert into public.finance_audit_events (
    restaurant_id, entity_type, entity_id, actor_id, action, before_state, after_state
  ) values ((target_row->>'restaurant_id')::uuid, audit_entity_type,
    coalesce(nullif(target_row->>'id', '')::uuid, (target_row->>'restaurant_id')::uuid),
    audit_actor_id, lower(tg_op), before_row, after_row);
  if tg_op = 'DELETE' then return old; end if; return new;
end;
$capture_finance_audit_event$;
