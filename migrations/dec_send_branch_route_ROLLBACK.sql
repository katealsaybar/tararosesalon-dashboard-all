-- Rollback of dec_send_branch_route.sql (16 Dec 2026). Puts the saved dec_send_enqueue back, sends every waiting message back to the call centre number, removes the six functions.
-- The table dec_send_route stays (inert: nothing reads it once the functions are gone) so Kate's ticks are not lost if this is run by mistake.
set lock_timeout = '3s';

update public.dec_send_jobs j set channel_id = (select channel_id from public.dec_send_config where id = 1)
  where j.status = 'queued' and not j.is_test and j.channel_id in (select channel_id from public.dec_send_route);

do $rb$
declare d text;
begin
  select def into d from public.dec_sender_backup where batch = 'dec_send_route_16dec' and fn = 'dec_send_enqueue' order by id desc limit 1;
  if d is null then raise exception 'No saved dec_send_enqueue found for batch dec_send_route_16dec'; end if;
  execute d;
end $rb$;

drop function if exists public.dec_send_route_test(text);
drop function if exists public.dec_send_route_ready(text, boolean);
drop function if exists public.dec_send_route_all(boolean);
drop function if exists public.dec_send_route_set(text, boolean);
drop function if exists public.dec_send_route_info();
