-- Newsletter, December 2026: who the email was sent to (Kate, 17 Dec 2026: "walang result ng mga bumili sa respond.io or nag interact man lang").
-- OneSignal has no feed into the database, so the recipient lists of the seven sends (001 to 007) were exported from OneSignal (Audience activity, All activities)
-- on 17 Dec 2026 and loaded here, one row per email address. 1,987 addresses, none in more than one message; per message they equal OneSignal's Sent (437, 225, 143, 134, 239, 803, 6).
-- PRIVATE: the table holds email addresses, so row level security is on with no policy and nothing is granted to anon or authenticated. Only the service role and the
-- security definer function nl_results() (counts only) read it. No address, name or phone ever leaves the database. The addresses are NOT in this repo (it is public).
--   email    lower case address (primary key)
--   msg      '001' .. '007'
--   sent_at  when OneSignal delivered it (the message's first delivery for a bounce or failure)
--   flags    D delivered, O opened, C clicked, U unsubscribed, S reported spam, B bounced, F failed, P suppressed ('-' = none)
-- Rollback: drop function public.nl_results(); drop table public.nl_recipients;
create table if not exists public.nl_recipients (
  email   text primary key,
  msg     text not null,
  sent_at timestamptz not null,
  flags   text not null default '-'
);
alter table public.nl_recipients enable row level security;
revoke all on public.nl_recipients from anon, authenticated;
