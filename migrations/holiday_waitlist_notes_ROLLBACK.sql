-- Undo migrations/holiday_waitlist_notes.sql. The page shows no team notes without these functions.
-- The log table is the history itself, so it is kept; drop it by hand only if the notes are no longer wanted.
drop function if exists public.waitlist_note_save(bigint, bigint, text, boolean);
drop function if exists public.waitlist_notes();
