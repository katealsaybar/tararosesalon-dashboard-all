-- 22 Dec 2026. Second half of dec_blast_credit_rule.sql: who the client is now comes from the PHONE NUMBER the blast was sent to, not from her name.
-- Why: a check against the raw data (phone to Phorest client id) found 12 clients counted because someone with the same full name, but another number, had come in,
-- and 4 clients missed. The day rule itself (booked after the blast, last blast wins) is unchanged.
-- Also: the 499 Mix and Match service list now has LVL, gel polish, leg wax and arm wax, which are on the offer but were not matched by name.
-- Limit: a client with a second Phorest record under another number is counted only for the record with the blasted number.
-- Undo: dec_blast_credit_by_phone_ROLLBACK.sql (goes back to dec_blast_credit_rule.sql).

insert into public.dec_sender_backup (batch, fn, def)
  select 'dec_blast_credit_phone_22dec', p.proname, pg_get_functiondef(p.oid) from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('dec_blast_credit', 'dec_blast_live_core', 'dec_blast_visits_core', 'dec_blast_offer_split_core', 'dec_blast_offer_drill_core', 'dec_blast_paid_drill_core', 'dec_results_core', 'dec_paid_drill', 'dec_booked_drill');

drop function public.dec_blast_credit(text);
create function public.dec_blast_credit(p_blast text)
returns table(k text, d date, booked boolean, cid text)
language sql stable security definer set search_path to 'public' as $function$
  with
  al as materialized (
    select distinct on (x.blast_id, x.phone) x.blast_id as b, x.phone, public.stl_key_fold(x.client_key) as k, x.sent_at, (x.sent_at at time zone 'Asia/Dubai')::date as sent_d
    from public.dec_send_jobs x
    where x.blast_id like 'dec-%' and not x.is_test and not x.dry and x.status = 'sent' and x.retried_at is null and x.delivery is distinct from 'failed'
    order by x.blast_id, x.phone, x.sent_at),
  me as materialized (select al.phone, al.k, al.sent_at, al.sent_d from al where al.b = p_blast),
  ot as materialized (select al.phone, al.sent_at, al.sent_d from al where al.b <> p_blast),
  ids as materialized (select distinct e.mobile_norm as phone, e.phorest_id as cid from public.phorest_client_emails e where e.mobile_norm in (select me.phone from me)),
  ad as materialized (select me.phone, a.date as d, min(a.booked_at) as bk from me join ids on ids.phone = me.phone join public.phorest_appointments a on a.client_id = ids.cid
    where a.branch in ('SAA', 'KCA', 'MC', 'AQ') and a.date >= me.sent_d group by me.phone, a.date),
  sd as materialized (select distinct me.phone, l.date as d from me join ids on ids.phone = me.phone join public.sales_transaction_lines l on l.client_id = ids.cid
    where l.date > me.sent_d and l.date >= (select min(m2.sent_d) from me m2)),
  dy as (
    select ad.phone, ad.d, true as booked from ad join me on me.phone = ad.phone
    where ad.bk >= me.sent_at
      and not exists (select 1 from ot where ot.phone = ad.phone and ot.sent_at > me.sent_at and ot.sent_at <= ad.bk)
    union all
    select sd.phone, sd.d, false from sd join me on me.phone = sd.phone
    where not exists (select 1 from ad where ad.phone = sd.phone and ad.d = sd.d)
      and not exists (select 1 from ot where ot.phone = sd.phone and ot.sent_at > me.sent_at and ot.sent_d < sd.d))
  select me.k, dy.d, dy.booked, ids.cid from dy join me on me.phone = dy.phone join ids on ids.phone = dy.phone
$function$;
revoke all on function public.dec_blast_credit(text) from public, anon, authenticated;

do $do$
declare d text; d2 text; fn text; b text; j jsonb; tot numeric := 0; n int := 0; dup int;
  o_key text := 'public.stl_key_fold(public.stl_client_key(l.client_name)) as k, l.';
  o_jn text := 'join sl on sl.k = cr.k and sl.date = cr.d';
  o_re text := '|lash|brow|nail|scalp)';
begin
  foreach fn in array array['dec_blast_live_core', 'dec_blast_visits_core', 'dec_blast_offer_split_core', 'dec_blast_offer_drill_core', 'dec_blast_paid_drill_core', 'dec_results_core', 'dec_paid_drill'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = fn and p.pronamespace = 'public'::regnamespace;
    d2 := replace(d, o_key, 'l.client_id as cid, l.'); if d2 = d then raise exception 'key %', fn; end if; d := d2;
    d2 := replace(d, o_jn, 'join sl on sl.cid = cr.cid and sl.date = cr.d'); if d2 = d then raise exception 'join %', fn; end if; d := d2;
    d := replace(d, 'select c.k, c.d, c.booked from', 'select c.k, c.d, c.booked, c.cid from');
    if fn in ('dec_blast_offer_split_core', 'dec_blast_offer_drill_core') then
      d2 := replace(d, o_re, '|lash|brow|nail|scalp|lvl|gel polish|\mleg\M|\marm\M)'); if d2 = d then raise exception 're %', fn; end if; d := d2;
    end if;
    if fn = 'dec_results_core' then
      d2 := replace(d, 'from cr join idm on idm.k = cr.k join apx x on x.client_id = idm.client_id and x.date = cr.d', 'from cr join apx x on x.client_id = cr.cid and x.date = cr.d');
      if d2 = d then raise exception 'ap results'; end if; d := d2;
    end if;
    execute d;
  end loop;
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = 'dec_booked_drill' and p.pronamespace = 'public'::regnamespace;
  d2 := replace(d, 'join idm on idm.k = fs.k join apx x on x.client_id = idm.client_id join public.dec_blast_credit(''dec-smoothing'') cr on cr.k = fs.k and cr.d = x.date and cr.booked',
    'join public.dec_blast_credit(''dec-smoothing'') cr on cr.k = fs.k and cr.booked join apx x on x.client_id = cr.cid and x.date = cr.d');
  if d2 = d then raise exception 'booked_drill'; end if;
  execute d2;
  -- Checks: this whole script is undone if one fails.
  select count(*) into dup from (select c.cid, c.d from (values ('dec-smoothing'), ('dec-blowdry'), ('dec-499'), ('dec-lost'), ('dec-lapsed'), ('dec-gifting')) v(b), lateral public.dec_blast_credit(v.b) c group by 1, 2 having count(*) > 1) z;
  if dup > 0 then raise exception 'a client day sits in two blasts: %', dup; end if;
  foreach b in array array['dec-smoothing', 'dec-blowdry', 'dec-499', 'dec-lost', 'dec-lapsed', 'dec-gifting'] loop
    j := public.dec_blast_paid_drill_core(b); tot := tot + (j->>'aed')::numeric; n := n + (j->>'total')::int;
  end loop;
  if tot not between 61500 and 63500 or n not between 95 and 100 then raise exception 'not the figures from the raw check: AED %, % clients', tot, n; end if;
end $do$;
