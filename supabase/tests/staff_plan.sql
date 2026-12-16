begin;
set local role service_role;
do $$
declare
  tenant uuid := gen_random_uuid();
  member uuid;
begin
  insert into public.restaurants(id,name,slug,whatsapp_number,status,is_active,accepting_orders,plan,staff_only)
  values(tenant,'Trial Cafe','test-staff-private','971500000031','onboarding',false,false,'staff',true);
  if not exists (select 1 from public.subscriptions s join public.plans p on s.plan_id=p.id
    where s.restaurant_id=tenant and s.status='trialing' and s.trial_ends_at=now()+interval '336 hours'
      and p.code='staff' and p.max_staff=25 and p.monthly_price=49 and p.annual_price=490
      and p.features->>'pos'='false') then raise exception 'Staff trial missing'; end if;
  if exists(select 1 from public.get_public_restaurant('test-staff-private')) then raise exception 'Public menu exposed'; end if;
  begin
    update public.restaurants set status='live', is_active=true where id=tenant;
    raise exception 'Staff store went live';
  exception when check_violation then null; end;
  insert into public.staff_members(restaurant_id,full_name,phone,joining_date)
    select tenant,'Pilot '||i, (971500000000+i)::text,current_date from generate_series(1,25) i;
  begin
    insert into public.staff_members(restaurant_id,full_name,phone,joining_date) values(tenant,'Extra','971500000099',current_date);
    raise exception 'Seat cap missing';
  exception when sqlstate 'P0025' then null; end;
  update public.staff_members set status='left',leaving_date=current_date where restaurant_id=tenant and full_name='Pilot 1' returning id into member;
  insert into public.staff_members(restaurant_id,full_name,phone,joining_date) values(tenant,'Replacement','971500000099',current_date);
  begin
    update public.staff_members set status='active',leaving_date=null where id=member;
    raise exception 'Reactivation escaped cap';
  exception when sqlstate 'P0025' then null; end;
  if not exists(select 1 from public.enabled_staff_workspaces where id=tenant) then raise exception 'Trial locked'; end if;
  update public.subscriptions set trial_ends_at=now()-interval '1 day' where restaurant_id=tenant;
  if exists(select 1 from public.enabled_staff_workspaces where id=tenant) then raise exception 'Expired trial open'; end if;
  update public.subscriptions set status='active' where restaurant_id=tenant;
  if not exists(select 1 from public.enabled_staff_workspaces where id=tenant) then raise exception 'Active locked'; end if;
  insert into public.staff_attendance_settings(restaurant_id,late_alert_group_jid)
    values(tenant,'123456@g.us');
  insert into public.whatsapp_integrations(restaurant_id,status,connector_session_id)
    values(tenant,'active','test-staff-connector');
  if exists(select 1 from public.pending_staff_summaries(current_date) where restaurant_id=tenant) then raise exception 'Summary without opt-in'; end if;
  update public.staff_attendance_settings set daily_summary_enabled=true where restaurant_id=tenant;
  if not exists(select 1 from public.pending_staff_summaries(current_date) where restaurant_id=tenant and group_jid='123456@g.us') then raise exception 'Summary missing'; end if;
  update public.whatsapp_integrations set status='disconnected' where restaurant_id=tenant;
  if exists(select 1 from public.pending_staff_summaries(current_date) where restaurant_id=tenant) then raise exception 'Disconnected summary'; end if;
  update public.whatsapp_integrations set status='active' where restaurant_id=tenant;
  insert into public.staff_summary_deliveries(restaurant_id,work_date) values(tenant,current_date);
  if exists(select 1 from public.pending_staff_summaries(current_date) where restaurant_id=tenant) then raise exception 'Already claimed'; end if;
  update public.subscriptions set status='suspended' where restaurant_id=tenant;
  if exists(select 1 from public.enabled_staff_workspaces where id=tenant) then raise exception 'Suspended workspace open'; end if;
  if has_function_privilege('authenticated','public.pending_staff_summaries(date)','execute') then raise exception 'Queue accessible'; end if;
  if has_table_privilege('anon','public.enabled_staff_links','select') or has_table_privilege('authenticated','public.enabled_staff_links','select') then raise exception 'Private links readable'; end if;
end $$;
rollback;
