-- Undo gift_ringup_detect.sql (the notes already written on gift timelines stay, they are only notes).
drop function if exists public.gift_ringup_mark(text, text, date, text, text, numeric, text);
drop function if exists public.gift_ringup_due();
drop table if exists public.gift_ringup_seen;
