-- Row level security, period maths, carries and the RPCs.
-- Reads need active membership of the row's budget; writes need the matching privilege on an
-- unarchived budget. Membership, invites and carries change only through security-definer RPCs.

---------------------------------------------------------------------------------------------
-- Helpers
---------------------------------------------------------------------------------------------

create or replace function public.now_ms() returns bigint
language sql volatile as $$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;

create or replace function public.is_member(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from budget_members
                 where budget_id = b and user_id = auth.uid() and removed_at is null)
$$;

create or replace function public.is_owner(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from budgets where id = b and owner_id = auth.uid())
$$;

-- False on archived budgets, so their records are read-only (FR-2.14)
create or replace function public.can(b uuid, perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from budget_members m join budgets bu on bu.id = m.budget_id
    where m.budget_id = b and m.user_id = auth.uid() and m.removed_at is null
      and bu.archived_at is null
      and (m.role = 'owner' or coalesce((m.permissions ->> perm)::boolean, false)))
$$;

-- Someone whose name the caller may see: a current or former co-member of any budget
create or replace function public.shares_budget(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from budget_members a join budget_members o using (budget_id)
                 where a.user_id = auth.uid() and a.removed_at is null and o.user_id = other)
$$;

-- Categories of an owner who shares at least one budget with the caller
create or replace function public.sees_lists_of(owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select owner = auth.uid() or exists (
    select 1 from budgets b where b.owner_id = owner and public.is_member(b.id))
$$;

create or replace function public.manages_lists_of(owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select owner = auth.uid() or exists (
    select 1 from budgets b where b.owner_id = owner and public.can(b.id, 'manage_categories'))
$$;

-- Security definer so the budgets policy can look at another budget without recursing
create or replace function public.is_active_budget_of(b uuid, owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from budgets where id = b and owner_id = owner and archived_at is null)
$$;

create or replace function public.tx_perm(t text) returns text language sql immutable as $$
  select case t when 'expense'      then 'add_expense'
                when 'topup'        then 'add_topup'
                when 'transfer_out' then 'move_money'
                when 'transfer_in'  then 'add_topup' end
$$;

create or replace function public.privilege_keys() returns text[] language sql immutable as $$
  select array['settings','add_expense','add_topup','move_money','edit_others',
               'manage_categories','export','invite']
$$;

---------------------------------------------------------------------------------------------
-- Policies
---------------------------------------------------------------------------------------------

alter table public.app_settings   enable row level security;
alter table public.profiles       enable row level security;
alter table public.categories     enable row level security;
alter table public.budgets        enable row level security;
alter table public.budget_paydays enable row level security;
alter table public.budget_members enable row level security;
alter table public.budget_invites enable row level security;
alter table public.budget_amounts enable row level security;
alter table public.transactions   enable row level security;
alter table public.carries        enable row level security;
alter table public.notices        enable row level security;
alter table public.incomes        enable row level security;

create policy settings_read on public.app_settings for select to authenticated using (true);

create policy profiles_read on public.profiles for select
  using (user_id = auth.uid() or public.shares_budget(user_id));
create policy profiles_write on public.profiles for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy categories_read on public.categories for select using (public.sees_lists_of(owner_id));
create policy categories_add on public.categories for insert with check (public.manages_lists_of(owner_id));
create policy categories_edit on public.categories for update
  using (public.manages_lists_of(owner_id)) with check (public.manages_lists_of(owner_id));
-- Members may edit only expense and top-up lists of the owner; budget lists stay the owner's
create policy categories_budget_list on public.categories as restrictive for all
  using (type <> 'budget' or owner_id = auth.uid() or public.sees_lists_of(owner_id))
  with check (type <> 'budget' or owner_id = auth.uid());

create policy budgets_read on public.budgets for select using (public.is_member(id));
create policy budgets_add on public.budgets for insert with check (owner_id = auth.uid());
create policy budgets_edit on public.budgets for update
  using (public.is_owner(id) or public.can(id, 'settings'))
  with check (public.is_owner(id) or public.can(id, 'settings'));
-- Move target must be another active budget the same owner owns (FR-2.6)
create policy budgets_move_target on public.budgets as restrictive for all
  using (true)
  with check (move_to_budget_id is null or public.is_active_budget_of(move_to_budget_id, owner_id));

create policy paydays_read on public.budget_paydays for select using (public.is_member(budget_id));
create policy paydays_write on public.budget_paydays for all
  using (public.can(budget_id, 'settings')) with check (public.can(budget_id, 'settings'));

-- Own row stays readable after removal, so the device learns it was removed
create policy members_read on public.budget_members for select
  using (user_id = auth.uid() or public.is_member(budget_id));
-- No insert/update/delete policies: RPCs only

create policy invites_read on public.budget_invites for select
  using (public.is_owner(budget_id) or public.can(budget_id, 'invite')
         or email = (auth.jwt() ->> 'email')::citext);

create policy amounts_read on public.budget_amounts for select using (public.is_member(budget_id));
create policy amounts_write on public.budget_amounts for all
  using (public.can(budget_id, 'settings')) with check (public.can(budget_id, 'settings'));

create policy tx_read on public.transactions for select using (public.is_member(budget_id));
create policy tx_add on public.transactions for insert with check (
  created_by = auth.uid() and public.can(budget_id, public.tx_perm(type)));
create policy tx_edit on public.transactions for update
  using ((created_by = auth.uid() and public.can(budget_id, public.tx_perm(type)))
         or public.can(budget_id, 'edit_others'))
  with check ((created_by = auth.uid() and public.can(budget_id, public.tx_perm(type)))
              or public.can(budget_id, 'edit_others'));
-- No delete policy: deletes are soft (deleted_at)

create policy carries_read on public.carries for select
  using (public.is_member(budget_id) or public.is_member(to_budget_id));
-- No write policies: close_period(), set_carry_rule(), archive_budget() and
-- recompute_carries() write carries, so amounts always come from the server

create policy notices_own on public.notices for select using (user_id = auth.uid());
create policy notices_read_mark on public.notices for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy incomes_own on public.incomes for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

---------------------------------------------------------------------------------------------
-- Period maths (mirrors src/domain/period.ts; the same fixture runs against both)
---------------------------------------------------------------------------------------------

-- Payday in a month: day clamped to the month's last day, then back to Friday on a weekend.
create or replace function public.payday_in(y int, m int, day int, to_friday boolean) returns date
language sql immutable as $$
  with d as (
    select make_date(y, m, least(day, extract(day from
      (make_date(y, m, 1) + interval '1 month - 1 day'))::int)) as d)
  select case when to_friday and extract(isodow from d) = 6 then d - 1
              when to_friday and extract(isodow from d) = 7 then d - 2
              else d end
  from d
$$;

-- Paydays of a budget around date d. Rule i governs paydays in [effective_from_i,
-- effective_from_i+1); the first rule also covers everything before it. A payday edit stores
-- effective_from = the day after the edit, so the current period stretches (or shrinks) to the
-- first payday under the new rule, and past periods keep their bounds.
create or replace function public.paydays_around(b uuid, d date) returns setof date
language sql stable security definer set search_path = public as $$
  with r as (
    select payday_day, to_friday,
           case when row_number() over (order by effective_from) = 1 then '-infinity'::date
                else effective_from end as lo,
           coalesce(lead(effective_from) over (order by effective_from), 'infinity'::date) as hi
    from budget_paydays where budget_id = b and deleted_at is null),
  m as (
    select (date_trunc('month', d) + make_interval(months => k))::date as t
    from generate_series(-3, 3) k),
  p as (
    select public.payday_in(extract(year from m.t)::int, extract(month from m.t)::int,
                            r.payday_day, r.to_friday) as p, r.lo, r.hi
    from r, m)
  select distinct p.p from p where p.p >= p.lo and p.p < p.hi
$$;

-- The period containing d: [last payday <= d, next payday - 1]
create or replace function public.period_for(b uuid, d date)
returns table (start_date date, end_date date)
language sql stable security definer set search_path = public as $$
  with p as (select * from public.paydays_around(b, d) as p)
  select (select max(p) from p where p <= d), (select min(p) from p where p > d) - 1
$$;

-- Amount of a budget for the period starting p_start ('only' row wins, else latest 'onward')
create or replace function public.amount_for(b uuid, p_start date) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select amount from budget_amounts where budget_id = b and deleted_at is null
       and scope = 'only' and period_start = p_start),
    (select amount from budget_amounts where budget_id = b and deleted_at is null
       and scope = 'onward' and period_start <= p_start order by period_start desc limit 1),
    0)
$$;

-- remainder = amount + carried in + top-ups + transfers in - expenses - transfers out
create or replace function public.period_remainder(b uuid, p_start date) returns bigint
language sql stable security definer set search_path = public as $$
  with p as (select * from public.period_for(b, p_start))
  select public.amount_for(b, p.start_date)
       + coalesce((select sum(c.amount) from carries c
                   where c.to_budget_id = b and c.deleted_at is null
                     and c.lands_on between p.start_date and p.end_date), 0)
       + coalesce((select sum(case when t.type in ('topup', 'transfer_in') then t.amount
                                   else -t.amount end)
                   from transactions t
                   where t.budget_id = b and t.deleted_at is null
                     and t.date between p.start_date and p.end_date), 0)
  from p
$$;

-- Same id on every device: uuidv5(namespace, budget_id:period_start). Mirrors src/domain/carry.ts.
create or replace function public.carry_id(b uuid, p_start date) returns uuid
language sql immutable as $$
  select extensions.uuid_generate_v5('6553930e-8f56-4a10-bc2b-1152a3c47066'::uuid,
                                     b::text || ':' || p_start::text)
$$;

-- Re-derives every carries row of budget b from the period starting at p_start onward, in
-- order, then follows moves into their targets.
create or replace function public.recompute_carries(b uuid, p_start date) returns void
language plpgsql security definer set search_path = public as $$
declare c record; r bigint;
begin
  for c in select * from carries
           where budget_id = b and period_start >= p_start and deleted_at is null
           order by period_start loop
    if c.kind = 'close' then
      continue;                                    -- frozen at archive time
    end if;
    r := public.period_remainder(b, c.period_start);
    if c.kind = 'move' and r <= 0 then             -- overspend always stays (FR-2.7)
      update carries set kind = 'carry', to_budget_id = b, amount = r, updated_at = now_ms()
        where id = c.id;
      perform public.recompute_carries(c.to_budget_id,
                                       (select start_date from public.period_for(c.to_budget_id, c.lands_on)));
    elsif c.amount is distinct from r then
      update carries set amount = r, updated_at = now_ms() where id = c.id;
      if c.kind = 'move' then
        perform public.recompute_carries(c.to_budget_id,
                                         (select start_date from public.period_for(c.to_budget_id, c.lands_on)));
      end if;
    end if;
  end loop;
end $$;

-- An edit dated in a closed period updates every later carry, including move targets the
-- editor cannot see.
create or replace function public.recompute_on_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare d date;
begin
  -- transactions are dated; budget_amounts start a period
  d := coalesce(to_jsonb(new) ->> 'date', to_jsonb(new) ->> 'period_start')::date;
  if tg_op = 'UPDATE' then
    d := least(d, coalesce(to_jsonb(old) ->> 'date', to_jsonb(old) ->> 'period_start')::date);
  end if;
  if exists (select 1 from carries where budget_id = new.budget_id and deleted_at is null
             and period_start >= (select start_date from public.period_for(new.budget_id, d))) then
    perform public.recompute_carries(new.budget_id,
                                     (select start_date from public.period_for(new.budget_id, d)));
  end if;
  return null;
end $$;
create trigger transactions_recompute after insert or update on public.transactions
  for each row execute function public.recompute_on_change();
create trigger budget_amounts_recompute after insert or update on public.budget_amounts
  for each row execute function public.recompute_on_change();

---------------------------------------------------------------------------------------------
-- Carries RPCs
---------------------------------------------------------------------------------------------

-- Closes every ended period of b up to and including the one starting p_start that has no
-- carries row yet, in order, using the budget's current end rule. Any member may call it;
-- on conflict do nothing, so every device can.
create or replace function public.close_period(budget_id uuid, period_start date) returns int
language plpgsql security definer set search_path = public as $$
declare
  bud budgets; p record; r bigint; n int := 0; cur date;
  b uuid := close_period.budget_id;
begin
  if not public.is_member(b) then raise exception 'not_member' using errcode = 'P0001'; end if;
  select * into bud from budgets where id = b;
  if bud.archived_at is not null then return 0; end if;
  cur := bud.first_period_start;
  loop
    select * into p from public.period_for(b, cur);
    exit when p.start_date > close_period.period_start or p.end_date >= current_date;
    if not exists (select 1 from carries c where c.budget_id = b and c.period_start = p.start_date
                   and c.deleted_at is null) then
      r := public.period_remainder(b, p.start_date);
      insert into carries (id, budget_id, period_start, kind, to_budget_id, amount, lands_on, updated_at)
      values (public.carry_id(b, p.start_date), b, p.start_date,
              case when bud.end_rule = 'move' and r > 0 then 'move' else 'carry' end,
              case when bud.end_rule = 'move' and r > 0 then bud.move_to_budget_id else b end,
              r, p.end_date + 1, now_ms())
      on conflict do nothing;
      if found then
        n := n + 1;
        if bud.end_rule = 'move' and r > 0 then
          perform public.recompute_carries(bud.move_to_budget_id,
            (select start_date from public.period_for(bud.move_to_budget_id, p.end_date + 1)));
        end if;
      end if;
    end if;
    cur := p.end_date + 1;
  end loop;
  return n;
end $$;

-- Undo a move or move a positive carry instead (FR-2.6). Only the latest entry, while the
-- period it landed in is still open.
create or replace function public.set_carry_rule(carry_id uuid, kind text, to_budget_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare c carries; target uuid; landing record;
begin
  select * into c from carries where id = set_carry_rule.carry_id and deleted_at is null;
  if c.id is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  if not public.can(c.budget_id, 'settings') then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if c.kind = 'close' or exists (select 1 from carries x where x.budget_id = c.budget_id
       and x.deleted_at is null and x.period_start > c.period_start) then
    raise exception 'carry_locked' using errcode = 'P0001';
  end if;
  select * into landing from public.period_for(c.budget_id, c.lands_on);
  if landing.end_date < current_date then
    raise exception 'carry_locked' using errcode = 'P0001';
  end if;

  if set_carry_rule.kind = 'carry' then
    target := c.budget_id;
  elsif set_carry_rule.kind = 'move' then
    target := set_carry_rule.to_budget_id;
    if c.amount <= 0 or target is null or target = c.budget_id or not exists (
         select 1 from budgets t join budgets s on s.owner_id = t.owner_id
         where t.id = target and s.id = c.budget_id and t.archived_at is null) then
      raise exception 'invalid_move' using errcode = 'P0001';
    end if;
  else
    raise exception 'invalid_kind' using errcode = 'P0001';
  end if;

  update carries set kind = set_carry_rule.kind, to_budget_id = target, updated_at = now_ms()
    where id = c.id;
  if c.kind = 'move' and c.to_budget_id <> target then
    perform public.recompute_carries(c.to_budget_id,
      (select start_date from public.period_for(c.to_budget_id, c.lands_on)));
  end if;
  if target <> c.budget_id then
    perform public.recompute_carries(target,
      (select start_date from public.period_for(target, c.lands_on)));
  end if;
  perform public.recompute_carries(c.budget_id, c.period_start);
end $$;

-- Archive (FR-2.12, FR-2.15): close earlier periods, then move the current remainder to
-- another budget as a transfer pair, or close it; switch budgets that moved into this one to
-- carry and tell their owners (FR-2.9).
create or replace function public.archive_budget(budget_id uuid, remainder_to uuid default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  b uuid := archive_budget.budget_id; bud budgets; p record; r bigint; tid uuid; ms bigint := now_ms();
  src record;
begin
  select * into bud from budgets where id = b;
  if bud.id is null or bud.owner_id <> auth.uid() then
    raise exception 'owner_only' using errcode = 'P0001';
  end if;
  if bud.archived_at is not null then return; end if;
  select * into p from public.period_for(b, current_date);
  perform public.close_period(b, (select start_date from public.period_for(b, p.start_date - 1)));
  r := public.period_remainder(b, p.start_date);

  if remainder_to is not null and r > 0 then
    if remainder_to = b or not exists (select 1 from budgets t where t.id = remainder_to
         and t.owner_id = auth.uid() and t.archived_at is null) then
      raise exception 'invalid_move' using errcode = 'P0001';
    end if;
    tid := gen_random_uuid();
    insert into transactions (id, budget_id, type, amount, date, note, transfer_id, created_by, updated_at)
    values (gen_random_uuid(), b, 'transfer_out', r, current_date, 'Archived: remainder moved', tid, auth.uid(), ms),
           (gen_random_uuid(), remainder_to, 'transfer_in', r, current_date, 'From ' || bud.name, tid, auth.uid(), ms);
    r := 0;
  end if;

  insert into carries (id, budget_id, period_start, kind, to_budget_id, amount, lands_on, updated_at)
  values (public.carry_id(b, p.start_date), b, p.start_date, 'close', null, r, null, ms)
  on conflict (id) do update set kind = 'close', to_budget_id = null, lands_on = null,
    amount = excluded.amount, deleted_at = null, updated_at = excluded.updated_at;

  update budgets set archived_at = now(), updated_at = ms where id = b;

  for src in select * from budgets where move_to_budget_id = b and archived_at is null loop
    update budgets set end_rule = 'carry', move_to_budget_id = null, updated_at = ms where id = src.id;
    insert into notices (user_id, kind, budget_id, payload, updated_at)
    values (src.owner_id, 'move_fallback', src.id,
            jsonb_build_object('archived_budget', bud.name, 'budget', src.name), ms);
  end loop;
end $$;

-- Restore (FR-2.16): cap enforced by the budgets trigger; the close entry is withdrawn.
create or replace function public.restore_budget(budget_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b uuid := restore_budget.budget_id; ms bigint := now_ms();
begin
  if not exists (select 1 from budgets where id = b and owner_id = auth.uid()) then
    raise exception 'owner_only' using errcode = 'P0001';
  end if;
  update budgets set archived_at = null, updated_at = ms where id = b and archived_at is not null;
  update carries set deleted_at = now(), updated_at = ms
    where carries.budget_id = b and kind = 'close' and deleted_at is null;
end $$;

---------------------------------------------------------------------------------------------
-- Membership RPCs
---------------------------------------------------------------------------------------------

-- Removes an invite-added allowlist entry once nobody needs it. Hand-added entries stay.
create or replace function public.drop_unused_allowlist(e citext) returns void
language sql security definer set search_path = public as $$
  delete from allowed_emails a
  where a.email = e and a.source = 'invite'
    and not exists (select 1 from budget_invites i where i.email = e and i.status = 'pending')
    and not exists (select 1 from profiles p join budget_members m on m.user_id = p.user_id
                    where p.email = e and m.removed_at is null)
$$;

create or replace function public.check_permissions(perms jsonb) returns jsonb
language plpgsql immutable as $$
declare k text;
begin
  if jsonb_typeof(perms) <> 'object' then raise exception 'invalid_permissions' using errcode = 'P0001'; end if;
  for k in select jsonb_object_keys(perms) loop
    if not k = any(public.privilege_keys()) or jsonb_typeof(perms -> k) <> 'boolean' then
      raise exception 'invalid_permissions' using errcode = 'P0001';
    end if;
  end loop;
  return perms;
end $$;

create or replace function public.invite_member(budget_id uuid, email text, permissions jsonb,
                                                contribution bigint default 0) returns uuid
language plpgsql security definer set search_path = public as $$
declare b uuid := invite_member.budget_id; e citext := lower(trim(email)); new_id uuid; k text;
begin
  perform public.check_permissions(permissions);
  if not (public.is_owner(b) or public.can(b, 'invite')) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if (select archived_at from budgets where budgets.id = b) is not null then
    raise exception 'archived' using errcode = 'P0001';
  end if;
  -- A member who invites cannot hand out privileges they do not have
  if not public.is_owner(b) then
    for k in select key from jsonb_each(permissions) where value = 'true'::jsonb loop
      if not public.can(b, k) then raise exception 'not_allowed' using errcode = 'P0001'; end if;
    end loop;
  end if;
  if e !~ '^[^@\s]+@[^@\s]+$' then raise exception 'invalid_email' using errcode = 'P0001'; end if;
  if exists (select 1 from budget_members m join profiles p on p.user_id = m.user_id
             where m.budget_id = b and p.email = e and m.removed_at is null) then
    raise exception 'already_member' using errcode = 'P0001';
  end if;
  insert into budget_invites (budget_id, email, invited_by, permissions, contribution, updated_at)
  values (b, e, auth.uid(), permissions, greatest(coalesce(contribution, 0), 0), now_ms())
  returning budget_invites.id into new_id;
  insert into allowed_emails (email, source) values (e, 'invite') on conflict do nothing;
  return new_id;
end $$;

create or replace function public.revoke_invite(invite_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare i budget_invites;
begin
  select * into i from budget_invites where id = invite_id and status = 'pending';
  if i.id is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  if not (public.is_owner(i.budget_id) or i.invited_by = auth.uid()) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  update budget_invites set status = 'revoked', updated_at = now_ms() where id = i.id;
  perform public.drop_unused_allowlist(i.email);
end $$;

-- Turns pending invites for the caller's email into memberships. Invites that would pass the
-- cap stay pending and leave an invite_at_cap notice.
create or replace function public.accept_invites() returns setof uuid
language plpgsql security definer set search_path = public as $$
declare i budget_invites; e citext; ms bigint := now_ms();
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select email into e from profiles where user_id = auth.uid();
  for i in select * from budget_invites where email = e and status = 'pending' order by created_at loop
    if (select archived_at from budgets where id = i.budget_id) is not null then
      continue;
    end if;
    if public.active_budget_count(auth.uid()) >= public.budget_cap() then
      if not exists (select 1 from notices where user_id = auth.uid() and kind = 'invite_at_cap'
                     and budget_id = i.budget_id and read_at is null) then
        insert into notices (user_id, kind, budget_id, payload, updated_at)
        values (auth.uid(), 'invite_at_cap', i.budget_id,
                jsonb_build_object('budget', (select name from budgets where id = i.budget_id)), ms);
      end if;
      continue;
    end if;
    insert into budget_members (budget_id, user_id, role, permissions, contribution, updated_at)
    values (i.budget_id, auth.uid(), 'member', i.permissions, i.contribution, ms)
    on conflict (budget_id, user_id) do update
      set removed_at = null, permissions = excluded.permissions,
          contribution = excluded.contribution, joined_at = now(), updated_at = ms
      where budget_members.role = 'member';
    update budget_invites set status = 'accepted', updated_at = ms where id = i.id;
    return next i.budget_id;
  end loop;
end $$;

create or replace function public.set_member_permissions(budget_id uuid, user_id uuid, permissions jsonb)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.check_permissions(permissions);
  if not public.is_owner(budget_id) then raise exception 'owner_only' using errcode = 'P0001'; end if;
  update budget_members m set permissions = set_member_permissions.permissions, updated_at = now_ms()
    where m.budget_id = set_member_permissions.budget_id and m.user_id = set_member_permissions.user_id
      and m.role = 'member' and m.removed_at is null;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
end $$;

create or replace function public.set_contribution(budget_id uuid, user_id uuid, amount bigint)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_owner(budget_id) or (user_id = auth.uid() and public.is_member(budget_id))) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if amount is null or amount < 0 then raise exception 'invalid_amount' using errcode = 'P0001'; end if;
  update budget_members m set contribution = amount, updated_at = now_ms()
    where m.budget_id = set_contribution.budget_id and m.user_id = set_contribution.user_id
      and m.removed_at is null;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
end $$;

-- The owner removes a member, or a member leaves. Their records keep created_by.
create or replace function public.remove_member(budget_id uuid, user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e citext; ms bigint := now_ms();
begin
  if not (public.is_owner(budget_id) or user_id = auth.uid()) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  update budget_members m set removed_at = now(), updated_at = ms
    where m.budget_id = remove_member.budget_id and m.user_id = remove_member.user_id
      and m.role = 'member' and m.removed_at is null;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if user_id <> auth.uid() then
    insert into notices (user_id, kind, budget_id, payload, updated_at)
    values (user_id, 'removed', budget_id,
            jsonb_build_object('budget', (select name from budgets b where b.id = remove_member.budget_id)), ms);
  end if;
  select email into e from profiles p where p.user_id = remove_member.user_id;
  perform public.drop_unused_allowlist(e);
end $$;

---------------------------------------------------------------------------------------------
-- Sync RPCs (security invoker: RLS applies to every row they touch)
---------------------------------------------------------------------------------------------

create or replace function public.sync_key(t text) returns text language sql immutable as $$
  select case t when 'profiles' then 'user_id' else 'id' end
$$;

-- Writable columns of a synced table: everything except the key and server-owned columns
create or replace function public.sync_columns(t text) returns text[]
language sql stable set search_path = public as $$
  select array_agg(quote_ident(column_name::text) order by ordinal_position)
  from information_schema.columns
  where table_schema = 'public' and table_name = t
    and column_name not in ('server_seq', 'server_xid', 'updated_by', 'created_at')
    and column_name <> public.sync_key(t)
$$;

create or replace function public.push_row(t text, r jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare k text := public.sync_key(t); cols text[] := public.sync_columns(t); ex jsonb;
begin
  execute format('select to_jsonb(x) from %I x where %I = $1', t, k)
    into ex using (r ->> k)::uuid;
  if ex is not null and (ex ->> 'updated_at')::bigint > (r ->> 'updated_at')::bigint then
    return jsonb_build_object('table', t, 'id', r ->> k, 'reason', 'stale', 'server_row', ex);
  end if;
  execute format(
    'insert into %1$I (%2$I, %3$s) select %2$I, %3$s from jsonb_populate_record(null::%1$I, $1)
     on conflict (%2$I) do update set %4$s',
    t, k, array_to_string(cols, ', '),
    (select string_agg(format('%1$s = excluded.%1$s', c), ', ') from unnest(cols) c))
    using r;
  return null;
end $$;

-- Applies the outbox with last write wins. Each entry is {table, row}, or
-- {table: 'transfer_pair', rows: [out, in]} which is applied as one unit.
-- Returns {applied, rejected: [{table, id, reason, server_row}], server_ms}.
create or replace function public.push_changes(rows jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  r jsonb; t text; rej jsonb; x jsonb; applied int := 0; rejected jsonb := '[]';
  allowed text[] := array['profiles','categories','budgets','budget_paydays',
                          'budget_amounts','transactions','incomes','notices'];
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

-- Returns visible rows of tbl written by transactions at or after the watermark `since`,
-- ordered and paged by (server_xid, server_seq). `watermark` is the xmin of this call's
-- snapshot: the client keeps the one from the first page as its next `since`.
create or replace function public.pull_changes(tbl text, since xid8 default '0',
  after_xid xid8 default null, after_seq bigint default null, lim int default 1000)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare wm xid8 := pg_snapshot_xmin(pg_current_snapshot()); out jsonb;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not tbl = any(array['profiles','categories','budgets','budget_paydays','budget_members',
      'budget_invites','budget_amounts','transactions','carries','incomes','notices']) then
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

---------------------------------------------------------------------------------------------
-- Grants: RPCs for signed-in users only; internal helpers for nobody
---------------------------------------------------------------------------------------------

revoke execute on all functions in schema public from public, anon;
revoke execute on function
  public.stamp_sync(), public.recompute_carries(uuid, date), public.recompute_on_change(),
  public.drop_unused_allowlist(citext)
  from authenticated;
grant execute on function
  public.push_changes(jsonb), public.pull_changes(text, xid8, xid8, bigint, int),
  public.invite_member(uuid, text, jsonb, bigint), public.revoke_invite(uuid),
  public.accept_invites(), public.set_member_permissions(uuid, uuid, jsonb),
  public.set_contribution(uuid, uuid, bigint), public.remove_member(uuid, uuid),
  public.close_period(uuid, date), public.set_carry_rule(uuid, text, uuid),
  public.archive_budget(uuid, uuid), public.restore_budget(uuid)
  to authenticated;
-- Policy helpers: evaluated for anon too (they return false without a user)
grant execute on function
  public.is_member(uuid), public.is_owner(uuid), public.can(uuid, text),
  public.shares_budget(uuid), public.sees_lists_of(uuid), public.manages_lists_of(uuid),
  public.tx_perm(text), public.is_active_budget_of(uuid, uuid)
  to anon, authenticated;
-- Used by the RPCs that run as the caller
grant execute on function
  public.privilege_keys(), public.now_ms(),
  public.sync_key(text), public.sync_columns(text), public.push_row(text, jsonb),
  public.period_for(uuid, date), public.payday_in(int, int, int, boolean),
  public.paydays_around(uuid, date), public.amount_for(uuid, date), public.carry_id(uuid, date)
  to authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;

-- Realtime nudges pulls on these tables (payloads are never trusted as data)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.transactions, public.budgets,
      public.budget_members, public.budget_amounts, public.carries, public.categories;
  end if;
end $$;
