-- dec_gifting_waves_1500.sql (21 Dec 2026, Kate: "go reassign"). Replaces the 990 / 1,203 / 1,202 split of dec_gifting_waves.sql with 1,500 a day,
-- after the coordinators' chat: call centre takes about 1.5k a day, Mon 21 to Wed 23 Dec, nothing on the 24th (half day).
-- Order of sending: clients with no December blast yet, then exactly one, then two or more; inside each, gift-minded mix first
--   (voucher, beauty, homecare, treatment, blowdry, other). Mon = first 1,500, Tue = next 1,500, Wed = the rest (1,445 on 21 Dec).
-- Still held, not in any day: w5-retry-held (387, Meta refused her before) and x-stopped (6, STOP). w4-2plus-held is emptied (its clients are in the days now).
-- Only touches rows already in a wave (w1-w4), only while no gifting job exists in dec_send_jobs. Sends nothing.
-- Rollback: migrations/dec_gifting_waves_ROLLBACK.sql puts every row back to 'single'; then run dec_gifting_waves.sql again if the first split is wanted.

with dj as (
  select public.stl_key_fold(client_key) k, count(distinct blast_id) n
  from public.dec_send_jobs where not dry and not is_test and status = 'sent' and blast_id <> 'dec-gifting' group by 1
), x as (
  select l.client_key, row_number() over (
      order by case coalesce(dj.n, 0) when 0 then 0 when 1 then 1 else 2 end,
               case l.mix when 'voucher' then 1 when 'beauty' then 2 when 'homecare' then 3 when 'treatment' then 4 when 'blowdry' then 5 else 6 end,
               l.client_key) rn
  from public.dec_blast_list l left join dj on dj.k = l.client_key
  where l.blast_id = 'dec-gifting' and l.grp in ('w1-mon', 'w2-tue', 'w3-wed', 'w4-2plus-held')
)
update public.dec_blast_list l
set grp = case when x.rn <= 1500 then 'w1-mon' when x.rn <= 3000 then 'w2-tue' else 'w3-wed' end
from x
where l.blast_id = 'dec-gifting' and l.client_key = x.client_key
  and not exists (select 1 from public.dec_send_jobs j where j.blast_id = 'dec-gifting');
