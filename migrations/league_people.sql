-- League standings: who shows in the leagues (Kate, 10 Dec 2026).
-- League standings > "Who shows" lets Level 6 (the owner; DB level 5) hide anyone from the Stylist, Junior or Beautician league and put them back.
--
-- HOW IT WORKS
--   1. The n8n workflow "League PDFs to dashboard" saves everyone it reads from the three league tabs into league_people on every run
--      (upsert on league + name + salon, service key; it touches only taken and last_seen, so a hidden person stays hidden).
--   2. The page lists and changes them through the two functions below (checked for DB level 5 inside the function).
--   3. On every run the workflow reads the hidden rows (service key), leaves those people out of the PDF and PNG and ranks the rest again.
-- Hiding is for the league files only. The sheet, the Group Total and the branch tabs are not touched.
--
-- Nothing here reaches the public: RLS is on with no policy, and anon and authenticated have no table rights.
-- Run in the Supabase SQL editor. Safe to run twice.

create table if not exists public.league_people (
  league      text        not null check (league in ('stylists', 'juniors', 'beauticians')),
  name        text        not null,
  salon       text        not null,
  taken       numeric,
  last_seen   timestamptz not null default now(),
  removed     boolean     not null default false,
  removed_by  text,
  removed_at  timestamptz,
  primary key (league, name, salon)
);

alter table public.league_people enable row level security;
revoke all on public.league_people from anon, authenticated;

-- The list for the page. Level 6 only; anyone else gets an empty list.
-- People not seen in the sheet for 35 days drop off the list unless they are hidden (so a hide is never lost).
create or replace function public.league_people_list()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.kb_me_email() is null or coalesce(public.kb_level(), 0) < 5 then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'league', l.league, 'name', l.name, 'salon', l.salon, 'taken', coalesce(l.taken, 0), 'removed', l.removed,
             'last_seen', l.last_seen)
           order by case l.league when 'stylists' then 1 when 'juniors' then 2 else 3 end, coalesce(l.taken, 0) desc, l.name)
    from public.league_people l
    where l.removed or l.last_seen > now() - interval '35 days'
  ), '[]'::jsonb);
end $$;

-- Hide (p_removed = true) or put back (false). p_rows = [{"league":"stylists","name":"Ruth","salon":"AQ"}, ...]. Returns how many rows changed.
create or replace function public.league_people_set(p_rows jsonb, p_removed boolean)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare n integer;
begin
  if public.kb_me_email() is null or coalesce(public.kb_level(), 0) < 5 then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.league_people l
     set removed = coalesce(p_removed, false),
         removed_by = case when coalesce(p_removed, false) then public.kb_me_email() end,
         removed_at = case when coalesce(p_removed, false) then now() end
    from jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb)) as x(league text, name text, salon text)
   where l.league = x.league and l.name = x.name and l.salon = x.salon;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.league_people_list() from public, anon;
revoke all on function public.league_people_set(jsonb, boolean) from public, anon;
grant execute on function public.league_people_list() to authenticated;
grant execute on function public.league_people_set(jsonb, boolean) to authenticated;

-- 10 Dec 2026 fix: the n8n run (Save people) upserts everyone every time and was putting hidden people back.
-- Only league_people_set may change removed, removed_by, removed_at. Applied 10 Dec 2026.
create or replace function public.league_people_keep_hidden()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('app.league_set', true), '') <> '1' then
    new.removed := old.removed; new.removed_by := old.removed_by; new.removed_at := old.removed_at;
  end if;
  return new;
end $$;
drop trigger if exists league_people_keep_hidden on public.league_people;
create trigger league_people_keep_hidden before update on public.league_people
  for each row execute function public.league_people_keep_hidden();
-- and league_people_set now starts with: perform set_config('app.league_set', '1', true);

-- 10 Dec 2026: the page starts the n8n run after a change. The webhook address lives here (Level 6 only), not in this public repo. Applied 10 Dec 2026.
-- create table public.league_config (key text primary key, value text not null) with RLS and no policies; row refresh_url holds the n8n webhook;
-- function league_refresh_url() returns it to database level 5 only.
