-- Client Book (Kate, 3 Dec 2026): the profile details of a Phorest client our copy did not have, kept before the Zenoti move.
-- APPLIED 3 Dec 2026 to the dashboard database (gvijxenafoowajqktqvd) on Kate's word. Loaded UAE 44,334 rows and Bahrain 248; no grants to anon or authenticated.
-- From the Zenoti migration slide (Data Validation Call 2, 3 Dec 2026): "Guest demographic information" moves over, and Guest Referrals do not.
-- Phorest holds gender, date of birth, address and who referred her. On 3 Dec 2026 almost none of it is filled in: UAE 44,705 clients read,
-- gender on nearly all (Phorest's default), date of birth 818, referred by 5, address 5. Bahrain 248 clients, date of birth 6.
--   phorest_client_profile   one row per client who has any of it: gender, date_of_birth, referred_by (the Phorest id of the client who referred her),
--                            address1, address2, city, state, postal_code, country (code). Personal data: RLS on, NO grants to anon or authenticated;
--                            written through the push functions (push pass). Nothing in the Client Book reads it yet.
--   push_tables()            phorest_client_profile added to the list the push functions accept
-- Safe to run twice.

create table if not exists public.phorest_client_profile (
  branch text not null, phorest_id text not null,
  gender text, date_of_birth date, referred_by text,
  address1 text, address2 text, city text, state text, postal_code text, country text,
  pulled_at date,
  primary key (branch, phorest_id));
alter table public.phorest_client_profile enable row level security;
revoke all on public.phorest_client_profile from anon, authenticated;

create or replace function public.push_tables()
returns text[]
language sql immutable
as $function$
  select array['sales_transaction_lines','staff_financial_totals','phorest_staff_daily',
               'staff_utilisation','financial_totals','stock_order_lines','client_contacts',
               'phorest_staff_rebooking','client_bookings','stock_levels','phorest_client_emails',
               'phorest_client_branches','phorest_client_notes','phorest_visit_notes','product_usage_lines',
               'phorest_client_since','phorest_appt_requests','phorest_visit_clients','ledger_ncr_clients','ledger_client_lines',
               'phorest_appointments','visit_client_types',
               'phorest_client_photos','phorest_client_reviews','phorest_client_forms','phorest_patch_tests',
               'phorest_client_marketing','phorest_client_profile']
$function$;
