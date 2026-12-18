-- Rollback for dec_blast_drill.sql: removes the one new read-only function. Nothing else was touched.
drop function if exists public.dec_blast_drill(text, text, text, text);
