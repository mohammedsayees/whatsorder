-- Rollback-only checks: the Daily Coach counts the business day, not
-- midnight to midnight. Requires 20270109090000_daily_coach_business_day.sql.
-- Restaurant time zone is the default Asia/Dubai (UTC+4).
begin;

insert into public.restaurants (id, name, slug, whatsapp_number, status, is_active)
values
  ('27000000-0000-0000-0000-000000000001', 'Business Day Coach A',
   'business-day-coach-a', '971500000083', 'live', true),
  ('27000000-0000-0000-0000-000000000002', 'Business Day Coach B',
   'business-day-coach-b', '971500000084', 'live', true);

-- Business day 2026-07-13 runs 18:00 on the 13th to 06:30 on the 14th.
insert into public.business_days (
  id, restaurant_id, business_date, status, opened_by_user_id, opened_at
) values (
  '37000000-0000-0000-0000-000000000001',
  '27000000-0000-0000-0000-000000000001',
  '2026-07-13', 'open',
  '19000000-0000-0000-0000-000000000001',
  '2026-07-13 14:00:00+00'
);

insert into public.restaurant_shifts (
  id, restaurant_id, shift_name, status, opened_by_user_id, opened_at,
  business_day_id
) values (
  '38000000-0000-0000-0000-000000000001',
  '27000000-0000-0000-0000-000000000001',
  'Night', 'open',
  '19000000-0000-0000-0000-000000000001',
  '2026-07-13 14:00:00+00',
  '37000000-0000-0000-0000-000000000001'
);

insert into public.orders (
  id, restaurant_id, customer_name, customer_phone, fulfilment_type,
  delivery_area, delivery_address, payment_method, items, subtotal,
  delivery_fee, total, status, whatsapp_message, consent_order_processing,
  consent_marketing, consent_timestamp, created_at, shift_id
)
values
  -- 13 Jul 20:00 local, no shift: same calendar and trading day (Night).
  ('47000000-0000-0000-0000-000000000001', '27000000-0000-0000-0000-000000000001',
   'Night order', '', 'takeaway', '', '', 'Cash on Delivery',
   '[{"item_id":"tea","name":"Karak Tea","quantity":1,"price":10}]'::jsonb,
   10, 0, 10, 'Completed', 'test', true, false,
   '2026-07-13 16:00:00+00', '2026-07-13 16:00:00+00', null),
  -- 14 Jul 01:30 local, no shift: before 04:00, so it is the 13th's night.
  ('47000000-0000-0000-0000-000000000002', '27000000-0000-0000-0000-000000000001',
   'After midnight, no shift', '', 'takeaway', '', '', 'Card on Delivery',
   '[{"item_id":"tea","name":"Karak Tea","quantity":2,"price":10}]'::jsonb,
   20, 0, 20, 'Completed', 'test', true, false,
   '2026-07-13 21:30:00+00', '2026-07-13 21:30:00+00', null),
  -- 14 Jul 05:30 local, in the 13th's shift: the business day wins.
  ('47000000-0000-0000-0000-000000000003', '27000000-0000-0000-0000-000000000001',
   'Late in shift', '', 'takeaway', '', '', 'Cash on Delivery',
   '[{"item_id":"cake","name":"Cake","quantity":1,"price":40}]'::jsonb,
   40, 0, 40, 'Completed', 'test', true, false,
   '2026-07-14 01:30:00+00', '2026-07-14 01:30:00+00',
   '38000000-0000-0000-0000-000000000001'),
  -- 13 Jul 02:00 local, no shift: belongs to the 12th (previous day).
  ('47000000-0000-0000-0000-000000000004', '27000000-0000-0000-0000-000000000001',
   'Previous night', '', 'takeaway', '', '', 'Cash on Delivery',
   '[{"item_id":"tea","name":"Karak Tea","quantity":1,"price":7}]'::jsonb,
   7, 0, 7, 'Completed', 'test', true, false,
   '2026-07-12 22:00:00+00', '2026-07-12 22:00:00+00', null),
  -- 14 Jul 05:30 local, no shift: the 14th, not counted for the 13th.
  ('47000000-0000-0000-0000-000000000005', '27000000-0000-0000-0000-000000000001',
   'Next morning', '', 'takeaway', '', '', 'Cash on Delivery',
   '[{"item_id":"tea","name":"Karak Tea","quantity":1,"price":9}]'::jsonb,
   9, 0, 9, 'Completed', 'test', true, false,
   '2026-07-14 01:30:00+00', '2026-07-14 01:30:00+00', null),
  -- Last week: 7 Jul 01:00 local is the 6th's trading day.
  ('47000000-0000-0000-0000-000000000006', '27000000-0000-0000-0000-000000000001',
   'Last week after midnight', '', 'takeaway', '', '', 'Cash on Delivery',
   '[{"item_id":"tea","name":"Karak Tea","quantity":3,"price":10}]'::jsonb,
   30, 0, 30, 'Completed', 'test', true, false,
   '2026-07-06 21:00:00+00', '2026-07-06 21:00:00+00', null),
  -- 29 Jun 12:00 local: a second comparison day for the weekday average.
  ('47000000-0000-0000-0000-000000000007', '27000000-0000-0000-0000-000000000001',
   'Two weeks ago', '', 'takeaway', '', '', 'Cash on Delivery',
   '[{"item_id":"tea","name":"Karak Tea","quantity":5,"price":10}]'::jsonb,
   50, 0, 50, 'Completed', 'test', true, false,
   '2026-06-29 08:00:00+00', '2026-06-29 08:00:00+00', null),
  -- 14 Jul 02:00 local cancellation: counted on the 13th.
  ('47000000-0000-0000-0000-000000000008', '27000000-0000-0000-0000-000000000001',
   'Cancelled after midnight', '', 'takeaway', '', '', 'Cash on Delivery',
   '[]'::jsonb, 5, 0, 5, 'Cancelled', 'test', true, false,
   '2026-07-13 22:00:00+00', '2026-07-13 22:00:00+00', null),
  -- Other tenant, same night: must never appear in Tenant A.
  ('47000000-0000-0000-0000-000000000009', '27000000-0000-0000-0000-000000000002',
   'Other tenant', '', 'takeaway', '', '', 'Cash on Delivery',
   '[]'::jsonb, 500, 0, 500, 'Completed', 'test', true, false,
   '2026-07-13 21:30:00+00', '2026-07-13 21:30:00+00', null);

do $business_day_checks$
declare
  insight jsonb;
  night jsonb;
  after_midnight jsonb;
  owner_report jsonb;
  payment_total numeric;
begin
  if (select shift_id from public.orders
      where id = '47000000-0000-0000-0000-000000000003')
     is distinct from '38000000-0000-0000-0000-000000000001' then
    raise exception 'Test setup: the in-shift order lost its shift';
  end if;

  insight := public.daily_coach_insights(
    '27000000-0000-0000-0000-000000000001', '2026-07-13'::date
  );

  if insight->>'day_basis' <> 'business_day' then
    raise exception 'Daily Coach must report its day basis: %', insight;
  end if;

  -- 10 + 20 (after midnight) + 40 (in the business day's shift) = 70.
  if (insight->>'completed_order_count')::integer <> 3
     or (insight->>'completed_sales')::numeric <> 70 then
    raise exception 'Business day must include after-midnight and in-shift orders: %', insight;
  end if;

  if (insight->>'previous_day_count')::integer <> 1
     or (insight->>'previous_day_sales')::numeric <> 7 then
    raise exception 'Previous day must own its own after-midnight order: %', insight;
  end if;

  if (insight->>'last_week_count')::integer <> 1
     or (insight->>'last_week_sales')::numeric <> 30 then
    raise exception 'Last week must use the same business-day rule: %', insight;
  end if;

  if (insight->>'same_weekday_trading_days')::integer <> 2
     or (insight->>'same_weekday_average_sales')::numeric <> 40 then
    raise exception 'Same-weekday sales average is incorrect: %', insight;
  end if;

  if (insight->>'cancelled_count')::integer <> 1 then
    raise exception 'After-midnight cancellation must count on the business day: %', insight;
  end if;

  select period into night
  from jsonb_array_elements(insight->'periods') period
  where period->>'key' = 'night';
  select period into after_midnight
  from jsonb_array_elements(insight->'periods') period
  where period->>'key' = 'midnight';

  if (night->>'order_count')::integer <> 1
     or (after_midnight->>'order_count')::integer <> 2
     or (after_midnight->>'sales')::numeric <> 60
     or after_midnight->>'label' <> 'After midnight'
     or (after_midnight->>'cancelled_count')::integer <> 1 then
    raise exception 'After-midnight period is incorrect: % / %', night, after_midnight;
  end if;

  -- After midnight is the last period of the trading day.
  if insight->'periods'->-1->>'key' <> 'midnight' then
    raise exception 'After midnight must be the last period: %', insight->'periods';
  end if;

  owner_report := public.daily_owner_report_insights(
    '27000000-0000-0000-0000-000000000001', '2026-07-13'::date
  );
  select sum((value->>'sales')::numeric) into payment_total
  from jsonb_each(owner_report->'payment_breakdown');
  if payment_total <> 70
     or (owner_report->'payment_breakdown'->'Card on Delivery'->>'orders')::integer <> 1 then
    raise exception 'Payment mix must add up to business-day sales: %', owner_report;
  end if;

  if (public.daily_coach_insights(
        '27000000-0000-0000-0000-000000000002', '2026-07-13'::date
      )->>'completed_sales')::numeric <> 500 then
    raise exception 'Tenant B must only see its own order';
  end if;
end;
$business_day_checks$;

rollback;
