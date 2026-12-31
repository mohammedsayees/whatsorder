-- Expected-cash passcode and mid-shift cash checks.
-- Requires 20261121150000_cash_count_denominations.sql.
--
-- 1. restaurant_cash_passcodes: one salted scrypt hash per restaurant, with a
--    wrong-try counter and lock. While a row exists, the dashboard hides
--    expected cash (and the figures it could be worked out from) until the
--    passcode is typed. Service role only: no browser role can read it.
-- 2. claim_cash_passcode_attempt: counts a try *before* the hash is handed
--    back for checking, under a row lock, so parallel guesses can't get past
--    the limit of 5. The app clears the counter when the passcode was right.
-- 3. shift_cash_checks: a manager's saved count of the drawer during a shift,
--    with the expected cash at that moment. Append-only. Not readable by
--    browser roles, because it holds expected cash.
-- 4. record_shift_cash_check: management only, open shift, count not locked.
-- 5. close_restaurant_shift_v4: with a passcode set, everyone (not only
--    staff) must lock the count before closing. Unchanged otherwise.
--
-- No existing row is changed. Nothing changes for a restaurant until it sets
-- a passcode. Apply before deploying the code that uses it.

begin;
set local lock_timeout = '5s';

-- 1) Passcode ---------------------------------------------------------------

create table if not exists public.restaurant_cash_passcodes (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  passcode_hash text not null
    check (passcode_hash ~ '^scrypt\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$'),
  failed_attempts integer not null default 0 check (failed_attempts between 0 and 10),
  locked_until timestamptz,
  set_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.restaurant_cash_passcodes enable row level security;
revoke all on table public.restaurant_cash_passcodes from public, anon, authenticated;
grant select, insert, update, delete on table public.restaurant_cash_passcodes to service_role;

comment on table public.restaurant_cash_passcodes is
  'Hashed passcode that reveals expected cash in the dashboard. Service role only.';

-- 2) Counting tries ---------------------------------------------------------

create or replace function public.claim_cash_passcode_attempt(target_restaurant_id uuid)
returns table (passcode_hash text, attempts_left integer, locked_until timestamptz)
language plpgsql
security definer
set search_path = public
as $claim_attempt$
declare
  stored public.restaurant_cash_passcodes%rowtype;
  attempts integer;
  lock_end timestamptz;
begin
  select * into stored from public.restaurant_cash_passcodes as codes
  where codes.restaurant_id = target_restaurant_id
  for update;
  if stored.restaurant_id is null then
    return;
  end if;
  if stored.locked_until > now() then
    return query select null::text, 0, stored.locked_until;
    return;
  end if;

  -- An expired lock starts a fresh set of tries.
  attempts := case when stored.locked_until is null then stored.failed_attempts else 0 end + 1;
  lock_end := case when attempts >= 5 then now() + interval '15 minutes' end;
  update public.restaurant_cash_passcodes as codes
  set failed_attempts = case when lock_end is null then attempts else 0 end,
      locked_until = lock_end
  where codes.restaurant_id = target_restaurant_id;

  return query select stored.passcode_hash, 5 - attempts, lock_end;
end;
$claim_attempt$;

revoke all on function public.claim_cash_passcode_attempt(uuid) from public, anon, authenticated;
grant execute on function public.claim_cash_passcode_attempt(uuid) to service_role;

-- 3) Cash checks ------------------------------------------------------------

create table if not exists public.shift_cash_checks (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  shift_id uuid not null,
  counted_amount numeric(10, 2) not null check (counted_amount >= 0),
  expected_amount numeric(10, 2) not null,
  difference_amount numeric(10, 2) not null,
  denominations jsonb check (denominations is null or jsonb_typeof(denominations) = 'array'),
  note text check (note is null or char_length(note) <= 300),
  recorded_by_user_id uuid not null,
  recorded_at timestamptz not null default now(),
  constraint shift_cash_checks_difference check (difference_amount = counted_amount - expected_amount),
  constraint shift_cash_checks_shift_tenant_fk
    foreign key (shift_id, restaurant_id)
    references public.restaurant_shifts(id, restaurant_id) on delete cascade
);

create index if not exists idx_shift_cash_checks_shift
  on public.shift_cash_checks(restaurant_id, shift_id, recorded_at desc);

alter table public.shift_cash_checks enable row level security;
revoke all on table public.shift_cash_checks from public, anon, authenticated, service_role;
-- Rows are written only by record_shift_cash_check, and never edited.
grant select on table public.shift_cash_checks to service_role;

comment on table public.shift_cash_checks is
  'Append-only drawer counts saved by a manager during a shift. Holds expected cash, so service role only.';

-- 4) Recording one ----------------------------------------------------------

create or replace function public.record_shift_cash_check(
  target_restaurant_id uuid,
  target_shift_id uuid,
  requested_counted_amount numeric,
  requested_note text,
  event_actor_user_id uuid,
  requested_denominations jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $record_cash_check$
declare
  actor_role text;
  shift_row public.restaurant_shifts%rowtype;
  counted numeric(10, 2);
  expected numeric(10, 2);
  cleaned jsonb;
  check_id uuid;
begin
  actor_role := public.shift_actor_role(target_restaurant_id, event_actor_user_id);
  if actor_role is null or actor_role = 'staff' then
    raise exception 'Only restaurant management can record a cash check';
  end if;

  -- Same lock as completing an order, so expected cash can't move meanwhile.
  select * into shift_row from public.restaurant_shifts
  where id = target_shift_id and restaurant_id = target_restaurant_id
  for update;
  if shift_row.id is null or shift_row.status <> 'open' then
    raise exception 'Open shift not found';
  end if;
  if shift_row.cash_count_declared_at is not null then
    raise exception 'The cash count for this shift is already locked';
  end if;
  if requested_counted_amount is null or requested_counted_amount < 0
     or requested_counted_amount > 99999999.99 then
    raise exception 'Counted cash cannot be negative';
  end if;

  counted := round(requested_counted_amount, 2);
  cleaned := public.normalize_cash_denominations(
    target_restaurant_id, requested_denominations, counted
  );
  expected := (public.calculate_restaurant_shift_summary(
    target_restaurant_id, target_shift_id
  )->>'expected_cash_amount')::numeric(10, 2);

  insert into public.shift_cash_checks (
    restaurant_id, shift_id, counted_amount, expected_amount, difference_amount,
    denominations, note, recorded_by_user_id
  ) values (
    target_restaurant_id, target_shift_id, counted, expected, counted - expected,
    cleaned, nullif(left(trim(requested_note), 300), ''), event_actor_user_id
  )
  returning id into check_id;
  return check_id;
end;
$record_cash_check$;

revoke all on function public.record_shift_cash_check(uuid, uuid, numeric, text, uuid, jsonb)
from public, anon, authenticated;
grant execute on function public.record_shift_cash_check(uuid, uuid, numeric, text, uuid, jsonb)
to service_role;

-- 5) Closing: lock the count first when a passcode is set --------------------

create or replace function public.close_restaurant_shift_v4(
  target_restaurant_id uuid,
  target_shift_id uuid,
  requested_cash_counted_amount numeric,
  requested_card_terminal_total numeric,
  requested_upi_reported_total numeric,
  requested_marketplace_sales jsonb,
  requested_closing_note text,
  event_actor_user_id uuid,
  requested_cash_denominations jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $close_shift_v4$
declare
  actor_role text;
  shift_row public.restaurant_shifts%rowtype;
  blind boolean;
  denominations jsonb;
begin
  actor_role := public.shift_actor_role(target_restaurant_id, event_actor_user_id);

  select * into shift_row from public.restaurant_shifts
  where id = target_shift_id and restaurant_id = target_restaurant_id and status = 'open'
  for update;

  if shift_row.id is not null then
    if shift_row.cash_count_declared_at is not null then
      if requested_cash_counted_amount is null
         or round(requested_cash_counted_amount, 2) <> shift_row.declared_cash_counted_amount then
        raise exception 'Close with the locked cash count';
      end if;
      -- The breakdown, if any, was locked with the count.
    else
      select coalesce(blind_cash_count, true) into blind
      from public.restaurants where id = target_restaurant_id;
      if (blind and actor_role = 'staff') or exists (
        select 1 from public.restaurant_cash_passcodes
        where restaurant_id = target_restaurant_id
      ) then
        raise exception 'Lock the cash count before closing';
      end if;

      denominations := public.normalize_cash_denominations(
        target_restaurant_id, requested_cash_denominations,
        round(coalesce(requested_cash_counted_amount, 0), 2)
      );
      -- Rolled back with the close if v3 refuses it.
      update public.restaurant_shifts set cash_count_denominations = denominations
      where id = target_shift_id and restaurant_id = target_restaurant_id;
    end if;
  end if;

  -- Unchanged close; it re-checks the shift, role, totals and notes.
  return public.close_restaurant_shift_v3(
    target_restaurant_id, target_shift_id, requested_cash_counted_amount,
    requested_card_terminal_total, requested_upi_reported_total,
    requested_marketplace_sales, requested_closing_note, event_actor_user_id
  );
end;
$close_shift_v4$;

-- 6) Self-check: no browser role can reach either table ---------------------

do $cash_passcode_security_check$
declare
  offending integer;
begin
  select count(*) into offending from pg_policies
  where schemaname = 'public'
    and tablename in ('restaurant_cash_passcodes', 'shift_cash_checks');
  if offending > 0 then
    raise exception 'Cash passcode tables must have no policies (found %)', offending;
  end if;

  select count(*) into offending from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('restaurant_cash_passcodes', 'shift_cash_checks')
    and grantee in ('anon', 'authenticated', 'PUBLIC');
  if offending > 0 then
    raise exception 'Cash passcode tables must not be granted to browser roles (found %)', offending;
  end if;

  if has_table_privilege('service_role', 'public.shift_cash_checks', 'insert')
     or has_table_privilege('service_role', 'public.shift_cash_checks', 'update')
     or has_table_privilege('service_role', 'public.shift_cash_checks', 'delete') then
    raise exception 'shift_cash_checks must be append-only';
  end if;
end
$cash_passcode_security_check$;

notify pgrst, 'reload schema';

commit;

-- Rollback: re-apply close_restaurant_shift_v4 from
-- 20261121150000_cash_count_denominations.sql, drop record_shift_cash_check and
-- claim_cash_passcode_attempt, then drop shift_cash_checks and
-- restaurant_cash_passcodes. Dropping shift_cash_checks loses saved checks.
