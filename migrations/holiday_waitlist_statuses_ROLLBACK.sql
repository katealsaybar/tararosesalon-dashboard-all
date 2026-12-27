-- Undo migrations/holiday_waitlist_statuses.sql. Put the old page back first.
-- Stops with an error, changing nothing, if any request still has a new status: move those to another status by hand first.
begin;
alter table public.waitlist_requests drop constraint if exists waitlist_requests_status_check;
alter table public.waitlist_requests add constraint waitlist_requests_status_check check (status in ('todo', 'called', 'booked', 'noans'));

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
commit;
