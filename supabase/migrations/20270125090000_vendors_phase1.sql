-- Vendors on paid-outs, phase 1 (docs/VENDORS_PHASE1.md).
--
-- 1. vendors: a per-restaurant list of suppliers. Managers can read it;
--    staff get names only, through the server, because row rules can't hide
--    the phone and tax number columns. Writes go through service-role RPCs.
-- 2. shift_cash_paid_outs / shift_card_paid_outs get an optional vendor_id and
--    vendor_note. `reason` stays required and holds the readable text
--    ("<vendor>: <note>"), so reports, printing and sharing need no change.
-- 3. add_shift_vendor_paid_out records a paid-out to a vendor, creating the
--    vendor in the same transaction when it is new. It calls the existing
--    add_shift_*_paid_out functions, which are not changed.
-- 4. set_shift_paid_out_vendor sets, changes or clears the vendor later.
--
-- Expected cash, close, correction and report functions are NOT changed.
-- After a shift is closed only vendor_id can change: reason and every report
-- version stay as recorded.

begin;
set local lock_timeout = '5s';

-- Same key for "Al Noor", " al  noor " and "AL NOOR".
create or replace function public.vendor_name_key(vendor_name text)
returns text
language sql
immutable
set search_path = pg_catalog
as $vendor_name_key$
  select lower(btrim(regexp_replace(coalesce(vendor_name, ''), '\s+', ' ', 'g')));
$vendor_name_key$;

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  name_key text not null generated always as (public.vendor_name_key(name)) stored,
  phone text check (phone is null or char_length(btrim(phone)) between 1 and 40),
  tax_number text check (tax_number is null or char_length(btrim(tax_number)) between 1 and 40),
  notes text check (notes is null or char_length(btrim(notes)) between 1 and 500),
  default_category_id uuid,
  is_active boolean not null default true,
  -- Null: added by staff at the till and not yet checked by a manager.
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vendors_id_restaurant_unique unique (id, restaurant_id),
  constraint vendors_restaurant_name_unique unique (restaurant_id, name_key),
  constraint vendors_category_tenant_fk
    foreign key (default_category_id, restaurant_id)
    references public.finance_categories(id, restaurant_id)
);

create trigger vendors_set_updated_at
before update on public.vendors
for each row execute function public.set_updated_at();

alter table public.vendors enable row level security;
revoke all on table public.vendors from public, anon, authenticated;
grant select on table public.vendors to authenticated;
grant all on table public.vendors to service_role;

create policy vendors_manager_read
on public.vendors for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager']));

-- NO ACTION (not RESTRICT), so permanently deleting a restaurant still cascades.
alter table public.shift_cash_paid_outs
  add column vendor_id uuid,
  add column vendor_note text check (
    vendor_note is null or char_length(btrim(vendor_note)) between 1 and 170
  ),
  add constraint shift_cash_paid_outs_vendor_tenant_fk
    foreign key (vendor_id, restaurant_id) references public.vendors(id, restaurant_id);
alter table public.shift_card_paid_outs
  add column vendor_id uuid,
  add column vendor_note text check (
    vendor_note is null or char_length(btrim(vendor_note)) between 1 and 170
  ),
  add constraint shift_card_paid_outs_vendor_tenant_fk
    foreign key (vendor_id, restaurant_id) references public.vendors(id, restaurant_id);

create index shift_cash_paid_outs_vendor
  on public.shift_cash_paid_outs(restaurant_id, vendor_id, recorded_at desc)
  where vendor_id is not null;
create index shift_card_paid_outs_vendor
  on public.shift_card_paid_outs(restaurant_id, vendor_id, recorded_at desc)
  where vendor_id is not null;

-- Full list from 20261119090000_finance_shift_paid_out_links.sql (the latest
-- redefinition) plus the two vendor types.
alter table public.finance_audit_events
  drop constraint if exists finance_audit_events_entity_type_check;
alter table public.finance_audit_events
  add constraint finance_audit_events_entity_type_check check (entity_type in (
    'expense', 'category', 'recurring_cost', 'role_permissions', 'finance_settings',
    'ingredient', 'purchase_price', 'recipe', 'order_channel', 'pilot_enrollment',
    'paid_out_link', 'vendor', 'paid_out_vendor'
  ));

-- Internal: the active vendor for an id, or for a name (created when new).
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
    -- Locked so it can't be deactivated between this check and the save.
    select * into vendor_row from public.vendors
    where id = requested_vendor_id and restaurant_id = target_restaurant_id
    for share;
    if vendor_row.id is null then raise exception 'Vendor not found'; end if;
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
    select * into vendor_row from public.vendors
    where restaurant_id = target_restaurant_id
      and name_key = public.vendor_name_key(clean_name)
    for share;
    if vendor_row.id is null then raise exception 'Vendor not found'; end if;
  end if;

  if not vendor_row.is_active then
    raise exception 'This vendor is inactive. Ask a manager, or record it as Other';
  end if;
  return vendor_row;
end;
$resolve_paid_out_vendor$;

create or replace function public.add_shift_vendor_paid_out(
  target_restaurant_id uuid,
  target_shift_id uuid,
  requested_kind text,
  requested_amount numeric,
  requested_vendor_id uuid,
  requested_vendor_name text,
  requested_note text,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $add_shift_vendor_paid_out$
declare
  vendor_row public.vendors%rowtype;
  note_text text := nullif(btrim(coalesce(requested_note, '')), '');
  reason_text text;
  new_paid_out_id uuid;
begin
  if requested_kind is null or requested_kind not in ('cash', 'card') then
    raise exception 'Choose cash or card';
  end if;
  if char_length(note_text) > 170 then
    raise exception 'Notes can be up to 170 characters';
  end if;

  -- Shift row first, the same lock order as every other shift change.
  perform 1 from public.restaurant_shifts
  where id = target_shift_id and restaurant_id = target_restaurant_id
  for update;

  vendor_row := public.resolve_paid_out_vendor(
    target_restaurant_id, requested_vendor_id, requested_vendor_name,
    public.shift_actor_role(target_restaurant_id, event_actor_user_id), event_actor_user_id
  );
  reason_text := concat_ws(': ', vendor_row.name, note_text);

  -- These check the open shift, the person and the amount. If one refuses,
  -- a vendor created above is rolled back with it.
  if requested_kind = 'cash' then
    new_paid_out_id := public.add_shift_cash_paid_out(
      target_restaurant_id, target_shift_id, requested_amount, reason_text, event_actor_user_id
    );
    update public.shift_cash_paid_outs set vendor_id = vendor_row.id, vendor_note = note_text
    where id = new_paid_out_id and restaurant_id = target_restaurant_id;
  else
    new_paid_out_id := public.add_shift_card_paid_out(
      target_restaurant_id, target_shift_id, requested_amount, reason_text, event_actor_user_id
    );
    update public.shift_card_paid_outs set vendor_id = vendor_row.id, vendor_note = note_text
    where id = new_paid_out_id and restaurant_id = target_restaurant_id;
  end if;
  return new_paid_out_id;
end;
$add_shift_vendor_paid_out$;

-- Set or change the vendor (id or name given) or clear it (both null).
create or replace function public.set_shift_paid_out_vendor(
  target_restaurant_id uuid,
  requested_kind text,
  target_paid_out_id uuid,
  requested_vendor_id uuid,
  requested_vendor_name text,
  requested_reason text,
  event_actor_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $set_shift_paid_out_vendor$
declare
  actor_role text;
  paid_out record;
  shift_row public.restaurant_shifts%rowtype;
  vendor_row public.vendors%rowtype;
  clearing boolean := requested_vendor_id is null
    and btrim(coalesce(requested_vendor_name, '')) = '';
  from_bill boolean := false;
  new_note text;
  new_reason text;
begin
  if requested_kind is null or requested_kind not in ('cash', 'card') then
    raise exception 'Choose cash or card';
  end if;
  actor_role := public.shift_actor_role(target_restaurant_id, event_actor_user_id);

  if requested_kind = 'cash' then
    select shift_id into paid_out from public.shift_cash_paid_outs
    where id = target_paid_out_id and restaurant_id = target_restaurant_id;
  else
    select shift_id into paid_out from public.shift_card_paid_outs
    where id = target_paid_out_id and restaurant_id = target_restaurant_id;
  end if;
  if not found then raise exception 'Paid-out not found'; end if;

  -- Shift row first (same lock order as close and void), then the paid-out.
  select * into shift_row from public.restaurant_shifts
  where id = paid_out.shift_id and restaurant_id = target_restaurant_id
  for update;
  if shift_row.status = 'open' then
    if actor_role is null
       or (actor_role = 'staff' and shift_row.opened_by_user_id <> event_actor_user_id) then
      raise exception 'Only the shift opener or restaurant management can change a vendor';
    end if;
  elsif actor_role is null or actor_role = 'staff' then
    raise exception 'Only restaurant management can change a vendor after shift close';
  end if;

  if requested_kind = 'cash' then
    select reason, vendor_id, vendor_note, voided_at into paid_out
    from public.shift_cash_paid_outs
    where id = target_paid_out_id and restaurant_id = target_restaurant_id
    for update;
    if exists (
      select 1 from public.staff_salary_advances
      where restaurant_id = target_restaurant_id and shift_paid_out_id = target_paid_out_id
    ) then
      raise exception 'A salary advance has no vendor';
    end if;
    -- Written by finance_pay_expense_from_till: the text describes the bill.
    from_bill := paid_out.reason like 'Bill: %' and exists (
      select 1 from public.finance_paid_out_links
      where restaurant_id = target_restaurant_id and paid_out_id = target_paid_out_id
    );
    if from_bill and actor_role = 'staff' then
      raise exception 'Only restaurant management can change the vendor of a bill payment';
    end if;
  else
    select reason, vendor_id, vendor_note, voided_at into paid_out
    from public.shift_card_paid_outs
    where id = target_paid_out_id and restaurant_id = target_restaurant_id
    for update;
  end if;
  if paid_out.voided_at is not null then
    raise exception 'A voided paid-out can''t be changed';
  end if;

  new_reason := paid_out.reason;
  new_note := paid_out.vendor_note;
  if clearing then
    if paid_out.vendor_id is null then return; end if;
    if shift_row.status = 'open' and not from_bill then
      new_reason := nullif(btrim(coalesce(requested_reason, '')), '');
      if new_reason is null or char_length(new_reason) > 300 then
        raise exception 'A paid-out reason is required and must be 300 characters or fewer';
      end if;
      new_note := null;
    end if;
  else
    vendor_row := public.resolve_paid_out_vendor(
      target_restaurant_id, requested_vendor_id, requested_vendor_name,
      actor_role, event_actor_user_id
    );
    if vendor_row.id = paid_out.vendor_id then return; end if;
    if shift_row.status = 'open' and not from_bill then
      -- First vendor on an "Other" entry: its text becomes the note.
      if paid_out.vendor_id is null then
        new_note := nullif(btrim(left(btrim(paid_out.reason), 170)), '');
      end if;
      new_reason := concat_ws(': ', vendor_row.name, new_note);
    end if;
  end if;

  if requested_kind = 'cash' then
    update public.shift_cash_paid_outs
    set vendor_id = vendor_row.id, vendor_note = new_note, reason = new_reason
    where id = target_paid_out_id and restaurant_id = target_restaurant_id;
  else
    update public.shift_card_paid_outs
    set vendor_id = vendor_row.id, vendor_note = new_note, reason = new_reason
    where id = target_paid_out_id and restaurant_id = target_restaurant_id;
  end if;

  insert into public.finance_audit_events (
    restaurant_id, entity_type, entity_id, actor_id, action, before_state, after_state
  ) values (
    target_restaurant_id, 'paid_out_vendor', target_paid_out_id, event_actor_user_id, 'update',
    jsonb_build_object('kind', requested_kind, 'vendor_id', paid_out.vendor_id,
      'vendor_note', paid_out.vendor_note, 'reason', paid_out.reason),
    jsonb_build_object('kind', requested_kind, 'vendor_id', vendor_row.id,
      'vendor_note', new_note, 'reason', new_reason)
  );
end;
$set_shift_paid_out_vendor$;

-- Add (target_vendor_id null) or edit a vendor. Saving also counts as checking it.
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

-- Last payment and this calendar month's totals per vendor, voids excluded.
create or replace function public.get_vendor_payment_summary(target_restaurant_id uuid)
returns table (
  vendor_id uuid, last_paid_at timestamptz, month_cash numeric, month_card numeric
)
language sql
stable
security invoker
set search_path = public
as $get_vendor_payment_summary$
  with month_start as (
    select date_trunc('month', now() at time zone restaurant.time_zone)
      at time zone restaurant.time_zone as starts_at
    from public.restaurants restaurant
    where restaurant.id = target_restaurant_id
  ), payments as (
    select paid_out.vendor_id, paid_out.recorded_at, paid_out.amount as cash, 0::numeric as card
    from public.shift_cash_paid_outs paid_out
    where paid_out.restaurant_id = target_restaurant_id
      and paid_out.vendor_id is not null and paid_out.voided_at is null
    union all
    select paid_out.vendor_id, paid_out.recorded_at, 0::numeric, paid_out.amount
    from public.shift_card_paid_outs paid_out
    where paid_out.restaurant_id = target_restaurant_id
      and paid_out.vendor_id is not null and paid_out.voided_at is null
  )
  select payments.vendor_id, max(payments.recorded_at),
    coalesce(sum(payments.cash) filter (where payments.recorded_at >= month_start.starts_at), 0),
    coalesce(sum(payments.card) filter (where payments.recorded_at >= month_start.starts_at), 0)
  from payments cross join month_start
  group by payments.vendor_id;
$get_vendor_payment_summary$;

-- Same as 20261120090000_finance_pay_bill_from_till.sql, plus the vendor match.
-- Internal: pay an existing approved expense from the open shift's drawer.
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
  -- Count it for the vendor when the bill's supplier is on the vendor list.
  update public.shift_cash_paid_outs paid_out set vendor_id = vendor.id
  from public.vendors vendor
  where paid_out.id = new_paid_out_id
    and paid_out.restaurant_id = target_restaurant_id
    and vendor.restaurant_id = target_restaurant_id
    and vendor.is_active
    and vendor.name_key = public.vendor_name_key(expense_row.supplier_name);
  perform public.link_finance_paid_out_to_expense(
    target_restaurant_id, new_paid_out_id, target_expense_id, false, null, event_actor_user_id
  );
  return new_paid_out_id;
end;
$finance_pay_expense_from_till$;

revoke all on function
  public.vendor_name_key(text),
  public.resolve_paid_out_vendor(uuid, uuid, text, text, uuid),
  public.add_shift_vendor_paid_out(uuid, uuid, text, numeric, uuid, text, text, uuid),
  public.set_shift_paid_out_vendor(uuid, text, uuid, uuid, text, text, uuid),
  public.save_vendor(uuid, uuid, text, text, text, text, boolean, uuid, uuid),
  public.set_vendor_status(uuid, uuid, text, uuid),
  public.get_vendor_payment_summary(uuid),
  public.finance_pay_expense_from_till(uuid, uuid, uuid, boolean, uuid)
from public, anon, authenticated;
grant execute on function
  public.vendor_name_key(text),
  public.add_shift_vendor_paid_out(uuid, uuid, text, numeric, uuid, text, text, uuid),
  public.set_shift_paid_out_vendor(uuid, text, uuid, uuid, text, text, uuid),
  public.save_vendor(uuid, uuid, text, text, text, text, boolean, uuid, uuid),
  public.set_vendor_status(uuid, uuid, text, uuid),
  public.get_vendor_payment_summary(uuid),
  public.finance_pay_expense_from_till(uuid, uuid, uuid, boolean, uuid)
to service_role;

do $vendors_security_check$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'vendors' and cmd <> 'SELECT'
  ) or has_table_privilege('authenticated', 'public.vendors', 'insert,update,delete')
    or has_table_privilege('anon', 'public.vendors', 'select,insert,update,delete') then
    raise exception 'vendors must be read-only for browsers';
  end if;
end;
$vendors_security_check$;

comment on table public.vendors is
  'Suppliers paid from shifts, per restaurant. Deactivated, never deleted.';
comment on column public.shift_cash_paid_outs.vendor_id is
  'Who was paid; totals use this. reason keeps the text as recorded.';
comment on column public.shift_card_paid_outs.vendor_id is
  'Who was paid; totals use this. reason keeps the text as recorded.';

notify pgrst, 'reload schema';

commit;

-- Rollback: revert the app first; the new columns can stay. To remove fully,
-- re-apply finance_pay_expense_from_till from
-- 20261120090000_finance_pay_bill_from_till.sql, drop the functions above,
-- the vendor_id / vendor_note columns, then table vendors. Leave the audit
-- entity types in place while vendor audit rows exist.
