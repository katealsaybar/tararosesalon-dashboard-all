-- Staff WhatsApp sending window now opens at 8:00 Dubai time instead of 9:00 (Kate, 3 Dec 2026, Ate Jums asked for 8 am).
-- The window is staff_wa_config.hour_from / hour_to; the staff-wa-worker cron (job 32) already runs every minute all day, so only this value had to change.
-- Payslip jobs (batch 'payslip-YYYY-MM') ignore the window; this moves the start for everything else, including the team survey messages.
-- APPLIED 3 Dec 2026 on gvijxenafoowajqktqvd.
update public.staff_wa_config set hour_from = 8, updated_at = now(), updated_by = 'Kate Alsaybar' where id = 1;
alter table public.staff_wa_config alter column hour_from set default 8;
