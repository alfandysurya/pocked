-- Subscriptions (0011): charges are recorded once, on the right dates, and only by people who may add expenses.
begin;
\ir fixtures.psql
select plan(26);
\set priv '''aaaaaaaa-0000-0000-0000-000000000001'''
\set house '''aaaaaaaa-0000-0000-0000-000000000002'''
\set s1 '''cccccccc-0000-0000-0000-000000000001'''

select results_eq($$ select charge_date('2026-12-31', 'month', 1, n) from generate_series(0, 3) n $$,
  array['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31']::date[], 'the 31st clamps to short months and comes back');
select is(charge_date('2028-02-29', 'year', 1, 1), '2029-02-28'::date, 'yearly from 29 February');
select is(charge_date('2026-12-31', 'week', 2, 1), '2027-01-14'::date, 'every 2 weeks');
select is(charge_id(:s1, '2026-06-30'), '80741d3f-81a9-5ef3-a11a-4c7a6ae9233c'::uuid, 'same id as src/domain/schedule.test.ts');

create function pg_temp.sub(id text, b text, who text, days_ago int, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('table', 'subscriptions', 'row', jsonb_build_object(
    'id', id, 'budget_id', b, 'category_id', pg_temp.cat('11111111-1111-1111-1111-111111111111', 'expense', 'Food'),
    'name', 'Netflix', 'amount', 186000, 'varies', false, 'unit', 'week', 'every', 1, 'starts_on', current_date - days_ago,
    'charges_from', current_date - days_ago, 'created_by', who, 'updated_at', 10) || extra))
$$;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select matches(push_changes(pg_temp.sub(:s1, :house, '33333333-3333-3333-3333-333333333333', 0)) -> 'rejected' -> 0 ->> 'reason',
  'row-level security', 'a member who may not add expenses cannot add a subscription');
select pg_temp.logout();

update budgets set first_period_start = current_date - 60 where id in (:priv, :house);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is(push_changes(pg_temp.sub(:s1, :house, '22222222-2222-2222-2222-222222222222', 14)) ->> 'applied', '1', 'a member who may, can');
select pg_temp.logout();

select pg_temp.login('44444444-4444-4444-4444-444444444444');
select is(record_charges(current_date), 0, 'an outsider records nothing');
select is(jsonb_array_length(pull_changes('subscriptions') -> 'rows'), 0, 'and sees nothing');
select pg_temp.logout();

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is(record_charges(current_date), 3, 'any member''s device records what is due: 14 and 7 days ago and today');
select is(record_charges(current_date), 0, 'and nothing twice');
select is(jsonb_array_length(pull_changes('subscriptions') -> 'rows'), 1, 'members see it');
select pg_temp.logout();
select results_eq($$ select distinct created_by, note, amount, type from transactions where subscription_id = 'cccccccc-0000-0000-0000-000000000001' $$,
  $$ values ('22222222-2222-2222-2222-222222222222'::uuid, 'Netflix', 186000::bigint, 'expense') $$, 'in the name of who added it');
select results_eq($$ select date from transactions where subscription_id = 'cccccccc-0000-0000-0000-000000000001' order by 1 $$,
  array[current_date - 14, current_date - 7, current_date], 'on their dates');

update transactions set deleted_at = now() where id = charge_id(:s1, current_date);
update transactions set amount = 5 where id = charge_id(:s1, current_date - 7);
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is(record_charges(current_date), 0, 'a deleted charge stays deleted');
select pg_temp.logout();
select is((select amount from transactions where id = charge_id(:s1, current_date - 7)), 5::bigint, 'an edited one stays edited');
select is(record_charges(current_date + 400), 0, 'nobody signed in: nothing');

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is(record_charges(current_date + 400), 0, 'a phone with a wrong date cannot record the future');
select push_changes(pg_temp.sub('cccccccc-0000-0000-0000-000000000002', :house, '22222222-2222-2222-2222-222222222222', 14, '{"varies": true}')
  || pg_temp.sub('cccccccc-0000-0000-0000-000000000003', :house, '22222222-2222-2222-2222-222222222222', 14, jsonb_build_object('paused_from', current_date - 7))
  || pg_temp.sub('cccccccc-0000-0000-0000-000000000004', :house, '22222222-2222-2222-2222-222222222222', 14, jsonb_build_object('charges_from', current_date))
  || pg_temp.sub('cccccccc-0000-0000-0000-000000000005', :house, '22222222-2222-2222-2222-222222222222', 90, jsonb_build_object('ends_on', current_date - 50)));
select record_charges(current_date);
select pg_temp.logout();
select results_eq($$ select right(subscription_id::text, 1), count(*)::int from transactions where subscription_id::text like 'cccccccc%' group by 1 order by 1 $$,
  $$ values ('1', 3), ('3', 1), ('4', 1), ('5', 1) $$,
  'varying price waits for the person; a pause, a new start, the end date and the budget''s first day are respected');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is(push_changes(pg_temp.sub(:s1, :house, '22222222-2222-2222-2222-222222222222', 14, '{"amount": 1, "updated_at": 20}')) -> 'rejected' -> 0 ->> 'reason',
  'not_allowed', 'a viewer cannot edit it');
select pg_temp.logout();
select throws_ok($$ update subscriptions set created_by = '11111111-1111-1111-1111-111111111111' where id = 'cccccccc-0000-0000-0000-000000000001' $$,
  'P0001', 'immutable_field', 'who added it never changes');
select throws_ok($$ update subscriptions set category_id = pg_temp.cat('11111111-1111-1111-1111-111111111111', 'budget', 'Needs') $$,
  'P0001', 'category_mismatch', 'only an expense category of the owner');
select throws_ok($$ update transactions set charge_on = null where subscription_id::text like 'cccccccc%' $$, '23514', null, 'a charge names its date');

-- Someone who may no longer add expenses stops being charged
update budget_members set permissions = '{}' where user_id = '22222222-2222-2222-2222-222222222222';
update subscriptions set starts_on = current_date - 1, charges_from = current_date - 1 where id = :s1;
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is(record_charges(current_date), 0, 'no charges for someone who lost the privilege');

-- Archived: no charges; restored: from today, without the gap
select push_changes(pg_temp.sub('cccccccc-0000-0000-0000-000000000006', :priv, '11111111-1111-1111-1111-111111111111', 21));
select archive_budget(:priv);
select is(record_charges(current_date), 0, 'an archived budget is not charged');
select restore_budget(:priv);
select is(record_charges(current_date), 1, 'restored: only from today on');
select pg_temp.logout();
select is((select count(*)::int from transactions where subscription_id is null and charge_on is null and id::text like 'bbbbbbbb%'), 2, 'ordinary expenses are untouched');

select * from finish();
rollback;
