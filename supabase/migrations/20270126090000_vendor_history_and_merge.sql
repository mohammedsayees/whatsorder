-- Vendor history, old paid-outs and merging: phase 2A (docs/VENDORS_PHASE2.md).
--
-- 1. vendors.merged_into_id: a duplicate points at the vendor that was kept.
--    Its name keeps working at the till and in bills paid from the till.
-- 2. vendor_ignored_texts: paid-out texts a manager marked "Not a vendor".
-- 3. Functions for the vendor page, for giving old paid-outs a vendor in
--    groups, and for merging.
-- 4. resolve_paid_out_vendor, save_vendor, set_vendor_status and
--    finance_pay_expense_from_till are the versions from
--    20270125090000_vendors_phase1.sql plus handling of merged vendors.
--
-- Only vendor_id changes on a paid-out. Amounts, texts, closed shifts, their
-- reports and Finance totals are NOT touched.

begin;
set local lock_timeout = '5s';

alter table public.vendors
  add column merged_into_id uuid,
  add column merged_at timestamptz,
  add column merged_by uuid references auth.users(id) on delete set null,
  -- NO ACTION (not RESTRICT), so permanently deleting a restaurant still cascades.
  add constraint vendors_merged_into_tenant_fk
    foreign key (merged_into_id, restaurant_id) references public.vendors(id, restaurant_id),
  add constraint vendors_merged_check check (
    merged_into_id is null or (merged_into_id <> id and not is_active and merged_at is not null)
  );
create index vendors_merged_into on public.vendors(restaurant_id, merged_into_id)
  where merged_into_id is not null;

create table public.vendor_ignored_texts (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  -- public.vendor_name_key(reason)
  text_key text not null check (char_length(text_key) <= 600),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (restaurant_id, text_key)
);
alter table public.vendor_ignored_texts enable row level security;
revoke all on table public.vendor_ignored_texts from public, anon, authenticated;
grant select on table public.vendor_ignored_texts to authenticated;
grant all on table public.vendor_ignored_texts to service_role;
create policy vendor_ignored_texts_manager_read
on public.vendor_ignored_texts for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager']));

-- Internal: the vendor for an id, share-locked. A merged vendor gives the kept one.
create or replace function public.lock_kept_vendor(
  target_restaurant_id uuid,
  target_vendor_id uuid
)
returns public.vendors
language plpgsql
security invoker
set search_path = public
as $lock_kept_vendor$
declare
  vendor_row public.vendors%rowtype;
  next_id uuid := target_vendor_id;
begin
  loop
    select * into vendor_row from public.vendors
    where id = next_id and restaurant_id = target_restaurant_id
    for share;
    if vendor_row.id is null then raise exception 'Vendor not found'; end if;
    exit when vendor_row.merged_into_id is null;
    next_id := vendor_row.merged_into_id;
  end loop;
  return vendor_row;
end;
$lock_kept_vendor$;

-- Same as phase 1, but follows merges.
create or replace function public.resolve_paid_out_vendor(
  target_restaurant_id uuid,
  requested_vendor_id uuid,
  requested_vendor_name text,
  actor_role text,
  event_actor_user_id uuid
)
returns public.vendors
language plpgsql
security definer
set search_path = public
as $resolve_paid_out_vendor$
declare
  vendor_row public.vendors%rowtype;
  clean_name text := btrim(regexp_replace(coalesce(requested_vendor_name, ''), '\s+', ' ', 'g'));
  is_manager boolean := actor_role in ('restaurant_admin', 'owner', 'manager');
begin
  if requested_vendor_id is not null then
    -- Locked so it can't be deactivated or merged between this check and the save.
    vendor_row := public.lock_kept_vendor(target_restaurant_id, requested_vendor_id);
  else
    if clean_name = '' then raise exception 'Choose a vendor or add a new one'; end if;
    if char_length(clean_name) > 120 then
      raise exception 'Vendor names can be up to 120 characters';
    end if;
    insert into public.vendors (
      restaurant_id, name, reviewed_at, reviewed_by, created_by, updated_by
    ) values (
      target_restaurant_id, clean_name,
      case when is_manager then now() end,
      case when is_manager then event_actor_user_id end,
      event_actor_user_id, event_actor_user_id
    )
    on conflict (restaurant_id, name_key) do nothing
    returning * into vendor_row;
    if vendor_row.id is not null then
      insert into public.finance_audit_events (
        restaurant_id, entity_type, entity_id, actor_id, action, after_state
      ) values (
        target_restaurant_id, 'vendor', vendor_row.id, event_actor_user_id,
        'insert', to_jsonb(vendor_row)
      );
      return vendor_row;
    end if;
    -- Someone already added this name: use that vendor.
    vendor_row := public.lock_kept_vendor(target_restaurant_id, (
      select id from public.vendors
      where restaurant_id = target_restaurant_id
        and name_key = public.vendor_name_key(clean_name)
    ));
  end if;

  if not vendor_row.is_active then
    raise exception 'This vendor is inactive. Ask a manager, or record it as Other';
  end if;
  return vendor_row;
end;
$resolve_paid_out_vendor$;

-- Same as phase 1, but refuses a merged vendor and can swap names with one.
create or replace function public.save_vendor(
  target_restaurant_id uuid,
  target_vendor_id uuid,
  requested_name text,
  requested_phone text,
  requested_tax_number text,
  requested_notes text,
  -- False keeps the category: the person has no Finance access to see it.
  update_category boolean,
  requested_category_id uuid,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $save_vendor$
declare
  actor_role text := public.shift_actor_role(target_restaurant_id, event_actor_user_id);
  clean_name text := btrim(regexp_replace(coalesce(requested_name, ''), '\s+', ' ', 'g'));
  before_row public.vendors%rowtype;
  after_row public.vendors%rowtype;
  other_name_row public.vendors%rowtype;
  category uuid;
begin
  if actor_role is null or actor_role = 'staff' then
    raise exception 'Only restaurant management can manage vendors';
  end if;
  if clean_name = '' or char_length(clean_name) > 120 then
    raise exception 'Enter a vendor name of up to 120 characters';
  end if;

  if target_vendor_id is not null then
    select * into before_row from public.vendors
    where id = target_vendor_id and restaurant_id = target_restaurant_id
    for update;
    if before_row.id is null then raise exception 'Vendor not found'; end if;
    if before_row.merged_into_id is not null then
      raise exception 'This vendor was already merged into another one';
    end if;
    -- Renaming to the name of a vendor merged into this one: the names swap.
    select * into other_name_row from public.vendors
    where restaurant_id = target_restaurant_id and merged_into_id = before_row.id
      and name_key = public.vendor_name_key(clean_name)
    for update;
  end if;

  category := before_row.default_category_id;
  if update_category is true then
    category := requested_category_id;
    if category is not null and category is distinct from before_row.default_category_id
       and not exists (
         select 1 from public.finance_categories
         where id = category and restaurant_id = target_restaurant_id and is_active
       ) then
      raise exception 'Choose an active expense category';
    end if;
  end if;

  if before_row.id is null then
    insert into public.vendors (
      restaurant_id, name, phone, tax_number, notes, default_category_id,
      reviewed_at, reviewed_by, created_by, updated_by
    ) values (
      target_restaurant_id, clean_name,
      nullif(btrim(coalesce(requested_phone, '')), ''),
      nullif(btrim(coalesce(requested_tax_number, '')), ''),
      nullif(btrim(coalesce(requested_notes, '')), ''),
      category, now(), event_actor_user_id, event_actor_user_id, event_actor_user_id
    ) returning * into after_row;
  else
    if other_name_row.id is not null then
      update public.vendors set name = 'merged ' || other_name_row.id
      where id = other_name_row.id and restaurant_id = target_restaurant_id;
    end if;
    update public.vendors set
      name = clean_name,
      phone = nullif(btrim(coalesce(requested_phone, '')), ''),
      tax_number = nullif(btrim(coalesce(requested_tax_number, '')), ''),
      notes = nullif(btrim(coalesce(requested_notes, '')), ''),
      default_category_id = category,
      reviewed_at = coalesce(reviewed_at, now()),
      reviewed_by = coalesce(reviewed_by, event_actor_user_id),
      updated_by = event_actor_user_id
    where id = before_row.id and restaurant_id = target_restaurant_id
    returning * into after_row;
    if other_name_row.id is not null then
      update public.vendors set name = before_row.name
      where id = other_name_row.id and restaurant_id = target_restaurant_id;
    end if;
  end if;

  insert into public.finance_audit_events (
    restaurant_id, entity_type, entity_id, actor_id, action, before_state, after_state
  ) values (
    target_restaurant_id, 'vendor', after_row.id, event_actor_user_id,
    case when before_row.id is null then 'insert' else 'update' end,
    case when before_row.id is null then null else to_jsonb(before_row) end,
    to_jsonb(after_row)
  );
  return after_row.id;
exception when unique_violation then
  raise exception 'A vendor with this name already exists';
end;
$save_vendor$;

-- Same as phase 1, but refuses a merged vendor.
create or replace function public.set_vendor_status(
  target_restaurant_id uuid,
  target_vendor_id uuid,
  requested_status text,
  event_actor_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $set_vendor_status$
declare
  actor_role text := public.shift_actor_role(target_restaurant_id, event_actor_user_id);
  before_row public.vendors%rowtype;
  after_row public.vendors%rowtype;
begin
  if actor_role is null or actor_role = 'staff' then
    raise exception 'Only restaurant management can manage vendors';
  end if;
  if requested_status is null
     or requested_status not in ('confirm', 'deactivate', 'reactivate') then
    raise exception 'Unknown vendor change';
  end if;
  select * into before_row from public.vendors
  where id = target_vendor_id and restaurant_id = target_restaurant_id
  for update;
  if before_row.id is null then raise exception 'Vendor not found'; end if;
  if before_row.merged_into_id is not null then
    raise exception 'This vendor was already merged into another one';
  end if;

  update public.vendors set
    is_active = case requested_status
      when 'deactivate' then false when 'reactivate' then true else is_active end,
    reviewed_at = coalesce(reviewed_at, now()),
    reviewed_by = coalesce(reviewed_by, event_actor_user_id),
    updated_by = event_actor_user_id
  where id = before_row.id and restaurant_id = target_restaurant_id
  returning * into after_row;

  insert into public.finance_audit_events (
    restaurant_id, entity_type, entity_id, actor_id, action, before_state, after_state
  ) values (
    target_restaurant_id, 'vendor', after_row.id, event_actor_user_id,
    requested_status, to_jsonb(before_row), to_jsonb(after_row)
  );
end;
$set_vendor_status$;

-- Same as phase 1, but follows merges.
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
  bill_vendor public.vendors%rowtype;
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
  -- Count it for the vendor when the bill's supplier is on the vendor list,
  -- under its own name or the name of a vendor merged into it.
  select id into bill_vendor.id from public.vendors
  where restaurant_id = target_restaurant_id
    and name_key = public.vendor_name_key(expense_row.supplier_name);
  if bill_vendor.id is not null then
    bill_vendor := public.lock_kept_vendor(target_restaurant_id, bill_vendor.id);
    if bill_vendor.is_active then
      update public.shift_cash_paid_outs set vendor_id = bill_vendor.id
      where id = new_paid_out_id and restaurant_id = target_restaurant_id;
    end if;
  end if;
  perform public.link_finance_paid_out_to_expense(
    target_restaurant_id, new_paid_out_id, target_expense_id, false, null, event_actor_user_id
  );
  return new_paid_out_id;
end;
$finance_pay_expense_from_till$;

-- One vendor's totals and one page of payments, newest first.
-- requested_month: 'YYYY-MM', 'all', or null for this month (or, when nothing
-- was paid this month, the latest month that has payments).
create or replace function public.get_vendor_history(
  target_restaurant_id uuid,
  target_vendor_id uuid,
  requested_month text default null,
  page_limit integer default 50,
  page_offset integer default 0
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $get_vendor_history$
  with calendar as (
    select restaurant.time_zone as zone,
      date_trunc('month', now() at time zone restaurant.time_zone) as this_month
    from public.restaurants restaurant
    where restaurant.id = target_restaurant_id
  ), entries as materialized (
    select entry.*, date_trunc('month', entry.recorded_at at time zone calendar.zone) as month
    from (
      select 'cash' as kind, id, shift_id, amount, reason, recorded_at, recorded_by_user_id, voided_at
      from public.shift_cash_paid_outs
      where restaurant_id = target_restaurant_id and vendor_id = target_vendor_id
      union all
      select 'card', id, shift_id, amount, reason, recorded_at, recorded_by_user_id, voided_at
      from public.shift_card_paid_outs
      where restaurant_id = target_restaurant_id and vendor_id = target_vendor_id
    ) entry cross join calendar
  ), selected as (
    select case
      when requested_month = 'all' then null
      when requested_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then to_timestamp(requested_month, 'YYYY-MM')::timestamp
      when exists (select 1 from entries where month = calendar.this_month) then calendar.this_month
      else coalesce((select max(month) from entries), calendar.this_month)
    end as month
    from calendar
  ), shown as (
    select entries.* from entries cross join selected
    where selected.month is null or entries.month = selected.month
  )
  select jsonb_build_object(
    'month', coalesce((select to_char(month, 'YYYY-MM') from selected), 'all'),
    'months', coalesce((
      select jsonb_agg(to_char(month, 'YYYY-MM') order by month desc)
      from (select distinct month from entries) months
    ), '[]'::jsonb),
    'totals', (
      select jsonb_build_object(
        'this_month_cash', coalesce(sum(amount) filter (where kind = 'cash' and month = this_month), 0),
        'this_month_card', coalesce(sum(amount) filter (where kind = 'card' and month = this_month), 0),
        'last_month_cash', coalesce(sum(amount) filter (where kind = 'cash' and month = this_month - interval '1 month'), 0),
        'last_month_card', coalesce(sum(amount) filter (where kind = 'card' and month = this_month - interval '1 month'), 0),
        'year_cash', coalesce(sum(amount) filter (where kind = 'cash' and date_trunc('year', month) = date_trunc('year', this_month)), 0),
        'year_card', coalesce(sum(amount) filter (where kind = 'card' and date_trunc('year', month) = date_trunc('year', this_month)), 0),
        'all_count', count(entries.id),
        'all_amount', coalesce(sum(amount), 0)
      )
      from calendar left join entries on voided_at is null
    ),
    'shown_rows', (select count(*) from shown),
    'shown_count', (select count(*) from shown where voided_at is null),
    'shown_amount', (select coalesce(sum(amount), 0) from shown where voided_at is null),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', page.id, 'kind', page.kind, 'amount', page.amount, 'reason', page.reason,
        'recorded_at', page.recorded_at, 'recorded_by', page.recorded_by_user_id,
        'shift_id', page.shift_id, 'shift_closed', shift.status = 'closed',
        'voided', page.voided_at is not null
      ) order by page.recorded_at desc, page.id)
      from (
        select * from shown order by recorded_at desc, id
        limit greatest(page_limit, 0) offset greatest(page_offset, 0)
      ) page
      join public.restaurant_shifts shift
        on shift.id = page.shift_id and shift.restaurant_id = target_restaurant_id
    ), '[]'::jsonb)
  );
$get_vendor_history$;

-- Internal: paid-outs that can be given a vendor in groups. Closed shifts only;
-- no voids, salary advances or paid-outs that already have a vendor.
create or replace function public.untagged_paid_outs(target_restaurant_id uuid)
returns table (
  kind text, id uuid, text_key text, reason text, amount numeric, recorded_at timestamptz
)
language sql
stable
security invoker
set search_path = public
as $untagged_paid_outs$
  select entry.kind, entry.id, public.vendor_name_key(entry.reason), entry.reason,
    entry.amount, entry.recorded_at
  from (
    select 'cash' as kind, cash.id, cash.shift_id, cash.reason, cash.amount, cash.recorded_at
    from public.shift_cash_paid_outs cash
    where cash.restaurant_id = target_restaurant_id
      and cash.vendor_id is null and cash.voided_at is null
      and not exists (
        select 1 from public.staff_salary_advances advance
        where advance.restaurant_id = target_restaurant_id
          and advance.shift_paid_out_id = cash.id
      )
    union all
    select 'card', card.id, card.shift_id, card.reason, card.amount, card.recorded_at
    from public.shift_card_paid_outs card
    where card.restaurant_id = target_restaurant_id
      and card.vendor_id is null and card.voided_at is null
  ) entry
  join public.restaurant_shifts shift
    on shift.id = entry.shift_id and shift.restaurant_id = target_restaurant_id
  where shift.status = 'closed';
$untagged_paid_outs$;

-- Paid-outs without a vendor, one group per text, biggest first.
create or replace function public.get_untagged_paid_out_groups(
  target_restaurant_id uuid,
  show_ignored boolean default false,
  page_limit integer default 50,
  page_offset integer default 0
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $get_untagged_paid_out_groups$
  with groups as materialized (
    select entry.text_key,
      (array_agg(entry.reason order by entry.recorded_at desc))[1] as reason,
      count(*) as payments, sum(entry.amount) as amount,
      min(entry.recorded_at) as first_at, max(entry.recorded_at) as last_at,
      exists (
        select 1 from public.vendor_ignored_texts ignored
        where ignored.restaurant_id = target_restaurant_id
          and ignored.text_key = entry.text_key
      ) as ignored
    from public.untagged_paid_outs(target_restaurant_id) entry
    group by entry.text_key
  )
  select jsonb_build_object(
    'payments', (select coalesce(sum(payments), 0) from groups where not ignored),
    'group_count', (select count(*) from groups where not ignored),
    'hidden_group_count', (select count(*) from groups where ignored),
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'text_key', page.text_key, 'reason', page.reason, 'payments', page.payments,
        'amount', page.amount, 'first_at', page.first_at, 'last_at', page.last_at
      ) order by page.payments desc, page.amount desc, page.text_key)
      from (
        select * from groups where ignored = (show_ignored is true)
        order by payments desc, amount desc, text_key
        limit greatest(page_limit, 0) offset greatest(page_offset, 0)
      ) page
    ), '[]'::jsonb)
  );
$get_untagged_paid_out_groups$;

-- The newest payments of one group, at most as many as one save accepts.
create or replace function public.get_untagged_paid_outs_for_text(
  target_restaurant_id uuid,
  requested_text text
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $get_untagged_paid_outs_for_text$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', entry.id, 'kind', entry.kind, 'amount', entry.amount, 'recorded_at', entry.recorded_at
  ) order by entry.recorded_at desc, entry.id), '[]'::jsonb)
  from (
    select * from public.untagged_paid_outs(target_restaurant_id)
    where text_key = public.vendor_name_key(requested_text)
    order by recorded_at desc, id
    limit 500
  ) entry;
$get_untagged_paid_outs_for_text$;

-- Give up to 500 old paid-outs one vendor. Those that no longer qualify are skipped.
create or replace function public.set_vendor_for_paid_outs(
  target_restaurant_id uuid,
  cash_paid_out_ids uuid[],
  card_paid_out_ids uuid[],
  requested_vendor_id uuid,
  requested_vendor_name text,
  event_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $set_vendor_for_paid_outs$
declare
  actor_role text := public.shift_actor_role(target_restaurant_id, event_actor_user_id);
  vendor_row public.vendors%rowtype;
  cash_ids uuid[] := array(select distinct unnest(coalesce(cash_paid_out_ids, '{}')));
  card_ids uuid[] := array(select distinct unnest(coalesce(card_paid_out_ids, '{}')));
  requested_count integer := cardinality(cash_ids) + cardinality(card_ids);
  updated_count integer;
begin
  if actor_role is null or actor_role = 'staff' then
    raise exception 'Only restaurant management can manage vendors';
  end if;
  if requested_count = 0 then raise exception 'Choose at least one payment'; end if;
  if requested_count > 500 then raise exception 'Choose up to 500 payments at a time'; end if;

  -- Paid-outs before the vendor, the same lock order as set_shift_paid_out_vendor.
  perform 1 from public.shift_cash_paid_outs
  where id = any(cash_ids) and restaurant_id = target_restaurant_id order by id for update;
  perform 1 from public.shift_card_paid_outs
  where id = any(card_ids) and restaurant_id = target_restaurant_id order by id for update;
  cash_ids := array(
    select id from public.untagged_paid_outs(target_restaurant_id)
    where kind = 'cash' and id = any(cash_ids)
  );
  card_ids := array(
    select id from public.untagged_paid_outs(target_restaurant_id)
    where kind = 'card' and id = any(card_ids)
  );
  updated_count := cardinality(cash_ids) + cardinality(card_ids);
  if updated_count = 0 then
    raise exception 'These payments were already changed. Refresh and try again';
  end if;

  vendor_row := public.resolve_paid_out_vendor(
    target_restaurant_id, requested_vendor_id, requested_vendor_name,
    actor_role, event_actor_user_id
  );

  insert into public.finance_audit_events (
    restaurant_id, entity_type, entity_id, actor_id, action, before_state, after_state
  )
  select target_restaurant_id, 'paid_out_vendor', entry.id, event_actor_user_id, 'update',
    jsonb_build_object('kind', entry.kind, 'vendor_id', null,
      'vendor_note', entry.vendor_note, 'reason', entry.reason),
    jsonb_build_object('kind', entry.kind, 'vendor_id', vendor_row.id,
      'vendor_note', entry.vendor_note, 'reason', entry.reason, 'bulk', true)
  from (
    select 'cash' as kind, id, vendor_note, reason from public.shift_cash_paid_outs
    where id = any(cash_ids) and restaurant_id = target_restaurant_id
    union all
    select 'card', id, vendor_note, reason from public.shift_card_paid_outs
    where id = any(card_ids) and restaurant_id = target_restaurant_id
  ) entry;
  update public.shift_cash_paid_outs set vendor_id = vendor_row.id
  where id = any(cash_ids) and restaurant_id = target_restaurant_id;
  update public.shift_card_paid_outs set vendor_id = vendor_row.id
  where id = any(card_ids) and restaurant_id = target_restaurant_id;

  return jsonb_build_object(
    'vendor_name', vendor_row.name, 'updated', updated_count,
    'skipped', requested_count - updated_count
  );
end;
$set_vendor_for_paid_outs$;

-- "Not a vendor": hide a text from the list, or show it again.
create or replace function public.set_vendor_text_ignored(
  target_restaurant_id uuid,
  requested_text text,
  ignored boolean,
  event_actor_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $set_vendor_text_ignored$
declare
  actor_role text := public.shift_actor_role(target_restaurant_id, event_actor_user_id);
begin
  if actor_role is null or actor_role = 'staff' then
    raise exception 'Only restaurant management can manage vendors';
  end if;
  if ignored is true then
    insert into public.vendor_ignored_texts (restaurant_id, text_key, created_by)
    values (target_restaurant_id, public.vendor_name_key(requested_text), event_actor_user_id)
    on conflict do nothing;
  else
    delete from public.vendor_ignored_texts
    where restaurant_id = target_restaurant_id
      and text_key = public.vendor_name_key(requested_text);
  end if;
end;
$set_vendor_text_ignored$;

-- Move everything from a duplicate to the vendor that is kept.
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
  repointed_ids uuid[];
  moved_count integer;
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
      'moved_card_paid_out_ids', to_jsonb(card_ids), 'repointed_vendor_ids', to_jsonb(repointed_ids))
  );
  return jsonb_build_object('kept_vendor_id', kept_row.id, 'moved', moved_count);
end;
$merge_vendors$;

revoke all on function
  public.lock_kept_vendor(uuid, uuid),
  public.get_vendor_history(uuid, uuid, text, integer, integer),
  public.untagged_paid_outs(uuid),
  public.get_untagged_paid_out_groups(uuid, boolean, integer, integer),
  public.get_untagged_paid_outs_for_text(uuid, text),
  public.set_vendor_for_paid_outs(uuid, uuid[], uuid[], uuid, text, uuid),
  public.set_vendor_text_ignored(uuid, text, boolean, uuid),
  public.merge_vendors(uuid, uuid, uuid, uuid),
  public.resolve_paid_out_vendor(uuid, uuid, text, text, uuid),
  public.save_vendor(uuid, uuid, text, text, text, text, boolean, uuid, uuid),
  public.set_vendor_status(uuid, uuid, text, uuid),
  public.finance_pay_expense_from_till(uuid, uuid, uuid, boolean, uuid)
from public, anon, authenticated;
grant execute on function
  public.lock_kept_vendor(uuid, uuid),
  public.get_vendor_history(uuid, uuid, text, integer, integer),
  public.untagged_paid_outs(uuid),
  public.get_untagged_paid_out_groups(uuid, boolean, integer, integer),
  public.get_untagged_paid_outs_for_text(uuid, text),
  public.set_vendor_for_paid_outs(uuid, uuid[], uuid[], uuid, text, uuid),
  public.set_vendor_text_ignored(uuid, text, boolean, uuid),
  public.merge_vendors(uuid, uuid, uuid, uuid),
  public.save_vendor(uuid, uuid, text, text, text, text, boolean, uuid, uuid),
  public.set_vendor_status(uuid, uuid, text, uuid),
  public.finance_pay_expense_from_till(uuid, uuid, uuid, boolean, uuid)
to service_role;

do $vendor_history_security_check$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename in ('vendors', 'vendor_ignored_texts')
      and cmd <> 'SELECT'
  ) or has_table_privilege('authenticated', 'public.vendor_ignored_texts', 'insert,update,delete')
    or has_table_privilege('anon', 'public.vendor_ignored_texts', 'select,insert,update,delete') then
    raise exception 'vendor tables must be read-only for browsers';
  end if;
end;
$vendor_history_security_check$;

comment on column public.vendors.merged_into_id is
  'Set on a duplicate: the vendor that was kept. Never a chain. Its name still finds the kept vendor.';
comment on table public.vendor_ignored_texts is
  'Paid-out texts marked "Not a vendor", hidden from Payments without a vendor.';

notify pgrst, 'reload schema';

commit;

-- Rollback: revert the app first; the new columns and tables can stay, and a
-- merged vendor then appears as inactive. To restore the phase 1 functions,
-- re-apply the four listed at the top from 20270125090000_vendors_phase1.sql.
