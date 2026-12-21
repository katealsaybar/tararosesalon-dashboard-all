-- 21 Dec 2026 (Kate: "ausin mo na yung emailing"): the same "I rang it up" tap also emails the card to the gifter when she has an email on file.
-- Builds on gift_auto_send.sql. A second job per gift, channel 'email', with the card PDF attached. Sent by gift-send-worker over Gmail SMTP (nodemailer, port 465) like the
-- payslip and complaint mailers, from the mailbox in the secrets GIFT_SMTP_USER and GIFT_SMTP_PASS (that mailbox's Google App Password). No default sender: payroll@ is for payslips only.
-- SWITCH: gift_send_config.email_enabled = false to start. While it is false no email job is made. If it is on and the password secret is missing, the job is "skipped" with a note
-- on the gift saying so, and WhatsApp is not held up. Rollback: migrations/gift_auto_send_email_ROLLBACK.sql

alter table public.gift_send_config add column if not exists email_enabled boolean not null default false;
alter table public.gift_send_jobs add column if not exists email text;
alter table public.gift_send_jobs drop constraint if exists gift_send_jobs_channel_check;
alter table public.gift_send_jobs add constraint gift_send_jobs_channel_check check (channel in ('whatsapp', 'email'));

create or replace function public.gift_send_request(p_code text, p_file text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.gifts; cfg public.gift_send_config; ph text; em text; j public.gift_send_jobs; me text := public.kb_me_email(); wa jsonb := null; ml jsonb := null;
begin
  if not public.gift_can_sell() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  select * into g from public.gifts where code = p_code and status = 'saved';
  if not found then raise exception 'No such gift'; end if;
  if p_file is distinct from p_code || '.pdf' then raise exception 'Wrong card file'; end if;
  select * into cfg from public.gift_send_config where id = 1;
  if not cfg.enabled then return jsonb_build_object('state', 'off'); end if;
  ph := public.gift_send_phone(g.giver_phone);
  em := nullif(btrim(coalesce(g.giver_email, '')), '');
  if em is not null and em !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then em := null; end if;

  if coalesce(cfg.template, '') <> '' then
    if ph is null then
      wa := jsonb_build_object('state', 'nophone');
    else
      j := null;
      insert into public.gift_send_jobs (gift_id, channel, phone, giver_name, first_name, expiry_text, file_path, dry, requested_by)
      values (g.id, 'whatsapp', ph, g.giver_name, coalesce(nullif(split_part(btrim(g.giver_name), ' ', 1), ''), 'there'),
              coalesce(to_char(g.expires_on, 'FMDD FMMonth YYYY'), g.expires_text, ''), p_file, cfg.dry_run, me)
      on conflict (gift_id, channel) where status in ('queued', 'sending', 'sent') do nothing
      returning * into j;
      if j.id is null then
        select * into j from public.gift_send_jobs where gift_id = g.id and channel = 'whatsapp' and status in ('queued', 'sending', 'sent') order by id desc limit 1;
      end if;
      wa := jsonb_build_object('state', j.status, 'id', j.id);
    end if;
  end if;

  if cfg.email_enabled and em is not null then
    j := null;
    insert into public.gift_send_jobs (gift_id, channel, phone, email, giver_name, first_name, expiry_text, file_path, dry, requested_by)
    values (g.id, 'email', coalesce(ph, ''), em, g.giver_name, coalesce(nullif(split_part(btrim(g.giver_name), ' ', 1), ''), 'there'),
            coalesce(to_char(g.expires_on, 'FMDD FMMonth YYYY'), g.expires_text, ''), p_file, cfg.dry_run, me)
    on conflict (gift_id, channel) where status in ('queued', 'sending', 'sent') do nothing
    returning * into j;
    if j.id is null then
      select * into j from public.gift_send_jobs where gift_id = g.id and channel = 'email' and status in ('queued', 'sending', 'sent') order by id desc limit 1;
    end if;
    ml := jsonb_build_object('state', j.status, 'id', j.id);
  end if;

  if wa is null and ml is null then return jsonb_build_object('state', 'off'); end if;
  -- the top-level state is WhatsApp's unless it has no number and the email went in instead
  return jsonb_build_object('state', case when wa is not null and wa ->> 'state' <> 'nophone' then wa ->> 'state' when ml is not null then ml ->> 'state' else wa ->> 'state' end,
                            'whatsapp', wa, 'email', ml);
end $$;

create or replace function public.gift_send_status(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare w public.gift_send_jobs; m public.gift_send_jobs; gid bigint;
begin
  if not public.gift_can_sell() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  select id into gid from public.gifts where code = p_code;
  if gid is null then return jsonb_build_object('state', 'none'); end if;
  select * into w from public.gift_send_jobs where gift_id = gid and channel = 'whatsapp' order by id desc limit 1;
  select * into m from public.gift_send_jobs where gift_id = gid and channel = 'email' order by id desc limit 1;
  if w.id is null and m.id is null then return jsonb_build_object('state', 'none'); end if;
  return jsonb_build_object('state', 'some',
    'whatsapp', case when w.id is null then null else jsonb_build_object('state', w.status, 'dry', w.dry, 'error', w.error, 'sent_at', w.sent_at, 'phone', w.phone) end,
    'email', case when m.id is null then null else jsonb_build_object('state', m.status, 'dry', m.dry, 'error', m.error, 'sent_at', m.sent_at, 'to', m.email) end);
end $$;

drop function if exists public.gift_send_claim();
create or replace function public.gift_send_claim() returns table (id bigint, channel text, phone text, email text, giver_name text, first_name text, expiry_text text, file_path text, dry boolean,
  channel_id int, template text, language text, body_text text)
language plpgsql security definer set search_path = '' as $$
declare cfg public.gift_send_config;
begin
  select * into cfg from public.gift_send_config where gift_send_config.id = 1;
  if not cfg.enabled then return; end if;
  return query
  with c as (
    update public.gift_send_jobs s set status = 'sending', attempts = s.attempts + 1
     where s.id in (select s2.id from public.gift_send_jobs s2
                     where s2.status = 'queued' and s2.next_try_at <= now()
                       and ((s2.channel = 'whatsapp' and coalesce(cfg.template, '') <> '') or (s2.channel = 'email' and cfg.email_enabled))
                     order by s2.id limit 10 for update skip locked)
    returning s.id, s.channel, s.phone, s.email, s.giver_name, s.first_name, s.expiry_text, s.file_path, s.dry)
  select c.id, c.channel, c.phone, c.email, c.giver_name, c.first_name, c.expiry_text, c.file_path, c.dry, cfg.channel_id, cfg.template, cfg.language, cfg.body_text from c;
end $$;

create or replace function public.gift_send_finish(p_id bigint, p_status text, p_error text default null, p_message_id text default null, p_contact_id bigint default null, p_retry_min int default 5) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.gift_send_jobs; st text := p_status; d text; via text;
begin
  select * into j from public.gift_send_jobs where id = p_id;
  if not found then return; end if;
  via := case when j.channel = 'email' then 'by email to ' || coalesce(j.email, '') else 'on WhatsApp' end;
  if st = 'queued' and j.attempts >= 3 then st := 'failed'; end if;
  update public.gift_send_jobs set status = st, error = left(p_error, 300), message_id = coalesce(p_message_id, message_id), contact_id = coalesce(p_contact_id, contact_id),
         next_try_at = case when st = 'queued' then now() + make_interval(mins => p_retry_min) else next_try_at end,
         sent_at = case when st = 'sent' then now() else sent_at end
   where id = p_id;
  if st = 'sent' then
    d := case when p_message_id = 'dry-run' then 'Dry run: the card to ' || j.giver_name || ' ' || via || ' was NOT really sent.' else 'Card sent to ' || j.giver_name || ' ' || via || ' by the system.' end;
    insert into public.gift_events (gift_id, kind, by_name, detail) values (j.gift_id, case when p_message_id = 'dry-run' then 'note' else 'sent' end, 'System', left(d, 300));
  elsif st in ('failed', 'skipped') then
    insert into public.gift_events (gift_id, kind, by_name, detail)
    values (j.gift_id, 'note', 'System', left('Card was not sent automatically ' || via || ': ' || coalesce(p_error, st) || ' Send it by hand.', 300));
  end if;
end $$;

revoke all on function public.gift_send_request(text, text), public.gift_send_status(text), public.gift_send_claim(), public.gift_send_finish(bigint, text, text, text, bigint, int) from public, anon, authenticated;
grant execute on function public.gift_send_request(text, text), public.gift_send_status(text) to authenticated;
grant execute on function public.gift_send_claim(), public.gift_send_finish(bigint, text, text, text, bigint, int) to service_role;
