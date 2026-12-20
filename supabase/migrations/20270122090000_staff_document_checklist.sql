-- Staff documents, phase 1 of the UAE document checklist:
--   * more document types (labour contract, food safety certificate, health
--     insurance, medical fitness, ILOE, and rider documents);
--   * staff_members.document_profile: which checklist of required documents
--     applies (food handler, rider, office, or none).
--
-- Metadata only (type, number, dates). No files are stored. Writes stay
-- service-role only through the staff server actions; the existing
-- tenant-scoped, read-only RLS on both tables is untouched.

alter table public.staff_documents
  drop constraint if exists staff_documents_document_type_check;

alter table public.staff_documents
  add constraint staff_documents_document_type_check check (
    document_type in (
      'emirates_id', 'passport', 'visa', 'labour_card', 'labour_contract',
      'health_card', 'food_safety_cert', 'health_insurance', 'medical_fitness',
      'iloe', 'driving_licence', 'vehicle_registration', 'rider_permit', 'other'
    )
  );

alter table public.staff_members
  add column if not exists document_profile text not null default 'food_handler';

alter table public.staff_members
  drop constraint if exists staff_members_document_profile_check;

alter table public.staff_members
  add constraint staff_members_document_profile_check check (
    document_profile in ('food_handler', 'rider', 'office', 'none')
  );

-- Staff already linked to a delivery rider get the rider checklist.
update public.staff_members
set document_profile = 'rider'
where rider_id is not null
  and document_profile = 'food_handler';

comment on column public.staff_members.document_profile is
  'Which required-documents checklist applies: food_handler, rider, office or none.';
