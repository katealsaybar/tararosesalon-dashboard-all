-- Kate, 26 Dec 2026: "di pa rin sya searchable even for level 2". Team Home's search offers its own cards, and the holiday waiting list and
-- Client Book had none. Cards for Level 1 Front Desk and Call Centre ('Reception') and database levels 2 and up, as gift_team_home_doors.sql does.
-- This only decides who SEES the card; the pages ask the database themselves (waitlist_can_read, client_book_can_read).
-- Undo: delete from public.kb_sections where key in ('holiday-waitlist', 'client-book');
insert into public.kb_sections (key, dept, min_level, staff_dept, sort, skip_levels) values
  ('holiday-waitlist', 'Front Desk', 2, 'Reception', 59, '{}'),
  ('client-book', 'Front Desk', 2, 'Reception', 60, '{}')
on conflict (key) do update set dept = excluded.dept, min_level = excluded.min_level,
  staff_dept = excluded.staff_dept, sort = excluded.sort, skip_levels = excluded.skip_levels;
