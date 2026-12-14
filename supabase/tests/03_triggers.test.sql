-- Invariants RLS cannot express: allowlist, cap, category, transfer pair, immutable fields.
begin;
\ir fixtures.psql
select plan(11);

select throws_ok($$ insert into auth.users (id, email, aud, role)
  values (gen_random_uuid(), 'stranger@test.dev', 'authenticated', 'authenticated') $$,
  'P0001', 'Email not allowed: this app is private', 'unlisted email cannot create an account');
select is((select count(*)::int from categories where owner_id = '44444444-4444-4444-4444-444444444444'), 15,
  'first sign-in creates the default budget, expense and top-up lists');

update app_settings set value = '2' where key = 'max_active_budgets';
select set_config('t.outsider_food', pg_temp.cat('44444444-4444-4444-4444-444444444444', 'expense', 'Food')::text, true);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok($$ insert into budgets (id, owner_id, category_id, name, first_period_start, updated_at)
  values (gen_random_uuid(), auth.uid(), pg_temp.cat(auth.uid(), 'budget', 'Wants'), 'Third', current_date, 1) $$,
  'P0001', 'budget_cap', 'a third active budget passes the cap');

select throws_ok($$ insert into budgets (id, owner_id, category_id, name, first_period_start, updated_at)
  values (gen_random_uuid(), auth.uid(), pg_temp.cat(auth.uid(), 'expense', 'Food'), 'Wrong', current_date, 1) $$,
  'P0001', 'category_mismatch', 'a budget needs a budget category');
select throws_ok($$ insert into transactions (id, budget_id, type, category_id, amount, date, created_by, updated_at)
  values (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', 'topup',
          pg_temp.cat(auth.uid(), 'expense', 'Food'), 1000, current_date, auth.uid(), 1) $$,
  'P0001', 'category_mismatch', 'a top-up cannot use an expense category');
select throws_ok($$ insert into transactions (id, budget_id, type, category_id, amount, date, created_by, updated_at)
  values (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', 'expense',
          current_setting('t.outsider_food')::uuid, 1000, current_date, auth.uid(), 1) $$,
  'P0001', 'category_mismatch', 'an expense uses the budget owner''s list');

select throws_ok($$ update transactions set created_by = '22222222-2222-2222-2222-222222222222'
  where id = 'bbbbbbbb-0000-0000-0000-000000000001' $$,
  'P0001', 'immutable_field', 'created_by never changes');
select throws_ok($$ update profiles set email = 'other@test.dev' where user_id = auth.uid() $$,
  'P0001', 'immutable_field', 'profile email never changes from the client');

-- Transfers: both halves together, checked when the constraint fires
select throws_ok($$
  insert into transactions (id, budget_id, type, amount, date, transfer_id, created_by, updated_at)
  values (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', 'transfer_out', 1000, current_date,
          'cccccccc-0000-0000-0000-000000000001', auth.uid(), 1);
  set constraints all immediate $$,
  'P0001', 'transfer_pair_invalid', 'a transfer half alone is refused');
set constraints all deferred;
select lives_ok($$
  insert into transactions (id, budget_id, type, amount, date, transfer_id, created_by, updated_at) values
  (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', 'transfer_out', 1000, current_date,
   'cccccccc-0000-0000-0000-000000000002', auth.uid(), 1),
  (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000002', 'transfer_in', 1000, current_date,
   'cccccccc-0000-0000-0000-000000000002', auth.uid(), 1);
  set constraints all immediate $$, 'a matching pair is accepted');
set constraints all deferred;

select throws_ok($$ update budgets set end_rule = 'move', move_to_budget_id = '00000000-0000-0000-0000-000000000000'
  where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'a move target must be another budget of the same owner');

select * from finish();
rollback;
