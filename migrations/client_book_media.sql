-- Client Book (Kate, 3 Dec 2026): the parts of a Phorest client profile the notes pull left out, so they are kept before the Zenoti move.
-- "should be in here, the dashboard": photos (the picture files themselves), reviews, consultation forms (with the signature) and patch tests.
-- APPLIED 3 Dec 2026 on the dashboard database (gvijxenafoowajqktqvd) with Kate's word. Checked after: 4 tables, bucket private, policy cbk_media_read,
-- the four tables in push_tables(), no grants to anon or authenticated, client_book_extras granted to authenticated only.
--
--   Four tables, one row per photo / review / form / patch test, keyed (branch, phorest_id, id) like phorest_visit_notes. branch is 'UAE' or 'BAH'.
--   RLS on and NO grants to anon or authenticated: nobody reads them directly. The loader writes through push_insert / push_replace (push pass) and the
--   page reads through client_book_extras below, which refuses anyone under Level 5.
--   push_tables()   the four tables added to the list the push functions accept
--   client-book-media   private storage bucket for the pictures (1600 px JPEG). Only a Level 5 user can read it (policy cbk_media_read); files go in through the
--                       edge function client-media-ingest, which checks the push pass, so nothing public can write to it.
--   client_book_extras(p_branch, p_id)   one call for the card: photos (with the storage path), reviews, forms and patch tests. Level 5 only. Read only.
-- Safe to run twice.

create table if not exists public.phorest_client_photos (
  branch text not null, phorest_id text not null, photo_id text not null,
  taken_on date, is_before boolean, is_shareable boolean, file_path text, bytes integer, pulled_at date,
  primary key (branch, phorest_id, photo_id));
create table if not exists public.phorest_client_reviews (
  branch text not null, phorest_id text not null, review_id text not null,
  rating integer, visit_date date, review_text text, salon text, services text[], staff text, pulled_at date,
  primary key (branch, phorest_id, review_id));
create table if not exists public.phorest_client_forms (
  branch text not null, phorest_id text not null, form_id text not null,
  title text, status text, created_at timestamp, updated_at timestamp, visit_date date, salon text, service text, staff text,
  signature text, content jsonb, pulled_at date,
  primary key (branch, phorest_id, form_id));
create table if not exists public.phorest_patch_tests (
  branch text not null, phorest_id text not null, test_id text not null,
  tested_on date, tested_at timestamp, description text, result text, expired boolean, archived boolean, salon text, staff text, pulled_at date,
  primary key (branch, phorest_id, test_id));
alter table public.phorest_client_photos  enable row level security;
alter table public.phorest_client_reviews enable row level security;
alter table public.phorest_client_forms   enable row level security;
alter table public.phorest_patch_tests    enable row level security;
revoke all on public.phorest_client_photos, public.phorest_client_reviews, public.phorest_client_forms, public.phorest_patch_tests from anon, authenticated;

create or replace function public.push_tables()
returns text[]
language sql immutable
as $function$
  select array['sales_transaction_lines','staff_financial_totals','phorest_staff_daily',
               'staff_utilisation','financial_totals','stock_order_lines','client_contacts',
               'phorest_staff_rebooking','client_bookings','stock_levels','phorest_client_emails',
               'phorest_client_branches','phorest_client_notes','phorest_visit_notes','product_usage_lines',
               'phorest_client_since','phorest_appt_requests','phorest_visit_clients','ledger_ncr_clients','ledger_client_lines',
               'phorest_appointments','visit_client_types',
               'phorest_client_photos','phorest_client_reviews','phorest_client_forms','phorest_patch_tests']
$function$;

-- the picture files: private bucket, Level 5 read, no direct write (the edge function writes with the service role after checking the push pass)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-book-media', 'client-book-media', false, 5242880, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

create or replace function public.cbk_media_ok()
returns boolean
language sql stable security definer
set search_path to ''
as $function$
  select coalesce((select m.level from public.dashboard_me() m limit 1), 0) >= 5
$function$;
revoke all on function public.cbk_media_ok() from public, anon;
grant execute on function public.cbk_media_ok() to authenticated;

drop policy if exists cbk_media_read on storage.objects;
create policy cbk_media_read on storage.objects for select to authenticated
  using (bucket_id = 'client-book-media' and public.cbk_media_ok());

-- the card's extra tabs, one call
create or replace function public.client_book_extras(p_branch text, p_id text)
returns jsonb
language plpgsql stable security definer
set search_path to ''
set statement_timeout to '20s'
as $function$
declare out jsonb;
begin
  if coalesce((select m.level from public.dashboard_me() m limit 1), 0) < 5 then
    raise exception 'Client Book is for Level 5 only';
  end if;
  select jsonb_build_object(
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', p.photo_id, 'date', p.taken_on, 'before', p.is_before, 'path', p.file_path)
                          order by p.taken_on desc nulls last, p.photo_id)
                        from public.phorest_client_photos p where p.branch = p_branch and p.phorest_id = p_id), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('id', r.review_id, 'rating', r.rating, 'date', r.visit_date, 'text', r.review_text,
                            'salon', r.salon, 'services', to_jsonb(r.services), 'staff', r.staff) order by r.visit_date desc nulls last, r.review_id)
                        from public.phorest_client_reviews r where r.branch = p_branch and r.phorest_id = p_id), '[]'::jsonb),
    'forms', coalesce((select jsonb_agg(jsonb_build_object('id', f.form_id, 'title', f.title, 'status', f.status, 'date', coalesce(f.visit_date, f.created_at::date),
                            'salon', f.salon, 'service', f.service, 'staff', f.staff, 'signature', f.signature, 'content', f.content)
                          order by coalesce(f.visit_date, f.created_at::date) desc nulls last, f.form_id)
                       from public.phorest_client_forms f where f.branch = p_branch and f.phorest_id = p_id), '[]'::jsonb),
    'patch', coalesce((select jsonb_agg(jsonb_build_object('id', t.test_id, 'date', t.tested_on, 'what', t.description, 'result', t.result,
                            'expired', t.expired, 'archived', t.archived, 'salon', t.salon, 'staff', t.staff) order by t.tested_on desc nulls last, t.test_id)
                       from public.phorest_patch_tests t where t.branch = p_branch and t.phorest_id = p_id), '[]'::jsonb)
  ) into out;
  return out;
end
$function$;
revoke all on function public.client_book_extras(text, text) from public, anon;
grant execute on function public.client_book_extras(text, text) to authenticated;
