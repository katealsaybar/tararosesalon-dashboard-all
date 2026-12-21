-- dec_gifting_waves_ROLLBACK.sql (21 Dec 2026). Puts the December gifting list back in one group, as dec_gifting_build made it,
-- then puts the grp check back to its original seven values. Covers dec_gifting_waves.sql, dec_gifting_waves_1500.sql and dec_gifting_waves_2batch.sql.
update public.dec_blast_list set grp = 'single'
where blast_id = 'dec-gifting' and grp in ('w1-mon', 'w2-tue', 'w3-wed', 'w4-2plus-held', 'w5-retry-held', 'x-stopped', 'b1-1pm', 'b2-3pm');

alter table public.dec_blast_list drop constraint dec_blast_list_grp_check;
alter table public.dec_blast_list add constraint dec_blast_list_grp_check check (grp = any (array[
  'smoothing', 'lapsed', 'regular', 'single', 'beauty-lapsed', 'beauty-90', 'hair-only']));
