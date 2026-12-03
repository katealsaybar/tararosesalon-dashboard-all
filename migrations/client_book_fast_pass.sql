-- Client Book (Kate, 3 Dec 2026): the heading menus still took 1.9 s after client_book_columns_fast.sql. The cost was _cb_pass and _cb_pass_d, called 8 times per client:
-- a function with "set search_path" cannot be inlined by Postgres, so each call was a full function call (45,000 clients x 8). Both helpers only use built-in
-- functions, so they are made again without the search_path setting and are inlined. _cb_rows over all clients: 2,168 ms before the cache, 1,874 ms after it, 265 ms after this.
-- APPLIED 3 Dec 2026 to the dashboard database (gvijxenafoowajqktqvd) on Kate's word. Same results (md5 of all 44,949 rows unchanged), grants unchanged (no anon, no authenticated). Safe to run twice.

create or replace function public._cb_pass(txt text, op text, a text, vals text[])
returns boolean
language sql immutable parallel safe
as $function$
  select (vals is null or txt = any(vals))
     and (coalesce(op, '') = '' or case op
            when 'ct' then position(lower(coalesce(a, '')) in lower(txt)) > 0
            when 'nc' then position(lower(coalesce(a, '')) in lower(txt)) = 0
            when 'eq' then lower(txt) = lower(coalesce(a, ''))
            when 'sw' then left(lower(txt), length(coalesce(a, ''))) = lower(coalesce(a, ''))
            else true end);
$function$;

create or replace function public._cb_pass_d(d date, op text, a text, b text)
returns boolean
language sql immutable parallel safe
as $function$
  select coalesce(op, '') = '' or (d is not null and case op
    when 'eq' then d = nullif(a, '')::date
    when 'af' then d >= nullif(a, '')::date
    when 'bf' then d <= nullif(a, '')::date
    when 'bt' then d between nullif(a, '')::date and nullif(b, '')::date
    else true end);
$function$;
