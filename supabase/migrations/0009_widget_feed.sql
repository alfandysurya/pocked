-- Widget feed: a read-only summary of what is left in each budget this period, for a Home Screen widget
-- (Scriptable on iPhone, or any other client that cannot sign in). The widget holds a long random key made
-- in Settings; only its SHA-256 is stored, it reads only, and it can be turned off at any time.

create extension if not exists pgcrypto with schema extensions;

create table public.widget_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  key_hash text not null unique,             -- hex SHA-256 of the key; the key itself is never stored
  label text not null check (char_length(label) between 1 and 40),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index widget_keys_user on public.widget_keys (user_id);

alter table public.widget_keys enable row level security;
-- Owners see their keys (never the key itself); all writes go through the RPCs below
create policy widget_keys_own on public.widget_keys for select using (user_id = auth.uid());
revoke all on public.widget_keys from anon;
revoke insert, update, delete on public.widget_keys from authenticated;

-- Makes a key and returns it once. At most 5 working keys per person.
create or replace function public.create_widget_key(label text) returns text
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  if (select count(*) from widget_keys where user_id = auth.uid() and revoked_at is null) >= 5 then
    raise exception 'too_many_keys' using errcode = 'P0001';
  end if;
  k := 'pkw_' || translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
  insert into widget_keys (user_id, key_hash, label)
  values (auth.uid(), encode(extensions.digest(k, 'sha256'), 'hex'),
          coalesce(nullif(btrim(create_widget_key.label), ''), 'Widget'));
  return k;
end $$;

create or replace function public.revoke_widget_key(key_id uuid) returns void
language sql security definer set search_path = public as $$
  update widget_keys set revoked_at = now()
  where id = key_id and user_id = auth.uid() and revoked_at is null
$$;

-- Remainder of budget b in the period [p_start, p_end], as src/domain/summary.ts works it out: a previous
-- period with no carries row yet adds its own remainder (carry, or an overspend under a move rule).
-- Returns (available before spending, spent, remainder, provisional).
create or replace function public.widget_period(b uuid, p_start date, p_end date, depth int default 0)
returns table (available bigint, spent bigint, remainder bigint, provisional boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  bud budgets; carried bigint; amt bigint; prov boolean := false; prev record; pr record;
  topups bigint; spent_ bigint; t_in bigint; t_out bigint;
begin
  select * into bud from budgets where id = b;
  carried := coalesce((select sum(c.amount) from carries c where c.to_budget_id = b and c.deleted_at is null
                       and c.lands_on between p_start and p_end), 0);
  if p_start > bud.first_period_start and depth < 240 then
    select * into prev from public.period_for(b, p_start - 1);
    if not exists (select 1 from carries c where c.budget_id = b and c.period_start = prev.start_date
                   and c.deleted_at is null) then
      select * into pr from public.widget_period(b, prev.start_date, prev.end_date, depth + 1);
      if bud.end_rule = 'carry' or pr.remainder <= 0 then carried := carried + pr.remainder; end if;
      prov := true;
    end if;
  end if;
  amt := case when p_end < bud.first_period_start then 0 else public.amount_for(b, p_start) end;
  select coalesce(sum(t.amount) filter (where t.type = 'topup'), 0),
         coalesce(sum(t.amount) filter (where t.type = 'expense'), 0),
         coalesce(sum(t.amount) filter (where t.type = 'transfer_in'), 0),
         coalesce(sum(t.amount) filter (where t.type = 'transfer_out'), 0)
    into topups, spent_, t_in, t_out
    from transactions t where t.budget_id = b and t.deleted_at is null and t.date between p_start and p_end;
  available := amt + carried + topups + t_in;
  spent := spent_;
  remainder := available - spent_ - t_out;
  provisional := prov;
  return next;
end $$;

-- What is left in each of a person's active budgets and goals (their own and the ones shared with them, as on Home)
-- in the period containing d. Shared by the widget feed and by signed-in clients such as the Claude connector.
create or replace function public.summary_of(uid uuid, d date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb := '[]'; b record; p record; s record;
begin
  for b in
    select bu.* from budgets bu join budget_members m on m.budget_id = bu.id
    where m.user_id = uid and m.removed_at is null
      and bu.archived_at is null and bu.deleted_at is null
    order by (bu.goal_amount is not null), bu.name
  loop
    select * into p from public.period_for(b.id, d);
    if p.start_date is null then continue; end if;
    select * into s from public.widget_period(b.id, p.start_date, p.end_date);
    out := out || jsonb_build_object(
      'id', b.id, 'name', b.name, 'icon', b.icon, 'color', b.color,
      'kind', case when b.goal_amount is not null then 'goal' else 'budget' end,
      'shared', b.owner_id <> uid
                or exists (select 1 from budget_members o where o.budget_id = b.id
                           and o.user_id <> uid and o.removed_at is null),
      'period_start', p.start_date, 'period_end', p.end_date,
      'available', s.available, 'spent', s.spent, 'remaining', s.remainder,
      'provisional', s.provisional,
      'goal_amount', b.goal_amount, 'goal_date', b.goal_date);
  end loop;

  return jsonb_build_object(
    'today', d, 'currency', 'IDR',
    'budgets', out,
    'totals', (select jsonb_build_object(
                 'available', coalesce(sum((x ->> 'available')::bigint), 0),
                 'spent', coalesce(sum((x ->> 'spent')::bigint), 0),
                 'remaining', coalesce(sum((x ->> 'remaining')::bigint), 0))
               from jsonb_array_elements(out) x where x ->> 'kind' = 'budget'));
end $$;

-- The feed. Anyone holding a working key gets that person's summary. `today` lets the phone pass its own date;
-- it defaults to Jakarta time.
create or replace function public.widget_summary(key text, today date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare wk widget_keys;
begin
  if key is null or key !~ '^pkw_[A-Za-z0-9_-]{43}$' then
    raise exception 'bad_key' using errcode = '28000';
  end if;
  select * into wk from widget_keys
  where key_hash = encode(extensions.digest(key, 'sha256'), 'hex') and revoked_at is null;
  if wk.id is null then raise exception 'bad_key' using errcode = '28000'; end if;
  if wk.last_used_at is null or wk.last_used_at < now() - interval '1 hour' then
    update widget_keys set last_used_at = now() where id = wk.id;
  end if;
  return public.summary_of(wk.user_id, coalesce(today, (now() at time zone 'Asia/Jakarta')::date));
end $$;

-- The same summary for the signed-in person
create or replace function public.budget_summary(today date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  return public.summary_of(auth.uid(), coalesce(today, (now() at time zone 'Asia/Jakarta')::date));
end $$;

revoke execute on function
  public.create_widget_key(text), public.revoke_widget_key(uuid),
  public.widget_period(uuid, date, date, int), public.summary_of(uuid, date),
  public.widget_summary(text, date), public.budget_summary(date)
  from public, anon, authenticated;
grant execute on function public.create_widget_key(text), public.revoke_widget_key(uuid), public.budget_summary(date)
  to authenticated;
-- The widget has no session: it calls with the public anon key plus its own key
grant execute on function public.widget_summary(text, date) to anon, authenticated;
