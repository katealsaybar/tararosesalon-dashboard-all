-- December gifting blast Results: the gift sales, read from the Gift tracker's own records (Kate, 21 Dec 2026: "gift tracker dito tayo mag babase ng results ng gift giving blasts").
-- ADDITIVE ONLY: two read-only functions. Nothing is written, nothing is sent.
--   dec_gift_results_raw()  service role only (used to test).
--   dec_gift_results()      same access as the other blast Results (Level 3 and 5, or the campaignblasts page). Calls the raw one. COUNTS ONLY: no names, no phones.
-- What it counts (saved gifts only; a gift that was taken back is not counted):
--   gifts sold and their AED value; how many are rung up in Phorest (the detector's record, or a live match, see gift_ringup_view_raw); how many cards went to the gifter;
--   how many are redeemed (a "used" step); and how many were bought by someone who was SENT the gifting blast (the gifter's phone, last 9 digits, is on a sent blast message
--   and the gift was saved after that message went), shown next to all gifts so the blast's share is clear. Gifts are never counted twice.
-- Applied 21 Dec 2026 to project gvijxenafoowajqktqvd. ROLLBACK: migrations/dec_gift_results_ROLLBACK.sql.

create or replace function public.dec_gift_results_raw()
returns jsonb
language sql stable security definer set search_path = '' as $$
  with sent as (
    select right(regexp_replace(coalesce(j.phone, ''), '\D', '', 'g'), 9) p, min(j.sent_at) first_sent
    from public.dec_send_jobs j
    where j.blast_id = 'dec-gifting' and not j.is_test and not j.dry and j.retried_at is null and j.status = 'sent'
    group by 1
  ),
  v as (
    select e ->> 'code' code, coalesce((e ->> 'found')::boolean, false) found from jsonb_array_elements(public.gift_ringup_view_raw()) e
  ),
  g as (
    select g.id, g.label, g.amount,
           coalesce(v.found, false) rung,
           (exists (select 1 from public.gift_events e where e.gift_id = g.id and e.kind = 'sent')
            or exists (select 1 from public.gift_send_jobs s where s.gift_id = g.id and s.status = 'sent' and not s.dry)) carded,
           exists (select 1 from public.gift_events e where e.gift_id = g.id and e.kind = 'used') used,
           exists (select 1 from sent s where length(regexp_replace(coalesce(g.giver_phone, ''), '\D', '', 'g')) >= 9
                     and s.p = right(regexp_replace(coalesce(g.giver_phone, ''), '\D', '', 'g'), 9) and g.sold_at >= s.first_sent) from_blast
    from public.gifts g left join v on v.code = g.code
    where g.status = 'saved'
  )
  select jsonb_build_object(
    'at', now(),
    'blast_people', (select count(*) from sent),
    'gifts', (select count(*) from g), 'aed', (select coalesce(sum(amount), 0) from g),
    'rung', (select count(*) from g where rung), 'rung_aed', (select coalesce(sum(amount), 0) from g where rung),
    'carded', (select count(*) from g where carded), 'used', (select count(*) from g where used),
    'from_blast', (select count(*) from g where from_blast), 'from_blast_aed', (select coalesce(sum(amount), 0) from g where from_blast),
    'from_blast_rung', (select count(*) from g where from_blast and rung),
    'kinds', coalesce((select jsonb_agg(jsonb_build_object('label', k.label, 'n', k.n, 'aed', k.aed, 'rung', k.rung, 'from_blast', k.fb) order by k.n desc, k.label)
                         from (select label, count(*) n, coalesce(sum(amount), 0) aed, count(*) filter (where rung) rung, count(*) filter (where from_blast) fb from g group by label) k), '[]'::jsonb)
  );
$$;

create or replace function public.dec_gift_results()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare who text := public.blast_plan_guard_read();
begin
  return public.dec_gift_results_raw();
end $$;

revoke all on function public.dec_gift_results_raw() from public, anon, authenticated;
grant execute on function public.dec_gift_results_raw() to service_role;
revoke all on function public.dec_gift_results() from public, anon;
grant execute on function public.dec_gift_results() to authenticated;
