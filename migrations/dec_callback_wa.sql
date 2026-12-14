-- dec_callback_wa.sql (14 Dec 2026, Kate: "both", then "belle, hazel, rosette": tell the call centre on WhatsApp when a smoothing chat has had only automatic replies for 1 hour).
-- APPLIED on Supabase gvijxenafoowajqktqvd on 14 Dec 2026. INERT until Meta approves the template: nothing is queued while staff_wa_templates.approved is false.
--
-- What it does: every 10 minutes from 08:00 to 19:59 Dubai, dec_callback_notify() looks for chats marked Call back now (migrations/dec_phone_callback.sql: no person has answered, her first
--   message is over 60 minutes old, no booking from today on, not an opt-out) that the call centre has not been told about yet. For each one (5 a run at most) it queues ONE WhatsApp template
--   message to each person in dec_qa_config.callback_staff_ids through the same staff WhatsApp sender the Recruitment reminders use (_recruit_wa_queue, staff_wa_jobs, staff-wa-worker every minute,
--   kill switch staff_wa_config.enabled, send window staff_wa_config.hour_from and hour_to, daily cap). Each chat is told once: dec_chat_review.callback_notified_at.
--   A chat that gets a person's reply or a booking before the next run is not sent.
-- Recipients (staff_phones ids): 31 Christabelle Bustos, 36 Hazel Alcala, 94 Rosette Melosantos. Change with:  update dec_qa_config set callback_staff_ids = array[...] where id = 1;
-- Off switch:  update dec_qa_config set callback_wa_on = false where id = 1;      Stop the schedule:  select cron.unschedule('dec-callback-notify');
--
-- The Meta template, to be created in respond.io on the same channel as the Recruitment reminders (recruit_settings notify_channel_id), Utility, English (UK), footer Tara Rose Salons,
--   name tr_dec_callback_due. A variable may not start or end the body in Meta, hence the closing line.
--   Sample for the Meta form:  Hazel / Layla H. / Saadiyat / 2 hours / +971 50 000 0000
--   Then:  update public.staff_wa_templates set approved = true where key = 'dec_callback_due';     (only after Meta approves it)
insert into public.staff_wa_templates (key, kind, label, respond_name, language, body, footer, vars, sort) values
('dec_callback_due', 'campaign', 'Call back a smoothing chat (December)', 'tr_dec_callback_due', 'en_GB',
$b$Hi {{1}}, {{2}} ({{3}}) wrote to us about the December smoothing offer {{4}} ago, and only the automatic reply went out. Please call or message her today on {{5}}.

Thank you.$b$, 'Tara Rose Salons', array['first_name', 'client', 'salon', 'waited', 'phone'], 30)
on conflict (key) do nothing;

alter table public.dec_qa_config add column if not exists callback_wa_on boolean not null default true;
alter table public.dec_qa_config add column if not exists callback_staff_ids bigint[] not null default array[31, 36, 94]::bigint[];
alter table public.dec_chat_review add column if not exists callback_notified_at timestamptz;

create or replace function public.dec_callback_notify() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  cfg record; r record; res jsonb; hr int := extract(hour from now() at time zone 'Asia/Dubai')::int; told int := 0; waited text; mins int; nm text; ph text;
  salons jsonb := '{"SAA":"Saadiyat","KCA":"Khalifa City A","MC":"Motor City","AQ":"Al Quoz"}'::jsonb; lastres jsonb := '{}'::jsonb;
begin
  select * into cfg from dec_qa_config where id = 1;
  if not found or not cfg.callback_wa_on then return jsonb_build_object('told', 0, 'reason', 'off'); end if;
  if hr < 8 or hr >= 20 then return jsonb_build_object('told', 0, 'reason', 'outside hours'); end if;
  if not coalesce((select approved from staff_wa_templates where key = 'dec_callback_due'), false) then return jsonb_build_object('told', 0, 'reason', 'template_not_approved'); end if;
  for r in
    select c.id, c.client_name, c.salon, c.opened_at, c.contact_id, c.client_key,
           (select j.phone from dec_send_jobs j where j.contact_id = c.contact_id and not j.dry and not j.is_test and j.phone is not null order by j.id desc limit 1) as phone
    from dec_chat_review c
    where c.callback_notified_at is null and c.first_reply_mins is null and c.opened_at <= now() - interval '60 minutes' and not dec_qa_removal(c.msgs)
      and coalesce(c.topic, '') <> 'stop'
      and not exists (select 1 from client_bookings b where b.date >= (now() at time zone 'Asia/Dubai')::date and stl_key_fold(b.client_key) = stl_key_fold(c.client_key))
    order by c.opened_at limit 5
  loop
    ph := regexp_replace(coalesce(r.phone, ''), '\D', '', 'g');
    if length(ph) < 9 then continue; end if;
    mins := greatest(60, extract(epoch from now() - r.opened_at)::int / 60);
    waited := case when mins >= 2880 then (mins / 1440) || ' days' when mins >= 120 then (mins / 60) || ' hours' else '1 hour' end;
    nm := btrim(regexp_replace(coalesce(r.client_name, 'A client'), '[\r\n\t]+', ' ', 'g'));
    res := public._recruit_wa_queue('dec_callback_due', 'dec-callback-' || r.id, cfg.callback_staff_ids, array[nm, coalesce(salons ->> r.salon, r.salon, 'a salon'), waited, '+' || ph], null, 'Call back reminder', 0);
    lastres := res;
    if coalesce((res ->> 'queued')::int, 0) > 0 then
      update dec_chat_review set callback_notified_at = now() where id = r.id; told := told + 1;
    elsif res ->> 'reason' is not null then exit;   -- template or channel problem: try again next run
    else update dec_chat_review set callback_notified_at = now() where id = r.id;   -- nobody could be queued (already told, or no usable number): do not retry forever
    end if;
  end loop;
  return jsonb_build_object('told', told, 'last', lastres);
end $$;
revoke all on function public.dec_callback_notify() from public, anon, authenticated;

do $c$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'dec-callback-notify';
    perform cron.schedule('dec-callback-notify', '*/10 4-15 * * *', 'select public.dec_callback_notify()');   -- 08:00 to 19:59 Dubai
  end if;
end $c$;

-- the list shows when the call centre was told
create or replace function public.dec_qa_list(p_status text default 'all') returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare who text := public.blast_plan_guard_read(); cfg record;
begin
  select * into cfg from dec_qa_config where id = 1;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.opened_at desc) from (
    select c.id, c.client_name as n, c.salon, c.src, c.grp, c.opened_at, c.last_msg_at, c.first_reply_mins as fr, c.handled_mins as ht, c.score, c.outcome, c.note,
           (c.last_msg_at >= now() - make_interval(hours => cfg.quiet_hours)) as open_now, c.msg_count,
           (c.last_from = 'client') as waiting,
           exists (select 1 from public.client_bookings b where b.date >= (now() at time zone 'Asia/Dubai')::date
                   and public.stl_key_fold(b.client_key) = public.stl_key_fold(c.client_key) and b.services ~* '(smooth|defrizz|keratin|liquid glass)') as booked,
           exists (select 1 from public.client_bookings b where b.date >= (now() at time zone 'Asia/Dubai')::date
                   and public.stl_key_fold(b.client_key) = public.stl_key_fold(c.client_key)) as booked_any,
           c.topic,
           (select j.phone from public.dec_send_jobs j where j.contact_id = c.contact_id and not j.dry and not j.is_test and j.phone is not null order by j.id desc limit 1) as phone,
           (c.first_reply_mins is null and c.opened_at <= now() - interval '60 minutes' and not public.dec_qa_removal(c.msgs)
              and not exists (select 1 from public.client_bookings b where b.date >= (now() at time zone 'Asia/Dubai')::date
                              and public.stl_key_fold(b.client_key) = public.stl_key_fold(c.client_key))) as callback,
           c.opened_at + interval '60 minutes' as callback_due_at, c.callback_notified_at as cb_told,
           c.q, public.dec_qa_removal(c.msgs) as removal
    from dec_chat_review c) x
    where case coalesce(p_status, 'all') when 'waiting' then x.waiting when 'bk' then x.booked when 'nb' then (not x.waiting and not x.booked) when 'cb' then x.callback else true end), '[]'::jsonb);
end $$;
