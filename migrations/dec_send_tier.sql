-- dec_send_tier.sql (17 Dec 2026, Kate: "Add tier filter") so the Lapse 999 blast (dec-lapsed) can go tier A1 first, then A2.
-- The sender picks by salon and group only. dec_blast_list keeps every lapsed client in grp 'lapsed' and the tier in mix ('A1', 'A2'), and the grp column is limited to four values.
-- So the group the sender sees is now dec_send_tier(grp, mix): 'A1' or 'A2' for dec-lapsed, and the plain grp for every other blast (blow-dry mix is 'bd', gifting 'beauty' and so on,
-- Lost is 'B', smoothing 'sm' / 'both': none of them change). Because the tier is also what gets written to dec_send_jobs.grp, the wave picker, the funnel table, Cancel, the
-- figure drill-downs and results by group all work per tier with no other change. dec_lapsed_build still writes grp 'lapsed' and mix A1/A2, so a rebuild does not undo this.
--
-- APPLIED on Supabase 17 Dec 2026 (one DO block; it aborts if any text edit does not match). Old versions of the four functions saved in dec_sender_backup batch
-- dec_send_tier_17dec (ids 31 to 34). Signatures and grants unchanged (CREATE OR REPLACE), nothing queued, nothing resumed, sender not pointed at dec-lapsed.
-- Checked after: dec-lapsed A1 2,130 rows, 2,124 able to go; A2 977 rows, 976 able to go; dec-blowdry still regular 977 and single 1,561.
--
-- Changes (each is a text replace on the live function):
--   dec_send_candidates(text,text,boolean,boolean,text)  the list select returns dec_send_tier(x.grp, x.mix) as grp; the p_grp filter compares dec_send_tier(x.grp, x.mix)
--   dec_send_enqueue(text,text,text)                     'Unknown group' check compares dec_send_tier(x.grp, x.mix)
--   dec_send_audience()                                  the funnel's list counts group by dec_send_tier(x.grp, x.mix)
--   dec_send_info()                                      'groups' (what the wave picker offers) is the distinct dec_send_tier(x.grp, x.mix)
-- Page: js/dec-send.js GLABEL gets A1 and A2 labels (the picker reads the group names from dec_send_info.groups).
--
-- ROLLBACK: for each id 31 to 34 in dec_sender_backup (batch dec_send_tier_17dec), run: execute (select def from dec_sender_backup where id = <id>);
--   then drop function public.dec_send_tier(text, text);
--   Jobs queued as A1 or A2 before a rollback keep that grp; Cancel by group would then need the tier name.

create or replace function public.dec_send_tier(p_grp text, p_mix text) returns text language sql immutable set search_path to 'public'
  as $f$ select case when p_mix in ('A1', 'A2') then p_mix else p_grp end $f$;

-- The four functions were rewritten with this pattern (pg_get_functiondef, replace, execute). The replaced fragments:
--   candidates  'select x.client_key, x.client_name, x.salon, x.grp, x.phone, x.first_name, x.name_ok, x.msg14'
--               -> 'select x.client_key, x.client_name, x.salon, public.dec_send_tier(x.grp, x.mix) as grp, x.phone, x.first_name, x.name_ok, x.msg14'
--               '(p_grp is null or x.grp = p_grp)' -> '(p_grp is null or public.dec_send_tier(x.grp, x.mix) = p_grp)'
--   enqueue     'x.blast_id = cfg.blast_id and x.grp = p_grp' -> 'x.blast_id = cfg.blast_id and public.dec_send_tier(x.grp, x.mix) = p_grp'
--   audience    'select x.salon, x.grp, count(*) filter (where x.left_out is null)' -> 'select x.salon, public.dec_send_tier(x.grp, x.mix) as grp, count(*) filter (where x.left_out is null)'
--   info        'select distinct x.grp as g from dec_blast_list x' -> 'select distinct public.dec_send_tier(x.grp, x.mix) as g from dec_blast_list x'
