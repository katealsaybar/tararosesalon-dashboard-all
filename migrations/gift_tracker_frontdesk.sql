-- APPLIED on Supabase gvijxenafoowajqktqvd on 15 Dec 2026 after Kate said yes (gift_can_read now follows gift_can_sell; gift_tracker_get and gift_event_add follow it).
-- Front Desk and Call Centre (Level 1) may open the Gift tracker and add its steps (sent, used, note), the same people who may already
-- sell a gift. Until now the tracker and its steps were Level 2 and up (the seller could only mark their own gift as sent).
-- One rule is changed: gift_can_read() becomes the same rule as gift_can_sell(). gift_tracker_get() and gift_event_add() already ask
-- gift_can_read(), so they follow. Only the error words change in those two. Nothing else changes: the giver's message, phone and email
-- are still not returned by gift_tracker_get(), and gift_save, gift_cancel and the tables are not touched.
-- Rollback: put gift_can_read() back to  select coalesce(public.kb_level() >= 2, false)  and the two messages back to 'Leadership and up only'.

create or replace function public.gift_can_read() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.gift_can_sell()
$$;

create or replace function public.gift_tracker_get() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.gift_can_read() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id, 'code', g.code, 'kind', g.kind, 'item', g.item, 'label', g.label, 'amount', g.amount, 'use_at', g.use_at,
      'salon', g.salon, 'via', g.via, 'sold_by', g.sold_by, 'sold_at', g.sold_at, 'giver', g.giver_name, 'receiver', g.receiver_name,
      'delivery_to', g.delivery_to, 'named', g.named, 'has_message', g.message is not null, 'has_email', g.receiver_email is not null or g.giver_email is not null,
      'expires_text', g.expires_text, 'expires_on', g.expires_on, 'status', g.status,
      'events', coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'at', e.at, 'by', e.by_name, 'salon', e.salon, 'detail', e.detail) order by e.at)
                            from public.gift_events e where e.gift_id = g.id), '[]'::jsonb)
    ) order by g.sold_at desc) from public.gifts g where g.status = 'saved'), '[]'::jsonb);
end $$;

create or replace function public.gift_event_add(p_code text, p_kind text, p_detail text default null, p_salon text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.gifts; me text := public.kb_me_email(); nm text;
begin
  if p_kind not in ('sent', 'used', 'note') then raise exception 'Step must be sent, used or note'; end if;
  select * into g from public.gifts where code = p_code and status = 'saved';
  if not found then raise exception 'No such gift'; end if;
  if not public.gift_can_read() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  select m.name into nm from public.dashboard_me() m limit 1;
  insert into public.gift_events (gift_id, kind, by_email, by_name, salon, detail)
  values (g.id, p_kind, me, nm, nullif(p_salon, ''), nullif(left(btrim(coalesce(p_detail, '')), 300), ''));
end $$;

revoke all on function public.gift_can_read(), public.gift_tracker_get(), public.gift_event_add(text, text, text, text) from public, anon;
grant execute on function public.gift_tracker_get(), public.gift_event_add(text, text, text, text) to authenticated;
