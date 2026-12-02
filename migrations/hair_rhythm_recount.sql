-- Hair Rhythm Blasts, live recount (Kate, 2 Dec 2026): who is behind every count on ?view=hairrhythm.
-- Until now the counts were a stored snapshot (20 Nov 2026, counts only), so no number could open the clients behind it. This keeps the clients:
--   hr_blast_members  one row per client who gets a message (msg j1, s1, s2, s3, sm1, b1, b2, a2, a1; grp J1, J2, C, S, B1, B2, A2, A1)
--   hr_blast_leftout  one row per client who was due but is left out, with the FIRST reason that applies (the same order as the page's Left out list)
--   hr_blast_refresh()  recounts both from the sales lines, contacts, bookings and the send and opt-out records. Run by hand (service role); nothing schedules it and nothing sends.
--   hr_blast_clients()  the list window behind a number: names, salon, last visit and spend only. No phone number ever leaves the database.
-- Rules follow docs/HAIR-RHYTHM-SEGMENT-COUNTS-20NOV-2026.md section 9, with one change (Kate, 1 Dec): a client is left out for a recent message only if she had a marketing
-- message in the last 7 days or a call centre reply in the last 3 days (the 20 Nov count used any message in 14 days). Reason keys, in order:
--   nomobile, samephone, optout, metarefused, recent, booked, othercamp, wv, newclient.
-- Same people and guards as the page: old Levels 3 and 5, or a person opened for Campaign Blasts, read (blast_plan_guard_read).

create table if not exists public.hr_blast_members (
  msg text not null, grp text not null, k text not null, client text, branch text, last_visit date, spend numeric,
  primary key (msg, k)
);
create table if not exists public.hr_blast_leftout (
  k text primary key, reason text not null, grp text, client text, branch text, last_visit date, spend numeric
);
create table if not exists public.hr_blast_refresh_meta (id int primary key, at timestamptz not null, asof date not null, due int not null);
alter table public.hr_blast_members      enable row level security;
alter table public.hr_blast_leftout      enable row level security;
alter table public.hr_blast_refresh_meta enable row level security;
revoke all on public.hr_blast_members, public.hr_blast_leftout, public.hr_blast_refresh_meta from anon, authenticated;

create or replace function public.hr_blast_refresh() returns jsonb
language plpgsql security definer set search_path to 'public' set statement_timeout to '170s' as $$
declare
  asof date := (now() at time zone 'Asia/Dubai')::date;
  y0   date := date_trunc('year', (now() at time zone 'Asia/Dubai')::date)::date;
  m12  date := ((now() at time zone 'Asia/Dubai')::date - interval '12 months')::date;
  m6   date := ((now() at time zone 'Asia/Dubai')::date - interval '6 months')::date;
  nowt timestamptz := now();
  res  jsonb;
begin
  -- the items, flagged
  create temp table hr_itf on commit drop as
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

  -- the last 12 months of service lines, UAE salons, no walk-ins or staff, today's partial day left out
  create temp table hr_ln on commit drop as
  select public.stl_key_fold(l.client_name) as k, l.client_name as cn, l.date as d, l.branch as br, l.employee_name as emp, l.net,
         f.hair, f.colour_any, f.light, f.colour0, f.ext, f.smooth, f.blow, f.treat, f.facial, f.nail
  from sales_transaction_lines l join hr_itf f on f.item = coalesce(l.item, '')
  where l.branch in ('SAA', 'KCA', 'MC', 'AQ') and l.date >= m12 and l.date < asof and f.svc
    and coalesce(trim(l.client_name), '') <> '' and l.client_name !~* '^\s*walk[\s-]*in\M' and l.client_name !~* '\mstaff\M';

  -- all history: first visit and smoothing ever
  create temp table hr_hist on commit drop as
  select public.stl_key_fold(l.client_name) as k, min(l.date) as first_d, coalesce(bool_or(f.smooth), false) as smooth_ever
  from sales_transaction_lines l join hr_itf f on f.item = coalesce(l.item, '')
  where l.branch in ('SAA', 'KCA', 'MC', 'AQ') and l.date < asof and f.svc
    and coalesce(trim(l.client_name), '') <> '' and l.client_name !~* '^\s*walk[\s-]*in\M' and l.client_name !~* '\mstaff\M'
  group by 1;

  -- the ten juniors: Junior Stylist and Blow-Dry Specialist, active, in perf_staff
  create temp table hr_jr on commit drop as
  select distinct lower(x) as nm from public.perf_staff p, unnest(array_append(coalesce(p.ledger_names, '{}'::text[]), p.phorest_name)) x
  where p.active and p.level in ('Junior Stylist', 'Blow-Dry Specialist') and x is not null;

  create temp table hr_cl on commit drop as
  with base as (
    select l.k, (array_agg(l.cn order by length(l.cn), l.cn))[1] as cn, max(l.d) as last_visit, (array_agg(l.br order by l.d desc))[1] as branch,
      coalesce(sum(l.net) filter (where l.d >= y0), 0) as spend_y,
      max(l.d) filter (where l.colour0 and not l.light) as colour_last,
      max(l.d) filter (where l.colour_any) as colour_any_last,
      max(l.d) filter (where l.light) as light_last, max(l.d) filter (where l.ext) as ext_last, max(l.d) filter (where l.hair) as hair_last,
      count(distinct l.d) filter (where l.blow) as blow_days,
      coalesce(bool_or(l.treat), false) as has_treat, coalesce(bool_or(l.facial), false) as has_facial, coalesce(bool_or(l.nail), false) as has_nail
    from hr_ln l group by l.k
  ), jl as (
    select b.k, bool_or(lower(l.emp) in (select nm from hr_jr)) as j_last from base b join hr_ln l on l.k = b.k and l.d = b.last_visit group by b.k
  ), tp as (
    select distinct on (x.k) x.k, x.emp from (select l.k, l.emp, count(distinct l.d) as n, max(l.d) as md from hr_ln l where l.hair and coalesce(l.emp, '') <> '' group by l.k, l.emp) x
    order by x.k, x.n desc, x.md desc, x.emp
  )
  select b.*, coalesce(jl.j_last, false) as j_last, coalesce(lower(tp.emp) in (select nm from hr_jr), false) as j_top, h.first_d, coalesce(h.smooth_ever, false) as smooth_ever
  from base b left join jl on jl.k = b.k left join tp on tp.k = b.k left join hr_hist h on h.k = b.k;

  -- group (first that fits: J1, J2, C, S, B1, B2, A2, A1) and whether she is due today
  create temp table hr_due on commit drop as
  select * from (
    select g.*, (case
      when g.grp in ('J1', 'J2') then (case when g.colour_last is not null then g.colour_last between asof - 120 and asof - 28 else g.last_visit between m6 and asof - 28 end)
      when g.grp = 'C' then g.colour_last between asof - 120 and asof - 28
      when g.grp = 'S' then true
      else g.last_visit between m6 and asof - 28 end) as is_due,
    (case when g.grp in ('J1', 'J2') then 'j1' when g.grp = 'C' then (case when asof - g.colour_last <= 55 then 's1' when asof - g.colour_last <= 83 then 's2' else 's3' end)
      when g.grp = 'S' then 'sm1' when g.grp = 'B1' then 'b1' when g.grp = 'B2' then 'b2' when g.grp = 'A2' then 'a2' when g.grp = 'A1' then 'a1' end) as msg,
    (case when g.grp = 'J1' then 1 when g.grp = 'J2' then 2 when g.grp = 'C' then 3 when g.grp = 'S' then 4 when g.grp = 'B1' then 5 when g.grp = 'B2' then 6 when g.grp = 'A2' then 7 else 8 end) as pri
    from (select c.*, (case
        when c.j_last then 'J1' when c.j_top then 'J2'
        when c.colour_last is not null and c.colour_last >= asof - 120 then 'C'
        when c.smooth_ever and c.hair_last between asof - 365 and asof - 121 then 'S'
        when c.colour_any_last is not null or c.colour_last is not null then null
        when c.blow_days >= 2 then 'B1' when c.has_treat then 'B2'
        when c.has_facial and c.blow_days = 0 then 'A2' when c.has_nail and c.blow_days = 0 then 'A1' end) as grp
      from hr_cl c) g) z
  where z.grp is not null and z.is_due;

  -- phones (valid numbers only; used inside the database, never shown)
  create temp table hr_phall on commit drop as
  select public.stl_key_fold(c.client_key) as k, btrim(x) as phone from client_contacts c, unnest(string_to_array(c.mobile, ' / ')) x
  where coalesce(c.mobile, '') <> '' and public.stl_key_fold(c.client_key) in (select k from hr_due) and btrim(x) ~ '^\+\d{9,15}$'
  union select public.stl_key_fold(d.name), d.phone from public.nov_blast_due_list d
  where d.phone ~ '^\+\d{9,15}$' and public.stl_key_fold(d.name) in (select k from hr_due)
    and not exists (select 1 from client_contacts c2 where public.stl_key_fold(c2.client_key) = public.stl_key_fold(d.name) and position(d.phone in coalesce(c2.mobile, '')) > 0);
  create temp table hr_ph on commit drop as select a.k, a.phone from hr_phall a where a.phone ~ '^(\+9715\d{8}|\+(?!971)\d{9,15})$';

  -- 1 no usable mobile: no valid number, or a number respond.io says is not on WhatsApp
  create temp table hr_r1 on commit drop as
  select d.k from hr_due d where d.k not in (select k from hr_ph)
  union select p.k from hr_ph p join public.nov_blast_wa_facts f on f.phone = p.phone where f.checked_at is not null and f.api_status = 200 and f.has_wa = false;

  -- 2 same phone as another client: the lowest group, then the latest visit, keeps it
  create temp table hr_r2 on commit drop as
  select r.k from (
    select d.k, row_number() over (partition by p.phone order by d.pri, d.last_visit desc, d.k) as rn
    from hr_due d join hr_ph p on p.k = d.k where d.k not in (select k from hr_r1)) r
  where r.rn > 1;

  -- 3 STOP, opt-out, do not contact
  create temp table hr_r3 on commit drop as
  select p.k from hr_phall p join lost_send_optout o on o.phone = p.phone
  union select p.k from hr_phall p join lost_wa_status w on w.phone = p.phone and (w.opted_out or w.is_blocked)
  union select public.stl_key_fold(e.client_key) from lost_excluded e where e.reason in ('Do not contact', 'Wrong number')
  union select p.k from hr_phall p join lost_wa_status w on w.phone = p.phone
    where exists (select 1 from unnest(coalesce(w.tags, '{}'::text[])) t where lower(t) in ('dnd', 'do not contact', 'lost-optout') or t ~* '^\s*stop')
  union select p.k from hr_phall p join public.nov_blast_wa_facts f on f.phone = p.phone
    where f.checked_at is not null and (f.is_blocked or exists (select 1 from unnest(coalesce(f.tags, '{}'::text[])) t where t ~* '^\s*stop' or lower(t) in ('dnd', 'do not contact', 'lost-optout')))
  union select public.stl_key_fold(j.client_key) from nov_send_jobs j where not j.dry and not j.is_test and (j.stop or j.err_code ilike '%chosen to stop%');

  -- 4 Meta refused an earlier message (131049 marketing limit, 130472 experiment, undeliverable)
  create temp table hr_r4 on commit drop as
  select public.stl_key_fold(j.client_key) as k from nov_send_jobs j
  where not j.dry and not j.is_test and j.delivery = 'failed' and (j.err_code ilike '131049%' or j.err_code ilike '130472%' or j.err_code ilike '%undeliverable%')
  union select p.k from hr_ph p join nov_send_jobs j on j.phone = p.phone
  where not j.dry and not j.is_test and j.delivery = 'failed' and (j.err_code ilike '131049%' or j.err_code ilike '130472%' or j.err_code ilike '%undeliverable%');

  -- 5 messaged recently: a marketing message in the last 7 days, or a call centre reply in the last 3 days
  create temp table hr_r5 on commit drop as
  select public.stl_key_fold(j.client_key) as k from nov_send_jobs j where not j.dry and not j.is_test and j.status = 'sent' and j.sent_at >= nowt - interval '7 days'
  union select public.stl_key_fold(j.client_key) from lost_send_jobs j where j.status = 'sent' and not j.is_test and j.sent_at >= nowt - interval '7 days'
  union select public.stl_key_fold(j.client_key) from wv_last_jobs j where j.status = 'sent' and not j.is_test and j.sent_at >= nowt - interval '7 days'
  union select public.stl_key_fold(j.client_key) from wv_send_jobs j where j.status = 'sent' and j.done_at >= nowt - interval '7 days'
  union select p.k from hr_phall p join nov_send_jobs j on j.phone = p.phone where not j.dry and not j.is_test and j.status = 'sent' and j.sent_at >= nowt - interval '7 days'
  union select p.k from hr_phall p join lost_send_jobs j on j.phone = p.phone where j.status = 'sent' and not j.is_test and j.sent_at >= nowt - interval '7 days'
  union select p.k from hr_phall p join lost_wa_status w on w.phone = p.phone where w.last_out >= nowt - interval '3 days';

  -- 7 booked ahead (everyone); colour clients also if she visited again since her colour visit
  create temp table hr_r7 on commit drop as
  select public.stl_key_fold(b.client_key) as k from client_bookings b where b.date >= asof
  union select d.k from hr_due d where d.colour_last is not null and d.grp in ('J1', 'J2', 'C') and d.last_visit > d.colour_last;

  -- 8 in another campaign: foils, balayage, bleach or hair extensions in the last 12 months
  create temp table hr_r8 on commit drop as select d.k from hr_due d where d.light_last is not null or d.ext_last is not null;

  -- 9 Wellness Voucher holder (proxy, as on 20 Nov): the reminder list, plus a voucher sold on her bill since 1 Aug 2026
  create temp table hr_r9 on commit drop as
  select public.stl_key_fold(w.client_key) as k from wv_reminder_list w
  union select public.stl_key_fold(l.client_name) from sales_transaction_lines l
  where l.branch in ('SAA', 'KCA', 'MC', 'AQ') and l.date >= date '2026-08-01' and l.item ilike 'voucher%' and coalesce(trim(l.client_name), '') <> '';

  -- 10 new client: first visit under 4 weeks ago
  create temp table hr_r10 on commit drop as select d.k from hr_due d where d.first_d >= asof - 28;

  delete from public.hr_blast_members where true;
  delete from public.hr_blast_leftout where true;
  insert into public.hr_blast_leftout (k, reason, grp, client, branch, last_visit, spend)
  select d.k, (case
      when d.k in (select k from hr_r1) then 'nomobile' when d.k in (select k from hr_r2) then 'samephone' when d.k in (select k from hr_r3) then 'optout'
      when d.k in (select k from hr_r4) then 'metarefused' when d.k in (select k from hr_r5) then 'recent' when d.k in (select k from hr_r7) then 'booked'
      when d.k in (select k from hr_r8) then 'othercamp' when d.k in (select k from hr_r9) then 'wv' when d.k in (select k from hr_r10) then 'newclient' end),
    d.grp, d.cn, d.branch, d.last_visit, round(d.spend_y, 2)
  from hr_due d
  where d.k in (select k from hr_r1) or d.k in (select k from hr_r2) or d.k in (select k from hr_r3) or d.k in (select k from hr_r4) or d.k in (select k from hr_r5)
     or d.k in (select k from hr_r7) or d.k in (select k from hr_r8) or d.k in (select k from hr_r9) or d.k in (select k from hr_r10);
  insert into public.hr_blast_members (msg, grp, k, client, branch, last_visit, spend)
  select d.msg, d.grp, d.k, d.cn, d.branch, d.last_visit, round(d.spend_y, 2) from hr_due d where d.k not in (select k from public.hr_blast_leftout);
  insert into public.hr_blast_refresh_meta (id, at, asof, due) values (1, now(), asof, (select count(*) from hr_due))
  on conflict (id) do update set at = excluded.at, asof = excluded.asof, due = excluded.due;

  select jsonb_build_object('asof', asof, 'due', (select count(*) from hr_due),
    'members', coalesce((select jsonb_object_agg(msg, n) from (select msg, count(*) n from public.hr_blast_members group by 1) a), '{}'::jsonb),
    'groups', coalesce((select jsonb_object_agg(grp, n) from (select grp, count(*) n from public.hr_blast_members group by 1) a), '{}'::jsonb),
    'leftout', coalesce((select jsonb_object_agg(reason, n) from (select reason, count(*) n from public.hr_blast_leftout group by 1) a), '{}'::jsonb),
    'due_by_group', coalesce((select jsonb_object_agg(grp, n) from (select grp, count(*) n from hr_due group by 1) a), '{}'::jsonb)) into res;
  return res;
end $$;
revoke all on function public.hr_blast_refresh() from public, anon, authenticated;

-- ── the list window behind a number: names, salon, last visit and spend, never a phone number ─────────────────────────────
-- p_blast: one message (j1, s1, s2, s3, sm1, b1, b2, a2, a1). p_reason: one Left out reason key, 'all' (every client left out) or 'due' (everyone due, in or out). Neither: everyone who gets a message.
create or replace function public.hr_blast_clients(p_blast text default null, p_reason text default null, p_group text default null) returns jsonb
language plpgsql stable security definer set search_path to 'public' set statement_timeout to '60s' as $$
declare out jsonb;
begin
  perform public.blast_plan_guard_read();
  with m as (
    select initcap(x.client) as client, x.branch, x.last_visit, x.spend, x.grp, x.msg as k, null::text as reason
    from public.hr_blast_members x
    where (p_reason is null or p_reason = 'due') and (p_blast is null or x.msg = p_blast) and (p_group is null or x.grp = p_group)
    union all
    select initcap(o.client), o.branch, o.last_visit, o.spend, o.grp, null::text, o.reason
    from public.hr_blast_leftout o
    where p_blast is null and p_reason is not null and (p_reason in ('all', 'due') or o.reason = p_reason) and (p_group is null or o.grp = p_group)
  ), shown as (select * from m order by last_visit desc nulls last, spend desc nulls last, client limit 3000)
  select jsonb_build_object('total', (select count(*) from m),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('c', client, 'b', branch, 'lv', last_visit, 's', round(spend, 2), 'g', grp, 'k', k, 'r', reason)
                                       order by last_visit desc nulls last, spend desc nulls last, client) from shown), '[]'::jsonb))
  into out;
  return out;
end $$;
revoke all on function public.hr_blast_clients(text, text, text) from public, anon, authenticated;
grant execute on function public.hr_blast_clients(text, text, text) to authenticated;
