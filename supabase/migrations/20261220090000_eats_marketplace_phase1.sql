-- WhatsOrder Eats — Phase 1 (area directory).
--
-- An opt-in, per-area directory of restaurants that deliver themselves. It
-- only hands customers to each restaurant's existing storefront (/r/<slug>);
-- ordering, re-pricing, consent and payment stay on create_order_with_customer_v5.
--
--   * eats_areas            platform-owned launch areas (not tenant data).
--   * restaurants.*         listing state, home area, cuisine tags, pause info.
--   * eats_listing_events   append-only audit of listing status changes.
--   * get_eats_areas() / get_eats_area_listings(slug)
--                           security-definer public projections, called
--                           server-side only (service role), like
--                           get_public_restaurant. Never return WhatsApp
--                           number, address, owner, billing or customer data.
--
-- Guardrails: no new anon/authenticated write policy or grant. Listing writes
-- happen in service-role server actions scoped by the session's restaurant_id.
-- Customer data is not read or written here.

-- ── areas ────────────────────────────────────────────────────────────────────

create table if not exists public.eats_areas (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name text not null check (length(trim(name)) between 1 and 80),
  name_ar text check (name_ar is null or length(trim(name_ar)) between 1 and 80),
  city text not null check (length(trim(city)) between 1 and 80),
  city_ar text,
  country_code text not null default 'AE',
  centre_lat double precision not null check (centre_lat between -90 and 90),
  centre_lng double precision not null check (centre_lng between -180 and 180),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.eats_areas enable row level security;

revoke all on public.eats_areas from public, anon, authenticated;
grant select on public.eats_areas to authenticated;
grant all on public.eats_areas to service_role;

drop policy if exists eats_areas_read on public.eats_areas;
create policy eats_areas_read
on public.eats_areas for select to authenticated
using (true);

comment on table public.eats_areas is
  'WhatsOrder Eats launch areas. Platform data; writes are service-role only.';

-- Launch area: Al Rawda 3, Ajman. Centre = the Chai Xpress pilot location.
insert into public.eats_areas (slug, name, name_ar, city, city_ar, country_code, centre_lat, centre_lng)
values ('ajman-al-rawda-3', 'Al Rawda 3', 'الروضة 3', 'Ajman', 'عجمان', 'AE', 25.386188, 55.506188)
on conflict (slug) do nothing;

-- ── restaurant listing columns ───────────────────────────────────────────────

alter table public.restaurants
  add column if not exists marketplace_status text not null default 'off',
  add column if not exists marketplace_area_id uuid
    references public.eats_areas(id) on delete set null,
  add column if not exists cuisine_tags text[] not null default '{}',
  add column if not exists marketplace_live_since timestamptz,
  add column if not exists marketplace_paused_at timestamptz,
  add column if not exists marketplace_pause_reason text;

alter table public.restaurants
  drop constraint if exists restaurants_marketplace_status_check;
alter table public.restaurants
  add constraint restaurants_marketplace_status_check
  check (marketplace_status in ('off', 'pending', 'live', 'paused', 'hidden'));

-- Max 3 tags from a fixed list (keep in sync with src/lib/eats.ts).
alter table public.restaurants
  drop constraint if exists restaurants_cuisine_tags_check;
alter table public.restaurants
  add constraint restaurants_cuisine_tags_check
  check (
    cardinality(cuisine_tags) <= 3
    and cuisine_tags <@ array[
      'karak-tea', 'coffee', 'cafeteria', 'breakfast', 'bakery', 'sandwiches',
      'shawarma', 'grills', 'arabic', 'indian', 'pakistani', 'filipino',
      'chinese', 'burgers', 'pizza', 'seafood', 'healthy', 'juices', 'desserts'
    ]::text[]
  );

create index if not exists restaurants_marketplace_live_idx
  on public.restaurants (marketplace_status)
  where marketplace_status = 'live';

comment on column public.restaurants.marketplace_status is
  'WhatsOrder Eats listing: off | pending (opted in, checks failing) | live | paused (auto or owner) | hidden (super admin).';
comment on column public.restaurants.marketplace_live_since is
  'First time the listing went live. Starts the 3 free months of the Listing plan.';

-- ── listing audit ────────────────────────────────────────────────────────────

create table if not exists public.eats_listing_events (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  from_status text,
  to_status text not null,
  reason text check (reason is null or length(reason) <= 200),
  actor text not null check (actor in ('owner', 'system', 'super_admin')),
  created_at timestamptz not null default now()
);

create index if not exists eats_listing_events_restaurant_idx
  on public.eats_listing_events (restaurant_id, created_at desc);

alter table public.eats_listing_events enable row level security;

revoke all on public.eats_listing_events from public, anon, authenticated;
grant select on public.eats_listing_events to authenticated;
grant all on public.eats_listing_events to service_role;

drop policy if exists eats_listing_events_tenant_read on public.eats_listing_events;
create policy eats_listing_events_tenant_read
on public.eats_listing_events for select to authenticated
using (
  public.is_restaurant_member(restaurant_id)
  or public.is_super_admin()
);

comment on table public.eats_listing_events is
  'Append-only history of WhatsOrder Eats listing status changes.';

-- ── public projections (server-side only) ───────────────────────────────────

create or replace function public.get_eats_areas()
returns table (
  slug text,
  name text,
  name_ar text,
  city text,
  city_ar text,
  centre_lat double precision,
  centre_lng double precision
)
language sql
stable
security definer
set search_path = public
as $get_eats_areas$
  select area.slug, area.name, area.name_ar, area.city, area.city_ar,
         area.centre_lat, area.centre_lng
  from public.eats_areas area
  where area.is_active
  order by area.city, area.name;
$get_eats_areas$;

revoke all on function public.get_eats_areas() from public, anon, authenticated;
grant execute on function public.get_eats_areas() to service_role;

-- Live listings whose delivery radius covers the area centre. The delivery
-- and visibility conditions are re-checked here, so a stale 'live' status can
-- never show a restaurant that turned delivery off or stopped being public.
create or replace function public.get_eats_area_listings(target_area_slug text)
returns table (
  id uuid,
  slug text,
  name text,
  name_ar text,
  logo_url text,
  cover_image_url text,
  cuisine_tags text[],
  delivery_fee numeric,
  minimum_order_amount numeric,
  accepting_orders boolean,
  opening_hours_enabled boolean,
  opening_hours jsonb,
  time_zone text,
  latitude double precision,
  longitude double precision,
  distance_km numeric,
  average_rating numeric,
  rating_count integer
)
language sql
stable
security definer
set search_path = public
as $get_eats_area_listings$
  with area as (
    select centre_lat, centre_lng
    from public.eats_areas
    where slug = lower(trim(target_area_slug))
      and is_active
  ),
  candidates as (
    select
      restaurant.*,
      2 * 6371 * asin(sqrt(
        power(sin(radians(restaurant.latitude - area.centre_lat) / 2), 2)
        + cos(radians(area.centre_lat)) * cos(radians(restaurant.latitude))
          * power(sin(radians(restaurant.longitude - area.centre_lng) / 2), 2)
      )) as area_distance_km
    from public.restaurants restaurant
    cross join area
    where restaurant.marketplace_status = 'live'
      and coalesce(restaurant.is_demo, false) = false
      and restaurant.delivery_enabled = true
      and restaurant.latitude is not null
      and restaurant.longitude is not null
      and restaurant.delivery_radius_km > 0
      and public.is_public_restaurant(restaurant.id)
  )
  select
    candidate.id,
    candidate.slug,
    candidate.name,
    candidate.name_ar,
    candidate.logo_url,
    candidate.cover_image_url,
    candidate.cuisine_tags,
    candidate.delivery_fee,
    candidate.minimum_order_amount,
    candidate.accepting_orders,
    candidate.opening_hours_enabled,
    candidate.opening_hours,
    candidate.time_zone,
    candidate.latitude,
    candidate.longitude,
    round(candidate.area_distance_km::numeric, 2) as distance_km,
    feedback.average_rating,
    coalesce(feedback.rating_count, 0) as rating_count
  from candidates candidate
  left join lateral (
    select round(avg(review.rating)::numeric, 1) as average_rating,
           count(*)::integer as rating_count
    from public.customer_feedback review
    where review.restaurant_id = candidate.id
      and review.moderation_status = 'approved'
  ) feedback on candidate.public_reviews_enabled = true
  where candidate.area_distance_km <= candidate.delivery_radius_km
  order by candidate.area_distance_km, candidate.name
  limit 200;
$get_eats_area_listings$;

revoke all on function public.get_eats_area_listings(text) from public, anon, authenticated;
grant execute on function public.get_eats_area_listings(text) to service_role;

-- ── self-verification ───────────────────────────────────────────────────────

do $verify_eats_phase1$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename in ('eats_areas', 'eats_listing_events')
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  ) then
    raise exception 'Eats tables must not have browser write policies';
  end if;

  if has_table_privilege('anon', 'public.eats_areas', 'select')
    or has_table_privilege('anon', 'public.eats_listing_events', 'select') then
    raise exception 'Anon must not read Eats tables directly';
  end if;

  if has_table_privilege('authenticated', 'public.eats_areas', 'insert')
    or has_table_privilege('authenticated', 'public.eats_listing_events', 'insert') then
    raise exception 'Browser roles must not write Eats tables';
  end if;

  if has_function_privilege('anon', 'public.get_eats_area_listings(text)', 'execute')
    or has_function_privilege('authenticated', 'public.get_eats_area_listings(text)', 'execute') then
    raise exception 'Eats listings must be server-side only';
  end if;
end;
$verify_eats_phase1$;

notify pgrst, 'reload schema';
