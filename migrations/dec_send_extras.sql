-- December smoothing sender: the three things the November card has and this one did not (Kate, 11 Dec 2026: "Yes, add them").
--
--   1. Left out when it was queued   dec_send_waves keeps, per queue, who queued it, when, how many, and how many were left out and why. dec_send_enqueue writes it.
--   2. Resend failed                 the twin of nov_send_resend (5 Nov 2026): one more try, 24 hours later, for a client Meta held back (131049, 130472). Never a third.
--   3. A figure opens its names      dec_send_drill returns the clients behind a number on the card: name, salon, group, status, time, reason. Level 5. Never a phone number.
--
-- ADDITIVE: two nullable columns, one new table, four new functions, two functions replaced with the same signature (dec_send_info, dec_send_enqueue).
-- Nothing here touches a queued or sent row. The worker functions (claim, finish, status, gate) are not changed. Every UPDATE has a WHERE.
-- Applied 11 Dec 2026 while the first wave (1,902, "All / All") was queued; that wave's left-out counts were counted then, a little after it was queued (counted_later).

set lock_timeout = '3s';

alter table public.dec_send_jobs add column if not exists resend_of bigint;
alter table public.dec_send_jobs add column if not exists retried_at timestamptz;
create index if not exists dec_send_jobs_resend_of on public.dec_send_jobs (resend_of) where resend_of is not null;

create table if not exists public.dec_send_waves (
  id bigserial primary key,
  wave text not null,
  dry boolean not null,
  queued_n int not null,
  total int,
  skip jsonb not null default '{}'::jsonb,                   -- reason -> how many, without 'Already queued or sent'
  counted_later boolean not null default false,              -- true for the wave queued before this table existed
  queued_by text,
  queued_at timestamptz not null default now()
);
alter table public.dec_send_waves enable row level security;
revoke all on public.dec_send_waves from anon, authenticated;

-- dec_send_enqueue, as before (dec_send.sql), plus one row in dec_send_waves for what it queued.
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
  if queued > 0 then
    insert into dec_send_waves (wave, dry, queued_n, total, skip, queued_by) values (wv, cfg.dry_run, queued, tot, sk - 'Already queued or sent', who);
  end if;
  return jsonb_build_object('queued', queued, 'total', tot, 'skip', sk, 'dry', cfg.dry_run, 'wave', wv);
end $$;

-- dec_send_info, as before, plus: 'drill' (the page may open names), 'wave' (the last live queue: who, when, left out), 'again' (the resends),
-- and a job that was sent again no longer counts in the cells or the reasons (its replacement does).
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
    'drill', true,
    'wave', (select jsonb_build_object('wave', w.wave, 'by', w.queued_by, 'at', w.queued_at, 'queued_n', w.queued_n, 'skip', w.skip, 'later', w.counted_later,
                                       'waves', (select count(*) from dec_send_waves x where not x.dry))
             from dec_send_waves w where not w.dry order by w.id desc limit 1),
    'again', (select jsonb_build_object(
                'n', count(*),
                'queued', count(*) filter (where j.status in ('queued', 'sending')),
                'delivered', count(*) filter (where j.status = 'sent' and j.delivery in ('delivered', 'read')),
                'failed', count(*) filter (where j.status = 'failed' or j.delivery = 'failed'))
              from dec_send_jobs j where not j.dry and not j.is_test and j.resend_of is not null),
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
            from dec_send_jobs j where not j.dry and not j.is_test and j.retried_at is null group by 1, 2) x),
    'dry_cells', (select coalesce(jsonb_agg(jsonb_build_object('s', x.salon, 'g', x.grp, 'n', x.n)), '[]'::jsonb)
      from (select j.salon, j.grp, count(*) n from dec_send_jobs j where j.dry and not j.is_test and j.status in ('queued', 'sending', 'sent') group by 1, 2) x),
    'errors', (select coalesce(jsonb_agg(jsonb_build_object('e', x.e, 'n', x.n) order by x.n desc), '[]'::jsonb)
      from (select coalesce(j.err_code, left(j.error, 90)) as e, count(*) as n from dec_send_jobs j
            where not j.dry and not j.is_test and j.retried_at is null and (j.status in ('failed', 'skipped') or j.delivery = 'failed') group by 1 order by 2 desc limit 5) x),
    'first_sent', (select min(sent_at) from dec_send_jobs where not dry and not is_test and status = 'sent'),
    'last_sent', (select max(sent_at) from dec_send_jobs where not dry and not is_test and status = 'sent'));
end $$;

-- ── Resend failed ────────────────────────────────────────────────────────────────────────────
-- Who is eligible, and the first reason someone is not (internal). Eligible: a first send that respond.io accepted and Meta then refused with 131049 or 130472, at least
-- 24 hours ago; she has not written STOP or written back, is not on an opt-out list, has no other message queued or sent, and was not messaged in the last 24 hours.
-- The booked-ahead switch is respected as it is at that moment. A job that is itself a resend is never sent a third time.
create or replace function public.dec_send_resend_pool()
returns table (job_id bigint, client_key text, phone text, salon text, grp text, err_code text, sent_at timestamptz, reason text, ready_at timestamptz)
language sql stable security definer set search_path = public set statement_timeout = '60s' as $$
  with td as (select (now() at time zone 'Asia/Dubai')::date as d),
  cf as (select c.include_booked as booked from dec_send_config c where c.id = 1),
  bk as (select distinct stl_key_fold(b.client_key) as k from client_bookings b, td where b.date >= td.d),
  ex as (select distinct stl_key_fold(e.client_key) as k from lost_excluded e where e.reason in ('Do not contact', 'Wrong number')),
  f as (
    select j.id, j.client_key, j.phone, j.salon, j.grp, j.err_code, j.sent_at, j.stop
    from dec_send_jobs j
    where not j.dry and not j.is_test and j.status = 'sent' and j.delivery = 'failed' and j.retried_at is null and j.resend_of is null
  )
  select f.id, f.client_key, f.phone, f.salon, f.grp, f.err_code, f.sent_at,
    case
      when f.err_code is null or not (f.err_code like '131049%' or f.err_code like '130472%') then 'Not delivered for another reason, not retried'
      when f.stop then 'Wrote STOP'
      when exists (select 1 from lost_send_optout o where o.phone = f.phone) or coalesce(w.opted_out, false) or coalesce(w.is_blocked, false)
           or exists (select 1 from unnest(coalesce(w.tags, '{}'::text[])) t where lower(t) in ('dnd', 'do not contact', 'lost-optout'))
           or stl_key_fold(f.client_key) in (select ex.k from ex) then 'Opted out or do not contact'
      when not (select booked from cf) and stl_key_fold(f.client_key) in (select bk.k from bk) then 'Has an appointment booked'
      when w.last_in is not null and w.last_in > f.sent_at then 'Wrote back since'
      when exists (select 1 from dec_send_jobs k where k.id <> f.id and not k.dry and not k.is_test and k.status in ('queued', 'sending', 'sent') and k.phone = f.phone) then 'Has another message queued or sent'
      when f.sent_at > now() - interval '24 hours' then 'Waiting: 24 hours have not passed yet'
      when w.last_out >= now() - interval '24 hours'
           or exists (select 1 from hr_send_jobs l where l.phone = f.phone and l.status = 'sent' and not l.dry and not l.is_test and l.sent_at > now() - interval '24 hours')
           or exists (select 1 from nov_send_jobs l where l.phone = f.phone and l.status = 'sent' and not l.dry and not l.is_test and l.sent_at > now() - interval '24 hours')
           or exists (select 1 from lost_send_jobs l where l.phone = f.phone and l.status = 'sent' and not l.is_test and l.sent_at > now() - interval '24 hours')
        then 'Messaged in the last 24 hours'
    end,
    f.sent_at + interval '24 hours'
  from f left join lost_wa_status w on w.phone = f.phone
$$;

-- What a Resend would do right now, without queueing anything.
create or replace function public.dec_send_resend_preview() returns jsonb
language plpgsql stable security definer set search_path = public set statement_timeout = '90s' as $$
declare tot int; ok int; sk jsonb; nxt timestamptz; codes jsonb;
begin
  perform dec_send_guard();
  with c as materialized (select * from dec_send_resend_pool())
  select count(*), count(*) filter (where reason is null),
         coalesce((select jsonb_object_agg(r.reason, r.n) from (select reason, count(*) n from c where reason is not null group by 1) r), '{}'::jsonb),
         (select min(ready_at) from c where reason like 'Waiting%'),
         coalesce((select jsonb_object_agg(r.code, r.n) from (select left(err_code, 6) code, count(*) n from c where reason is null group by 1) r), '{}'::jsonb)
    into tot, ok, sk, nxt, codes from c;
  return jsonb_build_object('total', tot, 'ok', ok, 'skip', sk, 'next_ready', nxt, 'codes', codes);
end $$;

-- Queue the resend. Live only: everything that blocks a live queue blocks this too, nothing else may still be queued, and the typed word RESEND.
create or replace function public.dec_send_resend(p_confirm text default null) returns jsonb
language plpgsql security definer set search_path = public set statement_timeout = '90s' as $$
declare who text; blocks text[]; r record; n int := 0; first_id bigint; new_id bigint; sk jsonb;
begin
  who := dec_send_guard();
  blocks := dec_send_blocks();
  if array_length(blocks, 1) > 0 then raise exception '%', array_to_string(blocks, '. '); end if;
  if upper(btrim(coalesce(p_confirm, ''))) <> 'RESEND' then raise exception 'Type RESEND to confirm'; end if;
  if exists (select 1 from dec_send_jobs j where not j.dry and not j.is_test and j.status in ('queued', 'sending')) then
    raise exception 'There are still messages queued. Wait for them, or cancel the rest first';
  end if;
  perform pg_advisory_xact_lock(hashtext('dec_send_resend'));
  for r in select * from dec_send_resend_pool() p where p.reason is null order by p.job_id loop
    -- one at a time: the old job leaves the one-per-number index, then its replacement takes the place
    update dec_send_jobs o set status = 'failed', retried_at = now(),
           error = 'Meta did not deliver it (' || coalesce(left(o.err_code, 6), '?') || '). Sent again on ' || to_char(now() at time zone 'Asia/Dubai', 'DD Mon HH24:MI') || ' Dubai time.'
     where o.id = r.job_id and o.status = 'sent' and o.retried_at is null;
    if not found then continue; end if;
    insert into dec_send_jobs (wave, client_key, client_name, salon, grp, phone, channel_id, tpl, language, params, body_text, image_url, dry, requested_by, resend_of)
    select o.wave, o.client_key, o.client_name, o.salon, o.grp, o.phone, o.channel_id, o.tpl, o.language, o.params, o.body_text, o.image_url, false, who || ' (resend)', o.id
      from dec_send_jobs o where o.id = r.job_id
    returning id into new_id;
    first_id := coalesce(first_id, new_id);
    n := n + 1;
  end loop;
  select coalesce(jsonb_object_agg(x.reason, x.n), '{}'::jsonb) into sk from (select reason, count(*) n from dec_send_resend_pool() where reason is not null group by 1) x;
  if n > 0 then
    -- the gate judges this resend on its own numbers
    update dec_send_config set gate_from = first_id - 1 where id = 1;
  end if;
  return jsonb_build_object('queued', n, 'skip', sk);
end $$;

-- ── The names behind a figure on the card (Level 5). Name, salon, group, status, time and reason; never a phone number. ───────────────────────────────
create or replace function public.dec_send_drill(p_metric text, p_reason text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  perform dec_send_guard();
  with pick as (
    select j.* from dec_send_jobs j
    where not j.dry and not j.is_test and case p_metric
      when 'queued' then j.retried_at is null and j.status in ('queued', 'sending')
      when 'sent_ok' then j.retried_at is null and j.status = 'sent' and coalesce(j.delivery, '') <> 'failed'
      when 'reached' then j.retried_at is null and j.status = 'sent' and j.delivery in ('delivered', 'read')
      when 'failed_any' then j.retried_at is null and (j.status = 'failed' or j.delivery = 'failed')
      when 'stop' then j.retried_at is null and j.stop
      when 'skipped' then j.retried_at is null and j.status = 'skipped'
      when 'notgone' then j.retried_at is null and (j.status in ('failed', 'skipped') or j.delivery = 'failed') and coalesce(j.err_code, left(j.error, 90)) is not distinct from p_reason
      when 'again' then j.resend_of is not null
      when 'again_queued' then j.resend_of is not null and j.status in ('queued', 'sending')
      when 'again_delivered' then j.resend_of is not null and j.status = 'sent' and j.delivery in ('delivered', 'read')
      when 'again_failed' then j.resend_of is not null and (j.status = 'failed' or j.delivery = 'failed')
      else false end
  )
  select jsonb_build_object('total', (select count(*) from pick),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('c', x.client_name, 's', x.salon, 'g', x.grp, 'st', x.st, 'at', x.sent_at, 'e', x.e) order by x.id)
      from (select p.id, p.client_name, p.salon, p.grp, p.sent_at, coalesce(p.err_code, p.error) as e,
              case when p.stop then 'Wrote STOP'
                   when p.status = 'queued' then 'Queued' when p.status = 'sending' then 'Sending now'
                   when p.status = 'sent' and p.delivery = 'read' then 'Read' when p.status = 'sent' and p.delivery = 'delivered' then 'Delivered'
                   when p.status = 'sent' and p.delivery = 'failed' then 'Not delivered' when p.status = 'sent' then 'Sent, not confirmed yet'
                   when p.status = 'failed' then 'Failed' when p.status = 'skipped' then 'Dropped just before sending' else initcap(p.status) end as st
            from pick p order by p.id limit 3000) x), '[]'::jsonb))
    into out;
  return out;
end $$;

revoke all on function public.dec_send_resend_pool(), public.dec_send_resend_preview(), public.dec_send_resend(text), public.dec_send_drill(text, text) from public, anon, authenticated;
grant execute on function public.dec_send_resend_preview(), public.dec_send_resend(text), public.dec_send_drill(text, text) to authenticated;

-- ── Run on its own, after the rest (it reads the whole list, so it is kept out of the transaction that alters dec_send_jobs) ──
-- The wave that was queued before this file: its left-out counts are what dec_send_candidates says now, minus the ones that are simply in the queue.
insert into public.dec_send_waves (wave, dry, queued_n, total, skip, counted_later, queued_by, queued_at)
select j.wave, false, count(*), null,
       coalesce((select jsonb_object_agg(r.reason, r.n) from (select reason, count(*) n from dec_send_candidates(null, null) where reason is not null and reason <> 'Already queued or sent' group by 1) r), '{}'::jsonb),
       true, min(j.requested_by), min(j.requested_at)
from public.dec_send_jobs j
where not j.dry and not j.is_test and not exists (select 1 from public.dec_send_waves)
group by j.wave;

