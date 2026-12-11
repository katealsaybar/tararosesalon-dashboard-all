-- December smoothing blast: the send list (Kate, 11 Dec 2026: "gawin mo yung real send lists", by salon and by group).
-- The 2,480 clients counted on 10 Dec 2026 (migrations are public: this file holds the RULES, never a client; the rows are loaded by calling dec_smoothing_build once).
-- ADDITIVE ONLY: one new table and two new functions. Nothing existing is touched. Nothing is queued, tagged or sent from here (the November sender and respond.io are other work).
--   dec_blast_list           one row per client who gets the blast: salon (of her last 2026 visit), group (smoothing, lapsed, regular, single), her mobile number, first name,
--                            and three notes (booked ahead, messaged in the last 14 days, WhatsApp never checked). One phone appears once.
--   dec_smoothing_build(d)   rebuilds the list from sales up to the day before d (d = '2026-12-10' reproduces the 2,480). Server only (revoked from the page).
--   dec_list_counts()        Level 5 only: how many clients per salon and group get the message (left_out is null). Counts only.
-- Groups (each client sits in the first that fits): smoothing = any keratin in 2026 but none in the last 60 days; lapsed = no smoothing in 2026 and last visit 18+ weeks ago;
-- regular = 2+ blow-dry visit dates in 2026; single = one blow-dry visit date.

create table if not exists public.dec_blast_list (
  blast_id text not null,
  client_key text not null,
  client_name text,
  first_name text,
  name_ok boolean not null default false,
  salon text not null check (salon in ('SAA', 'KCA', 'MC', 'AQ')),
  grp text not null check (grp in ('smoothing', 'lapsed', 'regular', 'single')),
  mix text,
  phone text not null,                                      -- +971..., never sent to the page
  last_visit date,
  booked_ahead boolean not null default false,
  msg14 boolean not null default false,
  wa_unchecked boolean not null default false,
  counted_on date not null,
  left_out text,                                            -- why she is on the list but not sent to (null = she gets it). 11 Dec 2026, Kate: an appointment booked from today leaves her out.
  built_at timestamptz not null default now(),
  primary key (blast_id, client_key)
);
create unique index if not exists dec_blast_list_one_phone on public.dec_blast_list (blast_id, phone);
create index if not exists dec_blast_list_wave on public.dec_blast_list (blast_id, salon, grp);
alter table public.dec_blast_list enable row level security;

create or replace function public.dec_smoothing_build(p_today date) returns jsonb
language plpgsql security definer set search_path = public, extensions set statement_timeout = '120s' as $fn$
declare n int;
begin
  delete from public.dec_blast_list where blast_id = 'dec-smoothing';
  insert into public.dec_blast_list (blast_id, client_key, client_name, first_name, name_ok, salon, grp, mix, phone, last_visit, booked_ahead, msg14, wa_unchecked, counted_on, left_out)
with p as (select p_today as today),
  src as materialized (
    select l.client_name cn, coalesce(l.item,'') item, l.date, l.branch from sales_transaction_lines l, p
    where l.branch in ('SAA','KCA','MC','AQ') and l.date >= date '2026-01-01' and l.date < p.today
      and coalesce(trim(l.client_name),'')<>'' and l.client_name !~* '^\s*walk[\s-]*in\M' and l.client_name !~* '\mstaff\M' and l.client_name !~* 'business\s*trs'),
  cls as materialized (select * from public.item_classes((select array_agg(distinct item) from src))),
  ln as (select public.stl_key_fold(s.cn) k, s.cn, s.date, s.branch, s.item, c.family, c.kind from src s join cls c on c.item=s.item),
  cl as materialized (
    select k, (array_agg(cn order by date desc))[1] cname, max(date) lastv, (array_agg(branch order by date desc))[1] br,
      max(date) filter (where kind='service' and item !~* 'refund' and (item ~* '(blow ?-?dry|blast dry)') and family in ('cut','extensions')) bd_any,
      max(date) filter (where kind='service' and item !~* 'refund' and family='keratin') sm_last,
      count(distinct date) filter (where kind='service' and item !~* 'refund' and (item ~* '(blow ?-?dry|blast dry)') and family in ('cut','extensions')) bd_visits
    from ln group by k),
  base as materialized (select * from cl where bd_any is not null or sm_last is not null),
  phall as (select public.stl_key_fold(c.client_key) k, btrim(x) phone from client_contacts c, unnest(string_to_array(c.mobile,' / ')) x
    where coalesce(c.mobile,'')<>'' and public.stl_key_fold(c.client_key) in (select k from base) and btrim(x) ~ '^\+\d{9,15}$'),
  ph as (select * from phall where phone ~ '^(\+9715\d{8}|\+(?!971)\d{9,15})$'),
  wa as (select ph.k, coalesce(bool_and(w.checked_at is not null and (not w.found or w.err ilike 'contact 400%')),false) all_bad, coalesce(bool_or(w.checked_at is not null),false) any_checked from ph left join lost_wa_status w on w.phone=ph.phone group by ph.k),
  fx as materialized (select * from nov_blast_wa_facts where checked_at is not null),
  nowa_a as (select ph.k from ph join fx on fx.phone=ph.phone where fx.api_status=200 and fx.has_wa=false),
  nowa_b as (select wa.k from wa where wa.all_bad),
  oo as (
    select ph.k from phall ph join lost_send_optout o on o.phone=ph.phone
    union select ph.k from phall ph join lost_wa_status w on w.phone=ph.phone and (w.opted_out or w.is_blocked)
    union select public.stl_key_fold(e.client_key) from lost_excluded e where e.reason in ('Do not contact','Wrong number')
    union select ph.k from phall ph join lost_wa_status w on w.phone=ph.phone where exists (select 1 from unnest(coalesce(w.tags,'{}'::text[])) t where lower(t) in ('dnd','do not contact','lost-optout') or t ~* '^\s*stop')
    union select ph.k from ph join fx on fx.phone=ph.phone where fx.is_blocked or exists (select 1 from unnest(coalesce(fx.tags,'{}'::text[])) t where t ~* '^\s*stop' or lower(t) in ('dnd','do not contact','lost-optout'))
    union select public.stl_key_fold(j.client_key) from nov_send_jobs j where not j.dry and not j.is_test and (j.stop or j.err_code ilike '%chosen to stop%')),
  meta as (
    select public.stl_key_fold(j.client_key) k from nov_send_jobs j where not j.dry and not j.is_test and j.delivery='failed' and (j.err_code ilike '131049%' or j.err_code ilike '130472%' or j.err_code ilike '%undeliverable%')
    union select ph.k from ph join nov_send_jobs j on j.phone=ph.phone where not j.dry and not j.is_test and j.delivery='failed' and (j.err_code ilike '131049%' or j.err_code ilike '130472%' or j.err_code ilike '%undeliverable%')
    union select public.stl_key_fold(j.client_key) from lost_send_jobs j where not j.is_test and (j.error ilike '%131049%' or j.error ilike '%130472%' or j.error ilike '%undeliverable%')),
  bk_sm as (select distinct public.stl_key_fold(b.client_key) k from client_bookings b, p where b.date >= p.today and b.services ~* '(keratin|frizz|supreme|smooth|straighten)'),
  bk_any as (select distinct public.stl_key_fold(b.client_key) k from client_bookings b, p where b.date >= p.today),
  rec14 as (
    select public.stl_key_fold(j.client_key) k from nov_send_jobs j where not j.dry and not j.is_test and j.status='sent' and j.sent_at >= now()-interval '14 days'
    union select public.stl_key_fold(j.client_key) from lost_send_jobs j where not j.is_test and j.status='sent' and j.sent_at >= now()-interval '14 days'
    union select public.stl_key_fold(j.client_key) from wv_last_jobs j where not j.is_test and j.status='sent' and j.sent_at >= now()-interval '14 days'
    union select public.stl_key_fold(j.client_key) from wv_send_jobs j where j.status='sent' and j.done_at >= now()-interval '14 days'
    union select ph.k from ph join fx on fx.phone=ph.phone where fx.last_out >= now()-interval '14 days'),
  prim as (select distinct on (k) k, phone from ph order by k, phone),
  f as (
    select b.*, exists(select 1 from ph where ph.k=b.k) has_ph, b.k in (select k from nowa_a) nwa_a, b.k in (select k from nowa_b) nwa_b,
      b.k in (select k from oo) oo, b.k in (select k from meta) meta,
      coalesce(b.sm_last >= (select today from p)-60,false) sm_sales, b.k in (select k from bk_sm) sm_bk,
      b.k in (select k from bk_any) bkany, b.k in (select k from rec14) r14,
      not coalesce((select any_checked from wa where wa.k=b.k),false) and not exists (select 1 from ph join fx on fx.phone=ph.phone where ph.k=b.k) unk,
      (select phone from prim where prim.k=b.k) pphone
    from base b),
  st as (
    select f.*, case when not has_ph then 'mobile' when nwa_a then 'wa_off' when nwa_b then 'wa_nf' when oo then 'optout' when meta then 'meta'
      when sm_sales then 'sm_sales' when sm_bk then 'sm_booked' else 'ok' end stage from f),
  fin as (select st.*, row_number() over (partition by pphone order by lastv desc, k) rn from st where stage='ok')
  
  select 'dec-smoothing', fin.k, fin.cname,
    initcap(lower(regexp_replace(split_part(btrim(fin.cname), ' ', 1), '[.,]+$', ''))),
    length(initcap(lower(regexp_replace(split_part(btrim(fin.cname), ' ', 1), '[.,]+$', '')))) between 2 and 30
      and initcap(lower(regexp_replace(split_part(btrim(fin.cname), ' ', 1), '[.,]+$', ''))) !~ '[0-9@/\\]',
    fin.br,
    case when fin.sm_last is not null then 'smoothing' when fin.lastv <= p_today - 126 then 'lapsed' when fin.bd_visits >= 2 then 'regular' else 'single' end,
    case when fin.bd_any is not null and fin.sm_last is not null then 'both' when fin.sm_last is not null then 'sm' else 'bd' end,
    fin.pphone, fin.lastv, fin.bkany, fin.r14, fin.unk, p_today, case when fin.bkany then 'booked ahead' end
  from fin where fin.rn = 1;
  get diagnostics n = row_count;
  return jsonb_build_object('rows', n, 'counted_on', p_today);
end $fn$;

create or replace function public.dec_list_counts() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.nov_send_guard();
  return (select coalesce(jsonb_agg(jsonb_build_array(salon, grp, n) order by salon, grp), '[]'::jsonb)
          from (select salon, grp, count(*) n from public.dec_blast_list where blast_id = 'dec-smoothing' and left_out is null group by 1, 2) q);
end $$;

revoke all on function public.dec_smoothing_build(date) from public, anon, authenticated;
revoke all on function public.dec_list_counts() from public, anon;
grant execute on function public.dec_list_counts() to authenticated;
revoke all on public.dec_blast_list from anon, authenticated;
