-- Membership isolation: non-members and removed members see nothing of a budget.
begin;
\ir fixtures.psql
select plan(14);

select pg_temp.login('44444444-4444-4444-4444-444444444444'); -- outsider
select is((select count(*)::int from budgets), 0, 'outsider sees no budgets');
select is((select count(*)::int from transactions), 0, 'outsider sees no transactions');
select is((select count(*)::int from budget_members), 0, 'outsider sees no members');
select is((select count(*)::int from categories where owner_id <> auth.uid()), 0, 'outsider sees only own categories');
select is((select count(*)::int from categories), 15, 'outsider has the 15 default categories');
select is((select count(*)::int from profiles), 1, 'outsider sees only own profile');
select throws_ok($$ select * from allowed_emails $$, '42501', null, 'allowlist is not readable');

select pg_temp.logout();
select pg_temp.login('55555555-5555-5555-5555-555555555555'); -- removed member
select is((select count(*)::int from transactions), 0, 'removed member sees no transactions');
select is((select count(*)::int from budget_members), 1, 'removed member still sees own member row');

select pg_temp.logout();
select pg_temp.login('33333333-3333-3333-3333-333333333333'); -- viewer
select results_eq($$ select name from budgets $$, $$ values ('Household'::text) $$,
  'viewer sees the shared budget only, not the private one');
select is((select count(*)::int from transactions), 1, 'viewer sees the shared budget''s expense');
select is((select count(*)::int from categories where owner_id = '11111111-1111-1111-1111-111111111111'), 15,
  'viewer sees the owner''s lists');
select is((select count(*)::int from profiles), 4, 'viewer sees co-members including the removed one, not the outsider');

select pg_temp.logout();
select pg_temp.login(null); -- anon
select is((select count(*)::int from budgets), 0, 'anon sees nothing');

select * from finish();
rollback;
