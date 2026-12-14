-- Basic attendance is included through the existing staff section.
-- Preserve pricing, overrides and any higher capacity.
UPDATE public.plans
SET max_staff = 4, updated_at = now()
WHERE code = 'starter' AND currency = 'AED' AND max_staff = 3;
