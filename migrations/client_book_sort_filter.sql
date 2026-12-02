-- Client Book (Kate, 2 Dec 2026): the heading menus (sort, filter by condition, filter by values) reach EVERY client, not only the page on screen.
-- APPLIED 2 Dec 2026 to the dashboard database (gvijxenafoowajqktqvd) on Kate's word. Checked read only: 44,938 clients, Al Quoz 3,429, phone starts 97150 15,895.
--
-- Adds, next to the existing client_book_search (left as it is, so the page keeps working until this is applied):
--   public.client_book_list(p_q, p_branch, p_limit, p_offset, p_sort, p_filters)   a page of clients, filtered and sorted across all of them
--   public.client_book_values(p_col, p_q, p_branch, p_filters)                       the tick list for Branch and Notes, with counts
-- and three private helpers (_cb_pass, _cb_vals, _cb_rows) that nobody but those two functions can call.
--
-- p_sort    {"k": "name" | "phone" | "email" | "branch" | "notes", "dir": 1 | -1}, or null for the usual first name order
-- p_filters {"<col>": {"op": "ct" | "nc" | "eq" | "sw" | "" , "a": "text", "vals": ["a", "b"] | null}, ...}
--           ct contains, nc does not contain, eq is exactly, sw starts with; vals is the ticked list (null when everything is ticked)
-- The text a column is filtered and sorted on is the text the page shows: the name without a "-" or "." last name, the email or "none" or
-- "shared, not theirs", the branches as names ("Saadiyat, Motor City") or "not matched", the notes as "client note + 4 visit notes" or "none".
--
-- Same door as client_book_search: security definer, refuses anyone under Level 5, read only, 20 s limit. Safe to run twice.

create or replace function public._cb_pass(txt text, op text, a text, vals text[])
returns boolean
language sql immutable parallel safe
set search_path to ''
as $function$
  select (vals is null or txt = any(vals))
     and (coalesce(op, '') = '' or case op
            when 'ct' then position(lower(coalesce(a, '')) in lower(txt)) > 0
            when 'nc' then position(lower(coalesce(a, '')) in lower(txt)) = 0
            when 'eq' then lower(txt) = lower(coalesce(a, ''))
            when 'sw' then left(lower(txt), length(coalesce(a, ''))) = lower(coalesce(a, ''))
            else true end);
$function$;

create or replace function public._cb_vals(f jsonb, k text)
returns text[]
language sql immutable parallel safe
set search_path to ''
as $function$
  select case when jsonb_typeof(f -> k -> 'vals') = 'array' then array(select jsonb_array_elements_text(f -> k -> 'vals')) end;
$function$;

-- Every client the search and Branch pick match, with the text each column shows, and the column filters applied.
-- p_skip names a column whose own filter is left out (so its tick list shows what the OTHER filters leave, as Google Sheets does).
create or replace function public._cb_rows(p_q text, p_branch text, p_filters jsonb, p_skip text)
returns table (
  branch text, phorest_id text, first_name text, last_name text, mobile text, email text, email_status text, archived boolean,
  name_txt text, email_txt text, codes text[], branch_txt text, has_note boolean, visit_notes bigint, notes_txt text, notes_sk bigint)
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
begin
  return query
  with hn as (
    select n.branch as b, n.phorest_id as pid from public.phorest_client_notes n where coalesce(trim(n.notes), '') <> '' group by 1, 2
  ), vn as (
    select v.branch as b, v.phorest_id as pid, count(*) as c from public.phorest_visit_notes v group by 1, 2
  ), bb as (
    select d.phorest_id as pid, array_agg(d.branch_code order by d.branch_code) as codes,
      string_agg(case d.branch_code when 'SAA' then 'Saadiyat' when 'KCA' then 'Khalifa City A' when 'MC' then 'Motor City' when 'AQ' then 'Al Quoz'
        when 'MRY' then 'Marasy' when 'FRA' then 'Fratelli' when 'BAH' then 'Bahrain' else d.branch_code end, ', ' order by d.branch_code) as txt
    from (select distinct x.phorest_id, x.branch_code from public.phorest_client_branches x) d group by 1
  ), base as (
    select e.branch, e.phorest_id, e.first_name, e.last_name, e.mobile, e.email, e.email_status, e.archived, e.mobile_norm,
      coalesce(nullif(trim(concat_ws(' ', case when e.first_name ~ '[[:alnum:]]' then e.first_name end,
                                          case when e.last_name ~ '[[:alnum:]]' then e.last_name end)), ''), 'No name') as name_txt,
      case when e.email_status = 'real' and e.email is not null then e.email when e.email_status = 'no email' then 'none' else 'shared, not theirs' end as email_txt,
      case when e.branch = 'BAH' then array['BAH'] else coalesce(bb.codes, '{}'::text[]) end as codes,
      case when e.branch = 'BAH' then 'Bahrain' else coalesce(bb.txt, 'not matched') end as branch_txt,
      (hn.pid is not null) as has_note,
      coalesce(vn.c, 0) as visit_notes
    from public.phorest_client_emails e
    left join hn on hn.b = e.branch and hn.pid = e.phorest_id
    left join vn on vn.b = e.branch and vn.pid = e.phorest_id
    left join bb on bb.pid = e.phorest_id
    where (
        q = ''
        or (not exists (select 1 from unnest(toks) t
              where position(t in lower(coalesce(e.first_name, '') || ' ' || coalesce(e.last_name, ''))) = 0))
        or (length(rawd) >= 4 and digits <> '' and regexp_replace(coalesce(e.mobile_norm, ''), '\D', '', 'g') like '%' || digits || '%')
        or (position('@' in q) > 0 and lower(coalesce(e.email, '')) like '%' || q || '%')
      )
      and (
        coalesce(p_branch, 'all') = 'all'
        or (p_branch = 'BAH' and e.branch = 'BAH')
        or exists (select 1 from public.phorest_client_branches b
                   where b.phorest_id = e.phorest_id and b.branch_code = p_branch and e.branch = 'UAE')
      )
  ), shown as (
    select b.*,
      coalesce(nullif(array_to_string(array_remove(array[
        case when b.has_note then 'client note' end,
        case when b.visit_notes > 0 then to_char(b.visit_notes, 'FM999,999,999') || ' visit note' || case when b.visit_notes = 1 then '' else 's' end end
      ], null), ' + '), ''), 'none') as notes_txt,
      ((case when b.has_note then 1000 else 0 end) + b.visit_notes)::bigint as notes_sk
    from base b
  )
  select s.branch, s.phorest_id, s.first_name, s.last_name, s.mobile, s.email, s.email_status, s.archived,
         s.name_txt, s.email_txt, s.codes, s.branch_txt, s.has_note, s.visit_notes::bigint, s.notes_txt, s.notes_sk
  from shown s
  where (sk = 'name'   or public._cb_pass(s.name_txt,   f -> 'name'   ->> 'op', f -> 'name'   ->> 'a', public._cb_vals(f, 'name')))
    and (sk = 'phone'  or public._cb_pass(coalesce(s.mobile, ''), f -> 'phone' ->> 'op', f -> 'phone' ->> 'a', public._cb_vals(f, 'phone')))
    and (sk = 'email'  or public._cb_pass(s.email_txt,  f -> 'email'  ->> 'op', f -> 'email'  ->> 'a', public._cb_vals(f, 'email')))
    and (sk = 'branch' or public._cb_pass(s.branch_txt, f -> 'branch' ->> 'op', f -> 'branch' ->> 'a', public._cb_vals(f, 'branch')))
    and (sk = 'notes'  or public._cb_pass(s.notes_txt,  f -> 'notes'  ->> 'op', f -> 'notes'  ->> 'a', public._cb_vals(f, 'notes')));
end
$function$;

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
                                           when 'email' then lower(r.email_txt) when 'branch' then lower(r.branch_txt) end) end asc nulls last,
        case when sdir = -1 then (case skey when 'name' then lower(r.name_txt) when 'phone' then coalesce(r.mobile, '')
                                           when 'email' then lower(r.email_txt) when 'branch' then lower(r.branch_txt) end) end desc nulls last,
        case when skey = 'notes' and sdir = 1  then r.notes_sk end asc nulls last,
        case when skey = 'notes' and sdir = -1 then r.notes_sk end desc nulls last,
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
      'visit_notes', p.visit_notes
    ) order by p.rn), '[]'::jsonb)
  ) into out
  from page p;

  return out;
end
$function$;

-- The tick list under a heading: each distinct text with how many clients have it, after the OTHER columns' filters. Branch and Notes only
-- (a name, a phone number or an email has tens of thousands of different values, so those use the condition filter and the sort).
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
  if p_col not in ('branch', 'notes') then
    return jsonb_build_object('values', '[]'::jsonb, 'more', true);
  end if;

  with r as (
    select case p_col when 'branch' then x.branch_txt else x.notes_txt end as d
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

revoke all on function public._cb_pass(text, text, text, text[]) from public, anon, authenticated;
revoke all on function public._cb_vals(jsonb, text) from public, anon, authenticated;
revoke all on function public._cb_rows(text, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.client_book_list(text, text, int, int, jsonb, jsonb) from public, anon;
revoke all on function public.client_book_values(text, text, text, jsonb) from public, anon;
grant execute on function public.client_book_list(text, text, int, int, jsonb, jsonb) to authenticated;
grant execute on function public.client_book_values(text, text, text, jsonb) to authenticated;
