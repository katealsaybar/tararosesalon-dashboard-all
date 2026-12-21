-- dec_gifting_gate.sql (21 Dec 2026, Kate: "25%, tulad ng Lost"). Failure gate for the December gifting blast only.
-- Before: dec_blast_defs fail_pct, stop_pct and gate_min were null for 'dec-gifting', so dec_send_gate() fell back to dec_send_config (5% failed, 2% STOP, from 50 sent).
-- December blasts failed 21.5% on the first blast a client got (11.2% Meta cap 131049) and 14.4% on the second, so 5% would pause Gifting inside the first hundred messages.
-- Now: pauses at 25% did not arrive (the limit Lost 999 and Lapse 999 use), 2% STOP, and only judges after 100 have gone. dec_send_gate() reads this per blast
-- (coalesce(d.fail_pct, cfg.fail_pct)), so no other blast and not dec_send_config change. Set directly, not through dec_blast_def_set (Level 5 session), at Kate's instruction in chat.
-- Rollback: migrations/dec_gifting_gate_ROLLBACK.sql.
update public.dec_blast_defs
set fail_pct = 25, stop_pct = 2, gate_min = 100, updated_at = now(), updated_by = 'Kate Alsaybar (set by Claude, 21 Dec 2026)'
where blast_id = 'dec-gifting';
