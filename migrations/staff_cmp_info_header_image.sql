-- Kate, 9 Dec 2026: staff_cmp_info() had lost 'header_image' from its templates list when the per-salon migration redefined it,
-- so the Staff Campaign Messages page said "No picture for this one" and a test went out with no header image (the Meta templates
-- have an IMAGE header). Put it back. Run live on 9 Dec 2026 and kept here as the record. Same function as staff_campaign_per_salon*.sql plus 'header_image'.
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
                    'vars', t.vars, 'approved', t.approved, 'header_image', t.header_image) order by t.sort), '[]'::jsonb) from staff_cmp_templates t),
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
