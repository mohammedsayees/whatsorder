-- Keep original invoices, payments and access settings intact.
create table public.billing_test_restaurants (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  reason text not null,
  marked_at timestamptz not null default now()
);
create table public.billing_sample_payments (
  payment_id uuid primary key references public.payments(id) on delete cascade,
  reason text not null,
  marked_at timestamptz not null default now()
);
alter table public.billing_test_restaurants enable row level security;
alter table public.billing_sample_payments enable row level security;
revoke all on public.billing_test_restaurants, public.billing_sample_payments from public, anon, authenticated;
grant select on public.billing_test_restaurants, public.billing_sample_payments to service_role;

create view public.billing_restaurant_labels with (security_invoker=true) as
select r.id,r.name,r.slug,t.restaurant_id is not null as billing_test
from public.restaurants r left join public.billing_test_restaurants t on t.restaurant_id=r.id;

create view public.billing_payment_labels with (security_invoker=true) as
select p.*, (s.payment_id is not null or t.restaurant_id is not null) as billing_sample
from public.payments p
left join public.billing_sample_payments s on s.payment_id=p.id
left join public.billing_test_restaurants t on t.restaurant_id=p.restaurant_id;

create view public.billing_report_subscriptions with (security_invoker=true) as
select s.restaurant_id,s.status from public.subscriptions s
where not exists(select 1 from public.billing_test_restaurants t where t.restaurant_id=s.restaurant_id);

create view public.billing_report_invoices with (security_invoker=true) as
select i.id,i.restaurant_id,i.total,i.status from public.invoices i
where not exists(select 1 from public.billing_test_restaurants t where t.restaurant_id=i.restaurant_id);

create view public.billing_report_payments with (security_invoker=true) as
select id,restaurant_id,invoice_id,amount,received_at from public.billing_payment_labels where not billing_sample;

revoke all on public.billing_restaurant_labels, public.billing_payment_labels, public.billing_report_subscriptions,
  public.billing_report_invoices, public.billing_report_payments from public, anon, authenticated;
grant select on public.billing_restaurant_labels, public.billing_payment_labels, public.billing_report_subscriptions,
  public.billing_report_invoices, public.billing_report_payments to service_role;
notify pgrst, 'reload schema';
