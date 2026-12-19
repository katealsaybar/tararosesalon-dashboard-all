-- dec_blast_results_extra.sql (19 Dec 2026, Kate: "copy naman this to other blasts", Results only).
-- The December smoothing Results has three sections the other blast pages did not: By day sent, Send times and Send log.
-- Smoothing reads them from dec_results and dec_results_days, which are fixed to blast_id = 'dec-smoothing'.
-- This function gives the same three for any December blast, from the same table (dec_send_jobs), with the same filters
-- (no test sends, no dry runs, not a retried row). Counts only: no client name, phone or message text.
--
-- ADDITIVE ONLY: one new function. Nothing existing is changed, nothing is sent, no table is touched.
-- Same guard as dec_results_days: blast_plan_guard_read() (Levels 3 and 5). Same grants: authenticated only.
-- Restore point: nothing to restore (new function). Undo with migrations/dec_blast_results_extra_ROLLBACK.sql.

create or replace function public.dec_blast_results_extra(p_blast text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare who text := public.blast_plan_guard_read(); out jsonb;
begin
  if p_blast not in ('dec-smoothing', 'dec-blowdry', 'dec-lost', 'dec-lapsed', 'dec-499', 'dec-gifting') then
    raise exception 'Unknown blast';
  end if;
  with j as (
    select * from public.dec_send_jobs
    where not is_test and not dry and retried_at is null and blast_id = p_blast),
  s as (select * from j where status = 'sent')
  select jsonb_build_object(
    'at', now(),
    'sent', (select count(*) from s),
    'queued', (select count(*) from j where status in ('queued', 'sending')),
    'not_gone', (select count(*) from j where status in ('failed', 'skipped', 'cancelled')),
    'first_send', (select min(sent_at) from s),
    'last_send', (select max(sent_at) from s),
    'days', coalesce((select jsonb_agg(t order by t.d) from (
        select to_char(sent_at at time zone 'Asia/Dubai', 'YYYY-MM-DD') as d,
               count(*) as sent,
               count(*) filter (where delivery in ('read', 'delivered')) as reached,
               count(*) filter (where delivery = 'read') as read,
               count(*) filter (where coalesce(delivery, 'sent') = 'sent') as unconfirmed,
               count(*) filter (where delivery = 'failed') as failed,
               count(*) filter (where stop) as stop
        from s group by 1) t), '[]'::jsonb),
    'pace', coalesce((select jsonb_agg(t order by t.slot) from (
        select to_char(date_trunc('hour', sent_at at time zone 'Asia/Dubai')
                 + case when extract(minute from sent_at at time zone 'Asia/Dubai') >= 30 then interval '30 min' else interval '0' end,
               'YYYY-MM-DD HH24:MI') as slot,
               count(*) as sent,
               count(*) filter (where delivery in ('read', 'delivered', 'failed')) as checked,
               count(*) filter (where delivery = 'failed') as failed
        from s group by 1) t), '[]'::jsonb)
  ) into out;
  return out;
end $$;

revoke all on function public.dec_blast_results_extra(text) from public, anon, authenticated;
grant execute on function public.dec_blast_results_extra(text) to authenticated;
