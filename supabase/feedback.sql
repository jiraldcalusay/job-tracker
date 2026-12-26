-- Jobsave: the Feedback form on the Jobsave page. A message is checked here, kept in the table
-- `feedback` and mailed to Jobsave's inbox. The steps are in the README ("Feedback by email"):
--   1. Run this file in the Supabase dashboard: SQL Editor > New query > paste this > Run.
--      Safe to run again.
--   2. Add the key that sends the mail to Supabase's Vault, under the name resend_api_key. Until
--      then the form offers to write an email instead.
--
-- The form is open to everyone, signed in or not, so anyone can call send_feedback with the
-- project's public key. What keeps that from being misused:
--   - mail goes only to the address in feedback_mail() below, never to one from a message;
--   - it is plain text of a limited length, without control or text-direction characters;
--   - a sender gets 3 messages in 10 minutes and 10 a day, and everyone together 60 a day (the free
--     mail account sends 100 a day), one at a time;
--   - web pages can't send for their visitors: a browser says where a request comes from, and only
--     the extension passes;
--   - nobody can read the messages through the public key: only the project's owner can.
-- A sender is known only by a scrambled form of their internet address, cleared after a day.
--
-- To switch the form off:  revoke execute on function public.send_feedback from anon, authenticated;

-- a safe for the mail key (most projects have it already); requests to the web, to send the mail; and
-- a clock, to run feedback_tidy() every hour
create extension if not exists supabase_vault cascade;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

create table if not exists public.feedback (
  id           uuid        primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  kind         text        not null check (kind in ('problem', 'idea', 'other')),
  message      text        not null check (char_length(message) between 10 and 2000),
  reply_to     text        not null default '' check (char_length(reply_to) <= 254),
  details      text        not null default '' check (char_length(details) <= 300),
  sender       text,       -- the scrambled address, until feedback_tidy() clears it
  mailed_at    timestamptz,
  tries        integer     not null default 0,
  tried_at     timestamptz,
  mail_request bigint,     -- pg_net's number for the request that mails it
  mail_error   text        -- why the last try failed
);

create index if not exists feedback_recent on public.feedback (created_at);

-- Nobody reaches the table with the public key: no policy lets anyone in, and no rights are given.
alter table public.feedback enable row level security;
revoke all on public.feedback from public, anon, authenticated;

-- What the addresses are scrambled with: random, made once, and known only to the database.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'jobsave_feedback_salt') then
    perform vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text, 'jobsave_feedback_salt',
      'Jobsave feedback: scrambles the senders'' addresses');
  end if;
end;
$$;

-- Mail one message to Jobsave's inbox, through Resend (resend.com). Without a domain of your own,
-- Resend sends from onboarding@resend.dev, and only to the address the Resend account was made with.
create or replace function public.feedback_mail(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c_from constant text := 'Jobsave feedback <onboarding@resend.dev>';
  c_to   constant text := 'jobsave.app@gmail.com';
  f       public.feedback;
  api_key text;
  label   text;
  request bigint;
begin
  select * into f from public.feedback where id = p_id;
  select btrim(decrypted_secret, E' \t\r\n') into api_key from vault.decrypted_secrets where name = 'resend_api_key';
  if f.id is null or coalesce(api_key, '') = '' then return; end if;
  label := case f.kind when 'problem' then 'Problem' when 'idea' then 'Idea' else 'Message' end;
  select net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || api_key,
      'Content-Type', 'application/json',
      'Idempotency-Key', 'jobsave-feedback-' || f.id), -- a second try never becomes a second mail
    body := jsonb_strip_nulls(jsonb_build_object(
      'from', c_from,
      'to', c_to,
      'reply_to', nullif(f.reply_to, ''),
      'subject', label || ': ' || left(regexp_replace(f.message, '\s+', ' ', 'g'), 70)
        || case when char_length(f.message) > 70 then '…' else '' end,
      'text', f.message || E'\n\n--\n'
        || case when f.reply_to = '' then 'No reply address was given.'
             else 'Reply address: ' || f.reply_to || ' (typed by the sender, not checked)' end
        || case when f.details = '' then '' else E'\n' || f.details end
        || E'\nSent with Jobsave''s feedback form ' || to_char(f.created_at at time zone 'UTC', 'FMDD Mon YYYY, HH24:MI') || ' UTC.'
        || E'\nAnyone can use the form, so be careful with links in it.')),
    timeout_milliseconds := 15000) into request;
  update public.feedback set tries = tries + 1, tried_at = now(), mail_request = request where id = p_id;
end;
$$;

-- The form calls this (extension/feedback.js). Answers { "ok": true }, or { "ok": false, "code": … }:
--   setup    there's no mail key yet          message  the text is too short or too long
--   email    that isn't an email address      limit    this sender has sent enough for now
--   full     everyone together has            busy     another message is being taken: try again
--   origin   sent by a web page
-- p_kind 'check' only tells whether the form is set up; it keeps nothing.
create or replace function public.send_feedback(p_kind text, p_message text, p_reply_to text default '', p_details text default '')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  -- control characters (not tab or line break) and the ones that turn the text's direction
  c_odd constant text := '[\u0001-\u0008\u000B-\u001F\u007F-\u009F\u200E\u200F\u2028-\u202E\u2066-\u2069\uFEFF]';
  headers jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  origin  text := coalesce(headers ->> 'origin', '');
  v_message text;
  v_reply   text;
  v_details text;
  address   text;
  who       text;
  salt      text;
  lately    integer;
  today     integer;
  v_id      uuid;
begin
  if origin <> '' and origin not like 'chrome-extension://%' then
    return jsonb_build_object('ok', false, 'code', 'origin');
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'resend_api_key' and btrim(decrypted_secret, E' \t\r\n') <> '') then
    return jsonb_build_object('ok', false, 'code', 'setup');
  end if;
  if p_kind = 'check' then return jsonb_build_object('ok', true); end if;

  -- far too long: not worth cleaning
  if char_length(coalesce(p_message, '')) > 10000 or char_length(coalesce(p_reply_to, '')) > 1000 or char_length(coalesce(p_details, '')) > 1000 then
    return jsonb_build_object('ok', false, 'code', 'message');
  end if;
  v_message := btrim(regexp_replace(regexp_replace(coalesce(p_message, ''), E'\r\n?', E'\n', 'g'), c_odd, '', 'g'), E' \t\n');
  v_reply := btrim(regexp_replace(coalesce(p_reply_to, ''), c_odd, '', 'g'));
  v_details := left(btrim(regexp_replace(regexp_replace(coalesce(p_details, ''), c_odd, '', 'g'), '\s+', ' ', 'g')), 300);
  if char_length(v_message) not between 10 and 2000 then
    return jsonb_build_object('ok', false, 'code', 'message');
  end if;
  if v_reply <> '' and (char_length(v_reply) > 254 or v_reply !~ '^[^\s@<>()\[\],;:"\\]+@[^\s@<>()\[\],;:"\\.]+(\.[^\s@<>()\[\],;:"\\.]+)+$') then
    return jsonb_build_object('ok', false, 'code', 'email');
  end if;

  -- one at a time, so the counts below are right; whoever comes second tries again
  if not pg_try_advisory_xact_lock(hashtext('jobsave feedback')) then
    return jsonb_build_object('ok', false, 'code', 'busy');
  end if;

  -- The sender: Cloudflare, in front of Supabase, says which address a request really came from. The
  -- other header can be made up, but then the limit for everyone still holds. A home connection has a
  -- whole block of the newer addresses (IPv6 /64), so the block counts as one.
  address := btrim(coalesce(nullif(headers ->> 'cf-connecting-ip', ''), split_part(headers ->> 'x-forwarded-for', ',', 1), ''));
  begin
    if family(address::inet) = 6 then address := network(set_masklen(address::inet, 64))::text; end if;
  exception when others then
    address := left(address, 100); -- not an address: taken as it is
  end;
  select decrypted_secret into salt from vault.decrypted_secrets where name = 'jobsave_feedback_salt';
  who := encode(sha256(convert_to(coalesce(salt, '') || address, 'UTF8')), 'hex');

  -- the same message again, as after a lost answer: it has been sent
  if exists (select 1 from public.feedback where sender = who and message = v_message and created_at > now() - interval '1 day') then
    return jsonb_build_object('ok', true);
  end if;
  select count(*) filter (where sender = who and created_at > now() - interval '10 minutes'),
         count(*) filter (where sender = who)
    into lately, today
    from public.feedback where created_at > now() - interval '1 day';
  if lately >= 3 or today >= 10 then
    return jsonb_build_object('ok', false, 'code', 'limit');
  end if;
  if (select count(*) from public.feedback where created_at > now() - interval '1 day') >= 60 then
    return jsonb_build_object('ok', false, 'code', 'full');
  end if;

  insert into public.feedback (kind, message, reply_to, details, sender)
    values (case when p_kind in ('problem', 'idea') then p_kind else 'other' end, v_message, v_reply, v_details, who)
    returning id into v_id;
  perform public.feedback_mail(v_id);
  return jsonb_build_object('ok', true);
end;
$$;

-- Every hour: note which mails went out, try the others again (up to 5 times), and clear up. A
-- message that couldn't be mailed stays in the table with the reason, for 12 months like the others.
create or replace function public.feedback_tidy() returns void
language plpgsql security definer set search_path = '' as $$
declare
  again uuid;
begin
  update public.feedback f
     set mailed_at = case when r.status_code between 200 and 299 then coalesce(r.created, now()) end,
         mail_error = case when r.status_code between 200 and 299 then null
           else left(coalesce(r.error_msg, r.status_code || ' ' || coalesce(r.content, ''), 'no answer'), 300) end,
         mail_request = null
    from net._http_response r
   where r.id = f.mail_request and f.mailed_at is null;
  for again in
    select id from public.feedback
     where mailed_at is null and tries < 5 and created_at > now() - interval '3 days'
       -- it failed, or its answer never came
       and (mail_request is null or tried_at < now() - interval '2 hours')
     order by created_at limit 20
  loop
    perform public.feedback_mail(again);
  end loop;
  update public.feedback set sender = null where sender is not null and created_at < now() - interval '1 day';
  delete from public.feedback where created_at < now() - interval '12 months';
end;
$$;

-- Only send_feedback is for the public key; the other two are the database's own.
revoke execute on function public.feedback_mail(uuid) from public, anon, authenticated;
revoke execute on function public.feedback_tidy() from public, anon, authenticated;
revoke execute on function public.send_feedback(text, text, text, text) from public;
grant execute on function public.send_feedback(text, text, text, text) to anon, authenticated;

-- 17 minutes past every hour. Running this file again keeps a single job of this name.
select cron.schedule('jobsave-feedback', '17 * * * *', 'select public.feedback_tidy()');
