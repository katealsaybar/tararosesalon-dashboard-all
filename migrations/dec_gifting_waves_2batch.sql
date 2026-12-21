-- dec_gifting_waves_2batch.sql (21 Dec 2026). The call centre (Belle, 21 Dec, 2:30 PM Manila) says send the gifting blast TODAY in 2 batches, 1 PM and 3 PM (Dubai),
-- instead of 1,500 a day to Wed. This replaces dec_gifting_waves_1500.sql. Kate: "oks ate noted".
-- Batches: b1-1pm = first 2,223 and b2-3pm = the rest (2,222 on 21 Dec) of everybody who is not held. Order: no December blast yet, then exactly one, then two or more;
--   inside each, gift-minded mix first (voucher, beauty, homecare, treatment, blowdry, other). So the clients with 2+ December blasts are at the END of b2.
-- Still separate: w5-retry-held (387, Meta refused her before, to be sent last and on its own so a refusal cannot hold up the others) and x-stopped (6, never sent).
-- Schema: dec_blast_list_grp_check also allows 'b1-1pm' and 'b2-3pm' (additive, nothing removed).
-- Only touches rows already in w1-w4 and only while no gifting job exists in dec_send_jobs. Sends nothing.
-- Rollback: migrations/dec_gifting_waves_ROLLBACK.sql (puts every row back to 'single' and the grp check to its original seven values).

alter table public.dec_blast_list drop constraint dec_blast_list_grp_check;
alter table public.dec_blast_list add constraint dec_blast_list_grp_check check (grp = any (array[
  'smoothing', 'lapsed', 'regular', 'single', 'beauty-lapsed', 'beauty-90', 'hair-only',
  'w1-mon', 'w2-tue', 'w3-wed', 'w4-2plus-held', 'w5-retry-held', 'x-stopped', 'b1-1pm', 'b2-3pm']));

with dj as (
  select public.stl_key_fold(client_key) k, count(distinct blast_id) n
  from public.dec_send_jobs where not dry and not is_test and status = 'sent' and blast_id <> 'dec-gifting' group by 1
), x as (
  select l.client_key, row_number() over (
      order by case coalesce(dj.n, 0) when 0 then 0 when 1 then 1 else 2 end,
               case l.mix when 'voucher' then 1 when 'beauty' then 2 when 'homecare' then 3 when 'treatment' then 4 when 'blowdry' then 5 else 6 end,
               l.client_key) rn,
         count(*) over () total
  from public.dec_blast_list l left join dj on dj.k = l.client_key
  where l.blast_id = 'dec-gifting' and l.grp in ('w1-mon', 'w2-tue', 'w3-wed', 'w4-2plus-held')
)
update public.dec_blast_list l
set grp = case when x.rn <= (x.total + 1) / 2 then 'b1-1pm' else 'b2-3pm' end
from x
where l.blast_id = 'dec-gifting' and l.client_key = x.client_key
  and not exists (select 1 from public.dec_send_jobs j where j.blast_id = 'dec-gifting');
