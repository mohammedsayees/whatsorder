-- Rollback-only checks for vendors on paid-outs: tenant isolation, who may do
-- what, no orphan vendors, unchanged shift maths, and frozen reports.
begin;

insert into auth.users (id, email, role, aud, created_at, updated_at) values
  ('17000000-0000-0000-0000-000000000001', 'vendor-staff@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('17000000-0000-0000-0000-000000000002', 'vendor-manager@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('17000000-0000-0000-0000-000000000003', 'vendor-other-staff@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('17000000-0000-0000-0000-000000000004', 'vendor-other-tenant@test.invalid', 'authenticated', 'authenticated', now(), now());

insert into public.restaurants (
  id, name, slug, whatsapp_number, status, is_active, country_code,
  currency_code, locale, time_zone, phone_country_code, shift_marketplace_channels, finance_enabled
) values
  ('27000000-0000-0000-0000-000000000001', 'Vendor Test', 'vendor-test',
   '971500000093', 'live', true, 'AE', 'AED', 'en-AE', 'Asia/Dubai', '971', '{}'::text[], true),
  ('27000000-0000-0000-0000-000000000002', 'Vendor Other', 'vendor-other',
   '971500000094', 'live', true, 'AE', 'AED', 'en-AE', 'Asia/Dubai', '971', '{}'::text[], true);

insert into public.restaurant_users (id, restaurant_id, user_id, email, role, accepted_at) values
  ('37000000-0000-0000-0000-000000000001', '27000000-0000-0000-0000-000000000001',
   '17000000-0000-0000-0000-000000000001', 'vendor-staff@test.invalid', 'staff', now()),
  ('37000000-0000-0000-0000-000000000002', '27000000-0000-0000-0000-000000000001',
   '17000000-0000-0000-0000-000000000002', 'vendor-manager@test.invalid', 'manager', now()),
  ('37000000-0000-0000-0000-000000000003', '27000000-0000-0000-0000-000000000001',
   '17000000-0000-0000-0000-000000000003', 'vendor-other-staff@test.invalid', 'staff', now()),
  ('37000000-0000-0000-0000-000000000004', '27000000-0000-0000-0000-000000000002',
   '17000000-0000-0000-0000-000000000004', 'vendor-other-tenant@test.invalid', 'manager', now());

do $$
declare
  signature text;
begin
  foreach signature in array array[
    'public.resolve_paid_out_vendor(uuid,uuid,text,text,uuid)',
    'public.add_shift_vendor_paid_out(uuid,uuid,text,numeric,uuid,text,text,uuid)',
    'public.set_shift_paid_out_vendor(uuid,text,uuid,uuid,text,text,uuid)',
    'public.save_vendor(uuid,uuid,text,text,text,text,boolean,uuid,uuid)',
    'public.set_vendor_status(uuid,uuid,text,uuid)',
    'public.get_vendor_payment_summary(uuid)'
  ] loop
    if has_function_privilege('authenticated', signature, 'execute')
       or has_function_privilege('anon', signature, 'execute') then
      raise exception 'Browser roles can execute %', signature;
    end if;
  end loop;
end $$;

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

set local role service_role;

do $$
declare
  r constant uuid := '27000000-0000-0000-0000-000000000001';
  r2 constant uuid := '27000000-0000-0000-0000-000000000002';
  staff constant uuid := '17000000-0000-0000-0000-000000000001';
  manager constant uuid := '17000000-0000-0000-0000-000000000002';
  other_staff constant uuid := '17000000-0000-0000-0000-000000000003';
  other_manager constant uuid := '17000000-0000-0000-0000-000000000004';
  sid uuid; day_id uuid; noor uuid; dairy uuid; foreign_vendor uuid; category uuid; foreign_category uuid;
  first_id uuid; card_id uuid; other_id uuid; bill_paid_out uuid; expense_id uuid; advance_paid_out uuid;
  before_summary jsonb; after_summary jsonb; report_before jsonb;
  cash_row public.shift_cash_paid_outs%rowtype;
  vendor_row public.vendors%rowtype;
  vendor_count integer; report_count integer;
begin
  sid := public.open_restaurant_shift_v2(r, 'Morning', 500, null, staff);
  select business_day_id into day_id from public.restaurant_shifts where id = sid;
  update public.restaurant_shifts set opened_at = now() - interval '1 hour' where id = sid;
  select id into category from public.finance_categories where restaurant_id = r and name = 'Ingredients & packaging';
  select id into foreign_category from public.finance_categories where restaurant_id = r2 and name = 'Ingredients & packaging';
  foreign_vendor := public.save_vendor(r2, null, 'Foreign', null, null, null, false, null, other_manager);

  -- A cashier adds a vendor with the paid-out; it waits for a manager.
  first_id := public.add_shift_vendor_paid_out(r, sid, 'cash', 50, null, '  Al   Noor ', 'invoice 1', staff);
  select * into cash_row from public.shift_cash_paid_outs where id = first_id;
  noor := cash_row.vendor_id;
  select * into vendor_row from public.vendors where id = noor;
  if cash_row.reason <> 'Al Noor: invoice 1' or cash_row.vendor_note <> 'invoice 1'
     or vendor_row.name <> 'Al Noor' or vendor_row.reviewed_at is not null or vendor_row.created_by <> staff then
    raise exception 'New vendor paid-out is wrong: % %', cash_row, vendor_row;
  end if;

  -- Same name in another case or spacing uses the same vendor, by card too.
  card_id := public.add_shift_vendor_paid_out(r, sid, 'card', 30, null, 'AL NOOR', null, staff);
  if (select vendor_id from public.shift_card_paid_outs where id = card_id) <> noor
     or (select reason from public.shift_card_paid_outs where id = card_id) <> 'Al Noor' then
    raise exception 'Card paid-out did not reuse the vendor';
  end if;

  -- Money is the same whether the paid-out has a vendor or not.
  before_summary := public.calculate_restaurant_shift_summary(r, sid);
  perform public.void_shift_cash_paid_out(r, first_id, 'compare', staff);
  first_id := public.add_shift_cash_paid_out(r, sid, 50, 'Al Noor veg', staff);
  after_summary := public.calculate_restaurant_shift_summary(r, sid);
  if before_summary is distinct from after_summary
     or (after_summary->>'cash_paid_out_total')::numeric <> 50 then
    raise exception 'Vendor changed shift totals: % / %', before_summary, after_summary;
  end if;

  -- Refusals leave no vendor behind.
  select count(*) into vendor_count from public.vendors where restaurant_id = r;
  perform pg_temp.must_fail(format('select public.add_shift_vendor_paid_out(%L,%L,''cash'',10,null,''Orphan'',null,%L)', r, sid, other_staff),
    'Only the shift opener or restaurant management can add a paid-out');
  perform pg_temp.must_fail(format('select public.add_shift_vendor_paid_out(%L,%L,''cash'',0,null,''Orphan'',null,%L)', r, sid, staff),
    'Paid-out amount must be greater than zero');
  perform pg_temp.must_fail(format('select public.add_shift_vendor_paid_out(%L,%L,''cash'',10,null,'' '',null,%L)', r, sid, staff),
    'Choose a vendor');
  perform pg_temp.must_fail(format('select public.add_shift_vendor_paid_out(%L,%L,''cash'',10,%L,null,null,%L)', r, sid, foreign_vendor, staff),
    'Vendor not found');
  perform pg_temp.must_fail(format('select public.add_shift_vendor_paid_out(%L,%L,''cash'',10,%L,null,%L,%L)', r, sid, noor, repeat('x', 171), staff),
    'Notes can be up to 170');
  if (select count(*) from public.vendors where restaurant_id = r) <> vendor_count then
    raise exception 'A refused paid-out left a vendor behind';
  end if;

  -- The longest name and note still fit the reason column.
  other_id := public.add_shift_vendor_paid_out(r, sid, 'cash', 1, null, repeat('n', 120), repeat('x', 170), manager);
  perform public.void_shift_cash_paid_out(r, other_id, 'length check', manager);

  -- Managing vendors: managers only, own tenant only.
  perform pg_temp.must_fail(format('select public.save_vendor(%L,null,''X'',null,null,null,false,null,%L)', r, staff), 'Only restaurant management');
  perform pg_temp.must_fail(format('select public.save_vendor(%L,null,''X'',null,null,null,false,null,%L)', r, other_manager), 'Only restaurant management');
  perform pg_temp.must_fail(format('select public.set_vendor_status(%L,%L,''deactivate'',%L)', r, noor, staff), 'Only restaurant management');
  perform pg_temp.must_fail(format('select public.set_vendor_status(%L,%L,''deactivate'',%L)', r, foreign_vendor, manager), 'Vendor not found');
  perform pg_temp.must_fail(format('select public.save_vendor(%L,%L,''X'',null,null,null,false,null,%L)', r, foreign_vendor, manager), 'Vendor not found');
  perform pg_temp.must_fail(format('select public.save_vendor(%L,null,''al  noor'',null,null,null,false,null,%L)', r, manager), 'already exists');
  perform pg_temp.must_fail(format('select public.save_vendor(%L,null,''Y'',null,null,null,true,%L,%L)', r, foreign_category, manager), 'active expense category');
  dairy := public.save_vendor(r, null, 'Dairy', '050', 'TRN1', 'note', true, category, manager);
  -- Someone without Finance access edits it: the category is kept.
  perform public.save_vendor(r, dairy, 'Dairy Co', null, null, null, false, null, manager);
  select * into vendor_row from public.vendors where id = dairy;
  if vendor_row.name <> 'Dairy Co' or vendor_row.name_key <> 'dairy co' or vendor_row.phone is not null
     or vendor_row.default_category_id <> category or vendor_row.reviewed_at is null then
    raise exception 'Vendor edit is wrong: %', vendor_row;
  end if;
  perform public.set_vendor_status(r, noor, 'confirm', manager);
  if (select reviewed_by from public.vendors where id = noor) <> manager then raise exception 'Confirm failed'; end if;

  -- Inactive vendors can't be used by id or by name.
  perform public.set_vendor_status(r, dairy, 'deactivate', manager);
  perform pg_temp.must_fail(format('select public.add_shift_vendor_paid_out(%L,%L,''cash'',10,%L,null,null,%L)', r, sid, dairy, staff), 'inactive');
  perform pg_temp.must_fail(format('select public.add_shift_vendor_paid_out(%L,%L,''cash'',10,null,''dairy co'',null,%L)', r, sid, staff), 'inactive');
  perform public.set_vendor_status(r, dairy, 'reactivate', manager);

  -- Open shift: set (old text becomes the note), change, clear.
  perform pg_temp.must_fail(format('select public.set_shift_paid_out_vendor(%L,''cash'',%L,%L,null,null,%L)', r, first_id, noor, other_staff), 'Only the shift opener');
  perform public.set_shift_paid_out_vendor(r, 'cash', first_id, noor, null, null, staff);
  if (select reason from public.shift_cash_paid_outs where id = first_id) <> 'Al Noor: Al Noor veg' then raise exception 'Set vendor text'; end if;
  perform public.set_shift_paid_out_vendor(r, 'cash', first_id, dairy, null, null, staff);
  if (select reason from public.shift_cash_paid_outs where id = first_id) <> 'Dairy Co: Al Noor veg' then raise exception 'Change vendor text'; end if;
  perform pg_temp.must_fail(format('select public.set_shift_paid_out_vendor(%L,''cash'',%L,null,null,'' '',%L)', r, first_id, staff), 'reason is required');
  perform public.set_shift_paid_out_vendor(r, 'cash', first_id, null, null, 'Petrol', staff);
  select * into cash_row from public.shift_cash_paid_outs where id = first_id;
  if cash_row.vendor_id is not null or cash_row.vendor_note is not null or cash_row.reason <> 'Petrol' then raise exception 'Clear vendor'; end if;
  perform public.set_shift_paid_out_vendor(r, 'cash', first_id, noor, null, null, staff);
  if (select count(*) from public.finance_audit_events where entity_type = 'paid_out_vendor' and entity_id = first_id) <> 4 then
    raise exception 'Vendor changes are not audited';
  end if;
  perform pg_temp.must_fail(format('select public.set_shift_paid_out_vendor(%L,''cash'',%L,%L,null,null,%L)', r, other_id, noor, manager), 'voided paid-out');
  perform pg_temp.must_fail(format('select public.set_shift_paid_out_vendor(%L,''cash'',%L,%L,null,null,%L)', r2, first_id, foreign_vendor, other_manager), 'Paid-out not found');

  -- A bill paid from the till is matched by supplier and keeps its text.
  insert into public.finance_expenses (
    restaurant_id, category_id, description, supplier_name, incurred_on, subtotal_fils, input_vat_fils,
    total_fils, status, payment_status, created_by, updated_by, approved_by, approved_at
  ) values (r, category, 'Milk', 'DAIRY  CO', current_date, 2000, 0, 2000, 'approved', 'unpaid', manager, manager, manager, now())
  returning id into expense_id;
  bill_paid_out := public.finance_pay_expense_from_till(r, expense_id, sid, false, manager);
  if (select vendor_id from public.shift_cash_paid_outs where id = bill_paid_out) is distinct from dairy then
    raise exception 'Bill payment was not matched to its vendor';
  end if;
  perform pg_temp.must_fail(format('select public.set_shift_paid_out_vendor(%L,''cash'',%L,%L,null,null,%L)', r, bill_paid_out, noor, staff), 'vendor of a bill payment');
  perform public.set_shift_paid_out_vendor(r, 'cash', bill_paid_out, noor, null, null, manager);
  if (select reason from public.shift_cash_paid_outs where id = bill_paid_out) not like 'Bill: DAIRY%' then raise exception 'Bill text changed'; end if;

  -- Totals: cash 50 + 20, card 30, voids left out.
  if not exists (select 1 from public.get_vendor_payment_summary(r)
                 where vendor_id = noor and month_cash = 70 and month_card = 30 and last_paid_at is not null)
     or exists (select 1 from public.get_vendor_payment_summary(r2)) then
    raise exception 'Vendor totals are wrong';
  end if;

  -- After close: managers only, and nothing already recorded changes.
  perform public.close_restaurant_shift_v3(r, sid, 430, 0, null, '[]'::jsonb, null, staff);
  select to_jsonb(shift) into report_before from public.restaurant_shifts shift where id = sid;
  select count(*) into report_count from public.shift_close_reports where shift_id = sid;
  perform pg_temp.must_fail(format('select public.set_shift_paid_out_vendor(%L,''cash'',%L,%L,null,null,%L)', r, first_id, dairy, staff), 'after shift close');
  perform public.close_business_day(r, day_id, manager);
  perform public.set_shift_paid_out_vendor(r, 'cash', first_id, dairy, null, null, manager);
  perform public.set_shift_paid_out_vendor(r, 'card', card_id, null, null, null, manager);
  if (select vendor_id from public.shift_cash_paid_outs where id = first_id) <> dairy
     or (select reason from public.shift_cash_paid_outs where id = first_id) <> 'Al Noor: Petrol'
     or (select vendor_id from public.shift_card_paid_outs where id = card_id) is not null
     or (select reason from public.shift_card_paid_outs where id = card_id) <> 'Al Noor' then
    raise exception 'Vendor change after close rewrote the record';
  end if;
  if (select to_jsonb(shift) from public.restaurant_shifts shift where id = sid) is distinct from report_before
     or (select count(*) from public.shift_close_reports where shift_id = sid) <> report_count
     or not exists (select 1 from public.shift_close_reports where shift_id = sid
                    and snapshot->'paid_outs' @> '[{"reason": "Al Noor: Petrol"}]') then
    raise exception 'Vendor change after close touched the shift or its report';
  end if;
end $$;

-- Browser reads: managers see their own vendors, staff none, nobody writes.
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '17000000-0000-0000-0000-000000000002', true);
do $$ begin
  if (select count(*) from public.vendors) <> 3
     or exists (select 1 from public.vendors where restaurant_id <> '27000000-0000-0000-0000-000000000001') then
    raise exception 'Manager vendor read is wrong';
  end if;
end $$;
select set_config('request.jwt.claim.sub', '17000000-0000-0000-0000-000000000001', true);
do $$ begin
  if exists (select 1 from public.vendors) then raise exception 'Staff can read vendors'; end if;
  begin
    insert into public.vendors (restaurant_id, name) values ('27000000-0000-0000-0000-000000000001', 'Hack');
    raise exception 'Browser wrote a vendor';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Permanently deleting a restaurant still works with vendors in use.
update public.restaurants set status = 'cancelled' where id = '27000000-0000-0000-0000-000000000001';
set local role service_role;
do $$ begin
  perform public.delete_restaurant_permanently(
    '27000000-0000-0000-0000-000000000001', 'vendor-test', '17000000-0000-0000-0000-000000000002');
  if exists (select 1 from public.vendors where restaurant_id = '27000000-0000-0000-0000-000000000001')
     or not exists (select 1 from public.vendors where restaurant_id = '27000000-0000-0000-0000-000000000002') then
    raise exception 'Restaurant deletion handled vendors wrongly';
  end if;
end $$;

rollback;
