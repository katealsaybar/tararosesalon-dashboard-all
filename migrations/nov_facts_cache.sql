-- Kate, 30 Nov 2026: Nov Blasts Results took about 7 seconds to open. APPLIED live 30 Nov 2026.
-- Cause: nov_client_facts (a heavy view over sales lines, item classes and bookings, about 1.3 s a read) was read five or six times by nov_results_core,
-- and again by nov_campaign_money and the nov_job_rows view behind nov_drill and nov_send_log_get.
-- Step 1 (earlier the same day): nov_results_core read the view once (cf as materialized). 6.9 s to 1.6 s. Copy: nov_results_core_pre_cf_30nov.
-- Step 2 (this file): a cached copy, nov_client_facts_cache, refreshed every 10 minutes by pg_cron (job nov-facts-cache-refresh). nov_results_core 1.43 s to 0.19 s,
-- nov_drill about 2.2 s to 0.16 s, nov_job_rows count 0.11 s. Same output (checked: blasts and every other key equal, drill totals 26, 149, 123).
--
-- ONLY THE REPORT READERS use the cache: nov_results_core, nov_campaign_money, the nov_job_rows view (so nov_drill and nov_send_log_get).
-- The sending side stays LIVE on purpose, so a client who just booked is never messaged because the cache was a few minutes old:
-- nov_blast2_members, nov_blast3_members, nov_send_resend_pool still read nov_client_facts itself.
-- The report can therefore be up to 10 minutes behind the live bookings and sales (they only sync every 15 minutes to a few hours anyway).
--
-- ROLLBACK (all copies service_role only):
--   functions: nov_results_core_pre_cache_30nov(), nov_campaign_money_pre_cache_30nov() hold the text before this step. To roll back, take pg_get_functiondef of the copy,
--              rename it back (FUNCTION public.nov_results_core( ...), execute it.
--   view:      nov_job_rows_pre_cache_30nov is the old definition: create or replace view public.nov_job_rows as select * from the same text with nov_client_facts instead of _cache.
--   job:       select cron.unschedule('nov-facts-cache-refresh');
--   cache:     drop materialized view public.nov_client_facts_cache;  (only after the three readers are back on the live view)

create materialized view if not exists public.nov_client_facts_cache as select * from public.nov_client_facts with data;
create unique index if not exists nov_client_facts_cache_k on public.nov_client_facts_cache (client_key);   -- one row per client (1,613 of 1,613), needed for the concurrent refresh
revoke all on public.nov_client_facts_cache from public, anon, authenticated;
grant select on public.nov_client_facts_cache to service_role;

create or replace function public.nov_facts_cache_refresh() returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  refresh materialized view concurrently public.nov_client_facts_cache;
end $f$;
revoke all on function public.nov_facts_cache_refresh() from public, anon, authenticated;

do $do$
declare dm text; dc text; vd text;
begin
  dm := pg_get_functiondef('public.nov_results_core()'::regprocedure);
  dc := pg_get_functiondef('public.nov_campaign_money()'::regprocedure);
  vd := pg_get_viewdef('public.nov_job_rows'::regclass);
  if dm like '%nov_client_facts_cache%' then raise notice 'already on the cache'; return; end if;
  execute replace(dm, 'FUNCTION public.nov_results_core(', 'FUNCTION public.nov_results_core_pre_cache_30nov(');
  execute replace(dc, 'FUNCTION public.nov_campaign_money(', 'FUNCTION public.nov_campaign_money_pre_cache_30nov(');
  execute 'create view public.nov_job_rows_pre_cache_30nov as ' || vd;
  execute replace(dm, 'public.nov_client_facts', 'public.nov_client_facts_cache');
  execute replace(dc, 'public.nov_client_facts', 'public.nov_client_facts_cache');
  if vd !~ 'nov_client_facts' then raise exception 'view def has no nov_client_facts'; end if;
  execute 'create or replace view public.nov_job_rows as ' || regexp_replace(vd, 'nov_client_facts\M', 'nov_client_facts_cache', 'g');
end $do$;
revoke all on function public.nov_results_core_pre_cache_30nov() from public, anon, authenticated;
revoke all on function public.nov_campaign_money_pre_cache_30nov() from public, anon, authenticated;
revoke all on public.nov_job_rows_pre_cache_30nov from public, anon, authenticated;

select cron.schedule('nov-facts-cache-refresh', '*/10 * * * *', $$select public.nov_facts_cache_refresh()$$);
