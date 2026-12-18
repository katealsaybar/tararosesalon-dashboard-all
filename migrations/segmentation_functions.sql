-- Segmentation functions (Kate, 18 Dec 2026). Needs migrations/segmentation_base.sql (the seg_base view) first.
-- STATUS: first version APPLIED to the live database (gvijxenafoowajqktqvd) on 18 Dec 2026 after Kate's yes. PATCH ALSO APPLIED 18 Dec 2026 after Kate's second yes (Kate: always leave out Fratelli and Marasy clients): adds x_closed to seg_base and the 'closed' stage to _seg_rows, seg_overview and seg_run. Read back: 44,825 rows, 3,697 closed, 26,333 can be messaged, none of them at Fratelli or Marasy. Restore is segmentation_ROLLBACK.sql then the first version.
-- (first-version note) Applied 18 Dec 2026 after Kate's yes. Read back: 44,822 rows, five segments as tested; functions granted to authenticated only; cron seg-base-hourly active.
--
-- Who may open it (Kate, 18 Dec 2026: "level ng salon coords"): the salon coordinators' level and up, kb_level() in (2, 3, 5), old numbers (1 staff, 2 coordinators and leadership,
-- 3 executives, 4 accounts, 5 Kate). This is pages.js's lv [2] with Level 3 and 5, which open every page they may: Level 4 (accounts) is not cumulative, so it is not in. The page opens counts only.
-- The client list (names and phones) keeps the Client Book's own rule: dashboard_me().level >= 5, checked inside seg_list().
--
-- seg_access()      { view: boolean }
-- _seg_rows(spec)   internal, nobody can run it: one row per client with the pass / fail of each switch, the standard-rule stage and the numbers the page needs.
-- seg_overview(spec)  the Overview: clients on file, can be messaged, spend, top clients, and the same for each of the five segments.
-- seg_run(spec)     the builder: the narrowing steps, match, left out by each standard rule, can be messaged, by salon, who is in it, what it is worth.
-- seg_list(spec, branch, lim)  Level 5 only: the clients who can be messaged (name, phone, salon, group, last visit, spend), up to 100.
-- seg_refresh()     refreshes seg_base; cron seg-base-hourly at :36.
--
-- spec = { win: 6|12|24, never: 'in'|'out', booked: true|false, on: { <switch>: <value>, ... } }; a switch is on when its key is present.
-- Switches in this first version: segment (array of New, Active, Lapsed, Lost, No visit on file), recency [from, to] months, freq, ctype, tenure (years),
-- spend (AED in the window), ticket (AED), family {mode: had|none, sel: [...]}, branch [codes], email (Yes|No), quiet (days).
-- Read only. Changes no data and no table.

create or replace function public.seg_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('view', coalesce(public.kb_level(), 0) in (2, 3, 5))
$$;
revoke all on function public.seg_access() from public, anon;
grant execute on function public.seg_access() to authenticated;

create or replace function public._seg_rows(p_spec jsonb)
returns table (pid text, branch text, seg text, last_visit date, first_seen date, sp numeric, v int, fam text[], mkt text, has_email boolean, wa_unchecked boolean,
  ps_segment boolean, ps_recency boolean, ps_freq boolean, ps_ctype boolean, ps_tenure boolean, ps_spend boolean, ps_ticket boolean, ps_family boolean,
  ps_branch boolean, ps_email boolean, ps_quiet boolean, m boolean, stage text)
language plpgsql stable security definer set search_path = '' as $$
declare
  o jsonb := case when jsonb_typeof(p_spec -> 'on') = 'object' then p_spec -> 'on' else '{}'::jsonb end;
  win int := case when p_spec ->> 'win' in ('6', '12', '24') then (p_spec ->> 'win')::int else 12 end;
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
  return query
  with b as (
    select s.*, case win when 6 then s.v6 when 24 then s.v24 else s.v12 end as vv,
      case win when 6 then s.s6 when 24 then s.s24 else s.s12 end as spv,
      case win when 6 then s.f6 when 24 then s.f24 else s.f12 end as fv
    from public.seg_base s
  ), c as (
    select b.*,
      (sgc is null or b.seg = any (sgc)) as c_segment,
      (ra is null or rb is null or (b.last_visit is not null and b.last_visit <= (today - make_interval(months => ra::int))::date
                                    and b.last_visit >= (today - make_interval(months => rb::int))::date)) as c_recency,
      (n_freq is null or b.vv >= n_freq) as c_freq,
      (s_ctype is null or (s_ctype = 'New' and b.first_seen > (today - make_interval(months => win))::date)
        or (s_ctype = 'Returning' and b.last_visit is not null and not (b.first_seen > (today - make_interval(months => win))::date))) as c_ctype,
      (n_tenure is null or (b.first_seen is not null and b.first_seen <= (today - make_interval(years => n_tenure::int))::date)) as c_tenure,
      (n_spend is null or b.spv >= n_spend) as c_spend,
      (n_ticket is null or (b.vv > 0 and b.spv / b.vv >= n_ticket)) as c_ticket,
      (f_mode is null or cardinality(f_sel) = 0 or case f_mode when 'had' then b.fv && f_sel when 'none' then not (b.fv && f_sel) else true end) as c_family,
      (br_sel is null or b.codes && br_sel) as c_branch,
      (s_email is null or (s_email = 'Yes' and b.has_email) or (s_email = 'No' and not b.has_email)) as c_email,
      (n_quiet is null or b.last_msg is null or b.last_msg <= (today - n_quiet::int)) as c_quiet
    from b
  )
  select c.pid, c.msg_branch, c.seg, c.last_visit, c.first_seen, c.spv, c.vv::int, c.fv, c.mkt, c.has_email, c.wa_unchecked,
    c.c_segment, c.c_recency, c.c_freq, c.c_ctype, c.c_tenure, c.c_spend, c.c_ticket, c.c_family, c.c_branch, c.c_email, c.c_quiet,
    (c.c_segment and c.c_recency and c.c_freq and c.c_ctype and c.c_tenure and c.c_spend and c.c_ticket and c.c_family and c.c_branch and c.c_email and c.c_quiet) as m,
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
  with r as materialized (select * from public._seg_rows(jsonb_build_object('win', p_spec -> 'win', 'never', p_spec -> 'never', 'booked', p_spec -> 'booked', 'on', '{}'::jsonb)))
  select jsonb_build_object(
    'asof', (select max(built_at) from public.seg_base),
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
      'quiet', count(*) filter (where m)),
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

-- The clients who can be messaged. Level 5 only (the Client Book's own gate), up to 100 rows.
create or replace function public.seg_list(p_spec jsonb, p_branch text default 'all', p_lim int default 25)
returns jsonb language plpgsql stable security definer set search_path = '' set statement_timeout = '30s' as $$
declare res jsonb; lim int := least(greatest(coalesce(p_lim, 25), 1), 100);
begin
  if coalesce((select m.level from public.dashboard_me() m limit 1), 0) < 5 then return jsonb_build_object('denied', true); end if;
  with r as materialized (select * from public._seg_rows(p_spec) x where x.m and x.stage = 'ok' and (coalesce(p_branch, 'all') = 'all' or x.branch = p_branch)),
  pg as (select r.*, row_number() over (order by r.last_visit desc nulls last, r.pid) rn from r)
  select jsonb_build_object('total', (select count(*) from r), 'rows', coalesce(jsonb_agg(jsonb_build_object(
      'name', coalesce(nullif(trim(b.name_txt), ''), 'No name'), 'phone', b.mobile, 'branch', pg.branch, 'group', pg.seg,
      'last', pg.last_visit, 'spend', round(pg.sp), 'fam', pg.fam) order by pg.rn), '[]'::jsonb))
  into res
  from pg
  join lateral (select b2.name_txt, b2.mobile from public.client_book_base b2 where b2.phorest_id = pg.pid and b2.branch <> 'BAH'
                order by b2.last_visit desc nulls last limit 1) b on true
  where pg.rn <= lim;
  return res;
end $$;
revoke all on function public.seg_list(jsonb, text, int) from public, anon;
grant execute on function public.seg_list(jsonb, text, int) to authenticated;

create or replace function public.seg_refresh()
returns void language plpgsql security definer set search_path = '' set statement_timeout = '300s' as $$
begin
  refresh materialized view concurrently public.seg_base;
end $$;
revoke all on function public.seg_refresh() from public, anon, authenticated;

-- hourly, three minutes after client_book_base (:33). Replaces the job if it is already there.
do $$ begin
  if exists (select 1 from cron.job where jobname = 'seg-base-hourly') then perform cron.unschedule('seg-base-hourly'); end if;
  perform cron.schedule('seg-base-hourly', '36 * * * *', 'select public.seg_refresh()');
end $$;
