-- Kate, 28 Dec 2026 ("mabagal po"): December blast pages load faster. stl_key_fold ran on every send of every blast (12,000+ rows, about 0.36 of 0.45 seconds);
-- it now runs only on the rows of the blast being read. Same rows out: compared with the old function for all six blasts, 0 differences.
create or replace function public.dec_blast_credit(p_blast text)
returns table(k text, d date, booked boolean, cid text)
language sql stable security definer
set search_path to 'public'
as $function$
  with
  al as materialized (
    select distinct on (x.blast_id, x.phone) x.blast_id as b, x.phone, x.client_key, x.sent_at, (x.sent_at at time zone 'Asia/Dubai')::date as sent_d
    from public.dec_send_jobs x
    where x.blast_id like 'dec-%' and not x.is_test and not x.dry and x.status = 'sent' and x.retried_at is null and x.delivery is distinct from 'failed'
    order by x.blast_id, x.phone, x.sent_at),
  me as materialized (select al.phone, public.stl_key_fold(al.client_key) as k, al.sent_at, al.sent_d from al where al.b = p_blast),
  ot as materialized (select al.phone, al.sent_at, al.sent_d from al where al.b <> p_blast),
  ids as materialized (select distinct e.mobile_norm as phone, e.phorest_id as cid from public.phorest_client_emails e where e.mobile_norm in (select me.phone from me)),
  ad as materialized (select me.phone, a.date as d, min(a.booked_at) as bk from me join ids on ids.phone = me.phone join public.phorest_appointments a on a.client_id = ids.cid
    where a.branch in ('SAA', 'KCA', 'MC', 'AQ') and a.date >= me.sent_d group by me.phone, a.date),
  sd as materialized (select distinct me.phone, l.date as d from me join ids on ids.phone = me.phone join public.sales_transaction_lines l on l.client_id = ids.cid
    where l.date > me.sent_d and l.date >= (select min(m2.sent_d) from me m2)),
  dy as (
    select ad.phone, ad.d, true as booked from ad join me on me.phone = ad.phone
    where ad.bk >= me.sent_at
      and not exists (select 1 from ot where ot.phone = ad.phone and ot.sent_at > me.sent_at and ot.sent_at <= ad.bk)
    union all
    select sd.phone, sd.d, false from sd join me on me.phone = sd.phone
    where not exists (select 1 from ad where ad.phone = sd.phone and ad.d = sd.d)
      and not exists (select 1 from ot where ot.phone = sd.phone and ot.sent_at > me.sent_at and ot.sent_d < sd.d))
  select me.k, dy.d, dy.booked, ids.cid from dy join me on me.phone = dy.phone join ids on ids.phone = dy.phone
$function$;
