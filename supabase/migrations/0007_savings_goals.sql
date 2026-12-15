-- Savings goals: a budget can carry a target amount and an optional target date. Everything else
-- (amount per period, carries, sharing, move-to, plan) stays the same budget machinery. A goal always
-- carries over, so what is saved keeps adding up from period to period.
alter table public.budgets
  add column goal_amount bigint check (goal_amount is null or goal_amount > 0),
  add column goal_date date,
  add constraint budgets_goal_carries check (goal_amount is null or end_rule = 'carry');
