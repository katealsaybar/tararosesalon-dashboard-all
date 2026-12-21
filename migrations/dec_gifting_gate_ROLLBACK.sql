-- dec_gifting_gate_ROLLBACK.sql (21 Dec 2026). Back to the sender default (5% failed, 2% STOP, from 50 sent) for Gifting.
update public.dec_blast_defs
set fail_pct = null, stop_pct = null, gate_min = null, updated_at = now(), updated_by = 'Kate Alsaybar (rollback of dec_gifting_gate)'
where blast_id = 'dec-gifting';
