-- Newsletter, December 2026: what the email led to (Kate, 17 Dec 2026: "walang result ng mga bumili sa respond.io or nag interact man lang").
-- READ ONLY, counts only. nl_results() returns, per message (001 to 007) and in total, from nl_recipients (the 1,987 addresses OneSignal sent to) matched to Phorest by email:
--   sent, delivered, opened, clicked, unsubscribed   from the OneSignal export (flags)
--   matched      the address belongs to a Phorest client (real email, not archived)
--   in_rio       the client's phone is known in respond.io (lost_wa_status, read from respond.io)
--   wrote        the client wrote to the salon in respond.io AFTER the email was delivered (lost_wa_status.last_in >= sent_at). This is any message, not only a reply to the email.
--   wrote_solo   the same, for clients who were NOT sent a December WhatsApp blast (dec_send_jobs), so the email is the only December message that could have prompted it
--   also_wa      clients who were sent a December WhatsApp blast as well
--   booked       a visit booked AFTER the email was delivered (phorest_appointments.booked_at >= sent_at, visit date from the send day, the four salons), same rule as the blast pages
--   paid         a till sale since the send day, the blast pages' rule (visit counted only with a payment, staff and gift vouchers left out, item class not SKIP),
--                and not a client whose only visit was booked before the email. rev = the AED in those lines.
--   wrote_booked, wrote_paid   clients who wrote in respond.io and then booked / paid.
-- A client is matched on the Phorest client id (id and name match agreed within 1 client when tested on 17 Dec 2026: 140 against 141 on sales).
-- No address, name or phone leaves the function. nl_results_core is for the database only; nl_results is the one the dashboard calls, with the same access rule as the campaign pages
-- (blast_plan_guard_read: level 3 or 5, or the campaignblasts page). Rollback: drop function public.nl_results(); drop function public.nl_results_core();
create or replace function public.nl_results_core() returns jsonb
 language plpgsql stable security definer set search_path to 'public' as $function$
declare out jsonb;
begin
  with
  rc as (
    select r.email, r.msg, r.sent_at, r.flags,
           array_remove(array_agg(distinct e.phorest_id), null) as ids,
           array_remove(array_agg(distinct e.mobile_norm), null) as phones
    from public.nl_recipients r
    left join public.phorest_client_emails e on lower(e.email) = r.email and e.email_status = 'real' and not e.archived
    group by r.email, r.msg, r.sent_at, r.flags),
  rs as (select rc.*, (rc.sent_at at time zone 'Asia/Dubai')::date as sent_d from rc
         where not exists (select 1 from public.staff_phones sp where sp.phone = any (rc.phones))),
  ap as (
    select r.email, bool_or(x.booked_at < r.sent_at) as pre, bool_or(x.booked_at >= r.sent_at) as new
    from rs r cross join lateral unnest(r.ids) as pid
    join public.phorest_appointments x on x.client_id = pid and x.branch in ('SAA', 'KCA', 'MC', 'AQ') and x.date >= r.sent_d
    group by r.email),
  sl as (
    select l.client_id, l.date, l.item, l.total,
           (coalesce(l.employee_name, '') !~* '^\s*business\M' and l.client_name !~* '\mstaff\M'
            and public.stl_item_kind(l.item) not in ('non_sale', 'voucher')
            and bool_or(nullif(trim(l.payment_raw), '') is not null) over (partition by l.branch, l.date, l.sale_id)
            and l.day_spend_ok) as vis_ok
    from public.sales_transaction_lines l
    where l.date >= (select coalesce(min(sent_d), current_date) from rs) and l.client_id is not null and l.branch in ('SAA', 'KCA', 'MC', 'AQ')),
  ln as (select r.email, sl.item, sl.total, sl.vis_ok from rs r cross join lateral unnest(r.ids) as pid join sl on sl.client_id = pid and sl.date >= r.sent_d),
  cl as (select * from public.item_classes(coalesce((select array_agg(distinct item) from ln), '{}'::text[]))),
  pay as (
    select ln.email, sum(ln.total) as spent, bool_or(ln.vis_ok) as vis
    from ln join cl c on c.item = ln.item where c.category <> 'SKIP' and c.family <> 'skip' group by 1),
  y as (
    select r.msg, r.flags, cardinality(r.ids) > 0 as matched,
           exists (select 1 from public.lost_wa_status w where w.phone = any (r.phones)) as in_rio,
           exists (select 1 from public.lost_wa_status w where w.phone = any (r.phones) and w.last_in >= r.sent_at) as wrote,
           exists (select 1 from public.dec_send_jobs j where j.phone = any (r.phones) and not j.is_test and not j.dry and j.status = 'sent') as also_wa,
           coalesce(ap.new, false) as booked,
           (pay.email is not null and pay.spent > 0 and pay.vis and not (coalesce(ap.pre, false) and not coalesce(ap.new, false))) as paid,
           case when pay.spent > 0 and pay.vis and not (coalesce(ap.pre, false) and not coalesce(ap.new, false)) then pay.spent else 0 end as spent
    from rs r left join ap on ap.email = r.email left join pay on pay.email = r.email),
  g as (
    select msg,
      count(*) as sent,
      count(*) filter (where flags like '%D%') as delivered,
      count(*) filter (where flags like '%O%') as opened,
      count(*) filter (where flags like '%C%') as clicked,
      count(*) filter (where flags like '%U%') as unsub,
      count(*) filter (where matched) as matched,
      count(*) filter (where in_rio) as in_rio,
      count(*) filter (where wrote) as wrote,
      count(*) filter (where wrote and not also_wa) as wrote_solo,
      count(*) filter (where also_wa) as also_wa,
      count(*) filter (where booked) as booked,
      count(*) filter (where paid) as paid,
      round(coalesce(sum(spent), 0), 2) as rev,
      count(*) filter (where wrote and booked) as wrote_booked,
      count(*) filter (where wrote and paid) as wrote_paid,
      count(*) filter (where paid and not also_wa) as paid_solo,
      round(coalesce(sum(spent) filter (where not also_wa), 0), 2) as rev_solo
    from y group by rollup (msg))
  select jsonb_build_object(
    'at', now(),
    'sales_to', (select max(date) from public.sales_transaction_lines),
    'bookings_synced', (select max(synced_at) from public.phorest_appointments),
    'wa_checked', (select max(checked_at) from public.lost_wa_status),
    'staff_left_out', (select count(*) from rc where exists (select 1 from public.staff_phones sp where sp.phone = any (rc.phones))),
    'rows', (select coalesce(jsonb_agg(to_jsonb(g) - 'msg' || jsonb_build_object('msg', coalesce(g.msg, 'all')) order by g.msg nulls last), '[]'::jsonb) from g)
  ) into out;
  return out;
end $function$;

create or replace function public.nl_results() returns jsonb
 language plpgsql stable security definer set search_path to 'public' as $$
declare who text := public.blast_plan_guard_read();
begin
  return public.nl_results_core();
end $$;

revoke all on function public.nl_results_core() from public, anon, authenticated;
revoke all on function public.nl_results() from public, anon, authenticated;
grant execute on function public.nl_results() to authenticated;
