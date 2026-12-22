-- 22 Dec 2026 (Manila). December blasts: count only visits a client booked after the blast reached her.
-- The 16 Dec rule worked per CLIENT: one new booking after the blast let in everything she spent from the send day on, a visit she had booked before the blast included.
-- It also counted clients whose message failed, and one sale under every blast she was sent.
-- Now ONE function decides which days belong to which blast, dec_blast_credit(blast), and every December Results figure and pop-up reads it. The rule, per client and DAY:
--   1. the message was not refused (delivery is not 'failed');
--   2. a day with appointments counts only if the first of them was booked AFTER the blast reached her; a day already booked before it never counts;
--   3. a day with a sale and no appointment (walk in, retail) counts from the day AFTER the send, because a till sale has no time of day;
--   4. the day belongs to ONE blast: the last one that reached her before she booked. So the blasts can be added up.
-- Any service and retail still count, as before. What a client is worth (staff, vouchers, SKIP lines) is unchanged.
-- Clients were matched by name key here; dec_blast_credit_by_phone.sql replaced that with the phone number the same day.
-- Limits: a next visit she booked at the desk while in the salon looks the same as a booking the blast brought in.
-- Not changed: nl_results_core (the email newsletter), which still has the per client rule.
-- APPLIED on Supabase gvijxenafoowajqktqvd, 21 Dec 2026 23:09 UTC.
-- Old versions are saved in dec_sender_backup batch dec_blast_credit_22dec. Undo: dec_blast_credit_rule_ROLLBACK.sql.

create or replace function public.dec_blast_credit(p_blast text)
returns table(k text, d date, booked boolean)
language sql stable security definer set search_path to 'public' as $function$
  with
  al as materialized (
    select distinct on (z.b, z.k) z.b, z.k, z.sent_at, (z.sent_at at time zone 'Asia/Dubai')::date as sent_d
    from (select x.blast_id as b, public.stl_key_fold(x.client_key) as k, x.sent_at
          from public.dec_send_jobs x
          where x.blast_id like 'dec-%' and not x.is_test and not x.dry and x.status = 'sent' and x.retried_at is null and x.delivery is distinct from 'failed') z
    order by z.b, z.k, z.sent_at),
  me as materialized (select al.k, al.sent_at, al.sent_d from al where al.b = p_blast),
  ot as materialized (select al.k, al.sent_at, al.sent_d from al where al.b <> p_blast),
  apx as materialized (select a.client_id, a.date, a.booked_at from public.phorest_appointments a where a.branch in ('SAA', 'KCA', 'MC', 'AQ') and a.date >= (select coalesce(min(me.sent_d), current_date) from me)),
  idn as materialized (select distinct l.client_id, l.client_name from public.sales_transaction_lines l where l.client_id in (select apx.client_id from apx) and nullif(trim(l.client_name), '') is not null),
  idm as materialized (select distinct n.client_id, public.stl_key_fold(public.stl_client_key(n.client_name)) as k from idn n),
  ad as materialized (select me.k, x.date as d, min(x.booked_at) as bk from me join idm on idm.k = me.k join apx x on x.client_id = idm.client_id and x.date >= me.sent_d group by me.k, x.date),
  sn as materialized (select distinct l.client_name, l.date from public.sales_transaction_lines l where l.date > (select coalesce(min(me.sent_d), current_date) from me) and nullif(trim(l.client_name), '') is not null),
  sd as materialized (select distinct me.k, s.date as d from (select public.stl_key_fold(public.stl_client_key(sn.client_name)) as k, sn.date from sn) s join me on me.k = s.k and s.date > me.sent_d)
  select ad.k, ad.d, true from ad join me on me.k = ad.k
  where ad.bk >= me.sent_at
    and not exists (select 1 from ot where ot.k = ad.k and ot.sent_at > me.sent_at and ot.sent_at <= ad.bk)
  union all
  select sd.k, sd.d, false from sd join me on me.k = sd.k
  where not exists (select 1 from ad where ad.k = sd.k and ad.d = sd.d)
    and not exists (select 1 from ot where ot.k = sd.k and ot.sent_at > me.sent_at and ot.sent_d < sd.d)
$function$;
revoke all on function public.dec_blast_credit(text) from public, anon, authenticated;

insert into public.dec_sender_backup (batch, fn, def)
  select 'dec_blast_credit_22dec', p.proname, pg_get_functiondef(p.oid) from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('dec_blast_live_core', 'dec_blast_visits_core', 'dec_blast_offer_split_core', 'dec_blast_offer_drill_core', 'dec_blast_paid_drill_core', 'dec_results_core', 'dec_paid_drill', 'dec_booked_drill');

do $do$
declare d text; d2 text; fn text;
  o_ln text := 'from fs join sl on sl.k = fs.k and sl.date >= fs.sent_d)';
  n_ln text := 'from fs join cr on cr.k = fs.k join sl on sl.k = cr.k and sl.date = cr.d)';
  o_pre text := ' and not (coalesce(ap.pre, false) and not coalesce(ap.new, false))';
begin
  -- the five functions behind the overview and every blast page
  foreach fn in array array['dec_blast_live_core', 'dec_blast_visits_core', 'dec_blast_offer_split_core', 'dec_blast_offer_drill_core', 'dec_blast_paid_drill_core'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = fn and p.pronamespace = 'public'::regnamespace;
    d2 := regexp_replace(d, E'  apx as materialized \\([^\\n]*\\n  idn as [^\\n]*\\n  idm as [^\\n]*\\n  ap as [^\\n]*\\n',
      E'  cr as materialized (select c.k, c.d, c.booked from public.dec_blast_credit(p_blast) c),\n  ap as (select cr.k, bool_or(cr.booked) as new from cr group by cr.k),\n');
    if d2 = d then raise exception 'ap %', fn; end if; d := d2;
    d2 := replace(d, o_ln, n_ln); if d2 = d then raise exception 'ln %', fn; end if; d := d2;
    d2 := replace(d, o_pre, ''); if d2 = d then raise exception 'pre %', fn; end if;
    execute d2;
  end loop;
  -- the Smoothing page's own results
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = 'dec_results_core' and p.pronamespace = 'public'::regnamespace;
  d2 := regexp_replace(d, E'\n  ap as \\([^\\n]*\\n',
    E'\n  cr as materialized (select c.k, c.d, c.booked from public.dec_blast_credit(''dec-smoothing'') c),\n  ap as (select cr.k, bool_or(x.service ~* ''(smooth|defrizz|keratin|liquid glass|frizz-free|straighten|sleek)'') as new_smooth from cr join idm on idm.k = cr.k join apx x on x.client_id = idm.client_id and x.date = cr.d where cr.booked group by cr.k),\n');
  if d2 = d then raise exception 'ap results'; end if; d := d2;
  d2 := replace(d, o_ln, n_ln); if d2 = d then raise exception 'ln results'; end if; d := d2;
  d2 := replace(d, o_pre, ''); if d2 = d then raise exception 'pre results'; end if;
  execute d2;
  -- and the names behind its two figures
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = 'dec_paid_drill' and p.pronamespace = 'public'::regnamespace;
  d2 := replace(d, o_ln, 'from fs join public.dec_blast_credit(''dec-smoothing'') cr on cr.k = fs.k join sl on sl.k = cr.k and sl.date = cr.d)');
  if d2 = d then raise exception 'ln paid_drill'; end if;
  execute d2;
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = 'dec_booked_drill' and p.pronamespace = 'public'::regnamespace;
  d2 := replace(d, 'join apx x on x.client_id = idm.client_id and x.date >= fs.sent_d', 'join apx x on x.client_id = idm.client_id join public.dec_blast_credit(''dec-smoothing'') cr on cr.k = fs.k and cr.d = x.date and cr.booked');
  if d2 = d then raise exception 'booked_drill'; end if;
  execute d2;
end $do$;
