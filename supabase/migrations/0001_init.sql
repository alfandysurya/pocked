-- Pockéd schema: relational tables scoped by budget_id. Amounts are whole rupiah (bigint).
-- Every synced table carries updated_at (client ms clock, last write wins), updated_by,
-- server_seq and server_xid (set by stamp_sync, used by pull_changes).

create extension if not exists citext;
create extension if not exists "uuid-ossp" with schema extensions;

create sequence public.sync_seq;

-- Stamps server_seq, server_xid and updated_by on every write; keeps the client's updated_at for LWW.
create or replace function public.stamp_sync() returns trigger
language plpgsql set search_path = public as $$
declare
  now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  new.server_seq := nextval('public.sync_seq');
  new.server_xid := pg_current_xact_id();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  -- A device clock running ahead cannot win LWW for long: cap at server time + 60 s
  new.updated_at := least(coalesce(new.updated_at, now_ms), now_ms + 60000);
  return new;
end $$;

create table public.app_settings (
  key text primary key,
  value jsonb not null
);
insert into public.app_settings values ('max_active_budgets', '10');

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email citext not null,
  display_name text,
  avatar_url text,
  default_payday_day smallint check (default_payday_day between 1 and 31),
  updated_at bigint not null, updated_by uuid, server_seq bigint not null
);

create table public.categories (
  id uuid primary key,
  owner_id uuid not null references public.profiles (user_id),
  type text not null check (type in ('budget', 'expense', 'topup')),
  name text not null check (char_length(name) between 1 and 40),
  color text, icon text,
  sort int not null default 0,
  archived_at timestamptz,
  updated_at bigint not null, updated_by uuid, server_seq bigint not null
);
-- Unique per list among active categories; an archived name can be restored (FR-3.7)
create unique index categories_active_name
  on public.categories (owner_id, type, lower(name)) where archived_at is null;
create index categories_owner on public.categories (owner_id, type);

create table public.budgets (
  id uuid primary key,
  owner_id uuid not null references public.profiles (user_id),
  category_id uuid not null references public.categories (id) on delete restrict,
  name text not null check (char_length(name) between 1 and 40),
  icon text, color text,
  first_period_start date not null,
  end_rule text not null default 'carry' check (end_rule in ('carry', 'move')),
  move_to_budget_id uuid references public.budgets (id) on delete restrict,
  archived_at timestamptz,
  updated_at bigint not null, updated_by uuid, server_seq bigint not null,
  check (end_rule = 'carry' or move_to_budget_id is not null),
  check (move_to_budget_id is distinct from id)
);
create index budgets_owner on public.budgets (owner_id);

create table public.budget_paydays (
  id uuid primary key,
  budget_id uuid not null references public.budgets (id) on delete cascade,
  effective_from date not null,           -- first payday under this rule
  payday_day smallint not null check (payday_day between 1 and 31),
  to_friday boolean not null default true,
  deleted_at timestamptz,
  updated_at bigint not null, updated_by uuid, server_seq bigint not null
);
create unique index budget_paydays_from
  on public.budget_paydays (budget_id, effective_from) where deleted_at is null;

create table public.budget_members (
  budget_id uuid not null references public.budgets (id) on delete cascade,
  user_id uuid not null references public.profiles (user_id),
  role text not null check (role in ('owner', 'member')),
  permissions jsonb not null default
    '{"add_expense":true,"add_topup":true,"export":true}',
  contribution bigint not null default 0 check (contribution >= 0),
  joined_at timestamptz not null default now(),
  removed_at timestamptz,
  updated_at bigint not null, updated_by uuid, server_seq bigint not null,
  primary key (budget_id, user_id)
);
create index budget_members_user on public.budget_members (user_id) where removed_at is null;

create table public.budget_invites (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.budgets (id) on delete cascade,
  email citext not null,
  invited_by uuid not null references public.profiles (user_id),
  permissions jsonb not null,
  contribution bigint not null default 0 check (contribution >= 0),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at bigint not null, updated_by uuid, server_seq bigint not null
);
create unique index budget_invites_pending
  on public.budget_invites (budget_id, email) where status = 'pending';
create index budget_invites_email on public.budget_invites (email) where status = 'pending';

create table public.budget_amounts (
  id uuid primary key,
  budget_id uuid not null references public.budgets (id) on delete cascade,
  period_start date not null,
  amount bigint not null check (amount between 0 and 999999999999999),
  scope text not null check (scope in ('only', 'onward')),
  deleted_at timestamptz,
  updated_at bigint not null, updated_by uuid, server_seq bigint not null
);
create unique index budget_amounts_slot
  on public.budget_amounts (budget_id, period_start, scope) where deleted_at is null;

create table public.transactions (
  id uuid primary key,
  budget_id uuid not null references public.budgets (id) on delete restrict,
  type text not null check (type in ('expense', 'topup', 'transfer_out', 'transfer_in')),
  category_id uuid references public.categories (id) on delete restrict,
  amount bigint not null check (amount between 1 and 999999999999999),
  date date not null,
  note text check (char_length(note) <= 200),
  transfer_id uuid,                        -- links a transfer_out to its transfer_in
  created_by uuid not null references public.profiles (user_id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  updated_at bigint not null, updated_by uuid, server_seq bigint not null,
  check ((type in ('expense', 'topup')) = (category_id is not null)),
  check ((type like 'transfer%') = (transfer_id is not null))
);
create index transactions_budget_date on public.transactions (budget_id, date);
create index transactions_transfer on public.transactions (transfer_id) where transfer_id is not null;

create table public.carries (
  id uuid primary key,                     -- uuidv5(budget_id:period_start): same id everywhere
  budget_id uuid not null references public.budgets (id) on delete restrict,
  period_start date not null,              -- start of the period being closed
  kind text not null check (kind in ('carry', 'move', 'close')),
  to_budget_id uuid references public.budgets (id) on delete restrict,  -- self for carry, null for close
  amount bigint not null,                  -- signed; negative = overspend carried
  lands_on date,                           -- first day of the source's next period; null for close
  deleted_at timestamptz,
  updated_at bigint not null, updated_by uuid, server_seq bigint not null,
  check ((kind = 'close') = (to_budget_id is null)),
  check ((kind = 'close') = (lands_on is null)),
  check (kind <> 'carry' or to_budget_id = budget_id),
  check (kind <> 'move' or (to_budget_id <> budget_id and amount > 0))
);
create unique index carries_period on public.carries (budget_id, period_start) where deleted_at is null;
create index carries_target on public.carries (to_budget_id, lands_on);

-- Per-user notices shown as cards on Home (FR-2.9 fallback, removal, cap)
create table public.notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  kind text not null check (kind in ('move_fallback', 'removed', 'invite_at_cap')),
  budget_id uuid references public.budgets (id) on delete cascade,
  payload jsonb not null default '{}',
  read_at timestamptz,
  updated_at bigint not null, updated_by uuid, server_seq bigint not null
);
create index notices_user on public.notices (user_id);

create table public.incomes (
  id uuid primary key,
  user_id uuid not null references public.profiles (user_id),
  period_start date not null,
  amount bigint not null check (amount between 0 and 999999999999999),
  deleted_at timestamptz,
  updated_at bigint not null, updated_by uuid, server_seq bigint not null
);
create unique index incomes_period on public.incomes (user_id, period_start) where deleted_at is null;

-- Sync triggers and pull indexes on every synced table
do $$
declare t text;
begin
  foreach t in array array['profiles','categories','budgets','budget_paydays','budget_members',
    'budget_invites','budget_amounts','transactions','carries','incomes','notices'] loop
    execute format('alter table public.%I add column server_xid xid8 not null', t);
    execute format('create trigger %I before insert or update on public.%I
      for each row execute function public.stamp_sync()', t || '_sync', t);
    execute format('create index %I on public.%I (server_xid, server_seq)', t || '_pull', t);
  end loop;
end $$;
