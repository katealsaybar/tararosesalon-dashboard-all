-- Rollback for gift_auto_send_email.sql (21 Dec 2026): put the WhatsApp-only functions back. Email jobs already made are deleted. Run gift_auto_send.sql's function section again after this to restore the older bodies.
delete from public.gift_send_jobs where channel = 'email';
alter table public.gift_send_jobs drop constraint if exists gift_send_jobs_channel_check;
alter table public.gift_send_jobs add constraint gift_send_jobs_channel_check check (channel in ('whatsapp'));
alter table public.gift_send_jobs drop column if exists email;
alter table public.gift_send_config drop column if exists email_enabled;
