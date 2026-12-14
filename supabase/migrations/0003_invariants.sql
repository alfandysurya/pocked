-- Triggers that hold rules RLS cannot express. Each raises a coded error (errcode P0001,
-- message = code) that the client maps to a message.

create or replace function public.active_budget_count(uid uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from budget_members m join budgets b on b.id = m.budget_id
  where m.user_id = uid and m.removed_at is null and b.archived_at is null
$$;

create or replace function public.budget_cap() returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::int from app_settings where key = 'max_active_budgets'), 10)
$$;

-- A transaction's category has the matching type and belongs to the budget owner (FR-3.2, FR-3.3)
create or replace function public.check_tx_category() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.category_id is not null and not exists (
    select 1 from categories c join budgets b on b.owner_id = c.owner_id
    where c.id = new.category_id and b.id = new.budget_id and c.type = new.type
  ) then
    raise exception 'category_mismatch' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger transactions_category before insert or update on public.transactions
  for each row execute function public.check_tx_category();

-- Budget category is a 'budget' category of the owner; owner never changes; only the owner
-- archives or restores; cap of active budgets (FR-2.2)
create or replace function public.check_budget() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from categories c where c.id = new.category_id
                 and c.owner_id = new.owner_id and c.type = 'budget') then
    raise exception 'category_mismatch' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and new.owner_id <> old.owner_id then
    raise exception 'owner_immutable' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and new.archived_at is distinct from old.archived_at
     and old.owner_id is distinct from auth.uid()
     and current_setting('role', true) in ('anon', 'authenticated') then  -- not for the dashboard
    raise exception 'owner_only' using errcode = 'P0001';
  end if;
  if new.archived_at is null and (tg_op = 'INSERT' or old.archived_at is not null)
     and public.active_budget_count(new.owner_id) >= public.budget_cap() then
    raise exception 'budget_cap' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger budgets_check before insert or update on public.budgets
  for each row execute function public.check_budget();

-- Owner membership row is created with the budget
create or replace function public.add_owner_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into budget_members (budget_id, user_id, role, permissions, updated_at)
  values (new.id, new.owner_id, 'owner', '{}', new.updated_at)
  on conflict do nothing;
  return new;
end $$;
create trigger budgets_owner_member after insert on public.budgets
  for each row execute function public.add_owner_member();

-- created_by, transfer_id, the budget and the transfer/non-transfer nature of a row never change
create or replace function public.check_tx_immutable() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.created_by <> old.created_by
     or new.transfer_id is distinct from old.transfer_id
     or (new.type like 'transfer%') <> (old.type like 'transfer%')
     or (new.type like 'transfer%' and (new.budget_id <> old.budget_id or new.type <> old.type)) then
    raise exception 'immutable_field' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger transactions_immutable before update on public.transactions
  for each row execute function public.check_tx_immutable();

-- A transfer pair is one transfer_out and one transfer_in with the same transfer_id,
-- amount and date, in two different budgets. Checked at commit (or when push_changes sets
-- the constraint immediate), so both halves land in the same transaction.
create or replace function public.check_transfer_pair() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; n_out int; amounts int; dates int; budgets int; deleted int;
begin
  if new.transfer_id is null then return null; end if;
  select count(*), count(*) filter (where type = 'transfer_out'),
         count(distinct amount), count(distinct date), count(distinct budget_id),
         count(distinct deleted_at is null)
    into n, n_out, amounts, dates, budgets, deleted
    from transactions where transfer_id = new.transfer_id;
  -- deleting one half deletes both: deleted_at must match
  if n <> 2 or n_out <> 1 or amounts <> 1 or dates <> 1 or budgets <> 2 or deleted <> 1 then
    raise exception 'transfer_pair_invalid' using errcode = 'P0001';
  end if;
  return null;
end $$;
create constraint trigger transactions_transfer_pair
  after insert or update on public.transactions
  deferrable initially deferred
  for each row execute function public.check_transfer_pair();

-- A profile's email follows auth.users and is never edited by the client
create or replace function public.check_profile() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.email <> old.email and current_setting('role', true) in ('anon', 'authenticated') then
    raise exception 'immutable_field' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger profiles_check before update on public.profiles
  for each row execute function public.check_profile();

revoke execute on function public.check_tx_category(), public.check_budget(), public.add_owner_member(),
  public.check_tx_immutable(), public.check_transfer_pair(), public.check_profile(),
  public.active_budget_count(uuid)
  from public, anon, authenticated;
