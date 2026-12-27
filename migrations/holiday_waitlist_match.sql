-- Holiday waiting list: match each request to Client Book (Kate, 26 Dec 2026: "matching should be by: name, phone number, then email").
--   yes     two or more of name, phone, email agree with one client (name plus phone or email, or phone plus email)
--   unsure  only the phone or only the email agrees, or only the name and exactly one client has it
--   no      nothing agrees
-- Name agrees: same full name or same first name, allowing one letter of spelling (Zeina, Zaina). Phone: the last 9 digits.
-- Everyone who may see the list gets yes, unsure or no and what agreed. The Client Book name and number go to Level 5 only, as Client Book does.
-- Undo: migrations/holiday_waitlist_match_ROLLBACK.sql
create or replace function public.waitlist_match()
returns table (id bigint, match text, match_on text, cb_name text, cb_phone text)
language sql stable security definer set search_path = '' as $$
  with w as (
    select r.id,
           lower(trim(regexp_replace(coalesce(r.name, ''), '\s+', ' ', 'g'))) as nm,
           split_part(lower(trim(coalesce(r.name, ''))), ' ', 1) as fn,
           right(regexp_replace(coalesce(r.phone, ''), '\D', '', 'g'), 9) as ph,
           nullif(lower(trim(coalesce(r.email, ''))), '') as em
    from public.waitlist_requests r
  ), c as materialized (
    select e.phorest_id, e.archived, e.mobile,
           trim(coalesce(e.first_name, '') || ' ' || coalesce(e.last_name, '')) as full_name,
           lower(trim(coalesce(e.first_name, ''))) as fn,
           right(regexp_replace(coalesce(e.mobile_norm, e.mobile, ''), '\D', '', 'g'), 9) as ph,
           lower(trim(e.email)) as em
    from public.phorest_client_emails e
  ), cand as (
    select w.id, c.phorest_id from w join c on c.ph = w.ph where length(w.ph) = 9
    union
    select w.id, c.phorest_id from w join c on c.em = w.em
    union
    select w.id, c.phorest_id from w join c on lower(c.full_name) = w.nm where w.nm <> ''
    union
    select w.id, c.phorest_id from w join c on c.fn = w.nm where w.nm <> '' and position(' ' in w.nm) = 0
  ), scored as (
    select w.id, c.phorest_id, c.full_name, c.mobile, c.archived,
           coalesce(lower(c.full_name) = w.nm or c.fn = w.fn
             or (length(w.fn) >= 4 and length(c.fn) <= 100 and length(w.fn) <= 100 and extensions.levenshtein(c.fn, w.fn) <= 1), false) as n,
           coalesce(length(w.ph) = 9 and c.ph = w.ph, false) as p,
           coalesce(c.em = w.em, false) as e
    from cand k join w on w.id = k.id join c on c.phorest_id = k.phorest_id
  ), best as (
    select distinct on (s.id) s.*,
           (select count(distinct x.phorest_id) from scored x where x.id = s.id and x.n) as named
    from scored s
    order by s.id, ((s.n and (s.p or s.e)) or (s.p and s.e)) desc, (s.p::int + s.e::int) desc, s.n desc, s.archived, s.phorest_id
  )
  select w.id,
         case when (b.n and (b.p or b.e)) or (b.p and b.e) then 'yes'
              when b.p or b.e or (b.n and b.named = 1) then 'unsure'
              else 'no' end,
         case when b.p or b.e or (b.n and b.named = 1)
              then concat_ws(', ', case when b.n then 'name' end, case when b.p then 'phone' end, case when b.e then 'email' end) end,
         case when b.p or b.e or (b.n and b.named = 1) then b.full_name end,
         case when b.p or b.e or (b.n and b.named = 1) then b.mobile end
  from w left join best b on b.id = w.id
$$;
revoke all on function public.waitlist_match() from public, anon, authenticated;

create or replace function public.waitlist_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare boss boolean;
begin
  if not public.waitlist_can_read() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  boss := coalesce((select m.level from public.dashboard_me() m limit 1), 0) >= 5;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', w.id, 'received_at', w.received_at, 'first_at', w.first_at, 'name', w.name, 'phone', w.phone, 'email', w.email,
      'salon', w.salon, 'service', w.service, 'stylist', w.stylist, 'wants', w.wants, 'notes', w.notes,
      'status', w.status, 'status_by', w.status_by, 'status_at', w.status_at, 'times_sent', w.times_sent,
      'match', m.match, 'match_on', m.match_on,
      'cb_name', case when boss then m.cb_name end, 'cb_phone', case when boss then m.cb_phone end
    ) order by w.received_at desc) from public.waitlist_requests w left join public.waitlist_match() m on m.id = w.id), '[]'::jsonb);
end $$;
