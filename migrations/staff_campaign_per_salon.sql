-- Staff campaign messages, per salon and per role (Kate, 30 Nov 2026):
-- "for staff messaging campaigns, have the individual salons inform the salon coordinators, call centre, receptionists, bd spec, and juniors".
-- The page now picks a salon, then ticks those five roles. Call centre is not tied to a salon, so it is offered with every salon.
--
-- Where salon and role come from (nothing here holds a name or a number):
--   role   : staff_phones.cmp_role if set, else perf_staff.level (Blow-Dry Specialist, Junior Stylist), kb_positions (Salon Coordinator..., Call Centre...),
--            kb_staff.category (Receptionist, Call Centre), then phorest_staff_roster.position_clean (Junior Stylist, Receptionist, Head Coordinator).
--   salon  : staff_phones.cmp_branch if set, else perf_staff.branch, else the branch named in kb_positions ("Salon Coordinator, Khalifa City Branch").
--            Phorest roster branch is NOT used: receptionists and head coordinators sit on every branch's roster, so it cannot say where one works.
--            Those people show as "no salon yet" on the page until Level 5 picks one; it is saved in staff_phones.cmp_branch.
-- staff_cmp_info() keeps everything it returned before and only adds 'branch', 'role' and 'manual' to each person, so the old page still works.
-- Run live on gvijxenafoowajqktqvd on 30 Nov 2026 (function and column changes only, no rows changed).

alter table public.staff_phones add column if not exists cmp_branch text;   -- SAA, KCA, MC, AQ or BAH; null = work it out
alter table public.staff_phones add column if not exists cmp_role text;     -- coordinator, call_centre, receptionist, bd_spec or junior; null = work it out

create or replace function public.staff_cmp_person_role(p_id bigint) returns text
language plpgsql stable security definer set search_path = public as $$
declare sp staff_phones; plevel text; kpos text; kcat text; rpos text;
begin
  select * into sp from staff_phones where id = p_id;
  if not found then return null; end if;
  if sp.cmp_role is not null then return sp.cmp_role; end if;
  select f.level into plevel from perf_staff f where f.active and lower(f.email) = lower(sp.email) limit 1;
  select kp.position into kpos from kb_positions kp where lower(kp.email) = lower(sp.email) limit 1;
  select ks.category into kcat from kb_staff ks where ks.active and lower(ks.email) = lower(sp.email) limit 1;
  select r.position_clean into rpos from phorest_staff_roster r
    where lower(trim(regexp_replace(r.staff_name, '[ .]+$', ''))) = lower(sp.name) and r.position_clean is not null
    order by (r.position_clean in ('Junior Stylist', 'Head Coordinator', 'Receptionist')) desc, r.archived, r.id limit 1;
  return case
    when plevel ilike 'Blow-Dry%' then 'bd_spec'
    when plevel ilike 'Junior%' then 'junior'
    when kpos ilike 'Salon Coordinator%' then 'coordinator'
    when kpos ilike 'Call Centre%' or kcat ilike 'Call Centre' then 'call_centre'
    when kcat ilike 'Receptionist' or rpos ilike 'Receptionist' then 'receptionist'
    when rpos ilike 'Junior Stylist' then 'junior'
    when rpos ilike 'Head Coordinator' then 'coordinator'
    else null end;
end $$;

create or replace function public.staff_cmp_person_branch(p_id bigint) returns text
language plpgsql stable security definer set search_path = public as $$
declare sp staff_phones; pb text; kpos text;
begin
  select * into sp from staff_phones where id = p_id;
  if not found then return null; end if;
  if sp.cmp_branch is not null then return sp.cmp_branch; end if;
  select f.branch into pb from perf_staff f where f.active and lower(f.email) = lower(sp.email) and f.branch in ('SAA', 'KCA', 'MC', 'AQ', 'BAH') limit 1;
  if pb is not null then return pb; end if;
  select kp.position into kpos from kb_positions kp where lower(kp.email) = lower(sp.email) limit 1;
  return case
    when kpos ilike '%saadiyat%' then 'SAA' when kpos ilike '%khalifa%' then 'KCA' when kpos ilike '%motor city%' then 'MC'
    when kpos ilike '%al quoz%' then 'AQ' when kpos ilike '%bahrain%' then 'BAH' else null end;
end $$;

-- Same function as migrations/staff_campaign_send.sql, with 'branch', 'role' and 'manual' added to each person. Names and teams only. Never a number.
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
                  'branch', staff_cmp_person_branch(p.id), 'role', staff_cmp_person_role(p.id),
                  'manual', (p.cmp_branch is not null or p.cmp_role is not null),
                  'blocked', exists (select 1 from staff_cmp_excluded x where x.key in (lower(coalesce(p.email, '')), lower(p.name)))) order by p.name), '[]'::jsonb)
               from staff_phones p),
    'excluded', (select coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'reason', x.reason) order by x.reason), '[]'::jsonb) from staff_cmp_excluded x where x.key !~ '@'));
end $$;

-- Level 5 picks the salon and role for one person. '' puts it back to "work it out".
create or replace function public.staff_cmp_person_set(p_id bigint, p_branch text, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if staff_cmp_level() < 5 then raise exception 'Level 5 only'; end if;
  if coalesce(p_branch, '') not in ('', 'SAA', 'KCA', 'MC', 'AQ', 'BAH') then raise exception 'unknown salon'; end if;
  if coalesce(p_role, '') not in ('', 'coordinator', 'call_centre', 'receptionist', 'bd_spec', 'junior') then raise exception 'unknown role'; end if;
  update staff_phones set cmp_branch = nullif(p_branch, ''), cmp_role = nullif(p_role, '') where id = p_id;
end $$;

revoke all on function public.staff_cmp_person_role(bigint), public.staff_cmp_person_branch(bigint), public.staff_cmp_person_set(bigint, text, text) from public, anon, authenticated;
grant execute on function public.staff_cmp_person_set(bigint, text, text) to authenticated;
