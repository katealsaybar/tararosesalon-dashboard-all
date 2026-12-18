-- 18 Dec 2026 (Kate: "diff count, alam ko mas accurate itong nasa loob ng blast results"). Read only, counts only.
-- Problem: the overview's Results by blast said Smoothing 124 clients paid, AED 117,630; the Smoothing page said 90 clients, AED 94,940.
-- Cause: the Smoothing page (dec_results_core) matches Phorest appointments to clients by client_id, as the 16 Dec design says
-- (dec_blast_live_phorest_booked_at.sql: appointments carry only an abbreviated name, "Karen S."). dec_blast_live_core, dec_blast_visits_core and
-- dec_blast_paid_drill_core still matched by name, so a client who had booked BEFORE the blast was not recognised and was counted as paid.
-- Fix: the same four lines as dec_results_core (apx, idn, idm, ap) in all three, so the overview, every blast page, the visits and the paid-client lists agree.
-- Read before applying (rolled back test, 18 Dec 2026), paid clients / spent AED:
--   Smoothing 124 / 117,630 -> 90 / 94,940 (equals the Smoothing page). Lost 6 / 2,889 -> 6 / 2,889. Blow-dry 82 / 77,263 -> 44 / 44,270.
--   Lapse 2 / 1,420 -> 1 / 215. 499 Mix and Match 26 / 28,387 -> 11 / 14,246. Gifting 0 -> 0.
-- Kate chose "All blasts" in chat on 18 Dec 2026.
-- APPLIED on Supabase gvijxenafoowajqktqvd, 18 Dec 2026. Old versions saved in dec_sender_backup batch dec_blast_id_match_18dec. Undo: dec_blast_live_id_match_ROLLBACK.sql.

insert into public.dec_sender_backup (batch, fn, def)
  select 'dec_blast_id_match_18dec', proname, pg_get_functiondef(oid) from pg_proc
  where pronamespace = 'public'::regnamespace and proname in ('dec_blast_live_core', 'dec_blast_visits_core', 'dec_blast_paid_drill_core');

do $do$
declare d text; d2 text; o_apx text; o_ap text; n_apx text; fn text;
begin
  o_apx := $s$  apx as materialized (select public.stl_key_fold(public.stl_client_key(a.client_name)) as k, a.date, a.booked_at from public.phorest_appointments a where a.branch in ('SAA', 'KCA', 'MC', 'AQ') and a.date >= (select coalesce(min(sent_d), current_date) from fs)),$s$;
  o_ap := $s$  ap as (select fs.k, bool_or(x.booked_at < fs.sent_ts) as pre, bool_or(x.booked_at >= fs.sent_ts) as new from fs join apx x on x.k = fs.k and x.date >= fs.sent_d group by fs.k),$s$;
  n_apx := $s$  apx as materialized (select a.client_id, a.date, a.booked_at from public.phorest_appointments a where a.branch in ('SAA', 'KCA', 'MC', 'AQ') and a.date >= (select coalesce(min(sent_d), current_date) from fs)),
  idn as materialized (select distinct l.client_id, l.client_name from public.sales_transaction_lines l where l.client_id in (select client_id from apx) and nullif(trim(l.client_name), '') is not null),
  idm as materialized (select distinct n.client_id, public.stl_key_fold(public.stl_client_key(n.client_name)) as k from idn n),
  ap as (select fs.k, bool_or(x.booked_at < fs.sent_ts) as pre, bool_or(x.booked_at >= fs.sent_ts) as new from fs join idm on idm.k = fs.k join apx x on x.client_id = idm.client_id and x.date >= fs.sent_d group by fs.k),$s$;
  foreach fn in array array['dec_blast_live_core', 'dec_blast_visits_core', 'dec_blast_paid_drill_core'] loop
    select pg_get_functiondef(oid) into d from pg_proc where proname = fn and pronamespace = 'public'::regnamespace;
    d2 := replace(d, o_apx || E'\n' || o_ap, n_apx);
    if d2 = d then raise exception 'no change in %', fn; end if;   -- stops the whole block if a function no longer has the old lines
    execute d2;
  end loop;
end $do$;
