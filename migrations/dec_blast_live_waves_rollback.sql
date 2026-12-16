-- Rollback for dec_blast_live_waves.sql: the dec_blast_live definition as it was on 15 Dec 2026 (no waves key).
CREATE OR REPLACE FUNCTION public.dec_blast_live(p_blast text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare who text := public.blast_plan_guard_read(); base jsonb; defs jsonb; mx jsonb; snd jsonb; gw jsonb;
begin
  base := public.dec_blast_live_core(p_blast);
  select jsonb_build_object('def', true, 'tpl_ok', d.tpl_ok, 'img', d.image_url is not null, 'not_before', d.not_before, 'min_from', d.min_from, 'min_to', d.min_to)
    into defs from public.dec_blast_defs d where d.blast_id = p_blast;
  select coalesce(jsonb_object_agg(m.mix, m.arr), '{}'::jsonb) into mx from (
    select l.mix, jsonb_agg(coalesce(c.n, 0) order by s.ord) as arr
    from (select distinct mix from public.dec_blast_list where blast_id = p_blast and left_out is null and mix is not null) l
    cross join (values ('SAA', 1), ('KCA', 2), ('MC', 3), ('AQ', 4)) s(code, ord)
    left join (select mix, salon, count(*) as n from public.dec_blast_list where blast_id = p_blast and left_out is null group by 1, 2) c on c.mix = l.mix and c.salon = s.code
    group by l.mix) m;
  -- clients per group and wave (not flagged / flagged) by salon, for the blow-dry page (15 Dec 2026)
  select jsonb_object_agg(g.grp, jsonb_build_object('w1', g.w1, 'w2', g.w2)) into gw from (
    select l.grp, jsonb_agg(coalesce(c.n1, 0) order by s.ord) w1, jsonb_agg(coalesce(c.n2, 0) order by s.ord) w2
    from (select distinct grp from public.dec_blast_list where blast_id = p_blast and left_out is null and grp is not null) l
    cross join (values ('SAA', 1), ('KCA', 2), ('MC', 3), ('AQ', 4)) s(code, ord)
    left join (select grp, salon, count(*) filter (where not coalesce(retry_risk, false)) n1, count(*) filter (where coalesce(retry_risk, false)) n2 from public.dec_blast_list where blast_id = p_blast and left_out is null group by 1, 2) c on c.grp = l.grp and c.salon = s.code
    group by l.grp) g;
  -- the sender's own switches (dec_send_config), read only: on or off, dry run, paused, tries an hour, the two stop limits
  select jsonb_build_object('on', c.enabled, 'dry', c.dry_run, 'paused', c.paused, 'reason', c.paused_reason, 'cap', c.slot_cap, 'stop', nullif(c.stop_pct::text, '')::numeric, 'fail', nullif(c.fail_pct::text, '')::numeric, 'gate', c.gate_min)
    into snd from public.dec_send_config c order by c.id limit 1;
  return base || coalesce(defs, jsonb_build_object('def', false)) || jsonb_build_object('mix', mx) || jsonb_build_object('grpwave', coalesce(gw, '{}'::jsonb)) || jsonb_build_object('sender', coalesce(snd, '{}'::jsonb));
end $function$;
