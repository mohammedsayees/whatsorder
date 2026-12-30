-- Vendors on bills: phase 2B (docs/VENDORS_PHASE2.md).
--
-- 1. finance_expenses.vendor_id. Every way of creating a bill already passes
--    supplier_name, so a trigger sets the vendor from that name. The functions
--    that create bills are unchanged.
-- 2. Matching a bill to a paid-out fills in the vendor on the side without one.
--    finance_pay_expense_from_till therefore no longer looks it up by name.
-- 3. Functions to pick a vendor for a bill, change it, mark a bill as paid and
--    undo that, and to list a vendor's bills.
-- 4. merge_vendors also moves bills. The rest of it, and of
--    finance_pay_expense_from_till, is as in 20270126090000_vendor_history_and_merge.sql.
--
-- Existing bills get a vendor only when the supplier name is exactly a vendor's
-- name or old name. Amounts, dates, statuses, supplier texts, closed shifts and
-- report totals are NOT touched.

begin;
set local lock_timeout = '5s';

alter table public.finance_expenses
  add column vendor_id uuid,
  -- NO ACTION (not RESTRICT), so permanently deleting a restaurant still cascades.
  add constraint finance_expenses_vendor_tenant_fk
    foreign key (vendor_id, restaurant_id) references public.vendors(id, restaurant_id);
create index finance_expenses_vendor on public.finance_expenses(restaurant_id, vendor_id, incurred_on desc)
  where vendor_id is not null;

-- Existing bills. Triggers are off so updated_at stays as it was and no audit
-- event claims that the last editor did this.
alter table public.finance_expenses disable trigger user;
update public.finance_expenses expense
set vendor_id = coalesce(vendor.merged_into_id, vendor.id)
from public.vendors vendor
where vendor.restaurant_id = expense.restaurant_id
  and vendor.name_key = public.vendor_name_key(expense.supplier_name);
alter table public.finance_expenses enable trigger user;

-- A new bill gets the vendor its supplier name belongs to. Never creates a
-- vendor and never replaces a given one.
create or replace function public.fill_finance_expense_vendor()
returns trigger
language plpgsql
security invoker
set search_path = public
as $fill_finance_expense_vendor$
declare
  named_vendor_id uuid;
  vendor_row public.vendors%rowtype;
begin
  select id into named_vendor_id from public.vendors
  where restaurant_id = new.restaurant_id
    and name_key = public.vendor_name_key(new.supplier_name);
  if named_vendor_id is not null then
    -- Locked, so a merge at the same moment waits and then moves this bill too.
    vendor_row := public.lock_kept_vendor(new.restaurant_id, named_vendor_id);
    if vendor_row.is_active then new.vendor_id := vendor_row.id; end if;
  end if;
  return new;
end;
$fill_finance_expense_vendor$;
create trigger finance_expenses_fill_vendor
before insert on public.finance_expenses
for each row when (new.vendor_id is null and new.supplier_name is not null)
execute function public.fill_finance_expense_vendor();

-- Matching: if only one side has a vendor, the other side gets it.
create or replace function public.fill_paid_out_link_vendor()
returns trigger
language plpgsql
security invoker
set search_path = public
as $fill_paid_out_link_vendor$
declare
  bill_vendor_id uuid;
  payment_vendor_id uuid;
  kept_id uuid;
begin
  -- Both rows are already locked by the function that made the link.
  select vendor_id into bill_vendor_id from public.finance_expenses
  where id = new.expense_id and restaurant_id = new.restaurant_id;
  if new.paid_out_kind = 'card' then
    select vendor_id into payment_vendor_id from public.shift_card_paid_outs
    where id = new.card_paid_out_id and restaurant_id = new.restaurant_id;
  else
    select vendor_id into payment_vendor_id from public.shift_cash_paid_outs
    where id = new.paid_out_id and restaurant_id = new.restaurant_id;
  end if;
  if (bill_vendor_id is null) = (payment_vendor_id is null) then return null; end if;
  -- A salary advance has no vendor.
  if new.paid_out_kind = 'cash' and exists (
    select 1 from public.staff_salary_advances
    where restaurant_id = new.restaurant_id and shift_paid_out_id = new.paid_out_id
  ) then
    return null;
  end if;

  kept_id := (public.lock_kept_vendor(
    new.restaurant_id, coalesce(bill_vendor_id, payment_vendor_id))).id;
  if bill_vendor_id is null then
    update public.finance_expenses set vendor_id = kept_id, updated_by = new.created_by
    where id = new.expense_id and restaurant_id = new.restaurant_id;
    return null;
  end if;
  if new.paid_out_kind = 'card' then
    update public.shift_card_paid_outs set vendor_id = kept_id
    where id = new.card_paid_out_id and restaurant_id = new.restaurant_id;
  else
    update public.shift_cash_paid_outs set vendor_id = kept_id
    where id = new.paid_out_id and restaurant_id = new.restaurant_id;
  end if;
  insert into public.finance_audit_events (
    restaurant_id, entity_type, entity_id, actor_id, action, before_state, after_state
  ) values (
    new.restaurant_id, 'paid_out_vendor', coalesce(new.card_paid_out_id, new.paid_out_id),
    new.created_by, 'update',
    jsonb_build_object('kind', new.paid_out_kind, 'vendor_id', null),
    jsonb_build_object('kind', new.paid_out_kind, 'vendor_id', kept_id, 'from_bill_id', new.expense_id)
  );
  return null;
end;
$fill_paid_out_link_vendor$;
create trigger finance_paid_out_links_fill_vendor
after insert on public.finance_paid_out_links
for each row when (new.status = 'linked')
execute function public.fill_paid_out_link_vendor();

-- As before, but the vendor comes from the bill when the two are linked.
create or replace function public.finance_pay_expense_from_till(
  target_restaurant_id uuid,
  target_expense_id uuid,
  target_shift_id uuid,
  allow_same_amount_paid_out boolean,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $finance_pay_expense_from_till$
declare
  expense_row public.finance_expenses;
  shift_status text;
  paid_out_reason text;
  new_paid_out_id uuid;
begin
  select status into shift_status from public.restaurant_shifts
  where id = target_shift_id and restaurant_id = target_restaurant_id
  for update;
  if shift_status is distinct from 'open' then
    raise exception 'The shift is no longer open';
  end if;

  select * into expense_row from public.finance_expenses
  where id = target_expense_id and restaurant_id = target_restaurant_id;
  if expense_row.id is null or expense_row.status <> 'approved' then
    raise exception 'Only an approved expense can be paid from the till';
  end if;

  -- The same bill may already have been recorded at the till.
  if allow_same_amount_paid_out is not true and exists (
    select 1 from public.shift_cash_paid_outs paid_out
    where paid_out.restaurant_id = target_restaurant_id
      and paid_out.shift_id = target_shift_id
      and paid_out.voided_at is null
      and round(paid_out.amount * 100)::bigint = expense_row.total_fils
      and not exists (
        select 1 from public.finance_paid_out_links link
        where link.paid_out_id = paid_out.id and link.removed_at is null
      )
  ) then
    raise exception 'A paid-out of the same amount without a bill is already on this shift';
  end if;

  paid_out_reason := left(
    'Bill: ' || coalesce(
      nullif(trim(concat_ws(' · ', nullif(trim(expense_row.supplier_name), ''),
        case when nullif(trim(expense_row.invoice_number), '') is not null
          then '#' || trim(expense_row.invoice_number) end)), ''),
      trim(expense_row.description)
    ),
    300
  );

  new_paid_out_id := public.add_shift_cash_paid_out(
    target_restaurant_id, target_shift_id,
    (expense_row.total_fils::numeric / 100)::numeric(10, 2),
    paid_out_reason, event_actor_user_id
  );
  -- Linking also gives the paid-out the bill's vendor.
  perform public.link_finance_paid_out_to_expense(
    target_restaurant_id, new_paid_out_id, target_expense_id, false, null, event_actor_user_id
  );
  return new_paid_out_id;
end;
$finance_pay_expense_from_till$;

-- Internal: the member's role if they have the Finance permission, else an error.
-- Same rules as has_finance_permission, for a given user.
create or replace function public.require_finance_actor(
  target_restaurant_id uuid,
  target_user_id uuid,
  requested_permission text
)
returns text
language plpgsql
stable
security definer
set search_path = public
as $require_finance_actor$
declare
  actor_role text;
begin
  select membership.role into actor_role
  from public.restaurant_users membership
  join public.restaurants restaurant on restaurant.id = membership.restaurant_id
  left join public.finance_role_permissions permission
    on permission.restaurant_id = membership.restaurant_id and permission.role = membership.role
  where membership.restaurant_id = target_restaurant_id
    and membership.user_id = target_user_id
    and membership.accepted_at is not null
    and (restaurant.finance_enabled = true or public.growth_trial_finance(restaurant.id))
    and (
      membership.role in ('restaurant_admin', 'owner')
      or (permission.can_view and permission.can_approve)
      or (requested_permission = 'create' and permission.can_create)
    )
  limit 1;
  if actor_role is null then raise exception 'You do not have Finance permission'; end if;
  return actor_role;
end;
$require_finance_actor$;

-- The vendor chosen on a bill form, or a new one. Called just before the bill
-- is saved with this name as its supplier.
create or replace function public.resolve_bill_vendor(
  target_restaurant_id uuid,
  requested_vendor_id uuid,
  requested_vendor_name text,
  event_actor_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = public
as $resolve_bill_vendor$
begin
  return (public.resolve_paid_out_vendor(
    target_restaurant_id, requested_vendor_id, requested_vendor_name,
    public.require_finance_actor(target_restaurant_id, event_actor_user_id, 'create'),
    event_actor_user_id
  )).name;
end;
$resolve_bill_vendor$;

-- Set or change the vendor of a saved bill. Nothing else on the bill changes.
create or replace function public.set_finance_expense_vendor(
  target_restaurant_id uuid,
  target_expense_id uuid,
  requested_vendor_id uuid,
  requested_vendor_name text,
  event_actor_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = public
as $set_finance_expense_vendor$
declare
  actor_role text := public.require_finance_actor(target_restaurant_id, event_actor_user_id, 'approve');
  vendor_row public.vendors%rowtype;
begin
  -- Vendor before bill, the lock order of merge_vendors.
  vendor_row := public.resolve_paid_out_vendor(
    target_restaurant_id, requested_vendor_id, requested_vendor_name, actor_role, event_actor_user_id
  );
  update public.finance_expenses
  set vendor_id = vendor_row.id, updated_by = event_actor_user_id
  where id = target_expense_id and restaurant_id = target_restaurant_id and status <> 'void';
  -- Raising also takes back a vendor added above.
  if not found then raise exception 'This bill was deleted'; end if;
  return vendor_row.name;
end;
$set_finance_expense_vendor$;

-- An approved, unpaid bill was paid outside the till.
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
  expense_row public.finance_expenses%rowtype;
begin
  perform public.require_finance_actor(target_restaurant_id, event_actor_user_id, 'approve');
  if requested_payment_method is null
     or requested_payment_method not in ('bank_transfer', 'card', 'cash', 'other') then
    raise exception 'Choose how it was paid';
  end if;
  if requested_paid_on is null or requested_paid_on > (
    select (now() at time zone time_zone)::date from public.restaurants where id = target_restaurant_id
  ) then
    raise exception 'The paid date can''t be in the future';
  end if;
  select * into expense_row from public.finance_expenses
  where id = target_expense_id and restaurant_id = target_restaurant_id
  for update;
  if expense_row.id is null or expense_row.status = 'void' then
    raise exception 'This bill was deleted';
  end if;
  if expense_row.status <> 'approved' then raise exception 'Check this bill first'; end if;
  if expense_row.payment_status <> 'unpaid' then
    raise exception 'This bill is already paid or partly paid';
  end if;
  update public.finance_expenses
  set payment_status = 'paid', payment_method = requested_payment_method,
      paid_on = requested_paid_on, updated_by = event_actor_user_id
  where id = target_expense_id and restaurant_id = target_restaurant_id;
end;
$mark_finance_expense_paid$;

-- Back to unpaid, unless a paid-out shows that it was paid.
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
  expense_row public.finance_expenses%rowtype;
begin
  perform public.require_finance_actor(target_restaurant_id, event_actor_user_id, 'approve');
  -- Locked first: matching locks the bill too, so one waits for the other.
  select * into expense_row from public.finance_expenses
  where id = target_expense_id and restaurant_id = target_restaurant_id
  for update;
  if expense_row.id is null or expense_row.status = 'void' then
    raise exception 'This bill was deleted';
  end if;
  if expense_row.status <> 'approved' or expense_row.payment_status <> 'paid' then
    raise exception 'This bill is not marked as paid';
  end if;
  if exists (
    select 1 from public.finance_paid_out_links
    where restaurant_id = target_restaurant_id and expense_id = target_expense_id
      and removed_at is null
  ) then
    raise exception 'This bill is matched to a shift payment';
  end if;
  update public.finance_expenses
  set payment_status = 'unpaid', payment_method = null, paid_on = null,
      updated_by = event_actor_user_id
  where id = target_expense_id and restaurant_id = target_restaurant_id;
end;
$undo_finance_expense_paid$;

-- One vendor's bills, newest first, with two totals that never include a bill
-- matched to a paid-out, and pairs that may be the same payment.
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
      link.paid_out_kind as matched_kind
    from public.finance_expenses expense
    left join public.finance_paid_out_links link
      on link.expense_id = expense.id and link.restaurant_id = expense.restaurant_id
     and link.removed_at is null
    where expense.restaurant_id = target_restaurant_id
      and expense.vendor_id = target_vendor_id
      and expense.status <> 'void'
  ), paid_other_ways as (
    select case payment_status when 'paid' then total_fils else paid_amount_fils end as fils
    from bills, context
    where status = 'approved' and matched_kind is null
      and (payment_status = 'paid' or (payment_status = 'partial' and paid_amount_fils is not null))
      and counted_on >= year_start
      and counted_on < (year_start + interval '1 year')::date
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
    where bill.status = 'approved' and bill.payment_status = 'paid' and bill.matched_kind is null
    order by days_apart, payment.paid_on desc, payment.id
    limit 200
  )
  select jsonb_build_object(
    'total', (select count(*) from bills),
    'paid_other_ways', (select jsonb_build_object(
      'count', count(*), 'fils', coalesce(sum(fils), 0)) from paid_other_ways),
    'unpaid', (select jsonb_build_object('count', count(*), 'fils', coalesce(sum(total_fils), 0))
      from bills where status = 'approved' and payment_status = 'unpaid'),
    'partly_paid', (select count(*) from bills where status = 'approved' and payment_status = 'partial'),
    'bills', (select coalesce(jsonb_agg(to_jsonb(page) - 'created_at' - 'counted_on'
        order by page.incurred_on desc, page.created_at desc, page.id), '[]'::jsonb)
      from (
        select * from bills order by incurred_on desc, created_at desc, id
        limit least(greatest(page_limit, 0), 100) offset greatest(page_offset, 0)
      ) page),
    'same_payment', (select coalesce(jsonb_agg(to_jsonb(pairs) order by days_apart, paid_on desc, paid_out_id), '[]'::jsonb)
      from pairs)
  );
$get_vendor_bills$;

-- As before, but bills move too.
create or replace function public.merge_vendors(
  target_restaurant_id uuid,
  duplicate_vendor_id uuid,
  kept_vendor_id uuid,
  event_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $merge_vendors$
declare
  actor_role text := public.shift_actor_role(target_restaurant_id, event_actor_user_id);
  duplicate_row public.vendors%rowtype;
  kept_row public.vendors%rowtype;
  after_row public.vendors%rowtype;
  cash_ids uuid[];
  card_ids uuid[];
  bill_ids uuid[];
  repointed_ids uuid[];
  moved_count integer;
  moved_bill_count integer;
begin
  if actor_role is null or actor_role = 'staff' then
    raise exception 'Only restaurant management can manage vendors';
  end if;
  if duplicate_vendor_id = kept_vendor_id then
    raise exception 'Choose two different vendors';
  end if;

  -- Id order, so two merges of the same pair wait instead of deadlocking.
  -- A paid-out being saved holds a share lock: this waits, then moves it too.
  perform 1 from public.vendors
  where id in (duplicate_vendor_id, kept_vendor_id) and restaurant_id = target_restaurant_id
  order by id for update;
  select * into duplicate_row from public.vendors
  where id = duplicate_vendor_id and restaurant_id = target_restaurant_id;
  select * into kept_row from public.vendors
  where id = kept_vendor_id and restaurant_id = target_restaurant_id;
  if duplicate_row.id is null or kept_row.id is null then
    raise exception 'Vendor not found';
  end if;
  if duplicate_row.merged_into_id is not null or kept_row.merged_into_id is not null then
    raise exception 'This vendor was already merged into another one';
  end if;
  if not kept_row.is_active then
    raise exception 'The vendor to keep is inactive. Reactivate it first';
  end if;

  -- Voided ones move too, but are not counted.
  with moved as (
    update public.shift_cash_paid_outs set vendor_id = kept_row.id
    where restaurant_id = target_restaurant_id and vendor_id = duplicate_row.id
    returning id
  ) select coalesce(array_agg(id), '{}') into cash_ids from moved;
  with moved as (
    update public.shift_card_paid_outs set vendor_id = kept_row.id
    where restaurant_id = target_restaurant_id and vendor_id = duplicate_row.id
    returning id
  ) select coalesce(array_agg(id), '{}') into card_ids from moved;
  with moved as (
    update public.finance_expenses set vendor_id = kept_row.id, updated_by = event_actor_user_id
    where restaurant_id = target_restaurant_id and vendor_id = duplicate_row.id
    returning id, status
  ) select coalesce(array_agg(id), '{}'), count(*) filter (where status <> 'void')
  into bill_ids, moved_bill_count from moved;
  select count(*) into moved_count from (
    select 1 from public.shift_cash_paid_outs
    where restaurant_id = target_restaurant_id and id = any(cash_ids) and voided_at is null
    union all
    select 1 from public.shift_card_paid_outs
    where restaurant_id = target_restaurant_id and id = any(card_ids) and voided_at is null
  ) counted;

  -- Anything merged into the duplicate earlier now points here: never a chain.
  with repointed as (
    update public.vendors set merged_into_id = kept_row.id
    where restaurant_id = target_restaurant_id and merged_into_id = duplicate_row.id
    returning id
  ) select coalesce(array_agg(id), '{}') into repointed_ids from repointed;
  update public.vendors set
    merged_into_id = kept_row.id, merged_at = now(), merged_by = event_actor_user_id,
    is_active = false, updated_by = event_actor_user_id
  where id = duplicate_row.id and restaurant_id = target_restaurant_id;
  update public.vendors set
    phone = coalesce(phone, duplicate_row.phone),
    tax_number = coalesce(tax_number, duplicate_row.tax_number),
    default_category_id = coalesce(default_category_id, duplicate_row.default_category_id),
    reviewed_at = coalesce(reviewed_at, now()),
    reviewed_by = coalesce(reviewed_by, event_actor_user_id),
    updated_by = event_actor_user_id
  where id = kept_row.id and restaurant_id = target_restaurant_id
  returning * into after_row;

  -- Enough to reverse the merge by hand.
  insert into public.finance_audit_events (
    restaurant_id, entity_type, entity_id, actor_id, action, before_state, after_state
  ) values (
    target_restaurant_id, 'vendor', duplicate_row.id, event_actor_user_id, 'merge',
    jsonb_build_object('duplicate', to_jsonb(duplicate_row), 'kept', to_jsonb(kept_row)),
    jsonb_build_object('kept', to_jsonb(after_row), 'moved_cash_paid_out_ids', to_jsonb(cash_ids),
      'moved_card_paid_out_ids', to_jsonb(card_ids), 'moved_bill_ids', to_jsonb(bill_ids),
      'repointed_vendor_ids', to_jsonb(repointed_ids))
  );
  return jsonb_build_object('kept_vendor_id', kept_row.id, 'moved', moved_count, 'moved_bills', moved_bill_count);
end;
$merge_vendors$;

revoke all on function
  public.fill_finance_expense_vendor(),
  public.fill_paid_out_link_vendor(),
  public.finance_pay_expense_from_till(uuid, uuid, uuid, boolean, uuid),
  public.require_finance_actor(uuid, uuid, text),
  public.resolve_bill_vendor(uuid, uuid, text, uuid),
  public.set_finance_expense_vendor(uuid, uuid, uuid, text, uuid),
  public.mark_finance_expense_paid(uuid, uuid, date, text, uuid),
  public.undo_finance_expense_paid(uuid, uuid, uuid),
  public.get_vendor_bills(uuid, uuid, integer, integer),
  public.merge_vendors(uuid, uuid, uuid, uuid)
from public, anon, authenticated;
grant execute on function
  public.finance_pay_expense_from_till(uuid, uuid, uuid, boolean, uuid),
  public.resolve_bill_vendor(uuid, uuid, text, uuid),
  public.set_finance_expense_vendor(uuid, uuid, uuid, text, uuid),
  public.mark_finance_expense_paid(uuid, uuid, date, text, uuid),
  public.undo_finance_expense_paid(uuid, uuid, uuid),
  public.get_vendor_bills(uuid, uuid, integer, integer),
  public.merge_vendors(uuid, uuid, uuid, uuid)
to service_role;

do $vendor_bills_security_check$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename in ('vendors', 'finance_expenses') and cmd <> 'SELECT'
  ) or has_table_privilege('authenticated', 'public.finance_expenses', 'insert,update,delete')
    or has_table_privilege('anon', 'public.finance_expenses', 'select,insert,update,delete') then
    raise exception 'bills and vendors must be read-only for browsers';
  end if;
end;
$vendor_bills_security_check$;

comment on column public.finance_expenses.vendor_id is
  'Who the bill is from. supplier_name stays as the text saved with the bill.';

notify pgrst, 'reload schema';

commit;

-- Rollback: revert the app first; the new column can stay. To stop filling in
-- vendors, drop the triggers finance_expenses_fill_vendor and
-- finance_paid_out_links_fill_vendor, and re-apply finance_pay_expense_from_till
-- and merge_vendors from 20270126090000_vendor_history_and_merge.sql.
