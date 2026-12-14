-- Private app: only emails in public.allowed_emails can create an account (email code or Google).
-- Add your own email in the SQL editor, never in the repo:
--   insert into public.allowed_emails (email) values ('you@example.com');
-- Invites add rows with source = 'invite'; those are removed again by drop_unused_allowlist()
-- once nobody needs them. Rows added by hand (source = 'admin') are never removed.

create table if not exists public.allowed_emails (
  email citext primary key,
  source text not null default 'admin' check (source in ('admin', 'invite')),
  created_at timestamptz not null default now()
);
alter table public.allowed_emails enable row level security; -- no policies: clients can't read or write it
revoke all on public.allowed_emails from anon, authenticated;

create or replace function public.enforce_email_allowlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.allowed_emails a where a.email = new.email::citext) then
    raise exception 'Email not allowed: this app is private';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_email_allowlist on auth.users;
create trigger enforce_email_allowlist
  before insert on auth.users
  for each row execute function public.enforce_email_allowlist();

-- First sign-in: profile plus the three default category lists (budget, expense, top-up).
create or replace function public.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  insert into profiles (user_id, email, display_name, avatar_url, updated_at)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
          new.raw_user_meta_data ->> 'avatar_url', now_ms);

  insert into categories (id, owner_id, type, name, sort, updated_at)
  select gen_random_uuid(), new.id, d.type, d.name, d.sort, now_ms
  from (values
    ('budget','Needs',0),('budget','Wants',1),('budget','Savings',2),('budget','Debt',3),
    ('expense','Food',0),('expense','Transport',1),('expense','Bills',2),
    ('expense','Shopping',3),('expense','Health',4),('expense','Other',5),
    ('topup','Salary',0),('topup','Bonus',1),('topup','Gift',2),
    ('topup','Refund',3),('topup','Transfer',4)
  ) as d(type, name, sort);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.on_auth_user_created();

revoke execute on function public.enforce_email_allowlist() from public, anon, authenticated;
revoke execute on function public.on_auth_user_created() from public, anon, authenticated;
