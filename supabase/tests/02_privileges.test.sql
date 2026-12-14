-- Each privilege key gates its write; archived budgets are read-only; RPC-only tables.
begin;
\ir fixtures.psql
select plan(19);

-- Expense in Household by the current user
create function pg_temp.add_expense(b uuid, amt bigint) returns void language sql as $$
  insert into public.transactions (id, budget_id, type, category_id, amount, date, created_by, updated_at)
  values (gen_random_uuid(), b, 'expense',
          pg_temp.cat('11111111-1111-1111-1111-111111111111', 'expense', 'Food'),
          amt, current_date, auth.uid(), public.now_ms())
$$;

-- viewer: everything off
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok($$ select pg_temp.add_expense('aaaaaaaa-0000-0000-0000-000000000002', 1000) $$,
  '42501', null, 'view-only member cannot add an expense');
select throws_ok($$ insert into transactions (id, budget_id, type, category_id, amount, date, created_by, updated_at)
  values (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000002', 'topup',
          pg_temp.cat('11111111-1111-1111-1111-111111111111', 'topup', 'Salary'), 1000, current_date, auth.uid(), 1) $$,
  '42501', null, 'view-only member cannot add a top-up');
update budgets set name = 'Hacked' where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select pg_temp.logout();
select is((select name from budgets where id = 'aaaaaaaa-0000-0000-0000-000000000002'), 'Household',
  'view-only member cannot change budget settings');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
update budget_amounts set amount = 1 where budget_id = 'aaaaaaaa-0000-0000-0000-000000000002';
select pg_temp.logout();
select is((select amount from budget_amounts where budget_id = 'aaaaaaaa-0000-0000-0000-000000000002'), 1000000::bigint,
  'view-only member cannot change the amount');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
update transactions set amount = 1 where id = 'bbbbbbbb-0000-0000-0000-000000000002';
select pg_temp.logout();
select is((select amount from transactions where id = 'bbbbbbbb-0000-0000-0000-000000000002'), 75000::bigint,
  'view-only member cannot edit someone else''s expense');
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok($$ select invite_member('aaaaaaaa-0000-0000-0000-000000000002', 'new@test.dev', '{}') $$,
  'P0001', 'not_allowed', 'view-only member cannot invite');
select throws_ok($$ insert into categories (id, owner_id, type, name, updated_at)
  values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'expense', 'Snacks', 1) $$,
  '42501', null, 'without manage_categories a member cannot add to the owner''s list');

-- editor: add_expense, settings, edit_others, invite
select pg_temp.logout();
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select lives_ok($$ select pg_temp.add_expense('aaaaaaaa-0000-0000-0000-000000000002', 1000) $$,
  'member with add_expense can add an expense');
select results_eq($$ update budgets set name = 'Home', updated_at = 2 where id = 'aaaaaaaa-0000-0000-0000-000000000002' returning name $$,
  $$ values ('Home'::text) $$, 'member with settings can rename the budget');
select results_eq($$ update transactions set amount = 80000, updated_at = 2
  where id = 'bbbbbbbb-0000-0000-0000-000000000002' returning amount $$,
  $$ values (80000::bigint) $$, 'member with edit_others can edit the owner''s expense');
select throws_ok($$ update budgets set archived_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  'P0001', 'owner_only', 'only the owner archives');
select throws_ok($$ select invite_member('aaaaaaaa-0000-0000-0000-000000000002', 'new@test.dev', '{"manage_categories":true}') $$,
  'P0001', 'not_allowed', 'an inviter cannot grant a privilege they lack');
select isnt_empty($$ select invite_member('aaaaaaaa-0000-0000-0000-000000000002', 'new@test.dev', '{"add_expense":true}') $$,
  'an inviter can grant privileges they hold');
select throws_ok($$ insert into budget_members (budget_id, user_id, role, updated_at)
  values ('aaaaaaaa-0000-0000-0000-000000000001', auth.uid(), 'owner', 1) $$,
  '42501', null, 'membership cannot be written directly');
select throws_ok($$ insert into carries (id, budget_id, period_start, kind, to_budget_id, amount, lands_on, updated_at)
  values (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000002', '2026-06-25', 'carry',
          'aaaaaaaa-0000-0000-0000-000000000002', 999, '2026-07-24', 1) $$,
  '42501', null, 'carries cannot be written directly');
select throws_ok($$ select pg_temp.add_expense('aaaaaaaa-0000-0000-0000-000000000001', 1000) $$,
  '42501', null, 'a member cannot write to a budget they are not in');

-- removed member keeps nothing
select pg_temp.logout();
select pg_temp.login('55555555-5555-5555-5555-555555555555');
select throws_ok($$ select pg_temp.add_expense('aaaaaaaa-0000-0000-0000-000000000002', 1000) $$,
  '42501', null, 'a removed member cannot add an expense');

-- archived budgets are read-only, even for the owner
select pg_temp.logout();
update budgets set archived_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok($$ select pg_temp.add_expense('aaaaaaaa-0000-0000-0000-000000000002', 1000) $$,
  '42501', null, 'nobody adds to an archived budget');
select is((select count(*)::int from transactions where budget_id = 'aaaaaaaa-0000-0000-0000-000000000002'), 2,
  'archived budget records stay readable');

select * from finish();
rollback;
