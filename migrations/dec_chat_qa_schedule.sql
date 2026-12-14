-- dec_chat_qa_schedule.sql (14 Dec 2026, Kate: "Yes, schedule it"). APPLIED on Supabase gvijxenafoowajqktqvd: table dec_qa_cron, pg_cron job 92 "dec-chat-qa", edge function dec-chat-qa v4.
-- Why: the chat reader (supabase/functions/dec-chat-qa) only ran when Level 5 pressed Read new chats now, 60 clients a press, and 1,898 clients were sent the
-- December smoothing message. Nobody had pressed it since the v3 fix on 11 Dec, so Every enquiry and Enquiries by day were empty although 39 clients had written back.
-- What it does: every 4 minutes from 10:00 to 21:59 Dubai (06:00 to 17:59 UTC), calls the function with { max: 40, rate: 10, key }: reads the next 40 clients who were sent the
-- message (oldest first, then open chats, then, every 3 hours, those with no reply yet) and rates up to 10 closed chats. Read only on respond.io, sends nothing to a client.
-- A run is at most 100 s, so runs never overlap. It stops by itself after 31 Dec 2026 (the offer ends 24 Dec).
--
-- HOW IT PROVES WHO IT IS. Every cron job in this project sends the PUBLIC (anon) key, which proves nothing, and the function only accepted the service role or a Level 5 person,
-- so the first scheduled calls were answered 403 "Level 5 only". Fix (same pattern as nl-chat-scan): a table only the service role can read holds a random key, the cron job
-- reads it inside the database and sends it as body.key, and the function (v4) compares it. No key is in this file, in git, or on any page.
create table if not exists public.dec_qa_cron (id int primary key default 1 check (id = 1), run_key text not null default (gen_random_uuid()::text || gen_random_uuid()::text));
alter table public.dec_qa_cron enable row level security;
revoke all on public.dec_qa_cron from anon, authenticated;
insert into public.dec_qa_cron (id) values (1) on conflict (id) do nothing;
--
-- The job (created by copying the command of the dec-send-worker job, so the Authorization header was never typed or shown, then changing the function name, body, timeout and stop date):
--   select cron.schedule('dec-chat-qa', '*/4 6-17 * * *', $cmd$
--     select net.http_post(
--       url := 'https://gvijxenafoowajqktqvd.supabase.co/functions/v1/dec-chat-qa',
--       headers := <same headers as the dec-send-worker job>,
--       body := jsonb_build_object('max',40,'rate',10,'key',(select run_key from public.dec_qa_cron where id = 1)),
--       timeout_milliseconds := 120000) where now() < timestamptz '2026-12-31 20:00+00'; $cmd$);
--
-- Stop it:  select cron.unschedule('dec-chat-qa');
-- Cost note: the rating step calls Claude (model in dec_qa_config.model) for each closed chat, once per chat, at most 10 a run. Turn the reader off with
--   update dec_qa_config set enabled = false where id = 1;   (the function then answers { off: true } and does nothing).
-- Rotate the key if it is ever shown:  update public.dec_qa_cron set run_key = gen_random_uuid()::text || gen_random_uuid()::text where id = 1;   (the job reads it fresh each run).
