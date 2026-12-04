-- Hair Rhythm Blasts, Weekly send (Kate, 4 Dec 2026): who is due each Monday, computed in the database.
-- The first Monday is the real recount (the same rules and the same numbers as hr_blast_refresh() in hair_rhythm_recount.sql).
-- Later Mondays are a PROJECTION from visits up to today: a colour visit that has not happened yet cannot enter the ladder, a booking that has not been made yet cannot leave it.
-- Run by hand (service role): select public.hr_blast_weekly_refresh();   Nothing schedules it and nothing sends.
--   hr_blast_weekly         one row per client per Monday per step (s1, s2, s3, one = first message of the other six, fu = the 3 weekly follow-ups)
--   hr_blast_weekly_left    one row per client who was due that Monday and is left out, with the FIRST reason that applies (same order and keys as hr_blast_leftout)
--   hr_blast_weekly_meta    which Mondays were planned and which were skipped (holiday break: nobody is in to answer replies)
--   hr_blast_weekly_get()   the table on the Weekly send tab: counts per Monday. No names, no phone numbers.
--   hr_blast_weekly_clients()  the list window behind a number: names, salon, last visit and spend only. No phone number ever leaves the database.
-- The ladder (Kate, 2 to 4 Dec 2026):
--   Colour clients: three messages, day 28, 56 and 84 after her colour visit, 28 days apart, only while she has not booked. A message goes out on the Monday her step changes.
--   Junior regulars (j1): one message, then Blast 2.   Everyone else (sm1, b1, b2, a2, a1): one message, then 3 more, one a week after the first, then quiet.
--   A skipped Monday pushes everyone due to the next Monday that sends; the follow-up weeks count send Mondays, not calendar weeks.
--   A client who leaves a step to another message on the same Monday is sent the new step only.
-- Same people and guards as the page: old Levels 3 and 5, or a person opened for Campaign Blasts, read (blast_plan_guard_read).

create table if not exists public.hr_blast_weekly (
  wk date not null, step text not null, msg text, k text not null, client text, branch text, last_visit date, spend numeric,
  primary key (wk, step, k)
);
create table if not exists public.hr_blast_weekly_left (
  wk date not null, k text not null, reason text not null, msg text, grp text, client text, branch text, last_visit date, spend numeric,
  primary key (wk, k)
);
create table if not exists public.hr_blast_weekly_meta (id int primary key, at timestamptz not null, asof date not null, weeks jsonb not null);
alter table public.hr_blast_weekly      enable row level security;
alter table public.hr_blast_weekly_left enable row level security;
alter table public.hr_blast_weekly_meta enable row level security;
revoke all on public.hr_blast_weekly, public.hr_blast_weekly_left, public.hr_blast_weekly_meta from anon, authenticated;

create or replace function public.hr_blast_weekly_refresh(
  p_start date default null,
  p_weeks int default 5,
  p_skips jsonb default '[["2026-12-24","2027-01-01","Holiday break"]]'::jsonb
) returns jsonb
language plpgsql security definer set search_path to 'public' set statement_timeout to '170s' as $$
declare
  asof    date := (now() at time zone 'Asia/Dubai')::date;
  y0      date := date_trunc('year', (now() at time zone 'Asia/Dubai')::date)::date;
  m12     date := ((now() at time zone 'Asia/Dubai')::date - interval '12 months')::date;
  nowt    timestamptz := now();
  first_m date;
  res     jsonb;
begin
  first_m := coalesce(p_start, asof + ((8 - extract(isodow from asof)::int) % 7));

  -- the Mondays: planned, and which ones send
  create temp table hw_wk on commit drop as
  select (first_m + 7 * g.i)::date as m,
         (select r ->> 2 from jsonb_array_elements(p_skips) r where (first_m + 7 * g.i)::date between (r ->> 0)::date and (r ->> 1)::date limit 1) as skip
  from generate_series(0, greatest(p_weeks, 1) - 1) g(i);
  -- the Mondays that send. The first one is counted as of today, so it is exactly the real recount (a count is repeated on the day anyway).
  create temp table hw_snd on commit drop as
  select s.idx, s.m, s.p, (case when s.idx = 1 then asof else s.m end) as ev
  from (select row_number() over (order by m) as idx, m, lag(m) over (order by m) as p from hw_wk where skip is null) s;

  -- the items, flagged (same flags as hr_blast_refresh)
  create temp table hw_itf on commit drop as
  select c.item,
    (c.kind = 'service') as svc,
    (c.family in ('colour', 'cut', 'extensions', 'treat', 'keratin', 'consult')) as hair,
    (c.family = 'colour') as colour_any,
    (lower(c.item) ~ '(foil|balayage|bleach|blonde me detox|blonde package|r-(2|two) w)' or c.category in ('BALAYAGE', 'BLEACHING', 'HIGHLIGHTS')) as light,
    (c.family = 'colour' and c.category in ('COLOURING', 'TONING')) as colour0,
    (lower(c.item) ~ '(hair extension|ext\. removal|extension removal|rings ext|bonds ext|weft ext|tape ext|tape-?in|nano|beaded|fusion)' and lower(c.item) !~ '(nail|lash)') as ext,
    (lower(c.item) ~ '(straighten|frizz[- ]free|keratin|smoothing)' and c.family not in ('nails', 'beauty')) as smooth,
    (c.family = 'cut' and lower(c.item) ~ 'blow ?dry|blowdry') as blow,
    (c.family = 'treat' and lower(c.item) ~ '(treatment|trt|olaplex|rebalance|malibu|r-two|r-2)' and lower(c.item) !~ '(callus|paraffin|nail|foot|facial|massage|frizz|straight)') as treat,
    (c.family = 'beauty' and c.category = 'FACIALS') as facial,
    (c.family = 'nails') as nail
  from public.item_classes((select array_agg(distinct coalesce(l.item, '')) from sales_transaction_lines l where l.branch in ('SAA', 'KCA', 'MC', 'AQ'))) c;

  create temp table hw_ln on commit drop as
  select public.stl_key_fold(l.client_name) as k, l.client_name as cn, l.date as d, l.branch as br, l.employee_name as emp, l.net,
         f.hair, f.colour_any, f.light, f.colour0, f.ext, f.smooth, f.blow, f.treat, f.facial, f.nail
  from sales_transaction_lines l join hw_itf f on f.item = coalesce(l.item, '')
  where l.branch in ('SAA', 'KCA', 'MC', 'AQ') and l.date >= m12 and l.date < asof and f.svc
    and coalesce(trim(l.client_name), '') <> '' and l.client_name !~* '^\s*walk[\s-]*in\M' and l.client_name !~* '\mstaff\M';

  create temp table hw_hist on commit drop as
  select public.stl_key_fold(l.client_name) as k, min(l.date) as first_d, coalesce(bool_or(f.smooth), false) as smooth_ever
  from sales_transaction_lines l join hw_itf f on f.item = coalesce(l.item, '')
  where l.branch in ('SAA', 'KCA', 'MC', 'AQ') and l.date < asof and f.svc
    and coalesce(trim(l.client_name), '') <> '' and l.client_name !~* '^\s*walk[\s-]*in\M' and l.client_name !~* '\mstaff\M'
  group by 1;

  create temp table hw_jr on commit drop as
  select distinct lower(x) as nm from public.perf_staff p, unnest(array_append(coalesce(p.ledger_names, '{}'::text[]), p.phorest_name)) x
  where p.active and p.level in ('Junior Stylist', 'Blow-Dry Specialist') and x is not null;

  create temp table hw_cl on commit drop as
  with base as (
    select l.k, (array_agg(l.cn order by length(l.cn), l.cn))[1] as cn, max(l.d) as last_visit, (array_agg(l.br order by l.d desc))[1] as branch,
      coalesce(sum(l.net) filter (where l.d >= y0), 0) as spend_y,
      max(l.d) filter (where l.colour0 and not l.light) as colour_last,
      max(l.d) filter (where l.colour_any) as colour_any_last,
      max(l.d) filter (where l.light) as light_last, max(l.d) filter (where l.ext) as ext_last, max(l.d) filter (where l.hair) as hair_last,
      count(distinct l.d) filter (where l.blow) as blow_days,
      coalesce(bool_or(l.treat), false) as has_treat, coalesce(bool_or(l.facial), false) as has_facial, coalesce(bool_or(l.nail), false) as has_nail
    from hw_ln l group by l.k
  ), jl as (
    select b.k, bool_or(lower(l.emp) in (select nm from hw_jr)) as j_last from base b join hw_ln l on l.k = b.k and l.d = b.last_visit group by b.k
  ), tp as (
    select distinct on (x.k) x.k, x.emp from (select l.k, l.emp, count(distinct l.d) as n, max(l.d) as md from hw_ln l where l.hair and coalesce(l.emp, '') <> '' group by l.k, l.emp) x
    order by x.k, x.n desc, x.md desc, x.emp
  )
  select b.*, coalesce(jl.j_last, false) as j_last, coalesce(lower(tp.emp) in (select nm from hw_jr), false) as j_top, h.first_d, coalesce(h.smooth_ever, false) as smooth_ever
  from base b left join jl on jl.k = b.k left join tp on tp.k = b.k left join hw_hist h on h.k = b.k;

  -- every client, on every sending Monday: her group as of that day (first that fits: J1, J2, C, S, B1, B2, A2, A1) and whether she is due
  create temp table hw_gd on commit drop as
  select * from (
    select g.idx, g.m, g.p, g.ev, g.k, g.cn, g.branch, g.last_visit, g.spend_y, g.colour_last, g.first_d, g.light_last, g.ext_last, g.grp,
      (case
        when g.grp in ('J1', 'J2') then (case when g.colour_last is not null then g.colour_last between g.ev - 120 and g.ev - 28 else g.last_visit between (g.ev - interval '6 months')::date and g.ev - 28 end)
        when g.grp = 'C' then g.colour_last between g.ev - 120 and g.ev - 28
        when g.grp = 'S' then true
        else g.last_visit between (g.ev - interval '6 months')::date and g.ev - 28 end) as is_due,
      (case when g.grp in ('J1', 'J2') then 'j1' when g.grp = 'C' then (case when g.ev - g.colour_last <= 55 then 's1' when g.ev - g.colour_last <= 83 then 's2' else 's3' end)
        when g.grp = 'S' then 'sm1' when g.grp = 'B1' then 'b1' when g.grp = 'B2' then 'b2' when g.grp = 'A2' then 'a2' when g.grp = 'A1' then 'a1' end) as msg,
      (case when g.grp = 'J1' then 1 when g.grp = 'J2' then 2 when g.grp = 'C' then 3 when g.grp = 'S' then 4 when g.grp = 'B1' then 5 when g.grp = 'B2' then 6 when g.grp = 'A2' then 7 else 8 end) as pri
    from (select s.idx, s.m, s.p, s.ev, c.k, c.cn, c.branch, c.last_visit, c.spend_y, c.colour_last, c.first_d, c.light_last, c.ext_last, (case
        when c.j_last then 'J1' when c.j_top then 'J2'
        when c.colour_last is not null and c.colour_last >= s.ev - 120 then 'C'
        when c.smooth_ever and c.hair_last between s.ev - 365 and s.ev - 121 then 'S'
        when c.colour_any_last is not null or c.colour_last is not null then null
        when c.blow_days >= 2 then 'B1' when c.has_treat then 'B2'
        when c.has_facial and c.blow_days = 0 then 'A2' when c.has_nail and c.blow_days = 0 then 'A1' end) as grp
      from hw_snd s cross join hw_cl c) g) z
  where z.grp is not null and z.is_due;

  -- she gets a message on a Monday when it is the first Monday she is due (everyone), or when her colour step moved on since the Monday before (colour clients only)
  create temp table hw_ge on commit drop as
  select cur.* from hw_gd cur left join hw_gd prv on prv.k = cur.k and prv.m = cur.p
  where not exists (select 1 from hw_gd o where o.k = cur.k and o.idx < cur.idx)
     or (cur.msg in ('s1', 's2', 's3') and prv.k is not null and prv.msg is distinct from cur.msg);

  create temp table hw_bk on commit drop as select e.k, e.idx, min(e.pri) as pri, max(e.last_visit) as lv from hw_ge e group by e.k, e.idx;

  -- phones (valid numbers only; used inside the database, never shown)
  create temp table hw_phall on commit drop as
  select public.stl_key_fold(c.client_key) as k, btrim(x) as phone from client_contacts c, unnest(string_to_array(c.mobile, ' / ')) x
  where coalesce(c.mobile, '') <> '' and public.stl_key_fold(c.client_key) in (select k from hw_bk) and btrim(x) ~ '^\+\d{9,15}$'
  union select public.stl_key_fold(d.name), d.phone from public.nov_blast_due_list d
  where d.phone ~ '^\+\d{9,15}$' and public.stl_key_fold(d.name) in (select k from hw_bk)
    and not exists (select 1 from client_contacts c2 where public.stl_key_fold(c2.client_key) = public.stl_key_fold(d.name) and position(d.phone in coalesce(c2.mobile, '')) > 0);
  create temp table hw_ph on commit drop as select a.k, a.phone from hw_phall a where a.phone ~ '^(\+9715\d{8}|\+(?!971)\d{9,15})$';

  create temp table hw_r1 on commit drop as
  select d.k from hw_bk d where d.k not in (select k from hw_ph)
  union select p.k from hw_ph p join public.nov_blast_wa_facts f on f.phone = p.phone where f.checked_at is not null and f.api_status = 200 and f.has_wa = false;

  -- same phone as another client: compared within one Monday only (the lowest group, then the latest visit, keeps it)
  create temp table hw_r2 on commit drop as
  select r.k, r.idx from (
    select d.k, d.idx, row_number() over (partition by d.idx, p.phone order by d.pri, d.lv desc, d.k) as rn
    from hw_bk d join hw_ph p on p.k = d.k where d.k not in (select k from hw_r1)) r
  where r.rn > 1;

  create temp table hw_r3 on commit drop as
  select p.k from hw_phall p join lost_send_optout o on o.phone = p.phone
  union select p.k from hw_phall p join lost_wa_status w on w.phone = p.phone and (w.opted_out or w.is_blocked)
  union select public.stl_key_fold(e.client_key) from lost_excluded e where e.reason in ('Do not contact', 'Wrong number')
  union select p.k from hw_phall p join lost_wa_status w on w.phone = p.phone
    where exists (select 1 from unnest(coalesce(w.tags, '{}'::text[])) t where lower(t) in ('dnd', 'do not contact', 'lost-optout') or t ~* '^\s*stop')
  union select p.k from hw_phall p join public.nov_blast_wa_facts f on f.phone = p.phone
    where f.checked_at is not null and (f.is_blocked or exists (select 1 from unnest(coalesce(f.tags, '{}'::text[])) t where t ~* '^\s*stop' or lower(t) in ('dnd', 'do not contact', 'lost-optout')))
  union select public.stl_key_fold(j.client_key) from nov_send_jobs j where not j.dry and not j.is_test and (j.stop or j.err_code ilike '%chosen to stop%');

  create temp table hw_r4 on commit drop as
  select public.stl_key_fold(j.client_key) as k from nov_send_jobs j
  where not j.dry and not j.is_test and j.delivery = 'failed' and (j.err_code ilike '131049%' or j.err_code ilike '130472%' or j.err_code ilike '%undeliverable%')
  union select p.k from hw_ph p join nov_send_jobs j on j.phone = p.phone
  where not j.dry and not j.is_test and j.delivery = 'failed' and (j.err_code ilike '131049%' or j.err_code ilike '130472%' or j.err_code ilike '%undeliverable%');

  -- messaged recently (marketing in the last 7 days, call centre reply in the last 3): only means something for the first Monday, which is today's count
  create temp table hw_r5 on commit drop as
  select public.stl_key_fold(j.client_key) as k from nov_send_jobs j where not j.dry and not j.is_test and j.status = 'sent' and j.sent_at >= nowt - interval '7 days'
  union select public.stl_key_fold(j.client_key) from lost_send_jobs j where j.status = 'sent' and not j.is_test and j.sent_at >= nowt - interval '7 days'
  union select public.stl_key_fold(j.client_key) from wv_last_jobs j where j.status = 'sent' and not j.is_test and j.sent_at >= nowt - interval '7 days'
  union select public.stl_key_fold(j.client_key) from wv_send_jobs j where j.status = 'sent' and j.done_at >= nowt - interval '7 days'
  union select p.k from hw_phall p join nov_send_jobs j on j.phone = p.phone where not j.dry and not j.is_test and j.status = 'sent' and j.sent_at >= nowt - interval '7 days'
  union select p.k from hw_phall p join lost_send_jobs j on j.phone = p.phone where j.status = 'sent' and not j.is_test and j.sent_at >= nowt - interval '7 days'
  union select p.k from hw_phall p join lost_wa_status w on w.phone = p.phone where w.last_out >= nowt - interval '3 days';

  -- booked ahead (a booking that exists today)
  create temp table hw_r7 on commit drop as select public.stl_key_fold(b.client_key) as k from client_bookings b where b.date >= asof;
  create temp table hw_r9 on commit drop as
  select public.stl_key_fold(w.client_key) as k from wv_reminder_list w
  union select public.stl_key_fold(l.client_name) from sales_transaction_lines l
  where l.branch in ('SAA', 'KCA', 'MC', 'AQ') and l.date >= date '2026-08-01' and l.item ilike 'voucher%' and coalesce(trim(l.client_name), '') <> '';

  -- the first reason that applies, in the page's order: nomobile, samephone, optout, metarefused, recent, booked, othercamp, wv, newclient
  create temp table hw_ex on commit drop as
  select e.*, (case
      when e.k in (select k from hw_r1) then 'nomobile'
      when (e.k, e.idx) in (select k, idx from hw_r2) then 'samephone'
      when e.k in (select k from hw_r3) then 'optout'
      when e.k in (select k from hw_r4) then 'metarefused'
      when e.idx = 1 and e.k in (select k from hw_r5) then 'recent'
      when e.k in (select k from hw_r7) or (e.colour_last is not null and e.grp in ('J1', 'J2', 'C') and e.last_visit > e.colour_last) then 'booked'
      when e.light_last is not null or e.ext_last is not null then 'othercamp'
      when e.k in (select k from hw_r9) then 'wv'
      when e.first_d >= e.ev - 28 then 'newclient' end) as reason
  from hw_ge e;

  delete from public.hr_blast_weekly where true;
  delete from public.hr_blast_weekly_left where true;
  insert into public.hr_blast_weekly_left (wk, k, reason, msg, grp, client, branch, last_visit, spend)
  select x.m, x.k, x.reason, x.msg, x.grp, x.cn, x.branch, x.last_visit, round(x.spend_y, 2) from hw_ex x where x.reason is not null;
  insert into public.hr_blast_weekly (wk, step, msg, k, client, branch, last_visit, spend)
  select x.m, (case when x.msg in ('s1', 's2', 's3') then x.msg else 'one' end), x.msg, x.k, x.cn, x.branch, x.last_visit, round(x.spend_y, 2)
  from hw_ex x where x.reason is null;
  -- the 3 weekly follow-ups: everyone else, on each of the next 3 sending Mondays after her first message (junior regulars and colour clients have none)
  insert into public.hr_blast_weekly (wk, step, msg, k, client, branch, last_visit, spend)
  select s.m, 'fu', x.msg, x.k, x.cn, x.branch, x.last_visit, round(x.spend_y, 2)
  from hw_ex x join hw_snd s on s.idx between x.idx + 1 and x.idx + 3
  where x.reason is null and x.msg in ('sm1', 'b1', 'b2', 'a2', 'a1');

  insert into public.hr_blast_weekly_meta (id, at, asof, weeks)
  values (1, now(), asof, (select jsonb_agg(jsonb_build_object('wk', m, 'skip', skip) order by m) from hw_wk))
  on conflict (id) do update set at = excluded.at, asof = excluded.asof, weeks = excluded.weeks;

  select jsonb_build_object('asof', asof, 'first', first_m,
    'by_week', coalesce((select jsonb_object_agg(wk::text, st) from (
        select wk, jsonb_object_agg(step, n) as st from (select wk, step, count(*) as n from public.hr_blast_weekly group by 1, 2) a group by wk) b), '{}'::jsonb),
    'left_by_week', coalesce((select jsonb_object_agg(wk::text, n) from (select wk, count(*) as n from public.hr_blast_weekly_left group by 1) a), '{}'::jsonb)) into res;
  return res;
end $$;
revoke all on function public.hr_blast_weekly_refresh(date, int, jsonb) from public, anon, authenticated;

-- ── the table on the Weekly send tab: counts per Monday, no names, no phone numbers ─────────────────────────────────────────
create or replace function public.hr_blast_weekly_get() returns jsonb
language plpgsql stable security definer set search_path to 'public' set statement_timeout to '60s' as $$
declare out jsonb;
begin
  perform public.blast_plan_guard_read();
  select jsonb_build_object('asof', m.asof, 'at', m.at,
    'weeks', (select jsonb_agg(jsonb_build_object(
        'wk', w ->> 'wk', 'skip', w ->> 'skip',
        's1',   (select count(*) from public.hr_blast_weekly t where t.wk = (w ->> 'wk')::date and t.step = 's1'),
        's2',   (select count(*) from public.hr_blast_weekly t where t.wk = (w ->> 'wk')::date and t.step = 's2'),
        's3',   (select count(*) from public.hr_blast_weekly t where t.wk = (w ->> 'wk')::date and t.step = 's3'),
        'one',  (select count(*) from public.hr_blast_weekly t where t.wk = (w ->> 'wk')::date and t.step = 'one'),
        'fu',   (select count(*) from public.hr_blast_weekly t where t.wk = (w ->> 'wk')::date and t.step = 'fu'),
        'left', (select count(*) from public.hr_blast_weekly_left l where l.wk = (w ->> 'wk')::date),
        'why',  coalesce((select jsonb_object_agg(r, n) from (select l.reason as r, count(*) as n from public.hr_blast_weekly_left l where l.wk = (w ->> 'wk')::date group by 1) a), '{}'::jsonb)
      ) order by (w ->> 'wk')) from jsonb_array_elements(m.weeks) w))
  into out from public.hr_blast_weekly_meta m where m.id = 1;
  return coalesce(out, jsonb_build_object('weeks', '[]'::jsonb));
end $$;
revoke all on function public.hr_blast_weekly_get() from public, anon, authenticated;
grant execute on function public.hr_blast_weekly_get() to authenticated;

-- ── the list window behind a number: names, salon, last visit and spend, never a phone number ───────────────────────────────
-- p_wk: the Monday. p_step: s1, s2, s3, one, fu, or 'tot' (everyone who goes out). p_reason: one Left out reason key, or 'all'. With p_reason set, p_step is ignored.
create or replace function public.hr_blast_weekly_clients(p_wk date, p_step text default 'tot', p_reason text default null) returns jsonb
language plpgsql stable security definer set search_path to 'public' set statement_timeout to '60s' as $$
declare out jsonb;
begin
  perform public.blast_plan_guard_read();
  with m as (
    select initcap(x.client) as client, x.branch, x.last_visit, x.spend, x.step as k, x.msg as g, null::text as reason
    from public.hr_blast_weekly x
    where p_reason is null and x.wk = p_wk and (p_step is null or p_step = 'tot' or x.step = p_step)
    union all
    select initcap(o.client), o.branch, o.last_visit, o.spend, null::text, o.msg, o.reason
    from public.hr_blast_weekly_left o
    where p_reason is not null and o.wk = p_wk and (p_reason = 'all' or o.reason = p_reason)
  ), shown as (select * from m order by last_visit desc nulls last, spend desc nulls last, client limit 3000)
  select jsonb_build_object('total', (select count(*) from m),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('c', client, 'b', branch, 'lv', last_visit, 's', round(spend, 2), 'g', g, 'k', k, 'r', reason)
                                       order by last_visit desc nulls last, spend desc nulls last, client) from shown), '[]'::jsonb))
  into out;
  return out;
end $$;
revoke all on function public.hr_blast_weekly_clients(date, text, text) from public, anon, authenticated;
grant execute on function public.hr_blast_weekly_clients(date, text, text) to authenticated;
