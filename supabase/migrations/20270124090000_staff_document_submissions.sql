-- Staff documents, phase 2b: staff send a photo or PDF of their own document
-- from their private staff page; an owner reviews it and either approves it
-- (it becomes a staff document with the scan attached) or rejects it with a
-- reason (the file is deleted at once).
--
-- Security model (same as phase 2):
--   * files sit in the private "staff-documents" bucket under
--     <restaurant_id>/<staff_id>/submissions/<submission_id>.<ext>; on
--     approval the object is moved under the new document's prefix;
--   * submissions are readable by the restaurant's owners/admins only;
--   * all writes are service-role only (the staff page's server actions,
--     which check the link and the phone it is locked to, and owner actions);
--   * approval writes the document, the file row and the decision in one
--     transaction (approve_staff_document_submission);
--   * pending uploads of staff who left more than N days ago are deleted by
--     the retention cron.

create table if not exists public.staff_document_submissions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  document_type text not null check (
    document_type in (
      'emirates_id', 'passport', 'visa', 'labour_card', 'labour_contract',
      'health_card', 'food_safety_cert', 'health_insurance', 'medical_fitness',
      'iloe', 'driving_licence', 'vehicle_registration', 'rider_permit', 'other'
    )
  ),
  document_label text check (document_label is null or char_length(document_label) <= 80),
  staff_note text check (staff_note is null or char_length(staff_note) <= 200),
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/webp', 'application/pdf')),
  byte_size integer not null check (byte_size > 0 and byte_size <= 10 * 1024 * 1024),
  page_count integer not null default 1 check (page_count between 1 and 10),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  review_note text check (review_note is null or char_length(review_note) <= 200),
  reviewed_by_user_id uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  document_id uuid,
  created_at timestamptz not null default now(),
  constraint staff_document_submissions_path_in_tenant check (
    storage_path like restaurant_id::text || '/' || staff_id::text || '/submissions/%'
  ),
  constraint staff_document_submissions_other_has_label check (
    document_type <> 'other' or char_length(trim(coalesce(document_label, ''))) > 0
  ),
  constraint staff_document_submissions_decided check (
    (status = 'pending' and reviewed_at is null) or (status <> 'pending' and reviewed_at is not null)
  ),
  constraint staff_document_submissions_staff_tenant_fk
    foreign key (staff_id, restaurant_id)
    references public.staff_members(id, restaurant_id)
    on delete cascade,
  constraint staff_document_submissions_document_tenant_fk
    foreign key (document_id, restaurant_id)
    references public.staff_documents(id, restaurant_id)
    on delete set null (document_id)
);

create index if not exists idx_staff_document_submissions_pending
on public.staff_document_submissions(restaurant_id, staff_id, created_at)
where status = 'pending';

create index if not exists idx_staff_document_submissions_staff
on public.staff_document_submissions(restaurant_id, staff_id, created_at desc);

alter table public.staff_document_submissions enable row level security;

drop policy if exists staff_document_submissions_owner_read on public.staff_document_submissions;
create policy staff_document_submissions_owner_read
on public.staff_document_submissions for select to authenticated
using (public.is_restaurant_member(restaurant_id, array['restaurant_admin', 'owner']));

revoke all on table public.staff_document_submissions from public, anon, authenticated;
grant select on table public.staff_document_submissions to authenticated;
grant all on table public.staff_document_submissions to service_role;

-- ── Access log: submission events ───────────────────────────────────────────

alter table public.staff_document_file_events
  add column if not exists submission_id uuid;
alter table public.staff_document_file_events
  alter column document_id drop not null,
  alter column file_id drop not null;

alter table public.staff_document_file_events
  drop constraint if exists staff_document_file_events_action_check;
alter table public.staff_document_file_events
  add constraint staff_document_file_events_action_check check (
    action in (
      'uploaded', 'viewed', 'deleted', 'retention_deleted',
      'submitted', 'submission_viewed', 'submission_approved',
      'submission_rejected', 'submission_cancelled'
    )
  );

alter table public.staff_document_file_events
  drop constraint if exists staff_document_file_events_subject;
alter table public.staff_document_file_events
  add constraint staff_document_file_events_subject check (
    (file_id is not null and document_id is not null) or submission_id is not null
  );

-- ── Team alert for owners ───────────────────────────────────────────────────

alter table public.staff_alerts drop constraint if exists staff_alerts_kind_check;
alter table public.staff_alerts
  add constraint staff_alerts_kind_check check (kind in (
    'late',
    'no_show',
    'punch',
    'clock_request',
    'break',
    'break_overrun',
    'rider_trip',
    'leave_request',
    'advance_request',
    'feedback',
    'feedback_digest',
    'checklist_missed',
    'checklist_overdue',
    'checklist_uncovered',
    'checklist_covered',
    'leave_decided',
    'clock_request_decided',
    'advance_decided',
    'document_submitted'
  ));

-- ── Approval: document + file + decision in one transaction ─────────────────
-- The caller has already moved the object to requested_storage_path (under
-- the new document's prefix). Fails, changing nothing, unless the submission
-- is still pending and belongs to this restaurant.

create or replace function public.approve_staff_document_submission(
  target_restaurant_id uuid,
  target_submission_id uuid,
  new_document_id uuid,
  new_file_id uuid,
  requested_storage_path text,
  requested_document_type text,
  requested_document_label text,
  requested_document_number text,
  requested_issued_on date,
  requested_expires_on date,
  actor_user_id uuid
)
returns void
language plpgsql
set search_path = public
as $$
declare
  submission public.staff_document_submissions%rowtype;
begin
  select * into submission
  from public.staff_document_submissions
  where id = target_submission_id and restaurant_id = target_restaurant_id
  for update;
  if not found or submission.status <> 'pending' then
    raise exception 'submission is not pending' using errcode = 'P0002';
  end if;

  insert into public.staff_documents (
    id, restaurant_id, staff_id, document_type, document_label, document_number,
    issued_on, expires_on, created_by_user_id
  ) values (
    new_document_id, target_restaurant_id, submission.staff_id, requested_document_type,
    case when requested_document_type = 'other' then nullif(trim(requested_document_label), '') end,
    nullif(trim(requested_document_number), ''),
    requested_issued_on, requested_expires_on, actor_user_id
  );

  insert into public.staff_document_files (
    id, restaurant_id, staff_id, document_id, storage_path, mime_type, byte_size,
    page_count, uploaded_by_user_id
  ) values (
    new_file_id, target_restaurant_id, submission.staff_id, new_document_id,
    requested_storage_path, submission.mime_type, submission.byte_size,
    submission.page_count, actor_user_id
  );

  update public.staff_document_submissions
  set status = 'approved', reviewed_by_user_id = actor_user_id, reviewed_at = now(),
      document_id = new_document_id
  where id = target_submission_id and restaurant_id = target_restaurant_id;

  insert into public.staff_document_file_events (
    restaurant_id, staff_id, document_id, file_id, submission_id, action, actor_user_id
  ) values (
    target_restaurant_id, submission.staff_id, new_document_id, new_file_id,
    target_submission_id, 'submission_approved', actor_user_id
  );
end;
$$;

revoke all on function public.approve_staff_document_submission(
  uuid, uuid, uuid, uuid, text, text, text, text, date, date, uuid
) from public, anon, authenticated;
grant execute on function public.approve_staff_document_submission(
  uuid, uuid, uuid, uuid, text, text, text, text, date, date, uuid
) to service_role;

-- ── Retention: pending uploads of staff who left ────────────────────────────

create or replace function public.staff_document_submissions_past_retention(
  retention_days integer,
  max_rows integer
)
returns table (
  id uuid,
  restaurant_id uuid,
  staff_id uuid,
  storage_path text
)
language sql
stable
set search_path = public
as $$
  select s.id, s.restaurant_id, s.staff_id, s.storage_path
  from public.staff_document_submissions s
  join public.staff_members m
    on m.id = s.staff_id and m.restaurant_id = s.restaurant_id
  where s.status = 'pending'
    and m.status = 'left'
    and m.leaving_date is not null
    and m.leaving_date < current_date - greatest(retention_days, 30)
  order by s.created_at
  limit least(greatest(max_rows, 1), 1000);
$$;

revoke all on function public.staff_document_submissions_past_retention(integer, integer)
from public, anon, authenticated;
grant execute on function public.staff_document_submissions_past_retention(integer, integer) to service_role;

comment on table public.staff_document_submissions is
  'Documents staff upload from their staff page, waiting for an owner to approve or reject. Owner-readable; service-role writes only.';

-- ── Self-check ──────────────────────────────────────────────────────────────

do $staff_document_submissions_security_check$
declare
  offending integer;
begin
  select count(*) into offending
  from pg_policies
  where schemaname = 'public'
    and tablename in ('staff_document_submissions', 'staff_document_files', 'staff_document_file_events')
    and cmd <> 'SELECT';
  if offending > 0 then
    raise exception 'staff document tables must not have write policies (found %)', offending;
  end if;

  select count(*) into offending
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('staff_document_submissions', 'staff_document_files', 'staff_document_file_events')
    and grantee in ('anon', 'authenticated', 'PUBLIC')
    and privilege_type <> 'SELECT';
  if offending > 0 then
    raise exception 'staff document tables must not grant writes to anon/authenticated (found %)', offending;
  end if;

  if exists (select 1 from storage.buckets where id = 'staff-documents' and public) then
    raise exception 'staff-documents bucket must remain private';
  end if;
end;
$staff_document_submissions_security_check$;

notify pgrst, 'reload schema';
