-- Back to dec_blast_credit_rule.sql (matching by name).
drop function if exists public.dec_blast_credit(text);
do $$ declare r record; begin
  for r in select distinct on (fn) fn, def from public.dec_sender_backup where batch = 'dec_blast_credit_phone_22dec' order by fn loop execute r.def; end loop;
end $$;
revoke all on function public.dec_blast_credit(text) from public, anon, authenticated;
