-- December AED 499 Mix and Match: the send list for the sender (Kate, 17 Dec 2026: "lahat na", all three segments, hair-booked clients included).
-- This file holds the RULES, never a client. The rows are loaded by calling dec_499_build once (server only).
-- ADDITIVE: widens one check (3 new group names) and adds one server-only function. Nothing is queued, tagged or sent from here:
-- sending is still a Level 5 person typing SEND <n> in the sender panel.
-- Restore: migrations/dec_499_list_ROLLBACK.sql
--
-- Segments (each client sits in the first that fits; Saadiyat, Khalifa City A and Al Quoz only, Motor City is out):
--   beauty-lapsed  last beauty or nails visit 12 to 24 months ago, none in the last 12 months   (S2)
--   beauty-90      beauty or nails in the last 12 months, none in the last 90 days               (S3)
--   hair-only      a hair visit in the last 12 months and no beauty or nails sale since the 1st of this month   (S1)
-- Not loaded: no usable mobile, not on WhatsApp, STOP or opt-out, Meta refused before.
-- Booked ahead: a beauty or nails appointment in the next 90 days leaves her out (left_out = 'beauty booked ahead').
-- A client booked ahead for hair only stays in (Kate, 17 Dec 2026). The sender's "include booked" switch has to stay on for that.
-- Salon = the salon of her last beauty visit (S2, S3) or last hair visit (S1). One phone appears once.

alter table public.dec_blast_list drop constraint if exists dec_blast_list_grp_check;
alter table public.dec_blast_list add constraint dec_blast_list_grp_check
  check (grp = any (array['smoothing'::text, 'lapsed'::text, 'regular'::text, 'single'::text, 'beauty-lapsed'::text, 'beauty-90'::text, 'hair-only'::text]));

create or replace function public.dec_499_build(p_today date) returns jsonb
language plpgsql security definer set search_path = public, extensions set statement_timeout = '120s' as $fn$
declare n int;
begin
  delete from public.dec_blast_list where blast_id = 'dec-499';
  insert into public.dec_blast_list (blast_id, client_key, client_name, first_name, name_ok, salon, grp, mix, phone, last_visit, booked_ahead, msg14, wa_unchecked, counted_on, left_out)
  with p as (select p_today as today, date_trunc('month', p_today)::date as m, (p_today - interval '1 year')::date as y1, (p_today - interval '2 years')::date as y2, (p_today - 90) as d90),
  src as materialized (
    select l.client_name cn, coalesce(l.item,'') item, l.date, l.branch from sales_transaction_lines l, p
    where l.branch in ('SAA','KCA','AQ') and l.date >= p.y2 and l.date < p.today
      and coalesce(trim(l.client_name),'')<>'' and l.client_name !~* '^\s*walk[\s-]*in\M' and l.client_name !~* '\mstaff\M' and l.client_name !~* 'business\s*trs'),
  cls as materialized (select * from public.item_classes((select array_agg(distinct item) from src))),
  ln as (select public.stl_key_fold(s.cn) k, s.cn, s.date, s.branch, c.family from src s join cls c on c.item=s.item where c.kind='service' and s.item !~* 'refund'),
  fact as (select k, (array_agg(cn order by date desc))[1] cname,
      max(date) filter (where family in ('beauty','nails')) lastb,
      max(date) filter (where family in ('colour','cut','extensions','keratin','treat')) lasth,
      (array_agg(branch order by date desc) filter (where family in ('beauty','nails')))[1] brb,
      (array_agg(branch order by date desc) filter (where family in ('colour','cut','extensions','keratin','treat')))[1] brh,
      coalesce(bool_or(date >= p.m and family in ('beauty','nails')), false) decb
    from ln cross join p group by k),
  base as (select f.*, case
        when f.lastb >= p.y2 and f.lastb < p.y1 then 'beauty-lapsed'
        when f.lastb >= p.y1 and f.lastb < p.d90 then 'beauty-90'
        when f.lasth >= p.y1 and not f.decb then 'hair-only' end seg,
      case when f.lastb >= p.y2 and f.lastb < p.d90 then f.brb else f.brh end br
    from fact f cross join p),
  base2 as (select * from base where seg is not null and br is not null),
  phall as (select public.stl_key_fold(c.client_key) k, btrim(x) phone from client_contacts c, unnest(string_to_array(c.mobile,' / ')) x
    where coalesce(c.mobile,'')<>'' and public.stl_key_fold(c.client_key) in (select k from base2) and btrim(x) ~ '^\+\d{9,15}$'),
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
    union select public.stl_key_fold(j.client_key) from nov_send_jobs j where not j.dry and not j.is_test and (j.stop or j.err_code ilike '%chosen to stop%')
    union select public.stl_key_fold(j.client_key) from dec_send_jobs j where not j.dry and not j.is_test and j.stop),
  meta as (
    select public.stl_key_fold(j.client_key) k from nov_send_jobs j where not j.dry and not j.is_test and j.delivery='failed' and (j.err_code ilike '131049%' or j.err_code ilike '130472%' or j.err_code ilike '%undeliverable%')
    union select ph.k from ph join nov_send_jobs j on j.phone=ph.phone where not j.dry and not j.is_test and j.delivery='failed' and (j.err_code ilike '131049%' or j.err_code ilike '130472%' or j.err_code ilike '%undeliverable%')
    union select public.stl_key_fold(j.client_key) from lost_send_jobs j where not j.is_test and (j.error ilike '%131049%' or j.error ilike '%130472%' or j.error ilike '%undeliverable%')),
  cbi as (select public.stl_key_fold(b.client_key) k, trim(s) item, b.date bdate from client_bookings b, p, unnest(string_to_array(b.services, ', ')) s where b.date >= p.today),
  cls2 as (select * from public.item_classes((select array_agg(distinct item) from cbi))),
  bk_any as (select distinct k from cbi),
  bk_b as (select distinct cbi.k from cbi join cls2 c on c.item=cbi.item, p where c.family in ('beauty','nails') and cbi.bdate < p.today + 90),
  rec14 as (
    select public.stl_key_fold(j.client_key) k from nov_send_jobs j where not j.dry and not j.is_test and j.status='sent' and j.sent_at >= now()-interval '14 days'
    union select public.stl_key_fold(j.client_key) from lost_send_jobs j where not j.is_test and j.status='sent' and j.sent_at >= now()-interval '14 days'
    union select ph.k from ph join dec_send_jobs j on j.phone=ph.phone where not j.dry and not j.is_test and j.status='sent' and j.blast_id <> 'dec-499' and j.sent_at >= now()-interval '14 days'
    union select ph.k from ph join fx on fx.phone=ph.phone where fx.last_out >= now()-interval '14 days'),
  prim as (select distinct on (k) k, phone from ph order by k, phone),
  f as (
    select b.*, exists(select 1 from ph where ph.k=b.k) has_ph, b.k in (select k from nowa_a) nwa_a, b.k in (select k from nowa_b) nwa_b,
      b.k in (select k from oo) oo, b.k in (select k from meta) meta,
      b.k in (select k from bk_any) bkany, b.k in (select k from bk_b) bkb, b.k in (select k from rec14) r14,
      not coalesce((select any_checked from wa where wa.k=b.k),false) and not exists (select 1 from ph join fx on fx.phone=ph.phone where ph.k=b.k) unk,
      (select phone from prim where prim.k=b.k) pphone
    from base2 b),
  st as (
    select f.*, case when not has_ph then 'mobile' when nwa_a then 'wa_off' when nwa_b then 'wa_nf' when oo then 'optout' when meta then 'meta' else 'ok' end stage from f),
  fin as (select st.*, row_number() over (partition by pphone order by bkb, coalesce(lastb, lasth) desc, k) rn from st where stage='ok')
  select 'dec-499', fin.k, fin.cname,
    initcap(lower(regexp_replace(split_part(btrim(fin.cname), ' ', 1), '[.,]+$', ''))),
    length(initcap(lower(regexp_replace(split_part(btrim(fin.cname), ' ', 1), '[.,]+$', '')))) between 2 and 30
      and initcap(lower(regexp_replace(split_part(btrim(fin.cname), ' ', 1), '[.,]+$', ''))) !~ '[0-9@/\\]',
    fin.br, fin.seg, null, fin.pphone, coalesce(fin.lastb, fin.lasth), fin.bkany, fin.r14, fin.unk, p_today,
    case when fin.bkb then 'beauty booked ahead' end
  from fin where fin.rn = 1;
  get diagnostics n = row_count;
  return jsonb_build_object('rows', n, 'counted_on', p_today);
end $fn$;

revoke all on function public.dec_499_build(date) from public, anon, authenticated;
