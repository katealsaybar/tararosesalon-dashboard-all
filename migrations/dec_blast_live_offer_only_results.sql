-- 16 Dec 2026 (Kate: "hmm accurate ba talaga to", then "fix na rin lahat para sa smoothing and lost clients"). Read only, counts only.
-- Changes dec_blast_live_core(p_blast), the one function behind the Results figures of every December blast page. Two counting bugs fixed:
--   1. "Booked or came in" counted ANY booking from today on, so clients who were already booked ahead when the list was built (294 of the 1,156 blow-dry clients) counted as results.
--      Now a booking only counts when the client was NOT booked ahead on the list (dec_blast_list.booked_ahead = false) and the booking is for the offer
--      (blow-dry: blow-dry service; smoothing: smooth, defrizz, keratin, liquid glass; lost 999: colour, highlights, balayage, tint, toner, ombre, babylight).
--   2. "Paid" and "Revenue" counted ANY till spend since the first send day. Now only the offer counts
--      (blow-dry: the JC_ Unlimited Blow-dry package lines; smoothing: smoothing and keratin lines; lost 999: colour services).
--   booked = a new booking for the offer, OR paid for the offer. Other blasts (gifting, lapsed, 499) keep the old any-spend rule but get fix 1 (new bookings only).
-- Same output keys, so no page code changes. Rolling back: take def from dec_sender_backup where batch = 'dec_blast_live_core_16dec'.
-- APPLIED on Supabase gvijxenafoowajqktqvd, 16 Dec 2026. The old function is saved in dec_sender_backup (batch dec_blast_live_core_16dec).

insert into public.dec_sender_backup (batch, fn, def)
select 'dec_blast_live_core_16dec', 'dec_blast_live_core', pg_get_functiondef(oid)
from pg_proc where proname = 'dec_blast_live_core' and pronamespace = 'public'::regnamespace;

create or replace function public.dec_blast_live_core(p_blast text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if p_blast is null or p_blast !~ '^dec-[a-z0-9]+$' then raise exception 'Unknown blast'; end if;
  with
  sal(code, ord) as (values ('SAA', 1), ('KCA', 2), ('MC', 3), ('AQ', 4)),
  cfg as (
    select case p_blast when 'dec-blowdry' then '(blow ?-?dry|blast dry)'
                        when 'dec-smoothing' then '(smooth|defrizz|keratin|liquid glass|frizz-free|straighten|sleek)'
                        when 'dec-lost' then '(colour|color|highlight|balayage|tint|toner|ombre|babylight)'
                        else '.' end as bk_re,
           case p_blast when 'dec-blowdry' then 'unlimited[ _-]*blow'
                        when 'dec-smoothing' then '(smooth|defrizz|keratin|liquid glass|frizz-free|straighten|sleek)'
                        else null end as pay_re,
           case p_blast when 'dec-lost' then 'colour' when 'dec-smoothing' then 'keratin' else null end as pay_family,
           (p_blast in ('dec-blowdry', 'dec-smoothing', 'dec-lost')) as offer_only),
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
  -- a booking from today on, for the offer, from a client who was NOT already booked ahead when this blast's list was built
  pre as (select public.stl_key_fold(client_key) as k from public.dec_blast_list where blast_id = p_blast and booked_ahead group by 1),
  bk as (select public.stl_key_fold(b.client_key) as k from public.client_bookings b, cfg
         where b.date >= (now() at time zone 'Asia/Dubai')::date and b.services ~* cfg.bk_re
           and public.stl_key_fold(b.client_key) not in (select k from pre) group by 1),
  fs as (select distinct on (fk) fk as k, salon, (sent_at at time zone 'Asia/Dubai')::date as sent_d from s order by fk, sent_at),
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
    select fs.salon, (bk.k is not null) as ahead,
           (pay.k is not null and pay.spent > 0 and pay.vis) as paid,
           case when pay.spent > 0 and pay.vis then pay.spent else 0 end as spent
    from fs left join bk on bk.k = fs.k left join pay on pay.k = fs.k),
  yc as (select salon, count(*) filter (where ahead or paid) as booked, count(*) filter (where paid) as paid, round(coalesce(sum(spent), 0)) as rev from y group by salon)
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
    'rev', (select jsonb_agg(coalesce(c.rev, 0) order by sal.ord) from sal left join yc c on c.salon = sal.code)
  ) into out;
  return out;
end $$;
