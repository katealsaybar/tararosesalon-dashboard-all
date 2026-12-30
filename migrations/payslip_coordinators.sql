-- Salon coordinators: view-only payslips of their own branch (Kate, 29 Dec 2026; stylists and beauticians added 30 Dec).
-- payslip_site names the branch for one sign-in; null (everyone else) means no access by this path. The payslips edge function reads it
-- (actions team_list and team_url) and offers no upload, delete or email there. No names or emails in this file: the repo is public.
-- Set it per person:  update public.dashboard_users set payslip_site = 'AQ' where email = '...';
alter table public.dashboard_users add column if not exists payslip_site text
  check (payslip_site in ('KCA', 'SAA', 'MC', 'AQ'));

create or replace function public.my_payslip_site() returns text
language sql stable security definer set search_path = '' as $$
  select d.payslip_site from public.dashboard_users d
  join auth.users u on lower(u.email) = d.email
  where u.id = auth.uid() and u.email_confirmed_at is not null
$$;
revoke all on function public.my_payslip_site() from public, anon;
grant execute on function public.my_payslip_site() to authenticated;
