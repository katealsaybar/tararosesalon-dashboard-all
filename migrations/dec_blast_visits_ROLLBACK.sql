-- Rollback for dec_blast_visits.sql (18 Dec 2026). Removes only the two new functions. dec_blast_live and dec_blast_live_core were never changed.
drop function if exists public.dec_blast_visits(text);
drop function if exists public.dec_blast_visits_core(text);
