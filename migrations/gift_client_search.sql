-- Sell a gift: find the receiver in Phorest (Kate, 15 Dec 2026).
-- The Sell a gift page rings a gift up under the RECEIVER's Phorest profile, so the till needs to find her by name or mobile.
-- The Client Book functions (client_book_search, Level 5 only) stay as they are. This is a smaller door for the people who sell gifts:
--   who can use it     gift_can_sell(): Front Desk and Call Centre staff, and Level 2 and up (the same rule as gift_save)
--   what it returns    name, mobile, the email only when it is a real one, and which UAE branches she has visited. Never notes, never visits.
--   how much           UAE clients that are not archived, 8 rows at most, nothing until 3 letters or 4 digits are typed
-- Source tables are the same ones the Client Book reads: phorest_client_emails and phorest_client_branches (owner_read only, no direct reads).
-- Read only: nothing is written. Safe to run twice.

create or replace function public.gift_client_search(p_q text default '', p_limit int default 8)
returns jsonb
language plpgsql stable security definer
set search_path to ''
set statement_timeout to '10s'
as $function$
declare
  q text := lower(trim(coalesce(p_q, '')));
  rawd text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g');
  digits text := ltrim(regexp_replace(coalesce(p_q, ''), '\D', '', 'g'), '0');
  lim int := least(greatest(coalesce(p_limit, 8), 1), 8);
  toks text[] := array(select t from unnest(string_to_array(lower(trim(coalesce(p_q, ''))), ' ')) t where t <> '');
  out jsonb;
begin
  if not public.gift_can_sell() then
    raise exception 'Front Desk, Call Centre and Leadership only';
  end if;
  if length(q) < 3 and length(rawd) < 4 then
    return jsonb_build_object('rows', '[]'::jsonb);
  end if;

  with hit as (
    select e.phorest_id, e.first_name, e.last_name, e.mobile, e.email, e.email_status
    from public.phorest_client_emails e
    where e.branch = 'UAE'
      and not coalesce(e.archived, false)
      and (
        (length(q) >= 3 and not exists (select 1 from unnest(toks) t
              where position(t in lower(coalesce(e.first_name, '') || ' ' || coalesce(e.last_name, ''))) = 0))
        or (length(rawd) >= 4 and digits <> '' and regexp_replace(coalesce(e.mobile_norm, ''), '\D', '', 'g') like '%' || digits || '%')
      )
    order by lower(coalesce(e.first_name, '')), lower(coalesce(e.last_name, '')), e.phorest_id
    limit lim
  )
  select jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object(
      'id', h.phorest_id,
      'first', h.first_name,
      'last', h.last_name,
      'mobile', h.mobile,
      'email', case when h.email_status = 'real' then h.email else null end,
      'branches', coalesce((select jsonb_agg(distinct b.branch_code) from public.phorest_client_branches b where b.phorest_id = h.phorest_id), '[]'::jsonb)
    ) order by lower(coalesce(h.first_name, '')), lower(coalesce(h.last_name, '')), h.phorest_id), '[]'::jsonb))
  into out
  from hit h;

  return out;
end
$function$;

revoke all on function public.gift_client_search(text, int) from public, anon;
grant execute on function public.gift_client_search(text, int) to authenticated;
