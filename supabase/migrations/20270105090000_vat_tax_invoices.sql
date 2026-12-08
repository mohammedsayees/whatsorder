-- UAE VAT: simplified tax invoices and tax credit notes for restaurant sales.
--
--   * restaurant_tax_settings: per-restaurant VAT registration (TRN, legal
--     name, registered address). Its own table, not columns on restaurants,
--     so nothing here can leak through the public restaurant projection.
--     Owner/admin reads; service-role writes (owner settings server action).
--   * tax_documents: issued tax invoices and tax credit notes. Immutable
--     (no updates; deletes only inside delete_restaurant_permanently), with
--     a snapshot of the seller details and the order lines at issue time, so
--     a reprint years later shows exactly what was issued.
--   * tax_document_sequences: gapless per-restaurant numbering (INV-000001,
--     CN-000001). The counter row is locked and incremented in the same
--     transaction as the document insert, so a rolled-back issue never burns
--     a number.
--   * issue_order_tax_invoice(): called when staff print a customer receipt
--     for a VAT-registered UAE restaurant. Issues the invoice on first print,
--     returns the same invoice on reprints, and if the order was amended
--     upwards after invoicing, credits the old invoice in full and issues a
--     replacement for the new total.
--   * orders trigger: when an invoiced order is cancelled, or its total goes
--     down (items removed), a credit note is issued automatically for the
--     difference. A trigger so every path (dashboard, rider, RPCs) is covered.
--
-- Menu prices in the UAE are VAT-inclusive, so VAT = total x 5/105, rounded
-- to fils per document. Delivery fees are standard-rated like the food.
--
-- Same security model as the rest of the schema: tenant-consistent foreign
-- keys, no browser write policies, service-role-only RPCs, member reads.

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

create table if not exists public.restaurant_tax_settings (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  vat_registered boolean not null default false,
  trn text check (trn is null or trn ~ '^[0-9]{15}$'),
  legal_name text check (legal_name is null or char_length(trim(legal_name)) between 1 and 200),
  tax_address text check (tax_address is null or char_length(trim(tax_address)) between 1 and 300),
  updated_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint restaurant_tax_settings_registered_complete check (
    not vat_registered
    or (trn is not null and legal_name is not null and tax_address is not null)
  )
);

alter table public.restaurant_tax_settings enable row level security;

drop policy if exists restaurant_tax_settings_admin_read on public.restaurant_tax_settings;
create policy restaurant_tax_settings_admin_read
on public.restaurant_tax_settings for select to authenticated
using (
  public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager'])
  or public.is_super_admin()
);

revoke all on table public.restaurant_tax_settings from public, anon, authenticated;
grant select on table public.restaurant_tax_settings to authenticated;
grant all on table public.restaurant_tax_settings to service_role;

comment on table public.restaurant_tax_settings is
  'UAE VAT registration per restaurant (TRN, legal name, address). Admin reads, service-role writes.';

-- ---------------------------------------------------------------------------
-- Documents and numbering
-- ---------------------------------------------------------------------------

create table if not exists public.tax_document_sequences (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  doc_type text not null check (doc_type in ('invoice', 'credit_note')),
  last_number integer not null default 0 check (last_number >= 0),
  primary key (restaurant_id, doc_type)
);

alter table public.tax_document_sequences enable row level security;
revoke all on table public.tax_document_sequences from public, anon, authenticated;
grant all on table public.tax_document_sequences to service_role;

create table if not exists public.tax_documents (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null,
  doc_type text not null check (doc_type in ('invoice', 'credit_note')),
  doc_number integer not null check (doc_number > 0),
  doc_label text not null check (char_length(doc_label) between 1 and 40),
  related_invoice_id uuid,
  issued_at timestamptz not null default now(),
  supply_date timestamptz not null,
  currency_code text not null default 'AED' check (currency_code = 'AED'),
  vat_rate numeric(5, 4) not null default 0.05 check (vat_rate = 0.05),
  gross_amount numeric(12, 2) not null check (gross_amount > 0),
  vat_amount numeric(12, 2) not null check (vat_amount >= 0),
  taxable_amount numeric(12, 2) not null check (taxable_amount >= 0),
  seller_name text not null,
  seller_trn text not null check (seller_trn ~ '^[0-9]{15}$'),
  seller_address text not null,
  lines jsonb not null default '{}'::jsonb check (jsonb_typeof(lines) = 'object'),
  reason text check (reason is null or char_length(reason) <= 300),
  issued_by_user_id uuid references auth.users(id) on delete set null,
  issued_by_role text check (issued_by_role is null or char_length(issued_by_role) <= 40),
  constraint tax_documents_amounts_add_up check (gross_amount = vat_amount + taxable_amount),
  constraint tax_documents_number_unique unique (restaurant_id, doc_type, doc_number),
  constraint tax_documents_tenant_id_unique unique (id, restaurant_id),
  constraint tax_documents_order_tenant_fkey
    foreign key (order_id, restaurant_id) references public.orders(id, restaurant_id),
  constraint tax_documents_related_invoice_fkey
    foreign key (related_invoice_id, restaurant_id) references public.tax_documents(id, restaurant_id),
  constraint tax_documents_credit_note_reference check (
    (doc_type = 'invoice' and related_invoice_id is null)
    or (doc_type = 'credit_note' and related_invoice_id is not null and reason is not null)
  )
);

create index if not exists idx_tax_documents_order
on public.tax_documents(restaurant_id, order_id, issued_at);

create index if not exists idx_tax_documents_issued
on public.tax_documents(restaurant_id, issued_at desc);

alter table public.tax_documents enable row level security;

drop policy if exists tax_documents_member_read on public.tax_documents;
create policy tax_documents_member_read
on public.tax_documents for select to authenticated
using (public.is_restaurant_member(restaurant_id) or public.is_super_admin());

revoke all on table public.tax_documents from public, anon, authenticated;
grant select on table public.tax_documents to authenticated;
grant all on table public.tax_documents to service_role;

comment on table public.tax_documents is
  'Issued UAE tax invoices and tax credit notes (immutable). Member reads, service-role writes via issue_order_tax_invoice() and the orders credit-note trigger.';

-- Issued documents are never edited. Deletes are refused too, except inside
-- delete_restaurant_permanently() for that restaurant (same marker as the
-- customer credit ledger guards).
create or replace function public.protect_tax_document()
returns trigger
language plpgsql
set search_path to ''
as $protect_tax_document$
begin
  if tg_op = 'DELETE'
     and pg_catalog.current_setting('whatsorder.purging_restaurant_id', true) = old.restaurant_id::text then
    return old;
  end if;
  raise exception 'Tax invoices and credit notes cannot be changed or deleted; issue a credit note instead';
end;
$protect_tax_document$;

drop trigger if exists protect_tax_document on public.tax_documents;
create trigger protect_tax_document
before update or delete on public.tax_documents
for each row execute function public.protect_tax_document();

-- ---------------------------------------------------------------------------
-- Helpers (internal; not executable by browser roles)
-- ---------------------------------------------------------------------------

create or replace function public.next_tax_document_number(target_restaurant_id uuid, target_doc_type text)
returns integer
language plpgsql
security definer
set search_path = public
as $next_tax_document_number$
declare
  next_number integer;
begin
  insert into public.tax_document_sequences as seq (restaurant_id, doc_type, last_number)
  values (target_restaurant_id, target_doc_type, 1)
  on conflict (restaurant_id, doc_type)
  do update set last_number = seq.last_number + 1
  returning last_number into next_number;
  return next_number;
end;
$next_tax_document_number$;

create or replace function public.order_net_invoiced(target_restaurant_id uuid, target_order_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $order_net_invoiced$
  select coalesce(sum(case when doc_type = 'invoice' then gross_amount else -gross_amount end), 0)
  from public.tax_documents
  where restaurant_id = target_restaurant_id and order_id = target_order_id;
$order_net_invoiced$;

-- Credit note against the order's latest invoice. Caller holds the order lock.
create or replace function public.issue_order_tax_credit_note(
  target_restaurant_id uuid,
  target_order_id uuid,
  credit_gross numeric,
  credit_reason text,
  event_actor_user_id uuid,
  event_actor_role text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $issue_order_tax_credit_note$
declare
  invoice public.tax_documents%rowtype;
  doc_no integer;
  credit numeric(12, 2) := round(credit_gross, 2);
  vat numeric(12, 2);
  new_id uuid;
begin
  if credit <= 0 then
    return null;
  end if;

  select * into invoice
  from public.tax_documents
  where restaurant_id = target_restaurant_id
    and order_id = target_order_id
    and doc_type = 'invoice'
  order by doc_number desc
  limit 1;
  if invoice.id is null then
    return null;
  end if;

  vat := round(credit * 5 / 105, 2);
  doc_no := public.next_tax_document_number(target_restaurant_id, 'credit_note');

  insert into public.tax_documents (
    restaurant_id, order_id, doc_type, doc_number, doc_label, related_invoice_id,
    supply_date, gross_amount, vat_amount, taxable_amount,
    seller_name, seller_trn, seller_address, lines, reason,
    issued_by_user_id, issued_by_role
  ) values (
    target_restaurant_id, target_order_id, 'credit_note', doc_no, 'CN-' || lpad(doc_no::text, 6, '0'), invoice.id,
    invoice.supply_date, credit, vat, credit - vat,
    invoice.seller_name, invoice.seller_trn, invoice.seller_address,
    jsonb_build_object('invoice_label', invoice.doc_label, 'invoice_issued_at', invoice.issued_at),
    left(credit_reason, 300),
    event_actor_user_id, left(event_actor_role, 40)
  )
  returning id into new_id;

  return new_id;
end;
$issue_order_tax_credit_note$;

-- ---------------------------------------------------------------------------
-- Issue (or reprint) the tax invoice for an order
-- ---------------------------------------------------------------------------

create or replace function public.issue_order_tax_invoice(
  target_restaurant_id uuid,
  target_order_id uuid,
  event_actor_user_id uuid,
  event_actor_role text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $issue_order_tax_invoice$
declare
  target_order public.orders%rowtype;
  settings public.restaurant_tax_settings%rowtype;
  country text;
  net numeric(12, 2);
  latest public.tax_documents%rowtype;
  total numeric(12, 2);
  vat numeric(12, 2);
  doc_no integer;
  issued public.tax_documents%rowtype;
begin
  select * into target_order
  from public.orders
  where id = target_order_id and restaurant_id = target_restaurant_id
  for update;
  if target_order.id is null then
    raise exception 'Order not found';
  end if;

  select * into settings from public.restaurant_tax_settings where restaurant_id = target_restaurant_id;
  select country_code into country from public.restaurants where id = target_restaurant_id;

  select * into latest
  from public.tax_documents
  where restaurant_id = target_restaurant_id and order_id = target_order_id and doc_type = 'invoice'
  order by doc_number desc
  limit 1;

  total := round(target_order.total, 2);
  net := public.order_net_invoiced(target_restaurant_id, target_order_id);

  -- Already invoiced and still matching the order: reprint the same invoice.
  if latest.id is not null and net = total and total > 0 then
    return to_jsonb(latest) || jsonb_build_object('newly_issued', false);
  end if;

  -- Not (or no longer) eligible for a new invoice: plain receipt.
  if target_order.status = 'Cancelled'
     or total <= 0
     or settings.restaurant_id is null
     or not settings.vat_registered
     or coalesce(country, 'AE') <> 'AE' then
    return null;
  end if;

  -- Amended after invoicing (total went up): credit what was invoiced, then
  -- issue a replacement invoice for the full new total.
  if net > 0 then
    perform public.issue_order_tax_credit_note(
      target_restaurant_id, target_order_id, net,
      'Order amended; replaced by a new tax invoice',
      event_actor_user_id, event_actor_role
    );
  end if;

  vat := round(total * 5 / 105, 2);
  doc_no := public.next_tax_document_number(target_restaurant_id, 'invoice');

  insert into public.tax_documents (
    restaurant_id, order_id, doc_type, doc_number, doc_label,
    supply_date, gross_amount, vat_amount, taxable_amount,
    seller_name, seller_trn, seller_address, lines,
    issued_by_user_id, issued_by_role
  ) values (
    target_restaurant_id, target_order_id, 'invoice', doc_no, 'INV-' || lpad(doc_no::text, 6, '0'),
    target_order.created_at, total, vat, total - vat,
    settings.legal_name, settings.trn, settings.tax_address,
    jsonb_build_object(
      'items', coalesce(target_order.items, '[]'::jsonb),
      'subtotal', target_order.subtotal,
      'discount_amount', coalesce(target_order.discount_amount, 0),
      'discount_reason', target_order.discount_reason,
      'promo_code', target_order.promo_code,
      'loyalty_discount', coalesce(target_order.loyalty_discount, 0),
      'delivery_fee', coalesce(target_order.delivery_fee, 0),
      'total', total
    ),
    event_actor_user_id, left(event_actor_role, 40)
  )
  returning * into issued;

  return to_jsonb(issued) || jsonb_build_object('newly_issued', true);
end;
$issue_order_tax_invoice$;

-- ---------------------------------------------------------------------------
-- Automatic credit notes on cancellation / reduction
-- ---------------------------------------------------------------------------

create or replace function public.credit_invoiced_order_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $credit_invoiced_order_changes$
declare
  net numeric(12, 2);
  effective numeric(12, 2);
begin
  -- Cheap exit for the vast majority of orders (never invoiced).
  if not exists (
    select 1 from public.tax_documents
    where restaurant_id = new.restaurant_id and order_id = new.id
  ) then
    return new;
  end if;

  effective := case when new.status = 'Cancelled' then 0 else greatest(round(new.total, 2), 0) end;
  net := public.order_net_invoiced(new.restaurant_id, new.id);

  if net > effective then
    perform public.issue_order_tax_credit_note(
      new.restaurant_id, new.id, net - effective,
      case when new.status = 'Cancelled' and old.status is distinct from 'Cancelled'
        then 'Order cancelled'
        else 'Items removed from the order'
      end,
      null, 'system'
    );
  end if;

  return new;
end;
$credit_invoiced_order_changes$;

drop trigger if exists credit_invoiced_order_changes on public.orders;
create trigger credit_invoiced_order_changes
after update of status, total on public.orders
for each row
when (new.status is distinct from old.status or new.total is distinct from old.total)
execute function public.credit_invoiced_order_changes();

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on function public.next_tax_document_number(uuid, text) from public, anon, authenticated;
revoke all on function public.order_net_invoiced(uuid, uuid) from public, anon, authenticated;
revoke all on function public.issue_order_tax_credit_note(uuid, uuid, numeric, text, uuid, text) from public, anon, authenticated;
revoke all on function public.issue_order_tax_invoice(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.credit_invoiced_order_changes() from public, anon, authenticated;
revoke all on function public.protect_tax_document() from public, anon, authenticated;

grant execute on function public.issue_order_tax_invoice(uuid, uuid, uuid, text) to service_role;

do $vat_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('restaurant_tax_settings', 'tax_documents', 'tax_document_sequences')
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'VAT tables must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('restaurant_tax_settings', 'tax_documents', 'tax_document_sequences')
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'VAT tables must not grant writes to anon/authenticated (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'tax_document_sequences'
    and grantee in ('anon', 'authenticated', 'PUBLIC');
  if offending > 0 then
    raise exception 'tax_document_sequences must be service-role only';
  end if;

  if has_function_privilege('authenticated', 'public.issue_order_tax_invoice(uuid, uuid, uuid, text)', 'execute')
     or has_function_privilege('anon', 'public.issue_order_tax_invoice(uuid, uuid, uuid, text)', 'execute')
     or has_function_privilege('authenticated', 'public.issue_order_tax_credit_note(uuid, uuid, numeric, text, uuid, text)', 'execute')
     or has_function_privilege('authenticated', 'public.next_tax_document_number(uuid, text)', 'execute') then
    raise exception 'VAT functions must be service-role only';
  end if;
end
$vat_security_check$;
