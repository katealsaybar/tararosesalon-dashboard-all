-- dec_blast_visits.sql (18 Dec 2026, Kate: the Group report on Database Blasts, December "should also include the no. of visits. so limang containers dapat").
-- NEW read-only functions. dec_blast_live and dec_blast_live_core are NOT changed, nothing is queued, sent or written. Counts only: no client name and no phone leaves it.
-- Visits = till tickets (one branch + one day + one sale id = one visit) in the lines behind Revenue: the clients counted as Paid by dec_blast_live_core, from the Dubai day of her
-- first send, the same lines that add up to Revenue (sold_total). A client who came twice counts as 2 visits and 1 client paid.
-- The body is dec_blast_live_core's own paid / revenue steps copied as they are (incl. the 17 Dec blow-dry package rule), with branch and sale_id kept so the tickets can be counted.
-- It returns paid and rev as well, so the page (and anyone) can check that they equal dec_blast_live's Paid and Revenue for the same blast.
--   dec_blast_visits_core(p_blast)  no guard, postgres and service_role only (same as dec_blast_live_core)
--   dec_blast_visits(p_blast)       guard blast_plan_guard_read() (Levels 3 and 5), granted to authenticated, what the page calls
-- Rollback: dec_blast_visits_ROLLBACK.sql  (drop function public.dec_blast_visits(text); drop function public.dec_blast_visits_core(text);)
create or replace function public.dec_blast_visits_core(p_blast text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if p_blast is null or p_blast !~ '^dec-[a-z0-9]+$' then raise exception 'Unknown blast'; end if;
  with
  sal(code, ord) as (values ('SAA', 1), ('KCA', 2), ('MC', 3), ('AQ', 4)),
  cfg as (select null::text as pay_re, null::text as pay_family, false as offer_only),
  s as (
    select x.salon, x.sent_at, public.stl_key_fold(x.client_key) as fk
    from public.dec_send_jobs x
    where x.blast_id = p_blast and not x.is_test and not x.dry and x.status = 'sent' and x.retried_at is null),
  fs as (select distinct on (fk) fk as k, salon, (sent_at at time zone 'Asia/Dubai')::date as sent_d, sent_at as sent_ts from s order by fk, sent_at),
  apx as materialized (select public.stl_key_fold(public.stl_client_key(a.client_name)) as k, a.date, a.booked_at from public.phorest_appointments a where a.branch in ('SAA', 'KCA', 'MC', 'AQ') and a.date >= (select coalesce(min(sent_d), current_date) from fs)),
  ap as (select fs.k, bool_or(x.booked_at < fs.sent_ts) as pre, bool_or(x.booked_at >= fs.sent_ts) as new from fs join apx x on x.k = fs.k and x.date >= fs.sent_d group by fs.k),
  sl as (
    select public.stl_key_fold(public.stl_client_key(l.client_name)) as k, l.branch, l.date, l.sale_id, l.item, l.total,
           (coalesce(l.employee_name, '') !~* '^\s*business\M' and l.client_name !~* '\mstaff\M'
            and public.stl_item_kind(l.item) not in ('non_sale', 'voucher')
            and bool_or(nullif(trim(l.payment_raw), '') is not null) over (partition by l.branch, l.date, l.sale_id)
            and l.day_spend_ok
             or (p_blast = 'dec-blowdry' and l.item ~* '^JC_Unlimited_Blowdry' and l.total > 0 and l.client_name !~* '\mstaff\M'
                 and bool_or(nullif(trim(l.payment_raw), '') is not null) over (partition by l.branch, l.date, l.sale_id))) as vis_ok
    from public.sales_transaction_lines l
    where l.date >= (select coalesce(min(sent_d), current_date) from fs) and nullif(trim(l.client_name), '') is not null),
  ln as (select fs.k, sl.branch, sl.date, sl.sale_id, sl.item, sl.total, sl.vis_ok from fs join sl on sl.k = fs.k and sl.date >= fs.sent_d),
  cl as (select * from public.item_classes(coalesce((select array_agg(distinct item) from ln), '{}'::text[]))),
  pay as (
    select ln.k, sum(ln.total) as spent, bool_or(ln.vis_ok) as vis
    from ln join cl c on c.item = ln.item cross join cfg
    where c.category <> 'SKIP' and c.family <> 'skip'
      and (not cfg.offer_only
           or (cfg.pay_re is not null and ln.item ~* cfg.pay_re)
           or (cfg.pay_family is not null and c.family = cfg.pay_family and c.kind = 'service'))
    group by 1),
  py as (select fs.k, fs.salon from fs left join ap on ap.k = fs.k join pay on pay.k = fs.k and not (coalesce(ap.pre, false) and not coalesce(ap.new, false)) where pay.spent > 0 and pay.vis),
  sd as (select py.salon, ln.k, ln.branch, ln.date, ln.sale_id, ln.total from ln join cl c on c.item = ln.item join py on py.k = ln.k where c.category <> 'SKIP' and c.family <> 'skip')
  select jsonb_build_object(
    'blast', p_blast,
    'at', now(),
    'sales_to', (select max(date) from public.sales_transaction_lines),
    'paid',   (select jsonb_agg((select count(distinct sd.k) from sd where sd.salon = sal.code) order by sal.ord) from sal),
    'rev',    (select jsonb_agg((select coalesce(round(sum(sd.total)), 0) from sd where sd.salon = sal.code) order by sal.ord) from sal),
    'visits', (select jsonb_agg((select count(distinct (sd.branch, sd.date, sd.sale_id)) from sd where sd.salon = sal.code) order by sal.ord) from sal),
    'paid_all',   (select count(distinct sd.k) from sd),
    'rev_all',    (select coalesce(round(sum(sd.total)), 0) from sd),
    'visits_all', (select count(distinct (sd.branch, sd.date, sd.sale_id)) from sd)
  ) into out;
  return out;
end $$;
revoke all on function public.dec_blast_visits_core(text) from public, anon, authenticated;

create or replace function public.dec_blast_visits(p_blast text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare who text := public.blast_plan_guard_read();
begin
  return public.dec_blast_visits_core(p_blast);
end $$;
revoke all on function public.dec_blast_visits(text) from public, anon, authenticated;
grant execute on function public.dec_blast_visits(text) to authenticated;
