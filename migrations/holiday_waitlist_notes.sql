-- Holiday waiting list: team notes with their history (Kate, 26 Dec 2026: "allow to add notes, and keep record history of it and its changes").
-- The client's own note from the form (waitlist_requests.notes) is not touched.
-- waitlist_note_log is append-only: adding, editing and removing a note each write one new row, so nothing is ever overwritten.
-- A note is all rows sharing note_id; the newest row is how it reads now. Same readers and writers as the list (waitlist_can_read).
-- Rollback: migrations/holiday_waitlist_notes_ROLLBACK.sql.
create table if not exists public.waitlist_note_log (
  id         bigint generated always as identity primary key,
  note_id    bigint      not null,
  request_id bigint      not null references public.waitlist_requests (id) on delete cascade,
  action     text        not null check (action in ('added', 'edited', 'removed')),
  body       text        not null check (char_length(body) between 1 and 1000),
  by_name    text        not null,
  at         timestamptz not null default now()
);
create index if not exists waitlist_note_log_request on public.waitlist_note_log (request_id, id);
alter table public.waitlist_note_log enable row level security;
create sequence if not exists public.waitlist_note_seq;
revoke all on table public.waitlist_note_log from public, anon, authenticated;
revoke all on sequence public.waitlist_note_seq from public, anon, authenticated;

create or replace function public.waitlist_notes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.waitlist_can_read() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', l.id, 'note_id', l.note_id, 'request_id', l.request_id, 'action', l.action, 'body', l.body, 'by', l.by_name, 'at', l.at
  ) order by l.id) from public.waitlist_note_log l), '[]'::jsonb);
end $$;

-- p_note null adds a note; with a note, a p_body edits it and p_remove takes it off the list. Both keep every earlier row.
create or replace function public.waitlist_note_save(p_request bigint, p_note bigint, p_body text, p_remove boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text; last public.waitlist_note_log; txt text := btrim(coalesce(p_body, ''));
begin
  if not public.waitlist_can_read() then raise exception 'Front Desk, Call Centre and Leadership only'; end if;
  select m.name into nm from public.dashboard_me() m limit 1;
  nm := coalesce(nm, public.kb_me_email());
  if p_note is not null then
    perform pg_advisory_xact_lock(hashtext('waitlist_note'), p_note::int);
    select * into last from public.waitlist_note_log l where l.note_id = p_note and l.request_id = p_request order by l.id desc limit 1;
    if not found or last.action = 'removed' then raise exception 'No such note'; end if;
    if p_remove then txt := last.body; elsif txt = last.body then return; end if;
  end if;
  if txt = '' or char_length(txt) > 1000 then raise exception 'A note is 1 to 1000 characters'; end if;
  insert into public.waitlist_note_log (note_id, request_id, action, body, by_name)
  values (coalesce(p_note, nextval('public.waitlist_note_seq')), p_request,
          case when p_note is null then 'added' when p_remove then 'removed' else 'edited' end, txt, nm);
end $$;

revoke all on function public.waitlist_notes(), public.waitlist_note_save(bigint, bigint, text, boolean) from public, anon;
grant execute on function public.waitlist_notes(), public.waitlist_note_save(bigint, bigint, text, boolean) to authenticated;
