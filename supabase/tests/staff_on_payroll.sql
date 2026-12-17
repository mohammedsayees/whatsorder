begin;
set local role service_role;
do $$
declare
  tenant uuid := gen_random_uuid();
  member uuid;
begin
  insert into public.restaurants(id,name,slug,whatsapp_number,status,is_active)
  values(tenant,'Payroll test','test-payroll-exclusion','971500000050','onboarding',false);
  insert into public.staff_members(restaurant_id,full_name,phone,joining_date)
  values(tenant,'Partner','971500000051',current_date) returning id into member;
  if not exists (select from public.staff_members where id=member and on_payroll)
    then raise exception 'Not included by default'; end if;
  update public.staff_members set on_payroll=false where id=member and restaurant_id=tenant;
  if not exists (select from public.staff_members where id=member and status='active' and not on_payroll)
    then raise exception 'Exclusion failed or disabled the profile'; end if;
  if has_column_privilege('authenticated','public.staff_members','on_payroll','update')
    or has_column_privilege('anon','public.staff_members','on_payroll','update')
    then raise exception 'Payroll flag exposed for direct updates'; end if;
end $$;
rollback;
