-- Client Book, view only, from Level 2 (Kate, 26 Dec 2026: "can u make client book accessible po magmula level 2", "everything pero no edits").
-- Before this, Level 6 only (database level 5). Now: Reception and Call Centre, and database levels 2 to 5. Not stylists or beauticians,
-- and not a Bahrain-scoped sign-in (Client Book holds every branch). The calls only read; nothing here lets anyone edit.
-- Undo: migrations/client_book_level2_view_ROLLBACK.sql
create or replace function public.client_book_can_read() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when public.kb_level() >= 5 then true
      when exists (select 1 from public.dashboard_me() m where m.scope is not null) then false
      when public.kb_level() >= 2 then true
      when public.kb_level() = 1 then coalesce(public.kb_staff_dept_for(public.kb_me_email()) in ('Front Desk', 'Call Centre'), false)
      else false end), false)
$$;
revoke all on function public.client_book_can_read() from public, anon;
grant execute on function public.client_book_can_read() to authenticated;

do $do$
declare r record; d text; n int := 0;
begin
  for r in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('client_book_card','client_book_extras','client_book_lines','client_book_list','client_book_search','client_book_values') loop
    d := pg_get_functiondef(r.oid);
    if position('if coalesce((select m.level from public.dashboard_me() m limit 1), 0) < 5 then' in d) = 0 then
      raise exception 'gate not found in %', r.proname;
    end if;
    d := replace(d, 'if coalesce((select m.level from public.dashboard_me() m limit 1), 0) < 5 then', 'if not public.client_book_can_read() then');
    d := replace(d, 'Client Book is for Level 5 only', 'Client Book is for Level 2 and up');
    execute d;
    n := n + 1;
  end loop;
  if n <> 6 then raise exception 'expected 6 functions, found %', n; end if;
  d := pg_get_functiondef('public.waitlist_list()'::regprocedure);
  d := replace(d, 'boss := coalesce((select m.level from public.dashboard_me() m limit 1), 0) >= 5;', 'boss := public.client_book_can_read();');
  execute d;
end $do$;

create or replace function public.cbk_media_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.client_book_can_read()
$$;
