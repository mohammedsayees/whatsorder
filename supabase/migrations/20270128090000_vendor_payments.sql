-- Vendor payments: phase 3A (docs/VENDORS_PHASE3.md).
--
-- A bill can have several payments, and a payment can cover several bills.
-- 1. finance_payments: a payment made outside a shift, and finance_payment_bills:
--    the bills it covers. Never deleted or edited, only voided.
-- 2. finance_paid_out_links gains applied_fils (how much of the shift payment
--    pays this bill), unused_fils (how much was explained instead) and paid_on.
--    The "one bill per payment" and "one payment per bill" indexes go.
-- 3. finance_expenses keeps payment_status, payment_method, paid_on and
--    paid_amount_fils as a summary. Triggers work it out from 1 and 2.
-- 4. Existing functions keep their names and arguments, so the app released
--    before this migration keeps working.
--
-- CHANGED: undoing a match, or voiding a paid-out, now makes the bill unpaid
-- again. Before, it stayed paid.
--
-- Bills, amounts, dates, shift totals and closed reports are NOT touched. The
-- migration stops if "cash paid" would differ for any restaurant on any day.

begin;
set local lock_timeout = '5s';

alter table public.finance_audit_events
  drop constraint finance_audit_events_entity_type_check;
alter table public.finance_audit_events
  add constraint finance_audit_events_entity_type_check check (entity_type in (
    'expense', 'category', 'recurring_cost', 'role_permissions', 'finance_settings',
    'ingredient', 'purchase_price', 'recipe', 'order_channel', 'pilot_enrollment',
    'paid_out_link', 'vendor', 'paid_out_vendor', 'payment'
  ));

create table public.finance_payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  amount_fils bigint not null check (amount_fils > 0),
  -- Date and method can be missing only when a bill form left them out.
  paid_on date,
  method text check (method in ('bank_transfer', 'card', 'cash', 'other')),
  reference text check (reference is null or char_length(btrim(reference)) between 1 and 100),
  -- One per opened form, so pressing Save twice saves once.
  request_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references auth.users(id) on delete set null,
  void_reason text check (void_reason is null or char_length(btrim(void_reason)) between 1 and 300),
  constraint finance_payments_id_restaurant_unique unique (id, restaurant_id),
  constraint finance_payments_request_unique unique (restaurant_id, request_id),
  constraint finance_payments_void_valid check ((voided_at is null) = (void_reason is null))
);
create index finance_payments_restaurant_paid_on on public.finance_payments(restaurant_id, paid_on desc);

create table public.finance_payment_bills (
  payment_id uuid not null,
  expense_id uuid not null,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  applied_fils bigint not null check (applied_fils > 0),
  primary key (payment_id, expense_id),
  -- NO ACTION, so permanently deleting a restaurant still cascades.
  constraint finance_payment_bills_payment_tenant_fk
    foreign key (payment_id, restaurant_id) references public.finance_payments(id, restaurant_id),
  constraint finance_payment_bills_expense_tenant_fk
    foreign key (expense_id, restaurant_id) references public.finance_expenses(id, restaurant_id)
);
create index finance_payment_bills_expense on public.finance_payment_bills(expense_id);
create index finance_payment_bills_restaurant on public.finance_payment_bills(restaurant_id);

alter table public.finance_payments enable row level security;
alter table public.finance_payment_bills enable row level security;
create policy finance_payments_permitted_read on public.finance_payments
  for select to authenticated using (public.has_finance_permission(restaurant_id, 'view'));
create policy finance_payment_bills_permitted_read on public.finance_payment_bills
  for select to authenticated using (public.has_finance_permission(restaurant_id, 'view'));
revoke all on public.finance_payments, public.finance_payment_bills from public, anon, authenticated, service_role;
-- Written only by the functions below, not even directly by the server.
grant select on public.finance_payments, public.finance_payment_bills to authenticated, service_role;

-- Matches to shift paid-outs.
alter table public.finance_paid_out_links
  add column applied_fils bigint not null default 0 check (applied_fils >= 0),
  add column unused_fils bigint not null default 0 check (unused_fils >= 0),
  add column paid_on date;
alter table public.finance_paid_out_links disable trigger user;
update public.finance_paid_out_links link set
  applied_fils = least(link.paid_out_amount_fils, link.expense_total_fils),
  unused_fils = greatest(link.paid_out_amount_fils - link.expense_total_fils, 0),
  paid_on = expense.paid_on
from public.finance_expenses expense
where link.status = 'linked' and expense.id = link.expense_id
  and expense.restaurant_id = link.restaurant_id;
update public.finance_paid_out_links set unused_fils = paid_out_amount_fils
where status = 'dismissed';
alter table public.finance_paid_out_links enable trigger user;
alter table public.finance_paid_out_links
  drop constraint finance_paid_out_links_shape,
  add constraint finance_paid_out_links_shape check (
    (
      status = 'linked'
      and expense_id is not null
      and expense_total_fils is not null
      and difference_fils = paid_out_amount_fils - expense_total_fils
      and applied_fils between 1 and expense_total_fils
      and applied_fils + unused_fils <= paid_out_amount_fils
      and (unused_fils = 0 or mismatch_reason is not null)
      and dismiss_reason is null
    )
    or (
      status = 'dismissed'
      and expense_id is null
      and expense_total_fils is null
      and difference_fils is null
      and mismatch_reason is null
      and dismiss_reason is not null
      and applied_fils = 0
      and unused_fils between 1 and paid_out_amount_fils
    )
  );
drop index public.finance_paid_out_links_active_paid_out;
drop index public.finance_paid_out_links_active_card_paid_out;
drop index public.finance_paid_out_links_active_expense;
create unique index finance_paid_out_links_active_cash_pair
  on public.finance_paid_out_links(paid_out_id, expense_id)
  where removed_at is null and paid_out_id is not null and expense_id is not null;
create unique index finance_paid_out_links_active_card_pair
  on public.finance_paid_out_links(card_paid_out_id, expense_id)
  where removed_at is null and card_paid_out_id is not null and expense_id is not null;
create index finance_paid_out_links_active_cash
  on public.finance_paid_out_links(paid_out_id) where removed_at is null and paid_out_id is not null;
create index finance_paid_out_links_active_card
  on public.finance_paid_out_links(card_paid_out_id) where removed_at is null and card_paid_out_id is not null;
create index finance_paid_out_links_active_bill
  on public.finance_paid_out_links(expense_id) where removed_at is null and expense_id is not null;

-- Existing paid bills without a match get their one payment.
with bill as materialized (
  select gen_random_uuid() as payment_id, expense.id, expense.restaurant_id,
    case expense.payment_status when 'paid' then expense.total_fils else expense.paid_amount_fils end as fils,
    expense.paid_on, expense.payment_method, expense.created_by, expense.created_at
  from public.finance_expenses expense
  where expense.status <> 'void'
    and (expense.payment_status = 'paid' or expense.paid_amount_fils is not null)
    and not exists (
      select 1 from public.finance_paid_out_links link
      where link.expense_id = expense.id and link.removed_at is null
    )
), payment as (
  insert into public.finance_payments (id, restaurant_id, amount_fils, paid_on, method, created_by, created_at)
  select payment_id, restaurant_id, fils, paid_on, payment_method, created_by, created_at from bill
)
insert into public.finance_payment_bills (payment_id, expense_id, restaurant_id, applied_fils)
select payment_id, id, restaurant_id, fils from bill;

-- Every payment of every bill, from a shift or not.
create view public.finance_bill_payments with (security_invoker = true) as
  select link.restaurant_id, link.expense_id, link.paid_out_kind as kind, link.id as entry_id,
    link.applied_fils, link.paid_on, link.paid_out_kind as method
  from public.finance_paid_out_links link
  where link.removed_at is null and link.status = 'linked'
  union all
  select covered.restaurant_id, covered.expense_id, 'payment', payment.id,
    covered.applied_fils, payment.paid_on, payment.method
  from public.finance_payment_bills covered
  join public.finance_payments payment
    on payment.id = covered.payment_id and payment.restaurant_id = covered.restaurant_id
  where payment.voided_at is null;
revoke all on public.finance_bill_payments from public, anon, authenticated, service_role;
grant select on public.finance_bill_payments to service_role;

-- What a bill's own payment fields must say.
create or replace function public.finance_bill_summary(target_restaurant_id uuid, target_expense_id uuid)
returns table (paid_fils bigint, paid_on date, method text)
language sql
stable
security invoker
set search_path = public
as $finance_bill_summary$
  select coalesce(sum(payment.applied_fils), 0)::bigint, max(payment.paid_on),
    case when count(distinct coalesce(payment.method, '')) > 1 then 'other' else min(payment.method) end
  from public.finance_bill_payments payment
  where payment.restaurant_id = target_restaurant_id and payment.expense_id = target_expense_id;
$finance_bill_summary$;

-- Stop here if anything about the past would change.
do $same_money$
begin
  if exists (
    with before as (
      select restaurant_id, paid_on, sum(case when payment_status = 'partial' and paid_amount_fils is not null
        then paid_amount_fils else total_fils end) as fils
      from public.finance_expenses where status = 'approved' and paid_on is not null
      group by restaurant_id, paid_on
    ), after as (
      select payment.restaurant_id, payment.paid_on, sum(payment.applied_fils) as fils
      from public.finance_bill_payments payment
      join public.finance_expenses expense
        on expense.id = payment.expense_id and expense.restaurant_id = payment.restaurant_id
      where expense.status = 'approved' and payment.paid_on is not null
      group by payment.restaurant_id, payment.paid_on
    )
    select 1 from before full join after using (restaurant_id, paid_on)
    where before.fils is distinct from after.fils
  ) then
    raise exception 'Cash paid would change for past bills';
  end if;
  if exists (
    select 1 from public.finance_expenses expense
    cross join lateral public.finance_bill_summary(expense.restaurant_id, expense.id) summary
    where expense.status <> 'void' and (
      (expense.payment_status = 'paid' and summary.paid_fils <> expense.total_fils)
      or (expense.payment_status = 'partial' and summary.paid_fils <> coalesce(expense.paid_amount_fils, 0))
      or (expense.payment_status = 'unpaid' and summary.paid_fils <> 0)
      or (expense.payment_status <> 'unpaid' and (summary.paid_on, summary.method)
        is distinct from (expense.paid_on, expense.payment_method))
    )
  ) then
    raise exception 'A bill does not agree with its payments';
  end if;
end;
$same_money$;

-- Writes the summary to the bill. Locks the bill and refuses paying it twice.
create or replace function public.sync_finance_expense_payment(
  target_restaurant_id uuid,
  target_expense_id uuid,
  event_actor_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $sync_finance_expense_payment$
declare
  bill public.finance_expenses%rowtype;
  summary record;
  new_status text;
begin
  select * into bill from public.finance_expenses
  where id = target_expense_id and restaurant_id = target_restaurant_id
  for update;
  if bill.id is null or bill.status = 'void' then return; end if;
  select * into summary from public.finance_bill_summary(target_restaurant_id, target_expense_id);
  if summary.paid_fils > bill.total_fils then
    raise exception 'This is more than what is left on the bill';
  end if;
  new_status := case summary.paid_fils when 0 then 'unpaid' when bill.total_fils then 'paid' else 'partial' end;
  update public.finance_expenses set
    payment_status = new_status,
    paid_amount_fils = case new_status when 'partial' then summary.paid_fils end,
    paid_on = summary.paid_on,
    payment_method = summary.method,
    updated_by = coalesce(event_actor_user_id, updated_by)
  where id = bill.id and restaurant_id = target_restaurant_id
    and (payment_status, paid_amount_fils, paid_on, payment_method) is distinct from
      (new_status, case new_status when 'partial' then summary.paid_fils end, summary.paid_on, summary.method);
end;
$sync_finance_expense_payment$;

create or replace function public.sync_bill_of_paid_out_link()
returns trigger
language plpgsql
security definer
set search_path = public
as $sync_bill_of_paid_out_link$
declare
  used_fils bigint;
begin
  if tg_op = 'INSERT' then
    -- The function that added the match has the paid-out locked.
    select sum(applied_fils + unused_fils) into used_fils from public.finance_paid_out_links
    where restaurant_id = new.restaurant_id and removed_at is null
      and (paid_out_id = new.paid_out_id or card_paid_out_id = new.card_paid_out_id);
    if used_fils > new.paid_out_amount_fils then
      raise exception 'This paid-out is already linked or dismissed';
    end if;
  end if;
  if new.expense_id is not null then
    perform public.sync_finance_expense_payment(new.restaurant_id, new.expense_id, new.updated_by);
  end if;
  return null;
end;
$sync_bill_of_paid_out_link$;
create trigger finance_paid_out_links_sync_bill
after insert or update of removed_at on public.finance_paid_out_links
for each row execute function public.sync_bill_of_paid_out_link();

-- What is left of a paid-out. Zero once it is used, explained or dismissed.
create or replace function public.paid_out_rest_fils(
  target_restaurant_id uuid,
  requested_kind text,
  target_paid_out_id uuid,
  paid_out_fils bigint
)
returns bigint
language sql
stable
security invoker
set search_path = public
as $paid_out_rest_fils$
  select greatest(paid_out_fils - coalesce(sum(applied_fils + unused_fils), 0), 0)::bigint
  from public.finance_paid_out_links
  where restaurant_id = target_restaurant_id and removed_at is null
    and case requested_kind when 'card' then card_paid_out_id = target_paid_out_id
      else paid_out_id = target_paid_out_id end;
$paid_out_rest_fils$;

-- Internal: one payment outside a shift. Callers have locked and checked the bills.
create or replace function public.insert_finance_payment(
  target_restaurant_id uuid,
  covered_bills jsonb,
  requested_paid_on date,
  requested_method text,
  requested_reference text,
  requested_request_id uuid,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $insert_finance_payment$
declare
  payment_row public.finance_payments%rowtype;
  bill record;
begin
  insert into public.finance_payments (
    restaurant_id, amount_fils, paid_on, method, reference, request_id, created_by
  ) select target_restaurant_id, sum((item->>'applied_fils')::bigint), requested_paid_on,
      requested_method, requested_reference, requested_request_id, event_actor_user_id
    from jsonb_array_elements(covered_bills) item
  returning * into payment_row;
  insert into public.finance_payment_bills (payment_id, expense_id, restaurant_id, applied_fils)
  select payment_row.id, (item->>'expense_id')::uuid, target_restaurant_id, (item->>'applied_fils')::bigint
  from jsonb_array_elements(covered_bills) item;
  for bill in
    select expense_id from public.finance_payment_bills where payment_id = payment_row.id order by expense_id
  loop
    perform public.sync_finance_expense_payment(target_restaurant_id, bill.expense_id, event_actor_user_id);
  end loop;
  insert into public.finance_audit_events (
    restaurant_id, entity_type, entity_id, actor_id, action, after_state
  ) values (
    target_restaurant_id, 'payment', payment_row.id, event_actor_user_id, 'insert',
    to_jsonb(payment_row) || jsonb_build_object('bills', covered_bills)
  );
  return payment_row.id;
end;
$insert_finance_payment$;

-- Internal: undo one payment. Every bill it covers opens again.
create or replace function public.void_payment_row(
  target_restaurant_id uuid,
  target_payment_id uuid,
  requested_reason text,
  event_actor_user_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $void_payment_row$
declare
  payment_row public.finance_payments%rowtype;
  bill record;
  bill_count integer := 0;
begin
  -- Bills first, in id order: the lock order of recording a payment.
  perform 1 from public.finance_expenses
  where restaurant_id = target_restaurant_id and id in (
    select expense_id from public.finance_payment_bills
    where payment_id = target_payment_id and restaurant_id = target_restaurant_id
  ) order by id for update;
  select * into payment_row from public.finance_payments
  where id = target_payment_id and restaurant_id = target_restaurant_id for update;
  if payment_row.id is null then raise exception 'Payment not found'; end if;
  if payment_row.voided_at is not null then raise exception 'This payment was already undone'; end if;
  update public.finance_payments
  set voided_at = now(), voided_by = event_actor_user_id, void_reason = requested_reason
  where id = target_payment_id;
  for bill in
    select expense_id from public.finance_payment_bills where payment_id = target_payment_id order by expense_id
  loop
    bill_count := bill_count + 1;
    perform public.sync_finance_expense_payment(target_restaurant_id, bill.expense_id, event_actor_user_id);
  end loop;
  insert into public.finance_audit_events (
    restaurant_id, entity_type, entity_id, actor_id, action, before_state, after_state
  ) values (
    target_restaurant_id, 'payment', target_payment_id, event_actor_user_id, 'void',
    to_jsonb(payment_row), jsonb_build_object('void_reason', requested_reason)
  );
  return bill_count;
end;
$void_payment_row$;

-- Internal: undo a bill's payments outside a shift, if they are only for this bill.
create or replace function public.void_payments_of_bill(
  target_restaurant_id uuid,
  target_expense_id uuid,
  requested_reason text,
  event_actor_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $void_payments_of_bill$
declare
  payment record;
begin
  for payment in
    select entry_id,
      (select count(*) from public.finance_payment_bills where payment_id = entry_id) as bill_count
    from public.finance_bill_payments
    where restaurant_id = target_restaurant_id and expense_id = target_expense_id and kind = 'payment'
    order by entry_id
  loop
    if payment.bill_count > 1 then
      raise exception 'A payment of this bill also covers other bills';
    end if;
    perform public.void_payment_row(target_restaurant_id, payment.entry_id, requested_reason, event_actor_user_id);
  end loop;
end;
$void_payments_of_bill$;

-- A bill saved as paid or partly paid starts with that payment.
create or replace function public.record_new_bill_payment(
  target_restaurant_id uuid,
  target_expense_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $record_new_bill_payment$
declare
  bill public.finance_expenses%rowtype;
begin
  select * into bill from public.finance_expenses
  where id = target_expense_id and restaurant_id = target_restaurant_id;
  if exists (
    select 1 from public.finance_bill_payments
    where restaurant_id = target_restaurant_id and expense_id = target_expense_id
  ) then
    return;
  end if;
  perform public.insert_finance_payment(
    target_restaurant_id,
    jsonb_build_array(jsonb_build_object('expense_id', bill.id, 'applied_fils',
      case bill.payment_status when 'paid' then bill.total_fils else bill.paid_amount_fils end)),
    bill.paid_on, bill.payment_method, null, null, coalesce(bill.updated_by, bill.created_by)
  );
end;
$record_new_bill_payment$;

create or replace function public.start_finance_expense_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $start_finance_expense_payment$
begin
  perform public.record_new_bill_payment(new.restaurant_id, new.id);
  return null;
end;
$start_finance_expense_payment$;
create trigger finance_expenses_start_payment
after insert on public.finance_expenses
for each row when (new.status <> 'void' and (new.payment_status = 'paid' or new.paid_amount_fils is not null))
execute function public.start_finance_expense_payment();

-- One payment outside a shift, for one or more bills of one vendor.
create or replace function public.record_finance_payment(
  target_restaurant_id uuid,
  requested_bills jsonb,
  requested_paid_on date,
  requested_method text,
  requested_reference text,
  requested_request_id uuid,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $record_finance_payment$
declare
  reference_text text := nullif(btrim(coalesce(requested_reference, '')), '');
  wanted record;
  bill public.finance_expenses%rowtype;
  first_vendor_id uuid;
  bill_count integer;
  existing_id uuid;
  is_same boolean;
begin
  perform public.require_finance_actor(target_restaurant_id, event_actor_user_id, 'approve');
  if requested_method is null or requested_method not in ('bank_transfer', 'card', 'cash', 'other') then
    raise exception 'Choose how it was paid';
  end if;
  if requested_paid_on is null or requested_paid_on > (
    select (now() at time zone time_zone)::date from public.restaurants where id = target_restaurant_id
  ) then
    raise exception 'The paid date can''t be in the future';
  end if;
  if char_length(reference_text) > 100 then
    raise exception 'The reference can be up to 100 characters';
  end if;
  bill_count := case when jsonb_typeof(requested_bills) = 'array' then jsonb_array_length(requested_bills) else 0 end;
  if bill_count not between 1 and 100 then raise exception 'Choose the bills to pay'; end if;

  perform 1 from public.finance_expenses
  where restaurant_id = target_restaurant_id
    and id in (select (item->>'expense_id')::uuid from jsonb_array_elements(requested_bills) item)
  order by id for update;
  -- After the locks: a second press of Save waits here and finds the first.
  if requested_request_id is not null then
    select payment.id, payment.voided_at is null
        and (payment.paid_on, payment.method) = (requested_paid_on, requested_method)
        and (select jsonb_object_agg(expense_id, applied_fils) from public.finance_payment_bills
          where payment_id = payment.id)
          = (select jsonb_object_agg(item->>'expense_id', (item->>'applied_fils')::bigint)
            from jsonb_array_elements(requested_bills) item)
    into existing_id, is_same from public.finance_payments payment
    where payment.restaurant_id = target_restaurant_id and payment.request_id = requested_request_id;
    if existing_id is not null then
      -- An old form opened again with "back" must not look saved.
      if is_same is not true then raise exception 'This payment form was already used'; end if;
      return existing_id;
    end if;
  end if;

  for wanted in
    select (item->>'expense_id')::uuid as expense_id, (item->>'applied_fils')::bigint as fils,
      row_number() over () as position
    from jsonb_array_elements(requested_bills) item
  loop
    select * into bill from public.finance_expenses
    where id = wanted.expense_id and restaurant_id = target_restaurant_id;
    if bill.id is null or bill.status = 'void' then raise exception 'This bill was deleted'; end if;
    if bill.status <> 'approved' then raise exception 'Check this bill first'; end if;
    if wanted.fils is null or wanted.fils <= 0 then raise exception 'Enter how much was paid'; end if;
    if wanted.fils > bill.total_fils - (
      select paid_fils from public.finance_bill_summary(target_restaurant_id, bill.id)
    ) then
      raise exception 'This is more than what is left on the bill';
    end if;
    if wanted.position = 1 then
      first_vendor_id := bill.vendor_id;
    end if;
    if bill_count > 1 and (bill.vendor_id is null or bill.vendor_id <> first_vendor_id or first_vendor_id is null) then
      raise exception 'Choose bills from one vendor';
    end if;
  end loop;
  return public.insert_finance_payment(
    target_restaurant_id, requested_bills, requested_paid_on, requested_method,
    reference_text, requested_request_id, event_actor_user_id
  );
end;
$record_finance_payment$;

create or replace function public.void_finance_payment(
  target_restaurant_id uuid,
  target_payment_id uuid,
  requested_reason text,
  event_actor_user_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $void_finance_payment$
declare
  reason_text text := nullif(btrim(coalesce(requested_reason, '')), '');
begin
  perform public.require_finance_actor(target_restaurant_id, event_actor_user_id, 'approve');
  if reason_text is null or char_length(reason_text) > 300 then
    raise exception 'Give a reason of up to 300 characters';
  end if;
  return public.void_payment_row(target_restaurant_id, target_payment_id, reason_text, event_actor_user_id);
end;
$void_finance_payment$;

-- Use a shift payment on one or more bills. Each item: expense_id, applied_fils,
-- and replace_payment when the bill was already marked as paid with this same
-- money. Anything not used needs a reason. Returns what was left unused.
create or replace function public.apply_paid_out_to_bills(
  target_restaurant_id uuid,
  requested_kind text,
  target_paid_out_id uuid,
  requested_bills jsonb,
  requested_unused_reason text,
  event_actor_user_id uuid
)
returns bigint
language plpgsql
security definer
set search_path = public
as $apply_paid_out_to_bills$
declare
  context record;
  reason_text text := nullif(btrim(coalesce(requested_unused_reason, '')), '');
  rest_fils bigint;
  unused bigint;
  wanted record;
  bill public.finance_expenses%rowtype;
begin
  perform public.require_finance_actor(target_restaurant_id, event_actor_user_id, 'approve');
  if requested_kind is null or requested_kind not in ('cash', 'card') then
    raise exception 'Choose cash or card';
  end if;
  if jsonb_typeof(requested_bills) is distinct from 'array'
     or jsonb_array_length(requested_bills) not between 1 and 100 then
    raise exception 'Choose the bills to pay';
  end if;
  if char_length(reason_text) > 300 then
    raise exception 'Give a reason of up to 300 characters';
  end if;
  -- Locks the paid-out, then the bills in id order.
  if requested_kind = 'card' then
    select * into context from public.finance_card_paid_out_context(target_restaurant_id, target_paid_out_id);
  else
    select * into context from public.finance_paid_out_context(target_restaurant_id, target_paid_out_id);
  end if;
  rest_fils := public.paid_out_rest_fils(
    target_restaurant_id, requested_kind, target_paid_out_id, context.paid_out_amount_fils);
  if rest_fils = 0 then raise exception 'This paid-out is already linked or dismissed'; end if;
  perform 1 from public.finance_expenses
  where restaurant_id = target_restaurant_id
    and id in (select (item->>'expense_id')::uuid from jsonb_array_elements(requested_bills) item)
  order by id for update;

  select rest_fils - sum((item->>'applied_fils')::bigint) into unused
  from jsonb_array_elements(requested_bills) item;
  if unused is null or unused < 0 then
    raise exception 'This is more than what is left of the paid-out';
  end if;
  if unused > 0 and reason_text is null then
    raise exception 'Say what the rest of the paid-out was for';
  end if;

  for wanted in
    select (item->>'expense_id')::uuid as expense_id, (item->>'applied_fils')::bigint as fils,
      coalesce((item->>'replace_payment')::boolean, false) as replaces,
      row_number() over () as position
    from jsonb_array_elements(requested_bills) item
  loop
    select * into bill from public.finance_expenses
    where id = wanted.expense_id and restaurant_id = target_restaurant_id;
    if bill.id is null or bill.status = 'void' then raise exception 'This bill was deleted'; end if;
    if wanted.fils is null or wanted.fils <= 0 then raise exception 'Enter how much was paid'; end if;
    if wanted.replaces then
      perform public.void_payments_of_bill(
        target_restaurant_id, bill.id, 'Replaced by a shift payment', event_actor_user_id);
    end if;
    if wanted.fils > bill.total_fils - (
      select paid_fils from public.finance_bill_summary(target_restaurant_id, bill.id)
    ) then
      raise exception 'This is more than what is left on the bill';
    end if;
    insert into public.finance_paid_out_links (
      restaurant_id, paid_out_kind, paid_out_id, card_paid_out_id, expense_id, status,
      paid_out_amount_fils, expense_total_fils, difference_fils, applied_fils, unused_fils,
      mismatch_reason, paid_on, created_by, updated_by
    ) values (
      target_restaurant_id, requested_kind,
      case when requested_kind = 'cash' then target_paid_out_id end,
      case when requested_kind = 'card' then target_paid_out_id end,
      bill.id, 'linked', context.paid_out_amount_fils, bill.total_fils,
      context.paid_out_amount_fils - bill.total_fils, wanted.fils,
      case when wanted.position = 1 then unused else 0 end,
      case when wanted.position = 1 and unused > 0 then reason_text end,
      context.business_date, event_actor_user_id, event_actor_user_id
    );
  end loop;
  return unused;
end;
$apply_paid_out_to_bills$;

-- Internal: one paid-out to one bill, as the functions below always did it: a
-- reason whenever the amounts differ, and it takes the place of a payment that
-- was typed in for the same bill.
create or replace function public.link_paid_out_to_one_bill(
  target_restaurant_id uuid,
  requested_kind text,
  target_paid_out_id uuid,
  target_expense_id uuid,
  confirm_mismatch boolean,
  requested_mismatch_reason text,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $link_paid_out_to_one_bill$
declare
  context record;
  bill public.finance_expenses%rowtype;
  mismatch_text text := nullif(btrim(coalesce(requested_mismatch_reason, '')), '');
  rest_fils bigint;
  left_fils bigint;
  new_link_id uuid;
begin
  if requested_kind = 'card' then
    select * into context from public.finance_card_paid_out_context(target_restaurant_id, target_paid_out_id);
  else
    select * into context from public.finance_paid_out_context(target_restaurant_id, target_paid_out_id);
  end if;
  rest_fils := public.paid_out_rest_fils(
    target_restaurant_id, requested_kind, target_paid_out_id, context.paid_out_amount_fils);
  if rest_fils = 0 then raise exception 'This paid-out is already linked or dismissed'; end if;
  select * into bill from public.finance_expenses
  where id = target_expense_id and restaurant_id = target_restaurant_id
  for update;
  if bill.id is null or bill.status = 'void' then raise exception 'Expense not found or voided'; end if;

  left_fils := bill.total_fils - (
    select paid_fils from public.finance_bill_summary(target_restaurant_id, bill.id));
  if left_fils < least(rest_fils, bill.total_fils) and not exists (
    select 1 from public.finance_bill_payments
    where restaurant_id = target_restaurant_id and expense_id = bill.id and kind <> 'payment'
  ) then
    perform public.void_payments_of_bill(
      target_restaurant_id, bill.id, 'Replaced by a shift payment', event_actor_user_id);
    left_fils := bill.total_fils;
  end if;
  if left_fils = 0 then raise exception 'This expense is already linked to another paid-out'; end if;
  if rest_fils <> left_fils and (confirm_mismatch is not true or mismatch_text is null) then
    raise exception 'Amounts differ: confirm the mismatch and give a reason';
  end if;
  if char_length(mismatch_text) > 300 then
    raise exception 'Mismatch reason must be 300 characters or fewer';
  end if;

  insert into public.finance_paid_out_links (
    restaurant_id, paid_out_kind, paid_out_id, card_paid_out_id, expense_id, status,
    paid_out_amount_fils, expense_total_fils, difference_fils, applied_fils, unused_fils,
    mismatch_reason, paid_on, created_by, updated_by
  ) values (
    target_restaurant_id, requested_kind,
    case when requested_kind = 'cash' then target_paid_out_id end,
    case when requested_kind = 'card' then target_paid_out_id end,
    bill.id, 'linked', context.paid_out_amount_fils, bill.total_fils,
    context.paid_out_amount_fils - bill.total_fils, least(rest_fils, left_fils),
    greatest(rest_fils - left_fils, 0),
    case when rest_fils <> left_fils then mismatch_text end,
    context.business_date, event_actor_user_id, event_actor_user_id
  ) returning id into new_link_id;
  return new_link_id;
end;
$link_paid_out_to_one_bill$;

create or replace function public.link_finance_paid_out_to_expense(
  target_restaurant_id uuid,
  target_paid_out_id uuid,
  target_expense_id uuid,
  confirm_mismatch boolean,
  requested_mismatch_reason text,
  event_actor_user_id uuid
)
returns uuid
language sql
security invoker
set search_path = public
as $link_finance_paid_out_to_expense$
  select public.link_paid_out_to_one_bill(target_restaurant_id, 'cash', target_paid_out_id,
    target_expense_id, confirm_mismatch, requested_mismatch_reason, event_actor_user_id);
$link_finance_paid_out_to_expense$;

create or replace function public.link_finance_card_paid_out_to_expense(
  target_restaurant_id uuid,
  target_card_paid_out_id uuid,
  target_expense_id uuid,
  confirm_mismatch boolean,
  requested_mismatch_reason text,
  event_actor_user_id uuid
)
returns uuid
language sql
security invoker
set search_path = public
as $link_finance_card_paid_out_to_expense$
  select public.link_paid_out_to_one_bill(target_restaurant_id, 'card', target_card_paid_out_id,
    target_expense_id, confirm_mismatch, requested_mismatch_reason, event_actor_user_id);
$link_finance_card_paid_out_to_expense$;

-- As before for the released app: the whole of an unpaid bill.
create or replace function public.mark_finance_expense_paid(
  target_restaurant_id uuid,
  target_expense_id uuid,
  requested_paid_on date,
  requested_payment_method text,
  event_actor_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $mark_finance_expense_paid$
declare
  bill public.finance_expenses%rowtype;
begin
  perform public.require_finance_actor(target_restaurant_id, event_actor_user_id, 'approve');
  select * into bill from public.finance_expenses
  where id = target_expense_id and restaurant_id = target_restaurant_id
  for update;
  if bill.id is null or bill.status = 'void' then raise exception 'This bill was deleted'; end if;
  if bill.status = 'approved' and bill.payment_status <> 'unpaid' then
    raise exception 'This bill is already paid or partly paid';
  end if;
  perform public.record_finance_payment(
    target_restaurant_id,
    jsonb_build_array(jsonb_build_object('expense_id', bill.id, 'applied_fils', bill.total_fils)),
    requested_paid_on, requested_payment_method, null, null, event_actor_user_id
  );
end;
$mark_finance_expense_paid$;

create or replace function public.undo_finance_expense_paid(
  target_restaurant_id uuid,
  target_expense_id uuid,
  event_actor_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $undo_finance_expense_paid$
declare
  bill public.finance_expenses%rowtype;
begin
  perform public.require_finance_actor(target_restaurant_id, event_actor_user_id, 'approve');
  select * into bill from public.finance_expenses
  where id = target_expense_id and restaurant_id = target_restaurant_id
  for update;
  if bill.id is null or bill.status = 'void' then raise exception 'This bill was deleted'; end if;
  if bill.status <> 'approved' or bill.payment_status <> 'paid' then
    raise exception 'This bill is not marked as paid';
  end if;
  if exists (
    select 1 from public.finance_paid_out_links
    where restaurant_id = target_restaurant_id and expense_id = target_expense_id
      and removed_at is null
  ) then
    raise exception 'This bill is matched to a shift payment';
  end if;
  perform public.void_payments_of_bill(
    target_restaurant_id, target_expense_id, 'Undone on the bill', event_actor_user_id);
end;
$undo_finance_expense_paid$;

-- A bill's payments, newest first, with the other bills each one also paid.
create or replace function public.get_finance_bill_payments(target_restaurant_id uuid, target_expense_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $get_finance_bill_payments$
  select coalesce(jsonb_agg(jsonb_build_object(
    'kind', payment.kind, 'id', payment.entry_id, 'fils', payment.applied_fils,
    'paid_on', payment.paid_on, 'method', payment.method,
    'whole_fils', coalesce(outside.amount_fils, link.paid_out_amount_fils),
    'reference', outside.reference,
    'recorded_by', coalesce(outside.created_by, link.created_by),
    'also_paid', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', other.id, 'invoice_number', other.invoice_number, 'description', other.description
      ) order by other.incurred_on, other.id), '[]'::jsonb)
      from public.finance_expenses other
      where other.restaurant_id = target_restaurant_id and other.id <> target_expense_id and (
        other.id in (select expense_id from public.finance_payment_bills where payment_id = outside.id)
        or other.id in (
          select sibling.expense_id from public.finance_paid_out_links sibling
          where sibling.restaurant_id = target_restaurant_id and sibling.removed_at is null
            and (sibling.paid_out_id = link.paid_out_id or sibling.card_paid_out_id = link.card_paid_out_id)
        )
      )
    )
  ) order by payment.paid_on desc nulls last, coalesce(outside.created_at, link.created_at) desc), '[]'::jsonb)
  from public.finance_bill_payments payment
  left join public.finance_payments outside
    on payment.kind = 'payment' and outside.id = payment.entry_id
  left join public.finance_paid_out_links link
    on payment.kind <> 'payment' and link.id = payment.entry_id
  where payment.restaurant_id = target_restaurant_id and payment.expense_id = target_expense_id;
$get_finance_bill_payments$;

-- "Cash paid" of a period: each payment on its own date.
create or replace function public.get_finance_cash_paid(
  target_restaurant_id uuid,
  period_start date,
  period_end date
)
returns bigint
language sql
stable
security invoker
set search_path = public
as $get_finance_cash_paid$
  select coalesce(sum(payment.applied_fils), 0)::bigint
  from public.finance_bill_payments payment
  join public.finance_expenses expense
    on expense.id = payment.expense_id and expense.restaurant_id = payment.restaurant_id
  where payment.restaurant_id = target_restaurant_id
    and expense.status = 'approved'
    and payment.paid_on between period_start and period_end;
$get_finance_cash_paid$;

-- As before, but with every bill's payments. "Not paid yet" includes what is
-- left on partly paid bills.
create or replace function public.get_vendor_bills(
  target_restaurant_id uuid,
  target_vendor_id uuid,
  page_limit integer default 20,
  page_offset integer default 0
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $get_vendor_bills$
  with context as (
    select restaurant.time_zone,
      date_trunc('year', now() at time zone restaurant.time_zone)::date as year_start,
      settings.paid_out_tracking_from as tracked_from
    from public.restaurants restaurant
    left join public.finance_settings settings on settings.restaurant_id = restaurant.id
    where restaurant.id = target_restaurant_id
  ), bills as (
    select expense.id, expense.incurred_on, expense.invoice_number, expense.description,
      expense.total_fils, expense.status, expense.payment_status, expense.payment_method,
      expense.paid_on, expense.paid_amount_fils, expense.source_document_id, expense.created_at,
      coalesce(expense.paid_on, expense.incurred_on) as counted_on,
      paid.payment_count, paid.matched_kind, paid.only_payment_id
    from public.finance_expenses expense
    cross join lateral (
      select count(*) as payment_count,
        min(payment.kind) filter (where payment.kind <> 'payment') as matched_kind,
        case when count(*) = 1 and min(payment.kind) = 'payment'
          then min(payment.entry_id::text)::uuid end as only_payment_id
      from public.finance_bill_payments payment
      where payment.restaurant_id = expense.restaurant_id and payment.expense_id = expense.id
    ) paid
    where expense.restaurant_id = target_restaurant_id
      and expense.vendor_id = target_vendor_id
      and expense.status <> 'void'
  ), paid_other_ways as (
    select payment.expense_id, payment.applied_fils as fils
    from bills
    cross join context
    join public.finance_bill_payments payment
      on payment.restaurant_id = target_restaurant_id and payment.expense_id = bills.id
    where bills.status = 'approved' and payment.kind = 'payment'
      and coalesce(payment.paid_on, bills.incurred_on) >= year_start
      and coalesce(payment.paid_on, bills.incurred_on) < (year_start + interval '1 year')::date
  ), payments as (
    select 'cash' as kind, id, amount, shift_id, recorded_at from public.shift_cash_paid_outs
    where restaurant_id = target_restaurant_id and vendor_id = target_vendor_id and voided_at is null
    union all
    select 'card', id, amount, shift_id, recorded_at from public.shift_card_paid_outs
    where restaurant_id = target_restaurant_id and vendor_id = target_vendor_id and voided_at is null
  ), unmatched_payments as (
    select payment.kind, payment.id, round(payment.amount * 100)::bigint as fils,
      coalesce(business_day.business_date,
        (shift.opened_at at time zone context.time_zone)::date) as paid_on
    from payments payment
    cross join context
    join public.restaurant_shifts shift
      on shift.id = payment.shift_id and shift.restaurant_id = target_restaurant_id
    left join public.business_days business_day
      on business_day.id = shift.business_day_id and business_day.restaurant_id = shift.restaurant_id
    -- Only those the Paid-outs page offers for matching.
    where (payment.recorded_at at time zone context.time_zone)::date >= context.tracked_from
      and not exists (
        select 1 from public.finance_paid_out_links link
        where link.restaurant_id = target_restaurant_id and link.removed_at is null
          and payment.id = case payment.kind when 'card' then link.card_paid_out_id else link.paid_out_id end
      )
  ), pairs as (
    select bill.id as expense_id, bill.invoice_number, bill.incurred_on, bill.total_fils,
      payment.kind, payment.id as paid_out_id, payment.paid_on,
      abs(payment.paid_on - bill.counted_on) as days_apart
    from bills bill
    join unmatched_payments payment
      on payment.fils = bill.total_fils and abs(payment.paid_on - bill.counted_on) <= 3
    -- One typed-in payment, for this bill only: the shift payment can replace it.
    where bill.status = 'approved' and bill.payment_status = 'paid' and bill.only_payment_id is not null
      and (select count(*) from public.finance_payment_bills where payment_id = bill.only_payment_id) = 1
    order by days_apart, payment.paid_on desc, payment.id
    limit 200
  )
  select jsonb_build_object(
    'total', (select count(*) from bills),
    'paid_other_ways', (select jsonb_build_object(
      'count', count(distinct expense_id), 'fils', coalesce(sum(fils), 0)) from paid_other_ways),
    'unpaid', (select jsonb_build_object(
      'count', count(*) filter (where payment_status = 'unpaid'),
      'fils', coalesce(sum(total_fils - coalesce(paid_amount_fils, 0)), 0))
      from bills where status = 'approved' and payment_status <> 'paid'),
    'partly_paid', (select count(*) from bills where status = 'approved' and payment_status = 'partial'),
    'bills', (select coalesce(jsonb_agg(to_jsonb(page) - 'created_at' - 'counted_on' - 'only_payment_id'
        order by page.incurred_on desc, page.created_at desc, page.id), '[]'::jsonb)
      from (
        select * from bills order by incurred_on desc, created_at desc, id
        limit least(greatest(page_limit, 0), 100) offset greatest(page_offset, 0)
      ) page),
    'same_payment', (select coalesce(jsonb_agg(to_jsonb(pairs) order by days_apart, paid_on desc, paid_out_id), '[]'::jsonb)
      from pairs)
  );
$get_vendor_bills$;

-- The rest is as before, except: a bill is saved as unpaid and the match then
-- pays it, and a paid-out can have a part left.

create or replace function public.create_finance_expense_from_till(
  target_restaurant_id uuid,
  requested_category_id uuid,
  requested_description text,
  requested_supplier_name text,
  requested_incurred_on date,
  requested_subtotal_fils bigint,
  requested_input_vat_fils bigint,
  requested_total_fils bigint,
  requested_vat_inclusive boolean,
  requested_service_period_start date,
  requested_service_period_end date,
  requested_recurring_cost_id uuid,
  target_shift_id uuid,
  allow_same_amount_paid_out boolean,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
set search_path = public
as $create_finance_expense_from_till$
declare
  new_expense_id uuid;
begin
  if not exists (select 1 from public.finance_categories
    where id = requested_category_id and restaurant_id = target_restaurant_id and is_active) then
    raise exception 'Invalid finance category';
  end if;
  if requested_recurring_cost_id is not null and not exists (
    select 1 from public.finance_recurring_costs
    where id = requested_recurring_cost_id and restaurant_id = target_restaurant_id and is_active
  ) then
    raise exception 'Invalid recurring schedule';
  end if;

  insert into public.finance_expenses (
    restaurant_id, category_id, source, description, supplier_name, incurred_on,
    service_period_start, service_period_end, recurring_cost_id,
    subtotal_fils, input_vat_fils, total_fils, vat_inclusive, status,
    payment_status, payment_method, paid_on,
    created_by, updated_by, approved_by, approved_at
  ) values (
    target_restaurant_id, requested_category_id, 'manual', trim(requested_description),
    nullif(trim(coalesce(requested_supplier_name, '')), ''), requested_incurred_on,
    requested_service_period_start, requested_service_period_end, requested_recurring_cost_id,
    requested_subtotal_fils, requested_input_vat_fils, requested_total_fils,
    requested_vat_inclusive, 'approved', 'unpaid', null, null,
    event_actor_user_id, event_actor_user_id, event_actor_user_id, now()
  ) returning id into new_expense_id;

  perform public.finance_pay_expense_from_till(
    target_restaurant_id, new_expense_id, target_shift_id,
    allow_same_amount_paid_out, event_actor_user_id
  );
  return new_expense_id;
end;
$create_finance_expense_from_till$;

create or replace function public.approve_finance_document_from_till(
  target_restaurant_id uuid,
  target_document_id uuid,
  requested_category_id uuid,
  requested_supplier_name text,
  requested_invoice_number text,
  requested_incurred_on date,
  requested_subtotal_fils bigint,
  requested_input_vat_fils bigint,
  requested_total_fils bigint,
  requested_vat_inclusive boolean,
  requested_description text,
  requested_lines jsonb,
  target_shift_id uuid,
  allow_same_amount_paid_out boolean,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
set search_path = public
as $approve_finance_document_from_till$
declare
  new_expense_id uuid;
begin
  -- Refuse a retry of an already-posted document: approve_finance_document
  -- would return the existing expense, which may already be paid another way.
  if exists (select 1 from public.finance_expenses
    where restaurant_id = target_restaurant_id and source_document_id = target_document_id) then
    raise exception 'This bill has already been posted';
  end if;
  new_expense_id := public.approve_finance_document(
    target_restaurant_id, target_document_id, requested_category_id,
    requested_supplier_name, requested_invoice_number, requested_incurred_on,
    requested_subtotal_fils, requested_input_vat_fils, requested_total_fils,
    requested_vat_inclusive, 'unpaid', null, null, requested_description,
    requested_lines, event_actor_user_id
  );
  perform public.finance_pay_expense_from_till(
    target_restaurant_id, new_expense_id, target_shift_id,
    allow_same_amount_paid_out, event_actor_user_id
  );
  return new_expense_id;
end;
$approve_finance_document_from_till$;

create or replace function public.approve_finance_paid_out_receipt(
  target_restaurant_id uuid,
  target_document_id uuid,
  requested_category_id uuid,
  requested_supplier_name text,
  requested_invoice_number text,
  requested_incurred_on date,
  requested_subtotal_fils bigint,
  requested_input_vat_fils bigint,
  requested_total_fils bigint,
  requested_vat_inclusive boolean,
  requested_description text,
  requested_lines jsonb,
  confirm_mismatch boolean,
  requested_mismatch_reason text,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
set search_path = public
as $approve_finance_paid_out_receipt$
declare
  paid_out_id uuid;
  new_expense_id uuid;
begin
  select shift_paid_out_id into paid_out_id from public.finance_documents
  where id = target_document_id and restaurant_id = target_restaurant_id;
  if paid_out_id is null then
    raise exception 'This bill is not a paid-out receipt';
  end if;
  if exists (select 1 from public.finance_expenses
    where restaurant_id = target_restaurant_id and source_document_id = target_document_id) then
    raise exception 'This bill has already been posted';
  end if;
  new_expense_id := public.approve_finance_document(
    target_restaurant_id, target_document_id, requested_category_id,
    requested_supplier_name, requested_invoice_number, requested_incurred_on,
    requested_subtotal_fils, requested_input_vat_fils, requested_total_fils,
    requested_vat_inclusive, 'unpaid', null, null, requested_description,
    requested_lines, event_actor_user_id
  );
  -- Enforces: paid-out not voided, not already linked, Finance on, AED, and
  -- a confirmed reason when the amounts differ. Sets cash / paid or partial.
  perform public.link_finance_paid_out_to_expense(
    target_restaurant_id, paid_out_id, new_expense_id,
    confirm_mismatch, requested_mismatch_reason, event_actor_user_id
  );
  return new_expense_id;
end;
$approve_finance_paid_out_receipt$;

create or replace function public.approve_finance_card_paid_out_receipt(
  target_restaurant_id uuid,
  target_document_id uuid,
  requested_category_id uuid,
  requested_supplier_name text,
  requested_invoice_number text,
  requested_incurred_on date,
  requested_subtotal_fils bigint,
  requested_input_vat_fils bigint,
  requested_total_fils bigint,
  requested_vat_inclusive boolean,
  requested_description text,
  requested_lines jsonb,
  requested_service_period_start date,
  requested_service_period_end date,
  requested_recurring_cost_id uuid,
  confirm_mismatch boolean,
  requested_mismatch_reason text,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
set search_path = public
as $approve_finance_card_paid_out_receipt$
declare
  card_paid_out uuid;
  new_expense_id uuid;
begin
  select shift_card_paid_out_id into card_paid_out from public.finance_documents
  where id = target_document_id and restaurant_id = target_restaurant_id;
  if card_paid_out is null then
    raise exception 'This bill is not a card paid-out receipt';
  end if;
  if exists (select 1 from public.finance_expenses
    where restaurant_id = target_restaurant_id and source_document_id = target_document_id) then
    raise exception 'This bill has already been posted';
  end if;
  new_expense_id := public.approve_finance_document(
    target_restaurant_id, target_document_id, requested_category_id,
    requested_supplier_name, requested_invoice_number, requested_incurred_on,
    requested_subtotal_fils, requested_input_vat_fils, requested_total_fils,
    requested_vat_inclusive, 'unpaid', null, null, requested_description,
    requested_lines, event_actor_user_id
  );
  -- Enforces: paid-out not voided, not already linked, Finance on, AED, and a
  -- confirmed reason when the amounts differ. Sets card / paid or partial and
  -- the paid date to the shift's business date.
  perform public.link_finance_card_paid_out_to_expense(
    target_restaurant_id, card_paid_out, new_expense_id,
    confirm_mismatch, requested_mismatch_reason, event_actor_user_id
  );
  perform public.finance_apply_expense_details(
    target_restaurant_id, new_expense_id, requested_service_period_start,
    requested_service_period_end, requested_recurring_cost_id, null, event_actor_user_id
  );
  return new_expense_id;
end;
$approve_finance_card_paid_out_receipt$;

create or replace function public.finance_apply_expense_details(
  target_restaurant_id uuid,
  target_expense_id uuid,
  requested_service_period_start date,
  requested_service_period_end date,
  requested_recurring_cost_id uuid,
  requested_paid_amount_fils bigint,
  event_actor_user_id uuid
)
returns void
language plpgsql
set search_path = public
as $finance_apply_expense_details$
begin
  if (requested_service_period_start is null) <> (requested_service_period_end is null)
     or requested_service_period_end < requested_service_period_start then
    raise exception 'Invalid service period';
  end if;
  if requested_recurring_cost_id is not null and not exists (
    select 1 from public.finance_recurring_costs
    where id = requested_recurring_cost_id and restaurant_id = target_restaurant_id and is_active
  ) then
    raise exception 'Invalid recurring schedule';
  end if;
  if requested_service_period_start is null and requested_recurring_cost_id is null
     and requested_paid_amount_fils is null then
    return;
  end if;
  update public.finance_expenses set
    service_period_start = coalesce(requested_service_period_start, service_period_start),
    service_period_end = coalesce(requested_service_period_end, service_period_end),
    recurring_cost_id = coalesce(requested_recurring_cost_id, recurring_cost_id),
    paid_amount_fils = case when requested_paid_amount_fils is not null
      then requested_paid_amount_fils else paid_amount_fils end,
    updated_by = event_actor_user_id
  where id = target_expense_id and restaurant_id = target_restaurant_id;
  if requested_paid_amount_fils is not null then
    -- approve_finance_document can't pass the amount, so its payment starts here.
    perform public.record_new_bill_payment(target_restaurant_id, target_expense_id);
  end if;
end;
$finance_apply_expense_details$;

create or replace function public.convert_finance_paid_out_to_expense(
  target_restaurant_id uuid,
  target_paid_out_id uuid,
  requested_category_id uuid,
  requested_description text,
  requested_supplier_name text,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
set search_path = public
as $convert_finance_paid_out_to_expense$
declare
  context record;
  rest_fils bigint;
  description_text text := nullif(trim(coalesce(requested_description, '')), '');
  supplier_text text := nullif(trim(coalesce(requested_supplier_name, '')), '');
  new_expense_id uuid;
begin
  select * into context from public.finance_paid_out_context(target_restaurant_id, target_paid_out_id);
  rest_fils := public.paid_out_rest_fils(
    target_restaurant_id, 'cash', target_paid_out_id, context.paid_out_amount_fils);
  if rest_fils = 0 then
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
    context.business_date, rest_fils, 0, rest_fils, false,
    'approved', 'unpaid', null, null,
    event_actor_user_id, event_actor_user_id, event_actor_user_id, now()
  ) returning id into new_expense_id;

  insert into public.finance_paid_out_links (
    restaurant_id, paid_out_id, expense_id, status, paid_out_amount_fils,
    expense_total_fils, difference_fils, applied_fils, paid_on, created_by, updated_by
  ) values (
    target_restaurant_id, target_paid_out_id, new_expense_id, 'linked',
    context.paid_out_amount_fils, rest_fils, context.paid_out_amount_fils - rest_fils,
    rest_fils, context.business_date,
    event_actor_user_id, event_actor_user_id
  );
  return new_expense_id;
end;
$convert_finance_paid_out_to_expense$;

create or replace function public.convert_finance_card_paid_out_to_expense(
  target_restaurant_id uuid,
  target_card_paid_out_id uuid,
  requested_category_id uuid,
  requested_description text,
  requested_supplier_name text,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
set search_path = public
as $convert_finance_card_paid_out_to_expense$
declare
  context record;
  rest_fils bigint;
  description_text text := nullif(trim(coalesce(requested_description, '')), '');
  supplier_text text := nullif(trim(coalesce(requested_supplier_name, '')), '');
  new_expense_id uuid;
begin
  select * into context
  from public.finance_card_paid_out_context(target_restaurant_id, target_card_paid_out_id);
  rest_fils := public.paid_out_rest_fils(
    target_restaurant_id, 'card', target_card_paid_out_id, context.paid_out_amount_fils);
  if rest_fils = 0 then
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
    context.business_date, rest_fils, 0, rest_fils, false,
    'approved', 'unpaid', null, null,
    event_actor_user_id, event_actor_user_id, event_actor_user_id, now()
  ) returning id into new_expense_id;

  insert into public.finance_paid_out_links (
    restaurant_id, paid_out_kind, card_paid_out_id, expense_id, status, paid_out_amount_fils,
    expense_total_fils, difference_fils, applied_fils, paid_on, created_by, updated_by
  ) values (
    target_restaurant_id, 'card', target_card_paid_out_id, new_expense_id, 'linked',
    context.paid_out_amount_fils, rest_fils, context.paid_out_amount_fils - rest_fils,
    rest_fils, context.business_date,
    event_actor_user_id, event_actor_user_id
  );
  return new_expense_id;
end;
$convert_finance_card_paid_out_to_expense$;

create or replace function public.dismiss_finance_paid_out(
  target_restaurant_id uuid,
  target_paid_out_id uuid,
  requested_reason text,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
set search_path = public
as $dismiss_finance_paid_out$
declare
  context record;
  rest_fils bigint;
  reason_text text := nullif(trim(coalesce(requested_reason, '')), '');
  new_link_id uuid;
begin
  select * into context from public.finance_paid_out_context(target_restaurant_id, target_paid_out_id);
  if reason_text is null or char_length(reason_text) > 300 then
    raise exception 'A reason of up to 300 characters is required';
  end if;
  rest_fils := public.paid_out_rest_fils(
    target_restaurant_id, 'cash', target_paid_out_id, context.paid_out_amount_fils);
  if rest_fils = 0 then
    raise exception 'This paid-out is already linked or dismissed';
  end if;
  insert into public.finance_paid_out_links (
    restaurant_id, paid_out_id, status, paid_out_amount_fils, unused_fils, dismiss_reason,
    created_by, updated_by
  ) values (
    target_restaurant_id, target_paid_out_id, 'dismissed', context.paid_out_amount_fils,
    rest_fils, reason_text, event_actor_user_id, event_actor_user_id
  ) returning id into new_link_id;
  return new_link_id;
end;
$dismiss_finance_paid_out$;

create or replace function public.dismiss_finance_card_paid_out(
  target_restaurant_id uuid,
  target_card_paid_out_id uuid,
  requested_reason text,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
set search_path = public
as $dismiss_finance_card_paid_out$
declare
  context record;
  rest_fils bigint;
  reason_text text := nullif(trim(coalesce(requested_reason, '')), '');
  new_link_id uuid;
begin
  select * into context
  from public.finance_card_paid_out_context(target_restaurant_id, target_card_paid_out_id);
  if reason_text is null or char_length(reason_text) > 300 then
    raise exception 'A reason of up to 300 characters is required';
  end if;
  rest_fils := public.paid_out_rest_fils(
    target_restaurant_id, 'card', target_card_paid_out_id, context.paid_out_amount_fils);
  if rest_fils = 0 then
    raise exception 'This paid-out is already linked or dismissed';
  end if;
  insert into public.finance_paid_out_links (
    restaurant_id, paid_out_kind, card_paid_out_id, status, paid_out_amount_fils, unused_fils, dismiss_reason,
    created_by, updated_by
  ) values (
    target_restaurant_id, 'card', target_card_paid_out_id, 'dismissed',
    context.paid_out_amount_fils,
    rest_fils, reason_text, event_actor_user_id, event_actor_user_id
  ) returning id into new_link_id;
  return new_link_id;
end;
$dismiss_finance_card_paid_out$;

create or replace function public.release_finance_paid_out_link_on_void()
returns trigger
language plpgsql
security definer
set search_path = public
as $release_finance_paid_out_link_on_void$
begin
  if new.status = 'void' and old.status is distinct from 'void' then
    update public.finance_paid_out_links
    set removed_at = now(), removed_by = new.updated_by, updated_by = new.updated_by,
        removal_reason = 'Linked expense was voided'
    where restaurant_id = new.restaurant_id and expense_id = new.id and removed_at is null;
    -- A payment outside a shift was only for this bill, so it goes too.
    perform public.void_payments_of_bill(
      new.restaurant_id, new.id, 'The bill was deleted', new.updated_by);
  end if;
  return new;
end;
$release_finance_paid_out_link_on_void$;

drop function public.get_finance_unbilled_paid_outs(uuid, integer);
create or replace function public.get_finance_unbilled_paid_outs(
  target_restaurant_id uuid,
  requested_limit integer DEFAULT 200
)
returns TABLE(paid_out_id uuid, shift_id uuid, shift_status text, amount numeric, reason text, recorded_at timestamp with time zone, business_date date, open_fils bigint)
language sql
STABLE
set search_path = public
as $get_finance_unbilled_paid_outs$
  select paid_out.id, paid_out.shift_id, shift.status, paid_out.amount, paid_out.reason,
    paid_out.recorded_at,
    coalesce(business_day.business_date, (shift.opened_at at time zone restaurant.time_zone)::date),
    rest.fils
  from public.shift_cash_paid_outs paid_out
  join public.restaurants restaurant on restaurant.id = paid_out.restaurant_id
  join public.finance_settings settings on settings.restaurant_id = paid_out.restaurant_id
  join public.restaurant_shifts shift
    on shift.id = paid_out.shift_id and shift.restaurant_id = paid_out.restaurant_id
  left join public.business_days business_day
    on business_day.id = shift.business_day_id and business_day.restaurant_id = shift.restaurant_id
  cross join lateral (
    select public.paid_out_rest_fils(
      paid_out.restaurant_id, 'cash', paid_out.id, round(paid_out.amount * 100)::bigint) as fils
  ) rest
  where paid_out.restaurant_id = target_restaurant_id
    and paid_out.voided_at is null
    and (paid_out.recorded_at at time zone restaurant.time_zone)::date >= settings.paid_out_tracking_from
    and rest.fils > 0
  order by paid_out.recorded_at desc
  limit least(greatest(coalesce(requested_limit, 200), 1), 500);
$get_finance_unbilled_paid_outs$;

drop function public.get_finance_unbilled_card_paid_outs(uuid, integer);
create or replace function public.get_finance_unbilled_card_paid_outs(
  target_restaurant_id uuid,
  requested_limit integer DEFAULT 200
)
returns TABLE(paid_out_id uuid, shift_id uuid, shift_status text, amount numeric, reason text, recorded_at timestamp with time zone, business_date date, open_fils bigint)
language sql
STABLE
set search_path = public
as $get_finance_unbilled_card_paid_outs$
  select paid_out.id, paid_out.shift_id, shift.status, paid_out.amount, paid_out.reason,
    paid_out.recorded_at,
    coalesce(business_day.business_date, (shift.opened_at at time zone restaurant.time_zone)::date),
    rest.fils
  from public.shift_card_paid_outs paid_out
  join public.restaurants restaurant on restaurant.id = paid_out.restaurant_id
  join public.finance_settings settings on settings.restaurant_id = paid_out.restaurant_id
  join public.restaurant_shifts shift
    on shift.id = paid_out.shift_id and shift.restaurant_id = paid_out.restaurant_id
  left join public.business_days business_day
    on business_day.id = shift.business_day_id and business_day.restaurant_id = shift.restaurant_id
  cross join lateral (
    select public.paid_out_rest_fils(
      paid_out.restaurant_id, 'card', paid_out.id, round(paid_out.amount * 100)::bigint) as fils
  ) rest
  where paid_out.restaurant_id = target_restaurant_id
    and paid_out.voided_at is null
    and (paid_out.recorded_at at time zone restaurant.time_zone)::date >= settings.paid_out_tracking_from
    and rest.fils > 0
  order by paid_out.recorded_at desc
  limit least(greatest(coalesce(requested_limit, 200), 1), 500);
$get_finance_unbilled_card_paid_outs$;

revoke all on function
  public.finance_bill_summary(uuid, uuid),
  public.sync_finance_expense_payment(uuid, uuid, uuid),
  public.sync_bill_of_paid_out_link(),
  public.paid_out_rest_fils(uuid, text, uuid, bigint),
  public.insert_finance_payment(uuid, jsonb, date, text, text, uuid, uuid),
  public.void_payment_row(uuid, uuid, text, uuid),
  public.void_payments_of_bill(uuid, uuid, text, uuid),
  public.record_new_bill_payment(uuid, uuid),
  public.start_finance_expense_payment(),
  public.record_finance_payment(uuid, jsonb, date, text, text, uuid, uuid),
  public.void_finance_payment(uuid, uuid, text, uuid),
  public.apply_paid_out_to_bills(uuid, text, uuid, jsonb, text, uuid),
  public.link_paid_out_to_one_bill(uuid, text, uuid, uuid, boolean, text, uuid),
  public.get_finance_bill_payments(uuid, uuid),
  public.get_finance_cash_paid(uuid, date, date),
  public.get_finance_unbilled_paid_outs(uuid, integer),
  public.get_finance_unbilled_card_paid_outs(uuid, integer)
from public, anon, authenticated;
grant execute on function
  public.paid_out_rest_fils(uuid, text, uuid, bigint),
  public.record_new_bill_payment(uuid, uuid),
  public.record_finance_payment(uuid, jsonb, date, text, text, uuid, uuid),
  public.void_finance_payment(uuid, uuid, text, uuid),
  public.apply_paid_out_to_bills(uuid, text, uuid, jsonb, text, uuid),
  public.link_paid_out_to_one_bill(uuid, text, uuid, uuid, boolean, text, uuid),
  public.get_finance_bill_payments(uuid, uuid),
  public.get_finance_cash_paid(uuid, date, date),
  public.get_finance_unbilled_paid_outs(uuid, integer),
  public.get_finance_unbilled_card_paid_outs(uuid, integer)
to service_role;

do $vendor_payments_security_check$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and cmd <> 'SELECT'
      and tablename in ('finance_payments', 'finance_payment_bills', 'finance_paid_out_links', 'finance_expenses')
  ) or has_table_privilege('authenticated', 'public.finance_payments', 'insert,update,delete')
    or has_table_privilege('authenticated', 'public.finance_payment_bills', 'insert,update,delete')
    or has_table_privilege('anon', 'public.finance_payments', 'select,insert,update,delete')
    or has_table_privilege('anon', 'public.finance_payment_bills', 'select,insert,update,delete')
    or has_table_privilege('authenticated', 'public.finance_bill_payments', 'select') then
    raise exception 'payments must be read-only for browsers';
  end if;
end;
$vendor_payments_security_check$;

comment on table public.finance_payments is
  'Payments made outside a shift. Shift payments stay in the shift paid-out tables and finance_paid_out_links.';
comment on column public.finance_expenses.payment_status is
  'Summary of finance_bill_payments, written by sync_finance_expense_payment.';

notify pgrst, 'reload schema';

commit;

-- Rollback: revert the app only and keep this migration. The released app reads
-- the summary on the bill, and its functions still work.
