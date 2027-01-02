-- Data check for the Upload Portal (Kate, 2 Jan 2027). Applied to the live database the same day.
-- One row per branch-day that needs a look: no report at all, one report missing on a trading day, or reports that
-- do not agree (more than AED 5 apart). Days in closed_days and 1 January are skipped.
-- Sales Transactions net = Financial Totals net + vouchers sold + paid into account.
-- Staff Daily total row = Financial Totals services + products, ex VAT.
-- To undo: drop function public.upload_health(date,date);
create or replace function public.upload_health(p_from date default ((now() at time zone 'Asia/Dubai')::date - 90), p_to date default ((now() at time zone 'Asia/Dubai')::date - 1))
returns table(branch text, day date, kind text, report text, have numeric, expect numeric)
language plpgsql stable security invoker set search_path to 'public'
as $$
begin
  if not public.is_dashboard_user() then raise exception 'Sign in first'; end if;
  return query
  with br(b) as (values ('KCA'),('SAA'),('MC'),('AQ'),('BAH')),
  ft as (select f.branch::text b, f.date d, sum(f.sales_net) net, sum(coalesce(f.vouchers_sold_total,0) + coalesce(f.paid_into_account_total,0)) nonrev, sum(f.services_net + f.products_net) sp
         from financial_totals f where f.date between p_from and p_to group by 1,2),
  sd as (select s.branch::text b, s.date d, sum(s.services_ex_vat + s.products_ex_vat) filter (where s.is_total) sp
         from phorest_staff_daily s where s.date between p_from and p_to group by 1,2),
  sl as (select l.branch::text b, l.date d, sum(l.net) net from sales_transaction_lines l where l.date between p_from and p_to group by 1,2),
  j as (select br.b, g::date d, ft.net ftn, ft.nonrev, ft.sp ftsp, sd.sp sdsp, sl.net sln,
               (ft.b is not null) has_ft, (sd.b is not null) has_sd, (sl.b is not null) has_sl
        from br cross join generate_series(p_from, p_to, interval '1 day') g
        left join ft on ft.b = br.b and ft.d = g::date
        left join sd on sd.b = br.b and sd.d = g::date
        left join sl on sl.b = br.b and sl.d = g::date
        where not exists (select 1 from closed_days c where c.branch = br.b and c.date = g::date)
          and not (extract(month from g) = 1 and extract(day from g) = 1)),
  k as (select j.*, greatest(coalesce(j.ftn,0), coalesce(j.sdsp,0), coalesce(j.sln,0)) top from j)
  select k.b, k.d, 'none', 'all three reports', null::numeric, null::numeric from k where not k.has_ft and not k.has_sd and not k.has_sl
  union all
  select k.b, k.d, 'missing', u.r, null::numeric, round(k.top,2) from k
    cross join lateral (values ('Financial Totals', k.has_ft), ('Staff Daily', k.has_sd), ('Sales Transactions', k.has_sl)) u(r, has)
    where not u.has and (k.has_ft or k.has_sd or k.has_sl) and k.top > 0
  union all
  select k.b, k.d, 'differs', 'Sales Transactions', round(k.sln,2), round(k.ftn + k.nonrev,2) from k where k.has_ft and k.has_sl and abs(k.sln - k.ftn - k.nonrev) > 5
  union all
  select k.b, k.d, 'differs', 'Staff Daily', round(k.sdsp,2), round(k.ftsp,2) from k where k.has_ft and k.has_sd and abs(coalesce(k.sdsp,0) - k.ftsp) > 5
  order by 2 desc, 1;
end $$;
revoke all on function public.upload_health(date,date) from public, anon;
grant execute on function public.upload_health(date,date) to authenticated;
