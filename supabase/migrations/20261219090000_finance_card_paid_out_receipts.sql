-- Smart Finance: attach a receipt to a shift CARD paid-out.
-- Requires 20261217090000_shift_card_paid_outs.sql and
-- 20261218090000_finance_card_paid_out_links.sql.
--
-- Same workflow as cash paid-out receipts (20261120120000 + the v2 wrapper in
-- 20261120150000): the shift opener or management attaches one receipt to a
-- card paid-out on an open shift; it joins the Finance bill-review queue (the
-- uploader never sees what was read from it); posting it approves the bill as
-- paid BY CARD and links it to the card paid-out in the same transaction.
--
-- 1. finance_documents gains shift_card_paid_out_id (tenant-consistent FK), at
--    most one of the cash / card paid-out columns per document, and one live
--    receipt per card paid-out.
-- 2. New RPCs create_card_paid_out_receipt_job and
--    approve_finance_card_paid_out_receipt (service role only). The cash RPCs
--    are not changed.

begin;
set local lock_timeout = '5s';

alter table public.finance_documents
  add column shift_card_paid_out_id uuid,
  add constraint finance_documents_card_paid_out_tenant_fk
    foreign key (shift_card_paid_out_id, restaurant_id)
    references public.shift_card_paid_outs(id, restaurant_id),
  add constraint finance_documents_one_paid_out check (
    shift_paid_out_id is null or shift_card_paid_out_id is null
  );

-- One live receipt per card paid-out. Deleting an unposted receipt frees it.
create unique index finance_documents_active_card_paid_out_receipt
  on public.finance_documents(shift_card_paid_out_id)
  where shift_card_paid_out_id is not null and status <> 'deleted';

create or replace function public.create_card_paid_out_receipt_job(
  target_restaurant_id uuid,
  target_card_paid_out_id uuid,
  requested_document_id uuid,
  requested_storage_path text,
  requested_original_name text,
  requested_mime_type text,
  requested_byte_size integer,
  requested_page_count integer,
  requested_file_hash text,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $create_card_paid_out_receipt_job$
declare
  actor_role text;
  paid_out_row public.shift_card_paid_outs%rowtype;
  shift_row public.restaurant_shifts%rowtype;
  restaurant_row public.restaurants%rowtype;
begin
  select * into restaurant_row from public.restaurants where id = target_restaurant_id;
  if restaurant_row.id is null or restaurant_row.finance_enabled is not true
     or restaurant_row.currency_code <> 'AED' then
    raise exception 'Receipts are not available for this restaurant';
  end if;

  select * into paid_out_row from public.shift_card_paid_outs
  where id = target_card_paid_out_id and restaurant_id = target_restaurant_id
  for update;
  if paid_out_row.id is null or paid_out_row.voided_at is not null then
    raise exception 'Paid-out not found or voided';
  end if;

  select * into shift_row from public.restaurant_shifts
  where id = paid_out_row.shift_id and restaurant_id = target_restaurant_id;
  if shift_row.status is distinct from 'open' then
    raise exception 'Receipts can be attached only while the shift is open';
  end if;

  actor_role := public.shift_actor_role(target_restaurant_id, event_actor_user_id);
  if actor_role is null or (actor_role = 'staff' and shift_row.opened_by_user_id <> event_actor_user_id) then
    raise exception 'Only the shift opener or restaurant management can attach a receipt';
  end if;

  if exists (select 1 from public.finance_paid_out_links
    where card_paid_out_id = target_card_paid_out_id and removed_at is null) then
    raise exception 'This paid-out already has a bill';
  end if;
  if exists (select 1 from public.finance_documents
    where shift_card_paid_out_id = target_card_paid_out_id and status <> 'deleted') then
    raise exception 'A receipt is already attached to this paid-out';
  end if;

  perform public.create_finance_document_job(
    target_restaurant_id, requested_document_id, requested_storage_path,
    requested_original_name, requested_mime_type, requested_byte_size,
    requested_page_count, requested_file_hash, event_actor_user_id
  );
  update public.finance_documents set shift_card_paid_out_id = target_card_paid_out_id
  where id = requested_document_id and restaurant_id = target_restaurant_id;
  return requested_document_id;
end;
$create_card_paid_out_receipt_job$;

-- Post a card paid-out's receipt: approve the reviewed document as a card
-- expense and link it to its card paid-out, or nothing at all. Same arguments
-- as approve_finance_paid_out_receipt_v2.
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
security invoker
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
    requested_vat_inclusive, 'paid', 'card', current_date, requested_description,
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

revoke all on function
  public.create_card_paid_out_receipt_job(uuid, uuid, uuid, text, text, text, integer, integer, text, uuid),
  public.approve_finance_card_paid_out_receipt(uuid, uuid, uuid, text, text, date, bigint, bigint, bigint, boolean, text, jsonb, date, date, uuid, boolean, text, uuid)
from public, anon, authenticated;
grant execute on function
  public.create_card_paid_out_receipt_job(uuid, uuid, uuid, text, text, text, integer, integer, text, uuid),
  public.approve_finance_card_paid_out_receipt(uuid, uuid, uuid, text, text, date, bigint, bigint, bigint, boolean, text, jsonb, date, date, uuid, boolean, text, uuid)
to service_role;

comment on column public.finance_documents.shift_card_paid_out_id is
  'Set when the bill was attached at the till to a shift card paid-out; posting it links the expense to that card paid-out.';

notify pgrst, 'reload schema';

commit;

-- Rollback: drop the two functions, the unique index, the check and foreign
-- key, and the shift_card_paid_out_id column. Receipts already attached stay as
-- ordinary bills.
