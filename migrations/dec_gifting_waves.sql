-- dec_gifting_waves.sql (21 Dec 2026, Kate: "today na, gated list"). Capacity-gated waves for the December gifting blast.
-- Why: the call centre cannot take the whole list in one go (Gifting was postponed on 18 Dec for that reason), and the list built on 14 Dec
--   had every client in one group ('single'), so dec_send_enqueue(p_grp) could not send in parts. The sender also has no gap rule for Gifting
--   (dec_blast_defs.cross_rules = false, min_gap_days null), so without waves it would send to ~3,800 clients who already had a December blast.
-- What it does: sets dec_blast_list.grp for blast_id 'dec-gifting' (only rows still 'single'). Nothing else. Sends nothing. dec_send_tier(grp, mix) returns grp,
--   so each wave is sent with dec_send_enqueue(p_grp => 'w1-mon') and its own typed "SEND n".
-- Waves, from dec_send_jobs (not dry, not test, status sent) as read on 21 Dec 2026:
--   w1-mon          no December blast yet, not retry_risk, not STOP                 (990 on 21 Dec)
--   w2-tue, w3-wed  exactly one December blast, not retry_risk, not STOP, split by gift-minded mix first (voucher, beauty, homecare, treatment, blowdry, other); 2,405 in all, 1,203 + 1,202
--   w4-2plus-held   two or more December blasts                                      (1,050, NOT sent until Kate says so)
--   w5-retry-held   retry_risk (Meta refused her on 131049/130472 etc.)                (387, NOT sent until Kate says so)
--   x-stopped       STOP since the list was built                                    (6, never sent)
-- Rebuilding the list (dec_gifting_build) deletes and recreates the rows, so it resets grp to 'single': run this again after any rebuild.
-- Rollback: migrations/dec_gifting_waves_ROLLBACK.sql (every row was 'single' before).
-- Schema change: dec_blast_list_grp_check only allowed smoothing, lapsed, regular, single, beauty-lapsed, beauty-90, hair-only (the first attempt
--   failed with 23514 and changed nothing). The check is widened to ALSO allow the six wave names below. Nothing is removed from it.

alter table public.dec_blast_list drop constraint dec_blast_list_grp_check;
alter table public.dec_blast_list add constraint dec_blast_list_grp_check check (grp = any (array[
  'smoothing', 'lapsed', 'regular', 'single', 'beauty-lapsed', 'beauty-90', 'hair-only',
  'w1-mon', 'w2-tue', 'w3-wed', 'w4-2plus-held', 'w5-retry-held', 'x-stopped']));

with dj as (
  select public.stl_key_fold(client_key) k, count(distinct blast_id) n, bool_or(stop) stopped
  from public.dec_send_jobs where not dry and not is_test and status = 'sent' group by 1
), x as (
  select l.client_key, l.mix, l.retry_risk, coalesce(dj.n, 0) nblast, coalesce(dj.stopped, false) stopped
  from public.dec_blast_list l left join dj on dj.k = l.client_key
  where l.blast_id = 'dec-gifting' and l.grp = 'single'
), one as (
  select client_key, row_number() over (order by case mix when 'voucher' then 1 when 'beauty' then 2 when 'homecare' then 3 when 'treatment' then 4 when 'blowdry' then 5 else 6 end, client_key) rn
  from x where not stopped and not retry_risk and nblast = 1
), w as (
  select x.client_key,
    case when x.stopped then 'x-stopped'
         when x.retry_risk then 'w5-retry-held'
         when x.nblast = 0 then 'w1-mon'
         when x.nblast = 1 then case when (select rn from one where one.client_key = x.client_key) <= 1203 then 'w2-tue' else 'w3-wed' end
         else 'w4-2plus-held' end g
  from x
)
update public.dec_blast_list l set grp = w.g
from w where l.blast_id = 'dec-gifting' and l.client_key = w.client_key and l.grp = 'single';
