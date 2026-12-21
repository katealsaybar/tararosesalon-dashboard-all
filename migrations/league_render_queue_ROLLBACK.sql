-- Undo league_render_queue.sql (21 Dec 2026). Only the n8n run and the GitHub Action use this table.
drop table if exists public.league_render_queue;
