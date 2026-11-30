-- Hair Rhythm Blasts, "Blast 1" (Kate, 30 Nov 2026): the dashboard page for the junior campaign's always-on WhatsApp messages (?view=hairrhythm), in the format of the
-- November Blasts page. Same people and same guards as November Blasts: old Levels 3 and 5 edit (blast_plan_guard); a person opened for Campaign Blasts reads
-- (blast_plan_guard_read). Every table is closed to the browser (RLS on, no policies); the page reads and writes only through the functions below.
-- Phase 1: the messages, Coach Emma's review and comments, and Kate's Before sending list. Nothing here sends a message and nothing here counts clients live: the
-- counts are the 20 Nov 2026 snapshot stored in hr_blast_items. Sending, the live count and the results are the next phase.
--
-- The words (messages, who gets it, counts, the checklist) are NOT in this file. The repo is public, so they are loaded straight into hr_blast_items and stay out
-- of the repo (the cowork repo holds docs/HAIR-RHYTHM-BLASTS-SEED.sql). Shape of hr_blast_items.data:
--   a message (id j1, s1, s2, s3, sm1, b1, b2, a2, a1): { k, g, short, title, when, whens, who, n, price, txt (with {1} for the first name), qr:[buttons], photo, img }
--   item 'meta': { foot, rate, due, counted, first_send, groups:[[g, name, how]], excl:[[reason, n]], btn:[[button, what happens]] }
--   item 'pre':  { tasks:[{id, t, owner, due, state open|wait|later, wait, d}], rules:[[title, text]] }

create table if not exists public.hr_blast_items (
  id   text primary key,
  sort int  not null default 0,
  data jsonb not null
);
create table if not exists public.hr_blast_review (
  blast_id  text primary key references public.hr_blast_items (id) on delete cascade,
  review    text not null default 'none' check (review in ('none', 'ok', 'changes')),
  review_by text,
  review_at timestamptz
);
create table if not exists public.hr_blast_comments (
  id           bigserial primary key,
  blast_id     text not null references public.hr_blast_items (id) on delete cascade,
  author       text not null,
  author_email text,
  body         text not null check (char_length(body) between 1 and 2000),
  created_at   timestamptz not null default now()
);
create index if not exists hr_blast_comments_blast on public.hr_blast_comments (blast_id, created_at);
create table if not exists public.hr_blast_checks (
  id   text primary key,
  done boolean not null default true,
  by   text,
  at   timestamptz not null default now()
);
alter table public.hr_blast_items    enable row level security;
alter table public.hr_blast_review   enable row level security;
alter table public.hr_blast_comments enable row level security;
alter table public.hr_blast_checks   enable row level security;
revoke all on public.hr_blast_items, public.hr_blast_review, public.hr_blast_comments, public.hr_blast_checks from anon, authenticated;
revoke all on sequence public.hr_blast_comments_id_seq from anon, authenticated;

-- ── read: every message with its review and comments, and the Before sending ticks ─────────────────────────────────────
create or replace function public.hr_blast_get() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare who text := public.blast_plan_guard_read();
begin
  return jsonb_build_object(
    'me', who,
    'editor', coalesce((select m.level in (3, 5) from public.dashboard_me() m limit 1), false),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'data', i.data,
               'review', coalesce(r.review, 'none'), 'review_by', r.review_by, 'review_at', r.review_at,
               'comments', coalesce((
                 select jsonb_agg(jsonb_build_object('id', c.id, 'by', c.author, 'body', c.body, 'at', c.created_at,
                                                     'mine', c.author_email is not null and c.author_email = lower(coalesce(auth.jwt() ->> 'email', '')))
                                  order by c.created_at, c.id)
                 from public.hr_blast_comments c where c.blast_id = i.id), '[]'::jsonb)
             ) order by i.sort, i.id)
      from public.hr_blast_items i left join public.hr_blast_review r on r.blast_id = i.id), '[]'::jsonb),
    'checks', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'by', c.by, 'at', c.at) order by c.id)
               from public.hr_blast_checks c where c.done), '[]'::jsonb));
end $$;

-- ── review: approve, needs changes, or back to waiting ─────────────────────────────────────────────────────────────────
create or replace function public.hr_blast_review(p_id text, p_review text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.blast_plan_guard();
begin
  if p_review not in ('none', 'ok', 'changes') then raise exception 'Unknown review'; end if;
  if p_id in ('meta', 'pre') or not exists (select 1 from public.hr_blast_items where id = p_id) then raise exception 'Unknown message'; end if;
  insert into public.hr_blast_review (blast_id, review, review_by, review_at)
  values (p_id, p_review, case when p_review = 'none' then null else who end, case when p_review = 'none' then null else now() end)
  on conflict (blast_id) do update set review = excluded.review, review_by = excluded.review_by, review_at = excluded.review_at;
  return jsonb_build_object('ok', true);
end $$;

-- ── comments ────────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.hr_blast_comment(p_id text, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.blast_plan_guard(); r public.hr_blast_comments;
begin
  if p_id in ('meta', 'pre') or not exists (select 1 from public.hr_blast_items where id = p_id) then raise exception 'Unknown message'; end if;
  if char_length(btrim(coalesce(p_body, ''))) < 1 then raise exception 'Write a comment first'; end if;
  insert into public.hr_blast_comments (blast_id, author, author_email, body)
  values (p_id, who, lower(auth.jwt() ->> 'email'), left(btrim(p_body), 2000)) returning * into r;
  return jsonb_build_object('id', r.id, 'by', r.author, 'body', r.body, 'at', r.created_at, 'mine', true);
end $$;

create or replace function public.hr_blast_comment_delete(p_comment_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare who text := public.blast_plan_guard(); lv int; c public.hr_blast_comments;
begin
  select m.level into lv from public.dashboard_me() m limit 1;
  select * into c from public.hr_blast_comments where id = p_comment_id;
  if not found then return; end if;
  if lv <> 5 and (c.author_email is null or c.author_email <> lower(coalesce(auth.jwt() ->> 'email', ''))) then raise exception 'Only the author can delete a comment'; end if;
  delete from public.hr_blast_comments where id = p_comment_id;
end $$;

-- ── Before sending: tick a line done, or undo ──────────────────────────────────────────────────────────────────────────
create or replace function public.hr_blast_check(p_id text, p_done boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := public.blast_plan_guard();
begin
  if p_id is null or not exists (select 1 from public.hr_blast_items i, jsonb_array_elements(coalesce(i.data -> 'tasks', '[]'::jsonb)) t
                                 where i.id = 'pre' and t ->> 'id' = p_id) then raise exception 'Unknown line'; end if;
  if coalesce(p_done, false) then
    insert into public.hr_blast_checks (id, done, by, at) values (p_id, true, who, now())
    on conflict (id) do update set done = true, by = excluded.by, at = excluded.at;
  else delete from public.hr_blast_checks where id = p_id; end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.hr_blast_get(), public.hr_blast_review(text, text), public.hr_blast_comment(text, text),
  public.hr_blast_comment_delete(bigint), public.hr_blast_check(text, boolean) from public, anon, authenticated;
grant execute on function public.hr_blast_get(), public.hr_blast_review(text, text), public.hr_blast_comment(text, text),
  public.hr_blast_comment_delete(bigint), public.hr_blast_check(text, boolean) to authenticated;
