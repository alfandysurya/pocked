-- Repeat for budgets: just this period, every period (as before), or every N payday periods, with an optional end.
-- Only adds nullable columns: null means "every period, never ends", so existing budgets keep their numbers.

-- A budget's last period is the one that contains ends_on; no amount is given to a period that starts after it.
-- "Just this period" stores the current period's first day.
alter table public.budgets
  add column ends_on date,
  add constraint budgets_goal_no_end check (goal_amount is null or ends_on is null);

-- Kept on the amount row, not the budget, so a change of rhythm never rewrites past periods.
-- An 'onward' row with repeat_every = N gives its amount every Nth period, counted from the one holding repeat_from.
alter table public.budget_amounts
  add column repeat_every smallint check (repeat_every between 1 and 12),
  add column repeat_from date,
  add constraint budget_amounts_repeat check (coalesce(repeat_every, 1) = 1 or (scope = 'onward' and repeat_from is not null));

alter table public.notices drop constraint notices_kind_check;
alter table public.notices add constraint notices_kind_check
  check (kind in ('move_fallback', 'removed', 'invite_at_cap', 'ended'));

-- How many periods the one starting at p_start is after the one holding p_from. Mirrors periodsBetween() in
-- src/domain/repeat.ts. Walks the real periods, so payday changes in between are counted right.
create or replace function public.periods_between(b uuid, p_from date, p_start date) returns int
language plpgsql stable security definer set search_path = public as $$
declare cur date; n int := 0;
begin
  select start_date into cur from public.period_for(b, p_from);
  while cur < p_start and n < 1200 loop
    select end_date + 1 into cur from public.period_for(b, cur);
    n := n + 1;
  end loop;
  return n;
end $$;

-- As before ('only' row wins, else the latest 'onward' one), and 0 after the budget's end or in a skipped period.
create or replace function public.amount_for(b uuid, p_start date) returns bigint
language plpgsql stable security definer set search_path = public as $$
declare a budget_amounts;
begin
  if p_start > (select ends_on from budgets where id = b) then return 0; end if;
  select * into a from budget_amounts where budget_id = b and deleted_at is null
    and scope = 'only' and period_start = p_start;
  if found then return a.amount; end if;
  select * into a from budget_amounts where budget_id = b and deleted_at is null
    and scope = 'onward' and period_start <= p_start order by period_start desc limit 1;
  if not found then return 0; end if;
  if coalesce(a.repeat_every, 1) > 1 and public.periods_between(b, a.repeat_from, p_start) % a.repeat_every <> 0 then
    return 0;
  end if;
  return a.amount;
end $$;

-- As in 0003, plus: only the owner sets when a budget ends, and any member's device may archive one that has ended
-- (close_period does it).
create or replace function public.check_budget() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  by_member boolean;
begin
  if not exists (select 1 from categories c where c.id = new.category_id
                 and c.owner_id = new.owner_id and c.type = 'budget') then
    raise exception 'category_mismatch' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and new.owner_id <> old.owner_id then
    raise exception 'owner_immutable' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then
    by_member := old.owner_id is distinct from auth.uid()
      and current_setting('role', true) in ('anon', 'authenticated');  -- not for the dashboard
    if by_member and (new.ends_on is distinct from old.ends_on
       or (new.archived_at is distinct from old.archived_at
           and not (old.archived_at is null and coalesce(old.ends_on < current_date, false)))) then
      raise exception 'owner_only' using errcode = 'P0001';
    end if;
  end if;
  if new.archived_at is null and (tg_op = 'INSERT' or old.archived_at is not null)
     and public.active_budget_count(new.owner_id) >= public.budget_cap() then
    raise exception 'budget_cap' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- As in 0004, plus the end of a budget: its last period moves what is left under the move rule or closes it, the
-- budget is archived, and the owner gets an 'ended' notice when money (or an overspend) is left behind.
-- Also reuses a withdrawn row (archive, then restore) instead of leaving that period open for good.
create or replace function public.close_period(budget_id uuid, period_start date) returns int
language plpgsql security definer set search_path = public as $$
declare
  bud budgets; p record; r bigint; n int := 0; cur date; is_last boolean; moves boolean; src record; ms bigint;
  b uuid := close_period.budget_id;
begin
  if not public.is_member(b) then raise exception 'not_member' using errcode = 'P0001'; end if;
  select * into bud from budgets where id = b for update;
  if bud.archived_at is not null then return 0; end if;
  cur := bud.first_period_start;
  loop
    select * into p from public.period_for(b, cur);
    exit when p.start_date > close_period.period_start or p.end_date >= current_date;
    if not exists (select 1 from carries c where c.budget_id = b and c.period_start = p.start_date
                   and c.deleted_at is null) then
      r := public.period_remainder(b, p.start_date);
      is_last := coalesce(p.end_date >= bud.ends_on, false);
      -- Money never moves into a budget that has already ended by then
      moves := bud.end_rule = 'move' and r > 0 and not exists (
        select 1 from budgets t where t.id = bud.move_to_budget_id
          and (select start_date from public.period_for(t.id, p.end_date + 1)) > t.ends_on);
      insert into carries (id, budget_id, period_start, kind, to_budget_id, amount, lands_on, updated_at)
      values (public.carry_id(b, p.start_date), b, p.start_date,
              case when moves then 'move' when is_last then 'close' else 'carry' end,
              case when moves then bud.move_to_budget_id when is_last then null else b end,
              r, case when is_last and not moves then null else p.end_date + 1 end, now_ms())
      on conflict (id) do update set kind = excluded.kind, to_budget_id = excluded.to_budget_id,
        amount = excluded.amount, lands_on = excluded.lands_on, deleted_at = null, updated_at = excluded.updated_at
        where carries.deleted_at is not null;
      if found then
        n := n + 1;
        if moves then
          perform public.recompute_carries(bud.move_to_budget_id,
            (select start_date from public.period_for(bud.move_to_budget_id, p.end_date + 1)));
        end if;
      end if;
      if is_last then
        ms := now_ms();
        update budgets set archived_at = now(), updated_at = ms where id = b;
        if r <> 0 and not moves then
          insert into notices (user_id, kind, budget_id, payload, updated_at)
          values (bud.owner_id, 'ended', b, jsonb_build_object('budget', bud.name, 'amount', r), ms);
        end if;
        for src in select * from budgets where move_to_budget_id = b and archived_at is null loop
          update budgets set end_rule = 'carry', move_to_budget_id = null, updated_at = ms where id = src.id;
          insert into notices (user_id, kind, budget_id, payload, updated_at)
          values (src.owner_id, 'move_fallback', src.id,
                  jsonb_build_object('archived_budget', bud.name, 'budget', src.name), ms);
        end loop;
        return n;
      end if;
    end if;
    cur := p.end_date + 1;
  end loop;
  return n;
end $$;

-- The owner's answer to an 'ended' notice: send what was left to another budget. It lands today.
create or replace function public.move_ended(budget_id uuid, to_budget_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b uuid := move_ended.budget_id; target uuid := move_ended.to_budget_id; bud budgets; c carries; ms bigint := now_ms();
begin
  select * into bud from budgets where id = b for update;
  if bud.id is null or bud.owner_id <> auth.uid() then
    raise exception 'owner_only' using errcode = 'P0001';
  end if;
  select * into c from carries where carries.budget_id = b and deleted_at is null order by period_start desc limit 1;
  if bud.archived_at is null or bud.ends_on is null or c.id is null or c.kind <> 'close' or c.amount <= 0 then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if target is null or target = b or not exists (select 1 from budgets t where t.id = target
       and t.owner_id = auth.uid() and t.archived_at is null) then
    raise exception 'invalid_move' using errcode = 'P0001';
  end if;
  update carries set kind = 'move', to_budget_id = target, lands_on = current_date, updated_at = ms where id = c.id;
  update notices set read_at = now(), updated_at = ms
    where notices.budget_id = b and kind = 'ended' and read_at is null;
  perform public.recompute_carries(target, (select start_date from public.period_for(target, current_date)));
end $$;

-- As in 0004, plus: a restored budget repeats again, so it is not archived straight away.
create or replace function public.restore_budget(budget_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b uuid := restore_budget.budget_id; ms bigint := now_ms();
begin
  if not exists (select 1 from budgets where id = b and owner_id = auth.uid()) then
    raise exception 'owner_only' using errcode = 'P0001';
  end if;
  update budgets set archived_at = null, ends_on = null, updated_at = ms where id = b and archived_at is not null;
  update carries set deleted_at = now(), updated_at = ms
    where carries.budget_id = b and kind = 'close' and deleted_at is null;
  update notices set read_at = now(), updated_at = ms
    where notices.budget_id = b and kind = 'ended' and read_at is null;
end $$;

revoke execute on function public.periods_between(uuid, date, date), public.move_ended(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.move_ended(uuid, uuid) to authenticated;
