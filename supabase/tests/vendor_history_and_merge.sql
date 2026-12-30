-- Rollback-only checks for vendor history, bulk changes and merging: tenant
-- isolation, managers only, everything moves once, and money never changes.
begin;

insert into auth.users (id, email, role, aud, created_at, updated_at) values
  ('18000000-0000-0000-0000-000000000001', 'vendor2a-staff@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('18000000-0000-0000-0000-000000000002', 'vendor2a-manager@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('18000000-0000-0000-0000-000000000003', 'vendor2a-other-staff@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('18000000-0000-0000-0000-000000000004', 'vendor2a-other-tenant@test.invalid', 'authenticated', 'authenticated', now(), now());

insert into public.restaurants (
  id, name, slug, whatsapp_number, status, is_active, country_code,
  currency_code, locale, time_zone, phone_country_code, shift_marketplace_channels, finance_enabled
) values
  ('28000000-0000-0000-0000-000000000001', 'Vendor Test', 'vendor2a-test',
   '971500000193', 'live', true, 'AE', 'AED', 'en-AE', 'Asia/Dubai', '971', '{}'::text[], true),
  ('28000000-0000-0000-0000-000000000002', 'Vendor Other', 'vendor2a-other',
   '971500000194', 'live', true, 'AE', 'AED', 'en-AE', 'Asia/Dubai', '971', '{}'::text[], true);

insert into public.restaurant_users (id, restaurant_id, user_id, email, role, accepted_at) values
  ('38000000-0000-0000-0000-000000000001', '28000000-0000-0000-0000-000000000001',
   '18000000-0000-0000-0000-000000000001', 'vendor2a-staff@test.invalid', 'staff', now()),
  ('38000000-0000-0000-0000-000000000002', '28000000-0000-0000-0000-000000000001',
   '18000000-0000-0000-0000-000000000002', 'vendor2a-manager@test.invalid', 'manager', now()),
  ('38000000-0000-0000-0000-000000000003', '28000000-0000-0000-0000-000000000001',
   '18000000-0000-0000-0000-000000000003', 'vendor2a-other-staff@test.invalid', 'staff', now()),
  ('38000000-0000-0000-0000-000000000004', '28000000-0000-0000-0000-000000000002',
   '18000000-0000-0000-0000-000000000004', 'vendor2a-other-tenant@test.invalid', 'manager', now());

do $$
declare
  signature text;
begin
  foreach signature in array array[
    'public.lock_kept_vendor(uuid,uuid)',
    'public.resolve_paid_out_vendor(uuid,uuid,text,text,uuid)',
    'public.save_vendor(uuid,uuid,text,text,text,text,boolean,uuid,uuid)',
    'public.set_vendor_status(uuid,uuid,text,uuid)',
    'public.finance_pay_expense_from_till(uuid,uuid,uuid,boolean,uuid)',
    'public.get_vendor_history(uuid,uuid,text,integer,integer)',
    'public.untagged_paid_outs(uuid)',
    'public.get_untagged_paid_out_groups(uuid,boolean,integer,integer)',
    'public.get_untagged_paid_outs_for_text(uuid,text)',
    'public.set_vendor_for_paid_outs(uuid,uuid[],uuid[],uuid,text,uuid)',
    'public.set_vendor_text_ignored(uuid,text,boolean,uuid)',
    'public.merge_vendors(uuid,uuid,uuid,uuid)'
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


create function pg_temp.must_equal(actual anyelement, expected anyelement, label text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception '%: got %, expected %', label, actual, expected;
  end if;
end $$;
grant execute on function pg_temp.must_equal(anyelement, anyelement, text) to service_role;

-- Everything about money and closed reports that must never move.
create function pg_temp.money(r uuid) returns text language sql as $$
  select md5(concat(
    (select string_agg(to_jsonb(shift)::text || public.calculate_restaurant_shift_summary(r, shift.id)::text, '' order by id)
     from public.restaurant_shifts shift where restaurant_id = r),
    (select string_agg(to_jsonb(report)::text, '' order by id)
     from public.shift_close_reports report where restaurant_id = r),
    (select string_agg((to_jsonb(cash) - 'vendor_id')::text, '' order by id)
     from public.shift_cash_paid_outs cash where restaurant_id = r),
    (select string_agg((to_jsonb(card) - 'vendor_id')::text, '' order by id)
     from public.shift_card_paid_outs card where restaurant_id = r),
    (select string_agg(to_jsonb(expense)::text, '' order by id)
     from public.finance_expenses expense where restaurant_id = r)
  ));
$$;
grant execute on function pg_temp.money(uuid) to service_role;

set local role service_role;

do $$
declare
  r constant uuid := '28000000-0000-0000-0000-000000000001';
  r2 constant uuid := '28000000-0000-0000-0000-000000000002';
  staff constant uuid := '18000000-0000-0000-0000-000000000001';
  manager constant uuid := '18000000-0000-0000-0000-000000000002';
  other_manager constant uuid := '18000000-0000-0000-0000-000000000004';
  sid uuid; sid2 uuid; foreign_vendor uuid; category uuid;
  milk uuid[]; milk_card uuid; petrol uuid; voided uuid; advance uuid; open_milk uuid;
  dairy uuid; noor uuid; veg uuid; oldest uuid; third uuid; expense_id uuid; bill_paid_out uuid;
  void_noor uuid; new_paid_out uuid;
  result jsonb; money_before text; audit_count integer; vendor_count integer;
begin
  select id into category from public.finance_categories
  where restaurant_id = r and name = 'Ingredients & packaging';
  foreign_vendor := public.save_vendor(r2, null, 'Foreign', null, null, null, false, null, other_manager);

  sid := public.open_restaurant_shift_v2(r, 'Morning', 500, null, staff);
  update public.restaurant_shifts set opened_at = now() - interval '1 hour' where id = sid;
  milk := array[
    public.add_shift_cash_paid_out(r, sid, 10, 'milk', staff),
    public.add_shift_cash_paid_out(r, sid, 11, 'Milk ', staff),
    public.add_shift_cash_paid_out(r, sid, 12, 'MILK', staff)
  ];
  milk_card := public.add_shift_card_paid_out(r, sid, 13, ' milk', staff);
  petrol := public.add_shift_cash_paid_out(r, sid, 5, 'Petrol', staff);
  voided := public.add_shift_cash_paid_out(r, sid, 6, 'milk', staff);
  perform public.void_shift_cash_paid_out(r, voided, 'mistake', staff);
  advance := public.add_shift_cash_paid_out(r, sid, 7, 'milk', manager);
  insert into public.staff_members (id, restaurant_id, full_name, phone, joining_date) values
    ('48000000-0000-0000-0000-000000000001', r, 'Test Person', '971500000199', current_date);
  insert into public.staff_salary_advances (
    restaurant_id, staff_id, requested_fils, amount_fils, status, requested_via,
    decided_by_user_id, decided_at, payment_method, paid_on, paid_by_user_id, paid_at, shift_paid_out_id
  ) values (r, '48000000-0000-0000-0000-000000000001', 700, 700, 'paid', 'owner',
    manager, now(), 'cash_till', current_date, manager, now(), advance);
  new_paid_out := public.add_shift_vendor_paid_out(r, sid, 'cash', 20, null, 'Al Noor Vegetables', null, staff);
  select vendor_id into noor from public.shift_cash_paid_outs where id = new_paid_out;

  -- Open shifts are never listed or changed in bulk.
  result := public.get_untagged_paid_out_groups(r);
  perform pg_temp.must_equal((result->>'payments')::int, 0, 'open shift listed');
  perform pg_temp.must_fail(format('select public.set_vendor_for_paid_outs(%L,%L,null,%L,null,%L)', r, milk, noor, manager), 'already changed');

  perform public.close_restaurant_shift_v3(r, sid, 435, 0, null, '[]'::jsonb, 'test', staff);
  money_before := pg_temp.money(r);

  -- Groups ignore case and spaces, and leave out voids and salary advances.
  result := public.get_untagged_paid_out_groups(r);
  perform pg_temp.must_equal((result->>'payments')::int, 5, 'untagged payments');
  perform pg_temp.must_equal((result->>'group_count')::int, 2, 'untagged groups');
  perform pg_temp.must_equal(result->'groups'->0->>'text_key', 'milk', 'biggest group first');
  perform pg_temp.must_equal((result->'groups'->0->>'payments')::int, 4, 'milk payments');
  perform pg_temp.must_equal((result->'groups'->0->>'amount')::numeric, 46::numeric, 'milk amount');
  perform pg_temp.must_equal(jsonb_array_length(public.get_untagged_paid_outs_for_text(r, ' Milk')), 4, 'milk list');
  perform pg_temp.must_equal((public.get_untagged_paid_out_groups(r2)->>'payments')::int, 0, 'other tenant sees payments');
  perform pg_temp.must_equal(jsonb_array_length(public.get_untagged_paid_out_groups(r, false, 1, 1)->'groups'), 1, 'second page');

  -- "Not a vendor" hides a text and changes no paid-out.
  perform pg_temp.must_fail(format('select public.set_vendor_text_ignored(%L,''petrol'',true,%L)', r, staff), 'Only restaurant management');
  perform pg_temp.must_fail(format('select public.set_vendor_text_ignored(%L,''petrol'',true,%L)', r, other_manager), 'Only restaurant management');
  perform public.set_vendor_text_ignored(r, ' PETROL', true, manager);
  perform public.set_vendor_text_ignored(r, 'petrol', true, manager);
  result := public.get_untagged_paid_out_groups(r);
  perform pg_temp.must_equal((result->>'payments')::int, 4, 'hidden text still counted');
  perform pg_temp.must_equal((result->>'hidden_group_count')::int, 1, 'hidden groups');
  perform pg_temp.must_equal(public.get_untagged_paid_out_groups(r, true)->'groups'->0->>'text_key', 'petrol', 'show hidden');
  perform public.set_vendor_text_ignored(r, 'Petrol', false, manager);
  perform pg_temp.must_equal((public.get_untagged_paid_out_groups(r)->>'payments')::int, 5, 'shown again');

  -- Bulk: who may, and which rows.
  perform pg_temp.must_fail(format('select public.set_vendor_for_paid_outs(%L,%L,null,%L,null,%L)', r, milk, noor, staff), 'Only restaurant management');
  perform pg_temp.must_fail(format('select public.set_vendor_for_paid_outs(%L,%L,null,%L,null,%L)', r, milk, noor, other_manager), 'Only restaurant management');
  perform pg_temp.must_fail(format('select public.set_vendor_for_paid_outs(%L,%L,null,%L,null,%L)', r, milk, foreign_vendor, manager), 'Vendor not found');
  perform pg_temp.must_fail(format('select public.set_vendor_for_paid_outs(%L,%L,null,%L,null,%L)', r2, milk, foreign_vendor, other_manager), 'already changed');
  perform pg_temp.must_fail(format('select public.set_vendor_for_paid_outs(%L,null,''{}'',%L,null,%L)', r, noor, manager), 'at least one');
  perform pg_temp.must_fail(format('select public.set_vendor_for_paid_outs(%L,%L,null,%L,null,%L)', r,
    array(select gen_random_uuid() from generate_series(1, 501)), noor, manager), 'up to 500');
  -- A refused change leaves no new vendor behind.
  select count(*) into vendor_count from public.vendors where restaurant_id = r;
  perform pg_temp.must_fail(format('select public.set_vendor_for_paid_outs(%L,%L,null,null,''Orphan'',%L)', r, array[voided, advance], manager), 'already changed');
  perform pg_temp.must_equal((select count(*) from public.vendors where restaurant_id = r), vendor_count::bigint, 'orphan vendor');

  select count(*) into audit_count from public.finance_audit_events where restaurant_id = r and entity_type = 'paid_out_vendor';
  result := public.set_vendor_for_paid_outs(r, milk[1:2] || voided || advance || milk[1], array[milk_card], null, 'Fresh  Milk', manager);
  perform pg_temp.must_equal(result, '{"vendor_name": "Fresh Milk", "updated": 3, "skipped": 2}'::jsonb, 'bulk result');
  select id into dairy from public.vendors where restaurant_id = r and name = 'Fresh Milk';
  perform pg_temp.must_equal((select count(*) from public.shift_cash_paid_outs where vendor_id = dairy), 2::bigint, 'bulk cash');
  perform pg_temp.must_equal((select vendor_id from public.shift_card_paid_outs where id = milk_card), dairy, 'bulk card');
  perform pg_temp.must_equal((select count(*) from public.finance_audit_events where restaurant_id = r and entity_type = 'paid_out_vendor') - audit_count, 3::bigint, 'bulk audit');
  -- Someone else got there first: skipped, not overwritten.
  perform pg_temp.must_equal((public.set_vendor_for_paid_outs(r, milk, null, noor, null, manager)->>'skipped')::int, 2, 'already has a vendor');
  perform pg_temp.must_equal((select count(*) from public.shift_cash_paid_outs where vendor_id = dairy), 2::bigint, 'overwritten');
  perform pg_temp.must_equal(pg_temp.money(r), money_before, 'bulk change moved money or text');

  -- History: this month, last month, voids, paging, tenant.
  sid2 := public.open_restaurant_shift_v2(r, 'Evening', 500, null, staff);
  update public.restaurant_shifts set opened_at = now() - interval '1 hour' where id = sid2;
  new_paid_out := public.add_shift_vendor_paid_out(r, sid2, 'cash', 40, null, 'Al Noor Veg', 'inv 9', staff);
  select vendor_id into veg from public.shift_cash_paid_outs where id = new_paid_out;
  void_noor := public.add_shift_vendor_paid_out(r, sid2, 'cash', 99, veg, null, null, staff);
  perform public.void_shift_cash_paid_out(r, void_noor, 'mistake', staff);
  perform public.add_shift_vendor_paid_out(r, sid2, 'card', 60, veg, null, null, staff);
  result := public.get_vendor_history(r, veg);
  perform pg_temp.must_equal((result->'totals'->>'this_month_cash')::numeric, 40::numeric, 'month cash');
  perform pg_temp.must_equal((result->'totals'->>'this_month_card')::numeric, 60::numeric, 'month card');
  perform pg_temp.must_equal((result->'totals'->>'all_count')::int, 2, 'void counted');
  perform pg_temp.must_equal((result->>'shown_rows')::int, 3, 'void not listed');
  perform pg_temp.must_equal((result->>'shown_amount')::numeric, 100::numeric, 'shown amount');
  perform pg_temp.must_equal(jsonb_array_length(public.get_vendor_history(r, veg, 'all', 2, 2)->'payments'), 1, 'history page 2');
  perform pg_temp.must_equal((public.get_vendor_history(r2, veg)->>'shown_rows')::int, 0, 'other tenant history');
  update public.shift_cash_paid_outs set recorded_at =
    (date_trunc('month', now() at time zone 'Asia/Dubai') at time zone 'Asia/Dubai') - interval '1 minute'
  where id = new_paid_out;
  result := public.get_vendor_history(r, veg);
  perform pg_temp.must_equal((result->'totals'->>'last_month_cash')::numeric, 40::numeric, 'Dubai month edge');
  perform pg_temp.must_equal(jsonb_array_length(result->'months'), 2, 'months');
  -- Nothing this month: opens on the latest month with payments.
  perform pg_temp.must_equal(public.get_vendor_history(r, veg, '2020-01')->>'month', '2020-01', 'chosen month');
  perform pg_temp.must_equal(public.get_vendor_history(r, veg, 'nonsense')->>'month', result->>'month', 'bad month');

  -- Merging: who may, and what is refused.
  perform pg_temp.must_fail(format('select public.merge_vendors(%L,%L,%L,%L)', r, veg, noor, staff), 'Only restaurant management');
  perform pg_temp.must_fail(format('select public.merge_vendors(%L,%L,%L,%L)', r, veg, noor, other_manager), 'Only restaurant management');
  perform pg_temp.must_fail(format('select public.merge_vendors(%L,%L,%L,%L)', r, veg, foreign_vendor, manager), 'Vendor not found');
  perform pg_temp.must_fail(format('select public.merge_vendors(%L,%L,%L,%L)', r, foreign_vendor, veg, manager), 'Vendor not found');
  perform pg_temp.must_fail(format('select public.merge_vendors(%L,%L,%L,%L)', r, veg, veg, manager), 'two different vendors');
  perform public.set_vendor_status(r, noor, 'deactivate', manager);
  perform pg_temp.must_fail(format('select public.merge_vendors(%L,%L,%L,%L)', r, veg, noor, manager), 'inactive');
  perform public.set_vendor_status(r, noor, 'reactivate', manager);

  -- Oldest -> Veg first, then Veg -> Vegetables: no chain.
  oldest := public.save_vendor(r, null, 'Noor Shop', null, null, null, false, null, manager);
  perform public.save_vendor(r, veg, 'Al Noor Veg', '050', 'TRN9', 'veg note', true, category, manager);
  perform public.save_vendor(r, noor, 'Al Noor Vegetables', '055', null, 'kept note', false, null, manager);
  perform public.merge_vendors(r, oldest, veg, manager);
  money_before := pg_temp.money(r);
  result := public.merge_vendors(r, veg, noor, manager);
  perform pg_temp.must_equal((result->>'moved')::int, 2, 'moved count leaves out voids');
  perform pg_temp.must_equal(pg_temp.money(r), money_before, 'merge moved money or text');
  if exists (select 1 from public.shift_cash_paid_outs where vendor_id = veg)
     or exists (select 1 from public.shift_card_paid_outs where vendor_id = veg)
     or (select vendor_id from public.shift_cash_paid_outs where id = void_noor) <> noor
     or (select count(*) from public.vendors where merged_into_id = noor and not is_active) <> 2
     or not exists (select 1 from public.vendors where id = noor and is_active and phone = '055'
                    and tax_number = 'TRN9' and notes = 'kept note' and default_category_id = category) then
    raise exception 'Merge result is wrong';
  end if;
  if (select jsonb_array_length(after_state->'moved_cash_paid_out_ids') + jsonb_array_length(after_state->'moved_card_paid_out_ids')
      from public.finance_audit_events where entity_id = veg and action = 'merge') <> 3 then
    raise exception 'Merge audit is incomplete';
  end if;
  perform pg_temp.must_fail(format('select public.merge_vendors(%L,%L,%L,%L)', r, noor, veg, manager), 'already merged');
  perform pg_temp.must_fail(format('select public.merge_vendors(%L,%L,%L,%L)', r, veg, noor, manager), 'already merged');
  perform pg_temp.must_fail(format('select public.set_vendor_status(%L,%L,''reactivate'',%L)', r, veg, manager), 'already merged');
  perform pg_temp.must_fail(format('select public.save_vendor(%L,%L,''Z'',null,null,null,false,null,%L)', r, veg, manager), 'already merged');

  -- Old names, and forms opened before the merge, reach the kept vendor.
  select count(*) into vendor_count from public.vendors where restaurant_id = r;
  new_paid_out := public.add_shift_vendor_paid_out(r, sid2, 'cash', 1, null, 'noor  shop', null, staff);
  perform pg_temp.must_equal((select vendor_id from public.shift_cash_paid_outs where id = new_paid_out), noor, 'old name');
  perform pg_temp.must_equal((select reason from public.shift_cash_paid_outs where id = new_paid_out), 'Al Noor Vegetables', 'old name text');
  new_paid_out := public.add_shift_vendor_paid_out(r, sid2, 'card', 1, veg, null, null, staff);
  perform pg_temp.must_equal((select vendor_id from public.shift_card_paid_outs where id = new_paid_out), noor, 'old id');
  perform pg_temp.must_equal((select count(*) from public.vendors where restaurant_id = r), vendor_count::bigint, 'duplicate came back');

  -- A bill from the old name, paid from the till, counts for the kept vendor.
  insert into public.finance_expenses (
    restaurant_id, category_id, description, supplier_name, incurred_on, subtotal_fils, input_vat_fils,
    total_fils, status, payment_status, created_by, updated_by, approved_by, approved_at
  ) values (r, category, 'Veg', 'AL NOOR VEG', current_date, 2000, 0, 2000, 'approved', 'unpaid', manager, manager, manager, now())
  returning id into expense_id;
  bill_paid_out := public.finance_pay_expense_from_till(r, expense_id, sid2, false, manager);
  perform pg_temp.must_equal((select vendor_id from public.shift_cash_paid_outs where id = bill_paid_out), noor, 'bill from the old name');

  -- Renaming the kept vendor to the old name swaps the two.
  perform public.save_vendor(r, noor, 'Al Noor Veg', null, null, null, false, null, manager);
  perform pg_temp.must_equal((select name from public.vendors where id = noor), 'Al Noor Veg', 'swap kept');
  perform pg_temp.must_equal((select name from public.vendors where id = veg), 'Al Noor Vegetables', 'swap old');
  third := public.save_vendor(r, null, 'Third', null, null, null, false, null, manager);
  perform pg_temp.must_fail(format('select public.save_vendor(%L,%L,''Al Noor Vegetables'',null,null,null,false,null,%L)', r, third, manager), 'already exists');

  -- Inactive kept vendor: its other names are inactive too.
  perform public.set_vendor_status(r, noor, 'deactivate', manager);
  perform pg_temp.must_fail(format('select public.add_shift_vendor_paid_out(%L,%L,''cash'',1,null,''Noor Shop'',null,%L)', r, sid2, staff), 'inactive');
end $$;

-- Browser reads: managers see their own hidden texts, nobody writes.
select public.set_vendor_text_ignored('28000000-0000-0000-0000-000000000001', 'petrol', true, '18000000-0000-0000-0000-000000000002');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '18000000-0000-0000-0000-000000000002', true);
do $$ begin
  if (select count(*) from public.vendor_ignored_texts) <> 1 then raise exception 'Manager read is wrong'; end if;
end $$;
select set_config('request.jwt.claim.sub', '18000000-0000-0000-0000-000000000004', true);
do $$ begin
  if exists (select 1 from public.vendor_ignored_texts) then raise exception 'Other tenant can read'; end if;
end $$;
select set_config('request.jwt.claim.sub', '18000000-0000-0000-0000-000000000001', true);
do $$ begin
  if exists (select 1 from public.vendor_ignored_texts) then raise exception 'Staff can read'; end if;
  begin
    insert into public.vendor_ignored_texts (restaurant_id, text_key) values ('28000000-0000-0000-0000-000000000001', 'x');
    raise exception 'Browser wrote a text';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Permanently deleting a restaurant still works with merged vendors.
delete from public.staff_salary_advances where restaurant_id = '28000000-0000-0000-0000-000000000001';
update public.restaurants set status = 'cancelled' where id = '28000000-0000-0000-0000-000000000001';
set local role service_role;
do $$ begin
  perform public.delete_restaurant_permanently(
    '28000000-0000-0000-0000-000000000001', 'vendor2a-test', '18000000-0000-0000-0000-000000000002');
  if exists (select 1 from public.vendors where restaurant_id = '28000000-0000-0000-0000-000000000001')
     or exists (select 1 from public.vendor_ignored_texts where restaurant_id = '28000000-0000-0000-0000-000000000001') then
    raise exception 'Restaurant deletion left vendor data';
  end if;
end $$;

rollback;
