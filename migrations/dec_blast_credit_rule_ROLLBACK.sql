-- Puts back the eight functions as they were before dec_blast_credit_rule.sql, then drops the rule function.
do $$ declare r record; begin
  for r in select distinct on (fn) fn, def from public.dec_sender_backup where batch = 'dec_blast_credit_22dec' order by fn loop execute r.def; end loop;
end $$;
drop function if exists public.dec_blast_credit(text);
