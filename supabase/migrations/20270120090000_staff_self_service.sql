-- Service role passes the identity from the completed Supabase email exchange.
-- One workspace per owner. Retries must never extend a previous trial.
create function public.open_staff_trial(
  verified_user uuid, verified_email text, business_name text, contact_name text,
  contact_mobile text, setup_hash text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  workspace uuid;
  email_key text := lower(trim(verified_email));
  needs_password boolean;
begin
  if verified_user is null or coalesce(email_key,'') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
     or length(email_key)>254 or length(trim(coalesce(business_name,''))) not between 2 and 100
     or length(trim(coalesce(contact_name,''))) not between 2 and 100
     or coalesce(contact_mobile,'') !~ '^9715[0-9]{8}$'
     or coalesce(setup_hash,'') !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid Staff registration';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('staff-user-'||verified_user::text,0));
  perform pg_advisory_xact_lock(hashtextextended('staff-email-'||email_key,0));

  select r.id into workspace from public.restaurants r
    join public.restaurant_users m on m.restaurant_id=r.id
    where r.staff_only and m.user_id=verified_user and m.accepted_at is not null
      and m.role in ('restaurant_admin','owner')
    order by r.created_at limit 1;
  if workspace is not null then
    return jsonb_build_object('id',workspace,'setup',false);
  end if;
  -- An outstanding invitation must be accepted through the original invite.
  if exists(select from public.restaurants where staff_only and lower(owner_email)=email_key) then
    return jsonb_build_object('invite',true);
  end if;
  needs_password := not exists(select from public.restaurant_users where user_id=verified_user)
    and not exists(select from public.profiles where id=verified_user and role <> 'restaurant_admin');

  insert into public.restaurants(name,slug,whatsapp_number,owner_name,owner_email,
    owner_email_verified_at,status,is_active,accepting_orders,plan,staff_only)
  values(trim(business_name),'team-'||gen_random_uuid(),contact_mobile,trim(contact_name),
    email_key,now(),'onboarding',false,false,'staff',true) returning id into workspace;
  -- The existing Staff trigger creates the subscription in this transaction.
  update public.subscription_status_events set actor_role='restaurant_admin',reason='Self-service Staff trial'
    where restaurant_id=workspace and to_status='trialing';
  insert into public.profiles(id,email,role) values(verified_user,email_key,'restaurant_admin')
    on conflict(id) do nothing;
  insert into public.restaurant_users(restaurant_id,user_id,email,role,accepted_at,
    password_setup_token_hash,password_setup_expires_at)
  values(workspace,verified_user,email_key,'restaurant_admin',now(),
    case when needs_password then setup_hash end,
    case when needs_password then now()+interval '15 minutes' end);
  return jsonb_build_object('id',workspace,'setup',needs_password);
end $$;
revoke all on function public.open_staff_trial(uuid,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.open_staff_trial(uuid,text,text,text,text,text) to service_role;
