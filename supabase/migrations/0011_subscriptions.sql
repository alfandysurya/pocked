-- Subscriptions (S1-S3, R2, R3): an expense that repeats every N weeks, months or years. The server records each
-- charge as a normal expense on its date, once, whichever device asks first. Only adds: existing rows don't change.

create table public.subscriptions (
  id uuid primary key,
  budget_id uuid not null references public.budgets (id) on delete restrict,
  category_id uuid not null references public.categories (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  icon text check (char_length(icon) <= 40),   -- an emoji, or 'svc:<key>' for a service logo (src/ui/services.ts)
  amount bigint not null check (amount between 1 and 999999999999999),
  varies boolean not null default false,       -- the price changes: the person enters each charge, `amount` is a guess
  unit text not null check (unit in ('week', 'month', 'year')),
  every int not null check (every between 1 and 99),
  starts_on date not null,                     -- charge n falls on starts_on + n * every units
  ends_on date,                                -- no charge after this date
  charges_from date not null,                  -- no charge before this date (moves forward when it is resumed)
  paused_from date,                            -- no charge on or after this date while set
  created_by uuid not null references public.profiles (user_id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,                      -- ended by the person; past charges stay
  updated_at bigint not null, updated_by uuid, server_seq bigint not null, server_xid xid8 not null
);
create index subscriptions_budget on public.subscriptions (budget_id);
create index subscriptions_pull on public.subscriptions (server_xid, server_seq);
create trigger subscriptions_sync before insert or update on public.subscriptions
  for each row execute function public.stamp_sync();

-- The subscription an expense is a charge of, and which charge (its date in the schedule; `date` may be edited).
-- No foreign key: an offline device may push the expense before the subscription.
alter table public.transactions
  add column subscription_id uuid,
  add column charge_on date,
  add constraint transactions_charge check ((subscription_id is null) = (charge_on is null));
create index transactions_subscription on public.transactions (subscription_id) where subscription_id is not null;

create or replace function public.check_subscription() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from categories c join budgets b on b.owner_id = c.owner_id
                 where c.id = new.category_id and b.id = new.budget_id and c.type = 'expense') then
    raise exception 'category_mismatch' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and new.created_by <> old.created_by then
    raise exception 'immutable_field' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger subscriptions_check before insert or update on public.subscriptions
  for each row execute function public.check_subscription();

-- Same rules as expenses: whoever may add or edit an expense in the budget may do so with a subscription
alter table public.subscriptions enable row level security;
create policy subscriptions_read on public.subscriptions for select using (public.is_member(budget_id));
create policy subscriptions_add on public.subscriptions for insert with check (
  created_by = auth.uid() and public.can(budget_id, 'add_expense'));
create policy subscriptions_edit on public.subscriptions for update
  using ((created_by = auth.uid() and public.can(budget_id, 'add_expense')) or public.can(budget_id, 'edit_others')
         -- its budget was archived: the person who added it may still end it or move it to another budget
         or (created_by = auth.uid() and public.is_member(budget_id)))
  with check ((created_by = auth.uid() and public.can(budget_id, 'add_expense')) or public.can(budget_id, 'edit_others')
              or (created_by = auth.uid() and public.is_member(budget_id) and deleted_at is not null));

-- Date of charge n. Counted from the first one, so the 31st becomes the last day of a short month and then the 31st
-- again. Mirrors chargeDate() in src/domain/schedule.ts.
create or replace function public.charge_date(starts_on date, unit text, every int, n int) returns date
language sql immutable as $$
  select (starts_on + case unit when 'week' then make_interval(weeks => every * n)
                                when 'month' then make_interval(months => every * n)
                                else make_interval(years => every * n) end)::date
$$;

-- Same id on every device: uuidv5(namespace, subscription_id:charge date). Mirrors chargeId() in src/domain/schedule.ts.
create or replace function public.charge_id(s uuid, d date) returns uuid
language sql immutable as $$
  select extensions.uuid_generate_v5('6553930e-8f56-4a10-bc2b-1152a3c47066'::uuid, s::text || ':' || d::text)
$$;

-- Records every charge that has come due in the caller's budgets, and returns how many. Any member's device may call
-- it. A charge the person deleted stays deleted, and an edited one stays as edited. `today` is the caller's
-- calendar date; a day of slack covers time zones.
create or replace function public.record_charges(today date) returns int
language plpgsql security definer set search_path = public as $$
declare s record; d date; i int; n int := 0; c int; ms bigint := now_ms(); upto date := least(today, current_date + 1);
begin
  for s in
    select x.*, greatest(x.charges_from, b.first_period_start) as since
    from subscriptions x join budgets b on b.id = x.budget_id
    where x.deleted_at is null and not x.varies and x.starts_on <= upto
      and b.archived_at is null and public.is_member(b.id)
      -- the person who added it can still add expenses there
      and exists (select 1 from budget_members m where m.budget_id = b.id and m.user_id = x.created_by
                  and m.removed_at is null
                  and (m.role = 'owner' or coalesce((m.permissions ->> 'add_expense')::boolean, false)))
  loop
    i := 0;
    loop
      d := public.charge_date(s.starts_on, s.unit, s.every, i);
      exit when d > upto or d > s.ends_on or d >= s.paused_from or i > 5000;
      if d >= s.since then
        insert into transactions (id, budget_id, type, category_id, amount, date, note, created_by, updated_at,
                                  subscription_id, charge_on)
        values (public.charge_id(s.id, d), s.budget_id, 'expense', s.category_id, s.amount, d, s.name, s.created_by, ms,
                s.id, d)
        on conflict (id) do nothing;
        get diagnostics c = row_count;
        n := n + c;
      end if;
      i := i + 1;
    end loop;
  end loop;
  return n;
end $$;

-- A restored budget starts charging again from today; the time it was archived is not filled in
create or replace function public.resume_subscriptions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update subscriptions set charges_from = greatest(charges_from, current_date), updated_at = now_ms()
    where budget_id = new.id and deleted_at is null;
  return null;
end $$;
create trigger budgets_resume_subscriptions after update on public.budgets
  for each row when (old.archived_at is not null and new.archived_at is null)
  execute function public.resume_subscriptions();

-- Sync: same functions as 0004 with 'subscriptions' in the lists
create or replace function public.push_changes(rows jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  r jsonb; t text; rej jsonb; x jsonb; applied int := 0; rejected jsonb := '[]';
  allowed text[] := array['profiles','categories','budgets','budget_paydays',
                          'budget_amounts','subscriptions','transactions','incomes','notices'];
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    t := r ->> 'table';
    begin
      if t = 'transfer_pair' then
        rej := null;
        for x in select * from jsonb_array_elements(r -> 'rows') loop
          rej := coalesce(rej, public.push_row('transactions', x));
        end loop;
        if rej is not null then
          raise exception using errcode = 'PR001', message = rej::text;
        end if;
        set constraints public.transactions_transfer_pair immediate;
        set constraints public.transactions_transfer_pair deferred;
        applied := applied + 1;
      elsif t = any(allowed) then
        if (r -> 'row' ->> 'type') like 'transfer%' and t = 'transactions' then
          raise exception 'transfer_pair_invalid' using errcode = 'P0001';
        end if;
        rej := public.push_row(t, r -> 'row');
        if rej is null then applied := applied + 1; else rejected := rejected || rej; end if;
      else
        rejected := rejected || jsonb_build_object('table', t, 'id', null, 'reason', 'unknown_table');
      end if;
    exception
      when sqlstate 'PR001' then rejected := rejected || sqlerrm::jsonb;
      when others then
        rejected := rejected || jsonb_build_object('table', t,
          'id', coalesce(r -> 'row' ->> public.sync_key(t), r -> 'rows' -> 0 ->> 'id'),
          'reason', sqlerrm, 'server_row', null);
    end;
  end loop;
  return jsonb_build_object('applied', applied, 'rejected', rejected, 'server_ms', now_ms());
end $$;

create or replace function public.pull_changes(tbl text, since xid8 default '0',
  after_xid xid8 default null, after_seq bigint default null, lim int default 1000)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare wm xid8 := pg_snapshot_xmin(pg_current_snapshot()); out jsonb;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not tbl = any(array['profiles','categories','budgets','budget_paydays','budget_members',
      'budget_invites','budget_amounts','subscriptions','transactions','carries','incomes','notices']) then
    raise exception 'unknown_table' using errcode = 'P0001';
  end if;
  execute format(
    'select coalesce(jsonb_agg(to_jsonb(x) order by x.server_xid, x.server_seq), ''[]'')
     from (select * from %I
           where server_xid >= $1
             and ($2 is null or (server_xid, server_seq) > ($2, $3))
           order by server_xid, server_seq limit $4) x', tbl)
    into out using since, after_xid, after_seq, least(greatest(lim, 1), 1000);
  return jsonb_build_object('rows', out, 'watermark', wm::text);
end $$;

revoke all on function public.check_subscription(), public.resume_subscriptions(), public.record_charges(date),
  public.charge_date(date, text, int, int), public.charge_id(uuid, date) from public, anon;
grant execute on function public.record_charges(date) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.subscriptions;
  end if;
end $$;
