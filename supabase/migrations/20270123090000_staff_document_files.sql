-- Staff documents, phase 2: private scans (photos or PDFs) attached to a
-- staff document, with an access log and a retention rule.
--
-- Security model:
--   * files live in the PRIVATE "staff-documents" bucket under
--     <restaurant_id>/<staff_id>/<document_id>/<file_id>.<ext>; there are no
--     storage.objects policies for it, so only the service role can read or
--     write, and owners view a file through a short-lived signed URL that a
--     server route creates after checking their role;
--   * staff_document_files and the access log are readable by the
--     restaurant's owners/admins only (not managers, not super admins);
--   * all writes are service-role only (server actions and the retention
--     cron); no authenticated or anon write privileges or policies;
--   * scans of staff who left more than N days ago are deleted by the
--     retention cron (staff_document_files_past_retention).

alter table public.staff_documents
  drop constraint if exists staff_documents_id_restaurant_unique;
alter table public.staff_documents
  add constraint staff_documents_id_restaurant_unique unique (id, restaurant_id);

create table if not exists public.staff_document_files (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  document_id uuid not null,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/webp', 'application/pdf')),
  byte_size integer not null check (byte_size > 0 and byte_size <= 10 * 1024 * 1024),
  page_count integer not null default 1 check (page_count between 1 and 10),
  uploaded_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint staff_document_files_path_in_tenant check (
    storage_path like restaurant_id::text || '/' || staff_id::text || '/' || document_id::text || '/%'
  ),
  constraint staff_document_files_document_tenant_fk
    foreign key (document_id, restaurant_id)
    references public.staff_documents(id, restaurant_id)
    on delete cascade,
  constraint staff_document_files_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade
);

create index if not exists idx_staff_document_files_document
on public.staff_document_files(restaurant_id, document_id);

create index if not exists idx_staff_document_files_staff
on public.staff_document_files(restaurant_id, staff_id);

-- Who uploaded, viewed or deleted a scan, and when. No foreign keys to the
-- file or document so the history survives their deletion.
create table if not exists public.staff_document_file_events (
  id bigint generated always as identity primary key,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  document_id uuid not null,
  file_id uuid not null,
  action text not null check (action in ('uploaded', 'viewed', 'deleted', 'retention_deleted')),
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_staff_document_file_events_staff
on public.staff_document_file_events(restaurant_id, staff_id, created_at desc);

alter table public.staff_document_files enable row level security;
alter table public.staff_document_file_events enable row level security;

drop policy if exists staff_document_files_owner_read on public.staff_document_files;
create policy staff_document_files_owner_read
on public.staff_document_files for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner']));

drop policy if exists staff_document_file_events_owner_read on public.staff_document_file_events;
create policy staff_document_file_events_owner_read
on public.staff_document_file_events for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner']));

revoke all on table public.staff_document_files, public.staff_document_file_events
from public, anon, authenticated;
grant select on table public.staff_document_files, public.staff_document_file_events to authenticated;
grant all on table public.staff_document_files, public.staff_document_file_events to service_role;

-- Scans of staff whose last working day is more than `retention_days` ago.
create or replace function public.staff_document_files_past_retention(
  retention_days integer,
  max_rows integer
)
returns table (
  id uuid,
  restaurant_id uuid,
  staff_id uuid,
  document_id uuid,
  storage_path text
)
language sql
stable
set search_path = public
as $$
  select f.id, f.restaurant_id, f.staff_id, f.document_id, f.storage_path
  from public.staff_document_files f
  join public.staff_members m
    on m.id = f.staff_id and m.restaurant_id = f.restaurant_id
  where m.status = 'left'
    and m.leaving_date is not null
    and m.leaving_date < current_date - greatest(retention_days, 30)
  order by f.created_at
  limit least(greatest(max_rows, 1), 1000);
$$;

revoke all on function public.staff_document_files_past_retention(integer, integer)
from public, anon, authenticated;
grant execute on function public.staff_document_files_past_retention(integer, integer) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'staff-documents', 'staff-documents', false, 10 * 1024 * 1024,
  array['image/webp', 'application/pdf']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

comment on table public.staff_document_files is
  'Private scans of staff documents (private staff-documents bucket). Owner-readable; service-role writes only.';
comment on table public.staff_document_file_events is
  'Access log for staff document scans: uploaded, viewed, deleted, retention_deleted.';

-- Self-check: no write policies or write grants for JWT roles, the bucket is
-- private and no storage policy exposes it.
do $staff_document_files_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_document_files', 'staff_document_file_events')
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'staff document file tables must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('staff_document_files', 'staff_document_file_events')
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'staff document file tables must not grant writes to anon/authenticated (found %)', offending;
  end if;

  if exists (select 1 from storage.buckets where id = 'staff-documents' and public) then
    raise exception 'staff-documents bucket must remain private';
  end if;

  select count(*) into offending
  from pg_policies
  where schemaname = 'storage'
    and tablename = 'objects'
    and (coalesce(qual, '') like '%staff-documents%' or coalesce(with_check, '') like '%staff-documents%');
  if offending > 0 then
    raise exception 'staff-documents bucket must not have storage policies (found %)', offending;
  end if;
end;
$staff_document_files_security_check$;

notify pgrst, 'reload schema';
