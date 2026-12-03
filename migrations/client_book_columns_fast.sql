-- Client Book (Kate, 3 Dec 2026): a Phorest ID column and a Last visit column (instead of Notes) in the list, "Client since" on the card, and the heading menus fast.
-- APPLIED 3 Dec 2026 to the dashboard database (gvijxenafoowajqktqvd) on Kate's word, with client_book_fast_pass.sql after it. Checked read only: client_book_base has 44,949 rows, no anon or authenticated access, cron job at :33.
--
-- Why the heading menus took 1 to 2 seconds: every open of a menu or every sort and filter rebuilt all 44,949 clients from five tables (2.2 s measured).
-- The list is now read from public.client_book_base, a materialized view that holds one finished row per client (the text each column shows, the branches,
-- the note counts and the last visit), refreshed every hour at :33 by pg_cron like door_first_visits and retention_days. The view holds names, phones and
-- emails, so it is NOT readable by anon or authenticated: only the Level 5 functions below read it (security definer), the same door as before.
--
--   client_book_base        new, the finished row per client. last_visit = the latest till line that is not a deposit, balance payment or voucher sale
--                           (the same lines the card counts), UAE client on the UAE salons' lines, Bahrain client on Bahrain's. A client with no till line has none.
--   _cb_pass_d              new, the date condition (is on, on or after, on or before, between) for the Last visit heading
--   _cb_rows                same name and arguments, now reads client_book_base, one more column (last_visit), filters for 'pid' (Phorest ID) and 'lv' (Last visit)
--   client_book_list        same arguments, sort keys 'pid' and 'lv' added, 'last_visit' added to each row
--   client_book_card        same arguments, 'since' added (earliest phorest_client_since.since_date for the client, 44,670 of the 44,949 have one)
--   client_book_values      not touched (Branch and Status keep their tick lists, a Phorest ID or a date has only the condition filter and the sort)
-- Grants stay as they were (create or replace keeps them; _cb_rows is dropped and made again, so its grants are set again below). Read only, safe to run twice.
-- The list can be up to one hour behind Phorest's copy (the contact sync runs every two hours anyway); the card is always live.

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
    lower(coalesce(e.first_name, '') || ' ' || coalesce(e.last_name, '')) as search_name,
    regexp_replace(coalesce(e.mobile_norm, ''), '\D', '', 'g') as mobile_digits
  from public.phorest_client_emails e
  left join hn on hn.b = e.branch and hn.pid = e.phorest_id
  left join vn on vn.b = e.branch and vn.pid = e.phorest_id
  left join bb on bb.pid = e.phorest_id
  left join lv on lv.pid = e.phorest_id and lv.bah = (e.branch = 'BAH')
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

select cron.schedule('client-book-base-hourly', '33 * * * *', 'refresh materialized view concurrently public.client_book_base');

-- The date condition for a heading: is on, on or after, on or before, between. A client with no date never passes a condition.
create or replace function public._cb_pass_d(d date, op text, a text, b text)
returns boolean
language sql immutable parallel safe
set search_path to ''
as $function$
  select coalesce(op, '') = '' or (d is not null and case op
    when 'eq' then d = nullif(a, '')::date
    when 'af' then d >= nullif(a, '')::date
    when 'bf' then d <= nullif(a, '')::date
    when 'bt' then d between nullif(a, '')::date and nullif(b, '')::date
    else true end);
$function$;
revoke all on function public._cb_pass_d(date, text, text, text) from public, anon, authenticated;

-- Every client the search and Branch pick match, with the column filters applied. p_skip names a column whose own filter is left out.
drop function if exists public._cb_rows(text, text, jsonb, text);
create function public._cb_rows(p_q text, p_branch text, p_filters jsonb, p_skip text)
returns table (
  branch text, phorest_id text, first_name text, last_name text, mobile text, email text, email_status text, archived boolean,
  name_txt text, email_txt text, codes text[], branch_txt text, has_note boolean, visit_notes bigint, notes_txt text, notes_sk bigint, last_visit date)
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
begin
  return query
  select s.branch, s.phorest_id, s.first_name, s.last_name, s.mobile, s.email, s.email_status, s.archived,
         s.name_txt, s.email_txt, s.codes, s.branch_txt, s.has_note, s.visit_notes, s.notes_txt, s.notes_sk, s.last_visit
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
    and (sk = 'lv'     or public._cb_pass_d(s.last_visit, l_op, l_a, l_b));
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
                                           when 'pid' then r.phorest_id end) end asc nulls last,
        case when sdir = -1 then (case skey when 'name' then lower(r.name_txt) when 'phone' then coalesce(r.mobile, '')
                                           when 'email' then lower(r.email_txt) when 'branch' then lower(r.branch_txt)
                                           when 'status' then (case when r.archived then 'Archived' else 'Active' end)
                                           when 'pid' then r.phorest_id end) end desc nulls last,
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
      'last_visit', p.last_visit
    ) order by p.rn), '[]'::jsonb)
  ) into out
  from page p;

  return out;
end
$function$;

-- The card: everything it had, plus 'since'.
create or replace function public.client_book_card(p_branch text, p_id text)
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

  select jsonb_build_object(
    'branch', e.branch,
    'id', e.phorest_id,
    'first', e.first_name,
    'last', e.last_name,
    'mobile', e.mobile,
    'email', e.email,
    'email_status', e.email_status,
    'archived', e.archived,
    'pulled_at', e.pulled_at,
    'since', (select min(s.since_date) from public.phorest_client_since s where s.phorest_id = e.phorest_id),
    'branches', case when e.branch = 'BAH' then jsonb_build_array('BAH') else
      coalesce((select jsonb_agg(distinct b.branch_code) from public.phorest_client_branches b where b.phorest_id = e.phorest_id), '[]'::jsonb) end,
    'note', (select jsonb_build_object('notes', n.notes, 'archived', n.archived)
             from public.phorest_client_notes n where n.branch = e.branch and n.phorest_id = e.phorest_id),
    'visits', coalesce((select jsonb_agg(jsonb_build_object(
                 'visit_id', v.visit_id,
                 'date', v.visit_date,
                 'at', v.branch_short,
                 'notes', v.notes,
                 'images', v.images_count,
                 'items', coalesce(v.services -> 'items', '[]'::jsonb)
               ) order by v.visit_date desc nulls last, v.visit_id)
               from public.phorest_visit_notes v where v.branch = e.branch and v.phorest_id = e.phorest_id), '[]'::jsonb)
  ) into out
  from public.phorest_client_emails e
  where e.branch = p_branch and e.phorest_id = p_id;

  return out;
end
$function$;
