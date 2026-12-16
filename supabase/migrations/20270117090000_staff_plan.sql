-- Isolated Staff pilot. Existing tenants keep their current product and billing.
alter table public.restaurants
  add column staff_only boolean not null default false,
  drop constraint restaurants_plan_check,
  add constraint restaurants_plan_check check (plan in ('trial','listing','starter','growth','pro','multi_branch','custom','staff')),
  add constraint staff_private_workspace check (not staff_only or
    (not jobs_only and not is_active and accepting_orders is false and status in ('onboarding','paused','cancelled') and plan='staff'));

insert into public.plans(code,name,name_ar,monthly_price,annual_price,currency,max_branches,max_staff,monthly_ai_image_limit,features)
values ('staff','WhatsOrder Staff','إدارة الموظفين',49,490,'AED',1,25,0,'{"pos":false,"staff_management":true}');

-- Use the existing subscription/invoice engine. Restrict product changes until
-- there is a migration flow that also handles public visibility and user roles.
create function public.check_staff_product() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if (select staff_only from public.restaurants where id=new.restaurant_id)
     is distinct from (select code='staff' from public.plans where id=new.plan_id) then
    raise exception 'Staff requires a dedicated Staff workspace';
  end if;
  return new;
end $$;
create trigger check_staff_product before insert or update of plan_id,restaurant_id on public.subscriptions
for each row execute function public.check_staff_product();

create function public.start_staff_trial() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare sid uuid;
begin
  insert into public.subscriptions(restaurant_id,plan_id,status,billing_interval,billing_cycle_start,billing_cycle_end,trial_ends_at)
    values(new.id,(select id from public.plans where code='staff' and is_active),'trialing','monthly',current_date,current_date+13,now()+interval '336 hours')
    returning id into sid;
  insert into public.subscription_status_events(restaurant_id,subscription_id,to_status,reason,actor_role)
    values(new.id,sid,'trialing','14-day Staff pilot','super_admin');
  return new;
end $$;
create trigger start_staff_trial after insert on public.restaurants
for each row when (new.staff_only) execute function public.start_staff_trial();

-- Only serialize seat-consuming transitions. Count employees, not admin logins.
create function public.check_staff_seats() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.status='left' or (tg_op='UPDATE' and old.status<>'left' and old.restaurant_id=new.restaurant_id) then
    return new;
  end if;
  perform 1 from public.restaurants where id=new.restaurant_id and staff_only for update;
  if found and (select count(*) from public.staff_members
       where restaurant_id=new.restaurant_id and status<>'left' and id<>new.id) >= 25 then
    raise exception using errcode='P0025', message='Staff plan includes 25 active employees';
  end if;
  return new;
end $$;
create trigger check_staff_seats before insert or update of status,restaurant_id on public.staff_members
for each row execute function public.check_staff_seats();

-- Same policy for staff links, scheduler and summary delivery, including
-- the time between trial expiry and the next billing cron.
create view public.enabled_staff_workspaces with (security_invoker=true) as
 select r.id,r.name,r.staff_only,r.time_zone
 from public.restaurants r
 left join public.subscriptions s on s.restaurant_id=r.id
 left join public.plans p on p.id=s.plan_id
 where r.status not in ('paused','cancelled') and not r.jobs_only and
   ((not r.staff_only and coalesce((p.features->>'pos')::boolean,true))
    or (r.staff_only and p.code='staff' and
      (s.status in ('active','past_due') or (s.status='trialing' and s.trial_ends_at>now()))));
create view public.enabled_staff_links with (security_invoker=true) as
 select l.staff_id,l.restaurant_id,l.token_hash,l.device_hash,l.last_seen_at
 from public.staff_portal_links l join public.enabled_staff_workspaces w on w.id=l.restaurant_id;
revoke all on public.enabled_staff_links, public.enabled_staff_workspaces from public,anon,authenticated;
grant select on public.enabled_staff_links, public.enabled_staff_workspaces to service_role;

create table public.staff_summary_deliveries (
 restaurant_id uuid references public.restaurants(id) on delete cascade,
 work_date date not null,
 created_at timestamptz not null default now(),
 status text not null default 'claimed' check(status in ('claimed','sent','failed')),
 primary key(restaurant_id,work_date)
);
alter table public.staff_summary_deliveries enable row level security;
revoke all on public.staff_summary_deliveries from public,anon,authenticated;
grant select,insert,update on public.staff_summary_deliveries to service_role;
revoke all on function public.check_staff_product(), public.start_staff_trial(), public.check_staff_seats() from public,anon,authenticated;

alter table public.staff_attendance_settings add column daily_summary_enabled boolean not null default false;
create function public.pending_staff_summaries(target_date date)
returns table(restaurant_id uuid,group_jid text)
language sql stable security invoker set search_path='' as $$
  select w.id,a.late_alert_group_jid from public.enabled_staff_workspaces w
  join public.staff_attendance_settings a on a.restaurant_id=w.id
  join public.whatsapp_integrations i on i.restaurant_id=w.id
  where w.staff_only and a.daily_summary_enabled and a.late_alert_group_jid is not null
    and i.provider='whatsapp_web' and i.status='active' and i.connector_session_id is not null
    and not exists (select 1 from public.staff_summary_deliveries d where d.restaurant_id=w.id and d.work_date=target_date)
  order by w.id limit 20
$$;
revoke all on function public.pending_staff_summaries(date) from public,anon,authenticated;
grant execute on function public.pending_staff_summaries(date) to service_role;
