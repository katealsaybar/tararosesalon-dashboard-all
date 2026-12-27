-- Holiday waiting list Google Sheet (Kate, 22 Dec 2026). The sheet reads the list through the edge function waitlist-sheet.
--   waitlist_settings 'sheet_token'    the key in the sheet's link (made here, never in git)
--   waitlist_settings 'sheet_url'      where the sheet is (written by hand)
--   waitlist_settings 'sheet_viewers'  emails, comma separated, who see the Google Sheets button (written by hand)
--   waitlist_sheet_url()               the sheet's address for those people, null for everyone else
-- Undo: drop function public.waitlist_sheet_url(); delete from public.waitlist_settings where key like 'sheet_%';
--       and delete the edge function waitlist-sheet.
insert into public.waitlist_settings (key, value)
values ('sheet_token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

create or replace function public.waitlist_sheet_url() returns text
language sql stable security definer set search_path = '' as $$
  select u.value
    from public.waitlist_settings u, public.waitlist_settings v
   where u.key = 'sheet_url' and v.key = 'sheet_viewers'
     and public.waitlist_can_read()
     and lower(public.kb_me_email()) = any (string_to_array(lower(replace(v.value, ' ', '')), ','))
$$;
revoke all on function public.waitlist_sheet_url() from public, anon;
grant execute on function public.waitlist_sheet_url() to authenticated;
