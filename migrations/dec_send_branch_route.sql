-- December sender: send each salon's clients from that salon's own WhatsApp number (Kate, 16 Dec 2026: the call centre number is too busy, "button to move each to which").
--
-- ONE switch per salon (Saadiyat, Khalifa City A, Motor City, Al Quoz): its clients go from the call centre number (channel 572200, as before) or from that salon's own number.
-- A client can only ever go from HER OWN salon's number, because the job carries her salon and the route is looked up by it. Another salon's number is never used for her.
-- Works for every December blast (blow-dry, lapsed, lost, gifting, 499): the choice is read when a wave is queued, and a switch also moves the messages still waiting.
--
-- SAFE BY DEFAULT: every salon starts on the call centre number (own_on false), so nothing changes until Kate flips a switch.
-- A salon number can only be switched on for a blast once its template is CONFIRMED on that number: templates belong to the number (WABA), so a message from a number without the
-- template fails with "Template could not be found". The panel's "Test from this number" sends the active blast's template to Kate's test number from that salon's channel, and
-- a test that went through ticks the salon as ready for that blast (dec_send_route.ready_blasts).
--
-- ADDITIVE: one table, six functions, dec_send_enqueue replaced with the same signature and one changed expression (the channel_id of each queued row).
-- The worker, the claim, finish, gate and status functions are not changed: each job already carries its own channel_id. Every UPDATE has a WHERE.
-- The old dec_send_enqueue is saved first in dec_sender_backup (batch 'dec_send_route_16dec'); dec_send_branch_route_ROLLBACK.sql puts it back.
-- Channel ids and numbers: respond.io workspace 250275, Settings, Channels (memory reference_trs-respond-io-whatsapp-channels).

set lock_timeout = '3s';

create table if not exists public.dec_send_route (
  salon text primary key check (salon in ('SAA', 'KCA', 'MC', 'AQ')),
  label text not null,
  number text not null,
  channel_id bigint not null,
  own_on boolean not null default false,                 -- true: this salon's clients go from this salon's own number
  ready_blasts text[] not null default '{}',             -- blast ids whose template is confirmed on this number
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.dec_send_route enable row level security;
revoke all on public.dec_send_route from anon, authenticated;

insert into public.dec_send_route (salon, label, number, channel_id) values
  ('SAA', 'Saadiyat',       '+971 50 196 8720', 340071),
  ('KCA', 'Khalifa City A', '+971 50 281 1494', 354400),
  ('MC',  'Motor City',     '+971 52 496 0903', 346361),
  ('AQ',  'Al Quoz',        '+971 55 624 5520', 356339)
on conflict (salon) do nothing;

-- Save the live dec_send_enqueue, then change the one expression. Fails as a whole (nothing changes) if the live text is not what this file expects.
insert into public.dec_sender_backup (batch, fn, def)
  select 'dec_send_route_16dec', 'dec_send_enqueue', pg_get_functiondef('public.dec_send_enqueue(text,text,text)'::regprocedure);

do $mig$
declare
  d text := pg_get_functiondef('public.dec_send_enqueue(text,text,text)'::regprocedure);
  a text := 'select wv, c.k, c.client, c.salon, c.grp, c.phone, cfg.channel_id, d.tpl, d.language,';
  b text := 'select wv, c.k, c.client, c.salon, c.grp, c.phone, coalesce((select r.channel_id from dec_send_route r where r.salon = c.salon and r.own_on and d.blast_id = any(r.ready_blasts)), cfg.channel_id), d.tpl, d.language,';
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then
    raise exception 'dec_send_enqueue is not the text this file expects (anchor found % times)', (length(d) - length(replace(d, a, ''))) / length(a);
  end if;
  execute replace(d, a, b);
end $mig$;

-- What the panel shows: one row per salon for the ACTIVE blast.
create or replace function public.dec_send_route_info() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cfg dec_send_config;
begin
  perform dec_send_guard();
  select * into cfg from dec_send_config where id = 1;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'salon', r.salon, 'label', r.label, 'number', r.number, 'channel_id', r.channel_id, 'on', r.own_on,
      'ready', cfg.blast_id = any(r.ready_blasts),
      'list_n', (select count(*) from dec_blast_list x
                  where x.blast_id = cfg.blast_id and x.salon = r.salon
                    and (x.left_out is null or (cfg.include_booked and x.left_out = 'booked ahead'))
                    and (cfg.flag_mode = 'all' or (cfg.flag_mode = 'only' and x.retry_risk) or (cfg.flag_mode = 'exclude' and not x.retry_risk))),
      'waiting', (select count(*) from dec_send_jobs j where j.status = 'queued' and not j.is_test and not j.dry and j.blast_id = cfg.blast_id and j.salon = r.salon),
      'waiting_own', (select count(*) from dec_send_jobs j where j.status = 'queued' and not j.is_test and not j.dry and j.blast_id = cfg.blast_id and j.salon = r.salon and j.channel_id = r.channel_id)
    ) order by case r.salon when 'SAA' then 1 when 'KCA' then 2 when 'MC' then 3 else 4 end) from dec_send_route r), '[]'::jsonb);
end $$;

-- One salon on or off. On needs the template confirmed on that number for the active blast. Moves the messages still waiting (never one that is sending or sent).
create or replace function public.dec_send_route_set(p_salon text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := dec_send_guard(); cfg dec_send_config; r dec_send_route; moved int;
begin
  select * into cfg from dec_send_config where id = 1;
  select * into r from dec_send_route where salon = p_salon for update;
  if not found then raise exception 'Unknown salon'; end if;
  if p_on and not (cfg.blast_id = any(r.ready_blasts)) then
    raise exception 'The template for this blast is not confirmed on the % number yet. Test it from that number first', r.label;
  end if;
  update dec_send_route set own_on = p_on, updated_at = now(), updated_by = who where salon = p_salon;
  update dec_send_jobs j set channel_id = case when p_on then r.channel_id else cfg.channel_id end
    where j.status = 'queued' and not j.is_test and j.salon = p_salon and (not p_on or j.blast_id = any(r.ready_blasts));
  get diagnostics moved = row_count;
  return jsonb_build_object('moved', moved, 'route', dec_send_route_info());
end $$;

-- All salons on (only the ones whose template is confirmed) or all off.
create or replace function public.dec_send_route_all(p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := dec_send_guard(); cfg dec_send_config; r record; moved int := 0; m int; skipped text[] := '{}';
begin
  select * into cfg from dec_send_config where id = 1;
  for r in select * from dec_send_route order by salon loop
    if p_on and not (cfg.blast_id = any(r.ready_blasts)) then skipped := skipped || r.label; continue; end if;
    update dec_send_route set own_on = p_on, updated_at = now(), updated_by = who where salon = r.salon;
    update dec_send_jobs j set channel_id = case when p_on then r.channel_id else cfg.channel_id end
      where j.status = 'queued' and not j.is_test and j.salon = r.salon and (not p_on or j.blast_id = any(r.ready_blasts));
    get diagnostics m = row_count; moved := moved + m;
  end loop;
  return jsonb_build_object('moved', moved, 'skipped', to_jsonb(skipped), 'route', dec_send_route_info());
end $$;

-- Tick or untick "the template is on this number" for the active blast. The panel ticks it after a test from that number went through.
create or replace function public.dec_send_route_ready(p_salon text, p_ready boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare who text := dec_send_guard(); cfg dec_send_config;
begin
  select * into cfg from dec_send_config where id = 1;
  update dec_send_route set
      ready_blasts = case when p_ready then (select array(select distinct u from unnest(ready_blasts || cfg.blast_id) u)) else array_remove(ready_blasts, cfg.blast_id) end,
      own_on = case when p_ready then own_on else false end,
      updated_at = now(), updated_by = who
    where salon = p_salon;
  if not found then raise exception 'Unknown salon'; end if;
  if not p_ready then   -- unticked: nothing of this blast may stay waiting on that number
    update dec_send_jobs j set channel_id = cfg.channel_id
      where j.status = 'queued' and not j.is_test and j.salon = p_salon and j.blast_id = cfg.blast_id
        and j.channel_id = (select r.channel_id from dec_send_route r where r.salon = p_salon);
  end if;
  return dec_send_route_info();
end $$;

-- A test of the active blast's template to Kate's own number, from one salon's number. Same rules as dec_send_test (sending on, not paused, not dry run). Never a client.
create or replace function public.dec_send_route_test(p_salon text) returns bigint
language plpgsql security definer set search_path = public as $$
declare cfg dec_send_config; d dec_blast_defs; r dec_send_route; who text := dec_send_guard(); new_id bigint;
begin
  select * into cfg from dec_send_config where id = 1;
  select * into d from dec_blast_defs where blast_id = cfg.blast_id;
  if not found then raise exception 'There is no blast definition for %', cfg.blast_id; end if;
  select * into r from dec_send_route where salon = p_salon;
  if not found then raise exception 'Unknown salon'; end if;
  if cfg.test_phone is null then raise exception 'No test number is saved yet'; end if;
  insert into dec_send_jobs (wave, client_key, client_name, salon, grp, phone, channel_id, tpl, language, params, body_text, image_url, dry, is_test, requested_by, blast_id)
  values ('Test', 'test-' || gen_random_uuid(), 'Test', p_salon, 'test', cfg.test_phone, r.channel_id, d.tpl, d.language,
          case d.params_mode when 'name_salons' then array['Kate', 'Salons'] else array['Kate'] end,
          case when d.body_text is null then dec_send_render('Kate', 'Salons') else replace(replace(d.body_text, '{{1}}', 'Kate'), '{{2}}', 'Salons') end,
          d.image_url, cfg.dry_run, true, who || ' (test from ' || r.label || ')', d.blast_id)
  returning id into new_id;
  return new_id;
end $$;

-- Supabase grants new functions to anon and authenticated by default; take that away, then give back what the page needs (Level 5 is checked inside each).
revoke all on function public.dec_send_route_info(), public.dec_send_route_set(text, boolean), public.dec_send_route_all(boolean), public.dec_send_route_ready(text, boolean), public.dec_send_route_test(text) from public, anon;
grant execute on function public.dec_send_route_info(), public.dec_send_route_set(text, boolean), public.dec_send_route_all(boolean), public.dec_send_route_ready(text, boolean), public.dec_send_route_test(text) to authenticated, service_role;
