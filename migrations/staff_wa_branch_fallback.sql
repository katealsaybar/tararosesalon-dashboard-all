-- Staff Payroll WhatsApp, People table (Kate, 3 Dec 2026): the Branch column was blank for everyone who is not on the hair and beauty team, because both
-- functions took the branch only from perf_staff. It now falls back to payslip_staff.site (by email), then to the person's active Phorest roster branch (by name,
-- Marasy left out). Head office, management and the call centre have no branch and stay blank. APPLIED 3 Dec 2026 on gvijxenafoowajqktqvd.
-- Patches the live definitions of staff_wa_survey_info() and staff_wa_info(), so nothing else in them changes.
do $m$
declare d text; old_b text := '''branch'', p.branch'; new_b text;
begin
  new_b := '''branch'', coalesce(p.branch, (select x.site from payslip_staff x where x.active and x.site is not null and lower(x.email) = lower(s.email) limit 1), (select r.branch from phorest_staff_roster r where not r.archived and r.branch <> ''MRY'' and lower(trim(regexp_replace(r.staff_name, ''[ .]+$'', ''''))) = lower(s.name) order by r.branch limit 1))';
  d := pg_get_functiondef('public.staff_wa_survey_info()'::regprocedure);
  if position('payslip_staff x where x.active and x.site' in d) = 0 then
    if position(old_b in d) = 0 then raise exception 'staff_wa_survey_info changed; patch by hand'; end if;
    execute replace(d, old_b, new_b);
  end if;
  d := pg_get_functiondef('public.staff_wa_info()'::regprocedure);
  if position('payslip_staff x where x.active and x.site' in d) = 0 then
    if position(old_b in d) = 0 then raise exception 'staff_wa_info changed; patch by hand'; end if;
    execute replace(d, old_b, new_b);
  end if;
end $m$;
