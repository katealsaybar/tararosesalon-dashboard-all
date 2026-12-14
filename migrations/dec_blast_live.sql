-- dec_blast_live.sql (14 Dec 2026, Kate: "sige gawin mo na yung live pages") for the December blast pages: overview, blow-dry, lapsed part 1, lost part 2, 499 Mix and Match, gifting.
-- ADDITIVE and READ ONLY: two new functions, no table is created, changed or written, no cron, no sender setting. Counts only: no client name and no phone number leaves it.
-- One function for every December blast, so the pages need no typed numbers. It is dec_results_core() (migrations/dec_results.sql) with the blast chosen by dec_send_jobs.blast_id /
-- dec_blast_list.blast_id, returned as four-number lists in the salon order [Saadiyat, Khalifa City A, Motor City, Al Quoz].
-- Same counting rules as dec_results_core():
--   sent = respond.io accepted it (status sent), real clients only (not tests, not dry runs, not a job that was sent again: that one's replacement counts);
--   delivery = read, delivered, unconfirmed (sent, nothing more yet) or failed, with the Meta code grouped into five reasons;
--   replied = lost_wa_status.last_in after the send (readable only once the WhatsApp status check ran after the send);
--   booked or came in = a booking from today on (client_bookings is a daily snapshot) OR till sales on or after her first send day, matched by client name key;
--   paid = till sales on or after her first send day (same visit rules as dec_results_core), revenue = what she spent.
-- A blast with no jobs yet returns its list counts and zeros for everything else; a blast with no list in dec_blast_list returns list_all 0 (the page says "list not loaded").
-- Guard: blast_plan_guard_read() (Levels 3 and 5, and the campaignblasts extra page), the same as the November and smoothing results.
create or replace function public.dec_blast_live_core(p_blast text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if p_blast is null or p_blast !~ '^dec-[a-z0-9]+$' then raise exception 'Unknown blast'; end if;
  with
  sal(code, ord) as (values ('SAA', 1), ('KCA', 2), ('MC', 3), ('AQ', 4)),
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
  bk as (select public.stl_key_fold(b.client_key) as k from public.client_bookings b where b.date >= (now() at time zone 'Asia/Dubai')::date group by 1),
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
    from ln join cl c on c.item = ln.item where c.category <> 'SKIP' and c.family <> 'skip' group by 1),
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

create or replace function public.dec_blast_live(p_blast text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare who text := public.blast_plan_guard_read(); base jsonb; defs jsonb; mx jsonb; snd jsonb;
begin
  base := public.dec_blast_live_core(p_blast);
  -- the sender's own set-up for this blast (dec_blast_defs): row there, template ticked Approved, header image set, send window. Read only.
  select jsonb_build_object('def', true, 'tpl_ok', d.tpl_ok, 'img', d.image_url is not null, 'not_before', d.not_before, 'min_from', d.min_from, 'min_to', d.min_to)
    into defs from public.dec_blast_defs d where d.blast_id = p_blast;
  -- the list by tier (dec_blast_list.mix) and salon, [SAA, KCA, MC, AQ]
  select coalesce(jsonb_object_agg(m.mix, m.arr), '{}'::jsonb) into mx from (
    select l.mix, jsonb_agg(coalesce(c.n, 0) order by s.ord) as arr
    from (select distinct mix from public.dec_blast_list where blast_id = p_blast and left_out is null and mix is not null) l
    cross join (values ('SAA', 1), ('KCA', 2), ('MC', 3), ('AQ', 4)) s(code, ord)
    left join (select mix, salon, count(*) as n from public.dec_blast_list where blast_id = p_blast and left_out is null group by 1, 2) c on c.mix = l.mix and c.salon = s.code
    group by l.mix) m;
  -- the sender's own switches (dec_send_config), read only: on or off, dry run, paused, tries an hour, the two stop limits
  select jsonb_build_object('on', c.enabled, 'dry', c.dry_run, 'paused', c.paused, 'reason', c.paused_reason, 'cap', c.slot_cap, 'stop', nullif(c.stop_pct::text, '')::numeric, 'fail', nullif(c.fail_pct::text, '')::numeric, 'gate', c.gate_min)
    into snd from public.dec_send_config c order by c.id limit 1;
  return base || coalesce(defs, jsonb_build_object('def', false)) || jsonb_build_object('mix', mx) || jsonb_build_object('sender', coalesce(snd, '{}'::jsonb));
end $$;

revoke all on function public.dec_blast_live_core(text) from public, anon, authenticated;
revoke all on function public.dec_blast_live(text) from public, anon, authenticated;
grant execute on function public.dec_blast_live(text) to authenticated;
