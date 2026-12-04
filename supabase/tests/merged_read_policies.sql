\set ON_ERROR_STOP on

-- Row visibility for the three tables whose two permissive SELECT policies were
-- merged into one (20261224090000_dashboard_audit_db_tidy). The expected counts
-- are what the original policy pairs allowed; the merge must not change them.
-- Rollback-only.

begin;

insert into auth.users (id, email, role, aud, created_at, updated_at)
values
  ('a1000000-0000-0000-0000-000000000001', 'mp-staff@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('a1000000-0000-0000-0000-000000000002', 'mp-manager@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('a1000000-0000-0000-0000-000000000003', 'mp-owner@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('a1000000-0000-0000-0000-000000000004', 'mp-super@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('a1000000-0000-0000-0000-000000000005', 'mp-other@test.invalid', 'authenticated', 'authenticated', now(), now());

insert into public.restaurants (id, name, slug, whatsapp_number, status, is_active)
values
  ('a2000000-0000-0000-0000-000000000001', 'MP Tenant A', 'mp-tenant-a', '971500000201', 'live', true),
  ('a2000000-0000-0000-0000-000000000002', 'MP Tenant B', 'mp-tenant-b', '971500000202', 'live', true);

insert into public.restaurant_users (id, restaurant_id, user_id, email, role, accepted_at)
values
  ('a3000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'mp-staff@test.invalid', 'staff', now()),
  ('a3000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'mp-manager@test.invalid', 'manager', now()),
  ('a3000000-0000-0000-0000-000000000003', 'a2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 'mp-owner@test.invalid', 'owner', now()),
  ('a3000000-0000-0000-0000-000000000005', 'a2000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000005', 'mp-other@test.invalid', 'owner', now());

update public.profiles set role = 'super_admin' where id = 'a1000000-0000-0000-0000-000000000004';

-- Fixture rows only: skip FK/trigger checks for parents (shifts, subscriptions)
-- that need many unrelated columns. Re-enabled before any visibility check.
set local session_replication_role = replica;

insert into public.restaurant_shifts (
  id, restaurant_id, shift_name, status, opened_by_user_id,
  closed_at, closed_by_user_id, cash_counted_amount, expected_cash_amount, difference_amount
)
values
  -- tenant A: open shift (opened by owner), closed shift opened by staff,
  -- closed shift opened by manager; tenant B: one shift.
  ('a4000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', 'Open', 'open', 'a1000000-0000-0000-0000-000000000003', null, null, null, null, null),
  ('a4000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000001', 'Staff closed', 'closed', 'a1000000-0000-0000-0000-000000000001', now(), 'a1000000-0000-0000-0000-000000000001', 0, 0, 0),
  ('a4000000-0000-0000-0000-000000000003', 'a2000000-0000-0000-0000-000000000001', 'Manager closed', 'closed', 'a1000000-0000-0000-0000-000000000002', now(), 'a1000000-0000-0000-0000-000000000002', 0, 0, 0),
  ('a4000000-0000-0000-0000-000000000004', 'a2000000-0000-0000-0000-000000000002', 'B open', 'open', 'a1000000-0000-0000-0000-000000000005', null, null, null, null, null);

insert into public.shift_other_income_entries
  (restaurant_id, shift_id, category, amount, payment_method, description, recorded_by_user_id)
values
  ('a2000000-0000-0000-0000-000000000001', 'a4000000-0000-0000-0000-000000000001', 'other', 5, 'cash', 'on open shift', 'a1000000-0000-0000-0000-000000000003'),
  ('a2000000-0000-0000-0000-000000000001', 'a4000000-0000-0000-0000-000000000002', 'other', 5, 'cash', 'on staff closed shift', 'a1000000-0000-0000-0000-000000000001'),
  ('a2000000-0000-0000-0000-000000000001', 'a4000000-0000-0000-0000-000000000003', 'other', 5, 'cash', 'on manager closed shift', 'a1000000-0000-0000-0000-000000000002'),
  ('a2000000-0000-0000-0000-000000000002', 'a4000000-0000-0000-0000-000000000004', 'other', 5, 'cash', 'tenant B', 'a1000000-0000-0000-0000-000000000005');

insert into public.subscription_feature_events (restaurant_id, subscription_id, reason)
values
  ('a2000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'test A'),
  ('a2000000-0000-0000-0000-000000000002', 'a5000000-0000-0000-0000-000000000002', 'test B');

insert into public.subscription_price_events (restaurant_id, subscription_id, billing_interval, reason)
values
  ('a2000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'monthly', 'test A'),
  ('a2000000-0000-0000-0000-000000000002', 'a5000000-0000-0000-0000-000000000002', 'monthly', 'test B');

set local session_replication_role = origin;

create temporary table mp_expected (
  user_id uuid, label text, other_income integer, feature_events integer, price_events integer
) on commit drop;
grant select on mp_expected to authenticated;
insert into mp_expected values
  -- staff: entries on the open shift and on the shift they opened, not the
  -- manager's closed shift; billing events of their own restaurant.
  ('a1000000-0000-0000-0000-000000000001', 'staff', 2, 1, 1),
  ('a1000000-0000-0000-0000-000000000002', 'manager', 3, 1, 1),
  ('a1000000-0000-0000-0000-000000000003', 'owner', 3, 1, 1),
  -- super admin: all billing events; other income was never super-admin
  -- readable through RLS (dashboard uses the service role).
  ('a1000000-0000-0000-0000-000000000004', 'super admin', 0, 2, 2),
  -- owner of tenant B: only tenant B rows.
  ('a1000000-0000-0000-0000-000000000005', 'other tenant owner', 1, 1, 1);

set local role authenticated;

do $checks$
declare
  expected record;
  got_income integer;
  got_features integer;
  got_prices integer;
begin
  for expected in select * from mp_expected order by label loop
    perform set_config('request.jwt.claim.sub', expected.user_id::text, true);
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', expected.user_id, 'role', 'authenticated')::text,
      true
    );

    select count(*) into got_income from public.shift_other_income_entries
      where restaurant_id in ('a2000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000002');
    select count(*) into got_features from public.subscription_feature_events
      where restaurant_id in ('a2000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000002');
    select count(*) into got_prices from public.subscription_price_events
      where restaurant_id in ('a2000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000002');

    if got_income <> expected.other_income
      or got_features <> expected.feature_events
      or got_prices <> expected.price_events then
      raise exception '% sees other_income=% feature_events=% price_events=% (expected %/%/%)',
        expected.label, got_income, got_features, got_prices,
        expected.other_income, expected.feature_events, expected.price_events;
    end if;
  end loop;
end $checks$;

-- Signed-out visitors read nothing.
reset role;
set local role anon;
do $anon_checks$
begin
  begin
    if (select count(*) from public.shift_other_income_entries) <> 0
      or (select count(*) from public.subscription_feature_events) <> 0
      or (select count(*) from public.subscription_price_events) <> 0 then
      raise exception 'anon can read merged-policy tables';
    end if;
  exception
    when insufficient_privilege then null;
  end;
end $anon_checks$;

reset role;
rollback;
