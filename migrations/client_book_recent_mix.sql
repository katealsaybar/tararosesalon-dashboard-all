-- Client Book (Kate, 26 Dec 2026): the All view opens newest visit first and must not read alphabetically. Many clients share a last visit date, and the
-- tie was broken by name, so each day still ran A to Z. When the list is sorted by last visit, clients of the same day are now mixed (by a hash of the
-- Phorest ID, so the order stays the same from page to page). Every other sort and the letter views are unchanged. Edits the live function in place.
-- Applied 26 Dec 2026.
do $mig$
declare
  d text := pg_get_functiondef('public.client_book_list(text,text,int,int,jsonb,jsonb)'::regprocedure);
  old text := 'lower(coalesce(r.first_name, ''''))';
  mix text := 'case when skey = ''lv'' then md5(r.phorest_id) end, ';
begin
  if position(mix in d) > 0 then return; end if;
  if position(old in d) = 0 then raise exception 'client_book_list: order by line not found'; end if;
  execute replace(d, old, mix || old);
end
$mig$;
