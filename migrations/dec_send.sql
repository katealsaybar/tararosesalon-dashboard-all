-- December smoothing blast: send from the site (Kate, 11 Dec 2026: "then fix!!!"). The twin of migrations/hair_rhythm_send.sql (itself the twin of nov_send.sql) for the
-- December smoothing list in dec_blast_list (migrations/dec_smoothing_list.sql): the 1,853 clients with left_out null. One message each, template tr_dec_smoothing_v5, from ONE
-- number, the call centre WhatsApp Brand Account (respond.io channel 572200), about 100 every 30 minutes, 11:30 am to 4:00 pm Dubai time. {{1}} is her first name and {{2}} is
-- "Salons", so it reads "Tara Rose Salons". The header photo is a file on the site (assets/dec-blasts/dec-smoothing-header.jpg). ALL OF IT IS ADDITIVE: new tables and functions,
-- nothing existing is changed. Public repo: no name, phone or id is in this file; the list stays in the database.
--
-- NOT APPLIED when this file was written. Nothing is scheduled and nothing is deployed by it (see the list at the bottom).
--
--   dec_send_config  one row: enabled (OFF), dry_run (ON), paused, flow_ok (OFF: the reply flow has been checked, set by Kate), test_phone (empty: set by hand, so a test can only go
--                    to that one number), the channel, the template, the pace (slot_cap per slot_minutes), the window in Dubai minutes of the day (690 = 11:30 am, 960 = 4:00 pm),
--                    the gate (stop_pct 2, fail_pct 5, gate_min 50)
--   dec_send_jobs    one row per client message: queued -> sending -> sent / failed / skipped / cancelled, plus what respond.io says later (delivery, error code) and a STOP.
--                    dry = a dry run row: it goes through the whole queue and the pace and is marked sent, but nothing is posted to respond.io.
--
-- Two switches Kate flips on the page (defaults are her words of 11 Dec 2026): include_booked ON (the 627 booked-ahead clients are in) and gap_rule ON (clients messaged in the last 14 days are out).
-- Waves: Kate launches by salon and group (the funnel table on the page): dec_send_enqueue(salon, group) queues only that part. Each client is queued once, whatever order the waves
-- go in (one live message per phone, ever).
-- Re-checked at queue time and again when each message is claimed: an appointment booked from today on, the opt-out lists, a message in the last 24 hours (any blast), a number whose
-- message failed in the last 24 hours (a failed message is never retried), a number already queued or sent, a usable first name.
-- A LIVE queue is refused unless: sending is switched on, dry run is off, the reply flow is marked checked, and the typed words match (SEND <how many>).
--
-- Page functions are Level 5 only (Kate), the same guard as the November sender. Counts only, never a name or a number. Worker functions are service role only.
-- Tables have RLS on and no policy. Every UPDATE or DELETE has a WHERE (the API role loads safeupdate).
--
-- ROLLBACK (all of it): drop table public.dec_send_jobs, public.dec_send_config;
--   drop function public.dec_send_guard(), public.dec_send_candidates(text, text, boolean, boolean), public.dec_send_audience(), public.dec_send_info(), public.dec_send_preview(text, text), public.dec_send_enqueue(text, text, text),
--     public.dec_send_pause(), public.dec_send_resume(), public.dec_send_cancel(text, text), public.dec_send_test(), public.dec_send_test_get(bigint), public.dec_send_config_set(jsonb, text),
--     public.dec_send_gate(), public.dec_send_claim(int), public.dec_send_finish(bigint, text, text, text, bigint, int), public.dec_send_status_todo(int),
--     public.dec_send_status_save(bigint, text, text, boolean);

create table if not exists public.dec_send_config (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  dry_run boolean not null default true,
  paused boolean not null default false,
  paused_reason text,
  paused_at timestamptz,
  flow_ok boolean not null default false,                    -- Kate has checked the reply flow and the open or closed chats (see the page); a live queue is refused until it is true
  include_booked boolean not null default true,              -- Kate, 11 Dec 2026 ("627 booked"): the clients with an appointment booked from the day the list was built are IN. OFF leaves them out.
  gap_rule boolean not null default true,                    -- Kate, 11 Dec 2026 ("lagyan ng gap", "yes 14-day exclusion"): clients messaged in the last 14 days are left out. OFF lets them in.
  close_after boolean not null default false,                -- after each live message goes, ask respond.io to close that chat, so a tap on a button opens it again and starts the reply workflow (OFF until Kate decides)
  gate_from bigint not null default 0,
  channel_id bigint not null default 572200,
  channel_label text not null default 'WhatsApp Brand Account +971 58 155 9679',
  tpl text not null default 'tr_dec_smoothing_v5',
  language text not null default 'en_GB',                    -- tr_dec_smoothing_v5 is approved as English (UK); 'en' gives 'Template could not be found' (tested 11 Dec 2026)
  image_url text not null default 'https://trk-salon-os.com/assets/dec-blasts/dec-smoothing-header.jpg',
  test_phone text,                                           -- the one number a test may go to; set by hand, not in this file
  slot_cap int not null default 100 check (slot_cap between 1 and 1000),
  slot_minutes int not null default 30 check (slot_minutes between 5 and 120),
  per_run int not null default 8 check (per_run between 1 and 30),
  min_from int not null default 690 check (min_from between 0 and 1439),
  min_to int not null default 960 check (min_to between 1 and 1440),
  stop_pct numeric not null default 2 check (stop_pct > 0 and stop_pct <= 100),
  fail_pct numeric not null default 5 check (fail_pct > 0 and fail_pct <= 100),
  gate_min int not null default 50 check (gate_min between 1 and 5000),
  updated_at timestamptz not null default now(),
  updated_by text,
  check (min_to > min_from)
);
insert into public.dec_send_config (id) values (1) on conflict do nothing;
alter table public.dec_send_config enable row level security;

create table if not exists public.dec_send_jobs (
  id bigserial primary key,
  wave text not null,                                        -- what was queued together, e.g. 'SAA / smoothing' or 'All'
  client_key text not null,
  client_name text,
  salon text,
  grp text,
  phone text not null,                                       -- +971..., never sent to the page
  channel_id bigint not null,
  tpl text not null,
  language text not null default 'en',
  params text[] not null,                                    -- {{1}} first name, {{2}} Salons
  body_text text not null,                                   -- the message as it reads, kept as sent
  image_url text,
  dry boolean not null default true,
  is_test boolean not null default false,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped', 'cancelled')),
  error text,
  attempts int not null default 0,
  next_try_at timestamptz not null default now(),
  requested_by text,
  requested_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  message_id text,
  contact_id bigint,
  delivery text check (delivery in ('sent', 'delivered', 'read', 'failed')),
  delivery_at timestamptz,
  err_code text,
  stop boolean not null default false,
  stop_at timestamptz,
  status_checks int not null default 0,
  checked_at timestamptz
);
-- One live message per number, ever, so a double click or two waves cannot send twice. Dry runs and tests are outside it.
create unique index if not exists dec_send_jobs_one_per_phone on public.dec_send_jobs (phone) where status in ('queued', 'sending', 'sent') and not dry and not is_test;
create index if not exists dec_send_jobs_pick on public.dec_send_jobs (status, next_try_at);
create index if not exists dec_send_jobs_check on public.dec_send_jobs (sent_at) where status = 'sent' and not dry and not is_test;
alter table public.dec_send_jobs enable row level security;
revoke all on public.dec_send_config, public.dec_send_jobs from anon, authenticated;

-- ── helpers ──────────────────────────────────────────────────────────────────────────────────
create or replace function public.dec_send_guard() returns text
language plpgsql stable security definer set search_path = public as $$
declare m record;
begin
  select * into m from public.dashboard_me() limit 1;
  if m.level is null or m.level <> 5 then raise exception 'Level 5 only'; end if;
  return m.name;
end $$;

-- The message as it reads: the approved text of tr_dec_smoothing_v5 with {{1}} and {{2}} filled.
create or replace function public.dec_send_render(p_first text, p_salons text default 'Salons') returns text
language sql immutable as $$
  select 'Hi ' || p_first || E', it’s Tara Rose ' || p_salons || E'. Wake up with hair that is already done.\n\n'
      || E'Our smoothing is not one-size-fits-all, so you choose what suits your hair. Keratin Frizz-Free calms the frizz and keeps your natural texture. Keratin Supreme Straightening gives you up to 90% straighter hair. Both leave it softer, shinier and easier to manage, for up to five months with the right homecare.\n\n'
      || E'Less frizz. More freedom. Enjoy 20% off smoothing treatments until 24 December, with prices starting from AED 868. Reply to this message and we’ll book your personalised consultation and find a time that suits you 🩷'
$$;

-- ── who would be queued, and why anyone would not ──────────────────────────────────────────
-- The saved list (dec_blast_list, left_out null), narrowed to a salon and a group when given. The first reason that stops each client, or null. Never returned to the page with a number.
create or replace function public.dec_send_candidates(p_salon text default null, p_grp text default null, p_gap boolean default null, p_booked boolean default null)
returns table (k text, client text, salon text, grp text, phone text, first_name text, reason text)
language sql stable security definer set search_path = public set statement_timeout = '60s' as $$
  with td as (select (now() at time zone 'Asia/Dubai')::date as d),
  cf as (select coalesce(p_gap, c.gap_rule) as gap, coalesce(p_booked, c.include_booked) as booked from dec_send_config c where c.id = 1),
  l as (
    select x.client_key, x.client_name, x.salon, x.grp, x.phone, x.first_name, x.name_ok, x.msg14
    from dec_blast_list x, cf
    where x.blast_id = 'dec-smoothing' and (x.left_out is null or (cf.booked and x.left_out = 'booked ahead')) and (p_salon is null or x.salon = p_salon) and (p_grp is null or x.grp = p_grp)
  ),
  bk as (select distinct stl_key_fold(b.client_key) as k from client_bookings b, td where b.date >= td.d),
  ex as (select distinct stl_key_fold(e.client_key) as k from lost_excluded e where e.reason in ('Do not contact', 'Wrong number')),
  e as (
    select l.*, w.found, w.checked_at, w.err, w.opted_out, w.is_blocked, w.tags, w.last_out
    from l left join lost_wa_status w on w.phone = l.phone
  )
  select e.client_key, e.client_name, e.salon, e.grp, e.phone, e.first_name,
    case
      when e.checked_at is not null and (not coalesce(e.found, false) or e.err ilike 'contact 400%') then 'Not reachable on WhatsApp'
      when exists (select 1 from lost_send_optout o where o.phone = e.phone) or coalesce(e.opted_out, false) or coalesce(e.is_blocked, false)
           or exists (select 1 from unnest(coalesce(e.tags, '{}'::text[])) t where lower(t) in ('dnd', 'do not contact', 'lost-optout'))
           or stl_key_fold(e.client_key) in (select ex.k from ex) then 'Opted out or do not contact'
      when not (select booked from cf) and stl_key_fold(e.client_key) in (select bk.k from bk) then 'Has an appointment booked'
      when exists (select 1 from dec_send_jobs j where not j.dry and not j.is_test and j.status in ('queued', 'sending', 'sent') and j.phone = e.phone) then 'Already queued or sent'
      when exists (select 1 from dec_send_jobs j where not j.dry and not j.is_test and j.status = 'failed' and j.phone = e.phone and j.requested_at > now() - interval '24 hours')
        then 'A message failed in the last 24 hours, not retried'
      when e.last_out >= now() - interval '24 hours'
           or exists (select 1 from dec_send_jobs j where j.phone = e.phone and j.status = 'sent' and not j.dry and not j.is_test and j.sent_at > now() - interval '24 hours')
           or exists (select 1 from hr_send_jobs j where j.phone = e.phone and j.status = 'sent' and not j.dry and not j.is_test and j.sent_at > now() - interval '24 hours')
           or exists (select 1 from nov_send_jobs j where j.phone = e.phone and j.status = 'sent' and not j.dry and not j.is_test and j.sent_at > now() - interval '24 hours')
           or exists (select 1 from lost_send_jobs j where j.phone = e.phone and j.status = 'sent' and not j.is_test and j.sent_at > now() - interval '24 hours')
        then 'Messaged in the last 24 hours'
      when (select gap from cf) and (e.msg14 or e.last_out >= now() - interval '14 days'
           or exists (select 1 from dec_send_jobs j where j.phone = e.phone and j.status = 'sent' and not j.dry and not j.is_test and j.sent_at > now() - interval '14 days')
           or exists (select 1 from hr_send_jobs j where j.phone = e.phone and j.status = 'sent' and not j.dry and not j.is_test and j.sent_at > now() - interval '14 days')
           or exists (select 1 from nov_send_jobs j where j.phone = e.phone and j.status = 'sent' and not j.dry and not j.is_test and j.sent_at > now() - interval '14 days')
           or exists (select 1 from lost_send_jobs j where j.phone = e.phone and j.status = 'sent' and not j.is_test and j.sent_at > now() - interval '14 days'))
        then 'Messaged in the last 14 days (gap rule)'
      when not e.name_ok or length(e.first_name) < 2 or length(e.first_name) > 30 or e.first_name ~ '[0-9@/\\]' then 'No usable first name'
    end
  from e
$$;

-- What still blocks a LIVE queue, in plain words. Empty = nothing blocks it.
create or replace function public.dec_send_blocks() returns text[]
language plpgsql stable security definer set search_path = public as $$
declare cfg dec_send_config; out text[] := '{}';
begin
  select * into cfg from dec_send_config where id = 1;
  if not cfg.enabled then out := out || 'Sending is switched off'::text; end if;
  if cfg.dry_run then out := out || 'It is on dry run'::text; end if;
  if not cfg.flow_ok then out := out || 'The reply flow is not marked as checked'::text; end if;
  if cfg.paused then out := out || 'The queue is paused'::text; end if;
  return out;
end $$;

-- ── page functions (Level 5) ─────────────────────────────────────────────────────────────────
create or replace function public.dec_send_info() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cfg dec_send_config; g record;
begin
  perform dec_send_guard();
  select * into cfg from dec_send_config where id = 1;
  select count(*) filter (where status in ('sent', 'failed')) as d,
         count(*) filter (where status = 'failed' or delivery = 'failed') as f,
         count(*) filter (where stop) as s into g
    from dec_send_jobs where not dry and not is_test and id > cfg.gate_from and status in ('sent', 'failed');
  return jsonb_build_object(
    'enabled', cfg.enabled, 'dry_run', cfg.dry_run, 'paused', cfg.paused, 'paused_reason', cfg.paused_reason, 'paused_at', cfg.paused_at, 'flow_ok', cfg.flow_ok, 'close_after', cfg.close_after, 'include_booked', cfg.include_booked, 'gap_rule', cfg.gap_rule,
    'test_set', cfg.test_phone is not null, 'channel', cfg.channel_label, 'tpl', cfg.tpl,
    'slot_cap', cfg.slot_cap, 'slot_minutes', cfg.slot_minutes, 'min_from', cfg.min_from, 'min_to', cfg.min_to,
    'stop_pct', cfg.stop_pct, 'fail_pct', cfg.fail_pct, 'gate_min', cfg.gate_min,
    'dubai_min', extract(hour from now() at time zone 'Asia/Dubai')::int * 60 + extract(minute from now() at time zone 'Asia/Dubai')::int,
    'gate', jsonb_build_object('sent', g.d, 'failed', g.f, 'stop', g.s),
    'blocks', to_jsonb(dec_send_blocks()),
    -- counts per salon and group, live rows only (a dry run is counted apart)
    'cells', (select coalesce(jsonb_agg(jsonb_build_object('s', x.salon, 'g', x.grp, 'queued', x.q, 'sent', x.s, 'delivered', x.d, 'read', x.r, 'failed', x.f, 'skipped', x.k, 'cancelled', x.c, 'stop', x.p)), '[]'::jsonb)
      from (select j.salon, j.grp,
              count(*) filter (where j.status in ('queued', 'sending')) q,
              count(*) filter (where j.status = 'sent' and coalesce(j.delivery, '') <> 'failed') s,
              count(*) filter (where j.status = 'sent' and j.delivery in ('delivered', 'read')) d,
              count(*) filter (where j.status = 'sent' and j.delivery = 'read') r,
              count(*) filter (where j.status = 'failed' or j.delivery = 'failed') f,
              count(*) filter (where j.status = 'skipped') k,
              count(*) filter (where j.status = 'cancelled') c,
              count(*) filter (where j.stop) p
            from dec_send_jobs j where not j.dry and not j.is_test group by 1, 2) x),
    'dry_cells', (select coalesce(jsonb_agg(jsonb_build_object('s', x.salon, 'g', x.grp, 'n', x.n)), '[]'::jsonb)
      from (select j.salon, j.grp, count(*) n from dec_send_jobs j where j.dry and not j.is_test and j.status in ('queued', 'sending', 'sent') group by 1, 2) x),
    'errors', (select coalesce(jsonb_agg(jsonb_build_object('e', x.e, 'n', x.n) order by x.n desc), '[]'::jsonb)
      from (select coalesce(j.err_code, left(j.error, 90)) as e, count(*) as n from dec_send_jobs j
            where not j.dry and not j.is_test and (j.status in ('failed', 'skipped') or j.delivery = 'failed') group by 1 order by 2 desc limit 5) x),
    'first_sent', (select min(sent_at) from dec_send_jobs where not dry and not is_test and status = 'sent'),
    'last_sent', (select max(sent_at) from dec_send_jobs where not dry and not is_test and status = 'sent'));
end $$;

-- The dry run view, counts only: who would go if this salon and group were queued now, by salon and group, and how many are dropped by the re-check and why.
-- Nothing is queued. Salon and group are optional (null = everyone).
create or replace function public.dec_send_preview(p_salon text default null, p_grp text default null) returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '90s' as $$
declare tot int; ok int; sk jsonb; cells jsonb;
begin
  perform dec_send_guard();
  with c as materialized (select * from dec_send_candidates(p_salon, p_grp))
  select count(*), count(*) filter (where reason is null),
         coalesce((select jsonb_object_agg(r.reason, r.n) from (select reason, count(*) n from c where reason is not null group by 1) r), '{}'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('s', r.salon, 'g', r.grp, 'n', r.n, 'out', r.o)) from
                   (select salon, grp, count(*) filter (where reason is null) n, count(*) filter (where reason is not null) o from c group by 1, 2) r), '[]'::jsonb)
    into tot, ok, sk, cells from c;
  return jsonb_build_object('total', tot, 'ok', ok, 'skip', sk, 'cells', cells, 'salon', p_salon, 'grp', p_grp, 'confirm', 'SEND ' || ok);
end $$;

-- Queue a wave (a salon, a group, both, or neither = everyone left). A dry run needs no typed words (nothing goes to any client); a live queue must pass dec_send_blocks and the typed
-- words SEND <how many>, so a list that changed since the page counted it is refused and counted again. Returns how many were queued and why each of the others was not.
create or replace function public.dec_send_enqueue(p_salon text default null, p_grp text default null, p_confirm text default null) returns jsonb
language plpgsql security definer set search_path = public set statement_timeout = '90s' as $$
declare cfg dec_send_config; who text; queued int; sk jsonb; tot int; ok int; blocks text[]; wv text;
begin
  who := dec_send_guard();
  select * into cfg from dec_send_config where id = 1;
  if p_salon is not null and p_salon not in ('SAA', 'KCA', 'MC', 'AQ') then raise exception 'Unknown salon'; end if;
  if p_grp is not null and p_grp not in ('smoothing', 'lapsed', 'regular', 'single') then raise exception 'Unknown group'; end if;
  wv := coalesce(p_salon, 'All') || ' / ' || coalesce(p_grp, 'All');
  select count(*) into ok from dec_send_candidates(p_salon, p_grp) where reason is null;
  if not cfg.dry_run then
    blocks := dec_send_blocks();
    if array_length(blocks, 1) > 0 then raise exception '%', array_to_string(blocks, '. '); end if;
    if upper(regexp_replace(btrim(coalesce(p_confirm, '')), '\s+', ' ', 'g')) <> 'SEND ' || ok then raise exception 'Type SEND % to confirm', ok; end if;
  end if;
  with c as materialized (select * from dec_send_candidates(p_salon, p_grp)),
  ins as (
    insert into dec_send_jobs (wave, client_key, client_name, salon, grp, phone, channel_id, tpl, language, params, body_text, image_url, dry, requested_by)
    select wv, c.k, c.client, c.salon, c.grp, c.phone, cfg.channel_id, cfg.tpl, cfg.language, array[c.first_name, 'Salons'], dec_send_render(c.first_name, 'Salons'), cfg.image_url, cfg.dry_run, who
    from c where c.reason is null
    on conflict (phone) where status in ('queued', 'sending', 'sent') and not dry and not is_test do nothing
    returning 1
  )
  select (select count(*) from ins), (select count(*) from c),
         coalesce((select jsonb_object_agg(r.reason, r.n) from (select reason, count(*) n from c where reason is not null group by 1) r), '{}'::jsonb)
    into queued, tot, sk;
  return jsonb_build_object('queued', queued, 'total', tot, 'skip', sk, 'dry', cfg.dry_run, 'wave', wv);
end $$;

create or replace function public.dec_send_pause() returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := dec_send_guard();
begin
  update dec_send_config set paused = true, paused_reason = 'Paused by ' || who, paused_at = now() where id = 1;
  return dec_send_info();
end $$;

-- Resume also resets what the gate counts from, so a person looks at the STOP and failed counts first.
create or replace function public.dec_send_resume() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform dec_send_guard();
  update dec_send_config set paused = false, paused_reason = null, paused_at = null, gate_from = (select coalesce(max(id), 0) from dec_send_jobs) where id = 1;
  return dec_send_info();
end $$;

-- Cancel what has not gone yet (everything, or one salon and group). Messages already sent stay as they are.
create or replace function public.dec_send_cancel(p_salon text default null, p_grp text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := dec_send_guard(); n int;
begin
  update dec_send_jobs set status = 'cancelled', error = null
    where status = 'queued' and not is_test and (p_salon is null or salon = p_salon) and (p_grp is null or grp = p_grp);
  get diagnostics n = row_count;
  return jsonb_build_object('cancelled', n);
end $$;

-- One test message, only to the number saved in dec_send_config.test_phone (Kate's own, set by hand). Same worker, same template. In dry run mode it is a dry run row and nothing is posted.
-- A live test needs dry_run off (not enabled, window or pace: a test goes at once), and it never touches a client.
create or replace function public.dec_send_test() returns bigint
language plpgsql security definer set search_path = public as $$
declare cfg dec_send_config; who text := dec_send_guard(); new_id bigint;
begin
  select * into cfg from dec_send_config where id = 1;
  if cfg.test_phone is null then raise exception 'No test number is saved yet'; end if;
  insert into dec_send_jobs (wave, client_key, client_name, salon, grp, phone, channel_id, tpl, language, params, body_text, image_url, dry, is_test, requested_by)
  values ('Test', 'test-' || gen_random_uuid(), 'Test', 'SAA', 'smoothing', cfg.test_phone, cfg.channel_id, cfg.tpl, cfg.language, array['Kate', 'Salons'],
          dec_send_render('Kate', 'Salons'), cfg.image_url, cfg.dry_run, true, who)
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.dec_send_test_get(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform dec_send_guard();
  return (select jsonb_build_object('status', status, 'error', error, 'dry', dry, 'delivery', delivery, 'err_code', err_code) from dec_send_jobs where id = p_id and is_test);
end $$;

-- The switches and the pace. Pass only what changes: {"enabled": true} {"dry_run": false} {"flow_ok": true} {"close_after": true} {"include_booked": false} {"gap_rule": false} {"slot_cap": 100}. Going live (dry_run false) needs the typed word LIVE.
create or replace function public.dec_send_config_set(p_patch jsonb, p_confirm text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := dec_send_guard();
begin
  if (p_patch ->> 'dry_run')::boolean is false and upper(btrim(coalesce(p_confirm, ''))) <> 'LIVE' then raise exception 'Type LIVE to go live'; end if;
  update dec_send_config set
    enabled = coalesce((p_patch ->> 'enabled')::boolean, enabled),
    dry_run = coalesce((p_patch ->> 'dry_run')::boolean, dry_run),
    flow_ok = coalesce((p_patch ->> 'flow_ok')::boolean, flow_ok),
    close_after = coalesce((p_patch ->> 'close_after')::boolean, close_after),
    include_booked = coalesce((p_patch ->> 'include_booked')::boolean, include_booked),
    gap_rule = coalesce((p_patch ->> 'gap_rule')::boolean, gap_rule),
    slot_cap = coalesce((p_patch ->> 'slot_cap')::int, slot_cap),
    slot_minutes = coalesce((p_patch ->> 'slot_minutes')::int, slot_minutes),
    min_from = coalesce((p_patch ->> 'min_from')::int, min_from),
    min_to = coalesce((p_patch ->> 'min_to')::int, min_to),
    updated_at = now(), updated_by = who
  where id = 1;
  return dec_send_info();
end $$;


-- The audience under the switches, counts only, by salon and group: base (the saved list under the booked-ahead switch), what the 14-day gap removes (shown even while the gap is
-- off, so Kate sees what turning it on does), what the other checks remove, and who goes now. One call, a few seconds.
create or replace function public.dec_send_audience() returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '90s' as $$
declare cfg dec_send_config; cells jsonb; tot jsonb;
begin
  perform dec_send_guard();
  select * into cfg from dec_send_config where id = 1;
  with c as materialized (select * from dec_send_candidates(null, null, true, null)),
  b as (select x.salon, x.grp, count(*) filter (where x.left_out is null) as std, count(*) filter (where x.left_out = 'booked ahead') as booked
        from dec_blast_list x where x.blast_id = 'dec-smoothing' group by 1, 2),
  a as (select c.salon, c.grp, count(*) as base, count(*) filter (where c.reason is null) as ok,
               count(*) filter (where c.reason like 'Messaged in the last 14 days%') as gap, count(*) filter (where c.reason is not null and c.reason not like 'Messaged in the last 14 days%') as other
        from c group by 1, 2)
  select coalesce(jsonb_agg(jsonb_build_object('s', b.salon, 'g', b.grp, 'std', b.std, 'booked', b.booked, 'base', coalesce(a.base, 0), 'gap', coalesce(a.gap, 0), 'other', coalesce(a.other, 0),
           'go', case when cfg.gap_rule then coalesce(a.ok, 0) else coalesce(a.ok, 0) + coalesce(a.gap, 0) end)), '[]'::jsonb)
    into cells from b left join a on a.salon = b.salon and a.grp = b.grp;
  return jsonb_build_object('include_booked', cfg.include_booked, 'gap_rule', cfg.gap_rule, 'cells', cells);
end $$;

-- ── worker functions (service role only) ─────────────────────────────────────────────────────
create or replace function public.dec_send_gate() returns void
language plpgsql security definer set search_path = public as $$
declare cfg dec_send_config; d int; f int; s int;
begin
  select * into cfg from dec_send_config where id = 1;
  if cfg.paused then return; end if;
  select count(*), count(*) filter (where status = 'failed' or delivery = 'failed'), count(*) filter (where stop) into d, f, s
    from dec_send_jobs where not dry and not is_test and id > cfg.gate_from and status in ('sent', 'failed');
  if d < cfg.gate_min then return; end if;
  if s * 100.0 / d > cfg.stop_pct then
    update dec_send_config set paused = true, paused_at = now(), paused_reason = format('Paused by the gate: %s STOP replies of %s sent (%s%%, limit %s%%)', s, d, round(s * 100.0 / d, 1), cfg.stop_pct) where id = 1;
  elsif f * 100.0 / d > cfg.fail_pct then
    update dec_send_config set paused = true, paused_at = now(), paused_reason = format('Paused by the gate: %s failed of %s sent (%s%%, limit %s%%)', f, d, round(f * 100.0 / d, 1), cfg.fail_pct) where id = 1;
  end if;
end $$;

-- Take up to n queued messages. Dry run rows go whenever the worker runs. Live rows need: enabled, not dry_run, not paused, inside the Dubai window, and room in the current slot.
-- Before it picks, queued live rows are checked again: booked from today on, or on an opt-out list, and are skipped. A message stuck 'sending' for 10 minutes is marked failed, never re-sent.
create or replace function public.dec_send_claim(p_n int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cfg dec_send_config; mins int; n int; room int; slot_start timestamptz; today date := (now() at time zone 'Asia/Dubai')::date; live_ok boolean; out jsonb;
begin
  update dec_send_jobs set status = 'failed', error = 'Interrupted while sending. Look in respond.io before you retry; it may have gone.'
    where status = 'sending' and claimed_at < now() - interval '10 minutes';
  perform dec_send_gate();
  select * into cfg from dec_send_config where id = 1;
  mins := extract(hour from now() at time zone 'Asia/Dubai')::int * 60 + extract(minute from now() at time zone 'Asia/Dubai')::int;
  n := least(coalesce(p_n, cfg.per_run), cfg.per_run);
  live_ok := cfg.enabled and not cfg.dry_run and not cfg.paused and mins >= cfg.min_from and mins < cfg.min_to;
  if live_ok then
    if not cfg.include_booked then
    update dec_send_jobs j set status = 'skipped', error = 'Booked since it was queued'
      where j.status = 'queued' and not j.dry and not j.is_test
        and stl_key_fold(j.client_key) in (select stl_key_fold(b.client_key) from client_bookings b where b.date >= today);
    end if;
    update dec_send_jobs j set status = 'skipped', error = 'On an opt-out list since it was queued'
      where j.status = 'queued' and not j.dry and not j.is_test
        and (exists (select 1 from lost_send_optout o where o.phone = j.phone)
             or exists (select 1 from lost_wa_status w where w.phone = j.phone and (w.opted_out or w.is_blocked)));
  end if;
  slot_start := date_bin(make_interval(mins => cfg.slot_minutes), now(), timestamptz '2026-01-01 00:00:00+04');
  select greatest(0, cfg.slot_cap - count(*)) into room from dec_send_jobs j
    where not j.dry and not j.is_test and j.status in ('sending', 'sent', 'failed') and j.claimed_at >= slot_start;
  with cand as (
    select j.id, j.is_test, case when j.dry or j.is_test then 0 else row_number() over (partition by (j.dry or j.is_test) order by j.id) end as rn
    from dec_send_jobs j
    where j.status = 'queued' and j.next_try_at <= now()
      and (j.dry or (not cfg.dry_run and (j.is_test or live_ok)))
  ), pick as (
    select j.id from dec_send_jobs j join cand c on c.id = j.id
    where c.rn = 0 or c.rn <= room
    order by c.is_test desc, c.rn, j.id limit n for update of j skip locked
  ), upd as (
    update dec_send_jobs j set status = 'sending', claimed_at = now(), attempts = j.attempts + 1 from pick where j.id = pick.id returning j.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'phone', u.phone, 'channel_id', u.channel_id, 'tpl', u.tpl, 'language', u.language, 'params', u.params,
      'body_text', u.body_text, 'image_url', u.image_url, 'dry', u.dry, 'is_test', u.is_test, 'attempts', u.attempts, 'close_after', cfg.close_after) order by u.id), '[]'::jsonb)
  into out from upd u;
  return out;
end $$;

-- p_status: 'sent', 'queued' (try again after p_retry_min minutes; the third attempt fails for good), 'failed' or 'skipped'. A dry run row is marked sent with no message id.
create or replace function public.dec_send_finish(p_id bigint, p_status text, p_error text default null, p_message_id text default null,
  p_contact_id bigint default null, p_retry_min int default 5) returns void
language plpgsql security definer set search_path = public as $$
declare j dec_send_jobs;
begin
  select * into j from dec_send_jobs where id = p_id;
  if not found then return; end if;
  if p_status = 'sent' then
    update dec_send_jobs set status = 'sent', sent_at = now(), error = null, message_id = p_message_id, contact_id = coalesce(p_contact_id, contact_id),
      delivery = case when dry then null else 'sent' end where id = p_id;
  elsif p_status = 'queued' and j.attempts < 3 then
    update dec_send_jobs set status = 'queued', error = left(p_error, 300), next_try_at = now() + make_interval(mins => greatest(p_retry_min, 1)) where id = p_id;
  elsif p_status = 'queued' then
    update dec_send_jobs set status = 'failed', error = left('Gave up after 3 tries: ' || coalesce(p_error, ''), 300) where id = p_id;
  else
    update dec_send_jobs set status = case when p_status = 'skipped' then 'skipped' else 'failed' end, error = left(p_error, 300), contact_id = coalesce(p_contact_id, contact_id) where id = p_id;
  end if;
end $$;

create or replace function public.dec_send_status_todo(p_n int default 25) returns jsonb
language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'contact_id', x.contact_id, 'message_id', x.message_id, 'sent_at', x.sent_at) order by x.id), '[]'::jsonb)
  from (select j.id, j.contact_id, j.message_id, j.sent_at from dec_send_jobs j
        where j.status = 'sent' and not j.dry and not j.is_test and j.contact_id is not null and j.status_checks < 5
          and j.sent_at + (array[5, 30, 120, 480, 1440])[j.status_checks + 1] * interval '1 minute' <= now()
        order by j.sent_at limit p_n) x
$$;

create or replace function public.dec_send_status_save(p_id bigint, p_delivery text default null, p_err_code text default null, p_stop boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare j dec_send_jobs; rk int; cur int;
begin
  select * into j from dec_send_jobs where id = p_id;
  if not found then return; end if;
  rk := case p_delivery when 'read' then 4 when 'delivered' then 3 when 'failed' then 2 when 'sent' then 1 else 0 end;
  cur := case j.delivery when 'read' then 4 when 'delivered' then 3 when 'failed' then 2 when 'sent' then 1 else 0 end;
  update dec_send_jobs set
    delivery = case when rk > cur then p_delivery else delivery end,
    delivery_at = case when rk > cur then now() else delivery_at end,
    err_code = coalesce(p_err_code, err_code),
    stop = stop or coalesce(p_stop, false),
    stop_at = case when coalesce(p_stop, false) and not stop then now() else stop_at end,
    status_checks = status_checks + 1, checked_at = now()
  where id = p_id;
  if coalesce(p_stop, false) then
    insert into lost_send_optout (phone, reason, added_by) values (j.phone, 'Wrote STOP after the December smoothing message', 'dec-send-worker') on conflict (phone) do nothing;
  end if;
  perform dec_send_gate();
end $$;

-- Supabase grants new functions to anon and authenticated by default; take that away, then give back only what the page needs (Level 5 is checked inside each).
revoke all on function public.dec_send_guard(), public.dec_send_render(text, text), public.dec_send_candidates(text, text, boolean, boolean), public.dec_send_blocks(), public.dec_send_audience(),
  public.dec_send_info(), public.dec_send_preview(text, text), public.dec_send_enqueue(text, text, text), public.dec_send_pause(), public.dec_send_resume(),
  public.dec_send_cancel(text, text), public.dec_send_test(), public.dec_send_test_get(bigint), public.dec_send_config_set(jsonb, text),
  public.dec_send_gate(), public.dec_send_claim(int), public.dec_send_finish(bigint, text, text, text, bigint, int), public.dec_send_status_todo(int),
  public.dec_send_status_save(bigint, text, text, boolean) from public, anon, authenticated;
grant execute on function public.dec_send_info(), public.dec_send_audience(), public.dec_send_preview(text, text), public.dec_send_enqueue(text, text, text), public.dec_send_pause(), public.dec_send_resume(),
  public.dec_send_cancel(text, text), public.dec_send_test(), public.dec_send_test_get(bigint), public.dec_send_config_set(jsonb, text) to authenticated;

-- NOT done by this file (by hand, on Kate's word):
--   1. deploy the edge function dec-send-worker (supabase/functions/dec-send-worker/index.ts), verify_jwt on, secret RESPOND_TOKEN (the one nov-send-worker uses);
--   2. schedule it: select cron.schedule('dec-send-worker', '* 7-12 * * *', ...) as hr-send-worker is, 07:00-12:59 UTC = 11:00 am to 4:59 pm Dubai; the window in dec_send_config does the real limiting;
--   3. save the test number: update dec_send_config set test_phone = '<Kate's own number, +63...>' where id = 1;   (kept out of this file: public repo)
--   4. to go live, in this order: Kate marks the reply flow checked (flow_ok), Switch sending on, Go live and type LIVE, then Send a wave and type SEND <how many>.
--      enabled false, dry_run true and flow_ok false to start.
