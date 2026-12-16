begin;
insert into public.restaurants(id,name,slug,whatsapp_number,status,is_active)
values
('3f000000-0000-0000-0000-000000000001','Bill A','bill-a','971500000601','live',true),
('3f000000-0000-0000-0000-000000000002','Bill B','bill-b','971500000602','live',true);

insert into public.orders(id,restaurant_id,customer_name,customer_phone,fulfilment_type,items,subtotal,delivery_fee,total,status,whatsapp_message,consent_order_processing,consent_timestamp,attribution_source,created_at)
values
-- counted: completed Eats orders inside November (UAE time)
('5f000000-0000-4000-8000-000000000001','3f000000-0000-0000-0000-000000000001','C1','971500000701','delivery','[]',10,0,10,'Completed','t',true,now(),'eats-test','2026-11-10 10:00+04'),
-- 1 Nov 00:30 Dubai = 31 Oct 20:30 UTC: still November
('5f000000-0000-4000-8000-000000000002','3f000000-0000-0000-0000-000000000001','C2','971500000702','delivery','[]',10,0,10,'Completed','t',true,now(),'eats-test','2026-10-31 20:30+00'),
-- not counted: cancelled, not yet completed, not from Eats, December in Dubai, another restaurant
('5f000000-0000-4000-8000-000000000003','3f000000-0000-0000-0000-000000000001','C3','971500000703','delivery','[]',10,0,10,'Cancelled','t',true,now(),'eats-test','2026-11-11 10:00+04'),
('5f000000-0000-4000-8000-000000000004','3f000000-0000-0000-0000-000000000001','C4','971500000704','delivery','[]',10,0,10,'Accepted','t',true,now(),'eats-test','2026-11-12 10:00+04'),
('5f000000-0000-4000-8000-000000000005','3f000000-0000-0000-0000-000000000001','C5','971500000705','delivery','[]',10,0,10,'Completed','t',true,now(),'share-qr','2026-11-13 10:00+04'),
('5f000000-0000-4000-8000-000000000006','3f000000-0000-0000-0000-000000000001','C6','971500000706','delivery','[]',10,0,10,'Completed','t',true,now(),'eats-test','2026-11-30 20:30+00'),
('5f000000-0000-4000-8000-000000000007','3f000000-0000-0000-0000-000000000002','C7','971500000707','delivery','[]',10,0,10,'Completed','t',true,now(),'eats-test','2026-11-14 10:00+04');

do $$
declare n int; p record;
begin
  n := public.eats_billable_order_count('3f000000-0000-0000-0000-000000000001', '2026-11-01', '2026-11-30');
  if n <> 2 then raise exception 'Expected 2 billable Eats orders, got %', n; end if;

  select * into p from public.plans where code = 'listing';
  if p.monthly_price <> 49 or p.usage_min_orders <> 10 or p.intro_free_months <> 3 or p.monthly_ai_image_limit <> 0 then
    raise exception 'Listing plan misconfigured: %', p;
  end if;
  if exists (select 1 from jsonb_each(p.features) where value <> 'false'::jsonb) then
    raise exception 'Listing plan must not unlock gated features: %', p.features;
  end if;
  if p.features -> 'pos' is distinct from 'false'::jsonb then
    raise exception 'Listing plan must lock the POS: %', p.features;
  end if;
  if exists (select 1 from public.plans where code not in ('listing','staff') and features ? 'pos') then
    raise exception 'Other plans must keep the POS by default';
  end if;
  if exists (select 1 from public.plans where code <> 'listing' and usage_min_orders is not null) then
    raise exception 'Flat plans became usage-billed';
  end if;

  update public.restaurants set plan = 'listing' where id = '3f000000-0000-0000-0000-000000000001';

  if has_function_privilege('authenticated','public.eats_billable_order_count(uuid,date,date)','execute')
    or has_function_privilege('anon','public.eats_billable_order_count(uuid,date,date)','execute') then
    raise exception 'Eats billable count callable from the browser';
  end if;
end $$;
rollback;
