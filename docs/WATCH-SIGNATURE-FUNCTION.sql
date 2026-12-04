-- Newer-data watch signature (4 Dec 2026, Kate: no "older data has landed" card after Shiela's Motor City correction was re-synced).
-- js/dashboard.js readWatchSig() calls this once a minute. Per feed: row count, newest date, and `h`, an md5 of the last 60 days of values
-- (created_at and id left out, so pushing identical rows again changes nothing, but a corrected figure on a day already there does).
-- Read-only, security invoker (RLS applies as the signed-in person). Applied to project gvijxenafoowajqktqvd as migration watch_signature_function.
-- If it is dropped the watch falls back to four plain count/newest-date reads, which cannot see corrected figures.
create or replace function public.watch_signature()
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'weekly', (select jsonb_build_object('count', count(*), 'stamp', max(uploaded_at)) from weekly_data),
    'ledger', (select jsonb_build_object('count', count(*), 'stamp', max(date),
        'h', (select md5(coalesce(string_agg(j, '|' order by j), ''))
              from (select (to_jsonb(t) - 'created_at' - 'id')::text j
                    from branch_staff_daily t
                    where t.date >= (select max(date) from branch_staff_daily) - 60) x))
      from branch_staff_daily),
    'phorest', (select jsonb_build_object('count', count(*), 'stamp', max(date),
        'h', (select md5(coalesce(string_agg(j, '|' order by j), ''))
              from (select (to_jsonb(t) - 'created_at' - 'id')::text j
                    from phorest_staff_daily t
                    where t.date >= (select max(date) from phorest_staff_daily) - 60) x))
      from phorest_staff_daily),
    'util', (select jsonb_build_object('count', count(*), 'stamp', max(date_to),
        'h', (select md5(coalesce(string_agg(j, '|' order by j), ''))
              from (select (to_jsonb(t) - 'created_at' - 'id')::text j
                    from staff_utilisation t
                    where t.date_to >= (select max(date_to) from staff_utilisation) - 60) x))
      from staff_utilisation)
  );
$$;
grant execute on function public.watch_signature() to anon, authenticated;
