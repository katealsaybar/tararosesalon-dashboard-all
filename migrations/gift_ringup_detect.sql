-- Sell a gift: find the gifts that front desk or call centre have rung up in Phorest (Kate, 21 Dec 2026: "ring up: detects from phorest ... then confirm with respond.io who bought").
-- ADDITIVE ONLY: one new table and two new functions. Nothing existing is changed. Nothing is sent from here: the n8n workflow (docs/n8n-gift-ringup-detect.json) reads gift_ringup_due(),
-- asks respond.io whether the gifter is the one who asked for the gift, tells Kate, and then calls gift_ringup_mark() so the same gift is not announced twice.
-- Why it only notifies: the card PDF is made by the Sell a gift page (gift_send_request wants its file), so the card still goes when someone taps "I rang it up" on that page.
-- Phorest data arrives from the sales transaction PDFs a few times a day, so a ring-up is found after the next load, not at once.
-- Applied 21 Dec 2026 to project gvijxenafoowajqktqvd. ROLLBACK: migrations/gift_ringup_detect_ROLLBACK.sql.

create table if not exists public.gift_ringup_seen (
  gift_id     bigint primary key references public.gifts(id) on delete cascade,
  sale_key    text not null,
  sale_date   date,
  sale_branch text,
  sale_item   text,
  sale_total  numeric,
  seen_at     timestamptz not null default now()
);
alter table public.gift_ringup_seen enable row level security;   -- no policy: only the service role (n8n) and the functions below read or write it
revoke all on public.gift_ringup_seen from anon, authenticated;

-- A saved gift with no ring-up recorded yet, matched to a Phorest sale line:
--   voucher (kind vo): an item starting with "Voucher" for the same amount;  anything else, blow-dry packages (kind bd3, bd1) included: the gift's own Phorest item name (the gift page stores the exact till item).
--   Same receiver: the Phorest client's mobile ends in the same 9 digits as the receiver's number, or the names are the same letters. Sale on or after the day the gift was saved, not a refund, paid.
--   One sale line is used for one gift only.
create or replace function public.gift_ringup_due()
returns table (code text, kind text, item text, amount numeric, receiver_name text, receiver_phone text, giver_name text, giver_phone text, giver_email text,
               sale_key text, sale_date date, sale_branch text, sale_item text, sale_total numeric, sale_client text, matched_by text)
language sql stable security definer set search_path = '' as $$
  select g.code, g.kind, g.item, g.amount, g.receiver_name, g.receiver_phone, g.giver_name, g.giver_phone, g.giver_email,
         m.k, m.d, m.branch, m.item, m.total, m.client_name, m.how
  from public.gifts g
  join lateral (
    select l.sale_id || '|' || l.item as k, l.date as d, l.branch, l.item, l.total, l.client_name,
           case when right(regexp_replace(coalesce(p.mobile_norm, p.mobile, ''), '\D', '', 'g'), 9) = right(regexp_replace(coalesce(g.receiver_phone, ''), '\D', '', 'g'), 9)
                     and length(regexp_replace(coalesce(g.receiver_phone, ''), '\D', '', 'g')) >= 9 then 'phone' else 'name' end as how
    from public.sales_transaction_lines l
    left join lateral (select p2.mobile, p2.mobile_norm from public.phorest_client_emails p2 where p2.phorest_id = l.client_id order by p2.pulled_at desc limit 1) p on true
    where l.sale_id is not null
      and l.date >= (g.sold_at at time zone 'Asia/Dubai')::date
      and coalesce(l.net, 0) > 0 and l.item !~* 'refund'
      and ( (g.kind = 'vo' and l.item ~* '^voucher' and abs(coalesce(l.total, 0) - coalesce(g.amount, 0)) < 0.5)
         or (g.kind = 'bd' and l.item ~* 'unlimited blow')
         or (g.kind not in ('vo', 'bd') and coalesce(btrim(g.item), '') <> '' and l.item ilike '%' || btrim(g.item) || '%') )
      and ( ( length(regexp_replace(coalesce(g.receiver_phone, ''), '\D', '', 'g')) >= 9
              and right(regexp_replace(coalesce(p.mobile_norm, p.mobile, ''), '\D', '', 'g'), 9) = right(regexp_replace(coalesce(g.receiver_phone, ''), '\D', '', 'g'), 9) )
         or ( length(regexp_replace(lower(coalesce(g.receiver_name, '')), '[^a-z]', '', 'g')) >= 4
              and regexp_replace(lower(coalesce(l.client_name, '')), '[^a-z]', '', 'g') = regexp_replace(lower(g.receiver_name), '[^a-z]', '', 'g') ) )
      and not exists (select 1 from public.gift_ringup_seen s where s.sale_key = l.sale_id || '|' || l.item)
    order by l.date, l.id
    limit 1
  ) m on true
  where g.status = 'saved'
    and not exists (select 1 from public.gift_ringup_seen s where s.gift_id = g.id);
$$;

-- Records that the ring-up was found and announced, and writes a line on the gift's own timeline so the dashboard shows it. Safe to call twice.
create or replace function public.gift_ringup_mark(p_code text, p_sale_key text, p_sale_date date default null, p_branch text default null, p_item text default null, p_total numeric default null, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.gifts; n int;
begin
  select * into g from public.gifts where code = p_code and status = 'saved';
  if not found then return jsonb_build_object('marked', false, 'why', 'no such saved gift'); end if;
  insert into public.gift_ringup_seen (gift_id, sale_key, sale_date, sale_branch, sale_item, sale_total)
  values (g.id, p_sale_key, p_sale_date, p_branch, p_item, p_total) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('marked', false, 'why', 'already recorded'); end if;
  insert into public.gift_events (gift_id, kind, by_email, by_name, salon, detail)
  values (g.id, 'note', null, 'Phorest ring-up (automatic)', nullif(p_branch, ''),
          left('Rung up in Phorest' || coalesce(' on ' || p_sale_date::text, '') || coalesce(': ' || p_item, '') || coalesce(' (AED ' || p_total::text || ')', '') || coalesce('. ' || p_note, ''), 300));
  return jsonb_build_object('marked', true);
end $$;

revoke all on function public.gift_ringup_due() from public, anon, authenticated;
revoke all on function public.gift_ringup_mark(text, text, date, text, text, numeric, text) from public, anon, authenticated;
grant execute on function public.gift_ringup_due() to service_role;
grant execute on function public.gift_ringup_mark(text, text, date, text, text, numeric, text) to service_role;
