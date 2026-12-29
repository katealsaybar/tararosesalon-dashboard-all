-- Undo of holiday_waitlist_lastsalon.sql: stop the job and put waitlist_list() back (the three columns are left, nothing else reads them).
select cron.unschedule('waitlist-lastsalon');
create or replace function public.waitlist_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare boss boolean;
begin
  if not public.waitlist_can_read() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  boss := public.client_book_can_read();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', w.id, 'received_at', w.received_at, 'first_at', w.first_at, 'name', w.name, 'phone', w.phone, 'email', w.email,
      'salon', w.salon, 'service', w.service, 'stylist', w.stylist, 'wants', w.wants, 'notes', w.notes,
      'status', w.status, 'status_by', w.status_by, 'status_at', w.status_at, 'times_sent', w.times_sent,
      'match', m.match, 'match_on', m.match_on,
      'cb_name', case when boss then m.cb_name end, 'cb_phone', case when boss then m.cb_phone end
    ) order by w.received_at desc) from public.waitlist_requests w left join public.waitlist_match() m on m.id = w.id), '[]'::jsonb);
end $$;
