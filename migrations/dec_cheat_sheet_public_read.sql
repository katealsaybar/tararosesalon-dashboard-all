-- December offers cheat sheet, open with no sign-in (Kate, 16 Dec 2026, asked for it by name for /hub/dec-cheat-sheet?full=1).
-- One extra SELECT policy for the anon role, on that single object only. The bucket team-sheets stays private, no other file in it is readable, and nobody
-- without a login can write, change or delete anything. The signed-in page /hub/dec-cheat-sheet keeps its own access rule (kb_can_read) and the Replace button.
-- APPLIED on Supabase gvijxenafoowajqktqvd, 16 Dec 2026. Safe to run twice.
-- Roll back (sheet needs a login again): drop policy if exists team_sheets_public_read on storage.objects;  then put hub/dec-cheat-sheet.html back to the signed-in-only version.
drop policy if exists team_sheets_public_read on storage.objects;
create policy team_sheets_public_read on storage.objects for select to anon
  using (bucket_id = 'team-sheets' and name = 'latest/dec-cheat-sheet.html');
