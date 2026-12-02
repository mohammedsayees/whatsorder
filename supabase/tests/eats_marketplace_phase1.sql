begin;
-- Restaurants around the Al Rawda 3 centre (25.386188, 55.506188).
insert into public.restaurants(id,name,slug,whatsapp_number,status,is_active,delivery_enabled,latitude,longitude,delivery_radius_km,marketplace_status,public_reviews_enabled)
values
-- Live, ~0 km away, 5 km radius: listed.
('2e000000-0000-0000-0000-000000000001','Eats Near','eats-near','971500000301','live',true,true,25.386188,55.506188,5,'live',true),
-- Live, ~3.3 km away but only a 2 km radius: does not reach the area.
('2e000000-0000-0000-0000-000000000002','Eats Small Radius','eats-small','971500000302','live',true,true,25.416188,55.506188,2,'live',false),
-- Opted in but not live: hidden.
('2e000000-0000-0000-0000-000000000003','Eats Pending','eats-pending','971500000303','live',true,true,25.386188,55.506188,5,'pending',false),
-- Live but delivery switched off since: hidden.
('2e000000-0000-0000-0000-000000000004','Eats No Delivery','eats-nodelivery','971500000304','live',true,false,25.386188,55.506188,5,'live',false),
-- Live, ~3.3 km away, 5 km radius: listed second.
('2e000000-0000-0000-0000-000000000005','Eats Far','eats-far','971500000305','live',true,true,25.416188,55.506188,5,'live',false),
-- Live but the store itself is not public: hidden.
('2e000000-0000-0000-0000-000000000006','Eats Inactive','eats-inactive','971500000306','live',false,true,25.386188,55.506188,5,'live',false);

do $$
declare listed text[]; near_rating numeric; near_count int; far_rating numeric;
begin
  select array_agg(slug order by distance_km) into listed
  from public.get_eats_area_listings('ajman-al-rawda-3')
  where slug like 'eats-%';
  if listed is distinct from array['eats-near','eats-far'] then
    raise exception 'Unexpected listings: %', listed;
  end if;

  if exists (select 1 from public.get_eats_area_listings('no-such-area')) then
    raise exception 'Unknown area returned listings';
  end if;

  -- Uppercase / padded slugs resolve to the same area.
  if not exists (select 1 from public.get_eats_area_listings(' AJMAN-AL-RAWDA-3 ') where slug = 'eats-near') then
    raise exception 'Area slug not normalised';
  end if;

  select average_rating, rating_count into near_rating, near_count
  from public.get_eats_area_listings('ajman-al-rawda-3') where slug = 'eats-near';
  if near_rating is not null or near_count <> 0 then
    raise exception 'No reviews should mean no rating';
  end if;

  if not exists (select 1 from public.get_eats_areas() where slug = 'ajman-al-rawda-3' and name_ar = 'الروضة 3') then
    raise exception 'Launch area not seeded';
  end if;

  -- Security: server-side only, no browser writes.
  if has_function_privilege('anon','public.get_eats_area_listings(text)','execute')
    or has_function_privilege('authenticated','public.get_eats_area_listings(text)','execute')
    or has_function_privilege('anon','public.get_eats_areas()','execute') then
    raise exception 'Eats projections callable from the browser';
  end if;
  if has_table_privilege('authenticated','public.eats_listing_events','insert')
    or has_table_privilege('authenticated','public.eats_areas','update')
    or has_table_privilege('anon','public.eats_areas','select') then
    raise exception 'Browser roles can touch Eats tables';
  end if;
end $$;

-- Constraints.
do $$ begin
  begin
    update public.restaurants set marketplace_status = 'featured' where id = '2e000000-0000-0000-0000-000000000001';
    raise exception 'Unknown marketplace status accepted';
  exception when check_violation then null; end;
  begin
    update public.restaurants set cuisine_tags = array['pizza','burgers','coffee','juices'] where id = '2e000000-0000-0000-0000-000000000001';
    raise exception 'More than 3 cuisine tags accepted';
  exception when check_violation then null; end;
  begin
    update public.restaurants set cuisine_tags = array['made-up'] where id = '2e000000-0000-0000-0000-000000000001';
    raise exception 'Unknown cuisine tag accepted';
  exception when check_violation then null; end;
end $$;

-- The projection never exposes contact, owner or billing columns.
do $$ begin
  if exists (
    select 1 from information_schema.routines r
    join information_schema.parameters p on p.specific_name = r.specific_name
    where r.routine_name = 'get_eats_area_listings' and p.parameter_mode = 'OUT'
      and p.parameter_name in ('whatsapp_number','address','owner_id','plan','phone')
  ) then raise exception 'Listings expose private columns'; end if;
end $$;
rollback;
