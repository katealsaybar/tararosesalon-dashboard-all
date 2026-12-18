-- Undo dec_blast_live_id_match.sql: put back the three functions saved in dec_sender_backup batch dec_blast_id_match_18dec (name matching of Phorest appointments).
do $do$
declare r record;
begin
  for r in select fn, def from public.dec_sender_backup where batch = 'dec_blast_id_match_18dec' order by id loop
    execute r.def;
  end loop;
end $do$;
