-- Hair Rhythm Blasts: send from the site (Kate, 10 Dec 2026: "where do I toggle sending on", then "Yes, build it"). The twin of migrations/nov_send.sql for the
-- Weekly send tab of ?view=hairrhythm. Every Monday the people who are due (hr_blast_weekly, migrations/hair_rhythm_weekly.sql) get ONE message each, all nine messages
-- together, from ONE number, the call centre WhatsApp Brand Account (respond.io channel 572200, +971 58 155 9679, confirmed by Kate on 1 Dec 2026), about 100 every
-- 30 minutes, 11:30 am to 4:00 pm Dubai time. All of it is ADDITIVE: new tables and functions, nothing existing is changed.
--
-- NOT APPLIED when this file was written. Nothing is scheduled and nothing is deployed by it (see the list at the bottom).
--
--   hr_send_config   one row: enabled (OFF), dry_run (ON, the default), paused (the gate or a person stopped the queue), the channel, the pace (slot_cap per slot_minutes),
--                    the send window in Dubai minutes of the day (690 = 11:30 am, 960 = 4:00 pm), the gate (stop_pct 2, fail_pct 5, gate_min 50), where header pictures are served from
--   hr_send_weeks    one row per Monday queued: its state (running, paused, cancelled), run number, one day or two, how many were queued and why the others were not, who queued it
--   hr_send_jobs     one row per client message: queued -> sending -> sent / failed / skipped / cancelled, plus what respond.io says later (delivery, error code) and a STOP.
--                    dry = a dry run row: it goes through the whole queue and the pace and is marked sent, but nothing is posted to respond.io.
--
-- The audience is the page's own weekly list (hr_blast_weekly for that Monday, the rows hr_blast_weekly_clients shows). It is NOT worked out again here. What IS checked
-- again, at queue time and again when each message is claimed: an appointment booked from today on, the opt-out lists, a message in the last 24 hours, a number whose
-- message failed in the last 24 hours (a failed message is never retried), a number already queued or sent for that Monday, a usable first name.
--
-- A LIVE send is refused unless ALL of these hold (a dry run needs none of them):
--   sending is switched on and dry run is off (hr_send_config), the Monday is today or yesterday in Dubai, it is not a skipped Monday, the weekly list was counted today,
--   every line of Before sending is marked done, every message that goes out is Approved on the page, and the typed words match (SEND 14 DEC).
--
-- Page functions: hr_send_info reads for everyone who can open the page (counts only, never a number). The rest are Level 5 only (Kate), the same guard as the November sender:
--   hr_send_preview, hr_send_enqueue, hr_send_pause, hr_send_resume, hr_send_cancel, hr_send_test, hr_send_test_get, hr_send_config_set, hr_send_count. hr_send_clients (the list behind a count, names only) reads like the weekly lists.
-- Worker only (service role; revoked from the page): hr_send_claim, hr_send_finish, hr_send_status_todo, hr_send_status_save, hr_send_gate, hr_send_candidates.
-- Tables have RLS on and no policy. Every DELETE or UPDATE has a WHERE (the API role loads safeupdate).

create table if not exists public.hr_send_config (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  dry_run boolean not null default true,
  paused boolean not null default false,
  paused_reason text,
  paused_at timestamptz,
  gate_from bigint not null default 0,                       -- the gate counts only jobs after this id (set when a person resumes after a pause)
  channel_id bigint not null default 572200,
  channel_label text not null default 'WhatsApp Brand Account +971 58 155 9679',
  language text not null default 'en',
  slot_cap int not null default 100 check (slot_cap between 1 and 1000),
  slot_minutes int not null default 30 check (slot_minutes between 5 and 120),
  per_run int not null default 8 check (per_run between 1 and 30),
  min_from int not null default 690 check (min_from between 0 and 1439),     -- 11:30 am Dubai (Kate, 2 Nov 2026: blasts go 11:30 am to 4 pm)
  min_to int not null default 960 check (min_to between 1 and 1440),         -- 4:00 pm Dubai
  stop_pct numeric not null default 2 check (stop_pct > 0 and stop_pct <= 100),
  fail_pct numeric not null default 5 check (fail_pct > 0 and fail_pct <= 100),
  gate_min int not null default 50 check (gate_min between 1 and 5000),
  image_base text not null default 'https://trk-salon-os.com/',
  updated_at timestamptz not null default now(),
  updated_by text,
  check (min_to > min_from)
);
insert into public.hr_send_config (id) values (1) on conflict do nothing;
alter table public.hr_send_config enable row level security;

create table if not exists public.hr_send_weeks (
  wk date primary key,
  run int not null default 1,
  state text not null default 'running' check (state in ('running', 'paused', 'cancelled')),
  dry boolean not null default true,
  plan text not null default 'one' check (plan in ('one', 'two')),
  queued_n int not null default 0,
  skip jsonb not null default '{}'::jsonb,                   -- why clients were dropped at queue time: {"Has an appointment booked": 12, ...}
  queued_by text,
  queued_at timestamptz not null default now(),
  state_by text,
  state_at timestamptz
);
alter table public.hr_send_weeks enable row level security;

create table if not exists public.hr_send_jobs (
  id bigserial primary key,
  wk date not null,
  run int not null default 1,
  step text not null,                                        -- s1, s2, s3, one, fu (hr_blast_weekly.step), or 'test'
  msg text not null,                                         -- the message: j1, s1, s2, s3, sm1, b1, b2, a2, a1
  client_key text not null,
  client_name text,
  phone text not null,                                       -- +971..., never sent to the page
  branch text,
  channel_id bigint not null,
  tpl text not null,                                         -- the template name in Meta / respond.io
  language text not null default 'en',
  params text[] not null,                                    -- {{1}} first name
  body_text text not null,                                   -- the message as it reads, kept as sent
  image_url text,
  dry boolean not null default true,
  is_test boolean not null default false,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped', 'cancelled')),
  error text,
  attempts int not null default 0,
  next_try_at timestamptz not null default now(),            -- day two of a two-day plan waits here until Tuesday 11:30 am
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
-- One live message per number per Monday, so a double click or two clients on one number cannot send twice. Dry runs and tests are outside it.
create unique index if not exists hr_send_jobs_one_per_phone on public.hr_send_jobs (wk, phone) where status in ('queued', 'sending', 'sent') and not dry and not is_test;
create index if not exists hr_send_jobs_pick on public.hr_send_jobs (status, next_try_at);
create index if not exists hr_send_jobs_wk on public.hr_send_jobs (wk, run);
create index if not exists hr_send_jobs_check on public.hr_send_jobs (sent_at) where status = 'sent' and not dry and not is_test;
alter table public.hr_send_jobs enable row level security;
revoke all on public.hr_send_config, public.hr_send_weeks, public.hr_send_jobs from anon, authenticated;

-- ── helpers ──────────────────────────────────────────────────────────────────────────────────
-- Level 5 only (Kate). Returns the name of whoever is asking.
create or replace function public.hr_send_guard() returns text
language plpgsql stable security definer set search_path = public as $$
declare m record;
begin
  select * into m from public.dashboard_me() limit 1;
  if m.level is null or m.level <> 5 then raise exception 'Level 5 only'; end if;
  return m.name;
end $$;

-- What a message sends: its template (data.tpl, else tr_hair_rhythm_<id>, the same rule the page shows), the words with {{1}} for the first name, and its header picture.
create or replace function public.hr_send_def(p_msg text)
returns table (tpl text, msg text, img text, title text, review text)
language plpgsql stable security definer set search_path = public as $$
declare it hr_blast_items;
begin
  select * into it from hr_blast_items where id = p_msg;
  if not found or p_msg in ('meta', 'pre', 'staff') then raise exception 'Unknown message %', p_msg; end if;
  tpl := coalesce(nullif(btrim(it.data ->> 'tpl'), ''), 'tr_hair_rhythm_' || it.id);
  msg := replace(coalesce(it.data ->> 'txt', ''), '{1}', '{{1}}');
  if btrim(msg) = '' then raise exception 'The message % has no words', p_msg; end if;
  img := nullif(btrim(it.data ->> 'img'), '');
  if img is not null and img !~ '^assets/hair-rhythm-blasts/[a-z0-9._-]+\.(png|jpg|jpeg)$' then raise exception 'The header picture of % is not one of the Hair Rhythm pictures', p_msg; end if;
  title := coalesce(it.data ->> 'short', it.data ->> 'title', it.id);
  review := coalesce((select r.review from hr_blast_review r where r.blast_id = it.id), 'none');
  return next;
end $$;

-- The Mondays the weekly list holds, and whether each is skipped.
create or replace function public.hr_send_week_ok(p_wk date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from hr_blast_weekly_meta m, jsonb_array_elements(m.weeks) w where m.id = 1 and (w ->> 'wk')::date = p_wk and nullif(w ->> 'skip', '') is null)
$$;

-- ── who would be queued for a Monday, and why anyone would not ──────────────────────────────
-- Each client gets the best number we hold for her (one that wrote to us in respond.io first) and the first reason that stops her, or null. Never returned to the page with a number.
create or replace function public.hr_send_candidates(p_wk date)
returns table (k text, client text, branch text, step text, msg text, phone text, first_name text, reason text)
language sql stable security definer set search_path = public set statement_timeout = '60s' as $$
  with td as (select (now() at time zone 'Asia/Dubai')::date as d),
  s as (select x.k, x.client, x.branch, x.step, x.msg from hr_blast_weekly x where x.wk = p_wk),
  phall as (
    select stl_key_fold(c.client_key) as k, btrim(p) as phone
    from client_contacts c, unnest(string_to_array(c.mobile, ' / ')) p
    where coalesce(c.mobile, '') <> '' and btrim(p) ~ '^(\+9715\d{8}|\+(?!971)\d{9,15})$'
  ),
  ph as (
    select distinct on (a.k) a.k, a.phone
    from phall a join s on s.k = a.k left join lost_wa_status w on w.phone = a.phone
    order by a.k, (coalesce(w.found, false) and w.last_in is not null) desc, coalesce(w.found, false) desc, w.last_in desc nulls last, a.phone
  ),
  bk as (select distinct stl_key_fold(b.client_key) as k from client_bookings b, td where b.date >= td.d),
  ex as (select distinct stl_key_fold(e.client_key) as k from lost_excluded e where e.reason in ('Do not contact', 'Wrong number')),
  e as (
    select s.k, s.client, s.branch, s.step, s.msg, p.phone, w.found, w.checked_at, w.err, w.opted_out, w.is_blocked, w.tags, w.last_out,
           initcap(lower(regexp_replace(split_part(btrim(s.client), ' ', 1), '[.,]+$', ''))) as fn
    from s left join ph p on p.k = s.k left join lost_wa_status w on w.phone = p.phone
  )
  select e.k, e.client, e.branch, e.step, e.msg, e.phone, e.fn,
    case
      when e.phone is null then 'No mobile number on file'
      when e.checked_at is not null and (not coalesce(e.found, false) or e.err ilike 'contact 400%') then 'Not reachable on WhatsApp'
      when exists (select 1 from lost_send_optout o where o.phone = e.phone) or coalesce(e.opted_out, false) or coalesce(e.is_blocked, false)
           or exists (select 1 from unnest(coalesce(e.tags, '{}'::text[])) t where lower(t) in ('dnd', 'do not contact', 'lost-optout'))
           or e.k in (select ex.k from ex) then 'Opted out or do not contact'
      when e.k in (select bk.k from bk) then 'Has an appointment booked'
      when exists (select 1 from hr_send_jobs j where j.wk = p_wk and not j.dry and not j.is_test and j.status in ('queued', 'sending', 'sent') and (j.phone = e.phone or j.client_key = e.k))
        then 'Already queued or sent this Monday'
      when exists (select 1 from hr_send_jobs j where not j.dry and not j.is_test and j.status = 'failed' and j.phone = e.phone and j.requested_at > now() - interval '24 hours')
        then 'A message failed in the last 24 hours, not retried'
      when e.last_out >= now() - interval '24 hours'
           or exists (select 1 from hr_send_jobs j where j.phone = e.phone and j.status = 'sent' and not j.dry and not j.is_test and j.sent_at > now() - interval '24 hours')
           or exists (select 1 from nov_send_jobs j where j.phone = e.phone and j.status = 'sent' and not j.dry and not j.is_test and j.sent_at > now() - interval '24 hours')
           or exists (select 1 from lost_send_jobs j where j.phone = e.phone and j.status = 'sent' and not j.is_test and j.sent_at > now() - interval '24 hours')
        then 'Messaged in the last 24 hours'
      when length(e.fn) < 2 or length(e.fn) > 30 or e.fn ~ '[0-9@/\\]' then 'No usable first name'
    end
  from e
$$;

-- What still blocks a LIVE send of this Monday, in plain words. Empty = nothing blocks it. Used by the preview (shown on the page) and by the queue (refused).
create or replace function public.hr_send_blocks(p_wk date) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare cfg hr_send_config; today date := (now() at time zone 'Asia/Dubai')::date; out text[] := '{}'; n int; asof date; bad text;
begin
  select * into cfg from hr_send_config where id = 1;
  if not cfg.enabled then out := out || 'Sending is switched off'::text; end if;
  if not hr_send_week_ok(p_wk) then out := out || 'That Monday is not on the weekly list, or it is a skipped Monday'::text; end if;
  if p_wk <> today and p_wk <> today - 1 then out := out || ('A Monday is sent on its own day: ' || to_char(p_wk, 'FMDD Mon YYYY'))::text; end if;
  select m.asof into asof from hr_blast_weekly_meta m where m.id = 1;
  if asof is distinct from today then out := out || 'The weekly list was not counted today. Count again first'::text; end if;
  select count(*) into n from hr_blast_items i, jsonb_array_elements(i.data -> 'tasks') t
    where i.id = 'pre' and not exists (select 1 from hr_blast_checks c where c.id = t ->> 'id' and c.done);
  if n > 0 then out := out || (n || ' still open in Before sending')::text; end if;
  select string_agg(distinct coalesce(i.data ->> 'short', i.id), ', ') into bad
    from (select distinct w.msg from hr_blast_weekly w where w.wk = p_wk) w join hr_blast_items i on i.id = w.msg
    left join hr_blast_review r on r.blast_id = i.id where coalesce(r.review, 'none') <> 'ok';
  if bad is not null then out := out || ('Not approved yet: ' || bad)::text; end if;
  return out;
end $$;

-- ── page functions ───────────────────────────────────────────────────────────────────────────
-- The state and the counts. Everyone who can open the page reads it (no names, no numbers); 'can' says whether this person may use the controls.
create or replace function public.hr_send_info() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cfg hr_send_config; g record; lv int;
begin
  perform public.blast_plan_guard_read();
  select m.level into lv from public.dashboard_me() m limit 1;
  select * into cfg from hr_send_config where id = 1;
  select count(*) filter (where status in ('sent', 'failed')) as d,
         count(*) filter (where status = 'failed' or delivery = 'failed') as f,
         count(*) filter (where stop) as s into g
    from hr_send_jobs where not dry and not is_test and id > cfg.gate_from and status in ('sent', 'failed');
  return jsonb_build_object(
    'can', coalesce(lv = 5, false),
    'enabled', cfg.enabled, 'dry_run', cfg.dry_run, 'paused', cfg.paused, 'paused_reason', cfg.paused_reason, 'paused_at', cfg.paused_at,
    'channel', cfg.channel_label, 'slot_cap', cfg.slot_cap, 'slot_minutes', cfg.slot_minutes, 'min_from', cfg.min_from, 'min_to', cfg.min_to,
    'stop_pct', cfg.stop_pct, 'fail_pct', cfg.fail_pct, 'gate_min', cfg.gate_min,
    'today', (now() at time zone 'Asia/Dubai')::date,
    'counted', (select m.asof from hr_blast_weekly_meta m where m.id = 1),
    'gate', jsonb_build_object('sent', g.d, 'failed', g.f, 'stop', g.s),
    'weeks', (select coalesce(jsonb_object_agg(b.wk, jsonb_build_object(
        'state', b.state, 'run', b.run, 'dry', b.dry, 'plan', b.plan, 'queued_n', b.queued_n, 'skip', b.skip, 'by', b.queued_by, 'at', b.queued_at,
        'counts', (select jsonb_build_object(
            'queued', count(*) filter (where j.status in ('queued', 'sending')),
            'sent', count(*) filter (where j.status = 'sent' and coalesce(j.delivery, '') <> 'failed'),
            'delivered', count(*) filter (where j.status = 'sent' and j.delivery in ('delivered', 'read')),
            'read', count(*) filter (where j.status = 'sent' and j.delivery = 'read'),
            'failed', count(*) filter (where j.status = 'failed' or j.delivery = 'failed'),
            'skipped', count(*) filter (where j.status = 'skipped'),
            'cancelled', count(*) filter (where j.status = 'cancelled'),
            'stop', count(*) filter (where j.stop),
            'first_sent', min(j.sent_at), 'last_sent', max(j.sent_at))
          from hr_send_jobs j where j.wk = b.wk and j.run = b.run and not j.is_test),
        'errors', (select coalesce(jsonb_agg(jsonb_build_object('e', x.e, 'n', x.n) order by x.n desc), '[]'::jsonb)
          from (select coalesce(j.err_code, left(j.error, 90)) as e, count(*) as n from hr_send_jobs j
                where j.wk = b.wk and j.run = b.run and not j.is_test and (j.status in ('failed', 'skipped') or j.delivery = 'failed') group by 1 order by 2 desc limit 5) x))), '{}'::jsonb)
      from hr_send_weeks b));
end $$;

-- What a Send of this Monday would do right now, without queueing anything: how many would be queued, how many are dropped by the re-check and why, and what still blocks a live send.
create or replace function public.hr_send_preview(p_wk date) returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '90s' as $$
declare tot int; ok int; sk jsonb; per jsonb;
begin
  perform hr_send_guard();
  with c as materialized (select * from hr_send_candidates(p_wk))
  select count(*), count(*) filter (where reason is null),
         coalesce((select jsonb_object_agg(r.reason, r.n) from (select reason, count(*) n from c where reason is not null group by 1) r), '{}'::jsonb),
         coalesce((select jsonb_object_agg(r.msg, r.n) from (select msg, count(*) n from c where reason is null group by 1) r), '{}'::jsonb)
    into tot, ok, sk, per from c;
  return jsonb_build_object('wk', p_wk, 'total', tot, 'ok', ok, 'skip', sk, 'per', per, 'blocks', to_jsonb(hr_send_blocks(p_wk)),
    'confirm', 'SEND ' || upper(to_char(p_wk, 'FMDD MON')), 'counted_at', (select m.at from hr_blast_weekly_meta m where m.id = 1));
end $$;

-- Queue a Monday. p_plan 'one' = all today; 'two' = the second half waits until the next day, 11:30 am Dubai. A live send must pass hr_send_blocks and the typed words
-- (SEND 14 DEC); a dry run needs neither (nothing goes to any client). Returns how many were queued and why each of the others was not.
create or replace function public.hr_send_enqueue(p_wk date, p_plan text default 'one', p_confirm text default null) returns jsonb
language plpgsql security definer set search_path = public set statement_timeout = '90s' as $$
declare
  cfg hr_send_config; who text; b hr_send_weeks; run_no int; queued int; sk jsonb; tot int; ok int; blocks text[]; pl text; day2 timestamptz; want text;
begin
  who := hr_send_guard();
  select * into cfg from hr_send_config where id = 1;
  pl := case when p_plan = 'two' then 'two' else 'one' end;
  if not exists (select 1 from hr_blast_weekly w where w.wk = p_wk) then raise exception 'Nobody is on the weekly list for that Monday'; end if;
  if not cfg.dry_run then
    blocks := hr_send_blocks(p_wk);
    if array_length(blocks, 1) > 0 then raise exception '%', array_to_string(blocks, '. '); end if;
    want := 'SEND ' || upper(to_char(p_wk, 'FMDD MON'));
    if upper(regexp_replace(btrim(coalesce(p_confirm, '')), '\s+', ' ', 'g')) <> want then raise exception 'Type % to confirm', want; end if;
  end if;
  select * into b from hr_send_weeks where wk = p_wk;
  if found and b.state in ('running', 'paused') and exists (select 1 from hr_send_jobs j where j.wk = p_wk and j.run = b.run and j.status in ('queued', 'sending')) then
    raise exception 'This Monday is already queued. Cancel it first if you want to queue it again';
  end if;
  run_no := coalesce(b.run, 0) + 1;
  day2 := ((p_wk + 1)::timestamp + make_interval(mins => cfg.min_from)) at time zone 'Asia/Dubai';
  with c as materialized (select * from hr_send_candidates(p_wk)),
  good as (
    select c.*, d.tpl, d.msg as body, d.img, row_number() over (order by c.msg, c.k) as rn, count(*) over () as cnt
    from c cross join lateral hr_send_def(c.msg) d where c.reason is null
  ),
  ins as (
    insert into hr_send_jobs (wk, run, step, msg, client_key, client_name, phone, branch, channel_id, tpl, language, params, body_text, image_url, dry, next_try_at, requested_by)
    select p_wk, run_no, g.step, g.msg, g.k, g.client, g.phone, g.branch, cfg.channel_id, g.tpl, cfg.language, array[g.first_name],
           replace(g.body, '{{1}}', g.first_name), case when g.img is null then null else cfg.image_base || g.img end, cfg.dry_run,
           case when pl = 'two' and g.rn > (g.cnt + 1) / 2 and not cfg.dry_run then greatest(day2, now()) else now() end, who
    from good g
    on conflict (wk, phone) where status in ('queued', 'sending', 'sent') and not dry and not is_test do nothing
    returning 1
  )
  select (select count(*) from ins), (select count(*) from c), (select count(*) from c where reason is null),
         coalesce((select jsonb_object_agg(r.reason, r.n) from (select reason, count(*) n from c where reason is not null group by 1) r), '{}'::jsonb)
    into queued, tot, ok, sk;
  if ok > queued then sk := sk || jsonb_build_object('Already queued or sent this Monday', coalesce((sk ->> 'Already queued or sent this Monday')::int, 0) + (ok - queued)); end if;
  insert into hr_send_weeks as hw (wk, run, state, dry, plan, queued_n, skip, queued_by, queued_at, state_by, state_at)
  values (p_wk, run_no, 'running', cfg.dry_run, pl, queued, sk, who, now(), who, now())
  on conflict (wk) do update set run = excluded.run, state = 'running', dry = excluded.dry, plan = excluded.plan, queued_n = excluded.queued_n,
    skip = excluded.skip, queued_by = excluded.queued_by, queued_at = excluded.queued_at, state_by = excluded.state_by, state_at = excluded.state_at;
  return jsonb_build_object('queued', queued, 'total', tot, 'skip', sk, 'dry', cfg.dry_run, 'plan', pl);
end $$;

-- Pause the whole queue. The gate does this on its own when STOP or failures pass the limits.
create or replace function public.hr_send_pause() returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := hr_send_guard();
begin
  update hr_send_config set paused = true, paused_reason = 'Paused by ' || who, paused_at = now() where id = 1;
  return hr_send_info();
end $$;

-- Resume. This also resets what the gate counts from (otherwise it would stop again at once on the same numbers), so a person looks at the STOP and failed counts first.
create or replace function public.hr_send_resume() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform hr_send_guard();
  update hr_send_config set paused = false, paused_reason = null, paused_at = null, gate_from = (select coalesce(max(id), 0) from hr_send_jobs) where id = 1;
  return hr_send_info();
end $$;

-- Cancel what has not gone yet for a Monday. Messages already sent stay as they are.
create or replace function public.hr_send_cancel(p_wk date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := hr_send_guard(); b hr_send_weeks;
begin
  select * into b from hr_send_weeks where wk = p_wk;
  if not found then raise exception 'That Monday is not queued'; end if;
  update hr_send_jobs set status = 'cancelled', error = null where wk = p_wk and run = b.run and status = 'queued' and not is_test;
  update hr_send_weeks set state = 'cancelled', state_by = who, state_at = now() where wk = p_wk;
  return hr_send_info();
end $$;

-- One test message to ONE number typed on the page, through the same worker and template. In dry run mode it is a dry run row and nothing is posted.
-- A live test needs dry_run off (not enabled, window or pace: a test always goes at once).
create or replace function public.hr_send_test(p_msg text, p_phone text, p_first text default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare cfg hr_send_config; who text := hr_send_guard(); d record; ph text; fn text; new_id bigint;
begin
  select * into cfg from hr_send_config where id = 1;
  select * into d from hr_send_def(p_msg);
  ph := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(ph) < 9 or length(ph) > 15 then raise exception 'That is not a usable number'; end if;
  ph := '+' || ph;
  fn := coalesce(nullif(initcap(btrim(coalesce(p_first, ''))), ''), 'Kate');
  insert into hr_send_jobs (wk, run, step, msg, client_key, client_name, phone, branch, channel_id, tpl, language, params, body_text, image_url, dry, is_test, requested_by)
  values ((now() at time zone 'Asia/Dubai')::date, 0, 'test', p_msg, 'test-' || gen_random_uuid(), 'Test', ph, 'SAA', cfg.channel_id, d.tpl, cfg.language,
          array[fn], replace(d.msg, '{{1}}', fn), case when d.img is null then null else cfg.image_base || d.img end, cfg.dry_run, true, who)
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.hr_send_test_get(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform hr_send_guard();
  return (select jsonb_build_object('status', status, 'error', error, 'dry', dry, 'delivery', delivery, 'err_code', err_code) from hr_send_jobs where id = p_id and is_test);
end $$;

-- The switches and the pace. Pass only what changes: {"enabled": true} {"dry_run": false} {"slot_cap": 100}. Going live (dry_run false) needs the typed word LIVE.
create or replace function public.hr_send_config_set(p_patch jsonb, p_confirm text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := hr_send_guard();
begin
  if (p_patch ->> 'dry_run')::boolean is false and upper(btrim(coalesce(p_confirm, ''))) <> 'LIVE' then raise exception 'Type LIVE to go live'; end if;
  update hr_send_config set
    enabled = coalesce((p_patch ->> 'enabled')::boolean, enabled),
    dry_run = coalesce((p_patch ->> 'dry_run')::boolean, dry_run),
    slot_cap = coalesce((p_patch ->> 'slot_cap')::int, slot_cap),
    slot_minutes = coalesce((p_patch ->> 'slot_minutes')::int, slot_minutes),
    min_from = coalesce((p_patch ->> 'min_from')::int, min_from),
    min_to = coalesce((p_patch ->> 'min_to')::int, min_to),
    updated_at = now(), updated_by = who
  where id = 1;
  return hr_send_info();
end $$;

-- Count the weekly list again (step 1 of every Monday). It takes about a minute; the page asks hr_send_info until 'counted' is today if the connection drops first.
create or replace function public.hr_send_count() returns jsonb
language plpgsql security definer set search_path = public set statement_timeout = '175s' as $$
begin
  perform hr_send_guard();
  if exists (select 1 from hr_send_jobs j where j.status in ('queued', 'sending') and not j.is_test) then raise exception 'Messages are still queued. Wait for them, or cancel them, before counting again'; end if;
  perform public.hr_blast_weekly_refresh();
  return hr_send_info();
end $$;

-- ── worker functions (service role only) ─────────────────────────────────────────────────────
-- The gate: STOP replies over stop_pct, or failed messages over fail_pct, of what has been sent since the last resume, once at least gate_min have been sent.
create or replace function public.hr_send_gate() returns void
language plpgsql security definer set search_path = public as $$
declare cfg hr_send_config; d int; f int; s int;
begin
  select * into cfg from hr_send_config where id = 1;
  if cfg.paused then return; end if;
  select count(*), count(*) filter (where status = 'failed' or delivery = 'failed'), count(*) filter (where stop) into d, f, s
    from hr_send_jobs where not dry and not is_test and id > cfg.gate_from and status in ('sent', 'failed');
  if d < cfg.gate_min then return; end if;
  if s * 100.0 / d > cfg.stop_pct then
    update hr_send_config set paused = true, paused_at = now(), paused_reason = format('Paused by the gate: %s STOP replies of %s sent (%s%%, limit %s%%)', s, d, round(s * 100.0 / d, 1), cfg.stop_pct) where id = 1;
  elsif f * 100.0 / d > cfg.fail_pct then
    update hr_send_config set paused = true, paused_at = now(), paused_reason = format('Paused by the gate: %s failed of %s sent (%s%%, limit %s%%)', f, d, round(f * 100.0 / d, 1), cfg.fail_pct) where id = 1;
  end if;
end $$;

-- Take up to n queued messages. Dry run rows go whenever the worker runs. Live rows need: enabled, not dry_run, not paused, inside the Dubai window, the Monday running, and room
-- in the current slot (slot_cap per slot_minutes). Before it picks, queued live rows are checked again: booked from today on, or on an opt-out list, and are skipped.
-- A message stuck 'sending' for 10 minutes is marked failed, never re-sent (it may have gone).
create or replace function public.hr_send_claim(p_n int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cfg hr_send_config; mins int; n int; room int; slot_start timestamptz; today date := (now() at time zone 'Asia/Dubai')::date; live_ok boolean; out jsonb;
begin
  update hr_send_jobs set status = 'failed', error = 'Interrupted while sending. Look in respond.io before you retry; it may have gone.'
    where status = 'sending' and claimed_at < now() - interval '10 minutes';
  perform hr_send_gate();
  select * into cfg from hr_send_config where id = 1;
  mins := extract(hour from now() at time zone 'Asia/Dubai')::int * 60 + extract(minute from now() at time zone 'Asia/Dubai')::int;
  n := least(coalesce(p_n, cfg.per_run), cfg.per_run);
  live_ok := cfg.enabled and not cfg.dry_run and not cfg.paused and mins >= cfg.min_from and mins < cfg.min_to;
  if live_ok then
    update hr_send_jobs j set status = 'skipped', error = 'Booked since it was queued'
      where j.status = 'queued' and not j.dry and not j.is_test
        and j.client_key in (select stl_key_fold(b.client_key) from client_bookings b where b.date >= today);
    update hr_send_jobs j set status = 'skipped', error = 'On an opt-out list since it was queued'
      where j.status = 'queued' and not j.dry and not j.is_test
        and (exists (select 1 from lost_send_optout o where o.phone = j.phone)
             or exists (select 1 from lost_wa_status w where w.phone = j.phone and (w.opted_out or w.is_blocked)));
  end if;
  slot_start := date_bin(make_interval(mins => cfg.slot_minutes), now(), timestamptz '2026-01-01 00:00:00+04');
  select greatest(0, cfg.slot_cap - count(*)) into room from hr_send_jobs j
    where not j.dry and not j.is_test and j.status in ('sending', 'sent', 'failed') and j.claimed_at >= slot_start;
  with cand as (
    select j.id, j.is_test, case when j.dry or j.is_test then 0
             else row_number() over (partition by (j.dry or j.is_test) order by coalesce(b.queued_at, now()), j.id) end as rn
    from hr_send_jobs j left join hr_send_weeks b on b.wk = j.wk and b.run = j.run
    where j.status = 'queued' and j.next_try_at <= now()
      and (j.dry or (not cfg.dry_run and (j.is_test or (live_ok and b.state = 'running'))))
  ), pick as (
    select j.id from hr_send_jobs j join cand c on c.id = j.id
    where c.rn = 0 or c.rn <= room
    order by c.is_test desc, c.rn, j.id limit n for update of j skip locked
  ), upd as (
    update hr_send_jobs j set status = 'sending', claimed_at = now(), attempts = j.attempts + 1 from pick where j.id = pick.id returning j.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'phone', u.phone, 'channel_id', u.channel_id, 'tpl', u.tpl, 'language', u.language, 'params', u.params,
      'body_text', u.body_text, 'image_url', u.image_url, 'dry', u.dry, 'is_test', u.is_test, 'attempts', u.attempts) order by u.id), '[]'::jsonb)
  into out from upd u;
  return out;
end $$;

-- p_status: 'sent', 'queued' (try again after p_retry_min minutes; the third attempt fails for good), 'failed' or 'skipped'. A dry run row is marked sent with no message id.
create or replace function public.hr_send_finish(p_id bigint, p_status text, p_error text default null, p_message_id text default null,
  p_contact_id bigint default null, p_retry_min int default 5) returns void
language plpgsql security definer set search_path = public as $$
declare j hr_send_jobs;
begin
  select * into j from hr_send_jobs where id = p_id;
  if not found then return; end if;
  if p_status = 'sent' then
    update hr_send_jobs set status = 'sent', sent_at = now(), error = null, message_id = p_message_id, contact_id = coalesce(p_contact_id, contact_id),
      delivery = case when dry then null else 'sent' end where id = p_id;
  elsif p_status = 'queued' and j.attempts < 3 then
    update hr_send_jobs set status = 'queued', error = left(p_error, 300), next_try_at = now() + make_interval(mins => greatest(p_retry_min, 1)) where id = p_id;
  elsif p_status = 'queued' then
    update hr_send_jobs set status = 'failed', error = left('Gave up after 3 tries: ' || coalesce(p_error, ''), 300) where id = p_id;
  else
    update hr_send_jobs set status = case when p_status = 'skipped' then 'skipped' else 'failed' end, error = left(p_error, 300), contact_id = coalesce(p_contact_id, contact_id) where id = p_id;
  end if;
end $$;

-- Sent messages whose delivery and replies are due a look: about 5 minutes after the send, then 30 minutes, 2 hours, 8 hours and 24 hours.
create or replace function public.hr_send_status_todo(p_n int default 25) returns jsonb
language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'contact_id', x.contact_id, 'message_id', x.message_id, 'sent_at', x.sent_at) order by x.id), '[]'::jsonb)
  from (select j.id, j.contact_id, j.message_id, j.sent_at from hr_send_jobs j
        where j.status = 'sent' and not j.dry and not j.is_test and j.contact_id is not null and j.status_checks < 5
          and j.sent_at + (array[5, 30, 120, 480, 1440])[j.status_checks + 1] * interval '1 minute' <= now()
        order by j.sent_at limit p_n) x
$$;

-- What the look found: the best delivery word reached (read > delivered > failed > sent), Meta's error code, and whether she wrote STOP. A STOP also goes
-- on the shared opt-out list. The gate is judged after every save.
create or replace function public.hr_send_status_save(p_id bigint, p_delivery text default null, p_err_code text default null, p_stop boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare j hr_send_jobs; rk int; cur int;
begin
  select * into j from hr_send_jobs where id = p_id;
  if not found then return; end if;
  rk := case p_delivery when 'read' then 4 when 'delivered' then 3 when 'failed' then 2 when 'sent' then 1 else 0 end;
  cur := case j.delivery when 'read' then 4 when 'delivered' then 3 when 'failed' then 2 when 'sent' then 1 else 0 end;
  update hr_send_jobs set
    delivery = case when rk > cur then p_delivery else delivery end,
    delivery_at = case when rk > cur then now() else delivery_at end,
    err_code = coalesce(p_err_code, err_code),
    stop = stop or coalesce(p_stop, false),
    stop_at = case when coalesce(p_stop, false) and not stop then now() else stop_at end,
    status_checks = status_checks + 1, checked_at = now()
  where id = p_id;
  if coalesce(p_stop, false) then
    insert into lost_send_optout (phone, reason, added_by) values (j.phone, 'Wrote STOP after a Hair Rhythm message', 'hr-send-worker') on conflict (phone) do nothing;
  end if;
  perform hr_send_gate();
end $$;

-- The list behind a figure on the Sending card: names, salon, message and what happened. Never a phone number. Same readers as the weekly lists.
-- p_kind: queued, sent, delivered, failed, skipped, stop, or all.
create or replace function public.hr_send_clients(p_wk date, p_kind text default 'all') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb; r int;
begin
  perform public.blast_plan_guard_read();
  select b.run into r from hr_send_weeks b where b.wk = p_wk;
  with m as (
    select initcap(j.client_name) as client, j.branch, j.msg, j.step, j.sent_at,
      case when j.stop then 'Wrote STOP' when j.status = 'failed' or j.delivery = 'failed' then 'Failed' when j.status = 'skipped' then 'Skipped'
           when j.status = 'cancelled' then 'Cancelled' when j.status in ('queued', 'sending') then 'Waiting'
           when j.delivery = 'read' then 'Read' when j.delivery = 'delivered' then 'Delivered' else 'Sent' end as what,
      coalesce(j.err_code, j.error) as why
    from hr_send_jobs j
    where j.wk = p_wk and j.run = r and not j.is_test and (
      p_kind = 'all'
      or (p_kind = 'queued' and j.status in ('queued', 'sending'))
      or (p_kind = 'sent' and j.status = 'sent' and coalesce(j.delivery, '') <> 'failed')
      or (p_kind = 'delivered' and j.status = 'sent' and j.delivery in ('delivered', 'read'))
      or (p_kind = 'failed' and (j.status = 'failed' or j.delivery = 'failed'))
      or (p_kind = 'skipped' and j.status = 'skipped')
      or (p_kind = 'stop' and j.stop))
  ), shown as (select * from m order by sent_at desc nulls last, client limit 3000)
  select jsonb_build_object('total', (select count(*) from m),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('c', client, 'b', branch, 'g', msg, 'k', step, 'at', sent_at, 'w', what, 'y', why) order by sent_at desc nulls last, client) from shown), '[]'::jsonb))
  into out;
  return out;
end $$;

-- Supabase grants new functions to anon and authenticated by default; take that away, then give back only what the page needs (the level is checked inside each).
revoke all on function public.hr_send_guard(), public.hr_send_def(text), public.hr_send_week_ok(date), public.hr_send_candidates(date), public.hr_send_blocks(date),
  public.hr_send_info(), public.hr_send_preview(date), public.hr_send_enqueue(date, text, text), public.hr_send_pause(), public.hr_send_resume(), public.hr_send_cancel(date),
  public.hr_send_test(text, text, text), public.hr_send_test_get(bigint), public.hr_send_config_set(jsonb, text), public.hr_send_count(), public.hr_send_clients(date, text),
  public.hr_send_gate(), public.hr_send_claim(int), public.hr_send_finish(bigint, text, text, text, bigint, int), public.hr_send_status_todo(int),
  public.hr_send_status_save(bigint, text, text, boolean) from public, anon, authenticated;
grant execute on function public.hr_send_info(), public.hr_send_preview(date), public.hr_send_enqueue(date, text, text), public.hr_send_pause(), public.hr_send_resume(),
  public.hr_send_cancel(date), public.hr_send_test(text, text, text), public.hr_send_test_get(bigint), public.hr_send_config_set(jsonb, text), public.hr_send_count(), public.hr_send_clients(date, text) to authenticated;

-- Record of what is NOT done by this file (do these by hand, on Kate's word):
--   1. apply this file;
--   2. deploy the edge function hr-send-worker (supabase/functions/hr-send-worker/index.ts), verify_jwt on, secret RESPOND_TOKEN (the one nov-send-worker uses);
--   3. schedule it: select cron.schedule('hr-send-worker', '* 7-12 * * *', $$ select net.http_post(
--        url := 'https://gvijxenafoowajqktqvd.supabase.co/functions/v1/hr-send-worker',
--        headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer <the project anon key, as the other jobs use>'),
--        body := '{}'::jsonb, timeout_milliseconds := 60000); $$);          -- 07:00-12:59 UTC = 11:00 am to 4:59 pm Dubai; the window in hr_send_config does the real limiting
--   4. five messages (sm1, b1, b2, a2, a1) hold no template name in hr_blast_items, so they send as tr_hair_rhythm_<id>. Check those five names in respond.io before a live send;
--   5. to go live: the two switches on the page (Switch sending on, then Go live and type LIVE). Both start off: enabled false, dry_run true.

-- APPLIED 10 Dec 2026 (Kate's word): this file is in the database, hr-send-worker is deployed (verify_jwt on) and scheduled as cron job hr-send-worker, '* 7-12 * * *' UTC.
-- It went in with enabled = false and dry_run = true. Only the page switches change that.
