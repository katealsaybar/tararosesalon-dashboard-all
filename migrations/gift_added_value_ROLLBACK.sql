-- Undo gift_added_value.sql: put gift_save and gift_tracker_get back as they were, then drop the helper and the column.
-- (Gifts already saved keep their amount; only the stored "value" is lost.)

create or replace function public.gift_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := public.kb_me_email();
  dept text := public.kb_staff_dept_for(public.kb_me_email());
  g public.gifts;
  amt numeric := coalesce(nullif(p ->> 'amount', '')::numeric, 0);
  k text := p ->> 'kind';
begin
  if not public.gift_can_sell() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  if k = 'vo' and amt < 200 then raise exception 'A Gift Voucher starts at AED 200'; end if;
  if k = 'mm' and amt <> 499 then raise exception 'The Mix and Match gift is AED 499'; end if;
  if char_length(btrim(coalesce(p ->> 'giver_name', ''))) < 2 then raise exception 'The giver needs a name'; end if;
  if char_length(btrim(coalesce(p ->> 'receiver_name', ''))) < 2 then raise exception 'The gift needs the name of who it is for'; end if;
  begin
    insert into public.gifts (code, kind, item, label, amount, use_at, hair_length, salon, via, sold_by, sold_by_email,
                              giver_name, giver_phone, giver_email, delivery_to, receiver_name, receiver_phone, receiver_email,
                              named, message, expires_text, expires_on)
    values (p ->> 'code', k, p ->> 'item', p ->> 'label', amt, nullif(p ->> 'use_at', ''), nullif(p ->> 'hair_length', ''), nullif(p ->> 'salon', ''),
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
  values (g.id, 'saved', me, g.sold_by, g.salon, g.label || ', ' || case when g.kind = 'ds' then '20% off' else 'AED ' || g.amount::text end || '. ' || g.via || '.');
  return jsonb_build_object('id', g.id, 'code', g.code, 'sold_at', g.sold_at);
end $$;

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

revoke all on function public.gift_save(jsonb), public.gift_tracker_get() from public, anon;
grant execute on function public.gift_save(jsonb), public.gift_tracker_get() to authenticated;

drop function if exists public.gift_value_for(text, numeric, timestamptz);
alter table public.gifts drop column if exists value_amount;
