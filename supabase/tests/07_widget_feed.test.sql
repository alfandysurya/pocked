-- Widget keys and the read-only widget feed.
begin;
\ir fixtures.psql
select plan(20);

-- A budget of the owner whose first period is the current one: Rp 500.000, a top-up and an expense today
create function pg_temp.fresh_budget() returns uuid language plpgsql as $$
declare b uuid := 'aaaaaaaa-0000-0000-0000-000000000009';
begin
  insert into public.budgets (id, owner_id, category_id, name, first_period_start, updated_at)
  values (b, '11111111-1111-1111-1111-111111111111',
          pg_temp.cat('11111111-1111-1111-1111-111111111111', 'budget', 'Wants'), 'Fun', '2000-01-01', 1);
  insert into public.budget_paydays (id, budget_id, effective_from, payday_day, to_friday, updated_at)
  values (gen_random_uuid(), b, '2000-01-01', 25, true, 1);
  update public.budgets set first_period_start = (select start_date from public.period_for(b, current_date)) where id = b;
  insert into public.budget_amounts (id, budget_id, period_start, amount, scope, updated_at)
  values (gen_random_uuid(), b, (select start_date from public.period_for(b, current_date)), 500000, 'onward', 1);
  insert into public.transactions (id, budget_id, type, category_id, amount, date, created_by, updated_at) values
    (gen_random_uuid(), b, 'expense', pg_temp.cat('11111111-1111-1111-1111-111111111111', 'expense', 'Food'),
     120000, current_date, '11111111-1111-1111-1111-111111111111', 1),
    (gen_random_uuid(), b, 'topup', pg_temp.cat('11111111-1111-1111-1111-111111111111', 'topup', 'Salary'),
     20000, current_date, '11111111-1111-1111-1111-111111111111', 1);
  return b;
end $$;
select pg_temp.fresh_budget();

-- Calls the feed with no session, as the widget does
create function pg_temp.feed(k text, d date default current_date) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login(null);
  r := public.widget_summary(k, d);
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.item(f jsonb, n text) returns jsonb language sql as $$
  select x from jsonb_array_elements(f -> 'budgets') x where x ->> 'name' = n
$$;

-- Only signed-in people make keys
select pg_temp.login(null);
select throws_ok($$ select create_widget_key('Phone') $$, '42501', null, 'anon cannot make a key');
select throws_ok($$ select * from widget_keys $$, '42501', null, 'anon cannot read keys');
select pg_temp.logout();

select pg_temp.login('11111111-1111-1111-1111-111111111111');
create temp table k as select create_widget_key('iPhone') as owner_key;
select throws_ok($$ insert into widget_keys (user_id, key_hash, label) values (auth.uid(), 'x', 'y') $$,
  '42501', null, 'keys cannot be inserted directly');
select pg_temp.logout();

select matches((select owner_key from k), '^pkw_[A-Za-z0-9_-]{43}$', 'a key is long and URL-safe');
select is((select count(*) from widget_keys where key_hash = (select owner_key from k))::int, 0, 'the key itself is not stored');

-- What the owner's widget sees
create temp table f as select pg_temp.feed((select owner_key from k)) as j;
select is((select jsonb_array_length(j -> 'budgets') from f), 3, 'owner sees Private, Household and Fun');
select is((select pg_temp.item(j, 'Fun') from f) - 'id' - 'period_start' - 'period_end',
  '{"name":"Fun","icon":null,"color":null,"kind":"budget","shared":false,"available":520000,"spent":120000,
    "remaining":400000,"provisional":false,"goal_amount":null,"goal_date":null}'::jsonb,
  'amount + top-up - expense');
select is((select (pg_temp.item(j, 'Household') ->> 'shared')::boolean from f), true, 'Household is marked shared');
select is((select (j -> 'totals' ->> 'spent')::bigint from f), 245000::bigint, 'totals add up the budgets');
select isnt((select (select last_used_at from widget_keys where key_hash = encode(extensions.digest(owner_key, 'sha256'), 'hex')) from k),
  null, 'use is noted');

-- Next period (the day after this one ends; a fixed +40 days can skip two paydays): this period's leftover carries over provisionally
select is((select pg_temp.item(pg_temp.feed((select owner_key from k),
    (select end_date + 1 from public.period_for('aaaaaaaa-0000-0000-0000-000000000009', current_date))), 'Fun') ->> 'remaining')::bigint,
  900000::bigint, 'an unclosed period carries its remainder');

-- A member's key sees only the shared budget; a removed member sees nothing of it
select pg_temp.login('22222222-2222-2222-2222-222222222222');
create temp table k2 as select create_widget_key('Phone') as editor_key;
select pg_temp.logout();
select is((select jsonb_path_query_array(pg_temp.feed(editor_key), '$.budgets[*].name') from k2), '["Household"]'::jsonb,
  'a member sees the shared budget only');
select pg_temp.login('55555555-5555-5555-5555-555555555555');
create temp table k3 as select create_widget_key('Phone') as gone_key;
select pg_temp.logout();
select is((select pg_temp.feed(gone_key) -> 'budgets' from k3), '[]'::jsonb, 'a removed member sees nothing');

-- Signed in, the same summary comes without a key; anon gets nothing
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is(budget_summary(current_date), (select pg_temp.feed((select owner_key from k)))::jsonb, 'budget_summary matches the feed');
select pg_temp.logout();
select pg_temp.login(null);
select throws_ok($$ select budget_summary() $$, '42501', null, 'anon cannot call budget_summary');
select pg_temp.logout();

-- Bad and turned-off keys
select throws_ok($$ select pg_temp.feed('pkw_' || repeat('a', 43)) $$, '28000', 'bad_key', 'an unknown key is refused');
select throws_ok($$ select pg_temp.feed('hello') $$, '28000', 'bad_key', 'a malformed key is refused');

select pg_temp.login('44444444-4444-4444-4444-444444444444');
select is((select count(*) from widget_keys)::int, 0, 'nobody sees another person''s keys');
select revoke_widget_key(id) from widget_keys;  -- sees none, so revokes none
select pg_temp.logout();
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select revoke_widget_key(id) from widget_keys where user_id = auth.uid();
select pg_temp.logout();
select throws_ok($$ select pg_temp.feed((select owner_key from k)) $$, '28000', 'bad_key', 'a turned-off key is refused');

-- At most 5 working keys
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select create_widget_key('n') from generate_series(1, 5);
select throws_ok($$ select create_widget_key('sixth') $$, 'P0001', 'too_many_keys', 'at most 5 working keys');
select pg_temp.logout();

select * from finish();
rollback;
