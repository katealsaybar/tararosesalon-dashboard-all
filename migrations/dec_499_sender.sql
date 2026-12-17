-- December sender: add the AED 499 Mix and Match so it can be PRACTICE-SENT from each salon's own number (Kate, 17 Dec 2026: "i-add na yung 499 sa sender").
--
-- The 499 is launched by each salon from its own WhatsApp, not from the site, so this does NOT queue or send it to any client:
--   * no dec_blast_list rows exist for dec-499, so nothing can be queued for it;
--   * dec_send_config is not touched (the sender stays pointed where it is, on or off as it is);
--   * the only way to use the new definition is dec_send_test_blast(), which writes ONE test job to Kate's saved test number.
--
-- ADDITIVE: one row in dec_blast_defs (on conflict do nothing) and one new function. Nothing existing is replaced.
-- Text: tr_dec_mixmatch_499 body, exact text of docs/DEC-2026-499-MIXMATCH-TEMPLATE-DRAFT.md section 1 (Approved on 572200 and on the Saadiyat, Khalifa City A and Al Quoz numbers, checked in respond.io 17 Dec 2026).
-- Pictures: the Abu Dhabi picture is the row's image_url (Saadiyat, Khalifa City A); Al Quoz gets the Dubai picture in dec_send_test_blast(). Both say "Bought and used by 24 December".
-- Needs assets/dec-blasts/dec-499-abu-dhabi.png and dec-499-dubai-al-quoz.png to be live on trk-salon-os.com before a practice send can show the picture.
-- ROLLBACK: dec_499_sender_ROLLBACK.sql.

set lock_timeout = '3s';

insert into public.dec_blast_defs (blast_id, label, tpl, language, image_url, header_image, params_mode, line, body_text, tpl_ok, not_before, min_from, min_to, cross_rules, note, updated_by)
values (
  'dec-499',
  '499 Mix and Match (salon numbers)',
  'tr_dec_mixmatch_499',
  'en_GB',
  'https://trk-salon-os.com/assets/dec-blasts/dec-499-abu-dhabi.png',
  true,
  'name_salons',
  'Mix and Match: any 3 beauty services for AED 499, bought and used by 24 December, launched by each salon from its own WhatsApp',
  E'Hi {{1}}, it’s Tara Rose {{2}}.\n\nPick any 3 from our beauty list for AED 499, from massage and nails to lashes, brows and waxing.\n\nBought and used by 24 December. Not available to clients who were already booked when we sent this message. You are welcome to give it as a gift, also to someone in another emirate.\n\nTap below to see the list for your salon, or to book your picks.\n\nWe see you.',
  true,
  date '2026-12-17',
  660,
  1080,
  false,
  'Added 17 Dec 2026 for the practice send only. The 499 is launched by each salon from its own WhatsApp, not from the site, and there is no dec_blast_list for it, so nothing can be queued. Picture: Abu Dhabi here, Al Quoz gets the Dubai picture in dec_send_test_blast(). ROLLBACK: dec_499_sender_ROLLBACK.sql.',
  'Kate, 17 Dec 2026 (added by Claude, nothing sent)'
)
on conflict (blast_id) do nothing;

-- One practice message of a blast's template to Kate's own saved test number, from one salon's own number. Level 5 only.
-- Same rules as dec_send_route_test (the job waits until sending is on and not paused; with dry run on it goes through the queue and nothing is posted),
-- but it takes the blast as an argument, so it does not depend on which blast the sender is pointed at. Never a client: the phone is always cfg.test_phone.
create or replace function public.dec_send_test_blast(p_salon text, p_blast text) returns bigint
language plpgsql security definer set search_path = public as $$
declare cfg dec_send_config; d dec_blast_defs; r dec_send_route; who text := dec_send_guard(); new_id bigint; img text;
begin
  select * into cfg from dec_send_config where id = 1;
  select * into d from dec_blast_defs where blast_id = p_blast;
  if not found then raise exception 'There is no blast definition for %', p_blast; end if;
  select * into r from dec_send_route where salon = p_salon;
  if not found then raise exception 'Unknown salon'; end if;
  if p_blast = 'dec-499' and p_salon not in ('SAA', 'KCA', 'AQ') then raise exception 'Motor City does not honour the 499 Mix and Match'; end if;
  if cfg.test_phone is null then raise exception 'No test number is saved yet'; end if;
  img := case when p_blast = 'dec-499' and p_salon = 'AQ' then 'https://trk-salon-os.com/assets/dec-blasts/dec-499-dubai-al-quoz.png' else d.image_url end;
  insert into dec_send_jobs (wave, client_key, client_name, salon, grp, phone, channel_id, tpl, language, params, body_text, image_url, dry, is_test, requested_by, blast_id)
  values ('Test', 'test-' || gen_random_uuid(), 'Test', p_salon, 'test', cfg.test_phone, r.channel_id, d.tpl, d.language,
          case d.params_mode when 'name_salons' then array['Kate', 'Salons'] else array['Kate'] end,
          case when d.body_text is null then dec_send_render('Kate', 'Salons') else replace(replace(d.body_text, '{{1}}', 'Kate'), '{{2}}', 'Salons') end,
          img, cfg.dry_run, true, who || ' (practice from ' || r.label || ', ' || p_blast || ')', d.blast_id)
  returning id into new_id;
  return new_id;
end $$;

revoke all on function public.dec_send_test_blast(text, text) from public, anon;
grant execute on function public.dec_send_test_blast(text, text) to authenticated, service_role;
