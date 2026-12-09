\set ON_ERROR_STOP on

-- Staff feedback (20270108090000_staff_feedback.sql). Rollback-only.

begin;

insert into auth.users (id, email, role, aud, created_at, updated_at) values
  ('1f000000-0000-0000-0000-000000000001', 'fb-owner@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('1f000000-0000-0000-0000-000000000002', 'fb-manager@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('1f000000-0000-0000-0000-000000000003', 'fb-other-owner@test.invalid', 'authenticated', 'authenticated', now(), now()),
  ('1f000000-0000-0000-0000-000000000004', 'fb-staff-user@test.invalid', 'authenticated', 'authenticated', now(), now());

insert into public.restaurants (id, name, slug, whatsapp_number, status, is_active) values
  ('2f000000-0000-0000-0000-000000000001', 'Feedback A', 'fb-tenant-a', '971500000701', 'live', true),
  ('2f000000-0000-0000-0000-000000000002', 'Feedback B', 'fb-tenant-b', '971500000702', 'live', true);

insert into public.restaurant_users (id, restaurant_id, user_id, email, role, accepted_at) values
  ('3f000000-0000-0000-0000-000000000001', '2f000000-0000-0000-0000-000000000001', '1f000000-0000-0000-0000-000000000001', 'fb-owner@test.invalid', 'owner', now()),
  ('3f000000-0000-0000-0000-000000000002', '2f000000-0000-0000-0000-000000000001', '1f000000-0000-0000-0000-000000000002', 'fb-manager@test.invalid', 'manager', now()),
  ('3f000000-0000-0000-0000-000000000003', '2f000000-0000-0000-0000-000000000002', '1f000000-0000-0000-0000-000000000003', 'fb-other-owner@test.invalid', 'owner', now()),
  ('3f000000-0000-0000-0000-000000000004', '2f000000-0000-0000-0000-000000000001', '1f000000-0000-0000-0000-000000000004', 'fb-staff-user@test.invalid', 'staff', now());

insert into public.staff_members (id, restaurant_id, full_name, phone, joining_date) values
  ('4f000000-0000-4000-8000-000000000001', '2f000000-0000-0000-0000-000000000001', 'Ali Khan', '971500000711', '2026-01-01');

-- Writes happen through the service role, as in production.
insert into public.staff_feedback (id, restaurant_id, staff_id, anonymous, receipt_hash, category, message, owner_only) values
  ('5f000000-0000-4000-8000-000000000001', '2f000000-0000-0000-0000-000000000001', '4f000000-0000-4000-8000-000000000001', false, null, 'idea', 'Order less milk on Fridays', false),
  ('5f000000-0000-4000-8000-000000000002', '2f000000-0000-0000-0000-000000000001', null, true, repeat('a', 64), 'complaint', 'The manager shouts at us', true),
  ('5f000000-0000-4000-8000-000000000003', '2f000000-0000-0000-0000-000000000001', null, true, repeat('b', 64), 'process', 'Fryer oil changed too late', false),
  ('5f000000-0000-4000-8000-000000000004', '2f000000-0000-0000-0000-000000000002', null, true, repeat('c', 64), 'other', 'Other restaurant', false);

do $$ begin
  -- Anonymous rows keep the day only.
  if exists (
    select 1 from public.staff_feedback
    where anonymous and created_at <> date_trunc('day', created_at at time zone 'utc') at time zone 'utc'
  ) then
    raise exception 'anonymous feedback must store the day only';
  end if;

  -- Anonymous needs no staff_id and a receipt; named needs no receipt.
  begin
    insert into public.staff_feedback (restaurant_id, staff_id, anonymous, receipt_hash, category, message)
    values ('2f000000-0000-0000-0000-000000000001', '4f000000-0000-4000-8000-000000000001', true, repeat('d', 64), 'idea', 'x');
    raise exception 'anonymous row with a staff_id was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.staff_feedback (restaurant_id, staff_id, anonymous, receipt_hash, category, message)
    values ('2f000000-0000-0000-0000-000000000001', '4f000000-0000-4000-8000-000000000001', false, repeat('d', 64), 'idea', 'x');
    raise exception 'named row with a receipt was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.staff_feedback (restaurant_id, anonymous, receipt_hash, category, message)
    values ('2f000000-0000-0000-0000-000000000001', true, repeat('d', 64), 'idea', '   ');
    raise exception 'blank message was accepted';
  exception when check_violation then null;
  end;
  begin
    -- A staff member of another restaurant can't be named.
    insert into public.staff_feedback (restaurant_id, staff_id, category, message)
    values ('2f000000-0000-0000-0000-000000000002', '4f000000-0000-4000-8000-000000000001', 'idea', 'x');
    raise exception 'cross-tenant staff_id was accepted';
  exception when foreign_key_violation then null;
  end;
end $$;

set local role authenticated;

-- Owner of A: all three of A's messages, none of B's.
select set_config('request.jwt.claim.sub', '1f000000-0000-0000-0000-000000000001', true);
do $$ begin
  if (select count(*) from public.staff_feedback) <> 3 then
    raise exception 'owner should read 3 rows, got %', (select count(*) from public.staff_feedback);
  end if;
end $$;

-- Manager of A: not the owner-only complaint.
select set_config('request.jwt.claim.sub', '1f000000-0000-0000-0000-000000000002', true);
do $$ begin
  if (select count(*) from public.staff_feedback) <> 2
     or exists (select 1 from public.staff_feedback where owner_only) then
    raise exception 'manager must not read owner-only feedback';
  end if;
end $$;

-- Staff role user of A: nothing.
select set_config('request.jwt.claim.sub', '1f000000-0000-0000-0000-000000000004', true);
do $$ begin
  if (select count(*) from public.staff_feedback) <> 0 then
    raise exception 'staff-role users must not read feedback';
  end if;
end $$;

-- Owner of B: only B's.
select set_config('request.jwt.claim.sub', '1f000000-0000-0000-0000-000000000003', true);
do $$ begin
  if (select count(*) from public.staff_feedback) <> 1 then
    raise exception 'other tenant must see only its own feedback';
  end if;
end $$;

-- No writes for authenticated users, even owners.
select set_config('request.jwt.claim.sub', '1f000000-0000-0000-0000-000000000001', true);
do $$ begin
  begin
    update public.staff_feedback set status = 'done';
    raise exception 'authenticated update was allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.staff_feedback (restaurant_id, category, message)
    values ('2f000000-0000-0000-0000-000000000001', 'idea', 'x');
    raise exception 'authenticated insert was allowed';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
rollback;
