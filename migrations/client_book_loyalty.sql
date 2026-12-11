-- Client Book (Kate, 11 Dec 2026): the Phorest loyalty points of each client, kept on the client before the Zenoti move.
-- Frances (coordinator) asked for the loyalty points as a CSV; Kate: they must also sit on the clients in the Client Book ("we forgot to add that").
-- Phorest keeps a loyalty card on the client record (loyaltyCard: serial + points), read from the official API client list.
--   phorest_client_loyalty   one row per client who has a loyalty card: card_serial, points. RLS on, NO grants to anon or authenticated;
--                            written by phorest data export/new clients/sync_client_loyalty.py (replaces the branch's rows), read only through the Client Book view.
-- Step 1 (this file): the table. Step 2 (client_book_loyalty_column.sql, not yet written): a "Loyalty points" column in client_book_base / _cb_rows / client_book_list.
-- Safe to run twice.

create table if not exists public.phorest_client_loyalty (
  branch text not null, phorest_id text not null,
  card_serial text, points integer not null default 0,
  pulled_at date,
  primary key (branch, phorest_id));
alter table public.phorest_client_loyalty enable row level security;
revoke all on public.phorest_client_loyalty from anon, authenticated;

-- push_tables(): the live list on 11 Dec 2026 (it already held phorest_employees and branch_staff_daily, which the older migration files lack) plus the new table.
create or replace function public.push_tables()
returns text[]
language sql immutable
as $function$
  select array['sales_transaction_lines','staff_financial_totals','phorest_staff_daily','staff_utilisation','financial_totals','stock_order_lines',
               'client_contacts','phorest_staff_rebooking','client_bookings','stock_levels','phorest_client_emails','phorest_client_branches',
               'phorest_client_notes','phorest_visit_notes','product_usage_lines','phorest_client_since','phorest_appt_requests','phorest_visit_clients',
               'ledger_ncr_clients','ledger_client_lines','phorest_appointments','visit_client_types','phorest_client_photos','phorest_client_reviews',
               'phorest_client_forms','phorest_patch_tests','phorest_client_marketing','phorest_client_profile','phorest_employees','branch_staff_daily',
               'phorest_client_loyalty']
$function$;
