-- dec_send_min_gap_days.sql (17 Dec 2026, Kate: "3 day rule yes but 14 day rule kahit wag na siguro? para mas marami tayong ma reach") for the Lapse 999 blast (dec-lapsed).
-- Until now a blast either had the cross rules ON (dec_blast_defs.cross_rules: no message in the last 24 hours, and the 14 day gap rule) or OFF. Lost and Lapse 999 are OFF.
-- New, per blast: dec_blast_defs.min_gap_days. When it is set, a client is left out ("Messaged in the last N days") if ANY blast message went to her in the last N days
-- (December sender, Hair Rhythm, November, Lost sender), or the chat shows a message from us in the last N days (lost_wa_status.last_out). Null = no rule, which is how
-- every other blast behaves. It is independent of cross_rules and of the 14 day switch (dec_send_config.gap_rule), so the 24 hour and 14 day rules stay OFF for dec-lapsed.
--
-- APPLIED on Supabase 17 Dec 2026. Old dec_send_candidates saved in dec_sender_backup batch dec_send_gapdays_17dec (id 35). dec_blast_defs for dec-lapsed set to min_gap_days = 3.
-- Checked after: dec-lapsed 3,107 rows, 374 left out for "Messaged in the last 3 days", 6 not reachable, 1 opted out, 2,726 able to go (A1 1,871, A2 855).
-- dec-blowdry and dec-lost counts did not move. Nothing queued, nothing resumed, sender not pointed at dec-lapsed.
--
-- ROLLBACK: update dec_blast_defs set min_gap_days = null where blast_id = 'dec-lapsed';  (turns the rule off, nothing else changes)
--   full: execute (select def from dec_sender_backup where id = 35); then alter table public.dec_blast_defs drop column min_gap_days;

alter table public.dec_blast_defs add column if not exists min_gap_days int check (min_gap_days is null or min_gap_days between 1 and 60);

-- dec_send_candidates was rewritten with two text replaces (pg_get_functiondef, replace, execute):
--   1. 'c.flag_mode as flag_mode,' -> 'c.flag_mode as flag_mode, (select d2.min_gap_days from dec_blast_defs d2 where d2.blast_id = coalesce(p_blast, c.blast_id)) as gd,'
--   2. before the "No usable first name" branch, a new branch:
--        when (select gd from cf) is not null and (e.last_out >= now() - make_interval(days => (select gd from cf))
--             or exists (select 1 from dec_send_jobs j where j.phone = e.phone and j.status = 'sent' and not j.dry and not j.is_test and j.sent_at > now() - make_interval(days => (select gd from cf)))
--             or exists (... the same on hr_send_jobs, nov_send_jobs and lost_send_jobs ...))
--          then 'Messaged in the last ' || (select gd from cf) || ' days'

update dec_blast_defs set min_gap_days = 3 where blast_id = 'dec-lapsed';
