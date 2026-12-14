-- December 2026 gift sales (Kate, 14 Dec 2026): the till page "Sell a gift" and the manager page "Gift tracker".
-- APPLIED on Supabase gvijxenafoowajqktqvd on 14 Dec 2026 after Kate said yes: two tables and six functions, row level security on, no policies.
--
-- Who may do what (the same Levels the rest of the site checks, old numbers: 1 staff, 2 leadership, 5 owner):
--   Sell a gift  (gift_save, gift_cancel): Level 1 only if the person is Front Desk or Call Centre, and everyone from Level 2 up.
--   Gift tracker (gift_tracker_get):        Level 2 and up.
--   Typed steps  (gift_event_add: sent, used, note): Level 2 and up; the seller may also mark their own gift as sent.
-- The message a giver writes is never returned by gift_tracker_get. Both tables have row level security and no policies,
-- so nothing reads or writes them except these functions.
--
-- Undo everything: drop function public.gift_save(jsonb), public.gift_cancel(text), public.gift_tracker_get(),
--   public.gift_event_add(text, text, text, text), public.gift_can_sell(), public.gift_can_read();
--   drop table public.gift_events, public.gifts;

create table if not exists public.gifts (
  id            bigint generated always as identity primary key,
  code          text        not null unique check (code ~ '^TRG-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  kind          text        not null check (kind in ('vo', 'mm', 'bd3', 'bd1', 't3', 't5', 'ds', 'lp')),
  item          text        not null,                 -- the exact Phorest item name the till rings up
  label         text        not null,                 -- what the page and the card call it
  amount        numeric     not null default 0 check (amount >= 0),
  use_at        text,                                 -- Mix and Match 499: the salon it will be used at
  hair_length   text,                                 -- blow-dry package: Short, Medium, Long or X-long
  salon         text        not null check (salon in ('SAA', 'KCA', 'MC', 'AQ')),
  via           text        not null default 'Front desk' check (via in ('Front desk', 'Call centre')),
  sold_by       text,
  sold_by_email text        not null,
  sold_at       timestamptz not null default now(),
  giver_name    text        not null,
  giver_phone   text        not null,
  giver_email   text,
  delivery_to   text        not null check (delivery_to in ('rcv', 'giv')),
  receiver_name text        not null,
  receiver_phone text,
  receiver_email text,
  named         boolean     not null default true,    -- show the giver's name on the card
  message       text        check (message is null or char_length(message) <= 140),
  expires_text  text        not null,
  expires_on    date,                                 -- null when the date is not fixed (courses: six months from the first visit)
  status        text        not null default 'saved' check (status in ('saved', 'cancelled'))
);
create index if not exists gifts_sold_at_idx on public.gifts (sold_at desc);
alter table public.gifts enable row level security;   -- no policies: read and written through the functions below only

create table if not exists public.gift_events (
  id        bigint generated always as identity primary key,
  gift_id   bigint      not null references public.gifts (id) on delete cascade,
  at        timestamptz not null default now(),
  kind      text        not null check (kind in ('saved', 'sent', 'used', 'note', 'cancelled')),
  by_email  text,
  by_name   text,
  salon     text        check (salon is null or salon in ('SAA', 'KCA', 'MC', 'AQ')),
  detail    text        check (detail is null or char_length(detail) <= 300)
);
create index if not exists gift_events_gift_idx on public.gift_events (gift_id, at);
alter table public.gift_events enable row level security;

-- Who may sell: Level 2 and up, or a Level 1 Front Desk or Call Centre person.
create or replace function public.gift_can_sell() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when public.kb_level() >= 2 then true
      when public.kb_level() = 1 then coalesce(public.kb_staff_dept_for(public.kb_me_email()) in ('Front Desk', 'Call Centre'), false)
      else false end), false)
$$;

-- Who may read the tracker and type a step: Level 2 and up.
create or replace function public.gift_can_read() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.kb_level() >= 2, false)
$$;

-- Save one gift. p carries: code, kind, item, label, amount, use_at, hair_length, salon, sold_by, giver_name, giver_phone, giver_email,
-- delivery_to, receiver_name, receiver_phone, receiver_email, named, message, expires_text, expires_on. The seller is always the signed-in person.
-- Returns {id, code, sold_at}. A code that is already taken raises 'code_taken': the page makes a new one and tries again.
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
    values (p ->> 'code', k, p ->> 'item', p ->> 'label', amt, nullif(p ->> 'use_at', ''), nullif(p ->> 'hair_length', ''), p ->> 'salon',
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

-- Take a gift form back (the Undo on the till page). The person who saved it, within 2 hours, or Level 5 any time.
create or replace function public.gift_cancel(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.gifts; me text := public.kb_me_email();
begin
  select * into g from public.gifts where code = p_code and status = 'saved';
  if not found then raise exception 'No such gift'; end if;
  if not (public.kb_level() = 5 or (g.sold_by_email = me and g.sold_at > now() - interval '2 hours')) then
    raise exception 'Only the person who saved it can take it back, within 2 hours';
  end if;
  update public.gifts set status = 'cancelled' where id = g.id;
  insert into public.gift_events (gift_id, kind, by_email, detail) values (g.id, 'cancelled', me, 'Gift form taken back.');
end $$;

-- The tracker: every gift with its steps. Level 2 and up. The giver's message is not in it.
create or replace function public.gift_tracker_get() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.gift_can_read() then raise exception 'Leadership and up only'; end if;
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

-- A typed step on a gift: 'sent' (the card went out), 'used' (it was redeemed, with the salon) or 'note'. Level 2 and up.
create or replace function public.gift_event_add(p_code text, p_kind text, p_detail text default null, p_salon text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.gifts; me text := public.kb_me_email(); nm text;
begin
  if p_kind not in ('sent', 'used', 'note') then raise exception 'Step must be sent, used or note'; end if;
  select * into g from public.gifts where code = p_code and status = 'saved';
  if not found then raise exception 'No such gift'; end if;
  -- Level 2 and up may add any step; the person who sold the gift may mark their own gift as sent.
  if not (public.gift_can_read() or (p_kind = 'sent' and g.sold_by_email = me)) then raise exception 'Leadership and up only'; end if;
  select m.name into nm from public.dashboard_me() m limit 1;
  insert into public.gift_events (gift_id, kind, by_email, by_name, salon, detail)
  values (g.id, p_kind, me, nm, nullif(p_salon, ''), nullif(left(btrim(coalesce(p_detail, '')), 300), ''));
end $$;

revoke all on function public.gift_can_sell(), public.gift_can_read(), public.gift_save(jsonb), public.gift_cancel(text),
  public.gift_tracker_get(), public.gift_event_add(text, text, text, text) from public, anon;
grant execute on function public.gift_save(jsonb), public.gift_cancel(text), public.gift_tracker_get(),
  public.gift_event_add(text, text, text, text) to authenticated;
