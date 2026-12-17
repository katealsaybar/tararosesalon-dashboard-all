-- courses_performance_jc_unlimited.sql (17 Dec 2026, Kate: "dagdag mo yung bagong course at deal"): adds the December Blow-dry package to Courses Performance.
-- The till sells it as "JC_Unlimited_Blowdry_3 months Valid_All_Lengths" (AED 2,500, first sold 16 Dec 2026); a visit that uses it is a line "<that name> - <service>" at AED 0, like every other course.
-- ci 27 (not 24: 24 to 26 are the Glow Club tiers and their numbers stay as they are). The name key is the item name lower-cased with spaces and commas removed, as for the others.
-- ONLY change from the live function: one more row in k, (27, 'jc_unlimited_blowdry_3monthsvalid_all_lengths'), and 'jc_unlimited_blowdry' in the name filter of n. Nothing else.
-- Restore point: dec_sender_backup id 36, batch courses_performance_17dec_jc_unlimited (the whole function as it was). Read only over sales_transaction_lines, numbers only, no client names or ids. Level 2 and above, as before.

create or replace function public.courses_performance() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare out jsonb;
begin
  if coalesce((select m.level from public.dashboard_me() m limit 1), 0) < 2 then raise exception 'Level 2 and above'; end if;
  with k(ci, key) as (values
    (0, 'facialofchoice(buy3andget1)'), (1, 'infraredlight(buy6andget1)'), (2, 'fibreclinix(buy3andget1)'), (3, 'blowdrypackage(6+1)w/juniorstylist'),
    (4, 'fullbodymassage(buy5andget1)'), (5, 'eyebrowsandupperlip(buy5andget1)'), (6, 'hollywood(buy5andget1)'), (7, 'headneckandshouldermassage(buy5andget1)'),
    (8, 'eyebrowsshapeandtint(buy5andget1)'), (9, 'spoilmerotten'), (10, 'ultimaterelaxation'), (11, 'august15-30promotions'), (12, 'blowdrypromo'),
    (13, '5+1blow-dryfor780aed'), (14, '5+1blowdry'), (15, '5+1blowdrysession'), (16, '5+1blowdrywithhairextension'), (17, '10session-extensionblowdry'),
    (18, '10sessionblowdry'), (19, 'iron10session'), (20, '10+3blowdrypackage'), (21, '10+3blowdrypackage(withsam)'),
    (22, 'blowdrypackage(long)5+1withjuniorstylist'), (23, 'ashleighcourse'),
    (24, 'glowclub-silver(1250aed)'), (24, 'glowclubmembership-silver(1250aed)'), (25, 'glowclub-gold(1750aed)'), (25, 'glowclubmembership-gold(1750aed)'),
    (26, 'glowclub-platinum(2800aed)'),
    (27, 'jc_unlimited_blowdry_3monthsvalid_all_lengths')),
  n as (
    select s.id, s.branch, s.date, s.sale_id, s.item, s.total, regexp_replace(lower(s.item), '[ ,]', '', 'g') as ni
    from public.sales_transaction_lines s
    where regexp_replace(lower(s.item), '[ ,]', '', 'g') ~ '^(facialofchoice|infraredlight|fibreclinix|blowdrypackage|fullbodymassage|eyebrowsandupperlip|hollywood|headneckandshouldermassage|eyebrowsshapeandtint|spoilmerotten|ultimaterelaxation|august15-30|blowdrypromo|5\+1blow|10session|10\+3blowdry|iron10session|ashleighcourse|glowclub|jc_unlimited_blowdry)'),
  m as (
    select distinct on (n.id) n.*, k.ci, (n.ni = k.key or n.ni = k.key || '(refund)') as exact
    from n join k on n.ni = k.key or n.ni = k.key || '(refund)' or n.ni like k.key || '-%'
    order by n.id, length(k.key) desc),
  sales as (
    select ci, branch, date, sale_id, round(sum(total)::numeric, 2) as aed, bool_or(item ~* '\(refund\)\s*$') as ref
    from m where exact group by ci, branch, date, sale_id),
  sess as (
    select ci, branch, date, sale_id, string_agg(distinct regexp_replace(item, '^.* - ', ''), ' + ') as svc
    from m where not exact and total = 0 group by ci, branch, date, sale_id)
  select jsonb_build_object('at', now(),
    'sales', coalesce((select jsonb_agg(jsonb_build_array(ci, branch, date, sale_id, aed, case when ref then 1 else 0 end) order by date, ci, sale_id) from sales), '[]'::jsonb),
    'sess', coalesce((select jsonb_agg(jsonb_build_array(ci, branch, date, sale_id, svc) order by date, ci, sale_id) from sess), '[]'::jsonb),
    'nonzero_red', (select count(*) from m where not exact and total <> 0))
  into out;
  return out;
end $function$;

revoke all on function public.courses_performance() from public, anon;
grant execute on function public.courses_performance() to authenticated;
