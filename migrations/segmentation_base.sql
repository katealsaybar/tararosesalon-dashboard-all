-- Segmentation (Kate, 18 Dec 2026): one row per client, with the numbers the Segmentation page counts from.
-- STATUS: first version APPLIED to the live database (gvijxenafoowajqktqvd) on 18 Dec 2026 after Kate's yes. PATCH ALSO APPLIED 18 Dec 2026 after Kate's second yes (Kate: always leave out Fratelli and Marasy clients): adds x_closed to seg_base and the 'closed' stage to _seg_rows, seg_overview and seg_run. Read back: 44,825 rows, 3,697 closed, 26,333 can be messaged, none of them at Fratelli or Marasy. Restore is segmentation_ROLLBACK.sql then the first version.
-- (first-version note) Applied 18 Dec 2026 after Kate's yes. Read back: 44,822 rows, five segments as tested; functions granted to authenticated only; cron seg-base-hourly active.
-- Tested 18 Dec 2026 inside a transaction that was rolled back (view builds in about 15 seconds; counts below). Before the apply (18 Dec 2026) the live database held no seg_* object.
--   44,822 clients: new 1,095, active 4,376, lapsed 4,175, lost 17,589, none 17,587 (matches the Client Book's 44,817 plus 5 who share a Phorest id with another branch row).
-- Restore: migrations/segmentation_ROLLBACK.sql (drops the cron job, the functions and the view; nothing else is touched).
--
-- seg_base   materialized view, one row per Phorest client (UAE, not archived). Refreshed hourly at :36 (cron seg-base-hourly), like client_book_base at :33.
--            Built from client_book_base (name, mobile, branches, last visit, DNC, Phorest marketing answer), sales_transaction_lines (visits, spend, families),
--            phorest_client_since (client since), client_bookings (booked from today), and the same WhatsApp / send-job tables the December blast builds read.
--            No grants to anon or authenticated: only the seg_* functions read it, and they check seg_access() first.
-- Segment (every client is in exactly one):
--   new     first visit in the last 3 months (last visit is on file)
--   active  last visit in the last 18 weeks (126 days), not new
--   lapsed  last visit 18 weeks to 12 months ago
--   lost    last visit more than 12 months ago
--   none    no sale on file (Kate, 18 Dec 2026: "5th segment"): 17,589 of 44,817 UAE clients on 18 Dec 2026
-- Standard rules (same order as the December blast pages, hub/dec-smoothing-blast.html, with 'closed' first): closed (Fratelli or Marasy is her latest salon, Kate 18 Dec 2026), mobile, wa, optout, sayno, meta, dup, booked.
--   WhatsApp is only known for numbers respond.io has been asked about (lost_wa_status, nov_blast_wa_facts), so wa = 'unchecked' stays IN and is counted on the page.
-- Spend and visits: a visit is a day with a sale line that is not a deposit or voucher; spend is the total of those lines, refund lines left out.
-- Families (page names): Colour, Treatments (treat + keratin), Cut, Nails, Beauty, Retail, Extensions.
-- Windows 6, 12 and 24 months end on the refresh date. Safe to run twice.

drop materialized view if exists public.seg_base;
create materialized view public.seg_base as
with p as (select (now() at time zone 'Asia/Dubai')::date as today),
cb as (
  select distinct on (b.phorest_id) b.phorest_id as pid, b.branch, b.codes, b.last_visit, b.dnc, b.mkt, b.email_status, b.email,
    regexp_replace(coalesce(b.mobile_norm, ''), '\D', '', 'g') as dg
  from public.client_book_base b
  where not b.archived and b.branch <> 'BAH'
  order by b.phorest_id, b.last_visit desc nulls last
),
items as materialized (select i.*, public.stl_item_kind(i.item) as kd from public.item_classes((select array_agg(distinct coalesce(item, '')) from public.sales_transaction_lines)) i),
ln as materialized (
  select l.client_id as pid, l.branch, l.date, l.total, i.family
  from public.sales_transaction_lines l
  join items i on i.item = coalesce(l.item, '')
  where l.client_id is not null and l.branch <> 'BAH' and i.kd not in ('non_sale', 'voucher') and i.item !~* 'refund'
),
ag as (
  select ln.pid, min(ln.date) as first_sale, max(ln.date) as last_sale,
    (array_agg(ln.branch order by ln.date desc))[1] as last_branch,
    count(distinct ln.date) filter (where ln.date > p.today - interval '6 months') as v6,
    count(distinct ln.date) filter (where ln.date > p.today - interval '12 months') as v12,
    count(distinct ln.date) filter (where ln.date > p.today - interval '24 months') as v24,
    coalesce(sum(ln.total) filter (where ln.date > p.today - interval '6 months'), 0) as s6,
    coalesce(sum(ln.total) filter (where ln.date > p.today - interval '12 months'), 0) as s12,
    coalesce(sum(ln.total) filter (where ln.date > p.today - interval '24 months'), 0) as s24,
    array_remove(array_agg(distinct case ln.family when 'colour' then 'Colour' when 'treat' then 'Treatments' when 'keratin' then 'Treatments' when 'cut' then 'Cut'
      when 'nails' then 'Nails' when 'beauty' then 'Beauty' when 'retail' then 'Retail' when 'extensions' then 'Extensions' end)
      filter (where ln.date > p.today - interval '6 months'), null) as f6,
    array_remove(array_agg(distinct case ln.family when 'colour' then 'Colour' when 'treat' then 'Treatments' when 'keratin' then 'Treatments' when 'cut' then 'Cut'
      when 'nails' then 'Nails' when 'beauty' then 'Beauty' when 'retail' then 'Retail' when 'extensions' then 'Extensions' end)
      filter (where ln.date > p.today - interval '12 months'), null) as f12,
    array_remove(array_agg(distinct case ln.family when 'colour' then 'Colour' when 'treat' then 'Treatments' when 'keratin' then 'Treatments' when 'cut' then 'Cut'
      when 'nails' then 'Nails' when 'beauty' then 'Beauty' when 'retail' then 'Retail' when 'extensions' then 'Extensions' end)
      filter (where ln.date > p.today - interval '24 months'), null) as f24
  from ln cross join p group by ln.pid
),
sn as (select s.phorest_id as pid, min(s.since_date) as since_date from public.phorest_client_since s group by 1),
-- phones (last 9 digits) that something must be checked against
wa as (
  select right(regexp_replace(w.phone, '\D', '', 'g'), 9) as p9,
    bool_or(w.checked_at is not null and (not coalesce(w.found, false) or coalesce(w.err, '') ilike 'contact 400%')) as bad,
    bool_or(w.checked_at is not null and coalesce(w.found, false)) as ok,
    bool_or(coalesce(w.is_blocked, false) or coalesce(w.opted_out, false)) as blocked
  from public.lost_wa_status w group by 1
),
fx as (
  select right(regexp_replace(f.phone, '\D', '', 'g'), 9) as p9,
    bool_or(f.api_status = 200 and f.has_wa = false) as bad, bool_or(f.has_wa) as ok, bool_or(coalesce(f.is_blocked, false)) as blocked
  from public.nov_blast_wa_facts f where f.checked_at is not null group by 1
),
stop9 as (
  select right(regexp_replace(j.phone, '\D', '', 'g'), 9) as p9 from public.nov_send_jobs j where not j.dry and not j.is_test and (j.stop or coalesce(j.err_code, '') ilike '%chosen to stop%')
  union select right(regexp_replace(j.phone, '\D', '', 'g'), 9) from public.dec_send_jobs j where not j.dry and not j.is_test and j.stop
),
meta9 as (
  select right(regexp_replace(j.phone, '\D', '', 'g'), 9) as p9 from public.nov_send_jobs j
    where not j.dry and not j.is_test and j.delivery = 'failed' and (j.err_code ilike '131049%' or j.err_code ilike '130472%' or j.err_code ilike '%undeliverable%')
  union select right(regexp_replace(j.phone, '\D', '', 'g'), 9) from public.dec_send_jobs j
    where not j.dry and not j.is_test and j.delivery = 'failed' and (j.err_code ilike '131049%' or j.err_code ilike '130472%' or j.err_code ilike '%undeliverable%')
  union select right(regexp_replace(j.phone, '\D', '', 'g'), 9) from public.lost_send_jobs j
    where not j.is_test and (j.error ilike '%131049%' or j.error ilike '%130472%' or j.error ilike '%undeliverable%')
),
-- the last day any outgoing WhatsApp reached this number (any blast, and respond.io's own last outgoing message): "Not messaged lately"
lm as (
  select p9, max(d) as last_msg from (
    select right(regexp_replace(j.phone, '\D', '', 'g'), 9) as p9, (j.sent_at at time zone 'Asia/Dubai')::date as d from public.nov_send_jobs j where not j.dry and not j.is_test and j.status = 'sent'
    union all select right(regexp_replace(j.phone, '\D', '', 'g'), 9), (j.sent_at at time zone 'Asia/Dubai')::date from public.dec_send_jobs j where not j.dry and not j.is_test and j.status = 'sent'
    union all select right(regexp_replace(j.phone, '\D', '', 'g'), 9), (j.sent_at at time zone 'Asia/Dubai')::date from public.lost_send_jobs j where not j.is_test and j.status = 'sent'
    union all select right(regexp_replace(w.phone, '\D', '', 'g'), 9), (w.last_out at time zone 'Asia/Dubai')::date from public.lost_wa_status w
    union all select right(regexp_replace(f.phone, '\D', '', 'g'), 9), (f.last_out at time zone 'Asia/Dubai')::date from public.nov_blast_wa_facts f
  ) q where p9 <> '' and d is not null group by p9
),
bk9 as (
  select distinct right(regexp_replace(x, '\D', '', 'g'), 9) as p9
  from public.client_bookings b cross join p
  join public.client_contacts c on public.stl_key_fold(c.client_key) = public.stl_key_fold(b.client_key)
  cross join lateral unnest(string_to_array(coalesce(c.mobile, ''), ' / ')) x
  where b.date >= p.today and btrim(x) <> ''
),
j as (
  select cb.*, ag.first_sale, ag.last_sale, ag.last_branch, coalesce(ag.v6, 0) v6, coalesce(ag.v12, 0) v12, coalesce(ag.v24, 0) v24,
    coalesce(ag.s6, 0) s6, coalesce(ag.s12, 0) s12, coalesce(ag.s24, 0) s24,
    coalesce(ag.f6, '{}') f6, coalesce(ag.f12, '{}') f12, coalesce(ag.f24, '{}') f24,
    sn.since_date,
    (cb.dg ~ '^9715\d{8}$' or (cb.dg !~ '^971' and length(cb.dg) between 9 and 15)) as mob_ok,
    right(cb.dg, 9) as p9,
    coalesce(wa.bad, false) or coalesce(fx.bad, false) as w_bad,
    coalesce(wa.ok, false) or coalesce(fx.ok, false) as w_ok,
    coalesce(wa.blocked, false) or coalesce(fx.blocked, false) as w_blocked,
    (st.p9 is not null) as stopped, (me.p9 is not null) as metafail, (bk.p9 is not null) as booked, lm.last_msg
  from cb left join ag on ag.pid = cb.pid left join sn on sn.pid = cb.pid
  left join lm on lm.p9 = right(cb.dg, 9)
  left join wa on wa.p9 = right(cb.dg, 9) left join fx on fx.p9 = right(cb.dg, 9)
  left join (select distinct p9 from stop9) st on st.p9 = right(cb.dg, 9)
  left join (select distinct p9 from meta9) me on me.p9 = right(cb.dg, 9)
  left join bk9 bk on bk.p9 = right(cb.dg, 9)
),
k as (
  select j.*, p.today,
    coalesce(j.last_sale, j.last_visit) as lastv,
    least(coalesce(j.since_date, date '9999-12-31'), coalesce(j.first_sale, date '9999-12-31')) as first_seen
  from j cross join p
)
select k.pid, now() as built_at, k.branch as book_branch, coalesce(k.last_branch, k.codes[1], k.branch) as msg_branch, k.codes, k.today as as_of,
  k.lastv as last_visit, case when k.first_seen = date '9999-12-31' then null else k.first_seen end as first_seen,
  case when k.lastv is null then 'none'
       when k.first_seen >= (k.today - interval '3 months')::date then 'new'
       when k.lastv >= k.today - 126 then 'active'
       when k.lastv >= k.today - 365 then 'lapsed'
       else 'lost' end as seg,
  k.v6, k.v12, k.v24, k.s6, k.s12, k.s24, k.f6, k.f12, k.f24, k.last_msg,
  (k.email_status = 'real' and k.email is not null) as has_email,
  k.dnc, k.mkt,
  (coalesce(k.last_branch, k.codes[1], k.branch) in ('FRA', 'MRY')) as x_closed,   -- Kate, 18 Dec 2026: Fratelli and Marasy clients are always left out (Bahrain is not in the view at all)
  not k.mob_ok as x_mobile,
  k.mob_ok and k.w_bad as x_wa,
  k.mob_ok and not k.w_ok and not k.w_bad as wa_unchecked,
  (k.dnc or k.w_blocked or k.stopped) as x_optout,
  (k.mkt = 'Said no') as x_sayno,
  k.metafail as x_meta,
  (k.mob_ok and row_number() over (partition by k.p9 order by k.lastv desc nulls last, k.pid) > 1) as x_dup,
  k.booked as x_booked
from k;

create unique index seg_base_k on public.seg_base (pid);
revoke all on public.seg_base from public, anon, authenticated;
