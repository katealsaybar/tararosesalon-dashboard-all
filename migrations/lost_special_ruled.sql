-- Kate, 30 Nov 2026: Lost Client Blasts (October), "Paid at the till since the blast (special ruled)" counted EVERY messaged client's sales after 31 Oct (124 clients, AED 96,390).
-- Only the clients Coach Emma agreed to honour (booked after 31 Oct, appointments to Dec 2026) belong there. APPLIED live 30 Nov 2026.
-- The list comes from Kate's October message to the front desk ("pero sabi ni Coach Emma we need to honour yung mga naka-book na after oct 31. 9 clients sila"):
-- Tiana Leigh, Olivia Pilkinton, Jennifer Caster, Nida Malik, Katja Pittelkau (KCA), Grace Lees (MC), Amanda Trathali, Aimee Sawyer, Louise Burmingham (SAA).
-- A second October message named 10 clients the rate would NOT apply to (it adds Cristine Samaha and Candace Lum, and has no Louise Burmingham). Those two are NOT in the table.
-- Kate thinks the real list is 12 to 14: add the missing ones with one insert (client_key is the lower case name as in lost_send_flags):
--   insert into public.lost_special_ruled (client_key, display_name, branch, appointment, note) values ('name here', 'Name Here', 'KCA', 'date, stylist, services', 'Colour 20% off colour and cut, min AED 500');
-- Result 30 Nov: Special ruled AED 3,856, 4 of the 9 clients have paid so far (was AED 96,390, 124 clients). October only is unchanged (AED 43,287, 61 clients).
-- NOT changed: lost_campaign_money still gives "paid" for ALL sales after the first message, so Spent vs paid and the Money from the bookings section on the October page still use the bigger figure.
-- Rollback: lost_paid_split_pre_special_30nov(text, date) is the old function (service_role only); rename it back. The table can stay.

create table if not exists public.lost_special_ruled (
  client_key text primary key,
  display_name text not null,
  branch text,
  appointment text,
  note text,
  added_at timestamptz not null default now()
);
alter table public.lost_special_ruled enable row level security;
revoke all on public.lost_special_ruled from public, anon, authenticated;
grant select on public.lost_special_ruled to service_role;

insert into public.lost_special_ruled (client_key, display_name, branch, appointment, note) values
 ('tiana leigh','Tiana Leigh','KCA','1 Nov, Lizanie Jacobsz, full balayage, toner, cut','Colour 20% off colour and cut, min AED 500'),
 ('olivia pilkinton','Olivia Pilkinton','KCA','14 Nov, April Miraflor, balayage refresh, cut','Colour 20% off colour and cut, min AED 500'),
 ('jennifer caster','Jennifer Caster','KCA','29 Nov, Katie Sanchez, toner, blowdry','Colour 20% off colour and cut, min AED 500'),
 ('nida malik','Nida Malik','KCA','30 Nov, Jeida Rachmanova, full balayage','Colour 20% off colour and cut, min AED 500'),
 ('katja pittelkau','Katja Pittelkau','KCA','12 Dec, Chalani Kaushallya, full head foils, toner, colour lock, cut','Colour 20% off colour and cut, min AED 500'),
 ('grace lees','Grace Lees','MC','25 Nov, Robyn Hart, half foils, toner, cut','Colour 20% off colour and cut, min AED 500'),
 ('amanda trathali','Amanda Trathali','SAA','18 Nov, Shelley Douglas, toner, cut','Colour 20% off colour and cut, min AED 500'),
 ('aimee sawyer','Aimee Sawyer','SAA','22 Nov, Holly Branchett, half head foils, cut','Colour 20% off colour and cut, min AED 500'),
 ('louise burmingham','Louise Burmingham','SAA','7 Nov and 25 Nov (Vicki Taylor), 16 Dec (April Miraflor), root colour, toner, blowdry','Smoothing 30% off smoothing, no minimum')
on conflict (client_key) do nothing;

do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.lost_paid_split(text,date)'::regprocedure);
  if d like '%lost_special_ruled%' then raise notice 'already patched'; return; end if;
  execute replace(d, 'FUNCTION public.lost_paid_split(', 'FUNCTION public.lost_paid_split_pre_special_30nov(');
  n := replace(d, E'''special'', jsonb_build_object(''aed'', coalesce((select sum(spent) from w where not in_oct), 0),\n                                  ''clients'', (select count(*) from w where not in_oct and spent > 0 and vis)))',
                  E'''special'', jsonb_build_object(''aed'', coalesce((select sum(spent) from w where not in_oct and k in (select client_key from public.lost_special_ruled)), 0),\n                                  ''clients'', (select count(*) from w where not in_oct and spent > 0 and vis and k in (select client_key from public.lost_special_ruled)),\n                                  ''listed'', (select count(*) from public.lost_special_ruled)))');
  if n = d or n not like '%lost_special_ruled%' then raise exception 'patch failed'; end if;
  execute n;
end $do$;
revoke all on function public.lost_paid_split_pre_special_30nov(text,date) from public, anon, authenticated;
