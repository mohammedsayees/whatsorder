begin;
insert into auth.users(id,email) values
  (md5('new-owner')::uuid,'new-owner@test.invalid'),
  (md5('existing-owner')::uuid,'existing-owner@test.invalid');
set local role service_role;
do $$
declare
  uid uuid := md5('new-owner')::uuid;
  other_uid uuid := md5('existing-owner')::uuid;
  result jsonb;
  workspace uuid;
begin
  if has_function_privilege('anon','public.open_staff_trial(uuid,text,text,text,text,text)','execute')
    or has_function_privilege('authenticated','public.open_staff_trial(uuid,text,text,text,text,text)','execute')
    then raise exception 'Trial function exposed'; end if;
  result := public.open_staff_trial(uid,'new-owner@test.invalid','Cafe One','Owner One','971500000000',repeat('a',64));
  workspace := (result->>'id')::uuid;
  if not (result->>'setup')::boolean or not exists(
    select from public.restaurants r join public.restaurant_users m on m.restaurant_id=r.id
    join public.subscriptions s on s.restaurant_id=r.id
    where r.id=workspace and r.staff_only and not r.is_active and not r.accepting_orders
      and r.owner_email_verified_at is not null and m.user_id=uid and m.role='restaurant_admin'
      and m.accepted_at is not null and m.password_setup_token_hash=repeat('a',64)
      and s.trial_ends_at=now()+interval '14 days')
    then raise exception 'Incomplete trial'; end if;
  update public.subscriptions set status='suspended' where restaurant_id=workspace;
  result := public.open_staff_trial(uid,'new-owner@test.invalid','Second','Owner One','971500000001',repeat('b',64));
  if (result->>'id')::uuid is distinct from workspace or result->>'setup'<>'false'
    or exists(select from public.enabled_staff_workspaces where id=workspace)
    then raise exception 'Repeat activation restarted trial'; end if;
  update public.profiles set role='staff' where id=other_uid;
  result := public.open_staff_trial(other_uid,'existing-owner@test.invalid','Other','Owner Two','971500000002',repeat('c',64));
  if result->>'setup'<>'false' or (result->>'id')::uuid=workspace
    or not exists(select from public.profiles where id=other_uid and role='staff')
    then raise exception 'Existing account changed'; end if;
end $$;
rollback;
