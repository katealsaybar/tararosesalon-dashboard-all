-- Kate, 15 Dec 2026: "ndi naman sya accessible sa tools ng call centre or front desk".
-- Sell a gift and Gift tracker (hub/gift-sell, hub/gift-tracker) had no Team Home door, so Call Centre and Reception staff had nothing to tap.
-- This adds the two doors the same way dec-cheat-sheet has one: Level 1 Front Desk and Call Centre (staff_dept 'Reception') and database levels 2 and up.
-- The pages still ask the database themselves (gift_can_sell / gift_can_read), so this only decides who SEES the card.
-- APPLIED on Supabase gvijxenafoowajqktqvd on 15 Dec 2026 after Kate said yes. Roll back: delete from public.kb_sections where key in ('gift-sell', 'gift-tracker');
insert into public.kb_sections (key, dept, min_level, staff_dept, sort, skip_levels) values
  ('gift-sell', 'Front Desk', 2, 'Reception', 56, '{}'),
  ('gift-tracker', 'Front Desk', 2, 'Reception', 57, '{}')
on conflict (key) do update set dept = excluded.dept, min_level = excluded.min_level,
  staff_dept = excluded.staff_dept, sort = excluded.sort, skip_levels = excluded.skip_levels;
