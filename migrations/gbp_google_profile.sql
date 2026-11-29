-- Google profile on Social (Kate, 29 Nov 2026). Applied.
--
-- gbp_daily: each salon's Google Business Profile numbers a day (from metricool_daily, network gmb) for the masthead Period, plus the same
--   number of days before it for the change arrows. Google reports a day late (Search lands a day after Maps), so the window ends at the
--   last day Search has numbers.
-- gbp_keywords: the words people typed on Google before a salon's listing showed. Google gives these a calendar month at a time, once the
--   month is over, so they are stored by month (gbp_keywords, filled nightly by the gbp-keywords-sync edge function) and the Period picks
--   the months it touches. A value of 0 is Google hiding a small count. A Period inside the running month falls back to the latest month held.
-- Both refuse anyone who is not a signed-in dashboard user, like gbp_report.

create table if not exists public.gbp_keywords (
  branch   text not null,              -- KCA, SAA, AQ, MC, BAH
  month    date not null,              -- first day of the month
  keyword  text not null,
  value    int  not null default 0,    -- 0 = Google hides small counts
  read_at  timestamptz not null default now(),
  primary key (branch, month, keyword)
);
alter table public.gbp_keywords enable row level security;
revoke all on public.gbp_keywords from anon, authenticated;

create or replace function public.gbp_daily(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare eff date; n int; pt date; pf date; out jsonb;
begin
  if not public.is_dashboard_user() then raise exception 'Sign in first'; end if;
  select max(d.date) into eff from metricool_daily d where d.network = 'gmb' and d.metric = 'business_impressions_search';
  eff := least(p_to, coalesce(eff, p_to));
  n := greatest(eff - p_from + 1, 1); pt := p_from - 1; pf := p_from - n;
  select jsonb_build_object(
    'from', p_from, 'to', eff, 'prev_from', pf, 'prev_to', pt,
    'daily', (select coalesce(jsonb_agg(jsonb_build_array(x.br, x.date, x.maps, x.search, x.calls, x.dirs, x.web) order by x.br, x.date), '[]'::jsonb) from (
        select b.gmb_branch br, d.date,
          coalesce(sum(d.value) filter (where d.metric = 'business_impressions_maps'), 0) maps,
          coalesce(sum(d.value) filter (where d.metric = 'business_impressions_search'), 0) search,
          coalesce(sum(d.value) filter (where d.metric = 'call_clicks'), 0) calls,
          coalesce(sum(d.value) filter (where d.metric = 'business_direction_requests'), 0) dirs,
          coalesce(sum(d.value) filter (where d.metric = 'website_clicks'), 0) web
        from metricool_brands b join metricool_daily d on d.brand_id = b.brand_id and d.network = 'gmb'
        where b.gmb_branch is not null and d.date between p_from and eff group by 1, 2) x),
    'prev', (select coalesce(jsonb_agg(jsonb_build_object('branch', x.br, 'maps', x.maps, 'search', x.search, 'calls', x.calls, 'dirs', x.dirs, 'web', x.web)), '[]'::jsonb) from (
        select b.gmb_branch br,
          coalesce(sum(d.value) filter (where d.metric = 'business_impressions_maps'), 0) maps,
          coalesce(sum(d.value) filter (where d.metric = 'business_impressions_search'), 0) search,
          coalesce(sum(d.value) filter (where d.metric = 'call_clicks'), 0) calls,
          coalesce(sum(d.value) filter (where d.metric = 'business_direction_requests'), 0) dirs,
          coalesce(sum(d.value) filter (where d.metric = 'website_clicks'), 0) web
        from metricool_brands b join metricool_daily d on d.brand_id = b.brand_id and d.network = 'gmb'
        where b.gmb_branch is not null and d.date between pf and pt group by 1) x),
    'labels', (select coalesce(jsonb_object_agg(b.gmb_branch, b.label), '{}'::jsonb) from metricool_brands b where b.gmb_branch is not null),
    'sync', (select to_jsonb(s) from sync_health s where s.name = 'metricool-sync')
  ) into out;
  return out;
end $$;
revoke all on function public.gbp_daily(date, date) from public, anon;
grant execute on function public.gbp_daily(date, date) to authenticated;

create or replace function public.gbp_keywords(p_branch text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare m0 date := date_trunc('month', p_from)::date; m1 date := date_trunc('month', p_to)::date; cur date := date_trunc('month', current_date)::date;
        months date[]; fallback boolean := false; out jsonb;
begin
  if not public.is_dashboard_user() then raise exception 'Sign in first'; end if;
  select coalesce(array_agg(distinct k.month order by k.month), '{}') into months from gbp_keywords k where k.branch = p_branch and k.month between m0 and m1 and k.month < cur;
  if coalesce(array_length(months, 1), 0) = 0 then
    fallback := true;
    select coalesce(array_agg(x.m), '{}') into months from (select max(k.month) as m from gbp_keywords k where k.branch = p_branch and k.month < cur) x where x.m is not null;
  end if;
  select jsonb_build_object('months', to_jsonb(months), 'fallback', fallback,
    'rows', (select coalesce(jsonb_agg(jsonb_build_array(r.keyword, r.v) order by r.v desc, r.keyword), '[]'::jsonb) from (
        select k.keyword, sum(k.value)::int v from gbp_keywords k where k.branch = p_branch and k.month = any(months) group by k.keyword) r)) into out;
  return out;
end $$;
revoke all on function public.gbp_keywords(text, date, date) from public, anon;
grant execute on function public.gbp_keywords(text, date, date) to authenticated;
