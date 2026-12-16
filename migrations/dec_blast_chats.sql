-- dec_blast_chats.sql (16 Dec 2026, Kate: "2. replies 3. taps 4. chats"). Replies, button taps and chat assignment for EVERY December blast.
-- ADDITIVE. One new table, one small config table, two service-role functions for the reader, and dec_blast_live_core gains a 'chats' key (nothing it had is changed).
-- Counts only: the table holds a contact id (already on dec_send_jobs), the times, which button she tapped, and three yes/no facts. No name, no phone number and none of her words.
--
-- What the reader (supabase/functions/dec-blast-chats) writes, one row per sent message (dec_send_jobs.id):
--   replied   she wrote anything after this message went out (a tap counts, STOP counts). A reply belongs to the LATEST blast sent to her before it.
--   taps      the buttons she tapped, by their title. Titles come from dec_blast_buttons, or from respond.io when it marks the message as a button reply.
--   waiting   the last message in her chat is hers, so nobody has answered yet.
--   assigned  the chat has a person on it in respond.io (true), is Unassigned (false), or is not read yet (null).
-- Read only on respond.io: it only GETs. It sends nothing and writes no tag.
-- Rollback: select def from dec_sender_backup where batch = 'dec_blast_live_core_16dec_chats' and run it; drop table dec_blast_chat, dec_blast_buttons; select cron.unschedule('dec-blast-chats');

create table if not exists public.dec_blast_chat (
  job_id bigint primary key,
  blast_id text not null,
  salon text,
  contact_id bigint not null,
  sent_at timestamptz not null,
  replied boolean not null default false,
  first_in_at timestamptz,
  n_in integer not null default 0,
  taps text[] not null default '{}',
  waiting boolean not null default false,
  assigned boolean,
  checked_at timestamptz not null default now()
);
create index if not exists dec_blast_chat_blast on public.dec_blast_chat (blast_id, salon);
alter table public.dec_blast_chat enable row level security;
revoke all on public.dec_blast_chat from anon, authenticated;

create table if not exists public.dec_blast_buttons (blast_id text not null, title text not null, primary key (blast_id, title));
alter table public.dec_blast_buttons enable row level security;
revoke all on public.dec_blast_buttons from anon, authenticated;
insert into public.dec_blast_buttons (blast_id, title) values
  ('dec-blowdry', 'Message us to buy'), ('dec-blowdry', 'Gift to someone special'), ('dec-blowdry', 'Terms and conditions'),
  ('dec-lapsed', 'Show me the offer'), ('dec-lapsed', 'Book my colour'), ('dec-lapsed', 'Help me choose'), ('dec-lapsed', 'Terms and conditions'),
  ('dec-lost', 'Show me the offer'), ('dec-lost', 'Book my colour'), ('dec-lost', 'Help me choose'), ('dec-lost', 'Terms and conditions'),
  ('dec-499', 'Show me the list'), ('dec-499', 'Book my 3 picks'), ('dec-499', 'Mix and Match terms'),
  ('dec-gifting', 'I’d like to order a gift'), ('dec-gifting', 'Help me choose'), ('dec-gifting', 'Terms'),
  ('dec-smoothing', 'Tell me more')
on conflict do nothing;

-- Who to read next. One contact at a time with every blast message sent to them. New contacts first, then the least recently read.
-- Due again after: 20 minutes if she has replied, else 20 minutes in the first 3 hours after the send, 90 minutes in the first day, 6 hours after that.
create or replace function public.dec_bc_todo(p_n integer default 150) returns jsonb
language sql security definer set search_path to 'public' as $$
  with e as (
    select j.id, j.blast_id, j.salon, j.contact_id, j.sent_at, c.checked_at, coalesce(c.replied, false) as replied
    from public.dec_send_jobs j left join public.dec_blast_chat c on c.job_id = j.id
    where j.status = 'sent' and j.retried_at is null and not j.is_test and not j.dry and j.contact_id is not null
      and coalesce(j.delivery, '') <> 'failed' and j.blast_id like 'dec-%' and j.sent_at is not null),
  g as (
    select contact_id,
           min(checked_at) as chk, count(*) filter (where checked_at is null) as fresh, bool_or(replied) as rep, max(sent_at) as last_sent,
           jsonb_agg(jsonb_build_object('id', id, 'blast', blast_id, 'salon', salon, 'sent_at', sent_at) order by sent_at) as jobs
    from e group by contact_id)
  select coalesce(jsonb_agg(jsonb_build_object('contact_id', contact_id, 'jobs', jobs) order by coalesce(chk, '2000-01-01'::timestamptz)), '[]'::jsonb)
  from (select * from g
        where fresh > 0 or chk < now() - (case when rep then interval '20 minutes' when now() - last_sent < interval '3 hours' then interval '20 minutes'
                                              when now() - last_sent < interval '24 hours' then interval '90 minutes' else interval '6 hours' end)
        order by coalesce(chk, '2000-01-01'::timestamptz) limit greatest(p_n, 1)) z;
$$;
revoke all on function public.dec_bc_todo(integer) from public, anon, authenticated;

create or replace function public.dec_bc_save(p_rows jsonb) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  insert into public.dec_blast_chat (job_id, blast_id, salon, contact_id, sent_at, replied, first_in_at, n_in, taps, waiting, assigned, checked_at)
  select (x->>'job')::bigint, x->>'blast', x->>'salon', (x->>'contact')::bigint, (x->>'sent_at')::timestamptz, coalesce((x->>'replied')::boolean, false),
         nullif(x->>'first_in', '')::timestamptz, coalesce((x->>'n_in')::int, 0), coalesce((select array_agg(t) from jsonb_array_elements_text(x->'taps') t), '{}'),
         coalesce((x->>'waiting')::boolean, false), (x->>'assigned')::boolean, now()
  from jsonb_array_elements(p_rows) x
  on conflict (job_id) do update set replied = excluded.replied, first_in_at = excluded.first_in_at, n_in = excluded.n_in, taps = excluded.taps,
    waiting = excluded.waiting, assigned = coalesce(excluded.assigned, public.dec_blast_chat.assigned), checked_at = now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.dec_bc_save(jsonb) from public, anon, authenticated;

-- dec_blast_live_core: add the 'chats' key. Done by editing the LIVE definition in place, so nothing another session changed is lost.
insert into public.dec_sender_backup (batch, fn, def)
select 'dec_blast_live_core_16dec_chats', 'dec_blast_live_core', pg_get_functiondef(p.oid)
from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'dec_blast_live_core';

do $do$
declare v text;
  m1 text := $m$  yc as (select salon, count(*) filter (where ahead or paid)$m$;
  m2 text := $m$    'sold_total', (select coalesce(round(sum(total)), 0) from sd)$m$;
  add1 text := $a$  bc as (select salon, count(*) as chk, count(*) filter (where replied) as rep, count(*) filter (where cardinality(taps) > 0) as tp,
           count(*) filter (where replied and assigned is true) as asg, count(*) filter (where replied and assigned is false) as una,
           count(*) filter (where replied and assigned is null) as unk, count(*) filter (where replied and waiting) as wt
         from public.dec_blast_chat where blast_id = p_blast group by salon),
  bb as (select t as btn, salon, count(*) as n from public.dec_blast_chat, unnest(taps) t where blast_id = p_blast group by 1, 2),
$a$;
  add2 text := $b$,
    'chats', jsonb_build_object(
      'of', (select count(*) from s where delivery is distinct from 'failed'),
      'checked', (select coalesce(sum(chk), 0) from bc),
      'last', (select max(checked_at) from public.dec_blast_chat where blast_id = p_blast),
      'replied', (select jsonb_agg(coalesce(c.rep, 0) order by sal.ord) from sal left join bc c on c.salon = sal.code),
      'taps', (select jsonb_agg(coalesce(c.tp, 0) order by sal.ord) from sal left join bc c on c.salon = sal.code),
      'assigned', (select jsonb_agg(coalesce(c.asg, 0) order by sal.ord) from sal left join bc c on c.salon = sal.code),
      'unassigned', (select jsonb_agg(coalesce(c.una, 0) order by sal.ord) from sal left join bc c on c.salon = sal.code),
      'unknown', (select jsonb_agg(coalesce(c.unk, 0) order by sal.ord) from sal left join bc c on c.salon = sal.code),
      'waiting', (select jsonb_agg(coalesce(c.wt, 0) order by sal.ord) from sal left join bc c on c.salon = sal.code),
      'by_btn', (select coalesce(jsonb_object_agg(z.btn, z.arr), '{}'::jsonb) from (select b.btn, jsonb_agg(coalesce(bb.n, 0) order by sal.ord) as arr from (select distinct btn from bb) b cross join sal left join bb on bb.btn = b.btn and bb.salon = sal.code group by b.btn) z))$b$;
begin
  select pg_get_functiondef(p.oid) into v from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'dec_blast_live_core';
  if v like '%''chats''%' then raise notice 'chats already in the function'; return; end if;
  if position(m1 in v) = 0 or position(m2 in v) = 0 then raise exception 'markers not found, function changed'; end if;
  v := replace(v, m1, add1 || m1);
  v := replace(v, m2, m2 || add2);
  execute v;
end $do$;
