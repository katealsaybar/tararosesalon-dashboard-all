-- Undo migrations/client_book_level2_view.sql: Client Book goes back to Level 6 only (database level 5).
do $do$
declare r record; d text;
begin
  for r in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('client_book_card','client_book_extras','client_book_lines','client_book_list','client_book_search','client_book_values') loop
    d := pg_get_functiondef(r.oid);
    d := replace(d, 'if not public.client_book_can_read() then', 'if coalesce((select m.level from public.dashboard_me() m limit 1), 0) < 5 then');
    d := replace(d, 'Client Book is for Level 2 and up', 'Client Book is for Level 5 only');
    execute d;
  end loop;
  d := pg_get_functiondef('public.waitlist_list()'::regprocedure);
  d := replace(d, 'boss := public.client_book_can_read();', 'boss := coalesce((select m.level from public.dashboard_me() m limit 1), 0) >= 5;');
  execute d;
end $do$;
create or replace function public.cbk_media_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select m.level from public.dashboard_me() m limit 1), 0) >= 5
$$;
drop function if exists public.client_book_can_read();
