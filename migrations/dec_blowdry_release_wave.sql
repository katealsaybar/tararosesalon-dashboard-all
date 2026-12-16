-- 16 Dec 2026 (Kate): release a parked blow-dry wave to the sender from the site, Level 5 only, instead of running SQL.
-- A wave is parked as dec_blast_list.left_out = 'wave 2' / 'wave 3'. Releasing it sets left_out to null; it queues and sends NOTHING: the sender panel still needs its own queue and send.
-- Rules, checked here and not only on the page: Level 5; the earlier waves are already released; the wave is still parked; the wave before it is queued for real
-- (at least 90% of its clients have a live message in dec_send_jobs, dry runs and tests do not count); and the typed words RELEASE WAVE 2 / RELEASE WAVE 3.
-- Undo (before anything is queued for that wave): update dec_blast_list l set left_out = 'wave N' from dec_blowdry_waves w where l.blast_id='dec-blowdry' and l.client_key=w.client_key and w.wave=N;
create or replace function public.dec_blowdry_release_wave(p_wave int, p_confirm text default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare who text := public.dec_send_guard(); n int; tot int; q int;
begin
  if p_wave is null or p_wave not in (2, 3) then raise exception 'Only wave 2 and wave 3 are released this way'; end if;
  if upper(regexp_replace(coalesce(p_confirm, ''), '\s+', ' ', 'g')) <> 'RELEASE WAVE ' || p_wave then raise exception 'Type RELEASE WAVE % to confirm', p_wave; end if;
  if exists (select 1 from public.dec_blast_list l join public.dec_blowdry_waves w on w.client_key = l.client_key where l.blast_id = 'dec-blowdry' and w.wave < p_wave and l.left_out = 'wave ' || w.wave) then
    raise exception 'Release wave % first', p_wave - 1; end if;
  select count(*) into n from public.dec_blast_list l join public.dec_blowdry_waves w on w.client_key = l.client_key where l.blast_id = 'dec-blowdry' and w.wave = p_wave and l.left_out = 'wave ' || p_wave;
  if n = 0 then raise exception 'Wave % is already released, or nothing is parked for it', p_wave; end if;
  select count(*), count(*) filter (where exists (select 1 from public.dec_send_jobs j where j.blast_id = 'dec-blowdry' and j.client_key = l.client_key and not coalesce(j.is_test, false) and not coalesce(j.dry, false) and j.status not in ('cancelled', 'canceled')))
    into tot, q from public.dec_blast_list l join public.dec_blowdry_waves w on w.client_key = l.client_key where l.blast_id = 'dec-blowdry' and w.wave = p_wave - 1;
  if tot = 0 or q < tot * 0.9 then raise exception 'Wave % is not queued yet (% of % have a live message). Queue it first, then release wave %', p_wave - 1, q, tot, p_wave; end if;
  update public.dec_blast_list l set left_out = null from public.dec_blowdry_waves w where l.blast_id = 'dec-blowdry' and l.client_key = w.client_key and w.wave = p_wave and l.left_out = 'wave ' || p_wave;
  get diagnostics n = row_count;
  return jsonb_build_object('wave', p_wave, 'released', n, 'by', who);
end $function$;
revoke all on function public.dec_blowdry_release_wave(int, text) from public, anon;
grant execute on function public.dec_blowdry_release_wave(int, text) to authenticated;
