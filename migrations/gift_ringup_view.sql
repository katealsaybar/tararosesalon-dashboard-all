-- Gift tracker: show on the dashboard whether each saved gift has been rung up in Phorest (Kate, 21 Dec 2026: "doon na lang sa dashboard").
-- ADDITIVE ONLY: two read-only functions. Nothing is written, nothing is sent, gift_tracker_get and the tables are not touched.
--   gift_ringup_view_raw()  service role only. For every saved gift: the Phorest sale line it matches (same rule as gift_ringup_due), or none. Used to test.
--   gift_ringup_view()      Front Desk, Call Centre and Leadership (the same people as the tracker). Calls the raw one. Returns only the sale's date, item, amount and salon, never the Phorest client.
-- A gift the n8n detector already recorded shows the sale it recorded. Phorest sales are loaded a few times a day, so "not rung up yet" can be a few hours behind.
-- Applied 21 Dec 2026 to project gvijxenafoowajqktqvd. ROLLBACK: migrations/gift_ringup_view_ROLLBACK.sql.

create or replace function public.gift_ringup_view_raw()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'code', g.code, 'recorded', s.gift_id is not null,
           'found', coalesce(s.gift_id is not null, false) or m.k is not null,
           'date', coalesce(s.sale_date, m.d), 'item', coalesce(s.sale_item, m.item), 'total', coalesce(s.sale_total, m.total), 'branch', coalesce(s.sale_branch, m.branch)
         ) order by g.sold_at desc), '[]'::jsonb)
  from public.gifts g
  left join public.gift_ringup_seen s on s.gift_id = g.id
  left join lateral (
    select l.sale_id || '|' || l.item as k, l.date as d, l.item, l.total, l.branch
    from public.sales_transaction_lines l
    left join lateral (select p2.mobile, p2.mobile_norm from public.phorest_client_emails p2 where p2.phorest_id = l.client_id order by p2.pulled_at desc limit 1) p on true
    where s.gift_id is null
      and l.sale_id is not null
      and l.date >= (g.sold_at at time zone 'Asia/Dubai')::date
      and coalesce(l.net, 0) > 0 and l.item !~* 'refund'
      and ( (g.kind = 'vo' and l.item ~* '^voucher' and abs(coalesce(l.total, 0) - coalesce(g.amount, 0)) < 0.5)
         or (g.kind = 'bd' and l.item ~* 'unlimited blow')
         or (g.kind not in ('vo', 'bd') and coalesce(btrim(g.item), '') <> '' and l.item ilike '%' || btrim(g.item) || '%') )
      and ( ( length(regexp_replace(coalesce(g.receiver_phone, ''), '\D', '', 'g')) >= 9
              and right(regexp_replace(coalesce(p.mobile_norm, p.mobile, ''), '\D', '', 'g'), 9) = right(regexp_replace(coalesce(g.receiver_phone, ''), '\D', '', 'g'), 9) )
         or ( length(regexp_replace(lower(coalesce(g.receiver_name, '')), '[^a-z]', '', 'g')) >= 4
              and regexp_replace(lower(coalesce(l.client_name, '')), '[^a-z]', '', 'g') = regexp_replace(lower(g.receiver_name), '[^a-z]', '', 'g') ) )
      and not exists (select 1 from public.gift_ringup_seen s2 where s2.sale_key = l.sale_id || '|' || l.item and s2.gift_id <> g.id)
    order by l.date, l.id
    limit 1
  ) m on true
  where g.status = 'saved';
$$;

create or replace function public.gift_ringup_view()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.gift_can_read() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  return public.gift_ringup_view_raw();
end $$;

revoke all on function public.gift_ringup_view_raw() from public, anon, authenticated;
grant execute on function public.gift_ringup_view_raw() to service_role;
revoke all on function public.gift_ringup_view() from public, anon;
grant execute on function public.gift_ringup_view() to authenticated;
