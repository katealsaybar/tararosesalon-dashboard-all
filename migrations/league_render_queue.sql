-- League standings renderer (Kate, 21 Dec 2026).
-- The Browserless free plan (1,000 units a month) ran out on 20 Dec 2026, so the n8n run "League PDFs to dashboard" could no longer make the
-- PDFs and PNGs. They are now drawn by a GitHub Action (.github/workflows/league-render.yml, .github/league-render/render.py).
--
-- HOW IT WORKS
--   1. n8n builds the HTML of the three leagues as before and saves it here, one row per league (upsert on key, service key).
--   2. n8n then starts the GitHub Action (workflow_dispatch).
--   3. The Action reads these rows (service key from the GitHub secret SUPABASE_SERVICE_KEY), draws the PDF and PNG with Chrome and uploads
--      them to league-files/latest/ exactly as the old Upload PDF / Upload PNG nodes did.
-- The HTML holds staff names and what they took, so nothing here reaches the public: RLS is on with no policy and anon and authenticated
-- have no table rights. Only the service key (n8n, the Action) can read or write it.
-- Run in the Supabase SQL editor. Safe to run twice. Undo with league_render_queue_ROLLBACK.sql.

create table if not exists public.league_render_queue (
  key        text        primary key check (key in ('stylists', 'juniors', 'beauticians')),
  label      text,
  synced     text,
  html       text        not null,
  updated_at timestamptz not null default now()
);

alter table public.league_render_queue enable row level security;
revoke all on public.league_render_queue from anon, authenticated;
