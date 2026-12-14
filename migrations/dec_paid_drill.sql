-- dec_paid_drill.sql (14 Dec 2026, Kate: "Paid at the till so far ... must be clickable so we could see what type of services these clients have booked").
-- ADDITIVE and READ ONLY: one new function, no table is created, changed or written. Level 5 only (dec_send_guard), like dec_send_drill, because it returns names and phone numbers.
-- It opens the clients behind two figures of the December smoothing Results tab, with the SAME counting rules as dec_results_core (dec_results.sql), so the list always adds up to the figure:
--   p_metric 'paid'        = Paid at the till so far: every client sent the message who has till sales on or after her first send day (matched by client name key), every service and product
--                            except vouchers / non-sales (item_classes SKIP), a client counts when her total is above 0 and the sale was really paid (vis_ok).
--   p_metric 'paid_smooth' = the same clients, only those with a smoothing (keratin family, service) line. Today this is empty: nobody sent the message has paid for a smoothing yet.
--   p_salon, p_grp         = optional filters, the same keys as the By salon / By group tables.
-- Returns { total, aed, rows: [{ c client, ph phone, s salon, g group, aed paid, d last visit, cats what type of service, it every line with its amount }], mix: [{ cat, fam, kind, clients, lines, aed }] }.
-- 'mix' is the answer to "what type of services": one row per service category across those clients.
create or replace function public.dec_paid_drill(p_metric text default 'paid', p_salon text default null, p_grp text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  perform dec_send_guard();
  with j as (
    select x.salon, x.grp, x.client_name, x.phone, x.sent_at, public.stl_key_fold(x.client_key) as fk
    from public.dec_send_jobs x
    where not x.is_test and not x.dry and x.retried_at is null and x.status = 'sent'),
  fs as (select distinct on (fk) fk as k, client_name, phone, salon, grp, (sent_at at time zone 'Asia/Dubai')::date as sent_d from j order by fk, sent_at),
  sl as (
    select public.stl_key_fold(public.stl_client_key(l.client_name)) as k, l.date, l.item, l.total,
           (coalesce(l.employee_name, '') !~* '^\s*business\M' and l.client_name !~* '\mstaff\M'
            and public.stl_item_kind(l.item) not in ('non_sale', 'voucher')
            and bool_or(nullif(trim(l.payment_raw), '') is not null) over (partition by l.branch, l.date, l.sale_id)
            and l.day_spend_ok) as vis_ok
    from public.sales_transaction_lines l
    where l.date >= (select coalesce(min(sent_d), current_date) from fs) and nullif(trim(l.client_name), '') is not null),
  ln as (select fs.k, sl.date, sl.item, sl.total, sl.vis_ok from fs join sl on sl.k = fs.k and sl.date >= fs.sent_d),
  cl as (select * from public.item_classes(coalesce((select array_agg(distinct item) from ln), '{}'::text[]))),
  lines as (
    select ln.k, ln.date, ln.item, ln.total, ln.vis_ok, c.family, c.kind, c.category
    from ln join cl c on c.item = ln.item where c.category <> 'SKIP' and c.family <> 'skip'),
  pay as (
    select k, sum(total) as spent, bool_or(vis_ok) as vis,
           coalesce(sum(total) filter (where family = 'keratin' and kind = 'service'), 0) as smooth_spent, max(date) as last_d
    from lines group by k),
  who as (
    select fs.k, fs.client_name, fs.phone, fs.salon, fs.grp, pay.spent, pay.last_d
    from fs join pay on pay.k = fs.k
    where pay.spent > 0 and pay.vis
      and (p_salon is null or fs.salon = p_salon) and (p_grp is null or fs.grp = p_grp)
      and case p_metric when 'paid' then true when 'paid_smooth' then pay.smooth_spent > 0 else false end),
  per as (
    select w.k, w.client_name, w.phone, w.salon, w.grp, w.spent, w.last_d,
           string_agg(distinct initcap(lower(l.category)), ', ' order by initcap(lower(l.category))) as cats,
           string_agg(l.item || ' (AED ' || round(l.total)::text || ')', '; ' order by l.date, l.item) as it
    from who w join lines l on l.k = w.k group by w.k, w.client_name, w.phone, w.salon, w.grp, w.spent, w.last_d),
  mx as (
    select initcap(lower(l.category)) as cat, l.family as fam, l.kind, count(distinct l.k) as clients, count(*) as lines, round(sum(l.total)) as aed
    from who w join lines l on l.k = w.k group by 1, 2, 3)
  select jsonb_build_object(
    'total', (select count(*) from per),
    'aed', (select round(coalesce(sum(spent), 0), 2) from per),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('c', p.client_name, 'ph', p.phone, 's', p.salon, 'g', p.grp, 'aed', round(p.spent, 2), 'd', p.last_d, 'cats', p.cats, 'it', p.it) order by p.spent desc) from (select * from per order by spent desc limit 3000) p), '[]'::jsonb),
    'mix', coalesce((select jsonb_agg(jsonb_build_object('cat', m.cat, 'fam', m.fam, 'kind', m.kind, 'clients', m.clients, 'lines', m.lines, 'aed', m.aed) order by m.aed desc) from mx m), '[]'::jsonb))
    into out;
  return out;
end $$;
revoke all on function public.dec_paid_drill(text, text, text) from public, anon, authenticated;
grant execute on function public.dec_paid_drill(text, text, text) to authenticated;
