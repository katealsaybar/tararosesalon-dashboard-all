-- dec_booked_drill.sql (17 Dec 2026, Kate: "yung 2 dyan ... dapat clickable. when clicked dapat nakikita kung sino nag book and which branch").
-- ADDITIVE and READ ONLY: one new function, no table is created, changed or written. Level 5 only (dec_send_guard), like dec_send_drill and dec_paid_drill, because it returns names and phone numbers.
-- Only the smoothing blast counts: dec_send_jobs.blast_id = 'dec-smoothing', the same filter the live dec_results_core has.
-- It opens the clients behind "Booked a smoothing" on the December smoothing Results tab, with the SAME rule as dec_results_core (see dec_blast_live_phorest_booked_at.sql):
--   a client who was sent the message (first send = dec_send_jobs.sent_at) and has a Phorest appointment that was booked AT OR AFTER that send (phorest_appointments.booked_at),
--   for a date from the send day on, whose service names smoothing (smooth, defrizz, keratin, liquid glass, frizz-free, straighten, sleek).
--   The client is matched through client_id, because phorest_appointments.client_name is abbreviated ("Karen S."); sales_transaction_lines holds both the id and the full name.
--   p_salon, p_grp = optional filters, the same keys as the By salon / By group tables (the salon and group she was messaged from).
-- Returns { total, rows: [{ c client, ph phone, s salon she was messaged from, g group, b BRANCH THE APPOINTMENT IS AT, d appointment date, t start time, sv service, bk when it was booked, n smoothing appointments booked since }] }.
-- One row per client (her first smoothing booking since the send), newest booking first. total is the number of clients and equals the figure on the page.
create or replace function public.dec_booked_drill(p_salon text default null, p_grp text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  perform dec_send_guard();
  with j as (
    select x.salon, x.grp, x.client_name, x.phone, x.sent_at, public.stl_key_fold(x.client_key) as fk
    from public.dec_send_jobs x
    where not x.is_test and not x.dry and x.retried_at is null and x.blast_id = 'dec-smoothing' and x.status = 'sent'),
  fs as (select distinct on (fk) fk as k, client_name, phone, salon, grp, (sent_at at time zone 'Asia/Dubai')::date as sent_d, sent_at as sent_ts from j order by fk, sent_at),
  apx as materialized (
    select a.client_id, a.branch, a.date, a.start_time, a.booked_at, a.service
    from public.phorest_appointments a
    where a.branch in ('SAA', 'KCA', 'MC', 'AQ') and a.date >= (select coalesce(min(sent_d), current_date) from fs)),
  idm as materialized (
    select distinct l.client_id, public.stl_key_fold(public.stl_client_key(l.client_name)) as k
    from public.sales_transaction_lines l
    where l.client_id in (select client_id from apx) and nullif(trim(l.client_name), '') is not null),
  hit as (
    select fs.k, fs.client_name, fs.phone, fs.salon, fs.grp, x.branch, x.date, x.start_time, x.booked_at, x.service
    from fs join idm on idm.k = fs.k join apx x on x.client_id = idm.client_id and x.date >= fs.sent_d
    where x.booked_at >= fs.sent_ts
      and x.service ~* '(smooth|defrizz|keratin|liquid glass|frizz-free|straighten|sleek)'
      and (p_salon is null or fs.salon = p_salon) and (p_grp is null or fs.grp = p_grp)),
  per as (
    select distinct on (k) k, client_name, phone, salon, grp, branch, date, start_time, booked_at, service, count(*) over (partition by k) as n
    from hit order by k, booked_at)
  select jsonb_build_object(
    'total', (select count(*) from per),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('c', p.client_name, 'ph', p.phone, 's', p.salon, 'g', p.grp, 'b', p.branch, 'd', p.date, 't', p.start_time, 'sv', p.service, 'bk', p.booked_at, 'n', p.n)
                      order by p.booked_at desc) from (select * from per order by booked_at desc limit 3000) p), '[]'::jsonb))
    into out;
  return out;
end $$;
revoke all on function public.dec_booked_drill(text, text) from public, anon, authenticated;
grant execute on function public.dec_booked_drill(text, text) to authenticated;
