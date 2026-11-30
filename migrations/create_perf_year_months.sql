-- Staff's 13 Week, Monthly table (Kate, 30 Nov 2026): the same figures as a week, one row per calendar month of the year
-- (1 Jan to 31 Dec, not the ISO weeks perf_year_weeks uses). Every month is perf_core over that month, so a month here is the same
-- number the stylist's own Benchmarks page gives for it. The month still running (the one holding today) comes back with
-- current = true and is counted to the last day with data, the "MTD" row; a month that has not started is left out.
-- Same key check as perf_year_weeks (leader / viewer). One stylist only: no team grid.
create or replace function perf_year_months(p_admin uuid, p_staff_id uuid, p_year int default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s perf_staff;
  last_d date := least(current_date, coalesce((select max(date) from phorest_staff_daily), current_date));
  y int := coalesce(p_year, extract(year from last_d)::int);
  months jsonb;
begin
  if not exists (select 1 from perf_admins where token = p_admin and role in ('leader','viewer')) then return null; end if;
  if p_staff_id is null then return null; end if;
  select * into s from perf_staff where id = p_staff_id and active;
  if s.id is null then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'month_no', extract(month from m)::int,
           'month_start', m,
           'month_end', (m + interval '1 month - 1 day')::date,
           'current', (m <= current_date and (m + interval '1 month - 1 day')::date >= current_date),
           'to', least((m + interval '1 month - 1 day')::date, last_d),
           'numbers', perf_core(s, m, least((m + interval '1 month - 1 day')::date, last_d))) order by m), '[]')
    into months
  from (select g0::date m from generate_series(make_date(y, 1, 1)::timestamp, make_date(y, 12, 1)::timestamp, interval '1 month') g(g0)) x
  where m <= last_d;
  return jsonb_build_object('year', y, 'data_through', last_d, 'months', months);
end $$;
grant execute on function perf_year_months(uuid, uuid, int) to anon;
