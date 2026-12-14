-- push_changes / pull_changes and the membership RPCs.
begin;
\ir fixtures.psql
select plan(17);

select pg_temp.login('11111111-1111-1111-1111-111111111111');

-- push: apply, stale, RLS rejection, transfer pair as one unit
select set_config('t.food', pg_temp.cat(auth.uid(), 'expense', 'Food')::text, true);
select is((push_changes(jsonb_build_array(
  jsonb_build_object('table', 'transactions', 'row', jsonb_build_object(
    'id', 'dddddddd-0000-0000-0000-000000000001', 'budget_id', 'aaaaaaaa-0000-0000-0000-000000000001',
    'type', 'expense', 'category_id', current_setting('t.food'), 'amount', 12000,
    'date', current_date, 'created_by', auth.uid(), 'updated_at', 100))
)) ->> 'applied')::int, 1, 'push applies a new row');
select is((select amount from transactions where id = 'dddddddd-0000-0000-0000-000000000001'), 12000::bigint,
  'pushed row is stored');
select is((select created_at is not null from transactions where id = 'dddddddd-0000-0000-0000-000000000001'), true,
  'server defaults still apply');
select is(push_changes(jsonb_build_array(
  jsonb_build_object('table', 'transactions', 'row', jsonb_build_object(
    'id', 'dddddddd-0000-0000-0000-000000000001', 'budget_id', 'aaaaaaaa-0000-0000-0000-000000000001',
    'type', 'expense', 'category_id', current_setting('t.food'), 'amount', 1,
    'date', current_date, 'created_by', auth.uid(), 'updated_at', 50))
)) -> 'rejected' -> 0 ->> 'reason', 'stale', 'an older write loses to the server row');
select is((select amount from transactions where id = 'dddddddd-0000-0000-0000-000000000001'), 12000::bigint,
  'stale write changed nothing');

select pg_temp.logout();
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select matches(push_changes(jsonb_build_array(
  jsonb_build_object('table', 'transactions', 'row', jsonb_build_object(
    'id', gen_random_uuid(), 'budget_id', 'aaaaaaaa-0000-0000-0000-000000000002',
    'type', 'expense', 'category_id', current_setting('t.food'), 'amount', 1,
    'date', current_date, 'created_by', auth.uid(), 'updated_at', 1))
)) -> 'rejected' -> 0 ->> 'reason', 'row-level security', 'RLS rejects the row, not the batch');

select pg_temp.logout();
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is(push_changes(jsonb_build_array(
  jsonb_build_object('table', 'transactions', 'row', jsonb_build_object(
    'id', gen_random_uuid(), 'budget_id', 'aaaaaaaa-0000-0000-0000-000000000001', 'type', 'transfer_out',
    'amount', 5, 'date', current_date, 'transfer_id', gen_random_uuid(), 'created_by', auth.uid(), 'updated_at', 1))
)) -> 'rejected' -> 0 ->> 'reason', 'transfer_pair_invalid', 'a lone transfer half is rejected');
select is((push_changes(jsonb_build_array(jsonb_build_object('table', 'transfer_pair', 'rows', jsonb_build_array(
  jsonb_build_object('id', gen_random_uuid(), 'budget_id', 'aaaaaaaa-0000-0000-0000-000000000001', 'type', 'transfer_out',
    'amount', 5, 'date', current_date, 'transfer_id', 'eeeeeeee-0000-0000-0000-000000000001', 'created_by', auth.uid(), 'updated_at', 1),
  jsonb_build_object('id', gen_random_uuid(), 'budget_id', 'aaaaaaaa-0000-0000-0000-000000000002', 'type', 'transfer_in',
    'amount', 5, 'date', current_date, 'transfer_id', 'eeeeeeee-0000-0000-0000-000000000001', 'created_by', auth.uid(), 'updated_at', 1)
)))) ->> 'applied')::int, 1, 'a transfer pair is applied as one unit');
select is((push_changes(jsonb_build_array(jsonb_build_object('table', 'transfer_pair', 'rows', jsonb_build_array(
  jsonb_build_object('id', gen_random_uuid(), 'budget_id', 'aaaaaaaa-0000-0000-0000-000000000001', 'type', 'transfer_out',
    'amount', 5, 'date', current_date, 'transfer_id', 'eeeeeeee-0000-0000-0000-000000000002', 'created_by', auth.uid(), 'updated_at', 1),
  jsonb_build_object('id', gen_random_uuid(), 'budget_id', 'aaaaaaaa-0000-0000-0000-000000000002', 'type', 'transfer_in',
    'amount', 6, 'date', current_date, 'transfer_id', 'eeeeeeee-0000-0000-0000-000000000002', 'created_by', auth.uid(), 'updated_at', 1)
)))) -> 'rejected' -> 0 ->> 'reason'), 'transfer_pair_invalid', 'a mismatched pair is rejected whole');
select is((select count(*)::int from transactions where transfer_id = 'eeeeeeee-0000-0000-0000-000000000002'), 0,
  'neither half of a rejected pair is stored');

-- pull: rows plus a watermark
select ok(jsonb_array_length(pull_changes('transactions', '0') -> 'rows') >= 3, 'pull returns visible rows');
select ok((pull_changes('transactions', '0') ->> 'watermark') is not null, 'pull returns a watermark');
select is(jsonb_array_length(pull_changes('transactions', '0', null, null, 2) -> 'rows'), 2, 'pull pages by limit');

-- invite, accept, remove
select isnt_empty($$ select invite_member('aaaaaaaa-0000-0000-0000-000000000002', 'Friend@Test.dev',
  '{"add_expense":true,"export":true}', 250000) $$, 'owner invites by email');
select pg_temp.logout();
insert into auth.users (id, email, aud, role)
values ('66666666-6666-6666-6666-666666666666', 'friend@test.dev', 'authenticated', 'authenticated');
select pg_temp.login('66666666-6666-6666-6666-666666666666');
select results_eq($$ select accept_invites() $$, $$ values ('aaaaaaaa-0000-0000-0000-000000000002'::uuid) $$,
  'the invited account joins on sign-in');
select pg_temp.logout();
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select remove_member('aaaaaaaa-0000-0000-0000-000000000002', '66666666-6666-6666-6666-666666666666');
select pg_temp.logout();
select is((select count(*)::int from allowed_emails where email = 'friend@test.dev'), 0,
  'removing the last membership drops the invite-added allowlist entry');
select is((select kind from notices where user_id = '66666666-6666-6666-6666-666666666666'), 'removed',
  'the removed member gets a notice');

select * from finish();
rollback;
