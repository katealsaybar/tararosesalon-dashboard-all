-- dec_chat_topic.sql (14 Dec 2026, Kate: "go" on the Every enquiry mockup with a separate "Asked about something else" sub-section).
-- APPLIED on Supabase gvijxenafoowajqktqvd on 14 Dec 2026 together with dec-chat-qa v5.
-- What it does: every saved chat gets a TOPIC, read from what the client wrote (not from our replies), so Every enquiry and Enquiries by day can split
--   smoothing | something else (blowdry, colour, price, booking, other) | stop (asked to be taken off the lists). Nothing is sent to a client, nothing is tagged.
-- Rules for the topic (the reader, dec-chat-qa v5, gives Claude the client's lines only, numbers and emails masked):
--   smoothing  she mentioned smoothing, keratin, the offer or its price at any point in the chat (smoothing always wins)
--   blowdry | colour | price (price list or general prices) | booking (change, cancel or ask for a time) | other   otherwise the main thing she asked about
--   stop       decided here from the text, not by Claude (dec_qa_removal): she asked to be taken off our lists. She is an opt-out, not an enquiry.
-- A chat with a new message is read again (topic_msgs differs from msg_count), the same way a rating is.
-- "Booked something" on the page = a booking of any service from today on (client_bookings, the same snapshot "Booked a smoothing" uses).
alter table public.dec_chat_review add column if not exists topic text, add column if not exists topic_msgs int;
alter table public.dec_chat_review drop constraint if exists dec_chat_review_topic_chk;
alter table public.dec_chat_review add constraint dec_chat_review_topic_chk check (topic is null or topic in ('smoothing','blowdry','colour','price','booking','other','stop'));

-- Chats that still need a topic: new ones and ones with new messages. Opt-outs are settled here (no Claude call).
create or replace function public.dec_qa_untopiced(p_n integer default 30) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
begin
  update dec_chat_review set topic = 'stop', topic_msgs = msg_count where topic is distinct from 'stop' and public.dec_qa_removal(msgs);
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'msgs', r.msgs, 'msg_count', r.msg_count) order by r.id)
    from (select * from dec_chat_review where (topic is null or topic_msgs is distinct from msg_count) and not public.dec_qa_removal(msgs) order by id limit greatest(p_n, 1)) r), '[]'::jsonb);
end $$;

create or replace function public.dec_qa_save_topic(p_id bigint, p_topic text, p_msgs integer) returns void
language sql security definer set search_path to 'public' as $$
  update dec_chat_review set topic = p_topic, topic_msgs = p_msgs
  where id = p_id and p_topic in ('smoothing','blowdry','colour','price','booking','other');
$$;
revoke all on function public.dec_qa_untopiced(integer) from public, anon, authenticated;
revoke all on function public.dec_qa_save_topic(bigint, text, integer) from public, anon, authenticated;

-- The page's list: adds topic and booked_any (a booking of any service from today on). Same guard and grants as before.
create or replace function public.dec_qa_list(p_status text default 'all') returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare who text := public.blast_plan_guard_read(); cfg record;
begin
  select * into cfg from dec_qa_config where id = 1;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.opened_at desc) from (
    select c.id, c.client_name as n, c.salon, c.src, c.grp, c.opened_at, c.last_msg_at, c.first_reply_mins as fr, c.handled_mins as ht, c.score, c.outcome, c.note,
           (c.last_msg_at >= now() - make_interval(hours => cfg.quiet_hours)) as open_now, c.msg_count,
           (c.last_from = 'client') as waiting,
           exists (select 1 from public.client_bookings b where b.date >= (now() at time zone 'Asia/Dubai')::date
                   and public.stl_key_fold(b.client_key) = public.stl_key_fold(c.client_key) and b.services ~* '(smooth|defrizz|keratin|liquid glass)') as booked,
           exists (select 1 from public.client_bookings b where b.date >= (now() at time zone 'Asia/Dubai')::date
                   and public.stl_key_fold(b.client_key) = public.stl_key_fold(c.client_key)) as booked_any,
           c.topic,
           c.q, public.dec_qa_removal(c.msgs) as removal
    from dec_chat_review c) x
    where case coalesce(p_status, 'all') when 'waiting' then x.waiting when 'bk' then x.booked when 'nb' then (not x.waiting and not x.booked) else true end), '[]'::jsonb);
end $$;
