-- Jobsave: the table that keeps each signed-in user's job list.
-- Run once in the Supabase dashboard: SQL Editor > New query > paste this > Run.
-- Safe to run again.
--
-- One row per job. `job` is the job exactly as the extension stores it. A deleted job stays as a
-- row with deleted = true, so the user's other computers delete it too. `synced_at` is set here
-- on every write; the extension asks for the rows changed since the last one it saw.
--
-- One more row per user, id 'sheets', holds their list of sheets (names and order) as
-- { list: [{ id, name }], updatedAt }; each job's `sheet` names its sheet. It is marked
-- deleted = true so that extension versions before 1.18.0, which know only jobs, skip it.
-- (It needed no change to this file's SQL.)

create table if not exists public.jobs (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id         text        not null,
  job        jsonb,
  updated_at timestamptz not null default now(),
  deleted    boolean     not null default false,
  synced_at  timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create index if not exists jobs_user_synced on public.jobs (user_id, synced_at);

create or replace function public.jobs_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.synced_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists jobs_touch on public.jobs;
create trigger jobs_touch before insert or update on public.jobs
  for each row execute function public.jobs_touch();

-- Row-level security: a signed-in user reaches only their own rows. Nobody else, including
-- people holding the public "anon" key, can read or change them.
alter table public.jobs enable row level security;

drop policy if exists "jobs: read own" on public.jobs;
create policy "jobs: read own" on public.jobs
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "jobs: add own" on public.jobs;
create policy "jobs: add own" on public.jobs
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "jobs: change own" on public.jobs;
create policy "jobs: change own" on public.jobs
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- No delete policy: the extension marks rows deleted instead. Deleting the user's account
-- (Authentication > Users) removes their rows (on delete cascade).

grant select, insert, update on public.jobs to authenticated;

-- Limits, so that no single account can fill the database: a job's id up to 100 characters and
-- the job itself up to 100 kB (a long Notes box is a few kB), and up to 10,000 rows per account
-- (deleted jobs count until the account is deleted). A real job list stays far below both.
alter table public.jobs drop constraint if exists jobs_size;
alter table public.jobs add constraint jobs_size
  check (char_length(id) <= 100 and (job is null or octet_length(job::text) <= 100000));

create or replace function public.jobs_cap() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.jobs j
    where j.user_id in (select distinct a.user_id from added a)
    group by j.user_id
    having count(*) > 10000
  ) then
    raise exception 'This account has reached its limit of 10,000 saved jobs.';
  end if;
  return null;
end;
$$;

drop trigger if exists jobs_cap on public.jobs;
create trigger jobs_cap after insert on public.jobs
  referencing new table as added
  for each statement execute function public.jobs_cap();

-- Settings > Account > Delete account: deletes the signed-in user's account and every row of
-- theirs. It runs with the owner's rights, but only ever on the caller's own account.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in.';
  end if;
  delete from public.jobs where user_id = auth.uid();
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
