-- Client Book (Kate, 3 Dec 2026): a "Phorest marketing" column, kept separate from DNC ("Separate column").
-- APPLIED 3 Dec 2026 to the dashboard database (gvijxenafoowajqktqvd) on Kate's word ("Yes, apply").
-- Phorest keeps a marketing opt-out on every client profile, but it starts as "opted out" until the client is asked, so 40,712 of 44,703 UAE clients show it.
-- What counts is whether she was ASKED (marketingOptinAnswered):
--   Said no          asked, and opted out of marketing SMS   (6,728 UAE clients on 3 Dec 2026)
--   Said yes         asked, and opted in                     (3,825)
--   Never answered   not asked yet, so Phorest's default opt-out means nothing (33,984)
--   Not checked      no Phorest flags copied for her yet (Bahrain until it is pulled)
-- This does NOT change the DNC column (789 UAE clients, the opt-out lists). It is its own column and filter.
--   phorest_client_marketing   one row per client: answered, sms_optout, email_optout, reminder_sms_optout, reminder_email_optout, banned. No phone number is kept.
--                              RLS on, no grants to anon or authenticated; written by the push functions (push pass), read only through the Client Book view.
--   push_tables()              phorest_client_marketing added to the list the push functions accept
--   client_book_base / _cb_rows / client_book_list / client_book_values   rebuilt as in client_book_dnc.sql with one more column, mkt, sort key, filter and tick list
-- Safe to run twice.

create table if not exists public.phorest_client_marketing (
  branch text not null, phorest_id text not null,
  answered boolean not null default false, sms_optout boolean not null default false, email_optout boolean not null default false,
  reminder_sms_optout boolean not null default false, reminder_email_optout boolean not null default false, banned boolean not null default false,
  pulled_at date,
  primary key (branch, phorest_id));
alter table public.phorest_client_marketing enable row level security;
revoke all on public.phorest_client_marketing from anon, authenticated;

create or replace function public.push_tables()
returns text[]
language sql immutable
as $function$
  select array['sales_transaction_lines','staff_financial_totals','phorest_staff_daily',
               'staff_utilisation','financial_totals','stock_order_lines','client_contacts',
               'phorest_staff_rebooking','client_bookings','stock_levels','phorest_client_emails',
               'phorest_client_branches','phorest_client_notes','phorest_visit_notes','product_usage_lines',
               'phorest_client_since','phorest_appt_requests','phorest_visit_clients','ledger_ncr_clients','ledger_client_lines',
               'phorest_appointments','visit_client_types',
               'phorest_client_photos','phorest_client_reviews','phorest_client_forms','phorest_patch_tests',
               'phorest_client_marketing']
$function$;

drop materialized view if exists public.client_book_base;
create materialized view public.client_book_base as
with hn as (
  select n.branch as b, n.phorest_id as pid from public.phorest_client_notes n where coalesce(trim(n.notes), '') <> '' group by 1, 2
), vn as (
  select v.branch as b, v.phorest_id as pid, count(*) as c from public.phorest_visit_notes v group by 1, 2
), bb as (
  select d.phorest_id as pid, array_agg(d.branch_code order by d.branch_code) as codes,
    string_agg(case d.branch_code when 'SAA' then 'Saadiyat' when 'KCA' then 'Khalifa City A' when 'MC' then 'Motor City' when 'AQ' then 'Al Quoz'
      when 'MRY' then 'Marasy' when 'FRA' then 'Fratelli' when 'BAH' then 'Bahrain' else d.branch_code end, ', ' order by d.branch_code) as txt
  from (select distinct x.phorest_id, x.branch_code from public.phorest_client_branches x) d group by 1
), kk as materialized (
  select i as ik, public.stl_item_kind(i) as kind from (select distinct coalesce(item, '') as i from public.sales_transaction_lines) d
), lv as (
  select l.client_id as pid, (l.branch = 'BAH') as bah, max(l.date) as d
  from public.sales_transaction_lines l join kk on kk.ik = coalesce(l.item, '')
  where kk.kind not in ('non_sale', 'voucher') and l.client_id is not null
  group by 1, 2
), dp as (
  -- the last 9 digits of every number that must not be contacted: the same three sources as lost_optout_map() (the opt-out list and its sheet sync,
  -- WhatsApp STOP / opt-out marks, the coordinators' Do not contact marks, which are by name so their numbers come from client_contacts)
  select right(regexp_replace(o.phone, '\D', '', 'g'), 9) as p9 from public.lost_send_optout o
  union
  select right(regexp_replace(w.phone, '\D', '', 'g'), 9) from public.lost_wa_status w where w.opted_out
  union
  select right(regexp_replace(x, '\D', '', 'g'), 9)
  from public.lost_excluded e
  join public.client_contacts c on public.stl_key_fold(c.client_key) = public.stl_key_fold(e.client_key)
  cross join lateral unnest(string_to_array(coalesce(c.mobile, '') || ' / ' || coalesce(c.landline, ''), ' / ')) x
  where e.reason = 'Do not contact' and btrim(x) <> ''
), mk as (
  select m.branch as b, m.phorest_id as pid,
    case when m.answered and m.sms_optout then 'Said no' when m.answered then 'Said yes' else 'Never answered' end as t
  from public.phorest_client_marketing m
), base as (
  select e.branch, e.phorest_id, e.first_name, e.last_name, e.mobile, e.email, e.email_status, e.archived, e.mobile_norm,
    coalesce(nullif(trim(concat_ws(' ', case when e.first_name ~ '[[:alnum:]]' then e.first_name end,
                                        case when e.last_name ~ '[[:alnum:]]' then e.last_name end)), ''), 'No name') as name_txt,
    case when e.email_status = 'real' and e.email is not null then e.email when e.email_status = 'no email' then 'none' else 'shared, not theirs' end as email_txt,
    case when e.branch = 'BAH' then array['BAH'] else coalesce(bb.codes, '{}'::text[]) end as codes,
    case when e.branch = 'BAH' then 'Bahrain' else coalesce(bb.txt, 'not matched') end as branch_txt,
    (hn.pid is not null) as has_note,
    coalesce(vn.c, 0)::bigint as visit_notes,
    lv.d as last_visit,
    (length(regexp_replace(coalesce(e.mobile_norm, ''), '\D', '', 'g')) >= 9
      and right(regexp_replace(coalesce(e.mobile_norm, ''), '\D', '', 'g'), 9) in (select p9 from dp where length(p9) = 9)) as dnc,
    coalesce(mk.t, 'Not checked') as mkt,
    lower(coalesce(e.first_name, '') || ' ' || coalesce(e.last_name, '')) as search_name,
    regexp_replace(coalesce(e.mobile_norm, ''), '\D', '', 'g') as mobile_digits
  from public.phorest_client_emails e
  left join hn on hn.b = e.branch and hn.pid = e.phorest_id
  left join vn on vn.b = e.branch and vn.pid = e.phorest_id
  left join bb on bb.pid = e.phorest_id
  left join lv on lv.pid = e.phorest_id and lv.bah = (e.branch = 'BAH')
  left join mk on mk.b = e.branch and mk.pid = e.phorest_id
)
select b.*,
  coalesce(nullif(array_to_string(array_remove(array[
    case when b.has_note then 'client note' end,
    case when b.visit_notes > 0 then to_char(b.visit_notes, 'FM999,999,999') || ' visit note' || case when b.visit_notes = 1 then '' else 's' end end
  ], null), ' + '), ''), 'none') as notes_txt,
  ((case when b.has_note then 1000 else 0 end) + b.visit_notes)::bigint as notes_sk
from base b;

create unique index client_book_base_k on public.client_book_base (branch, phorest_id);
revoke all on public.client_book_base from public, anon, authenticated;

-- Every client the search and Branch pick match, with the column filters applied. p_skip names a column whose own filter is left out.
drop function if exists public._cb_rows(text, text, jsonb, text);
create function public._cb_rows(p_q text, p_branch text, p_filters jsonb, p_skip text)
returns table (
  branch text, phorest_id text, first_name text, last_name text, mobile text, email text, email_status text, archived boolean,
  name_txt text, email_txt text, codes text[], branch_txt text, has_note boolean, visit_notes bigint, notes_txt text, notes_sk bigint, last_visit date, dnc boolean, mkt text)
language plpgsql stable security definer
set search_path to ''
as $function$
declare
  q text := lower(trim(coalesce(p_q, '')));
  rawd text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g');
  digits text := ltrim(regexp_replace(coalesce(p_q, ''), '\D', '', 'g'), '0');
  toks text[] := array(select t from unnest(string_to_array(lower(trim(coalesce(p_q, ''))), ' ')) t where t <> '');
  f jsonb := coalesce(p_filters, '{}'::jsonb);
  sk text := coalesce(p_skip, '');
  br text := coalesce(p_branch, 'all');
  -- each column's condition and tick list, read once (not once per client)
  n_op text := f -> 'name' ->> 'op';   n_a text := f -> 'name' ->> 'a';   n_v text[] := public._cb_vals(f, 'name');
  p_op text := f -> 'phone' ->> 'op';  p_a text := f -> 'phone' ->> 'a';  p_v text[] := public._cb_vals(f, 'phone');
  e_op text := f -> 'email' ->> 'op';  e_a text := f -> 'email' ->> 'a';  e_v text[] := public._cb_vals(f, 'email');
  b_op text := f -> 'branch' ->> 'op'; b_a text := f -> 'branch' ->> 'a'; b_v text[] := public._cb_vals(f, 'branch');
  s_op text := f -> 'status' ->> 'op'; s_a text := f -> 'status' ->> 'a'; s_v text[] := public._cb_vals(f, 'status');
  o_op text := f -> 'notes' ->> 'op';  o_a text := f -> 'notes' ->> 'a';  o_v text[] := public._cb_vals(f, 'notes');
  i_op text := f -> 'pid' ->> 'op';    i_a text := f -> 'pid' ->> 'a';    i_v text[] := public._cb_vals(f, 'pid');
  l_op text := f -> 'lv' ->> 'op';     l_a text := f -> 'lv' ->> 'a';     l_b text := f -> 'lv' ->> 'b';
  l_v text[] := public._cb_vals(f, 'lv');
  d_op text := f -> 'dnc' ->> 'op';    d_a text := f -> 'dnc' ->> 'a';    d_v text[] := public._cb_vals(f, 'dnc');
  m_op text := f -> 'mkt' ->> 'op';    m_a text := f -> 'mkt' ->> 'a';    m_v text[] := public._cb_vals(f, 'mkt');
begin
  return query
  select s.branch, s.phorest_id, s.first_name, s.last_name, s.mobile, s.email, s.email_status, s.archived,
         s.name_txt, s.email_txt, s.codes, s.branch_txt, s.has_note, s.visit_notes, s.notes_txt, s.notes_sk, s.last_visit, s.dnc, s.mkt
  from public.client_book_base s
  where (
      q = ''
      or (not exists (select 1 from unnest(toks) t where position(t in s.search_name) = 0))
      or (length(rawd) >= 4 and digits <> '' and s.mobile_digits like '%' || digits || '%')
      or (position('@' in q) > 0 and lower(coalesce(s.email, '')) like '%' || q || '%')
    )
    and (br = 'all' or (br = 'BAH' and s.branch = 'BAH') or (s.branch = 'UAE' and br = any(s.codes)))
    and (sk = 'name'   or public._cb_pass(s.name_txt, n_op, n_a, n_v))
    and (sk = 'phone'  or public._cb_pass(coalesce(s.mobile, ''), p_op, p_a, p_v))
    and (sk = 'email'  or public._cb_pass(s.email_txt, e_op, e_a, e_v))
    and (sk = 'branch' or public._cb_pass(s.branch_txt, b_op, b_a, b_v))
    and (sk = 'notes'  or public._cb_pass(s.notes_txt, o_op, o_a, o_v))
    and (sk = 'status' or public._cb_pass(case when s.archived then 'Archived' else 'Active' end, s_op, s_a, s_v))
    and (sk = 'pid'    or public._cb_pass(s.phorest_id, i_op, i_a, i_v))
    and (sk = 'lv'     or (public._cb_pass_d(s.last_visit, l_op, l_a, l_b)
                           and (l_v is null or (case when s.last_visit is null then 'No visit' else 'Has a visit' end) = any(l_v))))
    and (sk = 'dnc'    or public._cb_pass(case when s.dnc then 'DNC' else 'Not DNC' end, d_op, d_a, d_v))
    and (sk = 'mkt'    or public._cb_pass(s.mkt, m_op, m_a, m_v));
end
$function$;
revoke all on function public._cb_rows(text, text, jsonb, text) from public, anon, authenticated;

create or replace function public.client_book_list(
  p_q text default '', p_branch text default 'all', p_limit int default 40, p_offset int default 0,
  p_sort jsonb default null, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql stable security definer
set search_path to ''
set statement_timeout to '20s'
as $function$
declare
  lim int := least(greatest(coalesce(p_limit, 40), 1), 100);
  off int := greatest(coalesce(p_offset, 0), 0);
  skey text := p_sort ->> 'k';
  sdir int := case when coalesce((p_sort ->> 'dir')::int, 1) < 0 then -1 else 1 end;
  out jsonb;
begin
  if coalesce((select m.level from public.dashboard_me() m limit 1), 0) < 5 then
    raise exception 'Client Book is for Level 5 only';
  end if;

  with r as (
    select * from public._cb_rows(p_q, p_branch, p_filters, null)
  ), ordered as (
    select r.*, count(*) over () as total,
      row_number() over (order by
        case when sdir = 1  then (case skey when 'name' then lower(r.name_txt) when 'phone' then coalesce(r.mobile, '')
                                           when 'email' then lower(r.email_txt) when 'branch' then lower(r.branch_txt)
                                           when 'status' then (case when r.archived then 'Archived' else 'Active' end)
                                           when 'pid' then r.phorest_id when 'dnc' then (case when r.dnc then 'DNC' else 'Not DNC' end) when 'mkt' then r.mkt end) end asc nulls last,
        case when sdir = -1 then (case skey when 'name' then lower(r.name_txt) when 'phone' then coalesce(r.mobile, '')
                                           when 'email' then lower(r.email_txt) when 'branch' then lower(r.branch_txt)
                                           when 'status' then (case when r.archived then 'Archived' else 'Active' end)
                                           when 'pid' then r.phorest_id when 'dnc' then (case when r.dnc then 'DNC' else 'Not DNC' end) when 'mkt' then r.mkt end) end desc nulls last,
        case when skey = 'notes' and sdir = 1  then r.notes_sk end asc nulls last,
        case when skey = 'notes' and sdir = -1 then r.notes_sk end desc nulls last,
        case when skey = 'lv' and sdir = 1  then r.last_visit end asc nulls last,
        case when skey = 'lv' and sdir = -1 then r.last_visit end desc nulls last,
        lower(coalesce(r.first_name, '')), lower(coalesce(r.last_name, '')), r.phorest_id) as rn
    from r
  ), page as (
    select * from ordered order by rn limit lim offset off
  )
  select jsonb_build_object(
    'total', coalesce((select max(total) from page), 0),
    'rows', coalesce(jsonb_agg(jsonb_build_object(
      'branch', p.branch,
      'id', p.phorest_id,
      'first', p.first_name,
      'last', p.last_name,
      'mobile', p.mobile,
      'email', case when p.email_status = 'real' then p.email else null end,
      'email_status', p.email_status,
      'archived', p.archived,
      'branches', to_jsonb(p.codes),
      'has_note', p.has_note,
      'visit_notes', p.visit_notes,
      'last_visit', p.last_visit,
      'dnc', p.dnc,
      'mkt', p.mkt
    ) order by p.rn), '[]'::jsonb)
  ) into out
  from page p;

  return out;
end
$function$;


create or replace function public.client_book_values(
  p_col text, p_q text default '', p_branch text default 'all', p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql stable security definer
set search_path to ''
set statement_timeout to '20s'
as $function$
declare out jsonb;
begin
  if coalesce((select m.level from public.dashboard_me() m limit 1), 0) < 5 then
    raise exception 'Client Book is for Level 5 only';
  end if;
  if p_col not in ('branch', 'notes', 'status', 'lv', 'dnc', 'mkt') then
    return jsonb_build_object('values', '[]'::jsonb, 'more', true);
  end if;

  with r as (
    select case p_col when 'branch' then x.branch_txt when 'status' then (case when x.archived then 'Archived' else 'Active' end)
      when 'lv' then (case when x.last_visit is null then 'No visit' else 'Has a visit' end)
      when 'dnc' then (case when x.dnc then 'DNC' else 'Not DNC' end) when 'mkt' then x.mkt else x.notes_txt end as d
    from public._cb_rows(p_q, p_branch, p_filters, p_col) x
  ), g as (
    select d, count(*) as n from r group by d order by d limit 301
  )
  select jsonb_build_object(
    'values', coalesce((select jsonb_agg(jsonb_build_object('d', d, 'n', n) order by d) from (select * from g limit 300) z), '[]'::jsonb),
    'more', (select count(*) from g) > 300)
  into out;
  return out;
end
$function$;
