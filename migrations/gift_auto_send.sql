-- 21 Dec 2026 (Kate: "dapat auto send na yan pag na ring up na ni recep / call centre", then "Oo, tap to send").
-- When the front desk or call centre taps "I rang it up" on Sell a gift, the system sends the gift card to the gifter on WhatsApp (respond.io, the call centre brand number),
-- so nobody sends it by hand. The page saves the card as a PDF in the private bucket gift-cards, then asks for the send; the edge function gift-send-worker does it.
--
-- SWITCHES (public.gift_send_config, one row): enabled = false and dry_run = true to start. While enabled is false nothing is queued and the page tells the person to send it by hand.
-- While dry_run is true a job goes through the queue and is marked sent as "dry-run", and nothing is posted to respond.io. Kate turns it live only after the WhatsApp template is approved.
-- No double sends: one live job per gift and channel (unique index). A send that respond.io refuses for good is failed and not retried; a connection that drops mid-send is failed, never re-sent.
-- Rollback: migrations/gift_auto_send_ROLLBACK.sql

-- 1. The private bucket for the card files. Only people who can sell gifts add or read them. The worker reads with the service role and hands respond.io a signed link that lasts one day.
insert into storage.buckets (id, name, public) values ('gift-cards', 'gift-cards', false) on conflict (id) do nothing;
drop policy if exists gift_cards_read on storage.objects;
drop policy if exists gift_cards_add on storage.objects;
drop policy if exists gift_cards_change on storage.objects;
create policy gift_cards_read on storage.objects for select
  using (bucket_id = 'gift-cards' and public.gift_can_sell());
create policy gift_cards_add on storage.objects for insert
  with check (bucket_id = 'gift-cards' and public.gift_can_sell() and name ~ '^TRG-[A-Z0-9]{6}\.pdf$');
create policy gift_cards_change on storage.objects for update
  using (bucket_id = 'gift-cards' and public.gift_can_sell() and name ~ '^TRG-[A-Z0-9]{6}\.pdf$')
  with check (bucket_id = 'gift-cards' and public.gift_can_sell() and name ~ '^TRG-[A-Z0-9]{6}\.pdf$');

-- 2. The switches and the template.
create table if not exists public.gift_send_config (
  id         int primary key default 1 check (id = 1),
  enabled    boolean not null default false,
  dry_run    boolean not null default true,
  channel_id int not null default 572200,                 -- the call centre WhatsApp Brand Account in respond.io, the same number the blasts use
  template   text not null default '',                    -- the approved WhatsApp template name (filled in when Meta approves it)
  language   text not null default 'en',
  body_text  text not null default 'Hi {{1}}, your gift card from Tara Rose Salons is attached, ready for you to pass on. It has everything your friend needs to book. It can be used on or before {{2}}. Gift terms: https://www.tararosesalon.com/en/ae/gift-terms/',
  updated_at timestamptz not null default now()
);
insert into public.gift_send_config (id) values (1) on conflict (id) do nothing;
alter table public.gift_send_config enable row level security;   -- no policies: read and written only through the functions below and by the service role

-- 3. The queue.
create table if not exists public.gift_send_jobs (
  id           bigserial primary key,
  gift_id      bigint not null references public.gifts(id) on delete cascade,
  channel      text not null default 'whatsapp' check (channel in ('whatsapp')),
  phone        text not null,                              -- +country code, digits only after it
  giver_name   text not null,
  first_name   text not null,
  expiry_text  text not null,
  file_path    text not null,                              -- in the gift-cards bucket
  status       text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  dry          boolean not null default false,
  error        text,
  message_id   text,
  contact_id   bigint,
  attempts     int not null default 0,
  requested_by text,
  requested_at timestamptz not null default now(),
  next_try_at  timestamptz not null default now(),
  sent_at      timestamptz
);
create unique index if not exists gift_send_one_live_job on public.gift_send_jobs (gift_id, channel) where status in ('queued', 'sending', 'sent');
alter table public.gift_send_jobs enable row level security;

-- 4. A phone number as the front desk types it, made into +country code. Null when it cannot be one.
create or replace function public.gift_send_phone(p text) returns text language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(p, ''), '[\s\-().]', '', 'g');
begin
  if d ~ '^\+[1-9][0-9]{7,14}$' then return d; end if;
  if d ~ '^009715[0-9]{8}$' then return '+' || substr(d, 3); end if;
  if d ~ '^05[0-9]{8}$' then return '+971' || substr(d, 2); end if;
  if d ~ '^009[0-9]{10,14}$' then return '+' || substr(d, 3); end if;
  return null;
end $$;

-- 5. The page asks for the send (after the card file is in the bucket). Returns what happened so the page can say so.
create or replace function public.gift_send_request(p_code text, p_file text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.gifts; cfg public.gift_send_config; ph text; j public.gift_send_jobs; me text := public.kb_me_email();
begin
  if not public.gift_can_sell() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  select * into g from public.gifts where code = p_code and status = 'saved';
  if not found then raise exception 'No such gift'; end if;
  if p_file is distinct from p_code || '.pdf' then raise exception 'Wrong card file'; end if;
  select * into cfg from public.gift_send_config where id = 1;
  if not cfg.enabled or coalesce(cfg.template, '') = '' then return jsonb_build_object('state', 'off'); end if;
  ph := public.gift_send_phone(g.giver_phone);
  if ph is null then return jsonb_build_object('state', 'nophone'); end if;
  insert into public.gift_send_jobs (gift_id, phone, giver_name, first_name, expiry_text, file_path, dry, requested_by)
  values (g.id, ph, g.giver_name, coalesce(nullif(split_part(btrim(g.giver_name), ' ', 1), ''), 'there'),
          coalesce(to_char(g.expires_on, 'FMDD FMMonth YYYY'), g.expires_text, ''), p_file, cfg.dry_run, me)
  on conflict (gift_id, channel) where status in ('queued', 'sending', 'sent') do nothing
  returning * into j;
  if j.id is null then
    select * into j from public.gift_send_jobs where gift_id = g.id and channel = 'whatsapp' and status in ('queued', 'sending', 'sent') order by id desc limit 1;
  end if;
  return jsonb_build_object('state', j.status, 'id', j.id);
end $$;

-- 6. What the page shows while it waits, and after.
create or replace function public.gift_send_status(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare j public.gift_send_jobs;
begin
  if not public.gift_can_sell() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  select j2.* into j from public.gift_send_jobs j2 join public.gifts g on g.id = j2.gift_id
   where g.code = p_code order by j2.id desc limit 1;
  if not found then return jsonb_build_object('state', 'none'); end if;
  return jsonb_build_object('state', j.status, 'dry', j.dry, 'error', j.error, 'sent_at', j.sent_at, 'phone', j.phone);
end $$;

-- 7. For the worker only (service role): take the queued jobs, and write down how each went.
create or replace function public.gift_send_claim() returns table (id bigint, phone text, giver_name text, first_name text, expiry_text text, file_path text, dry boolean,
  channel_id int, template text, language text, body_text text)
language plpgsql security definer set search_path = '' as $$
declare cfg public.gift_send_config;
begin
  select * into cfg from public.gift_send_config where gift_send_config.id = 1;
  if not cfg.enabled or coalesce(cfg.template, '') = '' then return; end if;
  return query
  with c as (
    update public.gift_send_jobs s set status = 'sending', attempts = s.attempts + 1
     where s.id in (select s2.id from public.gift_send_jobs s2 where s2.status = 'queued' and s2.next_try_at <= now() order by s2.id limit 10 for update skip locked)
    returning s.id, s.phone, s.giver_name, s.first_name, s.expiry_text, s.file_path, s.dry)
  select c.id, c.phone, c.giver_name, c.first_name, c.expiry_text, c.file_path, c.dry, cfg.channel_id, cfg.template, cfg.language, cfg.body_text from c;
end $$;

create or replace function public.gift_send_finish(p_id bigint, p_status text, p_error text default null, p_message_id text default null, p_contact_id bigint default null, p_retry_min int default 5) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.gift_send_jobs; st text := p_status; d text;
begin
  select * into j from public.gift_send_jobs where id = p_id;
  if not found then return; end if;
  if st = 'queued' and j.attempts >= 3 then st := 'failed'; end if;
  update public.gift_send_jobs set status = st, error = left(p_error, 300), message_id = coalesce(p_message_id, message_id), contact_id = coalesce(p_contact_id, contact_id),
         next_try_at = case when st = 'queued' then now() + make_interval(mins => p_retry_min) else next_try_at end,
         sent_at = case when st = 'sent' then now() else sent_at end
   where id = p_id;
  if st = 'sent' then
    d := case when p_message_id = 'dry-run' then 'Dry run: the card to ' || j.giver_name || ' was NOT really sent.' else 'Card sent to ' || j.giver_name || ' on WhatsApp by the system.' end;
    insert into public.gift_events (gift_id, kind, by_name, detail) values (j.gift_id, case when p_message_id = 'dry-run' then 'note' else 'sent' end, 'System', d);
  elsif st in ('failed', 'skipped') then
    insert into public.gift_events (gift_id, kind, by_name, detail) values (j.gift_id, 'note', 'System', left('Card was not sent automatically: ' || coalesce(p_error, st) || ' Send it by hand.', 300));
  end if;
end $$;

-- Who may call what. The page may ask and look; only the service role may claim and finish.
revoke all on function public.gift_send_request(text, text), public.gift_send_status(text), public.gift_send_claim(), public.gift_send_finish(bigint, text, text, text, bigint, int), public.gift_send_phone(text) from public, anon, authenticated;   -- Supabase grants new functions to authenticated by default, so it is revoked by name
grant execute on function public.gift_send_request(text, text), public.gift_send_status(text) to authenticated;
grant execute on function public.gift_send_claim(), public.gift_send_finish(bigint, text, text, text, bigint, int), public.gift_send_phone(text) to service_role;
