-- Rollback for migrations/dec_499_gap_7_days.sql (17 Dec 2026): the 499 goes back to no gap rule.
update public.dec_blast_defs set min_gap_days = null where blast_id = 'dec-499';
