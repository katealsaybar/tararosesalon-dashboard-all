-- dec_results.sql (11 Dec 2026, Kate: "lagyan mo na ng results page to prep") for the December smoothing blast page (?view=decsmoothing, Results tab).
-- ADDITIVE and READ ONLY: two new functions, no table is created, changed or written. Counts only: no client name and no phone number leaves it
-- (err_code has any long digit string masked). Same guard as the November results (blast_plan_guard_read: Levels 3 and 5, and the campaignblasts extra page).
-- Same counting rules as nov_results_core(), on dec_send_jobs:
--   sent = respond.io accepted it (status sent), real clients only (not tests, not dry runs, not a job that was sent again: that one's replacement counts);
--   delivery = best status returned (read > delivered > failed > sent, sent meaning nothing more read yet); replies = lost_wa_status.last_in after the send (only readable once the
--   WhatsApp status check ran after the send); booked a smoothing = a booking from today on whose services say smooth, defrizz, keratin or liquid glass (client_bookings is a daily snapshot);
--   paid = till sales on or after the client's first send day, matched by client name key like November; smoothing paid = those lines in the Client Mix keratin family (services, not retail).
-- 'drill' says whether this account may open the names behind a figure (dec_send_drill is Level 5).
create or replace function public.dec_results_core() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  with j as (
    select x.id, x.salon, x.grp, x.client_key, x.sent_at, x.status, x.delivery, x.err_code, x.stop, x.status_checks,
           w.last_in, w.checked_at as wa_checked, public.stl_key_fold(x.client_key) as fk
    from public.dec_send_jobs x left join public.lost_wa_status w on w.phone = x.phone
    where not x.is_test and not x.dry and x.retried_at is null),
  s as (select * from j where status = 'sent'),
  agg as (
    select s.salon, s.grp,
      count(*) as sent,
      count(*) filter (where delivery = 'read') as read,
      count(*) filter (where delivery = 'delivered') as delivered,
      count(*) filter (where delivery = 'sent') as unconfirmed,
      count(*) filter (where delivery = 'failed') as failed,
      count(*) filter (where status_checks = 0) as never_checked,
      count(*) filter (where stop) as stop,
      count(*) filter (where wa_checked > sent_at) as wa_after,
      count(*) filter (where last_in > sent_at) as replied
    from s group by grouping sets ((s.salon, s.grp), (s.salon), (s.grp), ())),
  bk as (select public.stl_key_fold(b.client_key) as k, count(distinct b.date) as appts,
                bool_or(b.services ~* '(smooth|defrizz|keratin|liquid glass)') as smooth
         from public.client_bookings b where b.date >= (now() at time zone 'Asia/Dubai')::date group by 1),
  fs as (select distinct on (fk) fk as k, salon, grp, (sent_at at time zone 'Asia/Dubai')::date as sent_d from s order by fk, sent_at),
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
    select ln.k, sum(ln.total) as spent, bool_or(ln.vis_ok) as vis,
           coalesce(sum(ln.total) filter (where c.family = 'keratin' and c.kind = 'service'), 0) as smooth_spent
    from ln join cl c on c.item = ln.item where c.category <> 'SKIP' and c.family <> 'skip' group by 1),
  y as (
    select fs.salon, fs.grp, coalesce(bk.smooth, false) as booked_smooth, (bk.k is not null) as ahead,
           (pay.k is not null and pay.spent > 0 and pay.vis) as paid,
           case when pay.spent > 0 and pay.vis then pay.spent else 0 end as spent,
           case when pay.spent > 0 and pay.vis then pay.smooth_spent else 0 end as smooth_spent
    from fs left join bk on bk.k = fs.k left join pay on pay.k = fs.k),
  money as (
    select y.salon, y.grp, count(*) as clients, count(*) filter (where booked_smooth) as booked_smooth, count(*) filter (where ahead) as ahead,
           count(*) filter (where paid) as paid_clients, round(coalesce(sum(spent), 0), 2) as paid_aed,
           count(*) filter (where smooth_spent > 0) as smooth_paid_clients, round(coalesce(sum(smooth_spent), 0), 2) as smooth_paid_aed
    from y group by grouping sets ((y.salon, y.grp), (y.salon), (y.grp), ()))
  select jsonb_build_object(
    'at', now(),
    'rate', 0.21,
    'drill', exists (select 1 from public.dashboard_me() m where m.level = 5),
    'first_send', (select min(sent_at) from s),
    'last_send', (select max(sent_at) from s),
    'queued', (select count(*) from j where status in ('queued', 'sending')),
    'not_gone', (select count(*) from j where status in ('failed', 'skipped', 'cancelled')),
    'sales_to', (select max(date) from public.sales_transaction_lines),
    'bookings_pulled', (select max(pulled_on) from public.client_bookings),
    'wa_check', (select max(checked_at) from public.lost_wa_status),
    'delivery_check', (select max(checked_at) from public.dec_send_jobs),
    'gate', (select jsonb_build_object('enabled', enabled, 'dry_run', dry_run, 'paused', paused, 'paused_reason', paused_reason, 'fail_pct', fail_pct, 'stop_pct', stop_pct, 'gate_from', gate_from,
               'watched', (select count(*) from public.dec_send_jobs d where not d.dry and not d.is_test and d.id > c.gate_from and d.status in ('sent', 'failed')),
               'last_job_id', (select max(id) from public.dec_send_jobs)) from public.dec_send_config c where c.id = 1),
    'total', (select to_jsonb(a) || coalesce((select to_jsonb(m) - 'salon' - 'grp' from money m where m.salon is null and m.grp is null), '{}'::jsonb) from agg a where a.salon is null and a.grp is null),
    'salons', coalesce((select jsonb_agg(to_jsonb(a) || coalesce((select to_jsonb(m) - 'salon' - 'grp' from money m where m.salon = a.salon and m.grp is null), '{}'::jsonb) order by a.salon)
                        from agg a where a.salon is not null and a.grp is null), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(to_jsonb(a) || coalesce((select to_jsonb(m) - 'salon' - 'grp' from money m where m.grp = a.grp and m.salon is null), '{}'::jsonb) order by a.grp)
                        from agg a where a.grp is not null and a.salon is null), '[]'::jsonb),
    'reasons', coalesce((select jsonb_agg(t order by t.n desc) from (
        select regexp_replace(err_code, '\+?\d{8,}', '[number]', 'g') as reason, count(*) as n from s where delivery = 'failed' group by 1) t), '[]'::jsonb),
    'pace', coalesce((select jsonb_agg(t order by t.slot) from (
        select to_char(date_trunc('hour', sent_at at time zone 'Asia/Dubai') + case when extract(minute from sent_at at time zone 'Asia/Dubai') >= 30 then interval '30 min' else interval '0' end, 'YYYY-MM-DD HH24:MI') as slot,
               count(*) as sent, count(*) filter (where delivery in ('read', 'delivered', 'failed')) as checked, count(*) filter (where delivery = 'failed') as failed
        from s group by 1) t), '[]'::jsonb)
  ) into out;
  return out;
end $$;

create or replace function public.dec_results() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare who text := public.blast_plan_guard_read();
begin
  return public.dec_results_core();
end $$;

revoke all on function public.dec_results_core() from public, anon, authenticated;
revoke all on function public.dec_results() from public, anon, authenticated;
grant execute on function public.dec_results() to authenticated;
