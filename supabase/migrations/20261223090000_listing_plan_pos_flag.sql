-- Eats Listing plan as the first rung of WhatsOrder: same app, POS locked.
--
-- Adds the `pos` plan flag (counter order entry, shifts and cash drawer,
-- customers, Team · Jobs). The app treats a missing `pos` key as ON, so every
-- existing plan and subscription keeps the POS; only the Listing plan turns it
-- off. Upgrading a Listing restaurant to Starter unlocks it with no data moved.
--
-- Data-only: no table, column, function or policy changes. RLS is untouched.

update public.plans
set features = coalesce(features, '{}'::jsonb) || jsonb_build_object('pos', false),
    updated_at = now()
where code = 'listing';

do $verify_listing_pos$
begin
  if not exists (
    select 1 from public.plans where code = 'listing' and features -> 'pos' = 'false'::jsonb
  ) then
    raise exception 'Listing plan must have pos = false';
  end if;
  if exists (
    select 1 from public.plans where code <> 'listing' and features -> 'pos' = 'false'::jsonb
  ) then
    raise exception 'Only the Listing plan may turn the POS off';
  end if;
end;
$verify_listing_pos$;
