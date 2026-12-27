-- Undo migrations/holiday_waitlist_match.sql: the list goes back to no Client Book match.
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
drop function if exists public.waitlist_match();
