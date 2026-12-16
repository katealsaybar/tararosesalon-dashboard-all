-- 16 Dec 2026 (Kate: "pano mo ba tinatrack yung nag book ahead", "diba dapat pinag babangga mo sya w/ phorest?"). Read only, counts only.
-- Supersedes the booked ahead FLAG rule in dec_blast_live_new_clients_only.sql. The flag (dec_blast_list.booked_ahead) was taken when the list was built, days before the send,
-- so it said nothing about WHEN a booking was made. Phorest does say: phorest_appointments.booked_at is Phorest's createdAt for every appointment (synced every few hours,
-- sync_appointments.py). The rule now compares each client's first send time (dec_send_jobs.sent_at) with that time:
--   pre = she had an appointment booked BEFORE the blast reached her, for a date from the send day on (her visit was already planned);
--   new = she has an appointment booked AFTER the blast reached her (any service, any date, a same day walk in counts);
--   Booked or came in = new, OR paid. Paid = any spend at the till (services and retail) from the send day, EXCEPT a client who is pre and not new.
-- phorest_appointments carries only an abbreviated name ("Karen S."), so the client is matched through client_id: sales_transaction_lines has both client_id and the full name.
-- Applies to dec_blast_live_core (blow-dry, smoothing, lost pages) and dec_results_core (smoothing page: "Booked a smoothing" = a new appointment whose service names smoothing, keratin etc.).
-- Limit: two real clients with the same name share a key and are treated as one (about 1 in 3 keys has more than one id in the sales history; they are merged, not dropped).
-- APPLIED on Supabase gvijxenafoowajqktqvd, 16 Dec 2026. Old versions saved in dec_sender_backup batch dec_blast_live_core_16dec_flagrule (flag rule), _16dec_anyspend, _16dec (original).
-- Read on 16 Dec 2026: blow-dry 2 booked, 0 paid; smoothing 96 booked, 61 paid, AED 62,085; lost 9 booked, 1 paid, AED 395. dec_blast_live_core runs in about 0.3 s.

-- Two DO blocks edit the live function text (an exception stops it if a step finds nothing to replace). They must run on the flag rule versions in this order.

insert into public.dec_sender_backup (batch, fn, def) select 'dec_blast_live_core_16dec_flagrule', 'dec_blast_live_core', pg_get_functiondef(oid) from pg_proc where proname = 'dec_blast_live_core' and pronamespace = 'public'::regnamespace;
insert into public.dec_sender_backup (batch, fn, def) select 'dec_blast_live_core_16dec_flagrule', 'dec_results_core', pg_get_functiondef(oid) from pg_proc where proname = 'dec_results_core' and pronamespace = 'public'::regnamespace;

-- Block 1: Phorest booking time in place of the flag.
do $$ declare d text; d2 text; begin
  select pg_get_functiondef(oid) into d from pg_proc where proname = 'dec_blast_live_core' and pronamespace = 'public'::regnamespace;
  d2 := regexp_replace(d, E'  pre as \\(.*?\\),\\n  bk as \\(.*?group by 1\\),\\n', '', 's');
  if d2 = d then raise exception 'step1'; end if; d := d2;
  d2 := replace(d, '(sent_at at time zone ''Asia/Dubai'')::date as sent_d from s order by fk, sent_at),',
    '(sent_at at time zone ''Asia/Dubai'')::date as sent_d, sent_at as sent_ts from s order by fk, sent_at),' || E'\n' ||
    '  apx as materialized (select public.stl_key_fold(public.stl_client_key(a.client_name)) as k, a.date, a.booked_at from public.phorest_appointments a where a.branch in (''SAA'', ''KCA'', ''MC'', ''AQ'') and a.date >= (select coalesce(min(sent_d), current_date) from fs)),' || E'\n' ||
    '  ap as (select fs.k, bool_or(x.booked_at < fs.sent_ts) as pre, bool_or(x.booked_at >= fs.sent_ts) as new from fs join apx x on x.k = fs.k and x.date >= fs.sent_d group by fs.k),');
  if d2 = d then raise exception 'step2'; end if; d := d2;
  d2 := replace(d, 'select fs.salon, (bk.k is not null) as ahead,', 'select fs.salon, coalesce(ap.new, false) as ahead,');
  if d2 = d then raise exception 'step3'; end if; d := d2;
  d2 := replace(d, 'from fs left join bk on bk.k = fs.k left join pay on pay.k = fs.k and fs.k not in (select k from pre))', 'from fs left join ap on ap.k = fs.k left join pay on pay.k = fs.k and not (coalesce(ap.pre, false) and not coalesce(ap.new, false)))');
  if d2 = d then raise exception 'step4'; end if;
  execute d2;
  select pg_get_functiondef(oid) into d from pg_proc where proname = 'dec_results_core' and pronamespace = 'public'::regnamespace;
  d2 := replace(d, '(sent_at at time zone ''Asia/Dubai'')::date as sent_d from s order by fk, sent_at),',
    '(sent_at at time zone ''Asia/Dubai'')::date as sent_d, sent_at as sent_ts from s order by fk, sent_at),' || E'\n' ||
    '  apx as materialized (select public.stl_key_fold(public.stl_client_key(a.client_name)) as k, a.date, a.booked_at, a.service from public.phorest_appointments a where a.branch in (''SAA'', ''KCA'', ''MC'', ''AQ'') and a.date >= (select coalesce(min(sent_d), current_date) from fs)),' || E'\n' ||
    '  ap as (select fs.k, bool_or(x.booked_at < fs.sent_ts) as pre, bool_or(x.booked_at >= fs.sent_ts) as new, bool_or(x.booked_at >= fs.sent_ts and x.service ~* ''(smooth|defrizz|keratin|liquid glass|frizz-free|straighten|sleek)'') as new_smooth from fs join apx x on x.k = fs.k and x.date >= fs.sent_d group by fs.k),');
  if d2 = d then raise exception 'r1'; end if; d := d2;
  d2 := regexp_replace(d, '\(coalesce\(bk\.smooth, false\) and not exists \(.*?\)\) as booked_smooth', 'coalesce(ap.new_smooth, false) as booked_smooth', 's');
  if d2 = d then raise exception 'r2'; end if; d := d2;
  d2 := regexp_replace(d, 'from fs left join bk on bk\.k = fs\.k left join pay on pay\.k = fs\.k and fs\.k not in \(.*?booked_ahead\)', 'from fs left join bk on bk.k = fs.k left join ap on ap.k = fs.k left join pay on pay.k = fs.k and not (coalesce(ap.pre, false) and not coalesce(ap.new, false))', 's');
  if d2 = d then raise exception 'r3'; end if;
  execute d2;
end $$;

-- Block 2: phorest_appointments.client_name is abbreviated ("Karen S."), so match through client_id (sales_transaction_lines holds both client_id and the full name).
do $$ declare d text; d2 text; fn text; begin
  foreach fn in array array['dec_blast_live_core', 'dec_results_core'] loop
    select pg_get_functiondef(oid) into d from pg_proc where proname = fn and pronamespace = 'public'::regnamespace;
    d2 := replace(d, 'public.stl_key_fold(public.stl_client_key(a.client_name)) as k, a.date', 'a.client_id, a.date');
    if d2 = d then raise exception 'a %', fn; end if; d := d2;
    d2 := replace(d, E'\n  ap as (select fs.k,', E'\n  idm as materialized (select distinct l.client_id, public.stl_key_fold(public.stl_client_key(l.client_name)) as k from public.sales_transaction_lines l where l.client_id in (select client_id from apx) and nullif(trim(l.client_name), \'\') is not null),\n  ap as (select fs.k,');
    if d2 = d then raise exception 'b %', fn; end if; d := d2;
    d2 := replace(d, 'from fs join apx x on x.k = fs.k and x.date >= fs.sent_d group by fs.k)', 'from fs join idm on idm.k = fs.k join apx x on x.client_id = idm.client_id and x.date >= fs.sent_d group by fs.k)');
    if d2 = d then raise exception 'c %', fn; end if;
    execute d2;
  end loop;
end $$;
