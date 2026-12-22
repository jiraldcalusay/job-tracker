-- Jobsave: credits for writing with AI (cover letters and the rest), and payments for them.
-- Run after schema.sql, in the Supabase dashboard: SQL Editor > New query > paste this > Run.
-- Safe to run again. Only the server (the jobsave-ai and jobsave-pay Edge Functions, with the
-- project's secret key) changes these tables; a signed-in user can only read their own rows.
--
-- Nothing here holds a resume, a job posting or anything written: the server passes those to
-- Anthropic and back to the extension and keeps none of them. It keeps the balance, one row per
-- use (what kind, credits, tokens) and one row per payment.

-- A user's balance. The first request from a signed-in user creates it with the free credits.
create table if not exists public.ai_accounts (
  user_id    uuid        primary key references auth.users (id) on delete cascade,
  credits    integer     not null default 0 check (credits >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per use: the credits taken, and (when done) whether it worked and the tokens it took,
-- to see what writing really costs. A use that failed gave its credits back.
create table if not exists public.ai_uses (
  id            bigint      generated always as identity primary key,
  user_id       uuid        not null references auth.users (id) on delete cascade,
  kind          text        not null,
  credits       integer     not null default 0,
  ok            boolean,
  model         text,
  input_tokens  integer,
  output_tokens integer,
  created_at    timestamptz not null default now()
);
create index if not exists ai_uses_user_time on public.ai_uses (user_id, kind, created_at desc);

-- A PayMongo checkout started from Jobsave: which user and pack its payment is for.
create table if not exists public.checkouts (
  id         text        primary key,
  provider   text        not null,
  user_id    uuid        not null references auth.users (id) on delete cascade,
  pack       text        not null,
  credits    integer     not null,
  amount     integer     not null,
  currency   text        not null,
  created_at timestamptz not null default now()
);

-- Every payment the providers reported, once each (they may report one more than once). Kept for
-- the accounts after the user deletes their Jobsave account, without their user ID or email.
create table if not exists public.payments (
  id          bigint      generated always as identity primary key,
  provider    text        not null,
  provider_id text        not null,
  user_id     uuid        references auth.users (id) on delete set null,
  email       text,
  pack        text,
  credits     integer     not null default 0,
  amount      integer,
  currency    text,
  livemode    boolean,
  granted     boolean     not null default false,
  created_at  timestamptz not null default now(),
  unique (provider, provider_id)
);

alter table public.ai_accounts enable row level security;
alter table public.ai_uses enable row level security;
alter table public.checkouts enable row level security;
alter table public.payments enable row level security;

drop policy if exists "ai_accounts: read own" on public.ai_accounts;
create policy "ai_accounts: read own" on public.ai_accounts
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "ai_uses: read own" on public.ai_uses;
create policy "ai_uses: read own" on public.ai_uses
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "payments: read own" on public.payments;
create policy "payments: read own" on public.payments
  for select to authenticated using (user_id = auth.uid());
-- checkouts: no policy, so only the server reaches them

grant select on public.ai_accounts, public.ai_uses, public.payments to authenticated;

-- The balance, creating it with `p_free` credits the first time.
create or replace function public.ai_account(p_user uuid, p_free integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  left_ integer;
begin
  insert into public.ai_accounts (user_id, credits) values (p_user, greatest(p_free, 0))
    on conflict (user_id) do nothing;
  select credits into left_ from public.ai_accounts where user_id = p_user;
  return left_;
end;
$$;

-- Take the credits for one use, if the user has them and hasn't reached the day's limit for that
-- kind. Returns { use, credits } (the balance after), or { error: 'credits' | 'limit' | 'account' }.
create or replace function public.ai_spend(p_user uuid, p_kind text, p_credits integer, p_daily integer)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  left_  integer;
  use_   bigint;
  recent integer;
begin
  -- one use at a time per user, so two at once can't both pass the checks
  perform 1 from public.ai_accounts where user_id = p_user for update;
  if not found then
    return jsonb_build_object('error', 'account');
  end if;
  select count(*) into recent from public.ai_uses
    where user_id = p_user and kind = p_kind and created_at > now() - interval '1 day';
  if recent >= p_daily then
    return jsonb_build_object('error', 'limit');
  end if;
  update public.ai_accounts set credits = credits - p_credits, updated_at = now()
    where user_id = p_user and credits >= p_credits
    returning credits into left_;
  if not found then
    return jsonb_build_object('error', 'credits');
  end if;
  insert into public.ai_uses (user_id, kind, credits) values (p_user, p_kind, p_credits)
    returning id into use_;
  return jsonb_build_object('use', use_, 'credits', left_);
end;
$$;

-- A use is done: record how it went, and give its credits back if it failed. Returns the
-- balance. Only once per use.
create or replace function public.ai_finish(p_use bigint, p_ok boolean, p_model text, p_input integer, p_output integer)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  who   uuid;
  spent integer;
  left_ integer;
begin
  update public.ai_uses set ok = p_ok, model = p_model, input_tokens = p_input, output_tokens = p_output
    where id = p_use and ok is null
    returning user_id, credits into who, spent;
  if not found then
    return null;
  end if;
  if not p_ok and spent > 0 then
    update public.ai_accounts set credits = credits + spent, updated_at = now()
      where user_id = who returning credits into left_;
  else
    select credits into left_ from public.ai_accounts where user_id = who;
  end if;
  return left_;
end;
$$;

-- A payment reported by PayMongo or Freemius: recorded once, and its credits added to the user's
-- balance (when the user is known). Returns { duplicate } or { recorded, granted, credits }.
create or replace function public.ai_record_payment(
  p_provider text, p_provider_id text, p_user uuid, p_email text, p_pack text,
  p_credits integer, p_amount integer, p_currency text, p_livemode boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pay   bigint;
  left_ integer;
begin
  insert into public.payments (provider, provider_id, user_id, email, pack, credits, amount, currency, livemode)
    values (p_provider, p_provider_id, p_user, p_email, p_pack, coalesce(p_credits, 0), p_amount, p_currency, p_livemode)
    on conflict (provider, provider_id) do nothing
    returning id into pay;
  if pay is null then
    return jsonb_build_object('duplicate', true);
  end if;
  if p_user is null or coalesce(p_credits, 0) <= 0 then
    return jsonb_build_object('recorded', true, 'granted', false);
  end if;
  insert into public.ai_accounts (user_id, credits) values (p_user, 0) on conflict (user_id) do nothing;
  update public.ai_accounts set credits = credits + p_credits, updated_at = now()
    where user_id = p_user returning credits into left_;
  update public.payments set granted = true where id = pay;
  return jsonb_build_object('recorded', true, 'granted', true, 'credits', left_);
end;
$$;

-- The user with this email (Freemius reports the buyer's email, not a Jobsave user).
create or replace function public.ai_user_by_email(p_email text) returns uuid
language sql security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(p_email) order by created_at limit 1;
$$;

-- Only the server may call these.
revoke execute on function public.ai_account(uuid, integer) from public, anon, authenticated;
revoke execute on function public.ai_spend(uuid, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.ai_finish(bigint, boolean, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.ai_record_payment(text, text, uuid, text, text, integer, integer, text, boolean) from public, anon, authenticated;
revoke execute on function public.ai_user_by_email(text) from public, anon, authenticated;
grant execute on function public.ai_account(uuid, integer) to service_role;
grant execute on function public.ai_spend(uuid, text, integer, integer) to service_role;
grant execute on function public.ai_finish(bigint, boolean, text, integer, integer) to service_role;
grant execute on function public.ai_record_payment(text, text, uuid, text, text, integer, integer, text, boolean) to service_role;
grant execute on function public.ai_user_by_email(text) to service_role;

-- A deleted account's payments stay for the accounts, without its email.
create or replace function public.ai_forget_payer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.payments set email = null where user_id = old.id;
  return old;
end;
$$;

drop trigger if exists ai_forget_payer on auth.users;
create trigger ai_forget_payer before delete on auth.users
  for each row execute function public.ai_forget_payer();
