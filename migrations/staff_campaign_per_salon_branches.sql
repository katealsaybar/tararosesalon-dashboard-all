-- Staff campaign messages, per salon, part 2 (Kate, 30 Nov 2026).
-- Kate's Leave Calendar (leave_calendar_people.branches) lists most receptionists on ALL four salons (AQ, KCA, MC, SAA) and Jessa Padilla on KCA and SAA,
-- so a receptionist is not tied to one salon. staff_cmp_info() now also returns 'branches' (a list) for each person:
--   1. staff_phones.cmp_branch, if Level 5 picked one salon by hand (this narrows the list to that salon),
--   2. else perf_staff.branch or the branch named in kb_positions (one salon),
--   3. else the active person's branches on the Leave Calendar (matched by name, first and last word),
--   4. else an empty list (shown as "Not in a salon yet").
-- 'branch' stays as before (steps 1 and 2 only), so the first version of the page keeps working.
-- A person who sits on several salons shows under each of them; the one-message-per-person-per-campaign rule means the first salon to send reaches her.
-- Run live on gvijxenafoowajqktqvd on 30 Nov 2026. Function changes only, no rows changed.

create or replace function public.staff_cmp_person_branches(p_id bigint) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare sp staff_phones; one text; lb text[];
begin
  select * into sp from staff_phones where id = p_id;
  if not found then return '{}'; end if;
  one := staff_cmp_person_branch(p_id);
  if one is not null then return array[one]; end if;
  select array(select b from unnest(l.branches) b where b in ('SAA', 'KCA', 'MC', 'AQ', 'BAH') order by b) into lb
  from leave_calendar_people l
  where not coalesce(l.resigned, false)
    and (lower(l.name) = lower(sp.name)
         or (split_part(lower(l.name), ' ', 1) = split_part(lower(sp.name), ' ', 1)
             and split_part(lower(l.name), ' ', array_length(string_to_array(l.name, ' '), 1)) = split_part(lower(sp.name), ' ', array_length(string_to_array(sp.name, ' '), 1))))
  order by l.name limit 1;
  return coalesce(lb, '{}');
end $$;

create or replace function public.staff_cmp_info() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cfg staff_cmp_config;
begin
  if staff_cmp_level() < 5 then raise exception 'Level 5 only'; end if;
  select * into cfg from staff_cmp_config where id = 1;
  return jsonb_build_object(
    'enabled', cfg.enabled, 'channel_label', cfg.channel_label, 'channel_id', cfg.channel_id, 'hour_from', cfg.hour_from, 'hour_to', cfg.hour_to,
    'test_ready', cfg.test_phone is not null, 'dubai_hour', extract(hour from now() at time zone 'Asia/Dubai')::int,
    'templates', (select coalesce(jsonb_agg(jsonb_build_object('key', t.key, 'respond_name', t.respond_name, 'body', t.body, 'footer', t.footer,
                    'vars', t.vars, 'approved', t.approved) order by t.sort), '[]'::jsonb) from staff_cmp_templates t),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
                  'first', staff_cmp_first_name(p.name, p.email),
                  'team', coalesce((select case when s.dept ilike 'beauty' then 'Beauty' else 'Hair' end from perf_staff s where lower(s.email) = lower(p.email) and s.active limit 1),
                                   (select k.category from kb_staff k where lower(k.email) = lower(p.email) limit 1), 'Management and office'),
                  'branch', staff_cmp_person_branch(p.id), 'branches', to_jsonb(staff_cmp_person_branches(p.id)), 'role', staff_cmp_person_role(p.id),
                  'manual', (p.cmp_branch is not null or p.cmp_role is not null),
                  'blocked', exists (select 1 from staff_cmp_excluded x where x.key in (lower(coalesce(p.email, '')), lower(p.name)))) order by p.name), '[]'::jsonb)
               from staff_phones p),
    'excluded', (select coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'reason', x.reason) order by x.reason), '[]'::jsonb) from staff_cmp_excluded x where x.key !~ '@'));
end $$;

revoke all on function public.staff_cmp_person_branches(bigint) from public, anon, authenticated;
revoke all on function public.staff_cmp_info() from public, anon;
grant execute on function public.staff_cmp_info() to authenticated;
