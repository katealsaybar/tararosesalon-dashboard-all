-- Hair Rhythm Blasts, Refresh counts (Kate, 4 Dec 2026): the numbers on ?view=hairrhythm were a stored snapshot. This lets the page read the latest recount and lets
-- Level 3 and 5 run a new one from a button. WRITTEN, NOT APPLIED: it needs Kate's word first (the recount writes hr_blast_members, hr_blast_leftout and hr_blast_refresh_meta).
--   hr_blast_counts()   read-only: the counts of the last recount (per message, per group, per Left out reason, the due total, when). Same people as the page read the rest.
--   hr_blast_recount()  old Levels 3 and 5 only. Runs hr_blast_refresh() (which stays closed to everyone else) and returns the new counts. A recount under 2 minutes old is returned as it is,
--                       so a double tap does not run it twice. It sends nothing. The recount takes about a minute (hr_blast_refresh allows 170 seconds).
-- The page overlays these counts on the stored ones; if this migration is not applied the page keeps the stored counts and shows no Refresh button.

create or replace function public.hr_blast_counts() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare m record;
begin
  perform public.blast_plan_guard_read();
  select * into m from public.hr_blast_refresh_meta where id = 1;
  if not found then return jsonb_build_object('at', null); end if;
  return jsonb_build_object('at', m.at, 'asof', m.asof, 'due', m.due,
    'members', coalesce((select jsonb_object_agg(msg, n) from (select msg, count(*) n from public.hr_blast_members group by 1) a), '{}'::jsonb),
    'groups',  coalesce((select jsonb_object_agg(grp, n) from (select grp, count(*) n from public.hr_blast_members group by 1) a), '{}'::jsonb),
    'leftout', coalesce((select jsonb_object_agg(reason, n) from (select reason, count(*) n from public.hr_blast_leftout group by 1) a), '{}'::jsonb));
end $$;
revoke all on function public.hr_blast_counts() from public, anon, authenticated;
grant execute on function public.hr_blast_counts() to authenticated;

create or replace function public.hr_blast_recount() returns jsonb
language plpgsql security definer set search_path to 'public' set statement_timeout to '170s' as $$
declare last_at timestamptz;
begin
  perform public.blast_plan_guard_read();
  if not coalesce((select m.level in (3, 5) from public.dashboard_me() m limit 1), false) then raise exception 'Only Level 3 and 5 can recount'; end if;
  select at into last_at from public.hr_blast_refresh_meta where id = 1;
  if last_at is null or last_at < now() - interval '2 minutes' then perform public.hr_blast_refresh(); end if;
  return public.hr_blast_counts();
end $$;
revoke all on function public.hr_blast_recount() from public, anon, authenticated;
grant execute on function public.hr_blast_recount() to authenticated;
