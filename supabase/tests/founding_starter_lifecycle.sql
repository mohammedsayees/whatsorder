-- Run after all migrations. Exercises claim_demo_restaurant's store-link
-- (slug) rules and the restaurant_live task against the real schema, plus
-- the owner email verification columns. Everything rolls back.
begin;

do $self_serve_claim_store_link_test$
declare
  actor uuid := gen_random_uuid();
  sub public.subscriptions%rowtype;
  bill uuid;
  d date := (now() at time zone 'Asia/Dubai')::date;
  demo_id uuid := gen_random_uuid();
  claim_hash text := repeat('a', 64);
  claimed uuid;
  claimed_slug text;
  live_done boolean;
  rejected boolean;
begin
  if has_function_privilege(
    'anon', 'public.claim_demo_restaurant(uuid,text,text,text,text,text,text,text,text,text)', 'execute'
  ) or has_function_privilege(
    'authenticated', 'public.claim_demo_restaurant(uuid,text,text,text,text,text,text,text,text,text)', 'execute'
  ) then
    raise exception 'Browser roles can execute the slug-aware demo claim RPC';
  end if;

  if to_regprocedure('public.claim_demo_restaurant(uuid,text,text,text,text,text,text,text,text)') is not null then
    raise exception 'The old claim RPC signature (without a store link) still exists';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'restaurants'
      and column_name = 'owner_email_verified_at'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'restaurants'
      and column_name = 'owner_email_verification_due_at'
  ) then
    raise exception 'Owner email verification columns are missing';
  end if;

  insert into public.restaurants (id, name, slug, whatsapp_number, is_demo, status, plan)
  values (demo_id, 'Claim Test Cafe', 'demo-claim-test-cafe-k3x9', '971551150068', true, 'trial', 'trial');
  insert into public.restaurants (name, slug, whatsapp_number)
  values ('Taken Link Cafe', 'claim-test-taken', '971500000001');
  insert into public.demo_restaurant_claims (restaurant_id, claim_token_hash, expires_at)
  values (demo_id, claim_hash, now() + interval '1 day');

  -- Invalid, demo-prefixed and taken links are refused without claiming.
  foreach claimed_slug in array array['ab', 'claim--test', 'demo-claim-test', 'claim-test-taken'] loop
    rejected := false;
    begin
      perform public.claim_demo_restaurant(
        demo_id, claim_hash, 'claim-test-owner@example.com', '971551234567',
        'AE', 'AED', 'en-AE', '971', 'Asia/Dubai', claimed_slug
      );
    exception when others then
      rejected := sqlerrm in ('Choose a valid store link', 'This store link is already taken');
    end;
    if not rejected then
      raise exception 'Store link % was not rejected as expected', claimed_slug;
    end if;
  end loop;

  claimed := public.claim_demo_restaurant(
    demo_id, claim_hash, 'claim-test-owner@example.com', '971551234567',
    'AE', 'AED', 'en-AE', '971', 'Asia/Dubai', 'Claim-Test-Cafe'
  );

  select slug into claimed_slug from public.restaurants where id = claimed and is_demo = false;
  if claimed_slug is distinct from 'claim-test-cafe' then
    raise exception 'Claim did not set the permanent store link (got %)', claimed_slug;
  end if;

  select is_completed into live_done
  from public.onboarding_tasks
  where restaurant_id = claimed and task_key = 'restaurant_live';
  if live_done is distinct from true then
    raise exception 'Claim did not complete the restaurant_live onboarding task';
  end if;


  insert into auth.users(id,email) values(actor, 'founder-check@example.invalid');
  if has_function_privilege('authenticated','public.activate_founding_starter(uuid,uuid)','execute')
    or not exists(select 1 from public.subscriptions where restaurant_id=claimed
      and status='trialing' and trial_ends_at between now()+interval '335 hours' and now()+interval '337 hours')
    or exists(select 1 from public.invoices where restaurant_id=claimed)
  then raise exception 'Invalid trial or client permissions'; end if;

  insert into public.billing_test_restaurants(restaurant_id,reason) values(claimed,'fixture');
  begin
    perform public.activate_founding_starter(claimed,actor);
    raise exception 'Test restaurant consumed a slot';
  exception when raise_exception then
    if sqlerrm <> 'Review subscription and invoice history before activation' then raise; end if;
  end;
  delete from public.billing_test_restaurants where restaurant_id=claimed;

  -- Exercise the last place and the sold-out guard in the disposable database.
  insert into public.starter_founding_slots
    select i,gen_random_uuid(),d,d+364 from generate_series(1,50) i;
  begin
    perform public.activate_founding_starter(claimed,actor);
    raise exception 'Capacity exceeded';
  exception when raise_exception then
    if sqlerrm <> 'All 50 founding places have been allocated' then raise; end if;
  end;
  delete from public.starter_founding_slots where slot=50;
  perform public.activate_founding_starter(claimed,actor);
  select * into strict sub from public.subscriptions where restaurant_id=claimed;
  if sub.status <> 'active' or sub.trial_ends_at is not null or sub.price_override is distinct from 99
    or sub.price_override_ends_at is distinct from (d+interval '1 year')::date-1
    or not exists(select 1 from public.starter_founding_slots where slot=50 and restaurant_id=claimed)
    or exists(select 1 from public.invoices where restaurant_id=claimed)
  then raise exception 'Incorrect first-year contract'; end if;
  begin
    perform public.activate_founding_starter(claimed,actor);
    raise exception 'Duplicate activation';
  exception when raise_exception then
    if sqlerrm <> 'Review subscription and invoice history before activation' then raise; end if;
  end;

  for i in 1..2 loop
    perform public.issue_billing_invoice(claimed,sub.id,d,sub.billing_cycle_end,d,now()+interval '7 days',
      99,0,0,99,'AED','founder-fixture','Starter',null,1,99,99);
  end loop;
  select id into strict bill from public.invoices where restaurant_id=claimed and total=99;
  for i in 1..2 loop
    perform public.record_billing_payment(claimed,bill,99,'card','pi_test_founder',now(),null,'stripe:pi_test_founder');
  end loop;
  if (select count(*) from public.payments where invoice_id=bill) <> 1
    or not exists(select 1 from public.invoices where id=bill and status='paid')
  then raise exception 'Settlement or replay protection failed'; end if;
end
$self_serve_claim_store_link_test$;
rollback;
