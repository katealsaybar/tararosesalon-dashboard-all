-- dec_results_days.sql (11 Dec 2026, Kate: "make sure results is accurate, base its format and UI on November database blasts"): the By day sent table of the December Results tab.
-- WRITTEN, NOT APPLIED. ADDITIVE and READ ONLY: one new function, no table is created or changed, nothing is written. Counts only, no name and no number.
-- Same counting rules as dec_results_core (real clients only, not tests, not dry runs, a message sent again counts once through its replacement), grouped by the Dubai day of the send.
-- delivery: reached = read or delivered; unconfirmed = respond.io accepted it and no later status has come back; failed = Meta did not deliver it.
create or replace function public.dec_results_days() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare who text := public.blast_plan_guard_read();
begin
  return coalesce((select jsonb_agg(t order by t.d) from (
    select to_char(sent_at at time zone 'Asia/Dubai', 'YYYY-MM-DD') as d,
           count(*) as sent,
           count(*) filter (where delivery in ('read', 'delivered')) as reached,
           count(*) filter (where delivery = 'read') as read,
           count(*) filter (where coalesce(delivery, 'sent') = 'sent') as unconfirmed,
           count(*) filter (where delivery = 'failed') as failed,
           count(*) filter (where stop) as stop,
           min(sent_at) as first_at, max(sent_at) as last_at
    from public.dec_send_jobs
    where not is_test and not dry and status = 'sent' and retried_at is null
    group by 1) t), '[]'::jsonb);
end $$;
revoke all on function public.dec_results_days() from public, anon, authenticated;
grant execute on function public.dec_results_days() to authenticated;
