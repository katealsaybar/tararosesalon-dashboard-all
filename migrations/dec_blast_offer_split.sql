-- dec_blast_offer_split.sql (19 Dec 2026, Kate: "diba may sales dyaan na not necessarily related to the blast, but it helped trigger a client to book a service pa rin. can we add them here sa rows?").
-- NEW and READ ONLY. Nothing existing is changed (dec_blast_live, dec_blast_live_core, dec_blast_paid_drill and the others keep their own bodies), nothing is queued, sent or written.
-- Splits what the clients who paid after a December blast spent into "the blast's own service" (the offer) and "something else she booked".
-- SAME clients, lines and visits as dec_blast_paid_drill_core as deployed on 19 Dec 2026 (same body up to the lines: Phorest client id match, incl. the 17 Dec blow-dry package rule), so clients paid and Spent equal Clients paid and Spent on dec_blast_live.
-- Counts and AED only: no names, no phone numbers.
--   p_blast  'dec-smoothing' | 'dec-lost' | 'dec-blowdry' | 'dec-lapsed' | 'dec-499' | 'dec-gifting'
-- What counts as the offer is a rule per blast (item name pattern), shown on the page as "Rule to confirm":
--   dec-smoothing  smooth, defrizz, liquid glass, frizz-free, straighten, sleek, keratin treatment, supreme
--   dec-blowdry    any blow-dry line (incl. the AED 2,500 package JC_Unlimited_Blowdry)
--   dec-lost, dec-lapsed  colour, foil, balayage, highlight, toner, tint
--   dec-499        hands, feet, mani, pedi, facial, wax, thread, massage, lash, brow, nail, scalp
--   dec-gifting    gift, voucher
-- Returns { blast, rule, salons: { SAA|KCA|MC|AQ: { paid, offc, othc, offa, rev, oths } }, cats: [{ n category, c clients, a AED }] }
--   offc  clients who bought the offer       othc  clients who booked something else only (paid = offc + othc)
--   offa  AED on offer lines (all clients)   rev   AED spent, all lines   oths  AED spent by the "something else only" clients
--   pkgc, pkgs, pkga (Blow-dry only, 19 Dec 2026, Kate: "bought from the campaign (AED 2,500) / bought a blow-dry (unrelated) / booked something else"): clients who bought the AED 2,500 package (JC_Unlimited_Blowdry, total > 0), what they spent in all, and AED on the package lines; 'pkg' is true for that blast. Clients who bought a blow-dry but not the package are offc - pkgc.
--   cats  what the "something else only" clients bought, by service group (clients, AED of their lines), most AED first
-- dec_blast_offer_split_core(p_blast)  no guard, postgres and service_role only (to check it against dec_blast_live)
-- dec_blast_offer_split(p_blast)       guard blast_plan_guard_read() (same as dec_blast_live), granted to authenticated, what the page calls
-- Rollback: migrations/dec_blast_offer_split_ROLLBACK.sql (drops the two new functions; no old function was replaced, so no restore point row is needed).
create or replace function public.dec_blast_offer_split_core(p_blast text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb; v_re text; v_pkg text;
begin
  if p_blast is null or p_blast !~ '^dec-[a-z0-9]+$' then raise exception 'Unknown blast'; end if;
  v_re := case p_blast
    when 'dec-smoothing' then '(smooth|defrizz|liquid glass|frizz-free|straighten|sleek|keratin treat|supreme)'
    when 'dec-blowdry'   then 'blow.?dry'
    when 'dec-lost'      then '(colou?r|foil|balayage|highlight|toner|tint)'
    when 'dec-lapsed'    then '(colou?r|foil|balayage|highlight|toner|tint)'
    when 'dec-499'       then '(hands|feet|mani|pedi|facial|wax|thread|massage|lash|brow|nail|scalp)'
    when 'dec-gifting'   then '(gift|voucher)'
    else '$^' end;
  v_pkg := case when p_blast = 'dec-blowdry' then '^JC_Unlimited_Blowdry' else null end;
  with
  cfg as (select null::text as pay_re, null::text as pay_family, false as offer_only),
  s as (
    select x.salon, x.sent_at, x.client_name, x.phone, x.grp, public.stl_key_fold(x.client_key) as fk
    from public.dec_send_jobs x
    where x.blast_id = p_blast and not x.is_test and not x.dry and x.status = 'sent' and x.retried_at is null),
  fs as (select distinct on (fk) fk as k, salon, client_name, phone, grp, (sent_at at time zone 'Asia/Dubai')::date as sent_d, sent_at as sent_ts from s order by fk, sent_at),
  apx as materialized (select a.client_id, a.date, a.booked_at from public.phorest_appointments a where a.branch in ('SAA', 'KCA', 'MC', 'AQ') and a.date >= (select coalesce(min(sent_d), current_date) from fs)),
  idn as materialized (select distinct l.client_id, l.client_name from public.sales_transaction_lines l where l.client_id in (select client_id from apx) and nullif(trim(l.client_name), '') is not null),
  idm as materialized (select distinct n.client_id, public.stl_key_fold(public.stl_client_key(n.client_name)) as k from idn n),
  ap as (select fs.k, bool_or(x.booked_at < fs.sent_ts) as pre, bool_or(x.booked_at >= fs.sent_ts) as new from fs join idm on idm.k = fs.k join apx x on x.client_id = idm.client_id and x.date >= fs.sent_d group by fs.k),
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
    group by 1),
  py as (select fs.k, fs.salon from fs left join ap on ap.k = fs.k join pay on pay.k = fs.k and not (coalesce(ap.pre, false) and not coalesce(ap.new, false)) where pay.spent > 0 and pay.vis),
  sd as (select py.salon, ln.k, ln.item, ln.total, c.category, (ln.item ~* v_re) as is_offer, (v_pkg is not null and ln.item ~* v_pkg and ln.total > 0) as is_pkg
         from ln join cl c on c.item = ln.item join py on py.k = ln.k where c.category <> 'SKIP' and c.family <> 'skip'),
  per as (select k, min(salon) as salon, round(sum(total), 2) as rev, coalesce(round(sum(total) filter (where is_offer), 2), 0) as offa, bool_or(is_offer) as has_offer, bool_or(is_pkg) as has_pkg, coalesce(round(sum(total) filter (where is_pkg), 2), 0) as pkga from sd group by k),
  bysal as (
    select salon, count(*) as paid, count(*) filter (where has_offer) as offc, count(*) filter (where not has_offer) as othc,
           round(sum(offa)) as offa, round(sum(rev)) as rev, coalesce(round(sum(rev) filter (where not has_offer)), 0) as oths,
           count(*) filter (where has_pkg) as pkgc, coalesce(round(sum(rev) filter (where has_pkg)), 0) as pkgs, round(sum(pkga)) as pkga
    from per group by salon),
  cats as (
    select initcap(lower(sd.category)) as n, count(distinct sd.k) as c, round(sum(sd.total)) as a
    from sd join per on per.k = sd.k and not per.has_offer group by 1)
  select jsonb_build_object(
    'blast', p_blast, 'rule', v_re, 'pkg', v_pkg is not null,
    'salons', coalesce((select jsonb_object_agg(salon, jsonb_build_object('paid', paid, 'offc', offc, 'othc', othc, 'offa', offa, 'rev', rev, 'oths', oths, 'pkgc', pkgc, 'pkgs', pkgs, 'pkga', pkga)) from bysal), '{}'::jsonb),
    'cats', coalesce((select jsonb_agg(jsonb_build_object('n', n, 'c', c, 'a', a) order by a desc, n) from cats), '[]'::jsonb))
  into out;
  return out;
end $$;
revoke all on function public.dec_blast_offer_split_core(text) from public, anon, authenticated;

create or replace function public.dec_blast_offer_split(p_blast text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare who text := public.blast_plan_guard_read();
begin
  return public.dec_blast_offer_split_core(p_blast);
end $$;
revoke all on function public.dec_blast_offer_split(text) from public, anon, authenticated;
grant execute on function public.dec_blast_offer_split(text) to authenticated;
