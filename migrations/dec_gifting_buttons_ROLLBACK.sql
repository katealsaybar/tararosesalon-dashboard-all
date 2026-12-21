-- dec_gifting_buttons_ROLLBACK.sql (21 Dec 2026). Puts the three Gifting button titles back as dec_blast_chats.sql had them.
delete from public.dec_blast_buttons where blast_id = 'dec-gifting';
insert into public.dec_blast_buttons (blast_id, title) values
  ('dec-gifting', 'I’d like to order a gift'), ('dec-gifting', 'Help me choose'), ('dec-gifting', 'Terms');
