-- Segmentation, second version (Kate, 26 Dec 2026): seven more switches (specific service, recent service, stylist, birthday month, loyalty points, complaint,
-- STATUS: APPLIED to the live database (gvijxenafoowajqktqvd) on 26 Dec 2026 on Kate's OK ("All 7 ready"). The 6, 12 and 24 month numbers were checked row by row against the old functions.
-- booked after a blast) and more windows (6 weeks, 3, 6, 12, 24 months, custom from and to). Needs segmentation_base.sql and segmentation_functions.sql.
-- seg_base is not changed. Restore: segmentation_v2_ROLLBACK.sql.
-- one row per client visit day: what any window and the service switches count from
create materialized view public.seg_days as
with items as materialized (select i.*, public.stl_item_kind(i.item) as kd from public.item_classes((select array_agg(distinct coalesce(item, '')) from public.sales_transaction_lines)) i)
select l.client_id as pid, l.date as d, coalesce(sum(l.total), 0) as spend,
  array_remove(array_agg(distinct case i.family when 'colour' then 'Colour' when 'treat' then 'Treatments' when 'keratin' then 'Treatments' when 'cut' then 'Cut'
    when 'nails' then 'Nails' when 'beauty' then 'Beauty' when 'retail' then 'Retail' when 'extensions' then 'Extensions' end), null) as fams,
  array_agg(distinct lower(btrim(coalesce(l.item, '')))) as items,
  array_remove(array_agg(distinct case when l.employee_name ilike 'business%' then null else nullif(btrim(regexp_replace(l.employee_name, '( xx| \.)$', '')), '') end), null) as staff
from public.sales_transaction_lines l
join items i on i.item = coalesce(l.item, '')
where l.client_id is not null and l.branch <> 'BAH' and i.kd not in ('non_sale', 'voucher') and i.item !~* 'refund'
group by l.client_id, l.date;
create unique index seg_days_k on public.seg_days (pid, d);
create index seg_days_d on public.seg_days (d);
revoke all on public.seg_days from public, anon, authenticated;

-- one row per client: stylist, birthday month, loyalty points, complaint, booked after a blast
create materialized view public.seg_extra as
with cb as (
  select distinct on (b.phorest_id) b.phorest_id as pid, right(regexp_replace(coalesce(b.mobile_norm, ''), '\D', '', 'g'), 9) as p9
  from public.client_book_base b where not b.archived and b.branch <> 'BAH'
  order by b.phorest_id, b.last_visit desc nulls last
),
bd as (select phorest_id as pid, max(extract(month from date_of_birth))::int as bmonth from public.phorest_client_profile where date_of_birth is not null group by 1),
lp as (select phorest_id as pid, max(points)::numeric as points from public.phorest_client_loyalty group by 1),
cm as (select distinct phorest_id as pid from public.client_complaints where is_complaint and duplicate_of is null and phorest_id is not null),
st as (
  select distinct on (x.pid) x.pid, x.name
  from (select s.pid, u.name, count(*) as n, max(s.d) as last_d from public.seg_days s cross join lateral unnest(s.staff) u(name)
        where s.d > ((now() at time zone 'Asia/Dubai')::date - interval '24 months') group by s.pid, u.name) x
  order by x.pid, x.n desc, x.last_d desc, x.name
),
sent as (
  select p9, min(at) as first_at from (
    select right(regexp_replace(j.phone, '\D', '', 'g'), 9) as p9, j.sent_at as at from public.nov_send_jobs j where not j.dry and not j.is_test and j.status = 'sent' and coalesce(j.delivery, '') <> 'failed'
    union all select right(regexp_replace(j.phone, '\D', '', 'g'), 9), j.sent_at from public.dec_send_jobs j where not j.dry and not j.is_test and j.status = 'sent' and coalesce(j.delivery, '') <> 'failed'
    union all select right(regexp_replace(j.phone, '\D', '', 'g'), 9), j.sent_at from public.lost_send_jobs j where not j.is_test and j.status = 'sent'
  ) q where length(p9) = 9 and at is not null group by p9
),
bb as (
  select cb.pid,
    (exists (select 1 from public.phorest_appointments a where a.client_id = cb.pid and a.booked_at > sent.first_at)
     or exists (select 1 from public.seg_days s where s.pid = cb.pid and s.d > (sent.first_at at time zone 'Asia/Dubai')::date)) as booked
  from cb join sent on sent.p9 = cb.p9
)
select cb.pid, st.name as stylist, bd.bmonth, coalesce(lp.points, 0) as points, (cm.pid is not null) as complaint, bb.booked as blast_booked
from cb left join st on st.pid = cb.pid left join bd on bd.pid = cb.pid left join lp on lp.pid = cb.pid left join cm on cm.pid = cb.pid left join bb on bb.pid = cb.pid;
create unique index seg_extra_k on public.seg_extra (pid);
revoke all on public.seg_extra from public, anon, authenticated;

drop function public._seg_rows(jsonb);
create or replace function public._seg_rows(p_spec jsonb)
returns table (pid text, branch text, seg text, last_visit date, first_seen date, sp numeric, v int, fam text[], mkt text, has_email boolean, wa_unchecked boolean,
  ps_segment boolean, ps_recency boolean, ps_freq boolean, ps_ctype boolean, ps_tenure boolean, ps_spend boolean, ps_ticket boolean, ps_family boolean,
  ps_branch boolean, ps_email boolean, ps_quiet boolean, ps_service boolean, ps_recent boolean, ps_stylist boolean, ps_birthday boolean, ps_loyalty boolean, ps_complaint boolean, ps_blastbk boolean, m boolean, stage text)
language plpgsql stable security definer set search_path = '' as $$
declare
  o jsonb := case when jsonb_typeof(p_spec -> 'on') = 'object' then p_spec -> 'on' else '{}'::jsonb end;
  win text := coalesce(p_spec ->> 'win', '12');
  c_from date := case when p_spec ->> 'from' ~ '^20\d\d-\d\d-\d\d$' then (p_spec ->> 'from')::date end;
  c_to date := case when p_spec ->> 'to' ~ '^20\d\d-\d\d-\d\d$' then (p_spec ->> 'to')::date end;
  w_from date;   -- the window is after w_from, up to and including w_to
  w_to date;
  s_svc text := case when jsonb_typeof(o -> 'service') = 'string' then nullif(lower(btrim(o ->> 'service')), '') end;
  rc_sel text[] := case when jsonb_typeof(o -> 'recent' -> 'sel') = 'array' then array(select jsonb_array_elements_text(o -> 'recent' -> 'sel')) end;
  rc_days numeric := case when jsonb_typeof(o -> 'recent' -> 'days') = 'number' then (o -> 'recent' ->> 'days')::numeric end;
  st_sel text[] := case when jsonb_typeof(o -> 'stylist') = 'array' then array(select jsonb_array_elements_text(o -> 'stylist')) end;
  bm_sel int[] := case when jsonb_typeof(o -> 'birthday') = 'array' then array(
      select array_position(array['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], x) from jsonb_array_elements_text(o -> 'birthday') x) end;
  n_loy numeric := case when jsonb_typeof(o -> 'loyalty') = 'number' then (o ->> 'loyalty')::numeric end;
  s_cmp text := case when jsonb_typeof(o -> 'complaint') = 'string' then o ->> 'complaint' end;
  s_bb text := case when jsonb_typeof(o -> 'blastbk') = 'string' then o ->> 'blastbk' end;
  never_out boolean := coalesce(p_spec ->> 'never', 'in') = 'out';
  booked_out boolean := coalesce(p_spec ->> 'booked', 'true') <> 'false';
  today date := (now() at time zone 'Asia/Dubai')::date;
  sgc text[] := case when jsonb_typeof(o -> 'segment') = 'array' then array(
      select case x when 'New' then 'new' when 'Active' then 'active' when 'Lapsed' then 'lapsed' when 'Lost' then 'lost' when 'No visit on file' then 'none' end
      from jsonb_array_elements_text(o -> 'segment') x) end;
  ra numeric := case when jsonb_typeof(o -> 'recency') = 'array' and jsonb_typeof(o -> 'recency' -> 0) = 'number' then (o -> 'recency' ->> 0)::numeric end;
  rb numeric := case when jsonb_typeof(o -> 'recency') = 'array' and jsonb_typeof(o -> 'recency' -> 1) = 'number' then (o -> 'recency' ->> 1)::numeric end;
  n_freq numeric := case when jsonb_typeof(o -> 'freq') = 'number' then (o ->> 'freq')::numeric end;
  s_ctype text := case when jsonb_typeof(o -> 'ctype') = 'string' then o ->> 'ctype' end;
  n_tenure numeric := case when jsonb_typeof(o -> 'tenure') = 'number' then (o ->> 'tenure')::numeric end;
  n_spend numeric := case when jsonb_typeof(o -> 'spend') = 'number' then (o ->> 'spend')::numeric end;
  n_ticket numeric := case when jsonb_typeof(o -> 'ticket') = 'number' then (o ->> 'ticket')::numeric end;
  f_mode text := case when jsonb_typeof(o -> 'family') = 'object' then o -> 'family' ->> 'mode' end;
  f_sel text[] := case when jsonb_typeof(o -> 'family' -> 'sel') = 'array' then array(select jsonb_array_elements_text(o -> 'family' -> 'sel')) else '{}'::text[] end;
  br_sel text[] := case when jsonb_typeof(o -> 'branch') = 'array' then array(select jsonb_array_elements_text(o -> 'branch')) end;
  s_email text := case when jsonb_typeof(o -> 'email') = 'string' then o ->> 'email' end;
  n_quiet numeric := case when jsonb_typeof(o -> 'quiet') = 'number' then (o ->> 'quiet')::numeric end;
begin
  if win = 'custom' and c_from is not null and c_to is not null and c_from <= c_to then
    w_from := c_from - 1; w_to := c_to;
  else
    w_to := today;
    w_from := case win when '6w' then today - 42 when '3' then (today - interval '3 months')::date when '6' then (today - interval '6 months')::date
      when '24' then (today - interval '24 months')::date else (today - interval '12 months')::date end;
  end if;
  return query
  with wd as (
    select d.pid, count(*)::int as vv, sum(d.spend) as spv,
      array_remove(array[case when bool_or('Beauty' = any (d.fams)) then 'Beauty' end, case when bool_or('Colour' = any (d.fams)) then 'Colour' end,
        case when bool_or('Cut' = any (d.fams)) then 'Cut' end, case when bool_or('Extensions' = any (d.fams)) then 'Extensions' end,
        case when bool_or('Nails' = any (d.fams)) then 'Nails' end, case when bool_or('Retail' = any (d.fams)) then 'Retail' end,
        case when bool_or('Treatments' = any (d.fams)) then 'Treatments' end], null) as fv
    from public.seg_days d where d.d > w_from and d.d <= w_to group by d.pid
  ), sv as (
    select distinct d.pid from public.seg_days d where s_svc is not null and d.d > w_from and d.d <= w_to
      and exists (select 1 from unnest(d.items) it where position(s_svc in it) > 0)
  ), rc as (
    select distinct d.pid from public.seg_days d where rc_days is not null and d.d > today - rc_days::int and d.fams && rc_sel
  ), b as (
    select s.*, coalesce(wd.vv, 0) as vv, coalesce(wd.spv, 0) as spv, coalesce(wd.fv, '{}'::text[]) as fv,
      (sv.pid is not null) as has_svc, (rc.pid is not null) as has_recent,
      e.stylist, e.bmonth, coalesce(e.points, 0) as points, coalesce(e.complaint, false) as complaint, e.blast_booked
    from public.seg_base s
    left join wd on wd.pid = s.pid left join sv on sv.pid = s.pid left join rc on rc.pid = s.pid left join public.seg_extra e on e.pid = s.pid
  ), c as (
    select b.*,
      (sgc is null or b.seg = any (sgc)) as c_segment,
      (ra is null or rb is null or (b.last_visit is not null and b.last_visit <= (today - make_interval(months => ra::int))::date
                                    and b.last_visit >= (today - make_interval(months => rb::int))::date)) as c_recency,
      (n_freq is null or b.vv >= n_freq) as c_freq,
      (s_ctype is null or (s_ctype = 'New' and b.first_seen > w_from and b.first_seen <= w_to)
        or (s_ctype = 'Returning' and b.last_visit is not null and not coalesce(b.first_seen > w_from and b.first_seen <= w_to, false))) as c_ctype,
      (n_tenure is null or (b.first_seen is not null and b.first_seen <= (today - make_interval(years => n_tenure::int))::date)) as c_tenure,
      (n_spend is null or b.spv >= n_spend) as c_spend,
      (n_ticket is null or (b.vv > 0 and b.spv / b.vv >= n_ticket)) as c_ticket,
      (f_mode is null or cardinality(f_sel) = 0 or case f_mode when 'had' then b.fv && f_sel when 'none' then not (b.fv && f_sel) else true end) as c_family,
      (br_sel is null or b.codes && br_sel) as c_branch,
      (s_email is null or (s_email = 'Yes' and b.has_email) or (s_email = 'No' and not b.has_email)) as c_email,
      (n_quiet is null or b.last_msg is null or b.last_msg <= (today - n_quiet::int)) as c_quiet,
      (s_svc is null or b.has_svc) as c_service,
      (rc_days is null or coalesce(cardinality(rc_sel), 0) = 0 or b.has_recent) as c_recent,
      (st_sel is null or coalesce(b.stylist = any (st_sel), false)) as c_stylist,
      (bm_sel is null or coalesce(b.bmonth = any (bm_sel), false)) as c_birthday,
      (n_loy is null or b.points >= n_loy) as c_loyalty,
      (s_cmp is null or (s_cmp = 'Has had one' and b.complaint) or (s_cmp = 'Never' and not b.complaint)) as c_complaint,
      (s_bb is null or (s_bb = 'Booked' and b.blast_booked is true) or (s_bb = 'Did not book' and b.blast_booked is false)) as c_blastbk
    from b
  )
  select c.pid, c.msg_branch, c.seg, c.last_visit, c.first_seen, c.spv, c.vv::int, c.fv, c.mkt, c.has_email, c.wa_unchecked,
    c.c_segment, c.c_recency, c.c_freq, c.c_ctype, c.c_tenure, c.c_spend, c.c_ticket, c.c_family, c.c_branch, c.c_email, c.c_quiet, c.c_service, c.c_recent, c.c_stylist, c.c_birthday, c.c_loyalty, c.c_complaint, c.c_blastbk,
    (c.c_segment and c.c_recency and c.c_freq and c.c_ctype and c.c_tenure and c.c_spend and c.c_ticket and c.c_family and c.c_branch and c.c_email and c.c_quiet
      and c.c_service and c.c_recent and c.c_stylist and c.c_birthday and c.c_loyalty and c.c_complaint and c.c_blastbk) as m,
    case when c.x_closed then 'closed' when c.x_mobile then 'mobile' when c.x_wa then 'wa' when c.x_optout then 'optout' when c.x_sayno then 'sayno' when c.x_meta then 'meta'
         when c.x_dup then 'dup' when booked_out and c.x_booked then 'booked' when never_out and c.mkt = 'Never answered' then 'never' else 'ok' end
  from c;
end $$;
revoke all on function public._seg_rows(jsonb) from public, anon, authenticated;

create or replace function public.seg_overview(p_spec jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' set statement_timeout = '30s' as $$
declare res jsonb;
begin
  if coalesce(public.kb_level(), 0) not in (2, 3, 5) then return jsonb_build_object('denied', true); end if;
  with r as materialized (select * from public._seg_rows(jsonb_build_object('win', p_spec -> 'win', 'from', p_spec -> 'from', 'to', p_spec -> 'to', 'never', p_spec -> 'never', 'booked', p_spec -> 'booked', 'on', '{}'::jsonb)))
  select jsonb_build_object(
    'asof', (select max(built_at) from public.seg_base),
    'stylists', (select coalesce(jsonb_agg(t.stylist order by t.stylist), '[]'::jsonb) from (select e.stylist from public.seg_extra e where e.stylist is not null group by e.stylist having count(*) >= 20) t),
    'pulled', jsonb_build_object('birthday', (select max(pulled_at) from public.phorest_client_profile), 'loyalty', (select max(pulled_at) from public.phorest_client_loyalty)),
    'base', count(*), 'can', count(*) filter (where r.stage = 'ok'), 'wa_unchecked', count(*) filter (where r.stage = 'ok' and r.wa_unchecked),
    'spend', coalesce(sum(r.sp), 0), 'top', count(*) filter (where r.sp >= 4000), 'top_can', count(*) filter (where r.sp >= 4000 and r.stage = 'ok'),
    'segs', (select jsonb_agg(jsonb_build_object('seg', g.seg, 'n', g.n, 'can', g.can, 'spend', g.spend, 'top', g.top) order by g.o)
             from (select x.seg, count(*) n, count(*) filter (where x.stage = 'ok') can, coalesce(sum(x.sp), 0) spend, count(*) filter (where x.sp >= 4000) top,
                     case x.seg when 'new' then 1 when 'active' then 2 when 'lapsed' then 3 when 'lost' then 4 else 5 end o
                   from r x group by x.seg) g),
    'out', jsonb_build_object('closed', count(*) filter (where r.stage = 'closed'), 'mobile', count(*) filter (where r.stage = 'mobile'), 'wa', count(*) filter (where r.stage = 'wa'), 'optout', count(*) filter (where r.stage = 'optout'),
      'sayno', count(*) filter (where r.stage = 'sayno'), 'meta', count(*) filter (where r.stage = 'meta'), 'dup', count(*) filter (where r.stage = 'dup'),
      'booked', count(*) filter (where r.stage = 'booked'), 'never', count(*) filter (where r.stage = 'never'))
  ) into res from r;
  return res;
end $$;
revoke all on function public.seg_overview(jsonb) from public, anon;
grant execute on function public.seg_overview(jsonb) to authenticated;

create or replace function public.seg_run(p_spec jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' set statement_timeout = '30s' as $$
declare res jsonb;
begin
  if coalesce(public.kb_level(), 0) not in (2, 3, 5) then return jsonb_build_object('denied', true); end if;
  with r as materialized (select * from public._seg_rows(p_spec)),
  cn as (select * from r where r.m and r.stage = 'ok')
  select jsonb_build_object(
    'asof', (select max(built_at) from public.seg_base),
    'steps', jsonb_build_object(
      'base', count(*),
      'segment', count(*) filter (where ps_segment),
      'recency', count(*) filter (where ps_segment and ps_recency),
      'freq', count(*) filter (where ps_segment and ps_recency and ps_freq),
      'ctype', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype),
      'tenure', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure),
      'spend', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure and ps_spend),
      'ticket', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure and ps_spend and ps_ticket),
      'family', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure and ps_spend and ps_ticket and ps_family),
      'branch', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure and ps_spend and ps_ticket and ps_family and ps_branch),
      'email', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure and ps_spend and ps_ticket and ps_family and ps_branch and ps_email),
      'quiet', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure and ps_spend and ps_ticket and ps_family and ps_branch and ps_email and ps_quiet),
      'service', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure and ps_spend and ps_ticket and ps_family and ps_branch and ps_email and ps_quiet and ps_service),
      'recent', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure and ps_spend and ps_ticket and ps_family and ps_branch and ps_email and ps_quiet and ps_service and ps_recent),
      'stylist', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure and ps_spend and ps_ticket and ps_family and ps_branch and ps_email and ps_quiet and ps_service and ps_recent and ps_stylist),
      'birthday', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure and ps_spend and ps_ticket and ps_family and ps_branch and ps_email and ps_quiet and ps_service and ps_recent and ps_stylist and ps_birthday),
      'loyalty', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure and ps_spend and ps_ticket and ps_family and ps_branch and ps_email and ps_quiet and ps_service and ps_recent and ps_stylist and ps_birthday and ps_loyalty),
      'complaint', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure and ps_spend and ps_ticket and ps_family and ps_branch and ps_email and ps_quiet and ps_service and ps_recent and ps_stylist and ps_birthday and ps_loyalty and ps_complaint),
      'blastbk', count(*) filter (where ps_segment and ps_recency and ps_freq and ps_ctype and ps_tenure and ps_spend and ps_ticket and ps_family and ps_branch and ps_email and ps_quiet and ps_service and ps_recent and ps_stylist and ps_birthday and ps_loyalty and ps_complaint and ps_blastbk)),
    'match', count(*) filter (where m),
    'out', jsonb_build_object('closed', count(*) filter (where m and stage = 'closed'), 'mobile', count(*) filter (where m and stage = 'mobile'), 'wa', count(*) filter (where m and stage = 'wa'),
      'optout', count(*) filter (where m and stage = 'optout'), 'sayno', count(*) filter (where m and stage = 'sayno'), 'meta', count(*) filter (where m and stage = 'meta'),
      'dup', count(*) filter (where m and stage = 'dup'), 'booked', count(*) filter (where m and stage = 'booked'), 'never', count(*) filter (where m and stage = 'never')),
    'can', (select count(*) from cn),
    'wa_unchecked', (select count(*) from cn where cn.wa_unchecked),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('b', t.b, 'clients', t.clients, 'match', t.match, 'can', t.can) order by t.b), '[]'::jsonb)
             from (select x.branch as b, count(*) clients, count(*) filter (where x.m) match, count(*) filter (where x.m and x.stage = 'ok') can from r x group by x.branch) t),
    'who', jsonb_build_object(
      'seg', (select coalesce(jsonb_object_agg(g.seg, g.n), '{}'::jsonb) from (select cn.seg, count(*) n from cn group by cn.seg) g),
      'last', (select jsonb_build_array(
          count(*) filter (where cn.last_visit > today_ - interval '3 months'),
          count(*) filter (where cn.last_visit <= today_ - interval '3 months' and cn.last_visit > today_ - interval '6 months'),
          count(*) filter (where cn.last_visit <= today_ - interval '6 months' and cn.last_visit > today_ - interval '12 months'),
          count(*) filter (where cn.last_visit <= today_ - interval '12 months' and cn.last_visit > today_ - interval '24 months'),
          count(*) filter (where cn.last_visit <= today_ - interval '24 months'),
          count(*) filter (where cn.last_visit is null))
        from cn cross join (select (now() at time zone 'Asia/Dubai')::date as today_) d0),
      'spend', (select jsonb_build_array(count(*) filter (where cn.sp < 500), count(*) filter (where cn.sp >= 500 and cn.sp < 1500),
          count(*) filter (where cn.sp >= 1500 and cn.sp < 4000), count(*) filter (where cn.sp >= 4000)) from cn),
      'mkt', (select coalesce(jsonb_object_agg(g.mkt, g.n), '{}'::jsonb) from (select cn.mkt, count(*) n from cn group by cn.mkt) g),
      'fam', (select coalesce(jsonb_object_agg(g.f, g.n), '{}'::jsonb) from (select f, count(*) n from cn, unnest(cn.fam) f group by f) g)),
    'worth', jsonb_build_object('spend', (select coalesce(sum(sp), 0) from cn), 'top', (select count(*) from cn where cn.sp >= 4000))
  ) into res from r;
  return res;
end $$;
revoke all on function public.seg_run(jsonb) from public, anon;
grant execute on function public.seg_run(jsonb) to authenticated;

create or replace function public.seg_refresh()
returns void language plpgsql security definer set search_path = '' set statement_timeout = '300s' as $$
begin
  refresh materialized view concurrently public.seg_base;
  refresh materialized view concurrently public.seg_days;
  refresh materialized view concurrently public.seg_extra;
end $$;
revoke all on function public.seg_refresh() from public, anon, authenticated;
