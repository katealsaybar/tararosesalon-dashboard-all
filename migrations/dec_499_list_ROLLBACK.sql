-- Rollback for migrations/dec_499_list.sql (17 Dec 2026).
-- Removes the 499 list rows and the builder, and puts the group check back to its four old values.
-- Run the delete first: the old check would refuse the new group names.
delete from public.dec_blast_list where blast_id = 'dec-499';
drop function if exists public.dec_499_build(date);
alter table public.dec_blast_list drop constraint if exists dec_blast_list_grp_check;
alter table public.dec_blast_list add constraint dec_blast_list_grp_check
  check (grp = any (array['smoothing'::text, 'lapsed'::text, 'regular'::text, 'single'::text]));
