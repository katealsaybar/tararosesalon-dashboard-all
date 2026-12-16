-- dec_blast_live_sold.sql (16 Dec 2026, Kate: "1. what was sold"). Adds WHAT WAS SOLD to dec_blast_live_core for every December blast page.
-- ADDITIVE and READ ONLY: the function keeps every key it had and adds three: sold, sold_cat, sold_total. Counts only: item names, clients, lines and AED. No client name or phone leaves it.
-- The lines are exactly the ones behind Revenue: the clients counted as Paid (a till sale since her first send, visit rules as before, not a client who only had a visit booked before the blast),
-- every line that is not SKIP in item_classes. So sold_total equals the sum of rev.
--   sold      top 80 items by AED: { item, cat, kind (service | product), n clients, lines, aed, by [SAA, KCA, MC, AQ] clients }
--   sold_cat  the same money by item class (category and kind), so a long tail of items still adds up
--   sold_total  all the AED in those lines
-- The old version is saved first in dec_sender_backup (batch dec_blast_live_core_16dec_sold). Rollback: select def from dec_sender_backup where batch = 'dec_blast_live_core_16dec_sold' and run it.
insert into public.dec_sender_backup (batch, fn, def)
select 'dec_blast_live_core_16dec_sold', 'dec_blast_live_core', pg_get_functiondef(p.oid)
from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'dec_blast_live_core';

create or replace function public.dec_blast_live_core(p_blast text) returns jsonb
 language plpgsql stable security definer set search_path to 'public' as $function$
declare out jsonb;
begin
  if p_blast is null or p_blast !~ '^dec-[a-z0-9]+$' then raise exception 'Unknown blast'; end if;
  with
  sal(code, ord) as (values ('SAA', 1), ('KCA', 2), ('MC', 3), ('AQ', 4)),
  cfg as (select '.'::text as bk_re, null::text as pay_re, null::text as pay_family, false as offer_only),
  lst as (select salon, count(*) as n, count(*) filter (where left_out is null) as ok from public.dec_blast_list where blast_id = p_blast group by salon),
  j as (
    select x.id, x.salon, x.client_key, x.sent_at, x.status, x.delivery, x.err_code, x.stop, x.retried_at,
           w.last_in, w.checked_at as wa_checked, public.stl_key_fold(x.client_key) as fk
    from public.dec_send_jobs x left join public.lost_wa_status w on w.phone = x.phone
    where x.blast_id = p_blast and not x.is_test and not x.dry),
  s as (select * from j where status = 'sent' and retried_at is null),
  jc as (
    select salon,
      count(*) filter (where status = 'sent' and retried_at is null and delivery = 'read') as rd,
      count(*) filter (where status = 'sent' and retried_at is null and delivery = 'delivered') as dl,
      count(*) filter (where status = 'sent' and retried_at is null and delivery = 'sent') as wt,
      count(*) filter (where status = 'sent' and retried_at is null and delivery = 'failed') as bad,
      count(*) filter (where status = 'sent' and retried_at is null and stop) as stp,
      count(*) filter (where status = 'sent' and retried_at is null and last_in > sent_at) as wrote,
      count(*) filter (where status = 'sent' and retried_at is null and wa_checked > sent_at) as chk,
      count(*) filter (where status = 'cancelled') as canc,
      count(*) filter (where retried_at is not null) as resent,
      count(*) filter (where status in ('queued', 'sending')) as q,
      count(*) filter (where status = 'sent' and retried_at is null and delivery = 'failed' and err_code like '131049%') as w1,
      count(*) filter (where status = 'sent' and retried_at is null and delivery = 'failed' and err_code like 'WhatsApp Business API: Message undeliverable%') as w2,
      count(*) filter (where status = 'sent' and retried_at is null and delivery = 'failed' and err_code like '130472%') as w3,
      count(*) filter (where status = 'sent' and retried_at is null and delivery = 'failed' and err_code like 'LOADING%') as w4
    from j group by salon),
  fs as (select distinct on (fk) fk as k, salon, (sent_at at time zone 'Asia/Dubai')::date as sent_d, sent_at as sent_ts from s order by fk, sent_at),
  apx as materialized (select public.stl_key_fold(public.stl_client_key(a.client_name)) as k, a.date, a.booked_at from public.phorest_appointments a where a.branch in ('SAA', 'KCA', 'MC', 'AQ') and a.date >= (select coalesce(min(sent_d), current_date) from fs)),
  ap as (select fs.k, bool_or(x.booked_at < fs.sent_ts) as pre, bool_or(x.booked_at >= fs.sent_ts) as new from fs join apx x on x.k = fs.k and x.date >= fs.sent_d group by fs.k),
  sl as (
    select public.stl_key_fold(public.stl_client_key(l.client_name)) as k, l.date, l.item, l.total,
           (coalesce(l.employee_name, '') !~* '^\s*business\M' and l.client_name !~* '\mstaff\M'
            and public.stl_item_kind(l.item) not in ('non_sale', 'voucher')
            and bool_or(nullif(trim(l.payment_raw), '') is not null) over (partition by l.branch, l.date, l.sale_id)
            and l.day_spend_ok) as vis_ok
    from public.sales_transaction_lines l
    where l.date >= (select coalesce(min(sent_d), current_date) from fs) and nullif(trim(l.client_name), '') is not null),
  ln as (select fs.k, sl.item, sl.total, sl.vis_ok from fs join sl on sl.k = fs.k and sl.date >= fs.sent_d),
  cl as (select * from public.item_classes(coalesce((select array_agg(distinct item) from ln), '{}'::text[]))),
  pay as (
    select ln.k, sum(ln.total) as spent, bool_or(ln.vis_ok) as vis
    from ln join cl c on c.item = ln.item cross join cfg
    where c.category <> 'SKIP' and c.family <> 'skip'
      and (not cfg.offer_only
           or (cfg.pay_re is not null and ln.item ~* cfg.pay_re)
           or (cfg.pay_family is not null and c.family = cfg.pay_family and c.kind = 'service'))
    group by 1),
  y as (
    select fs.salon, coalesce(ap.new, false) as ahead,
           (pay.k is not null and pay.spent > 0 and pay.vis) as paid,
           case when pay.spent > 0 and pay.vis then pay.spent else 0 end as spent
    from fs left join ap on ap.k = fs.k left join pay on pay.k = fs.k and not (coalesce(ap.pre, false) and not coalesce(ap.new, false))),
  yc as (select salon, count(*) filter (where ahead or paid) as booked, count(*) filter (where paid) as paid, round(coalesce(sum(spent), 0)) as rev from y group by salon),
  -- what was sold: the till lines of the clients counted as Paid, same filters as pay, so the total is the revenue
  py as (select fs.k, fs.salon from fs left join ap on ap.k = fs.k join pay on pay.k = fs.k and not (coalesce(ap.pre, false) and not coalesce(ap.new, false)) where pay.spent > 0 and pay.vis),
  sd as (select ln.item, c.category as cat, c.kind, py.salon, ln.k, ln.total from ln join cl c on c.item = ln.item join py on py.k = ln.k where c.category <> 'SKIP' and c.family <> 'skip'),
  sold_i as (
    select item, cat, kind, count(distinct k) as n, count(*) as lines, round(sum(total)) as aed,
           jsonb_build_array(count(distinct k) filter (where salon = 'SAA'), count(distinct k) filter (where salon = 'KCA'), count(distinct k) filter (where salon = 'MC'), count(distinct k) filter (where salon = 'AQ')) as by_s
    from sd group by item, cat, kind order by sum(total) desc limit 80),
  sold_c as (select cat, kind, count(distinct k) as n, count(*) as lines, round(sum(total)) as aed from sd group by cat, kind)
  select jsonb_build_object(
    'blast', p_blast,
    'at', now(),
    'first_send', (select min(sent_at) from s),
    'last_send', (select max(sent_at) from s),
    'sales_to', (select max(date) from public.sales_transaction_lines),
    'bookings_pulled', (select max(pulled_on) from public.client_bookings),
    'wa_check', (select max(checked_at) from public.lost_wa_status),
    'list_all', (select coalesce(sum(n), 0) from lst),
    'list', (select jsonb_agg(coalesce(l.ok, 0) order by sal.ord) from sal left join lst l on l.salon = sal.code),
    'left_out', (select jsonb_agg(coalesce(l.n - l.ok, 0) order by sal.ord) from sal left join lst l on l.salon = sal.code),
    'queued', (select jsonb_agg(coalesce(c.q, 0) order by sal.ord) from sal left join jc c on c.salon = sal.code),
    'read', (select jsonb_agg(coalesce(c.rd, 0) order by sal.ord) from sal left join jc c on c.salon = sal.code),
    'del', (select jsonb_agg(coalesce(c.dl, 0) order by sal.ord) from sal left join jc c on c.salon = sal.code),
    'wait', (select jsonb_agg(coalesce(c.wt, 0) order by sal.ord) from sal left join jc c on c.salon = sal.code),
    'bad', (select jsonb_agg(coalesce(c.bad, 0) order by sal.ord) from sal left join jc c on c.salon = sal.code),
    'stop', (select jsonb_agg(coalesce(c.stp, 0) order by sal.ord) from sal left join jc c on c.salon = sal.code),
    'cancelled', (select jsonb_agg(coalesce(c.canc, 0) order by sal.ord) from sal left join jc c on c.salon = sal.code),
    'resent', (select jsonb_agg(coalesce(c.resent, 0) order by sal.ord) from sal left join jc c on c.salon = sal.code),
    'wrote', (select jsonb_agg(coalesce(c.wrote, 0) order by sal.ord) from sal left join jc c on c.salon = sal.code),
    'checked', (select coalesce(sum(chk), 0) from jc),
    'why', jsonb_build_object(
      '131049', (select jsonb_agg(coalesce(c.w1, 0) order by sal.ord) from sal left join jc c on c.salon = sal.code),
      'undeliverable', (select jsonb_agg(coalesce(c.w2, 0) order by sal.ord) from sal left join jc c on c.salon = sal.code),
      '130472', (select jsonb_agg(coalesce(c.w3, 0) order by sal.ord) from sal left join jc c on c.salon = sal.code),
      'LOADING', (select jsonb_agg(coalesce(c.w4, 0) order by sal.ord) from sal left join jc c on c.salon = sal.code),
      'none', (select jsonb_agg(greatest(0, coalesce(c.bad, 0) - coalesce(c.w1, 0) - coalesce(c.w2, 0) - coalesce(c.w3, 0) - coalesce(c.w4, 0)) order by sal.ord) from sal left join jc c on c.salon = sal.code)),
    'booked', (select jsonb_agg(coalesce(c.booked, 0) order by sal.ord) from sal left join yc c on c.salon = sal.code),
    'paid', (select jsonb_agg(coalesce(c.paid, 0) order by sal.ord) from sal left join yc c on c.salon = sal.code),
    'rev', (select jsonb_agg(coalesce(c.rev, 0) order by sal.ord) from sal left join yc c on c.salon = sal.code),
    'sold', (select coalesce(jsonb_agg(jsonb_build_object('item', item, 'cat', cat, 'kind', kind, 'n', n, 'lines', lines, 'aed', aed, 'by', by_s) order by aed desc), '[]'::jsonb) from sold_i),
    'sold_cat', (select coalesce(jsonb_agg(jsonb_build_object('cat', cat, 'kind', kind, 'n', n, 'lines', lines, 'aed', aed) order by aed desc), '[]'::jsonb) from sold_c),
    'sold_total', (select coalesce(round(sum(total)), 0) from sd)
  ) into out;
  return out;
end $function$;
