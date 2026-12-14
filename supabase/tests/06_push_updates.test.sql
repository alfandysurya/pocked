-- push_changes edits existing rows with UPDATE, so tables with only an UPDATE policy work.
begin;
\ir fixtures.psql
select plan(6);

create function pg_temp.push_one(t text, r jsonb) returns jsonb language sql as $$
  select public.push_changes(jsonb_build_array(jsonb_build_object('table', t, 'row', r)))
$$;

insert into notices (user_id, kind, payload, updated_at)
  values ('11111111-1111-1111-1111-111111111111', 'removed', '{}', 1);
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((pg_temp.push_one('profiles', (select to_jsonb(p) || '{"display_name":"Boss","updated_at":9999999999999}'
  from profiles p where user_id = auth.uid())) ->> 'applied')::int, 1, 'owner edits own profile');
select is((pg_temp.push_one('notices', (select to_jsonb(n) || jsonb_build_object('read_at', now(), 'updated_at', 9999999999999)
  from notices n where user_id = auth.uid() limit 1)) ->> 'applied')::int, 1, 'owner marks a notice read');
select pg_temp.logout();

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is((pg_temp.push_one('budgets', (select to_jsonb(b) || '{"name":"Home","updated_at":9999999999999}'
  from budgets b where id = 'aaaaaaaa-0000-0000-0000-000000000002')) ->> 'applied')::int, 1,
  'a member with settings edits the owner''s budget');
select pg_temp.logout();

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is(pg_temp.push_one('budgets', (select to_jsonb(b) || '{"name":"Nope","updated_at":99999999999999}'
  from budgets b where id = 'aaaaaaaa-0000-0000-0000-000000000002')) -> 'rejected' -> 0 ->> 'reason', 'not_allowed',
  'a view-only member cannot');
select pg_temp.logout();

select is((select display_name from profiles where user_id = '11111111-1111-1111-1111-111111111111'), 'Boss', 'profile saved');
select is((select name from budgets where id = 'aaaaaaaa-0000-0000-0000-000000000002'), 'Home', 'budget saved');

select * from finish();
rollback;
