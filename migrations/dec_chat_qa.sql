-- dec_chat_qa.sql (11 Dec 2026, Kate: "sigi buld"): Quality assurance for the December smoothing chats, and every enquiry counted.
-- WRITTEN, NOT APPLIED. Applying it is a database change and waits for Kate's word.
-- ADDITIVE ONLY: three new tables and the functions below. Nothing existing is changed, nothing is sent to a client, no tag is written to respond.io.
--
-- What it holds
--   dec_chat_review   one row per chat: a client who wrote back after the December message. The first message of the chat, when we first answered, when it went quiet, the five checks
--                     Claude made on the closed chat, the score, a one line coaching note, and the messages themselves (kept so the chat opens in a window without asking respond.io again).
--                     RLS on, no grant: it is only read through the functions below (Levels 3 and 5). A phone number is never stored here.
--   dec_qa_scan       which contacts the reader has looked at and when, so it reads each chat once and only comes back to chats that are open.
--   dec_qa_config     one row: the answer window in minutes (15 is a placeholder until Kate sets it), how long a chat is quiet before it counts as closed (24 hours),
--                     the model, and the respond.io tags that mark an enquiry from outside the blast (page, instagram, call, walkin). Empty until the tags exist.
--
-- Rules it follows
--   Every chat is read when it closes. Nothing is picked at random. A chat that gets a new message after it was read is read again.
--   First reply and handling time are worked out from the message times (not by Claude). "Answered" means a message from us after hers that is not the automatic reply to a button tap
--   (the worker marks automatic messages; see dec-chat-qa).
--   Quality is for coaching the team, by salon. No function here ranks people and none returns a staff name.
--   Names: Levels 3 and 5 (the same guard as dec_results: blast_plan_guard_read). A phone number never leaves.

create table if not exists public.dec_qa_config (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,            -- the reader does nothing until this is on
  answer_mins int not null default 15,               -- the "replied in" window, a placeholder until Kate sets it
  quiet_hours int not null default 24,               -- a chat with no message for this long is closed and gets read
  model text not null default 'claude-sonnet-5-5',
  source_tags jsonb not null default '{}'::jsonb,    -- {"tag name in respond.io": "page" | "instagram" | "call" | "walkin"}; empty until the tags exist
  last_run_at timestamptz,
  last_run jsonb
);
insert into public.dec_qa_config (id) values (1) on conflict do nothing;
alter table public.dec_qa_config enable row level security;
revoke all on public.dec_qa_config from anon, authenticated;

create table if not exists public.dec_chat_review (
  id bigserial primary key,
  contact_id bigint not null,
  src text not null default 'blast' check (src in ('blast', 'page', 'instagram', 'call', 'walkin')),
  salon text check (salon in ('SAA', 'KCA', 'MC', 'AQ')),
  grp text,
  client_key text,
  client_name text,
  sent_at timestamptz,                               -- when the December message went to her (blast chats)
  opened_at timestamptz not null,                    -- her first message after it
  last_msg_at timestamptz not null,
  last_from text not null check (last_from in ('client', 'us')),
  first_reply_at timestamptz,                        -- our first message after hers that is not automatic
  first_reply_mins int,
  handled_mins int,                                  -- first message to the last, once the chat is closed
  msg_count int not null default 0,
  msgs jsonb not null default '[]'::jsonb,           -- [{ "w": "c" | "s", "ts": epoch seconds, "t": text, "auto": true when automatic }], at most 120
  q boolean[],                                       -- the five checks, null until the closed chat has been read
  score int check (score between 0 and 5),
  gave_price boolean,
  outcome text,                                      -- one plain line: what happened
  note text,                                         -- one line of coaching
  read_at timestamptz,
  read_msgs int,                                     -- how many messages the chat had when it was read
  model text,
  created_at timestamptz not null default now(),
  unique (contact_id, opened_at)
);
create index if not exists dec_chat_review_open on public.dec_chat_review (last_msg_at);
create index if not exists dec_chat_review_unrated on public.dec_chat_review (id) where q is null;
alter table public.dec_chat_review enable row level security;
revoke all on public.dec_chat_review from anon, authenticated;

create table if not exists public.dec_qa_scan (
  contact_id bigint primary key,
  job_id bigint,
  scanned_at timestamptz not null default now(),
  had_chat boolean not null default false,
  last_ts bigint                                     -- the newest message time seen (epoch seconds), to know when to look again
);
alter table public.dec_qa_scan enable row level security;
revoke all on public.dec_qa_scan from anon, authenticated;

-- ── for the reader (service role only) ───────────────────────────────────────────────────────────────────────

-- Who to look at next: first the contacts never looked at (oldest send first), then chats that are still open, then, every 3 hours, those that had no reply.
create or replace function public.dec_qa_todo(p_n int default 40) returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (
    select j.id, j.contact_id, j.sent_at, j.salon, j.grp, j.client_key, j.client_name,
           sc.scanned_at, sc.had_chat,
           case when sc.contact_id is null then 0
                when sc.had_chat and exists (select 1 from dec_chat_review r where r.contact_id = j.contact_id and r.last_msg_at > now() - make_interval(hours => (select quiet_hours from dec_qa_config))) then 1
                when not sc.had_chat and sc.scanned_at < now() - interval '3 hours' then 2
                else 9 end as pri
    from dec_send_jobs j left join dec_qa_scan sc on sc.contact_id = j.contact_id
    where not j.is_test and not j.dry and j.status = 'sent' and j.retried_at is null and j.contact_id is not null)
  select coalesce(jsonb_agg(to_jsonb(x) order by x.pri, x.sent_at), '[]'::jsonb)
  from (select id, contact_id, sent_at, salon, grp, client_key, client_name, pri from s where pri < 9 order by pri, sent_at limit greatest(p_n, 1)) x;
$$;

create or replace function public.dec_qa_save_scan(p_contact bigint, p_job bigint, p_had boolean, p_last bigint) returns void
language sql security definer set search_path = public as $$
  insert into dec_qa_scan (contact_id, job_id, scanned_at, had_chat, last_ts) values (p_contact, p_job, now(), p_had, p_last)
  on conflict (contact_id) do update set scanned_at = now(), had_chat = excluded.had_chat, last_ts = excluded.last_ts, job_id = excluded.job_id;
$$;

-- One chat in. A chat that was already read keeps its rating unless it has new messages (then q is cleared so it is read again once it closes).
create or replace function public.dec_qa_save_chat(p_contact bigint, p_src text, p_salon text, p_grp text, p_key text, p_name text, p_sent timestamptz,
  p_opened timestamptz, p_last timestamptz, p_last_from text, p_reply timestamptz, p_reply_mins int, p_handled int, p_count int, p_msgs jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare rid bigint;
begin
  insert into dec_chat_review (contact_id, src, salon, grp, client_key, client_name, sent_at, opened_at, last_msg_at, last_from, first_reply_at, first_reply_mins, handled_mins, msg_count, msgs)
  values (p_contact, p_src, p_salon, p_grp, p_key, p_name, p_sent, p_opened, p_last, p_last_from, p_reply, p_reply_mins, p_handled, p_count, p_msgs)
  on conflict (contact_id, opened_at) do update set
    last_msg_at = excluded.last_msg_at, last_from = excluded.last_from, first_reply_at = excluded.first_reply_at, first_reply_mins = excluded.first_reply_mins,
    handled_mins = excluded.handled_mins, msg_count = excluded.msg_count, msgs = excluded.msgs,
    q = case when dec_chat_review.read_msgs is distinct from excluded.msg_count then null else dec_chat_review.q end,
    score = case when dec_chat_review.read_msgs is distinct from excluded.msg_count then null else dec_chat_review.score end
  returning id into rid;
  return rid;
end $$;

-- Closed chats that have not been read (or changed since): the reader sends these to Claude.
-- A client who writes "remove my number from your lists" (Belle, 11 Dec 2026: a chat like this is logged on the opt-out list by hand before the next blast).
-- True when any message FROM the client reads as a removal request. Same wording as the STOP check in dec-send-worker, so the two never disagree.
create or replace function public.dec_qa_removal(p_msgs jsonb) returns boolean
language sql immutable set search_path = public as $f$
  select exists (select 1 from jsonb_array_elements(coalesce(p_msgs, '[]'::jsonb)) m
    where m->>'w' = 'c' and (
      (m->>'t') ~* '^\W*(stop|unsubscribe|opt[\s-]?out|dnd)\W*$'
      or (m->>'t') ~* '\m(do\s*not|don''?t)\s+(contact|message|text|call|disturb|send)\M'
      or (m->>'t') ~* '\mnot\s+interested\M' or (m->>'t') ~* '\mremove\s+me\M'
      or (m->>'t') ~* '\m(remove|delete|erase|take)\s+(my|this)\s+(phone\s+|mobile\s+|whatsapp\s+|contact\s+)?(number|no\.?|contact|details|name|info)\M'
      or (m->>'t') ~* '\moff\s+(your|the)\s+(contact\s+|mailing\s+|broadcast\s+)?lists?\M'
      or (m->>'t') ~* '\mfrom\s+(your|the)\s+(contact\s+|mailing\s+|broadcast\s+)?lists?\M'
      or (m->>'t') ~* '\mtake\s+me\s+off\M' or (m->>'t') ~* '\mopt[\s-]?out\M' or (m->>'t') ~* '\munsubscribe\M'
      or (m->>'t') ~* '\mleave\s+me\s+alone\M' or (m->>'t') ~* '\mstop\s+(messaging|texting|contacting|sending|calling|these|this)\M'));
$f$;

create or replace function public.dec_qa_unrated(p_n int default 10) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'msgs', r.msgs, 'msg_count', r.msg_count) order by r.id), '[]'::jsonb)
  from (select * from dec_chat_review r
        where r.q is null and not public.dec_qa_removal(r.msgs) and r.last_msg_at < now() - make_interval(hours => (select quiet_hours from dec_qa_config))
        order by r.id limit greatest(p_n, 1)) r;
$$;

create or replace function public.dec_qa_save_rating(p_id bigint, p_q boolean[], p_gave_price boolean, p_outcome text, p_note text, p_model text) returns void
language sql security definer set search_path = public as $$
  update dec_chat_review set q = p_q, score = (select count(*) from unnest(p_q) x where x)::int, gave_price = p_gave_price,
         outcome = left(p_outcome, 160), note = left(p_note, 240), read_at = now(), read_msgs = msg_count, model = p_model
  where id = p_id and cardinality(p_q) = 5;
$$;

create or replace function public.dec_qa_mark_run(p_run jsonb) returns void
language sql security definer set search_path = public as $$
  update dec_qa_config set last_run_at = now(), last_run = p_run where id = 1;
$$;

-- ── for the page (Levels 3 and 5, the same guard as dec_results) ──────────────────────────────────────────

-- Counts for the Quality assurance tab and the two enquiry sections of Results. Read only. No staff name anywhere.
create or replace function public.dec_qa_results() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare who text := public.blast_plan_guard_read(); out jsonb; cfg record;
begin
  select * into cfg from dec_qa_config where id = 1;
  with r as (
    select c.*, (c.q is not null) as rated,
      (c.last_msg_at < now() - make_interval(hours => cfg.quiet_hours)) as closed,
      (c.last_from = 'client') as waiting_now,
      exists (select 1 from public.client_bookings b
              where b.date >= (now() at time zone 'Asia/Dubai')::date and public.stl_key_fold(b.client_key) = public.stl_key_fold(c.client_key)
                and b.services ~* '(smooth|defrizz|keratin|liquid glass)') as booked
    from dec_chat_review c),
  rr as (select *, case when score >= 4 then 'good' when score = 3 then 'okay' else 'needs_work' end as rating from r where rated)
  select jsonb_build_object(
    'at', now(),
    'enabled', cfg.enabled, 'answer_mins', cfg.answer_mins, 'quiet_hours', cfg.quiet_hours,
    'last_run_at', cfg.last_run_at,
    'contacts_total', (select count(distinct contact_id) from dec_send_jobs where not is_test and not dry and status = 'sent' and retried_at is null and contact_id is not null),
    'contacts_read', (select count(*) from dec_qa_scan),
    'total', (select count(*) from r),
    'open', (select count(*) from r where not closed),
    'rated', (select count(*) from r where rated),
    'good', (select count(*) from rr where rating = 'good'),
    'okay', (select count(*) from rr where rating = 'okay'),
    'needs_work', (select count(*) from rr where rating = 'needs_work'),
    'avg_score', (select round(avg(score)::numeric, 1) from rr),
    'first_reply_avg', (select round(avg(first_reply_mins))::int from r where first_reply_mins is not null),
    'first_reply_mid', (select round((percentile_cont(0.5) within group (order by first_reply_mins))::numeric)::int from r where first_reply_mins is not null),
    'within', (select count(*) from r where first_reply_mins is not null and first_reply_mins <= cfg.answer_mins),
    'replied_n', (select count(*) from r where first_reply_mins is not null),
    'handled_avg', (select round(avg(handled_mins))::int from r where closed and handled_mins is not null),
    'waiting', (select count(*) from r where waiting_now),
    'waiting_longest_mins', (select max(round(extract(epoch from now() - last_msg_at) / 60))::int from r where waiting_now),
    'booked', (select count(*) from r where booked),
    'removal', (select count(*) from dec_chat_review c where public.dec_qa_removal(c.msgs)),
    'booked_rated', (select count(*) from rr where booked),
    'gave_price', (select count(*) from r where gave_price),
    'checks', coalesce((select jsonb_agg(n order by i) from (select i, count(*) filter (where q[i]) as n from rr, generate_series(1, 5) i group by i) t), '[]'::jsonb),
    'salons', coalesce((select jsonb_agg(t order by t.salon) from (
        select salon, count(*) as chats, count(*) filter (where rated) as rated, round(avg(score)::numeric, 1) as avg_score,
               round(avg(first_reply_mins))::int as first_reply_avg, count(*) filter (where waiting_now) as waiting, count(*) filter (where booked) as booked
        from r where salon is not null group by salon) t), '[]'::jsonb),
    'sources', coalesce((select jsonb_agg(t order by t.src) from (select src, count(*) as asked, count(*) filter (where booked) as booked from r group by src) t), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(t order by t.d) from (
        select to_char(opened_at at time zone 'Asia/Dubai', 'YYYY-MM-DD') as d, count(*) as asked, count(*) filter (where first_reply_at is not null) as replied, count(*) filter (where booked) as booked
        from r group by 1) t), '[]'::jsonb),
    'tags_set', (select jsonb_typeof(source_tags) = 'object' and source_tags <> '{}'::jsonb from dec_qa_config where id = 1)
  ) into out;
  return out;
end $$;

-- The list of chats (no messages): who, salon, source, status, rating, times, outcome. p_status: all | waiting | nb (answered, not booked) | bk (booked).
create or replace function public.dec_qa_list(p_status text default 'all') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare who text := public.blast_plan_guard_read(); cfg record;
begin
  select * into cfg from dec_qa_config where id = 1;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.opened_at desc) from (
    select c.id, c.client_name as n, c.salon, c.src, c.grp, c.opened_at, c.last_msg_at, c.first_reply_mins as fr, c.handled_mins as ht, c.score, c.outcome, c.note,
           (c.last_msg_at >= now() - make_interval(hours => cfg.quiet_hours)) as open_now, c.msg_count,
           (c.last_from = 'client') as waiting,
           exists (select 1 from public.client_bookings b where b.date >= (now() at time zone 'Asia/Dubai')::date
                   and public.stl_key_fold(b.client_key) = public.stl_key_fold(c.client_key) and b.services ~* '(smooth|defrizz|keratin|liquid glass)') as booked,
           c.q, public.dec_qa_removal(c.msgs) as removal
    from dec_chat_review c) x
    where case coalesce(p_status, 'all') when 'waiting' then x.waiting when 'bk' then x.booked when 'nb' then (not x.waiting and not x.booked) else true end), '[]'::jsonb);
end $$;

-- One chat with its messages, for the window. Names and messages need the same Levels; a phone number is not in the row.
create or replace function public.dec_qa_chat(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare who text := public.blast_plan_guard_read(); out jsonb;
begin
  select jsonb_build_object('id', c.id, 'n', c.client_name, 'salon', c.salon, 'src', c.src, 'grp', c.grp, 'opened_at', c.opened_at, 'last_msg_at', c.last_msg_at,
           'fr', c.first_reply_mins, 'ht', c.handled_mins, 'q', c.q, 'score', c.score, 'outcome', c.outcome, 'note', c.note, 'msgs', c.msgs)
    into out from dec_chat_review c where c.id = p_id;
  return out;
end $$;

revoke all on function public.dec_qa_todo(int), public.dec_qa_save_scan(bigint, bigint, boolean, bigint),
  public.dec_qa_save_chat(bigint, text, text, text, text, text, timestamptz, timestamptz, timestamptz, text, timestamptz, int, int, int, jsonb),
  public.dec_qa_unrated(int), public.dec_qa_save_rating(bigint, boolean[], boolean, text, text, text), public.dec_qa_mark_run(jsonb) from public, anon, authenticated;
grant execute on function public.dec_qa_todo(int), public.dec_qa_save_scan(bigint, bigint, boolean, bigint),
  public.dec_qa_save_chat(bigint, text, text, text, text, text, timestamptz, timestamptz, timestamptz, text, timestamptz, int, int, int, jsonb),
  public.dec_qa_unrated(int), public.dec_qa_save_rating(bigint, boolean[], boolean, text, text, text), public.dec_qa_mark_run(jsonb) to service_role;
revoke all on function public.dec_qa_results(), public.dec_qa_list(text), public.dec_qa_chat(bigint) from public, anon, authenticated;
revoke all on function public.dec_qa_removal(jsonb) from public, anon, authenticated;
grant execute on function public.dec_qa_results(), public.dec_qa_list(text), public.dec_qa_chat(bigint) to authenticated;
