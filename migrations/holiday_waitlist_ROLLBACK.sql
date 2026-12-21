-- Undo migrations/holiday_waitlist.sql. This deletes every waiting list entry the database holds.
-- Gravity Forms keeps its own copy of each entry in WordPress (Forms > Entries), so nothing is lost from the form itself.
-- Also delete the Webhooks feed on the Waitlist form (Forms > Waitlist form > Settings > Webhooks) and the waitlist-intake function.
drop function if exists public.waitlist_set_status(bigint, text);
drop function if exists public.waitlist_list();
drop function if exists public.waitlist_can_read();
drop table if exists public.waitlist_requests;
drop table if exists public.waitlist_settings;
