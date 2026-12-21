-- Sell a gift: let the n8n ring-up detector send the card by itself (Kate, 21 Dec 2026: "auto-send next").
-- ADDITIVE ONLY: one new switch column and one new function. gift_send_request (the "I rang it up" tap) is not touched.
-- The switch gift_send_config.ringup_auto is OFF. Nothing is sent by the detector until Kate turns it on:
--   update gift_send_config set ringup_auto = true where id = 1;      (and back to false to stop it)
-- gift_ringup_send(code) is for the service role (n8n) only. It queues the same WhatsApp (and, if switched on, email) jobs as the tap, and only when ALL of these hold:
--   the gift is saved, the detector has recorded its Phorest ring-up (gift_ringup_seen), gift_send_config.enabled and ringup_auto are on, and the card PDF is already in the gift-cards bucket
--   (the Sell a gift page now saves it the moment the gift is saved). Otherwise it queues nothing and says why, and n8n tells Kate to send it by hand.
-- One live job per gift and channel (existing unique index), so a tap by hand and the detector can never both send.
-- Applied 21 Dec 2026 to project gvijxenafoowajqktqvd. ROLLBACK: migrations/gift_ringup_autosend_ROLLBACK.sql.

alter table public.gift_send_config add column if not exists ringup_auto boolean not null default false;

create or replace function public.gift_ringup_send(p_code text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.gifts; cfg public.gift_send_config; ph text; em text; j public.gift_send_jobs; wa jsonb := null; ml jsonb := null; file text;
begin
  select * into g from public.gifts where code = p_code and status = 'saved';
  if not found then return jsonb_build_object('state', 'nogift'); end if;
  if not exists (select 1 from public.gift_ringup_seen s where s.gift_id = g.id) then return jsonb_build_object('state', 'notseen'); end if;
  select * into cfg from public.gift_send_config where id = 1;
  if not cfg.enabled then return jsonb_build_object('state', 'off'); end if;
  if not cfg.ringup_auto then return jsonb_build_object('state', 'auto_off'); end if;
  file := p_code || '.pdf';
  if not exists (select 1 from storage.objects o where o.bucket_id = 'gift-cards' and o.name = file) then return jsonb_build_object('state', 'nofile'); end if;
  ph := public.gift_send_phone(g.giver_phone);
  em := nullif(btrim(coalesce(g.giver_email, '')), '');
  if em is not null and em !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then em := null; end if;

  if coalesce(cfg.template, '') <> '' then
    if ph is null then
      wa := jsonb_build_object('state', 'nophone');
    else
      j := null;
      insert into public.gift_send_jobs (gift_id, channel, phone, giver_name, first_name, expiry_text, file_path, dry, requested_by)
      values (g.id, 'whatsapp', ph, g.giver_name, coalesce(nullif(split_part(btrim(g.giver_name), ' ', 1), ''), 'there'),
              coalesce(to_char(g.expires_on, 'FMDD FMMonth YYYY'), g.expires_text, ''), file, cfg.dry_run, 'Automatic (Phorest ring-up)')
      on conflict (gift_id, channel) where status in ('queued', 'sending', 'sent') do nothing
      returning * into j;
      if j.id is null then
        select * into j from public.gift_send_jobs where gift_id = g.id and channel = 'whatsapp' and status in ('queued', 'sending', 'sent') order by id desc limit 1;
      end if;
      wa := jsonb_build_object('state', j.status, 'id', j.id);
    end if;
  end if;

  if cfg.email_enabled and em is not null then
    j := null;
    insert into public.gift_send_jobs (gift_id, channel, phone, email, giver_name, first_name, expiry_text, file_path, dry, requested_by)
    values (g.id, 'email', coalesce(ph, ''), em, g.giver_name, coalesce(nullif(split_part(btrim(g.giver_name), ' ', 1), ''), 'there'),
            coalesce(to_char(g.expires_on, 'FMDD FMMonth YYYY'), g.expires_text, ''), file, cfg.dry_run, 'Automatic (Phorest ring-up)')
    on conflict (gift_id, channel) where status in ('queued', 'sending', 'sent') do nothing
    returning * into j;
    if j.id is null then
      select * into j from public.gift_send_jobs where gift_id = g.id and channel = 'email' and status in ('queued', 'sending', 'sent') order by id desc limit 1;
    end if;
    ml := jsonb_build_object('state', j.status, 'id', j.id);
  end if;

  if wa is null and ml is null then return jsonb_build_object('state', 'off'); end if;
  return jsonb_build_object('state', case when wa is not null and wa ->> 'state' <> 'nophone' then wa ->> 'state' when ml is not null then ml ->> 'state' else wa ->> 'state' end,
                            'whatsapp', wa, 'email', ml);
end $$;

revoke all on function public.gift_ringup_send(text) from public, anon, authenticated;
grant execute on function public.gift_ringup_send(text) to service_role;
