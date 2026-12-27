-- Puts back the by-name tie-break of client_book_list (undoes client_book_recent_mix.sql).
do $mig$
begin
  execute replace(pg_get_functiondef('public.client_book_list(text,text,int,int,jsonb,jsonb)'::regprocedure), 'case when skey = ''lv'' then md5(r.phorest_id) end, ', '');
end
$mig$;
