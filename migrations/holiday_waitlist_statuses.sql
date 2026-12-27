-- Holiday waiting list: two more statuses (Kate, 27 Dec 2026, asked for by the front desk).
--   convo    Ongoing convo: talking with her now, not booked yet
--   waiting  Waiting for reply: we messaged her, her turn to answer
-- Only widens what may be saved. No row is changed, and To call, Called, Booked and No answer work as before.
-- Run this before the page goes live, or picking a new status answers "Not saved".
-- Undo: migrations/holiday_waitlist_statuses_ROLLBACK.sql
alter table public.waitlist_requests drop constraint if exists waitlist_requests_status_check;
alter table public.waitlist_requests add constraint waitlist_requests_status_check check (status in ('todo', 'called', 'convo', 'waiting', 'booked', 'noans'));

create or replace function public.waitlist_set_status(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text;
begin
  if not public.waitlist_can_read() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  if p_status not in ('todo', 'called', 'convo', 'waiting', 'booked', 'noans') then raise exception 'Status must be todo, called, convo, waiting, booked or noans'; end if;
  select m.name into nm from public.dashboard_me() m limit 1;
  update public.waitlist_requests
     set status = p_status,
         status_by = case when p_status = 'todo' then null else coalesce(nm, public.kb_me_email()) end,
         status_at = case when p_status = 'todo' then null else now() end
   where id = p_id;
  if not found then raise exception 'No such request'; end if;
end $$;
