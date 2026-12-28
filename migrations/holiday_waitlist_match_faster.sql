-- Holiday waiting list: the Client Book match reads faster (Kate, 28 Dec 2026: "pa fix ako beh ang tagal mag load").
-- Same rules and same answers as migrations/holiday_waitlist_match.sql. Before, all 45,000 clients were prepared and then searched four times;
-- now one pass keeps only the clients who share a phone, email or name with a request, and the rules run on those.
-- No row is changed. Undo: run the waitlist_match() part of migrations/holiday_waitlist_match.sql again.
create or replace function public.waitlist_match()
returns table (id bigint, match text, match_on text, cb_name text, cb_phone text)
language sql stable security definer set search_path = '' as $$
  with w as materialized (
    select r.id,
           lower(trim(regexp_replace(coalesce(r.name, ''), '\s+', ' ', 'g'))) as nm,
           split_part(lower(trim(coalesce(r.name, ''))), ' ', 1) as fn,
           right(regexp_replace(coalesce(r.phone, ''), '\D', '', 'g'), 9) as ph,
           nullif(lower(trim(coalesce(r.email, ''))), '') as em
    from public.waitlist_requests r
  ), hit as materialized (
    select distinct e.phorest_id
    from public.phorest_client_emails e
    where right(regexp_replace(coalesce(e.mobile_norm, e.mobile, ''), '\D', '', 'g'), 9) = any (array(select w.ph from w where length(w.ph) = 9))
       or lower(trim(e.email)) = any (array(select w.em from w where w.em is not null))
       or lower(trim(coalesce(e.first_name, '') || ' ' || coalesce(e.last_name, ''))) = any (array(select w.nm from w where w.nm <> ''))
       or lower(trim(coalesce(e.first_name, ''))) = any (array(select w.nm from w where w.nm <> '' and position(' ' in w.nm) = 0))
  ), c as materialized (
    select e.phorest_id, e.archived, e.mobile,
           trim(coalesce(e.first_name, '') || ' ' || coalesce(e.last_name, '')) as full_name,
           lower(trim(coalesce(e.first_name, ''))) as fn,
           right(regexp_replace(coalesce(e.mobile_norm, e.mobile, ''), '\D', '', 'g'), 9) as ph,
           lower(trim(e.email)) as em
    from public.phorest_client_emails e
    where e.phorest_id in (select h.phorest_id from hit h)
  ), cand as (
    select w.id, c.phorest_id from w join c on c.ph = w.ph where length(w.ph) = 9
    union
    select w.id, c.phorest_id from w join c on c.em = w.em
    union
    select w.id, c.phorest_id from w join c on lower(c.full_name) = w.nm where w.nm <> ''
    union
    select w.id, c.phorest_id from w join c on c.fn = w.nm where w.nm <> '' and position(' ' in w.nm) = 0
  ), scored as materialized (
    select w.id, c.phorest_id, c.full_name, c.mobile, c.archived,
           coalesce(lower(c.full_name) = w.nm or c.fn = w.fn
             or (length(w.fn) >= 4 and length(c.fn) <= 100 and length(w.fn) <= 100 and extensions.levenshtein(c.fn, w.fn) <= 1), false) as n,
           coalesce(length(w.ph) = 9 and c.ph = w.ph, false) as p,
           coalesce(c.em = w.em, false) as e
    from cand k join w on w.id = k.id join c on c.phorest_id = k.phorest_id
  ), named as (
    select s.id, count(distinct s.phorest_id) as named from scored s where s.n group by s.id
  ), best as (
    select distinct on (s.id) s.*, coalesce(d.named, 0) as named
    from scored s left join named d on d.id = s.id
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
