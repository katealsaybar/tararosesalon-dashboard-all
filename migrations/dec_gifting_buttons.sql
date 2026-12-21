-- dec_gifting_buttons.sql (21 Dec 2026, Kate: "make sure ... na alam pa rin natin kung alin ang inorder nila" for clients who got 2 blasts).
-- dec_blast_buttons holds the button titles of each December blast; supabase/functions/dec-blast-chats reads it to recognise a TAP and to tie it to a blast.
-- The Gifting rows were from an earlier design ("I’d like to order a gift", "Help me choose", "Terms"). The approved template tr_dec_gifting_v2 on channel 572200
-- (read in respond.io on 21 Dec 2026) has Gift Voucher, Gift a Friend and More gift ideas, and the reply workflow "Dec gifting - button replies" matches those three.
-- "Help me choose" is also a Lost 999 and Lapse 999 button, so keeping it on Gifting made a tap on it ambiguous between three blasts.
-- Counts only, no change to dec_send_jobs, the sender or respond.io. Rollback: migrations/dec_gifting_buttons_ROLLBACK.sql.
delete from public.dec_blast_buttons where blast_id = 'dec-gifting';
insert into public.dec_blast_buttons (blast_id, title) values
  ('dec-gifting', 'Gift Voucher'), ('dec-gifting', 'Gift a Friend'), ('dec-gifting', 'More gift ideas');
