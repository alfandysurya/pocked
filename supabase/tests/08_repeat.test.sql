-- Repeat for budgets (0010): skipped periods, the end of a budget, who may set it, and moving what is left.
begin;
\ir fixtures.psql
select plan(23);
\set priv '''aaaaaaaa-0000-0000-0000-000000000001'''
\set house '''aaaaaaaa-0000-0000-0000-000000000002'''

select is(amount_for(:priv, '2026-07-24'), 1000000::bigint, 'a row without the new columns gives its amount every period');

update budget_amounts set repeat_every = 2, repeat_from = '2026-06-25' where budget_id = :priv;
select is(periods_between(:priv, '2026-06-25', '2026-08-25'), 2, 'periods are counted one by one');
select is(amount_for(:priv, '2026-06-25'), 1000000::bigint, 'every 2: the first period');
select is(amount_for(:priv, '2026-07-24'), 0::bigint, 'every 2: the next one is skipped');
select is(amount_for(:priv, '2026-08-25'), 1000000::bigint, 'every 2: then again');
insert into budget_amounts (id, budget_id, period_start, amount, scope, updated_at)
  values (gen_random_uuid(), :priv, '2026-07-24', 5, 'only', 1);
select is(amount_for(:priv, '2026-07-24'), 5::bigint, 'a one-off amount wins in a skipped period');
select throws_ok($$ update budget_amounts set repeat_every = 3, repeat_from = null where scope = 'onward' $$, '23514', null, 'a rhythm needs a start');

-- Only the owner sets the end
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok($$ update budgets set ends_on = '2026-06-25' where id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  'P0001', 'owner_only', 'a member with the settings privilege cannot set the end');
select throws_ok($$ update budgets set archived_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  'P0001', 'owner_only', 'nor archive a budget that has not ended');
select pg_temp.logout();

-- Household lasts one period; Private sends its leftovers there
select pg_temp.login('11111111-1111-1111-1111-111111111111');
update budgets set ends_on = '2026-06-25', updated_at = 2 where id = :house;
update budgets set end_rule = 'move', move_to_budget_id = :house, updated_at = 2 where id = :priv;
select is(amount_for(:house, '2026-07-24'), 0::bigint, 'no amount after the end');
select close_period(:priv, '2026-06-25');
select is((select kind from carries where budget_id = :priv), 'carry', 'money does not move into a budget that has ended by then');
select pg_temp.logout();

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is(close_period(:house, '2026-07-24'), 1, 'any member''s device closes the last period, and only that one');
select pg_temp.logout();
select results_eq($$ select kind, amount, to_budget_id from carries where budget_id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  $$ values ('close'::text, 1000000::bigint, null::uuid) $$, 'what is left is closed, not carried');
select isnt((select archived_at from budgets where id = :house), null, 'the budget is archived');
select results_eq($$ select user_id, (payload ->> 'amount')::bigint from notices where kind = 'ended' and budget_id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  $$ values ('11111111-1111-1111-1111-111111111111'::uuid, 1000000::bigint) $$, 'the owner is asked about the money');
select is((select end_rule from budgets where id = :priv), 'carry', 'budgets that moved money there carry over instead');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok($$ select move_ended('aaaaaaaa-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001') $$,
  'P0001', 'owner_only', 'only the owner moves it');
select pg_temp.logout();
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select move_ended(:house, :priv);
select results_eq($$ select kind, to_budget_id, lands_on from carries where budget_id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  $$ values ('move'::text, 'aaaaaaaa-0000-0000-0000-000000000001'::uuid, current_date) $$, 'the money lands in the other budget today');
select is((select count(*)::int from notices where kind = 'ended' and budget_id = :house and read_at is null), 0, 'and the question is answered');
select throws_ok($$ select move_ended('aaaaaaaa-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001') $$,
  'P0001', 'not_found', 'it moves once');

select restore_budget(:house);
select is((select ends_on from budgets where id = :house), null, 'a restored budget repeats again');

-- An archive undone by a restore no longer blocks closing that period
update budgets set ends_on = '2026-06-25', updated_at = 5 where id = :priv;
select pg_temp.logout();
update carries set deleted_at = now() where budget_id = :priv;
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select close_period(:priv, '2026-06-25');
select is((select count(*)::int from carries where budget_id = :priv and deleted_at is null), 1, 'a withdrawn entry is reused');

select throws_ok($$ update budgets set goal_amount = 5, end_rule = 'carry', move_to_budget_id = null, ends_on = '2027-01-01' where id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  '23514', null, 'a goal has no end date');
select * from finish();
rollback;
