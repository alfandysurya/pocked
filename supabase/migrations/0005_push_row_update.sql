-- push_row used INSERT ... ON CONFLICT DO UPDATE for every row. Postgres checks INSERT policies
-- on that statement even when the row exists, so edits failed where only an UPDATE policy
-- applies: your own profile, marking a notice read, and a member with the settings privilege
-- editing the owner's budget. Existing rows are now updated with a plain UPDATE; a row the
-- UPDATE policy hides from the caller is reported as not_allowed instead of silently skipped.
create or replace function public.push_row(t text, r jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare k text := public.sync_key(t); cols text[] := public.sync_columns(t); ex jsonb; n int;
begin
  execute format('select to_jsonb(x) from %I x where %I = $1', t, k)
    into ex using (r ->> k)::uuid;
  if ex is not null and (ex ->> 'updated_at')::bigint > (r ->> 'updated_at')::bigint then
    return jsonb_build_object('table', t, 'id', r ->> k, 'reason', 'stale', 'server_row', ex);
  end if;
  if ex is null then
    execute format(
      'insert into %1$I (%2$I, %3$s) select %2$I, %3$s from jsonb_populate_record(null::%1$I, $1)',
      t, k, array_to_string(cols, ', '))
      using r;
  else
    execute format(
      'update %1$I x set (%3$s) = (select %3$s from jsonb_populate_record(null::%1$I, $1)) where x.%2$I = $2',
      t, k, array_to_string(cols, ', '))
      using r, (r ->> k)::uuid;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  end if;
  return null;
end $$;
