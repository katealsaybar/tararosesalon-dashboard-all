-- Added value on Gift Vouchers, 21 Dec 2026 (Kate: "we need to add this to the gift tracker").
-- Rule agreed with Emma and Belle: until 24 December 2026 (the whole day, Dubai time), a Gift Voucher bought for AED 1,000 or more
-- carries 20% added value. Pay 1,000, the voucher is worth 1,200. Under 1,000 there is nothing extra.
--
-- amount        stays what was PAID and rung up in Phorest. The ring-up detector, the ring-up view and the December Results all match
--               and count this column, so none of them change.
-- value_amount  NEW: what the voucher is worth (the card shows this). Same as amount when there is no added value.
--
-- Changed functions: gift_save (stores value_amount, works it out on the server, the page cannot set it) and gift_tracker_get
-- (returns 'value'). Nothing else reads value_amount. Old gifts are backfilled with value_amount = amount.
-- Rollback: migrations/gift_added_value_ROLLBACK.sql

alter table public.gifts add column if not exists value_amount numeric check (value_amount is null or value_amount >= 0);
update public.gifts set value_amount = amount where value_amount is null;

-- The one place the rule lives on the server. 20% of the amount, to the whole dirham. Only vouchers (kind vo).
create or replace function public.gift_value_for(p_kind text, p_amount numeric, p_at timestamptz default now()) returns numeric
language sql immutable set search_path = '' as $$
  select case
    when p_kind = 'vo' and p_amount >= 1000 and p_at < timestamptz '2026-12-25 00:00:00+04' then p_amount + round(p_amount * 0.2)
    else p_amount end
$$;

create or replace function public.gift_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := public.kb_me_email();
  dept text := public.kb_staff_dept_for(public.kb_me_email());
  g public.gifts;
  amt numeric := coalesce(nullif(p ->> 'amount', '')::numeric, 0);
  k text := p ->> 'kind';
  val numeric := public.gift_value_for(p ->> 'kind', coalesce(nullif(p ->> 'amount', '')::numeric, 0), now());
begin
  if not public.gift_can_sell() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  if k = 'vo' and amt < 200 then raise exception 'A Gift Voucher starts at AED 200'; end if;
  if k = 'mm' and amt <> 499 then raise exception 'The Mix and Match gift is AED 499'; end if;
  if char_length(btrim(coalesce(p ->> 'giver_name', ''))) < 2 then raise exception 'The giver needs a name'; end if;
  if char_length(btrim(coalesce(p ->> 'receiver_name', ''))) < 2 then raise exception 'The gift needs the name of who it is for'; end if;
  begin
    insert into public.gifts (code, kind, item, label, amount, value_amount, use_at, hair_length, salon, via, sold_by, sold_by_email,
                              giver_name, giver_phone, giver_email, delivery_to, receiver_name, receiver_phone, receiver_email,
                              named, message, expires_text, expires_on)
    values (p ->> 'code', k, p ->> 'item', p ->> 'label', amt, val, nullif(p ->> 'use_at', ''), nullif(p ->> 'hair_length', ''), nullif(p ->> 'salon', ''),
            case when dept = 'Call Centre' then 'Call centre' else 'Front desk' end,
            nullif(left(btrim(coalesce(p ->> 'sold_by', '')), 80), ''), me,
            left(btrim(p ->> 'giver_name'), 80), left(btrim(coalesce(p ->> 'giver_phone', '')), 30), nullif(left(btrim(coalesce(p ->> 'giver_email', '')), 120), ''),
            p ->> 'delivery_to', left(btrim(p ->> 'receiver_name'), 80), nullif(left(btrim(coalesce(p ->> 'receiver_phone', '')), 30), ''),
            nullif(left(btrim(coalesce(p ->> 'receiver_email', '')), 120), ''),
            coalesce((p ->> 'named')::boolean, true), nullif(left(btrim(coalesce(p ->> 'message', '')), 140), ''),
            p ->> 'expires_text', nullif(p ->> 'expires_on', '')::date)
    returning * into g;
  exception when unique_violation then
    raise exception 'code_taken';
  end;
  insert into public.gift_events (gift_id, kind, by_email, by_name, salon, detail)
  values (g.id, 'saved', me, g.sold_by, g.salon, g.label || ', ' ||
          case when g.kind = 'ds' then '20% off'
               when g.value_amount is not null and g.value_amount <> g.amount then 'paid AED ' || g.amount::text || ', worth AED ' || g.value_amount::text || ' (added value)'
               else 'AED ' || g.amount::text end || '. ' || g.via || '.');
  return jsonb_build_object('id', g.id, 'code', g.code, 'sold_at', g.sold_at, 'value', g.value_amount);
end $$;

create or replace function public.gift_tracker_get() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.gift_can_read() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id, 'code', g.code, 'kind', g.kind, 'item', g.item, 'label', g.label, 'amount', g.amount, 'value', coalesce(g.value_amount, g.amount), 'use_at', g.use_at,
      'salon', g.salon, 'via', g.via, 'sold_by', g.sold_by, 'sold_at', g.sold_at, 'giver', g.giver_name, 'receiver', g.receiver_name,
      'delivery_to', g.delivery_to, 'named', g.named, 'has_message', g.message is not null, 'has_email', g.receiver_email is not null or g.giver_email is not null,
      'expires_text', g.expires_text, 'expires_on', g.expires_on, 'status', g.status,
      'events', coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'at', e.at, 'by', e.by_name, 'salon', e.salon, 'detail', e.detail) order by e.at)
                            from public.gift_events e where e.gift_id = g.id), '[]'::jsonb)
    ) order by g.sold_at desc) from public.gifts g where g.status = 'saved'), '[]'::jsonb);
end $$;

revoke all on function public.gift_value_for(text, numeric, timestamptz), public.gift_save(jsonb), public.gift_tracker_get() from public, anon;
grant execute on function public.gift_value_for(text, numeric, timestamptz) to authenticated, service_role;
grant execute on function public.gift_save(jsonb), public.gift_tracker_get() to authenticated;
