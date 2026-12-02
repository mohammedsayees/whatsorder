-- Smart Finance: link shift CARD paid-outs to finance expenses.
-- Requires 20261217090000_shift_card_paid_outs.sql.
--
-- Same workflow as cash paid-outs (20261119090000_finance_shift_paid_out_links):
-- a finance approver links a card paid-out to its bill one-to-one, saves it as
-- a bill without a receipt, or dismisses it as "not an expense". The expense is
-- marked paid by CARD on the shift's business date.
--
-- 1. finance_paid_out_links gains paid_out_kind ('cash' default, existing rows
--    unchanged) and card_paid_out_id with a tenant-consistent FK. A link points
--    at exactly one paid-out of its kind. paid_out_id becomes nullable (card
--    links leave it empty). One active link per card paid-out; the existing
--    "one active link per expense" index keeps covering both kinds, so an
--    expense can't be linked to a cash and a card paid-out at once.
-- 2. New card-only RPCs (service role only). The cash RPCs are NOT changed;
--    unlink_finance_paid_out works on any link by id. Voiding a linked expense
--    already releases any link (trigger on finance_expenses), and audit capture
--    already covers this table.
-- 3. void_shift_card_paid_out is re-declared with ONE addition: it releases an
--    active Finance link, like void_shift_cash_paid_out does.
-- Shift math, close and reports are not changed.

begin;
set local lock_timeout = '5s';

alter table public.shift_card_paid_outs
  add constraint shift_card_paid_outs_id_restaurant_unique unique (id, restaurant_id);

alter table public.finance_paid_out_links
  add column paid_out_kind text not null default 'cash'
    check (paid_out_kind in ('cash', 'card')),
  add column card_paid_out_id uuid,
  alter column paid_out_id drop not null,
  add constraint finance_paid_out_links_card_paid_out_tenant_fk
    foreign key (card_paid_out_id, restaurant_id)
    references public.shift_card_paid_outs(id, restaurant_id),
  add constraint finance_paid_out_links_source check (
    (paid_out_kind = 'cash' and paid_out_id is not null and card_paid_out_id is null)
    or (paid_out_kind = 'card' and card_paid_out_id is not null and paid_out_id is null)
  );

create unique index finance_paid_out_links_active_card_paid_out
  on public.finance_paid_out_links(card_paid_out_id)
  where removed_at is null and card_paid_out_id is not null;

-- Guard + context for one card paid-out; locks it against concurrent linking.
create or replace function public.finance_card_paid_out_context(
  target_restaurant_id uuid, target_card_paid_out_id uuid
)
returns table (paid_out_amount_fils bigint, paid_out_reason text, business_date date)
language plpgsql security invoker set search_path = public
as $finance_card_paid_out_context$
declare
  restaurant_row public.restaurants;
begin
  select * into restaurant_row from public.restaurants where id = target_restaurant_id;
  if restaurant_row.id is null or restaurant_row.finance_enabled is not true then
    raise exception 'Finance is not enabled for this restaurant';
  end if;
  if restaurant_row.currency_code <> 'AED' then
    raise exception 'Paid-out linking is only available for AED restaurants';
  end if;

  perform 1 from public.shift_card_paid_outs paid_out
  where paid_out.id = target_card_paid_out_id and paid_out.restaurant_id = target_restaurant_id
    and paid_out.voided_at is null
  for update;
  if not found then raise exception 'Paid-out not found'; end if;

  return query
  select round(paid_out.amount * 100)::bigint,
    paid_out.reason,
    coalesce(business_day.business_date,
      (shift.opened_at at time zone restaurant_row.time_zone)::date)
  from public.shift_card_paid_outs paid_out
  join public.restaurant_shifts shift
    on shift.id = paid_out.shift_id and shift.restaurant_id = paid_out.restaurant_id
  left join public.business_days business_day
    on business_day.id = shift.business_day_id and business_day.restaurant_id = shift.restaurant_id
  where paid_out.id = target_card_paid_out_id and paid_out.restaurant_id = target_restaurant_id;
end;
$finance_card_paid_out_context$;

create or replace function public.link_finance_card_paid_out_to_expense(
  target_restaurant_id uuid,
  target_card_paid_out_id uuid,
  target_expense_id uuid,
  confirm_mismatch boolean,
  requested_mismatch_reason text,
  event_actor_user_id uuid
)
returns uuid language plpgsql security invoker set search_path = public
as $link_finance_card_paid_out$
declare
  context record;
  expense_row public.finance_expenses;
  difference bigint;
  mismatch_text text := nullif(trim(coalesce(requested_mismatch_reason, '')), '');
  new_link_id uuid;
begin
  select * into context
  from public.finance_card_paid_out_context(target_restaurant_id, target_card_paid_out_id);
  if exists (select 1 from public.finance_paid_out_links
    where card_paid_out_id = target_card_paid_out_id and removed_at is null) then
    raise exception 'This paid-out is already linked or dismissed';
  end if;

  select * into expense_row from public.finance_expenses
  where id = target_expense_id and restaurant_id = target_restaurant_id
  for update;
  if expense_row.id is null or expense_row.status = 'void' then
    raise exception 'Expense not found or voided';
  end if;
  if exists (select 1 from public.finance_paid_out_links
    where expense_id = target_expense_id and removed_at is null) then
    raise exception 'This expense is already linked to another paid-out';
  end if;

  difference := context.paid_out_amount_fils - expense_row.total_fils;
  if difference <> 0 and (confirm_mismatch is not true or mismatch_text is null) then
    raise exception 'Amounts differ: confirm the mismatch and give a reason';
  end if;
  if mismatch_text is not null and char_length(mismatch_text) > 300 then
    raise exception 'Mismatch reason must be 300 characters or fewer';
  end if;

  -- The card paid-out is the evidence of payment: by card, on the shift's
  -- business date. A short paid-out is a partial payment of exactly that amount.
  update public.finance_expenses
  set payment_method = 'card',
      payment_status = case when context.paid_out_amount_fils < expense_row.total_fils
        then 'partial' else 'paid' end,
      paid_amount_fils = case when context.paid_out_amount_fils < expense_row.total_fils
        then context.paid_out_amount_fils else null end,
      paid_on = context.business_date,
      updated_by = event_actor_user_id
  where id = target_expense_id and restaurant_id = target_restaurant_id;

  insert into public.finance_paid_out_links (
    restaurant_id, paid_out_kind, card_paid_out_id, expense_id, status, paid_out_amount_fils,
    expense_total_fils, difference_fils, mismatch_reason, created_by, updated_by
  ) values (
    target_restaurant_id, 'card', target_card_paid_out_id, target_expense_id, 'linked',
    context.paid_out_amount_fils, expense_row.total_fils, difference,
    case when difference = 0 then null else mismatch_text end,
    event_actor_user_id, event_actor_user_id
  ) returning id into new_link_id;
  return new_link_id;
end;
$link_finance_card_paid_out$;

create or replace function public.convert_finance_card_paid_out_to_expense(
  target_restaurant_id uuid,
  target_card_paid_out_id uuid,
  requested_category_id uuid,
  requested_description text,
  requested_supplier_name text,
  event_actor_user_id uuid
)
returns uuid language plpgsql security invoker set search_path = public
as $convert_finance_card_paid_out$
declare
  context record;
  description_text text := nullif(trim(coalesce(requested_description, '')), '');
  supplier_text text := nullif(trim(coalesce(requested_supplier_name, '')), '');
  new_expense_id uuid;
begin
  select * into context
  from public.finance_card_paid_out_context(target_restaurant_id, target_card_paid_out_id);
  if exists (select 1 from public.finance_paid_out_links
    where card_paid_out_id = target_card_paid_out_id and removed_at is null) then
    raise exception 'This paid-out is already linked or dismissed';
  end if;
  if not exists (select 1 from public.finance_categories
    where id = requested_category_id and restaurant_id = target_restaurant_id and is_active) then
    raise exception 'Invalid finance category';
  end if;
  description_text := coalesce(description_text, left(trim(context.paid_out_reason), 240));

  insert into public.finance_expenses (
    restaurant_id, category_id, source, description, supplier_name, incurred_on,
    subtotal_fils, input_vat_fils, total_fils, vat_inclusive, status,
    payment_status, payment_method, paid_on,
    created_by, updated_by, approved_by, approved_at
  ) values (
    target_restaurant_id, requested_category_id, 'manual', description_text, supplier_text,
    context.business_date, context.paid_out_amount_fils, 0, context.paid_out_amount_fils, false,
    'approved', 'paid', 'card', context.business_date,
    event_actor_user_id, event_actor_user_id, event_actor_user_id, now()
  ) returning id into new_expense_id;

  insert into public.finance_paid_out_links (
    restaurant_id, paid_out_kind, card_paid_out_id, expense_id, status, paid_out_amount_fils,
    expense_total_fils, difference_fils, created_by, updated_by
  ) values (
    target_restaurant_id, 'card', target_card_paid_out_id, new_expense_id, 'linked',
    context.paid_out_amount_fils, context.paid_out_amount_fils, 0,
    event_actor_user_id, event_actor_user_id
  );
  return new_expense_id;
end;
$convert_finance_card_paid_out$;

create or replace function public.dismiss_finance_card_paid_out(
  target_restaurant_id uuid,
  target_card_paid_out_id uuid,
  requested_reason text,
  event_actor_user_id uuid
)
returns uuid language plpgsql security invoker set search_path = public
as $dismiss_finance_card_paid_out$
declare
  context record;
  reason_text text := nullif(trim(coalesce(requested_reason, '')), '');
  new_link_id uuid;
begin
  select * into context
  from public.finance_card_paid_out_context(target_restaurant_id, target_card_paid_out_id);
  if reason_text is null or char_length(reason_text) > 300 then
    raise exception 'A reason of up to 300 characters is required';
  end if;
  if exists (select 1 from public.finance_paid_out_links
    where card_paid_out_id = target_card_paid_out_id and removed_at is null) then
    raise exception 'This paid-out is already linked or dismissed';
  end if;
  insert into public.finance_paid_out_links (
    restaurant_id, paid_out_kind, card_paid_out_id, status, paid_out_amount_fils,
    dismiss_reason, created_by, updated_by
  ) values (
    target_restaurant_id, 'card', target_card_paid_out_id, 'dismissed',
    context.paid_out_amount_fils, reason_text, event_actor_user_id, event_actor_user_id
  ) returning id into new_link_id;
  return new_link_id;
end;
$dismiss_finance_card_paid_out$;

-- Card paid-outs on or after the tracking start date with no active link.
create or replace function public.get_finance_unbilled_card_paid_outs(
  target_restaurant_id uuid, requested_limit integer default 200
)
returns table (
  paid_out_id uuid, shift_id uuid, shift_status text, amount numeric,
  reason text, recorded_at timestamptz, business_date date
)
language sql stable security invoker set search_path = public
as $get_finance_unbilled_card_paid_outs$
  select paid_out.id, paid_out.shift_id, shift.status, paid_out.amount, paid_out.reason,
    paid_out.recorded_at,
    coalesce(business_day.business_date, (shift.opened_at at time zone restaurant.time_zone)::date)
  from public.shift_card_paid_outs paid_out
  join public.restaurants restaurant on restaurant.id = paid_out.restaurant_id
  join public.finance_settings settings on settings.restaurant_id = paid_out.restaurant_id
  join public.restaurant_shifts shift
    on shift.id = paid_out.shift_id and shift.restaurant_id = paid_out.restaurant_id
  left join public.business_days business_day
    on business_day.id = shift.business_day_id and business_day.restaurant_id = shift.restaurant_id
  where paid_out.restaurant_id = target_restaurant_id
    and paid_out.voided_at is null
    and (paid_out.recorded_at at time zone restaurant.time_zone)::date >= settings.paid_out_tracking_from
    and not exists (
      select 1 from public.finance_paid_out_links link
      where link.card_paid_out_id = paid_out.id and link.removed_at is null
    )
  order by paid_out.recorded_at desc
  limit least(greatest(coalesce(requested_limit, 200), 1), 500);
$get_finance_unbilled_card_paid_outs$;

-- Same as 20261217090000_shift_card_paid_outs.sql, plus releasing the link.
create or replace function public.void_shift_card_paid_out(
  target_restaurant_id uuid,
  target_paid_out_id uuid,
  requested_reason text,
  event_actor_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $void_card_paid_out$
declare
  actor_role text;
  paid_out_shift_id uuid;
  shift_row public.restaurant_shifts%rowtype;
  reason_text text := trim(coalesce(requested_reason, ''));
begin
  actor_role := public.shift_actor_role(target_restaurant_id, event_actor_user_id);
  if reason_text = '' or char_length(reason_text) > 300 then
    raise exception 'A void reason is required';
  end if;

  select shift_id into paid_out_shift_id from public.shift_card_paid_outs
  where id = target_paid_out_id and restaurant_id = target_restaurant_id;
  if paid_out_shift_id is null then raise exception 'Paid-out not found'; end if;

  -- Shift row first (same lock order as close), then the paid-out.
  select * into shift_row from public.restaurant_shifts
  where id = paid_out_shift_id and restaurant_id = target_restaurant_id
  for update;
  if shift_row.status is distinct from 'open' then
    raise exception 'Card paid-outs can be voided only while the shift is open';
  end if;
  if actor_role is null or (actor_role = 'staff' and shift_row.opened_by_user_id <> event_actor_user_id) then
    raise exception 'Only the shift opener or restaurant management can void a paid-out';
  end if;

  update public.shift_card_paid_outs set
    voided_at = now(), voided_by_user_id = event_actor_user_id, void_reason = reason_text
  where id = target_paid_out_id and restaurant_id = target_restaurant_id and voided_at is null;
  if not found then raise exception 'Paid-out not found or already voided'; end if;

  -- The card payment didn't happen, so a Finance link to it no longer applies.
  update public.finance_paid_out_links set
    removed_at = now(), removed_by = event_actor_user_id, updated_by = event_actor_user_id,
    removal_reason = left('Paid-out voided: ' || reason_text, 300)
  where restaurant_id = target_restaurant_id and card_paid_out_id = target_paid_out_id
    and removed_at is null;
end;
$void_card_paid_out$;

revoke all on function public.finance_card_paid_out_context(uuid, uuid),
  public.link_finance_card_paid_out_to_expense(uuid, uuid, uuid, boolean, text, uuid),
  public.convert_finance_card_paid_out_to_expense(uuid, uuid, uuid, text, text, uuid),
  public.dismiss_finance_card_paid_out(uuid, uuid, text, uuid),
  public.get_finance_unbilled_card_paid_outs(uuid, integer),
  public.void_shift_card_paid_out(uuid, uuid, text, uuid)
from public, anon, authenticated;
grant execute on function public.finance_card_paid_out_context(uuid, uuid),
  public.link_finance_card_paid_out_to_expense(uuid, uuid, uuid, boolean, text, uuid),
  public.convert_finance_card_paid_out_to_expense(uuid, uuid, uuid, text, text, uuid),
  public.dismiss_finance_card_paid_out(uuid, uuid, text, uuid),
  public.get_finance_unbilled_card_paid_outs(uuid, integer),
  public.void_shift_card_paid_out(uuid, uuid, text, uuid)
to service_role;

do $verify_finance_card_paid_out_link_security$
begin
  if exists (select 1 from pg_policies where schemaname = 'public'
    and tablename in ('finance_paid_out_links', 'shift_card_paid_outs')
    and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')) then
    raise exception 'Paid-out write policy detected';
  end if;
end;
$verify_finance_card_paid_out_link_security$;

comment on table public.finance_paid_out_links is
  'One-to-one links between shift cash or card paid-outs and finance expenses, or a dismissal. Never changes shift cash math.';

notify pgrst, 'reload schema';

commit;

-- Rollback: remove card links first (delete from finance_paid_out_links where
-- paid_out_kind = 'card', after exporting them). Then drop the five card
-- finance functions, re-apply void_shift_card_paid_out from 20261217090000,
-- drop index finance_paid_out_links_active_card_paid_out, constraints
-- finance_paid_out_links_source and finance_paid_out_links_card_paid_out_tenant_fk,
-- columns card_paid_out_id and paid_out_kind, set paid_out_id not null, and
-- drop constraint shift_card_paid_outs_id_restaurant_unique.
