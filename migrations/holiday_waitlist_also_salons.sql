-- Holiday waiting list: a handled request keeps its salon tab, and other salons she wrote to are kept (Kate, 29 Dec 2026).
--   also_salons  other salon numbers she messaged since two weeks before her first request; filled by the edge function waitlist-lastsalon
-- ADDITIVE: one column, waitlist_list() gets one more field. Undo: redeploy the earlier waitlist-lastsalon; the column can stay unused.
alter table public.waitlist_requests add column if not exists also_salons text[] not null default '{}';

do $do$
declare d text := pg_get_functiondef('public.waitlist_list'::regproc);
begin
  if position('also_salons' in d) = 0 then
    execute replace(d, '''last_msg_at'', w.last_msg_at,', '''last_msg_at'', w.last_msg_at, ''also_salons'', w.also_salons,');
  end if;
end $do$;

-- read everyone again now instead of after 30 minutes
update public.waitlist_requests set salon_checked = null;
