-- dec_blast_drill.sql (18 Dec 2026, Kate: "dapat ganyan", the last step of Blow-dry "Did not arrive" showed counts only).
-- ADDITIVE and READ ONLY. One new function, Level 5 only (dec_send_guard), nothing queued, sent or changed.
-- It lists the clients behind a figure on a December blast page (Blow-dry first), read from the send queue dec_send_jobs,
-- counted exactly as dec_blast_live_core counts (real clients, no tests, no dry runs, a message sent again counts once).
--   p_blast   'dec-blowdry' (any dec-xxx blast id)
--   p_metric  sent_all | reached | read | delivered_only | unconfirmed | failed_dlv | why | stop | queued | cancelled
--             why = did not arrive for the reason in p_reason: '131049' | 'undeliverable' | '130472' | 'LOADING' | 'none' (every other reason)
--   p_salon   optional salon code: SAA | KCA | MC | AQ
-- Returns { total, rows: [{ c name, ph phone, s salon, g group, st status, at sent time, e why }] }, at most 3000 rows, same shape as dec_send_drill.
-- Rollback: migrations/dec_blast_drill_ROLLBACK.sql (drops the function).
create or replace function public.dec_blast_drill(p_blast text, p_metric text, p_reason text default null, p_salon text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  perform public.dec_send_guard();
  if p_blast is null or p_blast !~ '^dec-[a-z0-9]+$' then raise exception 'Unknown blast'; end if;
  with pick as (
    select j.* from public.dec_send_jobs j
    where j.blast_id = p_blast and not j.dry and not j.is_test
      and (p_salon is null or j.salon = p_salon)
      and case p_metric
        when 'sent_all' then j.retried_at is null and j.status = 'sent'
        when 'reached' then j.retried_at is null and j.status = 'sent' and j.delivery in ('delivered', 'read')
        when 'read' then j.retried_at is null and j.status = 'sent' and j.delivery = 'read'
        when 'delivered_only' then j.retried_at is null and j.status = 'sent' and j.delivery = 'delivered'
        when 'unconfirmed' then j.retried_at is null and j.status = 'sent' and j.delivery = 'sent'
        when 'failed_dlv' then j.retried_at is null and j.status = 'sent' and j.delivery = 'failed'
        when 'why' then j.retried_at is null and j.status = 'sent' and j.delivery = 'failed'
          and case coalesce(p_reason, '')
            when '131049' then j.err_code like '131049%'
            when 'undeliverable' then j.err_code like 'WhatsApp Business API: Message undeliverable%'
            when '130472' then j.err_code like '130472%'
            when 'LOADING' then j.err_code like 'LOADING%'
            when 'none' then not (coalesce(j.err_code, '') like '131049%' or coalesce(j.err_code, '') like 'WhatsApp Business API: Message undeliverable%'
                                  or coalesce(j.err_code, '') like '130472%' or coalesce(j.err_code, '') like 'LOADING%')
            else false end
        when 'stop' then j.retried_at is null and j.status = 'sent' and j.stop
        when 'queued' then j.status in ('queued', 'sending')
        when 'cancelled' then j.status = 'cancelled'
        else false end
  )
  select jsonb_build_object('total', (select count(*) from pick),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('c', x.client_name, 'ph', x.phone, 's', x.salon, 'g', x.grp, 'st', x.st, 'at', x.sent_at, 'e', x.e) order by x.id)
      from (select p.id, p.client_name, p.phone, p.salon, p.grp, p.sent_at, coalesce(p.err_code, p.error) as e,
              case when p.stop then 'Wrote STOP'
                   when p.status = 'queued' then 'Queued' when p.status = 'sending' then 'Sending now' when p.status = 'cancelled' then 'Cancelled'
                   when p.status = 'sent' and p.delivery = 'read' then 'Read' when p.status = 'sent' and p.delivery = 'delivered' then 'Delivered'
                   when p.status = 'sent' and p.delivery = 'failed' then 'Not delivered' when p.status = 'sent' then 'Sent, not confirmed yet'
                   else initcap(p.status) end as st
            from pick p order by p.id limit 3000) x), '[]'::jsonb))
    into out;
  return out;
end $$;
revoke all on function public.dec_blast_drill(text, text, text, text) from public, anon, authenticated;
grant execute on function public.dec_blast_drill(text, text, text, text) to authenticated;
