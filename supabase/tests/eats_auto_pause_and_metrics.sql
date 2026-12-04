begin;
insert into public.eats_areas (slug, name, city, centre_lat, centre_lng)
values ('test-area', 'Test Area', 'Ajman', 25.38, 55.50);

insert into public.restaurants(id,name,slug,whatsapp_number,status,is_active,marketplace_status,marketplace_area_id)
values
('2f000000-0000-0000-0000-000000000001','Pause A','pause-a','971500000401','live',true,'live',(select id from public.eats_areas where slug='test-area')),
('2f000000-0000-0000-0000-000000000002','Pause B','pause-b','971500000402','live',true,'live',null);

-- Restaurant A: five Eats orders and one direct order.
insert into public.orders(id,restaurant_id,customer_name,customer_phone,fulfilment_type,items,subtotal,delivery_fee,total,status,whatsapp_message,consent_order_processing,consent_timestamp,attribution_source,created_at)
values
-- accepted after 3 minutes: not missed
('4f000000-0000-4000-8000-000000000001','2f000000-0000-0000-0000-000000000001','C1','971500000501','delivery','[]',10,0,10,'Accepted','t',true,now(),'eats-test-area',now() - interval '2 hours'),
-- accepted after 25 minutes: missed
('4f000000-0000-4000-8000-000000000002','2f000000-0000-0000-0000-000000000001','C2','971500000502','delivery','[]',10,0,10,'Accepted','t',true,now(),'eats-test-area',now() - interval '3 hours'),
-- never accepted: missed
('4f000000-0000-4000-8000-000000000003','2f000000-0000-0000-0000-000000000001','C3','971500000503','delivery','[]',10,0,10,'New','t',true,now(),'eats-test-area',now() - interval '1 hour'),
-- too new to judge (4 minutes old): not missed yet
('4f000000-0000-4000-8000-000000000004','2f000000-0000-0000-0000-000000000001','C4','971500000504','delivery','[]',10,0,10,'New','t',true,now(),'eats-test-area',now() - interval '4 minutes'),
-- older than the window start used below: ignored
('4f000000-0000-4000-8000-000000000005','2f000000-0000-0000-0000-000000000001','C5','971500000505','delivery','[]',10,0,10,'New','t',true,now(),'eats-test-area',now() - interval '30 hours'),
-- direct order (not Eats), never accepted: ignored for pause; C1 reorders here
('4f000000-0000-4000-8000-000000000006','2f000000-0000-0000-0000-000000000001','C1','971500000501','delivery','[]',10,0,10,'New','t',true,now(),'share-qr',now() - interval '1 hour');

insert into public.order_status_events(restaurant_id,order_id,from_status,to_status,created_at)
values
('2f000000-0000-0000-0000-000000000001','4f000000-0000-4000-8000-000000000001','New','Accepted',now() - interval '2 hours' + interval '3 minutes'),
('2f000000-0000-0000-0000-000000000001','4f000000-0000-4000-8000-000000000002','New','Accepted',now() - interval '3 hours' + interval '25 minutes');

-- C2 ordered at A before Eats existed: not a new customer.
insert into public.orders(id,restaurant_id,customer_name,customer_phone,fulfilment_type,items,subtotal,delivery_fee,total,status,whatsapp_message,consent_order_processing,consent_timestamp,created_at)
values ('4f000000-0000-4000-8000-000000000007','2f000000-0000-0000-0000-000000000001','C2','971500000502','delivery','[]',10,0,10,'Completed','t',true,now(),now() - interval '40 days');

-- Restaurant B has an unaccepted Eats order; A's count must not see it.
insert into public.orders(id,restaurant_id,customer_name,customer_phone,fulfilment_type,items,subtotal,delivery_fee,total,status,whatsapp_message,consent_order_processing,consent_timestamp,attribution_source,created_at)
values ('4f000000-0000-4000-8000-000000000008','2f000000-0000-0000-0000-000000000002','C9','971500000509','delivery','[]',10,0,10,'New','t',true,now(),'eats-test-area',now() - interval '1 hour');

insert into public.customer_funnel_events(restaurant_id,session_id,event_name,detail,created_at)
values
('2f000000-0000-0000-0000-000000000001','sessionEATS00000001','menu_view','eats',now() - interval '1 hour'),
('2f000000-0000-0000-0000-000000000001','sessionEATS00000002','menu_view','eats',now() - interval '1 hour'),
('2f000000-0000-0000-0000-000000000001','sessionDIRECT000001','menu_view',null,now() - interval '1 hour');

do $$
declare missed int; m record;
begin
  missed := public.eats_missed_order_count('2f000000-0000-0000-0000-000000000001', now() - interval '24 hours', 10);
  if missed <> 2 then raise exception 'Expected 2 missed Eats orders, got %', missed; end if;

  -- A resume moves the window: orders before it no longer count.
  missed := public.eats_missed_order_count('2f000000-0000-0000-0000-000000000001', now() - interval '90 minutes', 10);
  if missed <> 1 then raise exception 'Resume window ignored, got %', missed; end if;

  select * into m from public.eats_gate_metrics('test-area', now() - interval '2 days', now() + interval '1 minute');
  if m.home_restaurants <> 1 or m.live_restaurants <> 1 then raise exception 'Home counts wrong: %', m; end if;
  if m.eats_visits <> 2 then raise exception 'Expected 2 Eats visits, got %', m.eats_visits; end if;
  -- Orders 1-5 at A plus B's order (also tagged test-area): 6 non-cancelled.
  if m.eats_orders <> 6 then raise exception 'Expected 6 Eats orders, got %', m.eats_orders; end if;
  -- Everyone except C2 is new to the restaurant.
  if m.new_customer_orders <> 5 then raise exception 'Expected 5 new-customer orders, got %', m.new_customer_orders; end if;
  if m.reordering_customers <> 1 then raise exception 'Expected C1 to count as a reorder, got %', m.reordering_customers; end if;
  -- Timed = orders at least 10 minutes old (5 of 6); in time = only order 1.
  if m.timed_orders <> 5 or m.accepted_in_time <> 1 then raise exception 'Acceptance counts wrong: %', m; end if;

  if has_function_privilege('authenticated','public.eats_gate_metrics(text,timestamptz,timestamptz)','execute')
    or has_function_privilege('anon','public.eats_missed_order_count(uuid,timestamptz,integer)','execute') then
    raise exception 'Eats metrics callable from the browser';
  end if;
end $$;
rollback;
