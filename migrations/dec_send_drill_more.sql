-- dec_send_drill_more.sql (11 Dec 2026, Kate: "di clickable", on the December smoothing Results tab).
-- APPLIED on 11 Dec 2026 (Kate: "Apply and push"). Replaces dec_send_drill (migrations/dec_send_extras.sql) with the same function plus more figures it can open. Read only, Level 5, names and statuses, never a phone number.
-- Why: three figures opened a list that did not match them (Everyone sent 1,898 opened the 1,315 that did not fail, Did not arrive 583 opened 587 because it also counted 4 that failed before sending, Read 558 opened every delivered or read, 1,288),
-- and Accepted, Delivered only, Not confirmed and every cell of the By salon, By group and By day tables had nothing behind them.
-- New metrics (same counting rules as dec_results_core: real clients, no tests, no dry runs, a message sent again counts once):
--   sent_all       status sent                       = Accepted by respond.io / Everyone sent the message (1,898)
--   read           delivery read                     = Read
--   delivered_only delivery delivered                = Delivered, not read yet
--   unconfirmed    delivery sent                     = Not confirmed yet
--   failed_dlv     status sent and delivery failed   = Did not arrive (the figure Results shows)
-- New optional filters, so a table cell opens its own row: p_salon, p_grp, p_day (the Dubai day of the send, YYYY-MM-DD). The old calls (metric, reason) work unchanged.
-- The old two-argument function is dropped in the same transaction because the new one has extra arguments (two functions with defaults would make a plain call ambiguous).
drop function if exists public.dec_send_drill(text, text);
create or replace function public.dec_send_drill(p_metric text, p_reason text default null, p_salon text default null, p_grp text default null, p_day text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  perform dec_send_guard();
  with pick as (
    select j.* from dec_send_jobs j
    where not j.dry and not j.is_test
      and (p_salon is null or j.salon = p_salon)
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
      when 'failed_any' then j.retried_at is null and (j.status = 'failed' or j.delivery = 'failed')
      when 'stop' then j.retried_at is null and j.stop
      when 'skipped' then j.retried_at is null and j.status = 'skipped'
      when 'notgone' then j.retried_at is null and (j.status in ('failed', 'skipped') or j.delivery = 'failed') and coalesce(j.err_code, left(j.error, 90)) is not distinct from p_reason
      when 'again' then j.resend_of is not null
      when 'again_queued' then j.resend_of is not null and j.status in ('queued', 'sending')
      when 'again_delivered' then j.resend_of is not null and j.status = 'sent' and j.delivery in ('delivered', 'read')
      when 'again_failed' then j.resend_of is not null and (j.status = 'failed' or j.delivery = 'failed')
      else false end
  )
  select jsonb_build_object('total', (select count(*) from pick),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('c', x.client_name, 's', x.salon, 'g', x.grp, 'st', x.st, 'at', x.sent_at, 'e', x.e) order by x.id)
      from (select p.id, p.client_name, p.salon, p.grp, p.sent_at, coalesce(p.err_code, p.error) as e,
              case when p.stop then 'Wrote STOP'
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
