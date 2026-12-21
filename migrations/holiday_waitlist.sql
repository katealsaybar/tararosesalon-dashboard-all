-- Holiday waiting list (Kate, 21 Dec 2026, Babel card #36 "Holiday Waiting List for January Bookings, Dec 24 to Jan 1").
-- Every entry of the old Gravity Forms "Waitlist form" (tararosesalon.com, form 2) is sent here by its Webhooks feed, through the
-- edge function waitlist-intake, and the call centre works through the list on the dashboard page hub/holiday-waitlist.
--
-- What it creates (all new, nothing existing is changed):
--   waitlist_requests     one row per client phone number: details from the form, a status, who changed it and when
--   waitlist_settings     one row, the key the form's webhook must send (made here, never in git; read it with
--                         select value from public.waitlist_settings where key = 'intake_token')
--   waitlist_can_read()   the same people as the Gift tracker: Level 2 and up, and Level 1 only in Front Desk or Call Centre
--   waitlist_list()       the list, for those people
--   waitlist_set_status() To call, Called, Booked, No answer, for those people
-- Both tables have row level security and no policy, so nothing reads or writes them except these functions and the
-- edge function (service role).
-- A client who sends the form twice is one row (matched on the last 9 digits of the phone): the newest details are kept and her
-- status stays, except No answer goes back to To call because she has come back.
--
-- Rollback: waitlist_rollback in migrations/holiday_waitlist_ROLLBACK.sql.

create table if not exists public.waitlist_requests (
  id            bigint generated always as identity primary key,
  received_at   timestamptz not null default now(),
  first_at      timestamptz not null default now(),
  gf_entry_id   text,
  name          text        not null check (char_length(name) <= 120),
  phone         text        not null check (char_length(phone) <= 40),
  phone_key     text        not null check (char_length(phone_key) between 7 and 15),
  email         text        check (email is null or char_length(email) <= 160),
  salon         text        check (salon is null or char_length(salon) <= 60),
  service       text        check (service is null or char_length(service) <= 160),
  stylist       text        check (stylist is null or char_length(stylist) <= 120),
  wants         text        check (wants is null or char_length(wants) <= 60),
  notes         text        check (notes is null or char_length(notes) <= 1000),
  status        text        not null default 'todo' check (status in ('todo', 'called', 'booked', 'noans')),
  status_by     text,
  status_at     timestamptz,
  times_sent    int         not null default 1
);
create unique index if not exists waitlist_requests_phone_key on public.waitlist_requests (phone_key);
create index if not exists waitlist_requests_received on public.waitlist_requests (received_at desc);
alter table public.waitlist_requests enable row level security;

create table if not exists public.waitlist_settings (
  key   text primary key,
  value text not null
);
alter table public.waitlist_settings enable row level security;
insert into public.waitlist_settings (key, value)
values ('intake_token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

create or replace function public.waitlist_can_read() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when public.kb_level() >= 2 then true
      when public.kb_level() = 1 then coalesce(public.kb_staff_dept_for(public.kb_me_email()) in ('Front Desk', 'Call Centre'), false)
      else false end), false)
$$;

create or replace function public.waitlist_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.waitlist_can_read() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', w.id, 'received_at', w.received_at, 'first_at', w.first_at, 'name', w.name, 'phone', w.phone, 'email', w.email,
      'salon', w.salon, 'service', w.service, 'stylist', w.stylist, 'wants', w.wants, 'notes', w.notes,
      'status', w.status, 'status_by', w.status_by, 'status_at', w.status_at, 'times_sent', w.times_sent
    ) order by w.received_at desc) from public.waitlist_requests w), '[]'::jsonb);
end $$;

create or replace function public.waitlist_set_status(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text;
begin
  if not public.waitlist_can_read() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  if p_status not in ('todo', 'called', 'booked', 'noans') then raise exception 'Status must be todo, called, booked or noans'; end if;
  select m.name into nm from public.dashboard_me() m limit 1;
  update public.waitlist_requests
     set status = p_status,
         status_by = case when p_status = 'todo' then null else coalesce(nm, public.kb_me_email()) end,
         status_at = case when p_status = 'todo' then null else now() end
   where id = p_id;
  if not found then raise exception 'No such request'; end if;
end $$;

revoke all on function public.waitlist_can_read(), public.waitlist_list(), public.waitlist_set_status(bigint, text) from public, anon;
grant execute on function public.waitlist_list(), public.waitlist_set_status(bigint, text) to authenticated;
