-- Undo gift_ringup_autosend.sql (jobs already sent stay as they are).
drop function if exists public.gift_ringup_send(text);
alter table public.gift_send_config drop column if exists ringup_auto;
