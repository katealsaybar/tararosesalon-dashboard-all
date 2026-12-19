-- dec_blast_offer_drill: the clients behind the Results split (Kate, 19 Dec 2026: the new figures opened salon counts only; "di naman detailed").
-- Same clients, same lines and same columns as dec_blast_paid_drill_core as deployed (Phorest client id match, blow-dry package rule), filtered to one group:
--   offer = bought the blast's service, other = booked something else only, pkg = bought the AED 2,500 package (Blow-dry only), reg = bought a blow-dry but not the package, all = every paid client.
-- Extra columns: oa = AED on the blast's service lines, pa = AED on package lines. Level 5 only (dec_send_guard), like dec_blast_paid_drill. Read-only, additive.
-- Applied on Supabase gvijxenafoowajqktqvd, 19 Dec 2026. Undo: migrations/dec_blast_offer_drill_ROLLBACK.sql.
create or replace function public.dec_blast_offer_drill_core(p_blast text, p_group text, p_salon text default null)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare out jsonb; v_re text; v_pkg text;
begin
  if p_blast is null or p_blast !~ '^dec-[a-z0-9]+$' then raise exception 'Unknown blast'; end if;
  if p_group is null or p_group not in ('offer', 'other', 'pkg', 'reg', 'all') then raise exception 'Unknown group'; end if;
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
  py as (select fs.k, fs.salon, fs.client_name, fs.phone, fs.grp from fs left join ap on ap.k = fs.k join pay on pay.k = fs.k and not (coalesce(ap.pre, false) and not coalesce(ap.new, false)) where pay.spent > 0 and pay.vis),
  sd as (select py.salon, py.client_name, py.phone, py.grp, ln.k, ln.branch, ln.date, ln.sale_id, ln.item, ln.total, c.category,
                (ln.item ~* v_re) as is_offer, (v_pkg is not null and ln.item ~* v_pkg and ln.total > 0) as is_pkg
         from ln join cl c on c.item = ln.item join py on py.k = ln.k where c.category <> 'SKIP' and c.family <> 'skip' and (p_salon is null or py.salon = p_salon)),
  per as (
    select sd.k, min(sd.client_name) as client_name, min(sd.phone) as phone, min(sd.salon) as salon, min(sd.grp) as grp,
           count(distinct (sd.branch, sd.date, sd.sale_id)) as vi, round(sum(sd.total), 2) as aed, max(sd.date) as last_d,
           string_agg(distinct initcap(lower(sd.category)), ', ') as cats,
           string_agg(sd.item || ' (AED ' || round(sd.total)::text || ')', '; ' order by sd.date, sd.item) as it,
           bool_or(sd.is_offer) as has_offer, bool_or(sd.is_pkg) as has_pkg,
           coalesce(round(sum(sd.total) filter (where sd.is_offer), 2), 0) as oa,
           coalesce(round(sum(sd.total) filter (where sd.is_pkg), 2), 0) as pa
    from sd group by sd.k),
  sel as (select * from per where case p_group when 'offer' then has_offer when 'other' then not has_offer when 'pkg' then has_pkg when 'reg' then has_offer and not has_pkg else true end)
  select jsonb_build_object(
    'blast', p_blast, 'group', p_group,
    'total', (select count(*) from sel),
    'aed', (select coalesce(round(sum(aed)), 0) from sel),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('c', p.client_name, 'ph', p.phone, 's', p.salon, 'g', p.grp, 'vi', p.vi, 'aed', p.aed, 'oa', p.oa, 'pa', p.pa, 'd', p.last_d, 'cats', p.cats, 'it', p.it) order by p.aed desc)
                      from (select * from sel order by aed desc limit 3000) p), '[]'::jsonb))
  into out;
  return out;
end $function$;
revoke all on function public.dec_blast_offer_drill_core(text, text, text) from public, anon, authenticated;
create or replace function public.dec_blast_offer_drill(p_blast text, p_group text, p_salon text default null)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
begin
  perform public.dec_send_guard();
  return public.dec_blast_offer_drill_core(p_blast, p_group, p_salon);
end $function$;
revoke all on function public.dec_blast_offer_drill(text, text, text) from public, anon;
grant execute on function public.dec_blast_offer_drill(text, text, text) to authenticated;
