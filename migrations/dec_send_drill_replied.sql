-- dec_send_drill_replied.sql (18 Dec 2026, Kate: the "Wrote back" figure on the December Results tab was "not clickable").
-- APPLIED on 18 Dec 2026 (Kate: "Apply it"). Adds ONE metric to dec_send_drill: 'replied' = a sent message (not resent, no test, no dry run) whose client wrote anything after it went out,
-- counted exactly like dec_results (lost_wa_status.last_in > the send time, the WhatsApp status check). Everything else in the function is the live definition of 18 Dec 2026, unchanged.
-- 'replied' always reads dec-smoothing (the only page that asks for it), not whichever blast the sender is pointed at; the other metrics follow the sender as before.
-- Read only, Level 5 (dec_send_guard), names, phones and statuses. Restore: migrations/dec_send_drill_replied_ROLLBACK.sql.
create or replace function public.dec_send_drill(p_metric text, p_reason text default null, p_salon text default null, p_grp text default null, p_day text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  perform dec_send_guard();
  with pick as (
    select j.* from dec_send_jobs j
    where not j.dry and not j.is_test
      and j.blast_id = case when p_metric = 'replied' then 'dec-smoothing' else (select c0.blast_id from dec_send_config c0 where c0.id = 1) end and (p_salon is null or j.salon = p_salon)
      and (p_grp is null or j.grp = p_grp)
      and (p_day is null or to_char(j.sent_at at time zone 'Asia/Dubai', 'YYYY-MM-DD') = p_day)
      and case p_metric
      when 'queued' then j.retried_at is null and j.status in ('queued', 'sending')
      when 'sent_ok' then j.retried_at is null and j.status = 'sent' and coalesce(j.delivery, '') <> 'failed'
      when 'sent_all' then j.retried_at is null and j.status = 'sent'
      when 'read' then j.retried_at is null and j.status = 'sent' and j.delivery = 'read'
      when 'delivered_only' then j.retried_at is null and j.status = 'sent' and j.delivery = 'delivered'
      when 'unconfirmed' then j.retried_at is null and j.status = 'sent' and j.delivery = 'sent'
      when 'failed_dlv' then j.retried_at is null and j.status = 'sent' and j.delivery = 'failed'
      when 'reached' then j.retried_at is null and j.status = 'sent' and j.delivery in ('delivered', 'read')
      when 'replied' then j.retried_at is null and j.status = 'sent' and exists (select 1 from lost_wa_status w where w.phone = j.phone and w.last_in > j.sent_at)
      when 'failed_any' then j.retried_at is null and (j.status = 'failed' or j.delivery = 'failed')
      when 'stop' then j.retried_at is null and j.stop
      when 'skipped' then j.retried_at is null and j.status = 'skipped'
      when 'notgone' then j.retried_at is null and case
          when p_reason is null then j.status in ('failed', 'skipped', 'cancelled')
          else (j.status in ('failed', 'skipped') or j.delivery = 'failed') and coalesce(j.err_code, left(j.error, 90)) is not distinct from p_reason end
      when 'again' then j.resend_of is not null
      when 'again_queued' then j.resend_of is not null and j.status in ('queued', 'sending')
      when 'again_delivered' then j.resend_of is not null and j.status = 'sent' and j.delivery in ('delivered', 'read')
      when 'again_failed' then j.resend_of is not null and (j.status = 'failed' or j.delivery = 'failed')
      else false end
  )
  select jsonb_build_object('total', (select count(*) from pick),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('c', x.client_name, 's', x.salon, 'g', x.grp, 'st', x.st, 'at', x.sent_at, 'e', x.e, 'ph', x.phone) order by x.id)
      from (select p.id, p.client_name, p.phone, p.salon, p.grp, p.sent_at, coalesce(p.err_code, p.error) as e,
              case when p.stop then 'Wrote STOP'
                   when p_metric = 'replied' then 'Wrote back or texted'
                   when p.status = 'queued' then 'Queued' when p.status = 'sending' then 'Sending now'
                   when p.status = 'sent' and p.delivery = 'read' then 'Read' when p.status = 'sent' and p.delivery = 'delivered' then 'Delivered'
                   when p.status = 'sent' and p.delivery = 'failed' then 'Not delivered' when p.status = 'sent' then 'Sent, not confirmed yet'
                   when p.status = 'failed' then 'Failed' when p.status = 'skipped' then 'Dropped just before sending' else initcap(p.status) end as st
            from pick p order by p.id limit 3000) x), '[]'::jsonb))
    into out;
  return out;
end $$;
revoke all on function public.dec_send_drill(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.dec_send_drill(text, text, text, text, text) to authenticated;
