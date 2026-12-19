-- Undo for dec_blast_results_extra.sql (19 Dec 2026). The function is new, so undoing it only removes it.
-- The blast pages then show "Did not load" in the three new sections and nothing else changes.
drop function if exists public.dec_blast_results_extra(text);
