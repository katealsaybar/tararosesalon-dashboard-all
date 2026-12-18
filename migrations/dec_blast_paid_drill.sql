-- dec_blast_paid_drill.sql (18 Dec 2026, Kate: "show client names for paid clients too", Results by blast on Database Blasts, December).
-- NEW and READ ONLY. dec_blast_live, dec_blast_visits and their cores are NOT changed, nothing is queued, sent or written. Level 5 only (dec_send_guard), because it returns names and phone numbers.
-- It lists the clients behind Clients paid, Visits and Spent on a December blast: the SAME clients, lines and visits as dec_blast_visits_core (same body, copied as it is, incl. the 17 Dec blow-dry package rule),
-- so the list always adds up to Clients paid, Visits and Spent of that blast.
--   p_blast   'dec-smoothing' | 'dec-lost' | 'dec-blowdry' | 'dec-lapsed' | 'dec-499' | 'dec-gifting' (any dec-xxx blast id)
--   p_salon   optional salon code: SAA | KCA | MC | AQ
-- Returns { total, visits, aed, rows: [{ c client, ph phone, s salon, g group, vi visits, aed spent, d last visit, cats what type of service, it every line with its amount }] }, most spent first, at most 3000 rows.
-- dec_blast_paid_drill_core(p_blast, p_salon)  no guard, postgres and service_role only (to check it against dec_blast_visits_core)
-- dec_blast_paid_drill(p_blast, p_salon)       guard dec_send_guard() (Level 5), granted to authenticated, what the page calls
-- Rollback: migrations/dec_blast_paid_drill_ROLLBACK.sql
create or replace function public.dec_blast_paid_drill_core(p_blast text, p_salon text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if p_blast is null or p_blast !~ '^dec-[a-z0-9]+$' then raise exception 'Unknown blast'; end if;
  with
  cfg as (select null::text as pay_re, null::text as pay_family, false as offer_only),
  s as (
    select x.salon, x.sent_at, x.client_name, x.phone, x.grp, public.stl_key_fold(x.client_key) as fk
    from public.dec_send_jobs x
    where x.blast_id = p_blast and not x.is_test and not x.dry and x.status = 'sent' and x.retried_at is null),
  fs as (select distinct on (fk) fk as k, salon, client_name, phone, grp, (sent_at at time zone 'Asia/Dubai')::date as sent_d, sent_at as sent_ts from s order by fk, sent_at),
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
  py as (select fs.k, fs.salon, fs.client_name, fs.phone, fs.grp from fs left join ap on ap.k = fs.k join pay on pay.k = fs.k and not (coalesce(ap.pre, false) and not coalesce(ap.new, false)) where pay.spent > 0 and pay.vis),
  sd as (select py.salon, py.client_name, py.phone, py.grp, ln.k, ln.branch, ln.date, ln.sale_id, ln.item, ln.total, c.category from ln join cl c on c.item = ln.item join py on py.k = ln.k where c.category <> 'SKIP' and c.family <> 'skip' and (p_salon is null or py.salon = p_salon)),
  per as (
    select sd.k, min(sd.client_name) as client_name, min(sd.phone) as phone, min(sd.salon) as salon, min(sd.grp) as grp,
           count(distinct (sd.branch, sd.date, sd.sale_id)) as vi, round(sum(sd.total), 2) as aed, max(sd.date) as last_d,
           string_agg(distinct initcap(lower(sd.category)), ', ') as cats,
           string_agg(sd.item || ' (AED ' || round(sd.total)::text || ')', '; ' order by sd.date, sd.item) as it
    from sd group by sd.k)
  select jsonb_build_object(
    'blast', p_blast,
    'total', (select count(*) from per),
    'visits', (select coalesce(sum(vi), 0) from per),
    'aed', (select coalesce(round(sum(aed)), 0) from per),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('c', p.client_name, 'ph', p.phone, 's', p.salon, 'g', p.grp, 'vi', p.vi, 'aed', p.aed, 'd', p.last_d, 'cats', p.cats, 'it', p.it) order by p.aed desc)
                      from (select * from per order by aed desc limit 3000) p), '[]'::jsonb))
  into out;
  return out;
end $$;
revoke all on function public.dec_blast_paid_drill_core(text, text) from public, anon, authenticated;

create or replace function public.dec_blast_paid_drill(p_blast text, p_salon text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.dec_send_guard();
  return public.dec_blast_paid_drill_core(p_blast, p_salon);
end $$;
revoke all on function public.dec_blast_paid_drill(text, text) from public, anon, authenticated;
grant execute on function public.dec_blast_paid_drill(text, text) to authenticated;
