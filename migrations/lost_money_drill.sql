-- Kate, 1 Dec 2026: the money figures on Lost Client Blasts open the clients behind them ("not clickable numbers? pls fix").
-- READ ONLY. Creates one function, lost_money_drill, and changes nothing else. NOT APPLIED until Kate says so.
--
-- It uses the SAME rules as lost_campaign_money (migrations/lost_campaign_money_visit_rule.sql), so every list adds up to the figure that opened it:
--   actual  = every messaged client with sales since her first message, one row each, spent in AED. The rows add up to Actual spend.
--   came    = the same, only the clients who count as Came in (a visit that follows the visit rule). The rows count to Came in.
--   proj    = the clients booked from today on, with the projected AED of her booked services. The rows add up to Projected spend.
-- p_bucket narrows actual or came to one line of "what they bought": hair_services, hair_treat, beauty_services, retail_hair, retail_beauty, retail, other.
-- p_branch = the branch she was messaged from ('all' for every branch). p_type = smoothing, colour or due (null for all messages).
-- Matches the LIVE lost_campaign_money (31 Oct limit on bookings, day_spend_ok on visits, keratin under hair treatments), checked 1 Dec 2026.
-- Same guard as lost_campaign_money: whoever can see the figure can open the list. Rows are capped at 1,000 (total says how many there are).

create or replace function public.lost_money_drill(p_metric text, p_branch text default 'all', p_type text default null, p_bucket text default null)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare out jsonb;
begin
  if lost_send_level() < 3 then raise exception 'Level 3 and above'; end if;
  if p_metric not in ('actual', 'came', 'proj') then raise exception 'Unknown list'; end if;
  with sent as (
    select f.client_key as k, f.branch, f.qtype, f.sent_at
    from public.lost_send_flags f
    where f.status = 'sent' and (nullif(p_type, '') is null or f.qtype = p_type)),
  fs as (select distinct on (k) k, branch, qtype, (sent_at at time zone 'Asia/Dubai')::date as d0 from sent order by k, sent_at),
  sl as (
    select s.date, s.item, s.total, public.stl_key_fold(public.stl_client_key(s.client_name)) as k,
           (coalesce(s.employee_name, '') !~* '^\s*business\M' and s.client_name !~* '\mstaff\M'
            and public.stl_item_kind(s.item) not in ('non_sale', 'voucher')
            and (bool_or(nullif(trim(s.payment_raw), '') is not null) over (partition by s.branch, s.date, s.sale_id) and s.day_spend_ok)) as vis_ok
    from public.sales_transaction_lines s
    where s.date >= (select min(d0) from fs) and nullif(trim(s.client_name), '') is not null),
  ln as (select fs.k, fs.branch, fs.qtype, fs.d0, sl.item, sl.total, sl.vis_ok, sl.date from fs join sl on sl.k = fs.k and sl.date >= fs.d0),
  cl as (select * from public.item_classes(coalesce((select array_agg(distinct item) from ln), '{}'::text[]))),
  bt as (select public.stl_name_key(product) as k, bool_or(brand ~* '(matis|image skin|pca skin|xitronix|nouveau|iolite|kinetics|alessandro|madi international|^luk\M|luke''s food)') as beauty
         from public.stock_levels group by 1),
  ac as (
    select ln.k, ln.branch, ln.qtype, ln.d0, ln.total, ln.vis_ok, ln.date,
           case c.family when 'colour' then 'hair_services' when 'cut' then 'hair_services' when 'extensions' then 'hair_services'
                         when 'treat' then 'hair_treat' when 'keratin' then 'hair_treat' when 'beauty' then 'beauty_services' when 'nails' then 'beauty_services'
                         when 'retail' then case when bt.k is not null then (case when bt.beauty then 'retail_beauty' else 'retail_hair' end)
                                                 when ln.item ~* '(\mopi\M|\mlash|\mnail|cuticle|facial|sheet mask|\mpeel\M|nutrient toner|\mspf|ormedic|\mskin\M|\meyes\M|papaya mask)' then 'retail_beauty'
                                                 else 'retail_hair' end
                         else 'other' end as b
    from ln join cl c on c.item = ln.item left join bt on bt.k = public.stl_name_key(ln.item)
    where c.category <> 'SKIP' and c.family <> 'skip'),
  -- One row per client: what she paid since the first message (all of it, or one line of what she bought), and whether the visit rule counts her as Came in.
  ak as (
    select k, branch, qtype, d0, sum(total) as spent, bool_or(vis_ok) as vis, count(distinct date) as days, max(date) as last_d
    from ac
    where coalesce(nullif(p_bucket, ''), '') = '' or b = p_bucket or (p_bucket = 'retail' and b in ('retail_hair', 'retail_beauty'))
    group by k, branch, qtype, d0),
  paid as (
    select * from ak
    where (coalesce(p_branch, 'all') = 'all' or branch = p_branch)
      and (case when p_metric = 'came' then spent > 0 and vis else spent <> 0 end)),
  -- Projected: the same pricing as lost_campaign_money (the median each service charged in the last 120 days, VAT in).
  bk as (
    select distinct on (f.client_key) f.client_key as k, f.branch, f.qtype
    from public.lost_send_flags f where f.booked and exists (select 1 from public.client_bookings b0 where public.stl_key_fold(b0.client_key) = f.client_key and b0.date >= current_date and b0.date <= date '2026-10-31') and (nullif(p_type, '') is null or f.qtype = p_type) order by f.client_key, f.sent_at desc),
  pr as (
    select s.item, percentile_cont(0.5) within group (order by s.total) as med
    from public.sales_transaction_lines s
    where s.date >= current_date - 120 and s.total > 0 and s.item !~* '^\s*(deposit|outstanding balance payment)'
    group by s.item having count(*) >= 3),
  pl as (
    select bk.k, bk.branch, bk.qtype, b.date, trim(sv) as svc
    from bk
    join public.client_bookings b on public.stl_key_fold(b.client_key) = bk.k and b.date >= current_date and b.date <= date '2026-10-31'
    cross join lateral unnest(string_to_array(b.services, ', ')) as sv
    where nullif(trim(sv), '') is not null),
  pp as (select pl.*, pr.med from pl left join pr on pr.item = pl.svc),
  pj as (
    select k, branch, qtype, count(distinct date) as appts, min(date) as next_d, coalesce(sum(med), 0) as proj, count(*) filter (where med is null) as unpriced
    from pp where coalesce(p_branch, 'all') = 'all' or branch = p_branch group by k, branch, qtype),
  rows_ as (
    select * from (
      select initcap(k) as client, branch, qtype, to_char(d0, 'YYYY-MM-DD') as d, round(spent)::int as spent, days, to_char(last_d, 'YYYY-MM-DD') as last_d,
             null::int as appts, null::int as proj, null::int as unpriced, null::text as next_d, spent as ord
      from paid where p_metric in ('actual', 'came')
      union all
      select initcap(k), branch, qtype, null, null, null, null, appts::int, round(proj)::int, unpriced::int, to_char(next_d, 'YYYY-MM-DD'), proj
      from pj where p_metric = 'proj') u
    order by ord desc nulls last, client limit 1000)
  select jsonb_build_object('total', (select count(*) from (select 1 from paid where p_metric in ('actual', 'came') union all select 1 from pj where p_metric = 'proj') t),
           'per_client', true, 'money', true, 'metric', p_metric,
           'sum', (select round(coalesce(sum(spent), 0)) from paid where p_metric in ('actual', 'came')) + (select round(coalesce(sum(proj), 0)) from pj where p_metric = 'proj'),
           'rows', coalesce((select jsonb_agg(to_jsonb(r) - 'ord') from rows_ r), '[]'::jsonb))
  into out;
  return out;
end $function$;
revoke all on function public.lost_money_drill(text, text, text, text) from public, anon;
grant execute on function public.lost_money_drill(text, text, text, text) to authenticated;
