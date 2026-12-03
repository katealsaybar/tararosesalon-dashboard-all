-- Employee Records (Kate, 3 Dec 2026): one page for every Phorest staff record, built for the Zenoti move
-- ("Employees" on Zenoti data validation call 2). What Zenoti brings over from Phorest, what is missing, and four go-live checks.
--
-- Where the rows come from:
--   phorest_employees        active staff, SAA KCA MC AQ, pulled from Phorest's official API (GET /branch/{id}/staff) by
--                            "phorest data export/employees/sync_employees.py" in the cowork repo. Holds name, position, email, mobile,
--                            show online, and how many services the person is NOT blocked from. No PINs, no birth dates, no addresses.
--   phorest_staff_roster     leavers (archived) for all five branches, and the Bahrain active list (no live pull for Bahrain yet).
--   phorest_shifts           the rota, so the card shows the next 14 days of shifts (already synced for the Service Calendar).
--   leave_calendar_people    department for the accounts team and the call centre, and the staff photo path.
--   employee_records_edits   what people tick or change on the page: the four go-live checks and a hand-set department.
--
-- Not in Phorest at all: gender (Zenoti asks for it, Phorest has no field for it), and a department. Department is worked out from the
-- position and can be changed on the card. Gender shows as "Not pulled yet".
--
-- Every table here has row level security on and no policy. The two functions are the only door, they are security definer, and they
-- refuse anyone under Level 5 (the Client Book level), because the table policies check membership, not level.
-- Safe to run twice.

create table if not exists public.phorest_employees (
  branch           text    not null,                 -- SAA, KCA, MC, AQ
  staff_id         text    not null,                 -- Phorest staffId
  first_name       text    not null default '',
  last_name        text    not null default '',
  position         text    not null default '',      -- Phorest staff category, e.g. '2 Senior Stylist'
  email            text,
  mobile           text,
  show_online      boolean not null default true,    -- the opposite of Phorest's hideFromOnlineBookings
  hide_appt        boolean not null default false,   -- Phorest hideFromAppointmentScreen
  services_total   int,                              -- services the salon offers
  services_blocked int,                              -- services this person is disqualified from
  pulled_at        date    not null default current_date,
  primary key (branch, staff_id)
);
alter table public.phorest_employees enable row level security;
revoke all on public.phorest_employees from anon, authenticated;

create table if not exists public.employee_records_edits (
  staff_key   text primary key,                      -- 'SAA:<Phorest staffId>' for a live record, 'R:<roster id>' for a roster record
  department  text,                                  -- Hair, Beauty, Accounts, Reception, Operations, Admin; null = worked out from the position
  rev_roles   boolean not null default false,        -- Staff roles and jobs checked
  rev_svc     boolean not null default false,        -- Employee service capability checked
  rev_sched   boolean not null default false,        -- Schedules and block outs checked
  rev_comm    boolean not null default false,        -- Commissions checked
  updated_by  text,
  updated_at  timestamptz not null default now()
);
alter table public.employee_records_edits enable row level security;
revoke all on public.employee_records_edits from anon, authenticated;

-- The sync script writes phorest_employees through push_insert and push_delete, the same lock as every other pulled table.
create or replace function public.push_tables()
returns text[] language sql immutable as $$
  select array['sales_transaction_lines','staff_financial_totals','phorest_staff_daily',
               'staff_utilisation','financial_totals','stock_order_lines','client_contacts',
               'phorest_staff_rebooking','client_bookings','stock_levels','phorest_client_emails',
               'phorest_client_branches','phorest_client_notes','phorest_visit_notes','product_usage_lines',
               'phorest_client_since','phorest_appt_requests','phorest_visit_clients','ledger_ncr_clients','ledger_client_lines',
               'phorest_appointments','visit_client_types',
               'phorest_client_photos','phorest_client_reviews','phorest_client_forms','phorest_patch_tests',
               'phorest_client_marketing','phorest_client_profile','phorest_employees']
$$;

-- Department from the Phorest position (Kate, 3 Dec 2026). Hair, Beauty, Accounts, Reception, Operations, Admin.
-- Phorest's "Owner" and "Consultant" logins are Operations, "Head Coordinator" is Reception, "Assistant" is Hair, "Office/Admin" is Admin.
create or replace function public.employee_dept(p_position text, p_name text)
returns text language sql stable security definer set search_path to '' as $$
  select coalesce(
    (select case lower(p.department) when 'accounts' then 'Accounts' when 'callcentre' then 'Reception' end
       from public.leave_calendar_people p
      where lower(regexp_replace(trim(p.name), '\s+', ' ', 'g')) = lower(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'))
        and p.department is not null limit 1),
    case
      when p_position ~* 'beautic|beauty|therap|nail' then 'Beauty'
      when p_position ~* 'stylist|style director|creative director|assistant' then 'Hair'
      when p_position ~* 'receptionist|coordinator' then 'Reception'
      when p_position ~* 'office|admin' then 'Admin'
      else 'Operations'
    end)
$$;

create or replace function public.employee_records()
returns jsonb
language plpgsql stable security definer
set search_path to ''
set statement_timeout to '20s'
as $function$
declare out jsonb;
begin
  if coalesce((select m.level from public.dashboard_me() m limit 1), 0) < 5 then
    raise exception 'Employee Records is for Level 5 only';
  end if;

  with live as (
    select e.branch, e.branch || ':' || e.staff_id as k, e.staff_id,
           regexp_replace(trim(e.first_name || ' ' || e.last_name), '(\m\S+)\s+\1(\s|$)', '\1\2', 'gi') as nm,
           regexp_replace(e.position, '^\d+\s*', '') as pos,
           e.email, e.mobile, e.show_online, e.services_total, e.services_blocked, e.pulled_at, 'live' as src, false as archived
    from public.phorest_employees e
  ), roster as (
    select r.branch, 'R:' || r.id::text as k, null::text as staff_id,
           regexp_replace(trim(r.staff_name), '(\m\S+)\s+\1(\s|$)', '\1\2', 'gi') as nm,
           coalesce(nullif(r.position_clean, ''), regexp_replace(coalesce(r.position, ''), '^\d+\s*', '')) as pos,
           null::text as email, null::text as mobile, null::boolean as show_online,
           null::int as services_total, null::int as services_blocked, r.pulled_on as pulled_at,
           'roster' as src, r.archived
    from public.phorest_staff_roster r
    where r.branch in ('SAA', 'KCA', 'MC', 'AQ', 'BAH')
      and (r.archived or r.branch = 'BAH')
  ), allr as (
    select * from live union all select * from roster
  ), sh as (
    select s.branch || ':' || s.staff_id as k,
           jsonb_agg(jsonb_build_array(s.date, to_char(s.start_time, 'HH24:MI'), to_char(s.end_time, 'HH24:MI')) order by s.date) as days
    from public.phorest_shifts s
    where s.kind = 'WORKING' and s.date between current_date and current_date + 13
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'k', a.k,
      'branch', a.branch,
      'name', a.nm,
      'pos', a.pos,
      'dept', coalesce(ed.department, public.employee_dept(a.pos, a.nm)),
      'dept_set', ed.department is not null,
      'archived', a.archived,
      'src', a.src,
      'email', nullif(trim(coalesce(a.email, '')), ''),
      'mobile', nullif(trim(coalesce(a.mobile, '')), ''),
      'online', a.show_online,
      'svc', case when a.services_total is null then null else greatest(a.services_total - coalesce(a.services_blocked, 0), 0) end,
      'svc_role', a.pos ~* 'stylist|style director|creative director|beautic|therap|nail',
      'sch', case when a.src = 'live' then coalesce(sh.days, '[]'::jsonb) else null end,
      'photo', (select p.photo from public.leave_calendar_people p
                 where coalesce(p.photo, '') <> '' and lower(regexp_replace(trim(p.name), '\s+', ' ', 'g')) = lower(regexp_replace(trim(a.nm), '\s+', ' ', 'g')) limit 1),
      'pulled', a.pulled_at,
      'rev', jsonb_build_object('roles', coalesce(ed.rev_roles, false), 'svc', coalesce(ed.rev_svc, false), 'sched', coalesce(ed.rev_sched, false), 'comm', coalesce(ed.rev_comm, false))
    ) order by a.archived, a.branch, lower(a.nm)), '[]'::jsonb)
  into out
  from allr a
  left join sh on sh.k = a.k
  left join public.employee_records_edits ed on ed.staff_key = a.k
  where lower(a.pos) <> 'business';       -- Phorest's BUSINESS logins are not people

  return out;
end
$function$;

create or replace function public.employee_save(p_key text, p_department text default null, p_rev jsonb default null)
returns void
language plpgsql security definer
set search_path to ''
as $function$
declare d text := nullif(trim(coalesce(p_department, '')), '');
begin
  if coalesce((select m.level from public.dashboard_me() m limit 1), 0) < 5 then
    raise exception 'Employee Records is for Level 5 only';
  end if;
  if d is not null and d not in ('Hair', 'Beauty', 'Accounts', 'Reception', 'Operations', 'Admin') then
    raise exception 'Unknown department';
  end if;
  insert into public.employee_records_edits as e (staff_key, department, rev_roles, rev_svc, rev_sched, rev_comm, updated_by, updated_at)
  values (p_key, d,
          coalesce((p_rev ->> 'roles')::boolean, false), coalesce((p_rev ->> 'svc')::boolean, false),
          coalesce((p_rev ->> 'sched')::boolean, false), coalesce((p_rev ->> 'comm')::boolean, false),
          public.kb_me_email(), now())
  on conflict (staff_key) do update set
    department = case when p_department is null and p_rev is not null then e.department else d end,
    rev_roles  = case when p_rev is null then e.rev_roles  else coalesce((p_rev ->> 'roles')::boolean, false) end,
    rev_svc    = case when p_rev is null then e.rev_svc    else coalesce((p_rev ->> 'svc')::boolean, false) end,
    rev_sched  = case when p_rev is null then e.rev_sched  else coalesce((p_rev ->> 'sched')::boolean, false) end,
    rev_comm   = case when p_rev is null then e.rev_comm   else coalesce((p_rev ->> 'comm')::boolean, false) end,
    updated_by = public.kb_me_email(), updated_at = now();
end
$function$;

revoke all on function public.employee_dept(text, text) from public, anon, authenticated;
revoke all on function public.employee_records() from public, anon;
revoke all on function public.employee_save(text, text, jsonb) from public, anon;
grant execute on function public.employee_records() to authenticated;
grant execute on function public.employee_save(text, text, jsonb) to authenticated;
