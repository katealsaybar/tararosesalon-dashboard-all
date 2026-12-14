-- December offers cheat sheet for the call centre and reception (Kate, 14 Dec 2026). hub/dec-cheat-sheet.html shows one internal HTML file,
-- latest/dec-cheat-sheet.html in the private Storage bucket team-sheets. Nothing of the sheet is in this repo, which is public.
-- WHO MAY OPEN IT: kb_sections 'dec-cheat-sheet' below. Level 1 Front Desk and Call Centre staff (staff_dept 'Reception'), and database levels 2 and up
-- (the same rule as the Price List). The bucket read policy uses the same kb_can_read, so the file is exactly as private as the page.
-- WHO MAY CHANGE IT: database level 5 only (Level 6 on screen). The page has a "Replace the sheet" button for that level; nobody else can write to the bucket.
-- APPLIED on Supabase gvijxenafoowajqktqvd, 14 Dec 2026. Safe to run twice.
-- Roll back: delete from public.kb_sections where key = 'dec-cheat-sheet'; drop the four team_sheets_* policies; delete the bucket team-sheets from Storage.

insert into public.kb_sections (key, dept, min_level, staff_dept, sort, skip_levels) values
  ('dec-cheat-sheet', 'Front Desk', 2, 'Reception', 58, '{}')
on conflict (key) do update set dept = excluded.dept, min_level = excluded.min_level,
  staff_dept = excluded.staff_dept, sort = excluded.sort, skip_levels = excluded.skip_levels;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-sheets', 'team-sheets', false, 10485760, array['text/html'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types, public = false;

drop policy if exists team_sheets_read on storage.objects;
create policy team_sheets_read on storage.objects for select to authenticated
  using (bucket_id = 'team-sheets' and (select public.kb_can_read('dec-cheat-sheet')));

drop policy if exists team_sheets_add on storage.objects;
create policy team_sheets_add on storage.objects for insert to authenticated
  with check (bucket_id = 'team-sheets' and (select public.kb_level()) = 5);

drop policy if exists team_sheets_change on storage.objects;
create policy team_sheets_change on storage.objects for update to authenticated
  using (bucket_id = 'team-sheets' and (select public.kb_level()) = 5)
  with check (bucket_id = 'team-sheets' and (select public.kb_level()) = 5);

drop policy if exists team_sheets_remove on storage.objects;
create policy team_sheets_remove on storage.objects for delete to authenticated
  using (bucket_id = 'team-sheets' and (select public.kb_level()) = 5);
