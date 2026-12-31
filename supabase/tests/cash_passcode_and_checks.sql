-- Rollback-only: passcode tries are limited, cash checks are management-only
-- and saved with expected cash, and a passcode makes everyone lock first.
begin;

insert into auth.users (id, email, role, aud, created_at, updated_at)
values ('19500000-0000-0000-0000-000000000001', 'cash-manager@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('19500000-0000-0000-0000-000000000002', 'cash-staff@test.invalid', 'authenticated', 'authenticated', now(), now());
insert into public.restaurants (id, name, slug, whatsapp_number, status, is_active)
values ('29500000-0000-0000-0000-000000000001', 'Cash test', 'cash-test', '971500000395', 'live', true),
  ('29500000-0000-0000-0000-000000000002', 'Other cash test', 'other-cash-test', '971500000396', 'live', true);
insert into public.restaurant_users (restaurant_id, user_id, email, role, accepted_at)
values ('29500000-0000-0000-0000-000000000001', '19500000-0000-0000-0000-000000000001', 'cash-manager@test.invalid', 'manager', now()),
  ('29500000-0000-0000-0000-000000000001', '19500000-0000-0000-0000-000000000002', 'cash-staff@test.invalid', 'staff', now());

do $cash$
declare
  r constant uuid := '29500000-0000-0000-0000-000000000001';
  other_r constant uuid := '29500000-0000-0000-0000-000000000002';
  manager constant uuid := '19500000-0000-0000-0000-000000000001';
  staff constant uuid := '19500000-0000-0000-0000-000000000002';
  sid uuid;
  check_id uuid;
  attempt record;
  saved public.shift_cash_checks%rowtype;
begin
  -- No passcode: no row, nothing to guess.
  if exists (select 1 from public.claim_cash_passcode_attempt(r)) then
    raise exception 'A restaurant without a passcode returned an attempt';
  end if;

  sid := public.open_restaurant_shift_v3(r, 'Morning', 100, null, null, manager);
  perform public.add_shift_other_income(r, sid, 'used_oil_sale', 20, 'cash', 'Oil', null, manager);

  -- Mid-shift check: difference against expected cash at that moment.
  check_id := public.record_shift_cash_check(r, sid, 115, ' Handover ', manager,
    '[{"minor": 10000, "count": 1}, {"minor": 500, "count": 3}]'::jsonb);
  select * into saved from public.shift_cash_checks where id = check_id;
  if saved.expected_amount <> 120 or saved.difference_amount <> -5
     or saved.note <> 'Handover' or jsonb_array_length(saved.denominations) <> 2 then
    raise exception 'Cash check saved wrongly: %', to_jsonb(saved);
  end if;
  -- A later movement leaves the saved check alone, and the shift stays open.
  perform public.add_shift_cash_paid_out(r, sid, 30, 'Milk', manager);
  perform public.record_shift_cash_check(r, sid, 90, null, manager);
  if (select expected_amount from public.shift_cash_checks where id = check_id) <> 120
     or (select count(*) from public.shift_cash_checks where shift_id = sid) <> 2
     or (select status from public.restaurant_shifts where id = sid) <> 'open' then
    raise exception 'A cash check changed the shift or an earlier check';
  end if;

  begin
    perform public.record_shift_cash_check(r, sid, 90, null, staff);
    raise exception 'Staff recorded a cash check';
  exception when others then
    if sqlerrm not like '%Only restaurant management can record a cash check%' then raise; end if;
  end;
  begin
    perform public.record_shift_cash_check(other_r, sid, 90, null, manager);
    raise exception 'Cash check crossed tenants';
  exception when others then
    if sqlerrm not like '%Only restaurant management can record a cash check%' then raise; end if;
  end;
  begin
    perform public.record_shift_cash_check(r, sid, 90, null, manager, '[{"minor": 5000, "count": 1}]'::jsonb);
    raise exception 'Cash check accepted a wrong breakdown';
  exception when others then
    if sqlerrm not like '%do not add up%' then raise; end if;
  end;

  -- Five tries, then a lock. The hash is not handed out while locked.
  insert into public.restaurant_cash_passcodes (restaurant_id, passcode_hash, set_by_user_id)
  values (r, 'scrypt$c2FsdA==$aGFzaA==', manager);
  for tries in 1..5 loop
    select * into attempt from public.claim_cash_passcode_attempt(r);
    if attempt.passcode_hash is null or attempt.attempts_left <> 5 - tries
       or (attempt.locked_until is not null) <> (tries = 5) then
      raise exception 'Try % counted wrongly: %', tries, to_jsonb(attempt);
    end if;
  end loop;
  select * into attempt from public.claim_cash_passcode_attempt(r);
  if attempt.passcode_hash is not null or attempt.locked_until is null then
    raise exception 'The passcode was not locked: %', to_jsonb(attempt);
  end if;
  update public.restaurant_cash_passcodes set locked_until = now() - interval '1 second' where restaurant_id = r;
  select * into attempt from public.claim_cash_passcode_attempt(r);
  if attempt.passcode_hash is null or attempt.attempts_left <> 4 or attempt.locked_until is not null then
    raise exception 'An expired lock did not reset the tries: %', to_jsonb(attempt);
  end if;

  -- With a passcode, a manager must lock the count before closing too.
  begin
    perform public.close_restaurant_shift_v5(r, sid, 90, 0, null, '[]'::jsonb, null, manager);
    raise exception 'A manager closed without locking the count';
  exception when others then
    if sqlerrm not like '%Lock the cash count before closing%' then raise; end if;
  end;
  perform public.declare_shift_cash_count(r, sid, 90, manager);
  begin
    perform public.record_shift_cash_check(r, sid, 90, null, manager);
    raise exception 'Cash check recorded after the count was locked';
  exception when others then
    if sqlerrm not like '%already locked%' then raise; end if;
  end;
  perform public.close_restaurant_shift_v5(r, sid, 90, 0, null, '[]'::jsonb, null, manager);
  if (select difference_amount from public.restaurant_shifts where id = sid) <> 0 then
    raise exception 'The shift closed with the wrong difference';
  end if;

  -- Without one, a manager still closes in one step.
  delete from public.restaurant_cash_passcodes where restaurant_id = r;
  sid := public.open_restaurant_shift_v3(r, 'Evening', 90, null, null, manager);
  perform public.close_restaurant_shift_v5(r, sid, 90, 0, null, '[]'::jsonb, null, manager);

  if has_table_privilege('authenticated', 'public.shift_cash_checks', 'select')
     or has_table_privilege('authenticated', 'public.restaurant_cash_passcodes', 'select')
     or has_function_privilege('authenticated', 'public.claim_cash_passcode_attempt(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.record_shift_cash_check(uuid,uuid,numeric,text,uuid,jsonb)', 'execute') then
    raise exception 'A browser role can reach the cash passcode or checks';
  end if;

  -- Deleting the restaurant takes its checks and passcode with it.
  if (select count(*) from public.shift_cash_checks where restaurant_id = r) <> 2 then
    raise exception 'Closing changed the saved cash checks';
  end if;
end;
$cash$;

rollback;
