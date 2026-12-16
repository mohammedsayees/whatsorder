-- Three independent pilot cafés. Exercise the actual RLS roles and portal view.
begin;
insert into auth.users(id,email,role,aud,created_at,updated_at)
select md5('pilot-owner-'||i)::uuid,'pilot-'||i||'@test.invalid','authenticated','authenticated',now(),now()
from generate_series(1,3) i;

set local role service_role;
insert into public.restaurants(id,name,slug,whatsapp_number,status,is_active,accepting_orders,plan,staff_only)
select md5('pilot-'||i)::uuid,'Pilot '||i,'staff-pilot-'||i,'97150000000'||i,'onboarding',false,false,'staff',true
from generate_series(1,3) i;
insert into public.restaurant_users(restaurant_id,user_id,email,role,accepted_at)
select md5('pilot-'||i)::uuid,md5('pilot-owner-'||i)::uuid,'pilot-'||i||'@test.invalid',
  case when i=2 then 'manager' else 'owner' end,now()
from generate_series(1,3) i;
insert into public.staff_members(id,restaurant_id,full_name,phone,joining_date)
select md5('employee-'||i)::uuid,md5('pilot-'||i)::uuid,'Employee '||i,'971500000010',current_date
from generate_series(1,3) i;
insert into public.staff_compensation(staff_id,restaurant_id,basic_amount)
select md5('employee-'||i)::uuid,md5('pilot-'||i)::uuid,1000*i from generate_series(1,3) i;
insert into public.staff_portal_links(staff_id,restaurant_id,token_hash)
select md5('employee-'||i)::uuid,md5('pilot-'||i)::uuid,repeat(i::text,64) from generate_series(1,3) i;

set local role authenticated;
do $$
begin
  for i in 1..3 loop
    perform set_config('request.jwt.claim.sub',md5('pilot-owner-'||i)::uuid::text,true);
    if (select count(*) from public.staff_members) <> 1 or
       not exists(select from public.staff_members where id=md5('employee-'||i)::uuid)
       then raise exception 'Incorrect employee visibility for café %', i; end if;
    if (select coalesce(sum(basic_amount),0) from public.staff_compensation)
        <> (case when i=2 then 0 else i*1000 end)
       then raise exception 'Incorrect salary visibility for café %', i; end if;
  end loop;
end $$;

set local role service_role;
update public.subscriptions set trial_ends_at=now()-interval '1 second' where restaurant_id=md5('pilot-1')::uuid;
update public.subscriptions set status='active',billing_interval='yearly',trial_ends_at=null where restaurant_id=md5('pilot-2')::uuid;
update public.subscriptions set status='suspended' where restaurant_id=md5('pilot-3')::uuid;
do $$
begin
  for i in 1..3 loop
    if exists(select from public.enabled_staff_links where token_hash=repeat(i::text,64)) <> (i=2)
      then raise exception 'Incorrect employee link access for café %', i; end if;
  end loop;
  begin
    update public.subscriptions set plan_id=(select id from public.plans where code='starter')
      where restaurant_id=md5('pilot-2')::uuid;
    raise exception 'Plan switch was allowed';
  exception when raise_exception then
    if sqlerrm <> 'Staff requires a dedicated Staff workspace' then raise; end if;
  end;
end $$;
rollback;
