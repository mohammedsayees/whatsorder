-- Daily Coach: count every sale the shift close counts, and keep broken days
-- out of the comparisons.
--
-- Problem 1 (Chai Xpress, Tue 15 Dec 2026): the coach said AED 579 while the
-- shift close said AED 785.25. The coach only summed completed app orders;
-- the close also adds delivery-app totals entered at close (Keeta AED 64) and
-- "no bill" sales recorded as shift other income (AED 142.25).
-- Now the day's sales, and every comparison day's sales, are:
--   completed app orders
-- + delivery-app gross sales entered at close (restaurant_shifts.
--   marketplace_sales rows with status 'entered': Talabat, Keeta, Noon,
--   Smiles, Deliveroo, ...)
-- + unvoided shift_other_income_entries with category 'unbilled_sale'.
-- Each shift's extras belong to its business day (no business day: its
-- opening time minus 4 hours, the rule orders without a shift already use).
-- Order counts, average order, items, periods and customers stay billed-order
-- based: delivery-app and no-bill money has no items or times.
--
-- Problem 2: the "usual Tuesday" was AED 933.38 because the business day
-- dated 17 Nov was left open until 20 Nov (AED 1,869, and two extra days of
-- orders counted as "after midnight"). A comparison day whose business day ran
-- longer than 36 hours is now left out of every same-weekday baseline, and is
-- listed in excluded_comparison_days so the message can say so.
--
-- New payload fields (additive; completed_sales keeps its meaning of app
-- orders only): order_sales, total_sales, marketplace_sales {total, orders,
-- channels, unconfirmed_channels}, unbilled_sales {total, entries,
-- by_payment}, business_hours {opened_at, closed_at, is_open, irregular,
-- first_order_at, last_order_at}, excluded_comparison_days.
-- previous_day_sales, last_week_sales and same_weekday_average_sales are now
-- all-source, on the same basis as total_sales.
--
-- Security posture is unchanged: security definer, every orders / shifts /
-- business days / other income read scoped to rid, execute revoked from
-- public/anon/authenticated and granted only to service_role.

create or replace function public.daily_coach_insights(
  rid uuid,
  target_day date
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $daily_coach$
with tenant as (
  select time_zone
  from public.restaurants
  where id = rid
),
bounds as (
  select
    -- Scan wide enough for every order whose trading date is in
    -- [target_day - 28, target_day]: a business day can start the evening
    -- before its date and close the next morning.
    (target_day - 29)::timestamp at time zone tenant.time_zone as scan_start,
    (target_day + 2)::timestamp at time zone tenant.time_zone as scan_end,
    -- Orders before this instant are "earlier" for the repeat-customer check.
    (target_day::timestamp + interval '4 hours') at time zone tenant.time_zone as day_start,
    tenant.time_zone
  from tenant
),
-- Trading timeline: hours since 00:00 of the trading date. 04:00–28:00 is a
-- normal day; anything from 24:00 on is after midnight.
periods(period_key, label, start_hour, end_hour, display_order, from_hour, to_hour) as (
  values
    ('early_morning', 'Early morning', 4, 7, 1, -1000::numeric, 7::numeric),
    ('morning',       'Morning',       7, 11, 2, 7, 11),
    ('lunch',         'Lunch',         11, 15, 3, 11, 15),
    ('evening',       'Evening',       15, 19, 4, 15, 19),
    ('night',         'Night',         19, 24, 5, 19, 24),
    ('midnight',      'After midnight', 0, 4, 6, 24, 1000)
),
-- Business days in the comparison window. A day that ran longer than 36 hours
-- (a shift left open across several days) is irregular: its sales and its
-- "after midnight" orders are several days' worth, so it is kept out of every
-- same-weekday baseline.
day_windows as (
  select
    business_date,
    opened_at,
    closed_at,
    closed_at is null as is_open,
    coalesce(closed_at, now()) - opened_at > interval '36 hours' as irregular
  from public.business_days
  where restaurant_id = rid
    and business_date between target_day - 28 and target_day
),
-- Shifts and their trading date (a shift without a business day uses its
-- opening time minus 4 hours, like an order without a shift).
day_shifts as (
  select
    shift.id,
    shift.marketplace_sales,
    coalesce(
      business_day.business_date,
      ((shift.opened_at at time zone b.time_zone) - interval '4 hours')::date
    ) as trading_date
  from public.restaurant_shifts shift
  cross join bounds b
  left join public.business_days business_day
    on business_day.id = shift.business_day_id
   and business_day.restaurant_id = rid
  where shift.restaurant_id = rid
    and shift.opened_at >= b.scan_start - interval '2 days'
    and shift.opened_at < b.scan_end
),
-- Delivery-app (Talabat, Keeta, Noon, Smiles, Deliveroo, ...) totals entered
-- at shift close. Only "entered" rows carry money; "unavailable" means the
-- total was not confirmed.
marketplace_entries as (
  select
    day_shifts.trading_date,
    lower(trim(entry ->> 'channel')) as channel,
    entry ->> 'status' as entry_status,
    coalesce((entry ->> 'gross_sales')::numeric, 0) as sales,
    coalesce((entry ->> 'order_count')::numeric, 0)::integer as order_count
  from day_shifts
  cross join lateral jsonb_array_elements(
    case
      when jsonb_typeof(day_shifts.marketplace_sales) = 'array'
        then day_shifts.marketplace_sales
      else '[]'::jsonb
    end
  ) entry
  where nullif(trim(entry ->> 'channel'), '') is not null
),
-- Sales rung up without an order ("no bill"), recorded as shift other income.
unbilled_entries as (
  select
    day_shifts.trading_date,
    income.amount,
    coalesce(nullif(trim(income.payment_method), ''), 'other') as payment_method
  from day_shifts
  join public.shift_other_income_entries income
    on income.shift_id = day_shifts.id
   and income.restaurant_id = rid
  where income.category = 'unbilled_sale'
    and income.voided_at is null
),
extra_sales_by_day as (
  select
    trading_date,
    sum(marketplace)::numeric(12, 2) as marketplace,
    sum(unbilled)::numeric(12, 2) as unbilled
  from (
    select trading_date, sales as marketplace, 0::numeric as unbilled
    from marketplace_entries
    where entry_status = 'entered'
    union all
    select trading_date, 0::numeric, amount
    from unbilled_entries
  ) extra
  group by trading_date
),
dated_orders as (
  select
    o.*,
    coalesce(
      business_day.business_date,
      ((o.created_at at time zone b.time_zone) - interval '4 hours')::date
    ) as trading_date
  from public.orders o
  cross join bounds b
  left join public.restaurant_shifts shift
    on shift.id = o.shift_id
   and shift.restaurant_id = rid
  left join public.business_days business_day
    on business_day.id = shift.business_day_id
   and business_day.restaurant_id = rid
  where o.restaurant_id = rid
    and o.created_at >= b.scan_start
    and o.created_at < b.scan_end
),
timed_orders as (
  select
    dated_orders.*,
    periods.period_key
  from dated_orders
  cross join bounds b
  join periods
    on extract(epoch from (
         (dated_orders.created_at at time zone b.time_zone)
         - dated_orders.trading_date::timestamp
       )) / 3600 >= periods.from_hour
   and extract(epoch from (
         (dated_orders.created_at at time zone b.time_zone)
         - dated_orders.trading_date::timestamp
       )) / 3600 < periods.to_hour
),
current_orders as (
  select
    timed_orders.*,
    (
      nullif(trim(timed_orders.customer_phone), '') is not null
      and exists (
        select 1
        from public.orders previous_order
        where previous_order.restaurant_id = rid
          and previous_order.status = 'Completed'
          and previous_order.customer_phone = timed_orders.customer_phone
          and previous_order.created_at < b.day_start
          and previous_order.id <> timed_orders.id
      )
    ) as is_repeat_customer
  from timed_orders
  cross join bounds b
  where timed_orders.status = 'Completed'
    and timed_orders.trading_date = target_day
),
current_tagged as (
  select * from current_orders
),
cancelled_tagged as (
  select period_key, count(*)::integer as cancelled_count
  from timed_orders
  where status = 'Cancelled'
    and trading_date = target_day
  group by period_key
),
comparison_days as (
  select (target_day - (week_number * 7))::date as comparison_day
  from generate_series(1, 4) week_number
),
historical_tagged as (
  select
    trading_date as local_day,
    period_key,
    total
  from timed_orders
  where status = 'Completed'
    and trading_date in (select comparison_day from comparison_days)
),
-- A comparison day counts toward a baseline only when the restaurant traded
-- (completed at least one order). Closed days, holidays and the weeks before a
-- restaurant joined are excluded instead of being averaged in as zero.
trading_days as (
  select distinct local_day as comparison_day
  from historical_tagged
  where local_day not in (
    select business_date from day_windows where irregular
  )
),
historical_day_period as (
  select
    periods.period_key,
    trading_days.comparison_day,
    count(historical_tagged.total)::integer as order_count,
    coalesce(sum(historical_tagged.total), 0)::numeric as sales
  from periods
  cross join trading_days
  left join historical_tagged
    on historical_tagged.period_key = periods.period_key
   and historical_tagged.local_day = trading_days.comparison_day
  group by periods.period_key, trading_days.comparison_day
),
period_baselines as (
  select
    period_key,
    round(avg(order_count), 1) as baseline_order_count,
    round(
      sum(sales) / nullif(sum(order_count), 0),
      2
    ) as baseline_avg_order_value,
    count(distinct comparison_day)::integer as baseline_trading_days
  from historical_day_period
  group by period_key
),
period_metrics as (
  select
    periods.period_key,
    periods.label,
    periods.start_hour,
    periods.end_hour,
    periods.display_order,
    count(current_tagged.id)::integer as order_count,
    coalesce(sum(current_tagged.total), 0)::numeric(12, 2) as sales,
    coalesce(avg(current_tagged.total), 0)::numeric(12, 2) as avg_order_value,
    coalesce(period_baselines.baseline_order_count, 0) as baseline_order_count,
    coalesce(period_baselines.baseline_avg_order_value, 0) as baseline_avg_order_value,
    coalesce(period_baselines.baseline_trading_days, 0) as baseline_trading_days,
    count(current_tagged.id) filter (
      where nullif(trim(current_tagged.customer_phone), '') is not null
    )::integer as contact_count,
    count(current_tagged.id) filter (
      where nullif(trim(current_tagged.customer_phone), '') is not null
        and current_tagged.consent_marketing is true
    )::integer as marketable_count,
    count(current_tagged.id) filter (
      where current_tagged.is_repeat_customer
    )::integer as repeat_customer_orders,
    count(current_tagged.id) filter (
      where nullif(trim(current_tagged.customer_phone), '') is not null
        and not current_tagged.is_repeat_customer
    )::integer as new_customer_orders,
    count(current_tagged.id) filter (
      where current_tagged.fulfilment_type = 'delivery'
    )::integer as delivery_order_count,
    -- Customer self-checkout orders (source = 'customer'). Staff-entered counter
    -- orders and WhatsApp chat orders have no checkout step, so they are not a
    -- contact-capture opportunity at checkout.
    count(current_tagged.id) filter (
      where current_tagged.source = 'customer'
    )::integer as checkout_order_count,
    count(current_tagged.id) filter (
      where current_tagged.source = 'customer'
        and nullif(trim(current_tagged.customer_phone), '') is not null
    )::integer as checkout_contact_count
  from periods
  left join current_tagged on current_tagged.period_key = periods.period_key
  left join period_baselines on period_baselines.period_key = periods.period_key
  group by
    periods.period_key,
    periods.label,
    periods.start_hour,
    periods.end_hour,
    periods.display_order,
    period_baselines.baseline_order_count,
    period_baselines.baseline_avg_order_value,
    period_baselines.baseline_trading_days
),
period_fulfilment as (
  select
    period_key,
    jsonb_object_agg(
      fulfilment_type,
      jsonb_build_object('orders', order_count, 'sales', sales)
    ) as breakdown
  from (
    select
      period_key,
      fulfilment_type,
      count(*)::integer as order_count,
      sum(total)::numeric(12, 2) as sales
    from current_tagged
    group by period_key, fulfilment_type
  ) grouped
  group by period_key
),
period_items as (
  select
    current_tagged.period_key,
    item ->> 'name' as item_name,
    sum(coalesce((item ->> 'quantity')::numeric, 0)) as quantity
  from current_tagged
  cross join lateral jsonb_array_elements(
    case
      when jsonb_typeof(current_tagged.items::jsonb) = 'array'
        then current_tagged.items::jsonb
      else '[]'::jsonb
    end
  ) item
  where nullif(trim(item ->> 'name'), '') is not null
  group by current_tagged.period_key, item ->> 'name'
),
period_top_items as (
  select distinct on (period_key)
    period_key,
    item_name,
    quantity
  from period_items
  order by period_key, quantity desc, item_name
),
period_area_counts as (
  select
    period_key,
    trim(delivery_area) as area,
    count(*)::integer as order_count,
    sum(total)::numeric(12, 2) as sales
  from current_tagged
  where fulfilment_type = 'delivery'
    and nullif(trim(delivery_area), '') is not null
  group by period_key, trim(delivery_area)
  having count(*) >= 3
),
period_top_areas as (
  select distinct on (period_key)
    period_key,
    area,
    order_count,
    sales
  from period_area_counts
  order by period_key, order_count desc, sales desc, area
),
overall as (
  select
    count(*)::integer as completed_order_count,
    coalesce(sum(total), 0)::numeric(12, 2) as completed_sales,
    coalesce(avg(total), 0)::numeric(12, 2) as avg_order_value,
    count(*) filter (
      where nullif(trim(customer_phone), '') is not null
    )::integer as contact_count,
    count(*) filter (
      where nullif(trim(customer_phone), '') is not null
        and consent_marketing is true
    )::integer as marketable_count,
    count(*) filter (where is_repeat_customer)::integer as repeat_customer_orders,
    count(*) filter (
      where nullif(trim(customer_phone), '') is not null
        and not is_repeat_customer
    )::integer as new_customer_orders
  from current_orders
),
-- Comparison sales are all-source (orders + delivery apps + no-bill sales),
-- the same basis as the day's own total.
previous_day as (
  select
    count(*)::integer as order_count,
    (
      coalesce(sum(total), 0)
      + coalesce((
          select marketplace + unbilled
          from extra_sales_by_day
          where trading_date = target_day - 1
        ), 0)
    )::numeric(12, 2) as sales
  from dated_orders
  where status = 'Completed'
    and trading_date = target_day - 1
),
comparison_order_totals as (
  select
    comparison_day,
    sum(order_count)::integer as order_count,
    sum(sales)::numeric as sales
  from historical_day_period
  group by comparison_day
),
comparison_totals as (
  select
    totals.comparison_day,
    totals.order_count,
    totals.sales
      + coalesce(extra.marketplace, 0)
      + coalesce(extra.unbilled, 0) as sales
  from comparison_order_totals totals
  left join extra_sales_by_day extra
    on extra.trading_date = totals.comparison_day
),
target_extra as (
  select
    coalesce((
      select sum(sales) from marketplace_entries
      where trading_date = target_day and entry_status = 'entered'
    ), 0)::numeric(12, 2) as marketplace_sales,
    coalesce((
      select sum(order_count) from marketplace_entries
      where trading_date = target_day and entry_status = 'entered'
    ), 0)::integer as marketplace_orders,
    coalesce((
      select sum(amount) from unbilled_entries
      where trading_date = target_day
    ), 0)::numeric(12, 2) as unbilled_sales,
    (
      select count(*) from unbilled_entries
      where trading_date = target_day
    )::integer as unbilled_entries
),
target_window as (
  select
    (select min(opened_at) from day_windows where business_date = target_day) as opened_at,
    (select max(closed_at) from day_windows where business_date = target_day) as closed_at,
    coalesce((select bool_or(is_open) from day_windows where business_date = target_day), false) as is_open,
    coalesce((select bool_or(irregular) from day_windows where business_date = target_day), false) as irregular,
    (select min(created_at) from current_orders) as first_order_at,
    (select max(created_at) from current_orders) as last_order_at
),
comparison_summary as (
  select
    coalesce(round(avg(order_count), 1), 0) as average_order_count,
    coalesce(round(avg(sales), 2), 0) as average_sales,
    count(*)::integer as trading_days,
    coalesce(max(order_count) filter (
      where comparison_day = target_day - 7
    ), 0)::integer as last_week_count,
    coalesce(max(sales) filter (
      where comparison_day = target_day - 7
    ), 0)::numeric(12, 2) as last_week_sales
  from comparison_totals
),
cancelled_overall as (
  select count(*)::integer as cancelled_count
  from dated_orders
  where status = 'Cancelled'
    and trading_date = target_day
),
unfinished_overall as (
  select count(*)::integer as unfinished_count
  from dated_orders
  where status not in ('Completed', 'Cancelled')
    and trading_date = target_day
),
location_areas as (
  select
    trim(delivery_area) as area,
    count(*)::integer as order_count,
    sum(total)::numeric(12, 2) as sales,
    avg(total)::numeric(12, 2) as avg_order_value,
    count(*) filter (where is_repeat_customer)::integer as repeat_customer_orders
  from current_orders
  where fulfilment_type = 'delivery'
    and nullif(trim(delivery_area), '') is not null
  group by trim(delivery_area)
  having count(*) >= 3
  order by order_count desc, sales desc, area
  limit 3
)
select jsonb_build_object(
  'summary_date', target_day,
  'day_basis', 'business_day',
  'completed_order_count', overall.completed_order_count,
  'completed_sales', overall.completed_sales,
  'order_sales', overall.completed_sales,
  'total_sales', (
    overall.completed_sales
    + target_extra.marketplace_sales
    + target_extra.unbilled_sales
  )::numeric(12, 2),
  'marketplace_sales', jsonb_build_object(
    'total', target_extra.marketplace_sales,
    'orders', target_extra.marketplace_orders,
    'channels', (
      select coalesce(jsonb_agg(
        jsonb_build_object('channel', channel, 'sales', sales, 'orders', order_count)
        order by sales desc, channel
      ), '[]'::jsonb)
      from (
        select channel, sum(sales)::numeric(12, 2) as sales,
          sum(order_count)::integer as order_count
        from marketplace_entries
        where trading_date = target_day and entry_status = 'entered'
        group by channel
        having sum(sales) > 0 or sum(order_count) > 0
      ) channels
    ),
    'unconfirmed_channels', (
      select coalesce(jsonb_agg(distinct channel), '[]'::jsonb)
      from marketplace_entries
      where trading_date = target_day and entry_status = 'unavailable'
    )
  ),
  'unbilled_sales', jsonb_build_object(
    'total', target_extra.unbilled_sales,
    'entries', target_extra.unbilled_entries,
    'by_payment', (
      select coalesce(jsonb_object_agg(payment_method, amount), '{}'::jsonb)
      from (
        select payment_method, sum(amount)::numeric(12, 2) as amount
        from unbilled_entries
        where trading_date = target_day
        group by payment_method
      ) payments
    )
  ),
  'business_hours', jsonb_build_object(
    'opened_at', target_window.opened_at,
    'closed_at', target_window.closed_at,
    'is_open', target_window.is_open,
    'irregular', target_window.irregular,
    'first_order_at', target_window.first_order_at,
    'last_order_at', target_window.last_order_at
  ),
  'excluded_comparison_days', (
    select coalesce(jsonb_agg(comparison_day order by comparison_day), '[]'::jsonb)
    from comparison_days
    where comparison_day in (select business_date from day_windows where irregular)
  ),
  'avg_order_value', overall.avg_order_value,
  'previous_day_count', previous_day.order_count,
  'previous_day_sales', previous_day.sales,
  'last_week_count', comparison_summary.last_week_count,
  'last_week_sales', comparison_summary.last_week_sales,
  'same_weekday_average', comparison_summary.average_order_count,
  'same_weekday_average_sales', comparison_summary.average_sales,
  'same_weekday_trading_days', comparison_summary.trading_days,
  'cancelled_count', cancelled_overall.cancelled_count,
  'unfinished_order_count', unfinished_overall.unfinished_count,
  'contact_count', overall.contact_count,
  'marketable_count', overall.marketable_count,
  'repeat_customer_orders', overall.repeat_customer_orders,
  'new_customer_orders', overall.new_customer_orders,
  'periods', (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'key', metrics.period_key,
          'label', metrics.label,
          'start_hour', metrics.start_hour,
          'end_hour', metrics.end_hour,
          'order_count', metrics.order_count,
          'sales', metrics.sales,
          'avg_order_value', metrics.avg_order_value,
          'baseline_order_count', metrics.baseline_order_count,
          'baseline_avg_order_value', metrics.baseline_avg_order_value,
          'baseline_trading_days', metrics.baseline_trading_days,
          'cancelled_count', coalesce(cancelled.cancelled_count, 0),
          'contact_count', metrics.contact_count,
          'marketable_count', metrics.marketable_count,
          'repeat_customer_orders', metrics.repeat_customer_orders,
          'new_customer_orders', metrics.new_customer_orders,
          'delivery_order_count', metrics.delivery_order_count,
          'checkout_order_count', metrics.checkout_order_count,
          'checkout_contact_count', metrics.checkout_contact_count,
          'fulfilment_breakdown', coalesce(fulfilment.breakdown, '{}'::jsonb),
          'top_item', case
            when top_item.item_name is null then null
            else jsonb_build_object(
              'name', top_item.item_name,
              'qty', top_item.quantity
            )
          end,
          'top_delivery_area', case
            when top_area.area is null then null
            else jsonb_build_object(
              'area', top_area.area,
              'orders', top_area.order_count,
              'sales', top_area.sales
            )
          end
        )
        order by metrics.display_order
      ),
      '[]'::jsonb
    )
    from period_metrics metrics
    left join cancelled_tagged cancelled
      on cancelled.period_key = metrics.period_key
    left join period_fulfilment fulfilment
      on fulfilment.period_key = metrics.period_key
    left join period_top_items top_item
      on top_item.period_key = metrics.period_key
    left join period_top_areas top_area
      on top_area.period_key = metrics.period_key
  ),
  'location_insights', (
    select coalesce(jsonb_agg(to_jsonb(location_areas)), '[]'::jsonb)
    from location_areas
  )
)
from overall
cross join previous_day
cross join comparison_summary
cross join cancelled_overall
cross join unfinished_overall
cross join target_extra
cross join target_window;
$daily_coach$;

revoke all on function public.daily_coach_insights(uuid, date)
from public, anon, authenticated;
grant execute on function public.daily_coach_insights(uuid, date)
to service_role;

notify pgrst, 'reload schema';
