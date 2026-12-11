-- Newsletter, December 2026: the daily read of respond.io chats (Kate, 11 Dec 2026: "idagdag mo na rin yung API scan").
-- The respond.io workflow tags a chat only when the email's message OPENS a conversation. A client whose chat was already open is missed,
-- and so is every chat from 9 Dec to 12:23 pm on 11 Dec. The edge function nl-chat-scan reads the chats of contacts active since the last
-- read, after 4 pm Dubai (when the blast window is over, so it does not compete with the senders), and keeps one row per contact here.
-- No name, number or message text is kept: the contact id, when, and the words after "and" (which button). Service role only.
create table if not exists public.nl_chat_hits (
  contact_id bigint primary key,
  first_at   timestamptz not null,
  last_at    timestamptz not null,
  asks       text[] not null default '{}',
  found_at   timestamptz not null default now()
);
create table if not exists public.nl_chat_scan (
  id            int primary key default 1 check (id = 1),
  from_day      date,
  to_day        date,
  cursor        text not null default '',
  contacts_read int not null default 0,
  started_at    timestamptz,
  finished_at   timestamptz,
  done_day      date,          -- the last day a full read finished for
  last_run_at   timestamptz,
  note          text,
  run_key       text           -- the schedule sends this in the body; the function refuses a call without it
);
alter table public.nl_chat_hits enable row level security;
alter table public.nl_chat_scan enable row level security;
revoke all on public.nl_chat_hits, public.nl_chat_scan from anon, authenticated;
insert into public.nl_chat_scan (id, run_key) values (1, gen_random_uuid()::text) on conflict do nothing;

-- Schedule: every 3 minutes from 4:10 pm to 5:58 pm Dubai (12:10 to 13:58 UTC). A run that finds the day's read finished returns at once.
-- The function stops by itself after 31 Dec 2026. The Bearer is the public key the other jobs carry (copied inside SQL from job 70); the body's key is read from nl_chat_scan at run time.
-- select cron.schedule('nl-chat-scan-after-4pm', '10-58/3 12-13 * * *', $c$
--   select net.http_post(
--     url := 'https://gvijxenafoowajqktqvd.supabase.co/functions/v1/nl-chat-scan',
--     headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer <PUBLIC_KEY>'),
--     body := jsonb_build_object('key', (select run_key from public.nl_chat_scan where id = 1)), timeout_milliseconds := 150000);
-- $c$);
