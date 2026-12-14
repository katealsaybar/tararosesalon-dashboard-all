-- dec_send_fix_notgone_and_resume.sql (14 Dec 2026, Kate: "fix please", December smoothing Results).
-- Two bugs found on the live page, both in functions already applied (dec_send_drill_more.sql, dec_send.sql).
--
-- 1. "Did not go out" showed 4 and opened "Nobody is here right now". The tile asks for metric notgone with no reason. The filter
--    `coalesce(err_code, left(error, 90)) is not distinct from p_reason` then only matched rows with NO error text, and all 4 have one.
--    It also left out cancelled, which the 4 on the tile (dec_results_core: failed, skipped, cancelled) counts.
--    Fix: with no reason, notgone is exactly what the tile counts (failed, skipped, cancelled, not sent again). With a reason, nothing changes.
--
-- 2. The gate went blind. dec_send_resume set gate_from to max(id) of ALL jobs, including jobs still queued. The worker claims in id order
--    (dec_send_claim: row_number over id), so every job still queued at resume time had an id at or below gate_from and was never counted.
--    On the real send that was every message after the resume: "restarted at job 1,906, sees 0 of the 1,898 sent". STOP and failed could not pause it.
--    Fix: gate_from is the highest job already finished (sent or failed), so the jobs still to go are all counted from the resume.
--
-- Read only for the drill. The resume change only affects the next resume. Config is not touched (gate_from stays 1906 on the finished send; a resend resets it itself).
-- Rollback: re-run the two function bodies from migrations/dec_send_drill_more.sql and migrations/dec_send.sql (dec_send_resume).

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

-- Resume: the gate counts from the highest job already finished, not from the highest job queued.
create or replace function public.dec_send_resume() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform dec_send_guard();
  update dec_send_config set paused = false, paused_reason = null, paused_at = null,
    gate_from = (select coalesce(max(id), 0) from dec_send_jobs where not dry and not is_test and status in ('sent', 'failed')) where id = 1;
  return dec_send_info();
end $$;
