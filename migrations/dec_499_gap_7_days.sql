-- December AED 499 Mix and Match: leave out anyone already messaged by a blast this week (Kate, 17 Dec 2026).
-- Uses the sender's existing per-blast gap (dec_send_candidates: "Messaged in the last N days", checked against the December,
-- November, Lost, Hair Rhythm sends and her last outgoing WhatsApp message). The Lapse 999 blast already uses it with 3 days.
-- Seven days rather than "since Monday": the two differ by about 21 clients (smoothing, 11 to 13 Dec).
-- One value on the 499 row. Nothing is queued or sent. Restore: migrations/dec_499_gap_7_days_ROLLBACK.sql
update public.dec_blast_defs set min_gap_days = 7 where blast_id = 'dec-499' and min_gap_days is null;
