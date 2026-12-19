-- Rollback for dec_blast_offer_split.sql (19 Dec 2026). Drops the two NEW read-only functions. No existing function was replaced, so nothing else needs restoring.
drop function if exists public.dec_blast_offer_split(text);
drop function if exists public.dec_blast_offer_split_core(text);
