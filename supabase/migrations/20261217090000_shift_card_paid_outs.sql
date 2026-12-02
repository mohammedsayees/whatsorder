-- Card paid-outs: a supplier paid on the shift with the business card.
--
-- They are recorded on the shift like cash paid-outs (amount + reason, voidable
-- with a reason, kept for audit) but no money leaves the drawer and nothing
-- goes through the sales card terminal. So they are stored in their own table
-- and are NOT part of calculate_restaurant_shift_summary: expected cash,
-- expected card and every reconciliation total stay exactly as before.
--
-- 1. shift_card_paid_outs: same shape as shift_cash_paid_outs (with voids),
--    tenant-consistent FK to the shift, read-only RLS for members (managers
--    all, staff open or own shift), writes through service-role RPCs only.
-- 2. add_shift_card_paid_out / void_shift_card_paid_out: open shift only, by
--    the shift opener or management (same rule as cash paid-outs). They do not
--    change any close total, so there is no closed-shift correction path.
-- 3. Report versions itemize them as snapshot.card_paid_outs. The itemizing
--    trigger is re-declared: unchanged for the existing lists, plus the card
--    list. shift_report_itemized_entries itself is not changed.

begin;
set local lock_timeout = '5s';

create table if not exists public.shift_card_paid_outs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  shift_id uuid not null,
  amount numeric(10, 2) not null check (amount > 0),
  reason text not null check (char_length(trim(reason)) between 1 and 300),
  recorded_by_user_id uuid not null,
  recorded_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by_user_id uuid,
  void_reason text check (
    void_reason is null or char_length(trim(void_reason)) between 1 and 300
  ),
  constraint shift_card_paid_outs_shift_tenant_fkey
    foreign key (shift_id, restaurant_id)
    references public.restaurant_shifts(id, restaurant_id)
    on delete restrict,
  constraint shift_card_paid_outs_void_check check (
    (voided_at is null and voided_by_user_id is null and void_reason is null)
    or
    (voided_at is not null and voided_by_user_id is not null and void_reason is not null)
  )
);

create index if not exists idx_shift_card_paid_outs_shift_recorded
on public.shift_card_paid_outs(restaurant_id, shift_id, recorded_at);

alter table public.shift_card_paid_outs enable row level security;

revoke all on table public.shift_card_paid_outs from public, anon, authenticated;
grant select on table public.shift_card_paid_outs to authenticated;
grant all on table public.shift_card_paid_outs to service_role;

drop policy if exists "Read shift card paid outs (managers all, staff open or own)"
on public.shift_card_paid_outs;
create policy "Read shift card paid outs (managers all, staff open or own)"
on public.shift_card_paid_outs for select
to authenticated
using (
  public.is_restaurant_member(
    restaurant_id,
    array['restaurant_admin', 'owner', 'manager']
  )
  or (
    public.is_restaurant_member(restaurant_id, array['staff'])
    and exists (
      select 1
      from public.restaurant_shifts shift
      where shift.id = shift_card_paid_outs.shift_id
        and shift.restaurant_id = shift_card_paid_outs.restaurant_id
        and (
          shift.status = 'open'
          or shift.opened_by_user_id = (select auth.uid())
        )
    )
  )
);

create or replace function public.add_shift_card_paid_out(
  target_restaurant_id uuid,
  target_shift_id uuid,
  requested_amount numeric,
  requested_reason text,
  event_actor_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $add_card_paid_out$
declare
  actor_role text;
  shift_opener uuid;
  paid_out_id uuid;
begin
  actor_role := public.shift_actor_role(target_restaurant_id, event_actor_user_id);

  select opened_by_user_id into shift_opener
  from public.restaurant_shifts
  where id = target_shift_id and restaurant_id = target_restaurant_id and status = 'open'
  for update;
  if not found then raise exception 'Open shift not found'; end if;

  if actor_role is null or (actor_role = 'staff' and shift_opener <> event_actor_user_id) then
    raise exception 'Only the shift opener or restaurant management can add a paid-out';
  end if;
  if requested_amount is null or requested_amount <= 0 then
    raise exception 'Paid-out amount must be greater than zero';
  end if;
  if nullif(trim(requested_reason), '') is null
     or char_length(trim(requested_reason)) > 300 then
    raise exception 'A paid-out reason is required and must be 300 characters or fewer';
  end if;

  insert into public.shift_card_paid_outs (
    restaurant_id, shift_id, amount, reason, recorded_by_user_id
  ) values (
    target_restaurant_id, target_shift_id, round(requested_amount, 2),
    trim(requested_reason), event_actor_user_id
  ) returning id into paid_out_id;
  return paid_out_id;
end;
$add_card_paid_out$;

create or replace function public.void_shift_card_paid_out(
  target_restaurant_id uuid,
  target_paid_out_id uuid,
  requested_reason text,
  event_actor_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $void_card_paid_out$
declare
  actor_role text;
  paid_out_shift_id uuid;
  shift_row public.restaurant_shifts%rowtype;
  reason_text text := trim(coalesce(requested_reason, ''));
begin
  actor_role := public.shift_actor_role(target_restaurant_id, event_actor_user_id);
  if reason_text = '' or char_length(reason_text) > 300 then
    raise exception 'A void reason is required';
  end if;

  select shift_id into paid_out_shift_id from public.shift_card_paid_outs
  where id = target_paid_out_id and restaurant_id = target_restaurant_id;
  if paid_out_shift_id is null then raise exception 'Paid-out not found'; end if;

  -- Shift row first (same lock order as close), then the paid-out.
  select * into shift_row from public.restaurant_shifts
  where id = paid_out_shift_id and restaurant_id = target_restaurant_id
  for update;
  if shift_row.status is distinct from 'open' then
    raise exception 'Card paid-outs can be voided only while the shift is open';
  end if;
  if actor_role is null or (actor_role = 'staff' and shift_row.opened_by_user_id <> event_actor_user_id) then
    raise exception 'Only the shift opener or restaurant management can void a paid-out';
  end if;

  update public.shift_card_paid_outs set
    voided_at = now(), voided_by_user_id = event_actor_user_id, void_reason = reason_text
  where id = target_paid_out_id and restaurant_id = target_restaurant_id and voided_at is null;
  if not found then raise exception 'Paid-out not found or already voided'; end if;
end;
$void_card_paid_out$;

revoke all on function public.add_shift_card_paid_out(uuid, uuid, numeric, text, uuid)
from public, anon, authenticated;
grant execute on function public.add_shift_card_paid_out(uuid, uuid, numeric, text, uuid)
to service_role;
revoke all on function public.void_shift_card_paid_out(uuid, uuid, text, uuid)
from public, anon, authenticated;
grant execute on function public.void_shift_card_paid_out(uuid, uuid, text, uuid)
to service_role;

create or replace function public.shift_report_card_paid_outs(
  target_restaurant_id uuid,
  target_shift_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $card_paid_out_entries$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', paid_out.id,
      'amount', paid_out.amount,
      'reason', paid_out.reason,
      'recorded_at', paid_out.recorded_at,
      'voided_at', paid_out.voided_at,
      'void_reason', paid_out.void_reason
    ) order by paid_out.recorded_at, paid_out.id)
    from (
      select * from public.shift_card_paid_outs
      where restaurant_id = target_restaurant_id and shift_id = target_shift_id
      order by recorded_at, id
      limit 300
    ) paid_out
  ), '[]'::jsonb);
$card_paid_out_entries$;

revoke all on function public.shift_report_card_paid_outs(uuid, uuid)
from public, anon, authenticated;

-- Same as 20261122120000_opening_cash_carry_forward.sql, plus card_paid_outs.
create or replace function public.add_shift_report_itemized_entries()
returns trigger
language plpgsql
security definer
set search_path = public
as $add_itemized_entries$
begin
  -- A new version records the entries as they are now; an update in the same
  -- transaction keeps lists it already has.
  if tg_op = 'INSERT'
     or not (new.snapshot ? 'paid_outs')
     or not (new.snapshot ? 'other_income_entries')
     or not (new.snapshot ? 'credit_sales')
     or not (new.snapshot ? 'opening_check') then
    new.snapshot := (new.snapshot - 'paid_outs' - 'other_income_entries' - 'credit_sales' - 'opening_check')
      || public.shift_report_itemized_entries(new.restaurant_id, new.shift_id);
  end if;
  if tg_op = 'INSERT' or not (new.snapshot ? 'card_paid_outs') then
    new.snapshot := (new.snapshot - 'card_paid_outs')
      || jsonb_build_object(
        'card_paid_outs',
        public.shift_report_card_paid_outs(new.restaurant_id, new.shift_id)
      );
  end if;
  return new;
end;
$add_itemized_entries$;

revoke all on function public.add_shift_report_itemized_entries()
from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;

-- Rollback: re-apply add_shift_report_itemized_entries from
-- 20261122120000_opening_cash_carry_forward.sql; then drop functions
-- shift_report_card_paid_outs, add_shift_card_paid_out, void_shift_card_paid_out
-- and table shift_card_paid_outs (export it first if it holds entries).
