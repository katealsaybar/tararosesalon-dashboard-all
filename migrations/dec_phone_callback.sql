-- dec_phone_callback.sql (14 Dec 2026, Kate: "lahat ng pop up window na may name ni client dapat merong phone number" and
--   "if walang response from us (automessages lang ni respond.io) eh babalikan natin si client after 1 hr no response").
-- APPLIED on Supabase gvijxenafoowajqktqvd on 14 Dec 2026.
-- 1. PHONE. The chat lists and the chat window get the client's phone (from the send queue, dec_send_jobs.phone, the number the message went to).
--    Who sees it: the same people who already see her NAME. dec_qa_list and dec_qa_chat are for Levels 3 and 5 (blast_plan_guard_read); dec_send_drill is Level 5 only (dec_send_guard).
--    Nothing else changes: no new table, no new grant. The earlier rule "a phone number never reaches the page" is retired for these three windows by Kate's word.
-- 2. CALL BACK. callback = true when no PERSON has answered her (only the automatic replies of respond.io: first_reply_mins is null), her first message is more than 60 minutes old,
--    she did not ask to be taken off the lists, and she has no booking from today on. It clears by itself when a person replies (the reader re-reads open chats) or she books.
--    callback_due_at = her first message + 60 minutes. The number of minutes is fixed at 60 here.
--    Nothing is SENT to anyone by this migration: it only marks the chats. How the call centre is told is a separate step.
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
           (select j.phone from public.dec_send_jobs j where j.contact_id = c.contact_id and not j.dry and not j.is_test and j.phone is not null order by j.id desc limit 1) as phone,
           (c.first_reply_mins is null and c.opened_at <= now() - interval '60 minutes' and not public.dec_qa_removal(c.msgs)
              and not exists (select 1 from public.client_bookings b where b.date >= (now() at time zone 'Asia/Dubai')::date
                              and public.stl_key_fold(b.client_key) = public.stl_key_fold(c.client_key))) as callback,
           c.opened_at + interval '60 minutes' as callback_due_at,
           c.q, public.dec_qa_removal(c.msgs) as removal
    from dec_chat_review c) x
    where case coalesce(p_status, 'all') when 'waiting' then x.waiting when 'bk' then x.booked when 'nb' then (not x.waiting and not x.booked) when 'cb' then x.callback else true end), '[]'::jsonb);
end $$;

create or replace function public.dec_qa_chat(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare who text := public.blast_plan_guard_read(); out jsonb;
begin
  select jsonb_build_object('id', c.id, 'n', c.client_name, 'salon', c.salon, 'src', c.src, 'grp', c.grp, 'opened_at', c.opened_at, 'last_msg_at', c.last_msg_at,
           'fr', c.first_reply_mins, 'ht', c.handled_mins, 'q', c.q, 'score', c.score, 'outcome', c.outcome, 'note', c.note, 'msgs', c.msgs,
           'phone', (select j.phone from public.dec_send_jobs j where j.contact_id = c.contact_id and not j.dry and not j.is_test and j.phone is not null order by j.id desc limit 1))
    into out from dec_chat_review c where c.id = p_id;
  return out;
end $$;

-- the send log windows: one more key per row, 'ph' (Level 5 only, as before)
do $$
declare d text;
begin
  select pg_get_functiondef('public.dec_send_drill(text,text,text,text,text)'::regprocedure) into d;
  if d like '%''ph'', x.phone%' then return; end if;
  d := replace(d, '''e'', x.e)', '''e'', x.e, ''ph'', x.phone)');
  d := replace(d, 'select p.id, p.client_name, p.salon,', 'select p.id, p.client_name, p.phone, p.salon,');
  if d not like '%''ph'', x.phone%' or d not like '%p.client_name, p.phone,%' then raise exception 'dec_send_drill not patched'; end if;
  execute d;
end $$;
