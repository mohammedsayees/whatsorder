-- Rollback-only checks for vendors on bills: every way of creating a bill, matching,
-- marking as paid, the vendor page figures, merging, tenants and permissions.
begin;

insert into auth.users (id, email, role, aud, created_at, updated_at) values
  ('19000000-0000-0000-0000-000000000001', 'vendor2b-staff@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('19000000-0000-0000-0000-000000000002', 'vendor2b-manager@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('19000000-0000-0000-0000-000000000003', 'vendor2b-other-staff@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('19000000-0000-0000-0000-000000000004', 'vendor2b-other-tenant@test.invalid', 'authenticated', 'authenticated', now(), now());

insert into public.restaurants (
  id, name, slug, whatsapp_number, status, is_active, country_code,
  currency_code, locale, time_zone, phone_country_code, shift_marketplace_channels, finance_enabled
) values
  ('29000000-0000-0000-0000-000000000001', 'Vendor Test', 'vendor2b-test',
   '971500000195', 'live', true, 'AE', 'AED', 'en-AE', 'Asia/Dubai', '971', '{}'::text[], true),
  ('29000000-0000-0000-0000-000000000002', 'Vendor Other', 'vendor2b-other',
   '971500000196', 'live', true, 'AE', 'AED', 'en-AE', 'Asia/Dubai', '971', '{}'::text[], true);

insert into public.restaurant_users (id, restaurant_id, user_id, email, role, accepted_at) values
  ('39000000-0000-0000-0000-000000000001', '29000000-0000-0000-0000-000000000001',
   '19000000-0000-0000-0000-000000000001', 'vendor2b-staff@test.invalid', 'staff', now()),
  ('39000000-0000-0000-0000-000000000002', '29000000-0000-0000-0000-000000000001',
   '19000000-0000-0000-0000-000000000002', 'vendor2b-manager@test.invalid', 'manager', now()),
  ('39000000-0000-0000-0000-000000000003', '29000000-0000-0000-0000-000000000001',
   '19000000-0000-0000-0000-000000000003', 'vendor2b-other-staff@test.invalid', 'staff', now()),
  ('39000000-0000-0000-0000-000000000004', '29000000-0000-0000-0000-000000000002',
   '19000000-0000-0000-0000-000000000004', 'vendor2b-other-tenant@test.invalid', 'manager', now());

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

-- What the cash report counts as paid on a day, as in finance-report-data.ts.
create function pg_temp.cash_out(r uuid, day date) returns bigint language sql as $$
  select coalesce(sum(case payment_status when 'paid' then total_fils
    when 'partial' then coalesce(paid_amount_fils, 0) else 0 end), 0)::bigint
  from public.finance_expenses where restaurant_id = r and status = 'approved' and paid_on = day;
$$;
grant execute on function pg_temp.cash_out(uuid, date) to service_role;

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
  foreach signature in array array[
    'public.fill_finance_expense_vendor()',
    'public.fill_paid_out_link_vendor()',
    'public.require_finance_actor(uuid,uuid,text)',
    'public.resolve_bill_vendor(uuid,uuid,text,uuid)',
    'public.set_finance_expense_vendor(uuid,uuid,uuid,text,uuid)',
    'public.mark_finance_expense_paid(uuid,uuid,date,text,uuid)',
    'public.undo_finance_expense_paid(uuid,uuid,uuid)',
    'public.get_vendor_bills(uuid,uuid,integer,integer)',
    'public.merge_vendors(uuid,uuid,uuid,uuid)',
    'public.finance_pay_expense_from_till(uuid,uuid,uuid,boolean,uuid)'
  ] loop
    if has_function_privilege('authenticated', signature, 'execute')
       or has_function_privilege('anon', signature, 'execute') then
      raise exception 'Browser roles can execute %', signature;
    end if;
  end loop;
end $$;

insert into public.finance_settings (restaurant_id) values
  ('29000000-0000-0000-0000-000000000001'), ('29000000-0000-0000-0000-000000000002')
on conflict do nothing;
update public.finance_settings set paid_out_tracking_from = current_date - 30
where restaurant_id = '29000000-0000-0000-0000-000000000001';
delete from public.finance_role_permissions where restaurant_id = '29000000-0000-0000-0000-000000000001';
insert into public.finance_role_permissions (restaurant_id, role, can_view, can_create, can_approve) values
  ('29000000-0000-0000-0000-000000000001', 'staff', false, true, false),
  ('29000000-0000-0000-0000-000000000001', 'manager', true, true, true);

set local role service_role;

do $$
declare
  r constant uuid := '29000000-0000-0000-0000-000000000001';
  r2 constant uuid := '29000000-0000-0000-0000-000000000002';
  staff constant uuid := '19000000-0000-0000-0000-000000000001';
  manager constant uuid := '19000000-0000-0000-0000-000000000002';
  other_manager constant uuid := '19000000-0000-0000-0000-000000000004';
  today date := (now() at time zone 'Asia/Dubai')::date;
  category uuid; noor uuid; old_noor uuid; gas uuid; closed uuid; foreign_vendor uuid;
  sid uuid; doc uuid; bill uuid; other_bill uuid; paid_out uuid; card uuid; link uuid; advance uuid;
  result jsonb; before_row jsonb; vendor_count bigint; before_cash bigint; n integer := 0;
begin
  select id into category from public.finance_categories
  where restaurant_id = r and name = 'Ingredients & packaging';
  noor := public.save_vendor(r, null, 'Al Noor Vegetables', null, null, null, false, null, manager);
  old_noor := public.save_vendor(r, null, 'Al Noor Veg', null, null, null, false, null, manager);
  gas := public.save_vendor(r, null, 'City Gas', null, null, null, false, null, manager);
  closed := public.save_vendor(r, null, 'Closed Shop', null, null, null, false, null, manager);
  foreign_vendor := public.save_vendor(r2, null, 'Foreign', null, null, null, false, null, other_manager);
  perform public.merge_vendors(r, old_noor, noor, manager);
  perform public.set_vendor_status(r, closed, 'deactivate', manager);

  -- The vendor picked on a form.
  perform pg_temp.must_equal(public.resolve_bill_vendor(r, noor, null, staff), 'Al Noor Vegetables', 'picked vendor');
  perform pg_temp.must_equal(public.resolve_bill_vendor(r, old_noor, null, staff), 'Al Noor Vegetables', 'merged vendor');
  perform pg_temp.must_equal(public.resolve_bill_vendor(r, null, 'al noor  VEG', staff), 'Al Noor Vegetables', 'typed old name');
  perform pg_temp.must_equal(public.resolve_bill_vendor(r, null, ' New  Shop ', staff), 'New Shop', 'new vendor');
  if (select reviewed_at from public.vendors where restaurant_id = r and name = 'New Shop') is not null then
    raise exception 'A vendor added by staff is not marked to check';
  end if;
  perform pg_temp.must_fail(format('select public.resolve_bill_vendor(%L,%L,null,%L)', r, closed, manager), 'inactive');
  perform pg_temp.must_fail(format('select public.resolve_bill_vendor(%L,%L,null,%L)', r, foreign_vendor, manager), 'Vendor not found');
  perform pg_temp.must_fail(format('select public.resolve_bill_vendor(%L,%L,null,%L)', r, noor, other_manager), 'Finance permission');

  -- Every way of creating a bill.
  select count(*) into vendor_count from public.vendors where restaurant_id = r;
  bill := pg_temp.bill(r, category, 'AL NOOR  vegetables', 1000, manager);
  perform pg_temp.must_equal(pg_temp.vendor_of(bill), noor, 'typed bill');
  perform pg_temp.must_equal(pg_temp.vendor_of(pg_temp.bill(r, category, 'Al Noor Veg', 1000, manager)), noor, 'old name');
  perform pg_temp.must_equal(pg_temp.vendor_of(pg_temp.bill(r, category, 'Unknown', 1000, manager)), null::uuid, 'unknown name');
  perform pg_temp.must_equal(pg_temp.vendor_of(pg_temp.bill(r, category, 'Closed shop', 1000, manager)), null::uuid, 'inactive name');
  perform pg_temp.must_equal(pg_temp.vendor_of(pg_temp.bill(r, category, 'Foreign', 1000, manager)), null::uuid, 'other restaurant');
  perform pg_temp.must_equal(pg_temp.vendor_of(pg_temp.bill(r, category, null, 1000, manager)), null::uuid, 'no name');
  other_bill := pg_temp.bill(r, category, 'City Gas', 1000, staff, 'draft');
  update public.finance_expenses set status = 'approved', approved_by = manager, approved_at = now() where id = other_bill;
  perform pg_temp.must_equal(pg_temp.vendor_of(other_bill), gas, 'draft approved');
  perform pg_temp.must_equal((select count(*) from public.vendors where restaurant_id = r), vendor_count, 'a bill added a vendor');
  begin
    update public.finance_expenses set vendor_id = foreign_vendor where id = bill;
    raise exception 'A bill took another restaurant''s vendor';
  exception when foreign_key_violation then null;
  end;
  delete from public.finance_expenses where restaurant_id = r;

  sid := public.open_restaurant_shift_v2(r, 'Morning', 5000, null, staff);
  bill := public.create_finance_expense_from_till(r, category, 'Veg', 'Al Noor Veg', current_date, 2000, 0, 2000,
    false, null, null, null, sid, false, manager);
  perform pg_temp.must_equal(pg_temp.vendor_of(bill), noor, 'from the till');
  select paid_out_id into paid_out from public.finance_paid_out_links where expense_id = bill;
  perform pg_temp.must_equal((select vendor_id from public.shift_cash_paid_outs where id = paid_out), noor, 'till paid-out');

  -- Scanned: posted, posted from the till, and attached to a cash or card paid-out.
  for n in 1..4 loop
    paid_out := null; card := null;
    if n = 3 then paid_out := public.add_shift_cash_paid_out(r, sid, 33, 'veg', staff); end if;
    if n = 4 then card := public.add_shift_card_paid_out(r, sid, 34, 'veg', staff); end if;
    insert into public.finance_documents (
      restaurant_id, uploaded_by, storage_path, original_name, mime_type, byte_size, file_hash,
      status, extracted_json, shift_paid_out_id, shift_card_paid_out_id
    ) values (r, manager, r || '/doc' || n, 'bill.jpg', 'image/jpeg', 10, repeat(n::text, 64),
      'extracted', '{}'::jsonb, paid_out, card) returning id into doc;
    bill := case n
      when 1 then public.approve_finance_document_v2(r, doc, category, 'Al Noor Vegetables', 'S1', current_date, 3100, 0, 3100, false,
        'unpaid', null, null, null, 'Scan', '[]', null, null, null, manager)
      when 2 then public.approve_finance_document_from_till_v2(r, doc, category, 'Al Noor Vegetables', 'S2', current_date, 3200, 0, 3200, false,
        'Scan', '[]', null, null, null, sid, false, manager)
      when 3 then public.approve_finance_paid_out_receipt_v2(r, doc, category, 'Al Noor Vegetables', 'S3', current_date, 3300, 0, 3300, false,
        'Scan', '[]', null, null, null, false, null, manager)
      else public.approve_finance_card_paid_out_receipt(
        target_restaurant_id => r, target_document_id => doc, requested_category_id => category,
        requested_supplier_name => 'Al Noor Vegetables', requested_invoice_number => 'S4', requested_incurred_on => current_date,
        requested_subtotal_fils => 3400, requested_input_vat_fils => 0, requested_total_fils => 3400,
        requested_vat_inclusive => false, requested_description => 'Scan', requested_lines => '[]',
        requested_service_period_start => null, requested_service_period_end => null, requested_recurring_cost_id => null,
        confirm_mismatch => false, requested_mismatch_reason => null, event_actor_user_id => manager)
    end;
    perform pg_temp.must_equal(pg_temp.vendor_of(bill), noor, 'scan ' || n);
    if n = 3 then
      perform pg_temp.must_equal((select vendor_id from public.shift_cash_paid_outs where id = paid_out), noor, 'receipt paid-out');
      perform pg_temp.must_equal((select reason from public.shift_cash_paid_outs where id = paid_out), 'veg', 'paid-out text changed');
    elsif n = 4 then
      perform pg_temp.must_equal((select vendor_id from public.shift_card_paid_outs where id = card), noor, 'receipt card paid-out');
    end if;
  end loop;
  if not exists (select 1 from public.finance_audit_events where entity_type = 'paid_out_vendor'
                 and entity_id = card and actor_id = manager and after_state->>'vendor_id' = noor::text) then
    raise exception 'A vendor filled in by matching is not in the history';
  end if;

  -- Saved as a bill: the paid-out's vendor is used when none is given.
  paid_out := public.add_shift_vendor_paid_out(r, sid, 'cash', 41, gas, null, null, staff);
  bill := public.convert_finance_paid_out_to_expense(r, paid_out, category, null, null, manager);
  perform pg_temp.must_equal(pg_temp.vendor_of(bill), gas, 'convert');
  card := public.add_shift_vendor_paid_out(r, sid, 'card', 42, gas, null, null, staff);
  bill := public.convert_finance_card_paid_out_to_expense(r, card, category, null, 'City Gas', manager);
  perform pg_temp.must_equal(pg_temp.vendor_of(bill), gas, 'convert card');

  -- Matching: only an empty side is filled.
  paid_out := public.add_shift_vendor_paid_out(r, sid, 'cash', 51, gas, null, null, staff);
  bill := pg_temp.bill(r, category, 'Some text', 5100, manager);
  link := public.link_finance_paid_out_to_expense(r, paid_out, bill, false, null, manager);
  perform pg_temp.must_equal(pg_temp.vendor_of(bill), gas, 'bill filled');
  perform pg_temp.must_equal((select supplier_name from public.finance_expenses where id = bill), 'Some text', 'supplier text changed');
  perform public.unlink_finance_paid_out(r, link, 'wrong', manager);
  perform pg_temp.must_equal(pg_temp.vendor_of(bill), gas, 'unmatched bill');
  perform pg_temp.must_equal((select vendor_id from public.shift_cash_paid_outs where id = paid_out), gas, 'unmatched payment');
  other_bill := pg_temp.bill(r, category, 'Al Noor Vegetables', 5100, manager);
  perform public.link_finance_paid_out_to_expense(r, paid_out, other_bill, false, null, manager);
  perform pg_temp.must_equal(pg_temp.vendor_of(other_bill), noor, 'different vendors: bill');
  perform pg_temp.must_equal((select vendor_id from public.shift_cash_paid_outs where id = paid_out), gas, 'different vendors: payment');
  advance := public.add_shift_cash_paid_out(r, sid, 7, 'advance', manager);
  insert into public.staff_members (id, restaurant_id, full_name, phone, joining_date) values
    ('49000000-0000-0000-0000-000000000001', r, 'Test Person', '971500000198', current_date);
  insert into public.staff_salary_advances (
    restaurant_id, staff_id, requested_fils, amount_fils, status, requested_via,
    decided_by_user_id, decided_at, payment_method, paid_on, paid_by_user_id, paid_at, shift_paid_out_id
  ) values (r, '49000000-0000-0000-0000-000000000001', 700, 700, 'paid', 'owner',
    manager, now(), 'cash_till', current_date, manager, now(), advance);
  perform public.link_finance_paid_out_to_expense(r, advance, pg_temp.bill(r, category, 'City Gas', 700, manager), false, null, manager);
  perform pg_temp.must_equal((select vendor_id from public.shift_cash_paid_outs where id = advance), null::uuid, 'advance got a vendor');

  -- Set or change a bill's vendor: nothing else moves.
  bill := pg_temp.bill(r, category, 'Mystery', 6000, manager);
  select to_jsonb(expense) - array['vendor_id', 'updated_at'] into before_row from public.finance_expenses expense where id = bill;
  perform pg_temp.must_fail(format('select public.set_finance_expense_vendor(%L,%L,%L,null,%L)', r, bill, noor, staff), 'Finance permission');
  perform pg_temp.must_fail(format('select public.set_finance_expense_vendor(%L,%L,%L,null,%L)', r, bill, noor, other_manager), 'Finance permission');
  perform pg_temp.must_fail(format('select public.set_finance_expense_vendor(%L,%L,%L,null,%L)', r2, bill, foreign_vendor, other_manager), 'Finance permission');
  perform pg_temp.must_fail(format('select public.set_finance_expense_vendor(%L,%L,%L,null,%L)', r, bill, foreign_vendor, manager), 'Vendor not found');
  perform pg_temp.must_equal(public.set_finance_expense_vendor(r, bill, old_noor, null, manager), 'Al Noor Vegetables', 'set vendor');
  perform pg_temp.must_equal(pg_temp.vendor_of(bill), noor, 'vendor set');
  perform pg_temp.must_equal(public.set_finance_expense_vendor(r, bill, null, 'Mystery LLC', manager), 'Mystery LLC', 'set new vendor');
  perform pg_temp.must_equal((select to_jsonb(expense) - array['vendor_id', 'updated_at'] from public.finance_expenses expense where id = bill), before_row, 'set vendor changed the bill');
  update public.finance_expenses set status = 'void', approved_by = null, approved_at = null where id = bill;
  select count(*) into vendor_count from public.vendors where restaurant_id = r;
  perform pg_temp.must_fail(format('select public.set_finance_expense_vendor(%L,%L,null,''Orphan'',%L)', r, bill, manager), 'deleted');
  perform pg_temp.must_equal((select count(*) from public.vendors where restaurant_id = r), vendor_count, 'orphan vendor');

  -- Mark as paid, and undo.
  bill := pg_temp.bill(r, category, 'City Gas', 7000, manager);
  select to_jsonb(expense) - 'updated_at' into before_row from public.finance_expenses expense where id = bill;
  before_cash := pg_temp.cash_out(r, today - 5);
  perform pg_temp.must_fail(format('select public.mark_finance_expense_paid(%L,%L,%L,''card'',%L)', r, bill, today, staff), 'Finance permission');
  perform pg_temp.must_fail(format('select public.mark_finance_expense_paid(%L,%L,%L,''card'',%L)', r, bill, today, other_manager), 'Finance permission');
  perform pg_temp.must_fail(format('select public.mark_finance_expense_paid(%L,%L,%L,''card'',%L)', r, bill, today + 1, manager), 'future');
  perform pg_temp.must_fail(format('select public.mark_finance_expense_paid(%L,%L,%L,''till'',%L)', r, bill, today, manager), 'how it was paid');
  perform pg_temp.must_fail(format('select public.undo_finance_expense_paid(%L,%L,%L)', r, bill, manager), 'not marked as paid');
  perform pg_temp.must_equal(pg_temp.cash_out(r, today - 5), before_cash, 'refused change moved cash');
  before_cash := (select sum(pg_temp.cash_out(r, today - day)) from generate_series(0, 4) day);
  perform public.mark_finance_expense_paid(r, bill, today - 5, 'bank_transfer', manager);
  perform pg_temp.must_equal(pg_temp.cash_out(r, today - 5), 7000::bigint, 'paid on the chosen day');
  perform pg_temp.must_equal((select sum(pg_temp.cash_out(r, today - day))::bigint from generate_series(0, 4) day), before_cash, 'other days');
  perform pg_temp.must_fail(format('select public.mark_finance_expense_paid(%L,%L,%L,''card'',%L)', r, bill, today, manager), 'already paid');
  perform pg_temp.must_fail(format('select public.undo_finance_expense_paid(%L,%L,%L)', r, bill, staff), 'Finance permission');
  perform public.undo_finance_expense_paid(r, bill, manager);
  perform pg_temp.must_equal((select to_jsonb(expense) - 'updated_at' from public.finance_expenses expense where id = bill), before_row, 'undo');
  perform pg_temp.must_fail(format('select public.mark_finance_expense_paid(%L,%L,%L,''card'',%L)', r,
    pg_temp.bill(r, category, null, 1, staff, 'draft'), today, manager), 'Check this bill first');
  perform public.record_finance_payment(r, jsonb_build_array(jsonb_build_object('expense_id', bill, 'applied_fils', 1)),
    today, 'card', null, null, manager);
  perform pg_temp.must_fail(format('select public.mark_finance_expense_paid(%L,%L,%L,''card'',%L)', r, bill, today, manager), 'partly paid');
  -- other_bill was matched above.
  perform pg_temp.must_fail(format('select public.undo_finance_expense_paid(%L,%L,%L)', r, other_bill, manager), 'matched to a shift payment');

  -- The vendor page. A new vendor, so every figure is known.
  gas := public.save_vendor(r, null, 'Page Vendor', null, null, null, false, null, manager);
  bill := pg_temp.bill(r, category, 'Page Vendor', 10000, manager);              -- unpaid
  perform pg_temp.bill(r, category, 'Page Vendor', 99, manager, 'draft');          -- not checked yet
  other_bill := pg_temp.bill(r, category, 'Page Vendor', 2500, manager);         -- partly paid
  perform public.record_finance_payment(r, jsonb_build_array(jsonb_build_object('expense_id', other_bill, 'applied_fils', 500)),
    today, 'card', null, null, manager);
  other_bill := pg_temp.bill(r, category, 'Page Vendor', 2600, manager);         -- partly paid, amount unknown
  update public.finance_expenses set payment_status = 'partial' where id = other_bill;
  other_bill := pg_temp.bill(r, category, 'Page Vendor', 7700, manager);         -- deleted
  update public.finance_expenses set status = 'void', approved_by = null, approved_at = null where id = other_bill;
  other_bill := pg_temp.bill(r, category, 'Page Vendor', 8800, manager);         -- paid last year
  perform public.mark_finance_expense_paid(r, other_bill, (date_trunc('year', today) - interval '1 day')::date, 'card', manager);
  other_bill := pg_temp.bill(r, category, 'Page Vendor', 6100, manager);         -- paid today
  perform public.mark_finance_expense_paid(r, other_bill, today, 'cash', manager);
  paid_out := public.add_shift_vendor_paid_out(r, sid, 'cash', 61, gas, null, null, staff);
  perform public.add_shift_vendor_paid_out(r, sid, 'cash', 62, gas, null, null, staff);
  result := public.get_vendor_bills(r, gas);
  perform pg_temp.must_equal((result->>'total')::int, 6, 'bills listed');
  perform pg_temp.must_equal(jsonb_array_length(result->'bills'), 6, 'bills on the page');
  perform pg_temp.must_equal(result->'paid_other_ways', '{"count": 2, "fils": 6600}'::jsonb, 'paid other ways');
  perform pg_temp.must_equal(result->'unpaid', '{"count": 1, "fils": 14600}'::jsonb, 'unpaid, with what is left on partly paid bills');
  perform pg_temp.must_equal((result->>'partly_paid')::int, 2, 'partly paid');
  perform pg_temp.must_equal(jsonb_array_length(result->'same_payment'), 1, 'same payment');
  perform pg_temp.must_equal(result->'same_payment'->0->>'expense_id', other_bill::text, 'same payment bill');
  perform pg_temp.must_equal(result->'same_payment'->0->>'paid_out_id', paid_out::text, 'same payment paid-out');
  perform pg_temp.must_equal(jsonb_array_length(public.get_vendor_bills(r, gas, 4, 4)->'bills'), 2, 'second page');
  perform pg_temp.must_equal((public.get_vendor_bills(r2, gas)->>'total')::int, 0, 'other tenant');
  -- Once matched it is only in "Paid from shifts".
  link := public.link_finance_paid_out_to_expense(r, paid_out, other_bill, false, null, manager);
  result := public.get_vendor_bills(r, gas);
  perform pg_temp.must_equal(result->'paid_other_ways', '{"count": 1, "fils": 500}'::jsonb, 'matched bill counted twice');
  perform pg_temp.must_equal(jsonb_array_length(result->'same_payment'), 0, 'matched pair still offered');
  perform public.unlink_finance_paid_out(r, link, 'wrong', manager);
  perform pg_temp.must_equal((select payment_status from public.finance_expenses where id = other_bill), 'unpaid', 'unmatched bill is unpaid again');
  perform public.mark_finance_expense_paid(r, other_bill, today, 'cash', manager);
  perform pg_temp.must_equal(jsonb_array_length(public.get_vendor_bills(r, gas)->'same_payment'), 1, 'pair offered again');
  perform public.undo_finance_expense_paid(r, other_bill, manager);
  perform public.mark_finance_expense_paid(r, other_bill, today - 4, 'cash', manager);
  perform pg_temp.must_equal(jsonb_array_length(public.get_vendor_bills(r, gas)->'same_payment'), 0, 'four days apart');

  -- Merging moves bills, deleted ones too, and nothing else about them.
  select jsonb_agg(to_jsonb(expense) - array['vendor_id', 'updated_at', 'updated_by'] order by id) into before_row
  from public.finance_expenses expense where restaurant_id = r;
  result := public.merge_vendors(r, gas, noor, manager);
  perform pg_temp.must_equal((result->>'moved')::int, 2, 'merged payments');
  perform pg_temp.must_equal((result->>'moved_bills')::int, 6, 'merged bills');
  perform pg_temp.must_equal((select count(*) from public.finance_expenses where vendor_id = gas), 0::bigint, 'bills left behind');
  perform pg_temp.must_equal((select jsonb_agg(to_jsonb(expense) - array['vendor_id', 'updated_at', 'updated_by'] order by id)
    from public.finance_expenses expense where restaurant_id = r), before_row, 'merge changed bills');
  perform pg_temp.must_equal((select jsonb_array_length(after_state->'moved_bill_ids') from public.finance_audit_events
    where entity_id = gas and action = 'merge'), 7, 'merge history');
end $$;

-- Without Finance nobody can pick a vendor for a bill or change one.
reset role;
update public.restaurants set finance_enabled = false where id = '29000000-0000-0000-0000-000000000001';
set local role service_role;
select pg_temp.must_fail($q$select public.resolve_bill_vendor('29000000-0000-0000-0000-000000000001', null, 'X',
  '19000000-0000-0000-0000-000000000002')$q$, 'Finance permission');
reset role;

-- Permanently deleting a restaurant still works with vendors on bills.
delete from public.staff_salary_advances where restaurant_id = '29000000-0000-0000-0000-000000000001';
update public.restaurants set status = 'cancelled' where id = '29000000-0000-0000-0000-000000000001';
set local role service_role;
do $$ begin
  perform public.delete_restaurant_permanently(
    '29000000-0000-0000-0000-000000000001', 'vendor2b-test', '19000000-0000-0000-0000-000000000002');
  if exists (select 1 from public.vendors where restaurant_id = '29000000-0000-0000-0000-000000000001') then
    raise exception 'Restaurant deletion left vendors';
  end if;
end $$;

rollback;
