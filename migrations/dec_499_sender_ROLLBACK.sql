-- Puts back what dec_499_sender.sql added. Only touches the dec-499 row and the new function.
drop function if exists public.dec_send_test_blast(text, text);
delete from public.dec_blast_defs where blast_id = 'dec-499';
