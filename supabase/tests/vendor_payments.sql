-- Rollback-only checks for vendor payments: several payments per bill, several bills
-- per payment, shift payments in parts, undo, refusals, tenants and cash paid.
begin;

insert into auth.users (id, email, role, aud, created_at, updated_at) values
  ('19300000-0000-0000-0000-000000000001', 'vendor3a-staff@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('19300000-0000-0000-0000-000000000002', 'vendor3a-manager@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('19300000-0000-0000-0000-000000000003', 'vendor3a-other-staff@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('19300000-0000-0000-0000-000000000004', 'vendor3a-other-tenant@test.invalid', 'authenticated', 'authenticated', now(), now());

insert into public.restaurants (
  id, name, slug, whatsapp_number, status, is_active, country_code,
  currency_code, locale, time_zone, phone_country_code, shift_marketplace_channels, finance_enabled
) values
  ('29300000-0000-0000-0000-000000000001', 'Vendor Test', 'vendor3a-test',
   '971500000395', 'live', true, 'AE', 'AED', 'en-AE', 'Asia/Dubai', '971', '{}'::text[], true),
  ('29300000-0000-0000-0000-000000000002', 'Vendor Other', 'vendor3a-other',
   '971500000396', 'live', true, 'AE', 'AED', 'en-AE', 'Asia/Dubai', '971', '{}'::text[], true);

insert into public.restaurant_users (id, restaurant_id, user_id, email, role, accepted_at) values
  ('39300000-0000-0000-0000-000000000001', '29300000-0000-0000-0000-000000000001',
   '19300000-0000-0000-0000-000000000001', 'vendor3a-staff@test.invalid', 'staff', now()),
  ('39300000-0000-0000-0000-000000000002', '29300000-0000-0000-0000-000000000001',
   '19300000-0000-0000-0000-000000000002', 'vendor3a-manager@test.invalid', 'manager', now()),
  ('39300000-0000-0000-0000-000000000003', '29300000-0000-0000-0000-000000000001',
   '19300000-0000-0000-0000-000000000003', 'vendor3a-other-staff@test.invalid', 'staff', now()),
  ('39300000-0000-0000-0000-000000000004', '29300000-0000-0000-0000-000000000002',
   '19300000-0000-0000-0000-000000000004', 'vendor3a-other-tenant@test.invalid', 'manager', now());

-- Runs a statement that must fail with the given message.
create function pg_temp.must_fail(statement text, expected text) returns void
language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlerrm not like '%' || expected || '%' then
      raise exception 'Expected "%", got "%"', expected, sqlerrm;
    end if;
    return;
  end;
  raise exception 'Should have failed with "%": %', expected, statement;
end $$;
grant execute on function pg_temp.must_fail(text, text) to service_role;


create function pg_temp.must_equal(actual anyelement, expected anyelement, label text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception '%: got %, expected %', label, actual, expected;
  end if;
end $$;
grant execute on function pg_temp.must_equal(anyelement, anyelement, text) to service_role;

create function pg_temp.items(variadic parts text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('expense_id', split_part(part, '=', 1), 'applied_fils', split_part(part, '=', 2)::bigint))
  from unnest(parts) part;
$$;
grant execute on function pg_temp.items(text[]) to service_role;

-- "unpaid", "partial 300 card" or "paid cash".
create function pg_temp.state(bill uuid) returns text language sql as $$
  select concat_ws(' ', payment_status, paid_amount_fils, payment_method) from public.finance_expenses where id = bill;
$$;
grant execute on function pg_temp.state(uuid) to service_role;

create function pg_temp.bill(r uuid, category uuid, supplier text, fils bigint, actor uuid, state text default 'approved')
returns uuid language sql as $$
  insert into public.finance_expenses (
    restaurant_id, category_id, description, supplier_name, incurred_on, subtotal_fils, input_vat_fils,
    total_fils, status, payment_status, created_by, updated_by, approved_by, approved_at
  ) values (r, category, 'Bill', supplier, (now() at time zone 'Asia/Dubai')::date, fils, 0, fils, state, 'unpaid', actor, actor,
    case state when 'approved' then actor end, case state when 'approved' then now() end)
  returning id;
$$;
grant execute on function pg_temp.bill(uuid, uuid, text, bigint, uuid, text) to service_role;

create function pg_temp.vendor_of(bill uuid) returns uuid language sql as
$$ select vendor_id from public.finance_expenses where id = bill $$;
grant execute on function pg_temp.vendor_of(uuid) to service_role;

do $$
declare
  signature text;
begin
  for signature in
    select oid::regprocedure::text from pg_proc
    where pronamespace = 'public'::regnamespace and proname in (
      'finance_bill_summary', 'sync_finance_expense_payment', 'paid_out_rest_fils', 'insert_finance_payment',
      'void_payment_row', 'void_payments_of_bill', 'record_new_bill_payment', 'record_finance_payment',
      'void_finance_payment', 'apply_paid_out_to_bills', 'link_paid_out_to_one_bill', 'get_finance_bill_payments',
      'get_finance_cash_paid', 'get_vendor_bills', 'get_finance_unbilled_paid_outs', 'get_finance_unbilled_card_paid_outs',
      'convert_finance_paid_out_to_expense', 'dismiss_finance_paid_out', 'approve_finance_paid_out_receipt')
  loop
    if has_function_privilege('authenticated', signature, 'execute')
       or has_function_privilege('anon', signature, 'execute') then
      raise exception 'Browser roles can execute %', signature;
    end if;
  end loop;
  if has_table_privilege('service_role', 'public.finance_payments', 'insert,update,delete')
     or has_table_privilege('service_role', 'public.finance_payment_bills', 'insert,update,delete') then
    raise exception 'Payments can be written without the functions';
  end if;
end $$;

insert into public.finance_settings (restaurant_id) values
  ('29300000-0000-0000-0000-000000000001'), ('29300000-0000-0000-0000-000000000002')
on conflict do nothing;
update public.finance_settings set paid_out_tracking_from = current_date - 30
where restaurant_id = '29300000-0000-0000-0000-000000000001';
delete from public.finance_role_permissions where restaurant_id = '29300000-0000-0000-0000-000000000001';
insert into public.finance_role_permissions (restaurant_id, role, can_view, can_create, can_approve) values
  ('29300000-0000-0000-0000-000000000001', 'staff', false, true, false),
  ('29300000-0000-0000-0000-000000000001', 'manager', true, true, true);

insert into public.finance_role_permissions (restaurant_id, role, can_view, can_create, can_approve) values
  ('29300000-0000-0000-0000-000000000002', 'manager', true, true, true)
on conflict (restaurant_id, role) do update set can_view = true, can_create = true, can_approve = true;

set local role service_role;

do $$
declare
  r constant uuid := '29300000-0000-0000-0000-000000000001';
  r2 constant uuid := '29300000-0000-0000-0000-000000000002';
  staff constant uuid := '19300000-0000-0000-0000-000000000001';
  manager constant uuid := '19300000-0000-0000-0000-000000000002';
  other_manager constant uuid := '19300000-0000-0000-0000-000000000004';
  today date := (now() at time zone 'Asia/Dubai')::date;
  category uuid; category2 uuid; milk uuid; gas uuid; sid uuid;
  a uuid; b uuid; c uuid; d uuid; foreign_bill uuid; payment uuid; again uuid; paid_out uuid; card uuid; link uuid;
  result jsonb; before_row jsonb; shift_before jsonb; key uuid := gen_random_uuid();
  base_cash bigint; step integer; pick uuid; left_fils bigint; entry record;
begin
  select id into category from public.finance_categories where restaurant_id = r and name = 'Ingredients & packaging';
  select id into category2 from public.finance_categories where restaurant_id = r2 and name = 'Ingredients & packaging';
  milk := public.save_vendor(r, null, 'Fresh Milk', null, null, null, false, null, manager);
  gas := public.save_vendor(r, null, 'City Gas', null, null, null, false, null, manager);
  a := pg_temp.bill(r, category, 'Fresh Milk', 40000, manager);
  b := pg_temp.bill(r, category, 'Fresh Milk', 65000, manager);
  c := pg_temp.bill(r, category, 'Fresh Milk', 75000, manager);
  foreign_bill := pg_temp.bill(r2, category2, null, 1000, other_manager);

  -- One payment for three bills, the last one in part.
  payment := public.record_finance_payment(r, pg_temp.items(a || '=40000', b || '=65000', c || '=45000'),
    today - 3, 'bank_transfer', ' TR-1 ', key, manager);
  perform pg_temp.must_equal(pg_temp.state(a), 'paid bank_transfer', 'first bill');
  perform pg_temp.must_equal(pg_temp.state(b), 'paid bank_transfer', 'second bill');
  perform pg_temp.must_equal(pg_temp.state(c), 'partial 45000 bank_transfer', 'third bill');
  perform pg_temp.must_equal((select concat_ws(' ', amount_fils, reference, created_by) from public.finance_payments where id = payment),
    '150000 TR-1 ' || manager, 'payment');
  -- Save pressed twice.
  again := public.record_finance_payment(r, pg_temp.items(a || '=40000', b || '=65000', c || '=45000'),
    today - 3, 'bank_transfer', 'TR-1', key, manager);
  perform pg_temp.must_equal(again, payment, 'second press');
  perform pg_temp.must_equal((select count(*) from public.finance_payments where restaurant_id = r), 1::bigint, 'one payment');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''card'',null,%L,%L)', r, pg_temp.items(c || '=1'), today, key, manager), 'already used');

  -- The rest of the third bill on another day, another way. Each day counts its own.
  perform public.record_finance_payment(r, pg_temp.items(c || '=30000'), today - 1, 'card', null, null, manager);
  perform pg_temp.must_equal(pg_temp.state(c), 'paid other', 'third bill paid in two parts');
  perform pg_temp.must_equal(public.get_finance_cash_paid(r, today - 3, today - 3), 150000::bigint, 'cash paid first day');
  perform pg_temp.must_equal(public.get_finance_cash_paid(r, today - 1, today - 1), 30000::bigint, 'cash paid second day');
  perform pg_temp.must_equal(public.get_finance_cash_paid(r, today - 9, today), 180000::bigint, 'cash paid in all');
  perform pg_temp.must_equal(public.get_finance_cash_paid(r2, today - 9, today), 0::bigint, 'cash paid of another restaurant');
  result := public.get_finance_bill_payments(r, c);
  perform pg_temp.must_equal(jsonb_array_length(result), 2, 'payments of the bill');
  perform pg_temp.must_equal((result->1->>'fils')::int, 45000, 'older payment last');
  perform pg_temp.must_equal((result->1->>'whole_fils')::int, 150000, 'whole payment');
  perform pg_temp.must_equal(jsonb_array_length(result->1->'also_paid'), 2, 'other bills of the payment');
  perform pg_temp.must_equal(jsonb_array_length(result->0->'also_paid'), 0, 'no other bills');
  perform pg_temp.must_equal(jsonb_array_length(public.get_finance_bill_payments(r2, c)), 0, 'payments for another restaurant');

  -- Refused, and nothing is saved.
  d := pg_temp.bill(r, category, 'City Gas', 5000, manager);
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''card'',null,null,%L)', r, pg_temp.items(c || '=1'), today, manager), 'more than what is left');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''card'',null,null,%L)', r, pg_temp.items(d || '=5001'), today, manager), 'more than what is left');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''card'',null,null,%L)', r, pg_temp.items(d || '=3000', d || '=3000'), today, manager), 'duplicate key');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''card'',null,null,%L)', r, pg_temp.items(d || '=0'), today, manager), 'how much');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''card'',null,null,%L)', r, pg_temp.items(d || '=-5'), today, manager), 'how much');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,''[]'',%L,''card'',null,null,%L)', r, today, manager), 'Choose the bills');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,null,%L,''card'',null,null,%L)', r, today, manager), 'Choose the bills');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''card'',null,null,%L)', r, pg_temp.items(d || '=1'), today + 1, manager), 'future');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''till'',null,null,%L)', r, pg_temp.items(d || '=1'), today, manager), 'how it was paid');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''card'',null,null,%L)', r, pg_temp.items(d || '=1'), today, staff), 'Finance permission');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''card'',null,null,%L)', r, pg_temp.items(d || '=1'), today, other_manager), 'Finance permission');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''card'',null,null,%L)', r, pg_temp.items(foreign_bill || '=1'), today, manager), 'deleted');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''card'',null,null,%L)', r,
    pg_temp.items(d || '=1', pg_temp.bill(r, category, 'Fresh Milk', 10, manager) || '=1'), today, manager), 'one vendor');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''card'',null,null,%L)', r,
    pg_temp.items(pg_temp.bill(r, category, null, 10, manager) || '=1', pg_temp.bill(r, category, null, 10, manager) || '=1'), today, manager), 'one vendor');
  perform pg_temp.must_fail(format('select public.record_finance_payment(%L,%L,%L,''card'',null,null,%L)', r,
    pg_temp.items(pg_temp.bill(r, category, null, 10, staff, 'draft') || '=1'), today, manager), 'Check this bill first');
  perform pg_temp.must_equal(pg_temp.state(d), 'unpaid', 'refused payments left a trace');

  -- A payment for several bills is undone as a whole.
  perform pg_temp.must_fail(format('select public.undo_finance_expense_paid(%L,%L,%L)', r, a, manager), 'also covers other bills');
  perform pg_temp.must_fail(format('update public.finance_expenses set status = ''void'', approved_by = null, approved_at = null where id = %L', a), 'also covers other bills');
  perform pg_temp.must_fail(format('select public.void_finance_payment(%L,%L,'' '',%L)', r, payment, manager), 'reason');
  perform pg_temp.must_fail(format('select public.void_finance_payment(%L,%L,''x'',%L)', r, payment, staff), 'Finance permission');
  perform pg_temp.must_fail(format('select public.void_finance_payment(%L,%L,''x'',%L)', r2, payment, other_manager), 'Payment not found');
  perform pg_temp.must_equal(public.void_finance_payment(r, payment, 'Entered twice', manager), 3, 'bills opened');
  perform pg_temp.must_equal(pg_temp.state(a), 'unpaid', 'first bill open');
  perform pg_temp.must_equal(pg_temp.state(b), 'unpaid', 'second bill open');
  perform pg_temp.must_equal(pg_temp.state(c), 'partial 30000 card', 'the other payment stays');
  perform pg_temp.must_equal((select paid_on from public.finance_expenses where id = c), today - 1, 'date of the other payment');
  perform pg_temp.must_equal(public.get_finance_cash_paid(r, today - 3, today - 3), 0::bigint, 'undone cash');
  perform pg_temp.must_fail(format('select public.void_finance_payment(%L,%L,''x'',%L)', r, payment, manager), 'already undone');
  perform pg_temp.must_equal((select string_agg(action, ',' order by created_at, action) from public.finance_audit_events
    where entity_type = 'payment' and entity_id = payment and actor_id = manager), 'insert,void', 'history');

  -- Deleting a bill takes its own payment with it.
  perform public.record_finance_payment(r, pg_temp.items(d || '=2000'), today, 'cash', null, null, manager);
  update public.finance_expenses set status = 'void', approved_by = null, approved_at = null, updated_by = manager where id = d;
  perform pg_temp.must_equal((select count(*) from public.finance_bill_payments where expense_id = d), 0::bigint, 'payment of a deleted bill');

  -- A shift payment on two bills. The shift itself never moves.
  sid := public.open_restaurant_shift_v2(r, 'Morning', 5000, null, staff);
  paid_out := public.add_shift_vendor_paid_out(r, sid, 'cash', 300, milk, null, null, staff);
  select to_jsonb(p) into shift_before from public.shift_cash_paid_outs p where id = paid_out;
  a := pg_temp.bill(r, category, 'Fresh Milk', 12000, manager);
  b := pg_temp.bill(r, category, 'Fresh Milk', 50000, manager);
  perform pg_temp.must_fail(format('select public.apply_paid_out_to_bills(%L,''cash'',%L,%L,null,%L)', r, paid_out, pg_temp.items(a || '=12000'), manager), 'what the rest');
  perform pg_temp.must_fail(format('select public.apply_paid_out_to_bills(%L,''cash'',%L,%L,null,%L)', r, paid_out, pg_temp.items(b || '=30001'), manager), 'left of the paid-out');
  perform pg_temp.must_fail(format('select public.apply_paid_out_to_bills(%L,''cash'',%L,%L,''x'',%L)', r, paid_out, pg_temp.items(a || '=12001'), manager), 'left on the bill');
  perform pg_temp.must_fail(format('select public.apply_paid_out_to_bills(%L,''cash'',%L,%L,''x'',%L)', r, paid_out, pg_temp.items(a || '=1'), staff), 'Finance permission');
  perform pg_temp.must_fail(format('select public.apply_paid_out_to_bills(%L,''cash'',%L,%L,''x'',%L)', r2, paid_out, pg_temp.items(foreign_bill || '=1'), other_manager), 'Paid-out not found');
  perform pg_temp.must_fail(format('select public.apply_paid_out_to_bills(%L,''cash'',%L,%L,''x'',%L)', r, paid_out, pg_temp.items(foreign_bill || '=1'), manager), 'deleted');
  perform pg_temp.must_equal(public.apply_paid_out_to_bills(r, 'cash', paid_out, pg_temp.items(a || '=12000', b || '=18000'), null, manager), 0::bigint, 'all used');
  perform pg_temp.must_equal(pg_temp.state(a), 'paid cash', 'paid from the shift');
  perform pg_temp.must_equal(pg_temp.state(b), 'partial 18000 cash', 'partly paid from the shift');
  perform pg_temp.must_equal((select count(*) from public.get_finance_unbilled_paid_outs(r)), 0::bigint, 'used paid-out still listed');
  perform pg_temp.must_fail(format('select public.apply_paid_out_to_bills(%L,''cash'',%L,%L,null,%L)', r, paid_out, pg_temp.items(b || '=1'), manager), 'already linked');
  result := public.get_finance_bill_payments(r, a);
  perform pg_temp.must_equal(result->0->'also_paid'->0->>'id', b::text, 'other bill of the shift payment');
  perform pg_temp.must_equal((result->0->>'whole_fils')::int, 30000, 'whole shift payment');

  -- One match undone: that bill opens and the rest of the payment is offered again.
  select id into link from public.finance_paid_out_links where expense_id = b and removed_at is null;
  perform public.unlink_finance_paid_out(r, link, 'wrong bill', manager);
  perform pg_temp.must_equal(pg_temp.state(b), 'unpaid', 'undone match');
  perform pg_temp.must_equal(pg_temp.state(a), 'paid cash', 'the other match stays');
  perform pg_temp.must_equal((select open_fils from public.get_finance_unbilled_paid_outs(r) where paid_out_id = paid_out), 18000::bigint, 'rest offered again');
  -- The rest: a bill of its own, or not an expense.
  d := public.convert_finance_paid_out_to_expense(r, paid_out, category, 'Rest', null, manager);
  perform pg_temp.must_equal((select total_fils from public.finance_expenses where id = d), 18000::bigint, 'bill for the rest');
  perform pg_temp.must_equal(pg_temp.state(d), 'paid cash', 'bill for the rest is paid');
  update public.finance_expenses set status = 'void', approved_by = null, approved_at = null, updated_by = manager where id = d;
  perform pg_temp.must_equal((select open_fils from public.get_finance_unbilled_paid_outs(r) where paid_out_id = paid_out), 18000::bigint, 'rest after a deleted bill');
  perform public.dismiss_finance_paid_out(r, paid_out, 'Moved to the safe', manager);
  perform pg_temp.must_equal((select count(*) from public.get_finance_unbilled_paid_outs(r)), 0::bigint, 'dismissed rest');
  perform pg_temp.must_equal((select to_jsonb(p) from public.shift_cash_paid_outs p where id = paid_out), shift_before, 'the shift payment changed');

  -- Voiding the paid-out opens its bills.
  perform public.void_shift_cash_paid_out(r, paid_out, 'Never happened', manager);
  perform pg_temp.must_equal(pg_temp.state(a), 'unpaid', 'voided paid-out');

  -- Card and bank transfer on one bill.
  card := public.add_shift_vendor_paid_out(r, sid, 'card', 20, milk, null, null, staff);
  perform public.apply_paid_out_to_bills(r, 'card', card, pg_temp.items(a || '=2000'), null, manager);
  perform public.record_finance_payment(r, pg_temp.items(a || '=10000'), today, 'bank_transfer', null, null, manager);
  perform pg_temp.must_equal(pg_temp.state(a), 'paid other', 'card and transfer');
  perform public.void_shift_card_paid_out(r, card, 'Never happened', manager);
  perform pg_temp.must_equal(pg_temp.state(a), 'partial 10000 bank_transfer', 'card part gone');

  -- A bill already marked as paid with the same money: the shift payment takes over.
  a := pg_temp.bill(r, category, 'Fresh Milk', 6100, manager);
  perform public.mark_finance_expense_paid(r, a, today, 'cash', manager);
  paid_out := public.add_shift_vendor_paid_out(r, sid, 'cash', 70, milk, null, null, staff);
  base_cash := public.get_finance_cash_paid(r, today - 9, today);
  perform pg_temp.must_fail(format('select public.apply_paid_out_to_bills(%L,''cash'',%L,%L,''Change not returned'',%L)', r, paid_out, pg_temp.items(a || '=6100'), manager), 'left on the bill');
  result := jsonb_build_array(jsonb_build_object('expense_id', a, 'applied_fils', 6100, 'replace_payment', true));
  perform pg_temp.must_equal(public.apply_paid_out_to_bills(r, 'cash', paid_out, result, 'Change not returned', manager), 900::bigint, 'explained rest');
  perform pg_temp.must_equal((select count(*) from public.finance_bill_payments where expense_id = a), 1::bigint, 'replaced payment');
  perform pg_temp.must_equal(public.get_finance_cash_paid(r, today - 9, today), base_cash, 'replaced payment counted twice');
  perform pg_temp.must_equal((select count(*) from public.get_finance_unbilled_paid_outs(r)), 0::bigint, 'explained paid-out still listed');

  -- The functions of the released app: replaces too, and still wants a reason.
  b := pg_temp.bill(r, category, 'Fresh Milk', 8000, manager);
  perform public.mark_finance_expense_paid(r, b, today, 'card', manager);
  paid_out := public.add_shift_vendor_paid_out(r, sid, 'cash', 80, milk, null, null, staff);
  perform public.link_finance_paid_out_to_expense(r, paid_out, b, false, null, manager);
  perform pg_temp.must_equal(pg_temp.state(b), 'paid cash', 'old link replaces');
  c := pg_temp.bill(r, category, 'Fresh Milk', 9000, manager);
  perform public.record_finance_payment(r, pg_temp.items(c || '=1000'), today, 'card', null, null, manager);
  paid_out := public.add_shift_vendor_paid_out(r, sid, 'cash', 80, milk, null, null, staff);
  perform public.link_finance_paid_out_to_expense(r, paid_out, c, false, null, manager);
  perform pg_temp.must_equal(pg_temp.state(c), 'paid other', 'old link adds to a part payment');

  -- A bill saved as paid or partly paid by the released app starts with its payment.
  insert into public.finance_expenses (restaurant_id, category_id, description, incurred_on, subtotal_fils, total_fils,
    status, payment_status, payment_method, paid_on, paid_amount_fils, created_by, updated_by, approved_by, approved_at)
  values (r, category, 'Saved partly paid', today, 5000, 5000, 'approved', 'partial', 'card', today, 1500, manager, manager, manager, now())
  returning id into d;
  perform pg_temp.must_equal((select applied_fils from public.finance_bill_payments where expense_id = d), 1500::bigint, 'part payment from the form');
  perform public.record_finance_payment(r, pg_temp.items(d || '=3500'), today, 'card', null, null, manager);
  perform pg_temp.must_equal(pg_temp.state(d), 'paid card', 'part payment finished');

  -- Random payments, matches and undos: a bill always agrees with its payments.
  perform setseed(0.42);
  for step in 1..8 loop
    perform pg_temp.bill(r, category, 'City Gas', (1000 + random() * 9000)::bigint, manager);
  end loop;
  for step in 1..250 loop
    select id, total_fils - coalesce(paid_amount_fils, case payment_status when 'paid' then total_fils else 0 end)
    into pick, left_fils from public.finance_expenses
    where restaurant_id = r and vendor_id = gas and status = 'approved' order by random() limit 1;
    if random() < 0.35 and left_fils > 0 then
      perform public.record_finance_payment(r, pg_temp.items(pick || '=' || ceil(random() * left_fils)), today - (random() * 5)::int, 'card', null, null, manager);
    elsif random() < 0.4 and left_fils > 0 then
      paid_out := public.add_shift_vendor_paid_out(r, sid, 'cash', (ceil(random() * left_fils) / 100)::numeric, gas, null, null, staff);
      perform public.apply_paid_out_to_bills(r, 'cash', paid_out, pg_temp.items(pick || '=' ||
        (select round(amount * 100)::bigint from public.shift_cash_paid_outs where id = paid_out)), null, manager);
    else
      select * into entry from public.finance_bill_payments where expense_id = pick order by random() limit 1;
      if entry.entry_id is null then continue; end if;
      if entry.kind = 'payment' then perform public.void_finance_payment(r, entry.entry_id, 'random', manager);
      else perform public.unlink_finance_paid_out(r, entry.entry_id, 'random', manager); end if;
    end if;
  end loop;
  if exists (
    select 1 from public.finance_expenses bill
    cross join lateral (select coalesce(sum(applied_fils), 0) as fils from public.finance_bill_payments where expense_id = bill.id) paid
    where bill.restaurant_id = r and bill.status = 'approved' and (
      paid.fils > bill.total_fils
      or paid.fils <> case bill.payment_status when 'paid' then bill.total_fils when 'partial' then bill.paid_amount_fils else 0 end)
  ) then
    raise exception 'A bill does not agree with its payments';
  end if;
  if exists (
    select 1 from public.shift_cash_paid_outs p
    where p.restaurant_id = r and round(p.amount * 100) <
      (select coalesce(sum(applied_fils + unused_fils), 0) from public.finance_paid_out_links where paid_out_id = p.id and removed_at is null)
  ) then
    raise exception 'A paid-out was used for more than its amount';
  end if;
  -- "Not paid yet" on the vendor page is what is left on its bills.
  perform pg_temp.must_equal((public.get_vendor_bills(r, gas)->'unpaid'->>'fils')::bigint, (
    select sum(total_fils - coalesce(paid_amount_fils, 0))::bigint from public.finance_expenses
    where vendor_id = gas and status = 'approved' and payment_status <> 'paid'), 'left on the vendor page');
end $$;

reset role;

-- Browsers read only their own restaurant's payments.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"19300000-0000-0000-0000-000000000002","role":"authenticated"}', true),
  set_config('request.jwt.claim.sub', '19300000-0000-0000-0000-000000000002', true);
do $$ begin
  if not exists (select 1 from public.finance_payments) or not exists (select 1 from public.finance_payment_bills) then
    raise exception 'A manager with Finance access can''t read payments';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"19300000-0000-0000-0000-000000000004","role":"authenticated"}', true),
  set_config('request.jwt.claim.sub', '19300000-0000-0000-0000-000000000004', true);
do $$ begin
  if exists (select 1 from public.finance_payments) or exists (select 1 from public.finance_payment_bills) then
    raise exception 'Another restaurant can read payments';
  end if;
end $$;
reset role;

update public.restaurants set status = 'cancelled' where id = '29300000-0000-0000-0000-000000000001';
set local role service_role;
do $$ begin
  perform public.delete_restaurant_permanently(
    '29300000-0000-0000-0000-000000000001', 'vendor3a-test', '19300000-0000-0000-0000-000000000002');
  if exists (select 1 from public.finance_payments where restaurant_id = '29300000-0000-0000-0000-000000000001') then
    raise exception 'Restaurant deletion left payments';
  end if;
end $$;

rollback;
