-- Deleting a budget or goal (Alfandy, 2026-12-15). Until now a budget could only be archived (FR-2.12).
-- Delete hides it for good: it leaves every member's list, its records leave history and reports, and it frees a
-- slot under the 10-budget cap. The rows stay in the database (soft delete), so other budgets keep their side of
-- any money moved to or from it, and clients learn about it through the normal pull of budget_members.

alter table public.budgets add column deleted_at timestamptz;

create or replace function public.delete_budget(budget_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  b uuid := delete_budget.budget_id; bud budgets; ms bigint := now_ms(); src record; m record;
begin
  select * into bud from budgets where id = b;
  if bud.id is null or bud.owner_id <> auth.uid() then
    raise exception 'owner_only' using errcode = 'P0001';
  end if;
  if bud.deleted_at is not null then return; end if;

  update budgets set deleted_at = now(), archived_at = coalesce(archived_at, now()), updated_at = ms where id = b;

  -- Other members are told it is gone; then every membership ends, which takes it off every list
  for m in select user_id from budget_members where budget_members.budget_id = b and role = 'member' and removed_at is null loop
    insert into notices (user_id, kind, budget_id, payload, updated_at)
    values (m.user_id, 'removed', b, jsonb_build_object('budget', bud.name, 'deleted', true), ms);
  end loop;
  update budget_members set removed_at = now(), updated_at = ms
    where budget_members.budget_id = b and removed_at is null;

  -- Budgets that sent their leftovers here carry them over instead
  for src in select * from budgets where move_to_budget_id = b and archived_at is null loop
    update budgets set end_rule = 'carry', move_to_budget_id = null, updated_at = ms where id = src.id;
    insert into notices (user_id, kind, budget_id, payload, updated_at)
    values (src.owner_id, 'move_fallback', src.id,
            jsonb_build_object('archived_budget', bud.name, 'budget', src.name, 'deleted', true), ms);
  end loop;
end $$;

revoke all on function public.delete_budget(uuid) from public, anon;
grant execute on function public.delete_budget(uuid) to authenticated;
