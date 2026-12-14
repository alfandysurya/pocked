-- Period maths (same fixture as src/domain/period.test.ts) and server-side carries.
begin;
\ir fixtures.psql
select plan(21);

-- A budget of the owner with the given payday rules: array of (effective_from, day, to_friday)
create function pg_temp.budget_with(rules jsonb) returns uuid language plpgsql as $$
declare b uuid := gen_random_uuid(); r jsonb;
begin
  insert into public.budgets (id, owner_id, category_id, name, first_period_start, updated_at)
  values (b, '11111111-1111-1111-1111-111111111111',
          pg_temp.cat('11111111-1111-1111-1111-111111111111', 'budget', 'Wants'), 'Rules', '2000-01-01', 1);
  for r in select * from jsonb_array_elements(rules) loop
    insert into public.budget_paydays (id, budget_id, effective_from, payday_day, to_friday, updated_at)
    values (gen_random_uuid(), b, (r ->> 0)::date, (r ->> 1)::int, (r ->> 2)::boolean, 1);
  end loop;
  return b;
end $$;

create function pg_temp.period(rules jsonb, d date) returns text language plpgsql as $$
declare b uuid := pg_temp.budget_with(rules);
begin
  return (select start_date || ' ' || end_date from public.period_for(b, d));
end $$;

select is(pg_temp.period('[["2000-01-01",25,true]]', '2026-12-10'), '2026-11-25 2026-12-24', '25, Friday rule, December');
select is(pg_temp.period('[["2000-01-01",25,true]]', '2026-10-24'), '2026-10-23 2026-11-24', '25 Oct is a Sunday, paid Fri 23 Oct');
select is(pg_temp.period('[["2000-01-01",31,true]]', '2026-02-15'), '2026-01-30 2026-02-26', '31 clamps to February, both weekends');
select is(pg_temp.period('[["2000-01-01",1,true]]', '2026-02-28'), '2026-02-27 2026-03-31', '1 Mar is a Sunday, paid Fri 27 Feb');
select is(pg_temp.period('[["2000-01-01",1,false]]', '2026-03-01'), '2026-03-01 2026-03-31', 'no Friday rule');
select is(pg_temp.period('[["2000-01-01",29,true]]', '2028-02-29'), '2028-02-29 2028-03-28', 'leap year');
select is(pg_temp.period('[["2000-01-01",29,true]]', '2027-02-20'), '2027-01-29 2027-02-25', '28 Feb 2027 is a Sunday');
select is(pg_temp.period('[["2000-01-01",25,true],["2026-12-11",1,true]]', '2026-12-20'), '2026-11-25 2026-12-31',
  'payday changed 25 -> 1 on 10 Dec: current period stretches to Fri 1 Jan');

-- Carries on the owner's budgets (payday 25, 1.000.000 a period, first period 2026-06-25)
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is(close_period('aaaaaaaa-0000-0000-0000-000000000001', '2026-06-25'), 1, 'closing the first period writes one carry');
select is(close_period('aaaaaaaa-0000-0000-0000-000000000001', '2026-06-25'), 0, 'closing again is a no-op');
select results_eq($$ select kind, amount, lands_on from carries where budget_id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  $$ values ('carry'::text, 1000000::bigint, '2026-07-24'::date) $$, 'underspend carries into the next period');
select is(id, carry_id('aaaaaaaa-0000-0000-0000-000000000001', '2026-06-25'), 'carry id is the shared uuidv5')
  from carries where budget_id = 'aaaaaaaa-0000-0000-0000-000000000001';

insert into transactions (id, budget_id, type, category_id, amount, date, created_by, updated_at)
values ('bbbbbbbb-0000-0000-0000-000000000010', 'aaaaaaaa-0000-0000-0000-000000000001', 'expense',
        pg_temp.cat(auth.uid(), 'expense', 'Food'), 200000, '2026-07-01', auth.uid(), 2);
select is((select amount from carries where budget_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 800000::bigint,
  'an expense in a closed period updates its carry');

select close_period('aaaaaaaa-0000-0000-0000-000000000001', '2026-07-24');
select is((select amount from carries where budget_id = 'aaaaaaaa-0000-0000-0000-000000000001' and period_start = '2026-07-24'),
  1800000::bigint, 'the next period carries amount plus what was carried in');
update transactions set amount = 300000, updated_at = 3 where id = 'bbbbbbbb-0000-0000-0000-000000000010';
select results_eq($$ select amount from carries where budget_id = 'aaaaaaaa-0000-0000-0000-000000000001' order by period_start $$,
  $$ values (700000::bigint), (1700000::bigint) $$, 'an edit updates every later carry in the chain');

-- Move rule: Household sends its remainder to Private
update budgets set end_rule = 'move', move_to_budget_id = 'aaaaaaaa-0000-0000-0000-000000000001', updated_at = 2
  where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select close_period('aaaaaaaa-0000-0000-0000-000000000002', '2026-06-25');
select results_eq($$ select kind, amount, to_budget_id from carries where budget_id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  $$ values ('move'::text, 1000000::bigint, 'aaaaaaaa-0000-0000-0000-000000000001'::uuid) $$, 'underspend moves to the target');
select is((select amount from carries where budget_id = 'aaaaaaaa-0000-0000-0000-000000000001' and period_start = '2026-07-24'),
  2700000::bigint, 'the target''s closed period is recomputed with the move');

insert into transactions (id, budget_id, type, category_id, amount, date, created_by, updated_at)
values (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000002', 'expense',
        pg_temp.cat(auth.uid(), 'expense', 'Food'), 1500000, '2026-06-30', auth.uid(), 2);
select results_eq($$ select kind, amount from carries where budget_id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  $$ values ('carry'::text, -500000::bigint) $$, 'overspend always stays in the source (FR-2.7)');
select is((select amount from carries where budget_id = 'aaaaaaaa-0000-0000-0000-000000000001' and period_start = '2026-07-24'),
  1700000::bigint, 'the target loses the move again');

select throws_ok($$ select set_carry_rule(carry_id('aaaaaaaa-0000-0000-0000-000000000001', '2026-06-25'), 'move',
  'aaaaaaaa-0000-0000-0000-000000000002') $$, 'P0001', 'carry_locked', 'older period-end entries are read-only');

-- Archive Household, moving its remainder to Private
select close_period('aaaaaaaa-0000-0000-0000-000000000002',
  (select start_date from period_for('aaaaaaaa-0000-0000-0000-000000000002', current_date)));
select set_config('t.remainder', period_remainder('aaaaaaaa-0000-0000-0000-000000000002',
  (select start_date from period_for('aaaaaaaa-0000-0000-0000-000000000002', current_date)))::text, true);
select archive_budget('aaaaaaaa-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001');
select results_eq($$ select type, amount from transactions where transfer_id is not null order by type $$,
  format($$ values ('transfer_in'::text, %1$s::bigint), ('transfer_out', %1$s) $$, current_setting('t.remainder')),
  'archiving moves the remainder as a transfer pair');

select * from finish();
rollback;
