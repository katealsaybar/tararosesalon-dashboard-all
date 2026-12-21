-- Rollback for gift_auto_send.sql (21 Dec 2026). Deletes the send queue and its history. The gift-cards bucket must be emptied in the dashboard before it can be removed.
drop function if exists public.gift_send_finish(bigint, text, text, text, bigint, int);
drop function if exists public.gift_send_claim();
drop function if exists public.gift_send_status(text);
drop function if exists public.gift_send_request(text, text);
drop function if exists public.gift_send_phone(text);
drop table if exists public.gift_send_jobs;
drop table if exists public.gift_send_config;
drop policy if exists gift_cards_read on storage.objects;
drop policy if exists gift_cards_add on storage.objects;
drop policy if exists gift_cards_change on storage.objects;
