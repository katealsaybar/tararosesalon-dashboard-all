-- Team (mirror) survey on the staff WhatsApp sender (Kate, 1 Dec 2026). Three Meta templates on the Backup channel (569496), each with the person's OWN survey
-- link in the message text, because the staff sender passes body variables only (no URL button). The link is the original Team mirror form (xVM2DE, it holds the
-- n8n webhook) plus ?staff=<code>, the Tally hidden field `staff`. The code is the one on Kate's roster sheet ("Tally Mirror Survey #4") and in the payslip email.
--
--   staff_survey_codes   staff_phones.id -> roster code (filled by hand, 77 people; not in this file: it holds names)
--   staff_wa_survey_link(id)   base link + code, or null when the person has no code
--   staff_wa_survey_info()     page: who is on the survey roster, with team, branch and whether they get a payslip email (best match by email)
--   staff_wa_enqueue / staff_wa_test   a template variable called survey_link is filled per person from the code (a person without one is skipped)
-- The three templates start approved = false; switch each on after Meta approves it in respond.io.

create table if not exists public.staff_survey_codes (
  staff_id bigint primary key references public.staff_phones (id) on delete cascade,
  code text not null unique check (code ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
alter table public.staff_survey_codes enable row level security;

create or replace function public.staff_wa_survey_base() returns text
language sql immutable as $$ select 'https://research.tararosesalon.com/r/xVM2DE?staff='::text $$;

create or replace function public.staff_wa_survey_link(p_staff bigint) returns text
language sql stable security definer set search_path = public as $$
  select public.staff_wa_survey_base() || c.code from public.staff_survey_codes c where c.staff_id = p_staff
$$;

create or replace function public.staff_wa_survey_info() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if staff_wa_level() < 5 then raise exception 'Level 5 only'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'branch', p.branch,
            'team', coalesce(case when p.id is not null then p.dept else null end, k.category, case when pos.email is not null then 'Management & Office' end, 'Other'),
            'payslip', coalesce(s.email, '') <> '' and (
               exists (select 1 from perf_staff ps where ps.active and ps.send_email and lower(ps.email) = lower(s.email))
               or exists (select 1 from payslip_staff x where x.active and lower(x.email) = lower(s.email)))
          ) order by s.name), '[]'::jsonb)
          from staff_survey_codes c
          join staff_phones s on s.id = c.staff_id
          left join perf_staff p on p.active and lower(p.email) = lower(s.email)
          left join kb_staff k on k.active and lower(k.email) = lower(s.email)
          left join kb_positions pos on lower(pos.email) = lower(s.email)
          where s.phone !~ '^\+973');
end $$;

-- Fill survey_link per person in the two functions that build the message variables. The live definitions are patched, so nothing else in them changes.
do $m$
declare d text; old_e text := 'when ''first_name'' then staff_wa_first_name(s.name) else'; new_e text;
        old_t text := 'when ''first_name'' then staff_wa_first_name(kate.name) else'; new_t text;
begin
  new_e := 'when ''first_name'' then staff_wa_first_name(s.name) when ''survey_link'' then coalesce(staff_wa_survey_link(sid), '''') else';
  new_t := 'when ''first_name'' then staff_wa_first_name(kate.name) when ''survey_link'' then coalesce(staff_wa_survey_link(kate.id), staff_wa_survey_base() || ''test-kate'') else';
  d := pg_get_functiondef('public.staff_wa_enqueue(text,text,bigint[],jsonb)'::regprocedure);
  if position('survey_link' in d) = 0 then
    if position(old_e in d) = 0 then raise exception 'staff_wa_enqueue changed; patch by hand'; end if;
    execute replace(d, old_e, new_e);
  end if;
  d := pg_get_functiondef('public.staff_wa_test(text,jsonb,text)'::regprocedure);
  if position('survey_link' in d) = 0 then
    if position(old_t in d) = 0 then raise exception 'staff_wa_test changed; patch by hand'; end if;
    execute replace(d, old_t, new_t);
  end if;
end $m$;

revoke all on function public.staff_wa_survey_base(), public.staff_wa_survey_link(bigint), public.staff_wa_survey_info() from public, anon, authenticated;
grant execute on function public.staff_wa_survey_info() to authenticated;

-- The three templates. Sample values for the Meta form: survey_payslip: Aisha, November 2026, the sample link | survey_invite: Aisha, the sample link |
-- survey_reminder: Aisha, Friday 11 December, the sample link. Sample link: https://research.tararosesalon.com/r/xVM2DE?staff=aisha-sample
insert into public.staff_wa_templates (key, kind, label, respond_name, language, body, footer, vars, approved, sort) values
 ('survey_payslip', 'payroll', 'Payslip and team survey', 'tr_staff_survey_payslip', 'en_GB',
  $b$Hi {{1}}, your {{2}} payslip has been sent to your email. Please check your inbox when you can.

This month we also have a short team survey. It takes about 8 minutes and asks what you think our guests will say. There are no right or wrong answers.

Your own survey link: {{3}}

Thank you for your time.$b$, null, array['first_name', 'month', 'survey_link'], false, 10),
 ('survey_invite', 'payroll', 'Team survey invite (no payslip)', 'tr_staff_survey_invite', 'en_GB',
  $b$Hi {{1}}, we have a short team survey this month. It takes about 8 minutes and asks what you think our guests will say. There are no right or wrong answers.

Your own survey link: {{2}}

Thank you for your time.$b$, null, array['first_name', 'survey_link'], false, 11),
 ('survey_reminder', 'payroll', 'Team survey reminder', 'tr_staff_survey_reminder', 'en_GB',
  $b$Hi {{1}}, a quick reminder about our team survey. It takes about 8 minutes and there are no right or wrong answers.

Please finish it by {{2}}. Your own survey link: {{3}}

Thank you.$b$, null, array['first_name', 'deadline', 'survey_link'], false, 12)
on conflict (key) do nothing;
