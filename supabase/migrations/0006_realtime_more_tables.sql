-- Realtime also nudges pulls for paydays, invites, incomes, notices and profiles, so a
-- second device sees a new payday, an invite, its plan income or a notice within seconds
-- instead of at the next one-minute pull. Payloads are still never trusted as data.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['budget_paydays', 'budget_invites', 'incomes', 'notices', 'profiles'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                     and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
