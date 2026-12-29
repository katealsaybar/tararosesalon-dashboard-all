-- Holiday waiting list: the salon number each client last messaged (Kate, 29 Dec 2026: "divide mo sya per last messaged salon number").
--   last_salon     SAA, KCA, MC, AQ, CC (the call centre number), none (no WhatsApp message from her), null (not read yet)
--   last_msg_at    when she sent that message
--   salon_checked  when respond.io was last asked
-- The edge function waitlist-lastsalon fills them, every 10 minutes (pg_cron job waitlist-lastsalon). It only reads respond.io.
-- ADDITIVE: three columns, one key, waitlist_list() gets two more fields. Undo: holiday_waitlist_lastsalon_ROLLBACK.sql
alter table public.waitlist_requests
  add column if not exists last_salon    text check (last_salon in ('SAA', 'KCA', 'MC', 'AQ', 'CC', 'none')),
  add column if not exists last_msg_at   timestamptz,
  add column if not exists salon_checked timestamptz;

insert into public.waitlist_settings (key, value)
values ('lastsalon_token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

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
      'last_salon', w.last_salon, 'last_msg_at', w.last_msg_at,
      'match', m.match, 'match_on', m.match_on,
      'cb_name', case when boss then m.cb_name end, 'cb_phone', case when boss then m.cb_phone end
    ) order by w.received_at desc) from public.waitlist_requests w left join public.waitlist_match() m on m.id = w.id), '[]'::jsonb);
end $$;

select cron.schedule('waitlist-lastsalon', '*/10 * * * *', $cmd$
  select net.http_post(
    url := 'https://gvijxenafoowajqktqvd.supabase.co/functions/v1/waitlist-lastsalon',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-key', (select value from public.waitlist_settings where key = 'lastsalon_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
$cmd$);
