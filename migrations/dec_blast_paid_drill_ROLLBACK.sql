-- Rollback for dec_blast_paid_drill.sql (18 Dec 2026). Drops the two new read-only functions; nothing else was changed by that migration.
drop function if exists public.dec_blast_paid_drill(text, text);
drop function if exists public.dec_blast_paid_drill_core(text, text);
