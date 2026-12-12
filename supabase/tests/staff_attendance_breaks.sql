begin;
insert into public.restaurants(id,name,slug,whatsapp_number,status,is_active)
values('29000000-0000-0000-0000-000000000001','Break test','break-test','971500000079','live',true),
('29000000-0000-0000-0000-000000000002','Other cafe','break-other','971500000080','live',true);
insert into public.staff_members(id,restaurant_id,full_name,phone,joining_date)
values('69000000-0000-4000-8000-000000000001','29000000-0000-0000-0000-000000000001','Ali','971500000081','2026-01-01');
insert into public.staff_attendance_sessions(id,restaurant_id,staff_id,work_date,clock_in_at,in_source)
values('79000000-0000-4000-8000-000000000001','29000000-0000-0000-0000-000000000001','69000000-0000-4000-8000-000000000001','2026-12-12',now()-interval '3 hours','staff_link');
insert into public.staff_attendance_breaks(id,restaurant_id,staff_id,session_id,kind,allowance_minutes,started_at)
values('89000000-0000-4000-8000-000000000001','29000000-0000-0000-0000-000000000001','69000000-0000-4000-8000-000000000001','79000000-0000-4000-8000-000000000001','break',15,now()-interval '20 minutes');
do $$ begin
  -- One open break per shift.
  begin
    insert into public.staff_attendance_breaks(restaurant_id,staff_id,session_id,kind,reason,allowance_minutes,started_at)
    values('29000000-0000-0000-0000-000000000001','69000000-0000-4000-8000-000000000001','79000000-0000-4000-8000-000000000001','errand','Bank',45,now());
    raise exception 'Second open break allowed';
  exception when unique_violation then null;
  end;
  -- Clocking out closes the open break at the clock-out time.
  update public.staff_attendance_sessions set clock_out_at=now()-interval '5 minutes', out_source='manager'
  where id='79000000-0000-4000-8000-000000000001';
  if (select ended_at from public.staff_attendance_breaks where id='89000000-0000-4000-8000-000000000001') <> now()-interval '5 minutes'
     or (select ended_by from public.staff_attendance_breaks where id='89000000-0000-4000-8000-000000000001') <> 'clock_out' then
    raise exception 'Clock-out did not close the break';
  end if;
  -- A break can't point at another tenant's session (none open now).
  begin
    insert into public.staff_attendance_breaks(restaurant_id,staff_id,session_id,kind,allowance_minutes,started_at)
    values('29000000-0000-0000-0000-000000000002','69000000-0000-4000-8000-000000000001','79000000-0000-4000-8000-000000000001','break',15,now());
    raise exception 'Cross-tenant break allowed';
  exception when foreign_key_violation then null;
  end;
  -- Deliveries are a kind of their own; unknown kinds are refused.
  insert into public.staff_attendance_breaks(restaurant_id,staff_id,session_id,kind,reason,allowance_minutes,started_at,ended_at,ended_by)
  values('29000000-0000-0000-0000-000000000001','69000000-0000-4000-8000-000000000001','79000000-0000-4000-8000-000000000001','delivery','Al Nahda',30,now()-interval '2 hours',now()-interval '100 minutes','staff');
  begin
    insert into public.staff_attendance_breaks(restaurant_id,staff_id,session_id,kind,allowance_minutes,started_at,ended_at,ended_by)
    values('29000000-0000-0000-0000-000000000001','69000000-0000-4000-8000-000000000001','79000000-0000-4000-8000-000000000001','nap',15,now()-interval '2 hours',now()-interval '1 hour','staff');
    raise exception 'Unknown break kind allowed';
  exception when check_violation then null;
  end;
  -- New settings have defaults.
  insert into public.staff_attendance_settings(restaurant_id) values('29000000-0000-0000-0000-000000000001');
  if (select break_alerts_mode from public.staff_attendance_settings where restaurant_id='29000000-0000-0000-0000-000000000001') <> 'all'
     or (select delivery_allowance_minutes from public.staff_attendance_settings where restaurant_id='29000000-0000-0000-0000-000000000001') <> 30 then
    raise exception 'Break settings defaults changed';
  end if;
  -- Browsers can't write breaks.
  if has_table_privilege('authenticated','public.staff_attendance_breaks','insert')
     or has_table_privilege('anon','public.staff_attendance_breaks','select') then
    raise exception 'Breaks are writable or readable outside the service role';
  end if;
end $$;
rollback;
