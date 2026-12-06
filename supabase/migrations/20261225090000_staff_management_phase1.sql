-- Staff management, phase 1: staff profiles, documents with expiry dates,
-- owner-only salary details and a private WhatsApp link per staff member.
--
-- Staff here are employees of one restaurant (kitchen, counter, cleaners,
-- riders). They are not dashboard users: a staff row may optionally point at
-- a restaurant_users login or a delivery_riders entry, but neither is needed.
--
-- Security model (same as the rest of the dashboard):
--   * every table carries restaurant_id with tenant-consistent foreign keys;
--   * all writes are service-role only (server actions); no authenticated or
--     anon write privileges or policies;
--   * staff profiles and documents are readable by restaurant admins, owners
--     and managers of that restaurant (not the "staff" dashboard role);
--   * salary and bank details are readable by restaurant admins and owners
--     only - not managers, not staff, not super admins;
--   * the private staff link is stored only as a SHA-256 hash, together with
--     a hash of the one phone it is locked to, in a table no JWT can read.

create table if not exists public.staff_members (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 1 and 120),
  phone text not null check (phone ~ '^[0-9]{7,15}$'),
  job_title text check (job_title is null or char_length(job_title) <= 80),
  employment_type text not null default 'full_time'
    check (employment_type in ('full_time', 'part_time')),
  joining_date date not null,
  probation_end_date date,
  status text not null default 'active'
    check (status in ('active', 'on_notice', 'left')),
  leaving_date date,
  notes text check (notes is null or char_length(notes) <= 1000),
  user_id uuid references auth.users(id) on delete set null,
  rider_id uuid,
  created_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_members_id_restaurant_unique unique (id, restaurant_id),
  constraint staff_members_restaurant_phone_unique unique (restaurant_id, phone),
  constraint staff_members_probation_after_joining check (
    probation_end_date is null or probation_end_date >= joining_date
  ),
  constraint staff_members_leaving_after_joining check (
    leaving_date is null or leaving_date >= joining_date
  ),
  constraint staff_members_left_has_leaving_date check (
    status <> 'left' or leaving_date is not null
  ),
  constraint staff_members_rider_tenant_fk
    foreign key (rider_id, restaurant_id)
    references public.delivery_riders(id, restaurant_id)
    on delete set null (rider_id)
);

create index if not exists idx_staff_members_restaurant_status
on public.staff_members(restaurant_id, status, full_name);

create table if not exists public.staff_documents (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  document_type text not null check (
    document_type in ('emirates_id', 'passport', 'visa', 'labour_card', 'health_card', 'other')
  ),
  document_label text check (document_label is null or char_length(document_label) <= 80),
  document_number text check (document_number is null or char_length(document_number) <= 60),
  issued_on date,
  expires_on date,
  note text check (note is null or char_length(note) <= 300),
  created_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_documents_expiry_after_issue check (
    issued_on is null or expires_on is null or expires_on >= issued_on
  ),
  constraint staff_documents_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

create index if not exists idx_staff_documents_staff
on public.staff_documents(restaurant_id, staff_id);

create index if not exists idx_staff_documents_expiry
on public.staff_documents(restaurant_id, expires_on)
where expires_on is not null;

create table if not exists public.staff_compensation (
  staff_id uuid primary key,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  pay_basis text not null default 'monthly'
    check (pay_basis in ('monthly', 'daily', 'hourly')),
  basic_amount numeric(12, 2) not null default 0 check (basic_amount >= 0),
  housing_allowance numeric(12, 2) not null default 0 check (housing_allowance >= 0),
  transport_allowance numeric(12, 2) not null default 0 check (transport_allowance >= 0),
  other_allowance numeric(12, 2) not null default 0 check (other_allowance >= 0),
  bank_name text check (bank_name is null or char_length(bank_name) <= 80),
  iban text check (iban is null or iban ~ '^[A-Z]{2}[0-9A-Z]{13,32}$'),
  effective_from date,
  updated_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_compensation_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

create index if not exists idx_staff_compensation_restaurant
on public.staff_compensation(restaurant_id);

create table if not exists public.staff_portal_links (
  staff_id uuid primary key,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  device_hash text check (device_hash is null or device_hash ~ '^[0-9a-f]{64}$'),
  device_bound_at timestamptz,
  last_seen_at timestamptz,
  created_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint staff_portal_links_device_pair check (
    (device_hash is null and device_bound_at is null)
    or (device_hash is not null and device_bound_at is not null)
  ),
  constraint staff_portal_links_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

create unique index if not exists staff_portal_links_token_hash
on public.staff_portal_links(token_hash);

create index if not exists idx_staff_portal_links_restaurant
on public.staff_portal_links(restaurant_id);

drop trigger if exists staff_members_set_updated_at on public.staff_members;
create trigger staff_members_set_updated_at
before update on public.staff_members
for each row execute function public.set_updated_at();

drop trigger if exists staff_documents_set_updated_at on public.staff_documents;
create trigger staff_documents_set_updated_at
before update on public.staff_documents
for each row execute function public.set_updated_at();

drop trigger if exists staff_compensation_set_updated_at on public.staff_compensation;
create trigger staff_compensation_set_updated_at
before update on public.staff_compensation
for each row execute function public.set_updated_at();

alter table public.staff_members enable row level security;
alter table public.staff_documents enable row level security;
alter table public.staff_compensation enable row level security;
alter table public.staff_portal_links enable row level security;

drop policy if exists staff_members_management_read on public.staff_members;
create policy staff_members_management_read
on public.staff_members for select to authenticated
using (
  public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager'])
  or public.is_super_admin()
);

drop policy if exists staff_documents_management_read on public.staff_documents;
create policy staff_documents_management_read
on public.staff_documents for select to authenticated
using (
  public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner', 'manager'])
  or public.is_super_admin()
);

-- Salary and bank details: the restaurant's owners only.
drop policy if exists staff_compensation_owner_read on public.staff_compensation;
create policy staff_compensation_owner_read
on public.staff_compensation for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner']));

-- staff_portal_links: deliberately no policies; service role only.

revoke all on table
  public.staff_members,
  public.staff_documents,
  public.staff_compensation,
  public.staff_portal_links
from public, anon, authenticated;

grant select on table
  public.staff_members,
  public.staff_documents,
  public.staff_compensation
to authenticated;

grant all on table
  public.staff_members,
  public.staff_documents,
  public.staff_compensation,
  public.staff_portal_links
to service_role;

comment on table public.staff_members is
  'Restaurant employees (not necessarily dashboard users). Service-role writes only.';
comment on table public.staff_documents is
  'Staff ID/visa/health-card documents with expiry dates for renewal alerts.';
comment on table public.staff_compensation is
  'Owner-only salary and bank details per staff member.';
comment on table public.staff_portal_links is
  'Hashed private WhatsApp link per staff member, locked to one phone. Service role only.';

-- Self-check: fail if any write policy for authenticated/anon or any write
-- grant to them exists on the staff tables.
do $staff_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_members', 'staff_documents', 'staff_compensation', 'staff_portal_links')
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'staff tables must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('staff_members', 'staff_documents', 'staff_compensation', 'staff_portal_links')
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'staff tables must not grant writes to anon/authenticated (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'staff_portal_links'
    and grantee in ('anon', 'authenticated', 'PUBLIC');
  if offending > 0 then
    raise exception 'staff_portal_links must not be readable by anon/authenticated';
  end if;
end
$staff_security_check$;
