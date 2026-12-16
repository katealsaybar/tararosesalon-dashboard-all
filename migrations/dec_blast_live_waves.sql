-- 16 Dec 2026 (Kate): the blow-dry page shows all 3 waves of 846 (wave 1 is queued first, waves 2 and 3 are parked with left_out).
-- Adds one key, `waves`, to dec_blast_live: per wave, clients by salon [SAA, KCA, MC, AQ] (all), how many are flagged retry_risk (flag), how many are still parked (parked) and how many have a real queued message (queued).
-- Read only, counts only, only for dec-blowdry. Everything else in the function is unchanged.
-- Rollback: re-run the previous definition (the same function without the wv lines), kept in dec_blast_live_waves_rollback.sql.
CREATE OR REPLACE FUNCTION public.dec_blast_live(p_blast text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare who text := public.blast_plan_guard_read(); base jsonb; defs jsonb; mx jsonb; snd jsonb; gw jsonb; wv jsonb;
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
  -- the 3 random waves of the blow-dry list (16 Dec 2026): every wave by salon, with how many of each are flagged. Includes the parked waves 2 and 3.
  if p_blast = 'dec-blowdry' then
    with wb as (select w.wave, l.salon, coalesce(l.retry_risk, false) fl, (l.left_out is not null) parked,
        exists (select 1 from public.dec_send_jobs j where j.blast_id = p_blast and j.client_key = l.client_key and not coalesce(j.is_test, false) and not coalesce(j.dry, false) and j.status not in ('cancelled', 'canceled')) queued
      from public.dec_blowdry_waves w join public.dec_blast_list l on l.blast_id = p_blast and l.client_key = w.client_key)
    select jsonb_object_agg('w' || v.wave, jsonb_build_object('all', v.a, 'flag', v.f, 'parked', v.pk, 'queued', v.qd)) into wv from (
      select x.wave,
        jsonb_agg((select count(*) from wb b where b.wave = x.wave and b.salon = s.code) order by s.ord) a,
        jsonb_agg((select count(*) from wb b where b.wave = x.wave and b.fl and b.salon = s.code) order by s.ord) f,
        max((select count(*) from wb b where b.wave = x.wave and b.parked)) pk,
        max((select count(*) from wb b where b.wave = x.wave and b.queued)) qd
      from (select distinct wave from wb) x cross join (values ('SAA', 1), ('KCA', 2), ('MC', 3), ('AQ', 4)) s(code, ord) group by x.wave) v;
  end if;
  -- the sender's own switches (dec_send_config), read only: on or off, dry run, paused, tries an hour, the two stop limits
  select jsonb_build_object('on', c.enabled, 'dry', c.dry_run, 'paused', c.paused, 'reason', c.paused_reason, 'cap', c.slot_cap, 'stop', nullif(c.stop_pct::text, '')::numeric, 'fail', nullif(c.fail_pct::text, '')::numeric, 'gate', c.gate_min)
    into snd from public.dec_send_config c order by c.id limit 1;
  return base || coalesce(defs, jsonb_build_object('def', false)) || jsonb_build_object('mix', mx) || jsonb_build_object('grpwave', coalesce(gw, '{}'::jsonb)) || jsonb_build_object('waves', coalesce(wv, '{}'::jsonb)) || jsonb_build_object('sender', coalesce(snd, '{}'::jsonb));
end $function$;
