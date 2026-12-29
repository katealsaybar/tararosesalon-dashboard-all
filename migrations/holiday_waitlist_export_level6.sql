-- Holiday waiting list: Google Sheets, Download CSV and Download XLSX are for Level 6 Backend only (Kate, 29 Dec 2026).
-- "Level 6" on screen is level 5 in the database. The page shows all three buttons only when this function answers.
-- Replaces the sheet_viewers email list of holiday_waitlist_sheet.sql. Undo: run waitlist_sheet_url() from that file again.
create or replace function public.waitlist_sheet_url() returns text
language sql stable security definer set search_path = '' as $$
  select u.value from public.waitlist_settings u
   where u.key = 'sheet_url' and public.kb_level() >= 5
$$;
