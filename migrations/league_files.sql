-- Team Home: League standings (Kate, 3 Dec 2026). /hub/leagues shows the Stylist, Junior and Beautician league pages as a PDF and a PNG.
-- An n8n workflow ("League PDFs to dashboard") reads the league tabs of the month's TRS UAE TRACK sheet, renders them and uploads
-- latest/stylists|juniors|beauticians .pdf|.png into the private Storage bucket league-files, overwriting the last run. It uploads with the
-- service-role key (which skips these policies), so only READ is granted here. Nothing of the files is in this repo (public).
--
-- WHO MAY OPEN IT: min_level below. Inside the database the numbers are 1 staff, 2 leadership, 3 executives and marketing, 4 accounts,
-- 5 owner (shown to people as Level 2 to 6, see KB.lvNo in hub/hub.js). 2 = Leadership and up. Use 1 to open it to every stylist and
-- beautician; change BOTH numbers (the insert and the policy) if you move it.
-- Run in the Supabase SQL editor. Safe to run twice.

insert into public.kb_sections (key, dept, min_level, staff_dept, sort) values
  ('leagues', 'Numbers', 2, null, 94)
on conflict (key) do update set dept = excluded.dept, min_level = excluded.min_level,
  staff_dept = excluded.staff_dept, sort = excluded.sort;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('league-files', 'league-files', false, 10485760, array['application/pdf', 'image/png'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types, public = false;

drop policy if exists league_files_read on storage.objects;
create policy league_files_read on storage.objects for select to authenticated
  using (bucket_id = 'league-files' and (select public.kb_can_read('leagues'))
         and (select public.kb_level()) >= 2);
