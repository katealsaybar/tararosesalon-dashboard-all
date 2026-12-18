-- Restore for the Segmentation build (segmentation_base.sql + segmentation_functions.sql).
-- Before the build the live database held no seg_* object, so the restore is to remove them. Nothing else was touched.
do $$ begin
  if exists (select 1 from cron.job where jobname = 'seg-base-hourly') then perform cron.unschedule('seg-base-hourly'); end if;
end $$;
drop function if exists public.seg_list(jsonb, text, int);
drop function if exists public.seg_run(jsonb);
drop function if exists public.seg_overview(jsonb);
drop function if exists public._seg_rows(jsonb);
drop function if exists public.seg_refresh();
drop function if exists public.seg_access();
drop materialized view if exists public.seg_base;
