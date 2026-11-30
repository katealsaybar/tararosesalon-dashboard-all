-- Kate, 30 Nov 2026: the Resend failed window said "Could not check: TypeError: Failed to fetch" (Due hair third message, T_C1, and the failed ones from last week). APPLIED live 30 Nov 2026.
-- Cause: nov_send_resend_pool tested "already booked or came in since our message" with a correlated EXISTS on the heavy view nov_client_facts, so the view was
-- worked out again for EVERY failed message (about 1 s each): 65 s for the 61 failed of T_C1, about 170 s for the 160 of T_A. The browser gave up before the 60 and 90 s limits.
-- Fix: the same test, but the set of clients with ahead, late, booked_since or came_in is read ONCE (fx, a materialized CTE) and each failed message is looked up in it.
-- Same rule, same live view (this decides who gets a resend, so it does NOT use nov_client_facts_cache). Checked: T_C1 returns the same 61 rows and reasons as before,
-- 65 s down to 1.3 s; every blast with failed messages now answers in about 1.3 s. Nothing was resent.
-- Rollback: nov_send_resend_pool_pre_fx_30nov(text, timestamptz) is the old function (service_role only); rename it back.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.nov_send_resend_pool(text,timestamptz)'::regprocedure);
  if d like '%fx as materialized%' then raise notice 'already patched'; return; end if;
  execute replace(d, 'FUNCTION public.nov_send_resend_pool(', 'FUNCTION public.nov_send_resend_pool_pre_fx_30nov(');
  n := replace(d, E'  bk as (select distinct', E'  fx as materialized (select nf.k from nov_client_facts nf where nf.ahead or nf.late or nf.booked_since or nf.came_in),\n  bk as (select distinct');
  n := replace(n, 'when exists (select 1 from nov_client_facts nf where nf.k = stl_key_fold(f.client_key) and (nf.ahead or nf.late or nf.booked_since or nf.came_in)) then', 'when stl_key_fold(f.client_key) in (select fx.k from fx) then');
  if n = d or n not like '%fx as materialized%' or n not like '%in (select fx.k from fx)%' then raise exception 'patch failed'; end if;
  execute n;
end $do$;
revoke all on function public.nov_send_resend_pool_pre_fx_30nov(text,timestamptz) from public, anon, authenticated;
