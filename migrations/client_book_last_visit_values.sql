-- Client Book (Kate, 3 Dec 2026): "di ko ma figure out kung papaano i filter out yung no visit whatsoever". The Last visit heading only had date conditions,
-- and a date condition never matches a client with no date, so there was no way to pick those clients out (or to leave them out).
-- APPLIED 3 Dec 2026 to the dashboard database (gvijxenafoowajqktqvd) on Kate's word. Checked read only: Has a visit 27,327 + No visit 17,622 = 44,949; grants unchanged.
-- Last visit gets the same tick list Branch and Status have, with two values: Has a visit and No visit, each with its client count
-- (after the other columns' filters). Untick No visit to leave them out, or tick only No visit to list them. The date conditions stay.
--   _cb_rows           same arguments and columns; the 'lv' filter also reads a tick list (vals)
--   client_book_values 'lv' added to the columns it answers for; Branch, Notes and Status answer as before
-- Same signatures, so create or replace keeps the grants (no anon, no authenticated on _cb_rows; authenticated on client_book_values). Read only, safe to run twice.

-- Every client the search and Branch pick match, with the column filters applied. p_skip names a column whose own filter is left out.
create or replace function public._cb_rows(p_q text, p_branch text, p_filters jsonb, p_skip text)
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
  l_v text[] := public._cb_vals(f, 'lv');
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
    and (sk = 'lv'     or (public._cb_pass_d(s.last_visit, l_op, l_a, l_b)
                           and (l_v is null or (case when s.last_visit is null then 'No visit' else 'Has a visit' end) = any(l_v))));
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
  if p_col not in ('branch', 'notes', 'status', 'lv') then
    return jsonb_build_object('values', '[]'::jsonb, 'more', true);
  end if;

  with r as (
    select case p_col when 'branch' then x.branch_txt when 'status' then (case when x.archived then 'Archived' else 'Active' end)
      when 'lv' then (case when x.last_visit is null then 'No visit' else 'Has a visit' end) else x.notes_txt end as d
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
