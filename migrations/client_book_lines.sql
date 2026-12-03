-- Client Book (Kate, 3 Dec 2026): the pop-up card shows what a client paid for every service on every visit, from the till lines.
-- APPLIED 3 Dec 2026 to the dashboard database (gvijxenafoowajqktqvd) on Kate's word. Grants: authenticated only.
--
--   public.client_book_lines(p_branch text, p_id text)    the till lines of ONE Client Book client, newest first, read only
--
-- p_branch and p_id are the same two values client_book_card takes (the row's branch, UAE or BAH, and its Phorest id). The lines are matched on
-- sales_transaction_lines.client_id = the Phorest id (27,456 of the 44,949 Client Book clients have lines, from 23 May 2021). A UAE client gets the UAE
-- salons' lines, a Bahrain client gets Bahrain's, so one id never mixes two Phorest businesses.
-- Each line: d date, b branch code, e staff, i item (the "(Refund)" marker removed), r is a refund, k kind (service, product, prepaid),
-- disc the discount in AED, paid what the till took for the line, VAT included (total = net + VAT, checked on 22,749 lines), s the sale id.
-- Deposits, balance payments and voucher sales (stl_item_kind non_sale and voucher) are left out, the way Spent counts. At most 1,500 lines, newest first;
-- more = true when there were more. Same door as client_book_card: security definer, refuses anyone under Level 5, read only, 20 s limit. Safe to run twice.

create or replace function public.client_book_lines(p_branch text, p_id text)
returns jsonb
language plpgsql stable security definer
set search_path to ''
set statement_timeout to '20s'
as $function$
declare out jsonb;
begin
  if coalesce((select m.level from public.dashboard_me() m limit 1), 0) < 5 then
    raise exception 'Client Book is for Level 5 only';
  end if;
  if coalesce(trim(p_id), '') = '' then
    return jsonb_build_object('rows', '[]'::jsonb, 'count', 0, 'more', false, 'from', null);
  end if;

  with k as materialized (
    select ik, public.stl_item_kind(ik) as kind
    from (select distinct coalesce(l.item, '') as ik from public.sales_transaction_lines l where l.client_id = p_id) d
  ), ln as (
    select l.date, l.branch, l.sale_id, trim(coalesce(l.employee_name, '')) as emp, coalesce(l.item, '') as item, k.kind,
           coalesce(l.discount, 0) as disc, coalesce(l.total, 0) as paid
    from public.sales_transaction_lines l
    join k on k.ik = coalesce(l.item, '')
    where l.client_id = p_id
      and k.kind not in ('non_sale', 'voucher')
      and ((p_branch = 'BAH' and l.branch = 'BAH') or (coalesce(p_branch, '') <> 'BAH' and l.branch <> 'BAH'))
  ), shown as (
    select * from ln order by date desc, branch, sale_id, item limit 1500
  )
  select jsonb_build_object(
    'count', (select count(*) from ln),
    'more', (select count(*) from ln) > 1500,
    'from', (select min(date) from ln),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'd', s.date, 'b', s.branch, 'e', s.emp,
        'i', regexp_replace(s.item, '\s*\(Refund\)\s*$', '', 'i'),
        'r', s.item ~* '\(Refund\)\s*$', 'k', s.kind,
        'disc', round(s.disc, 2), 'paid', round(s.paid, 2), 's', s.sale_id
      ) order by s.date desc, s.branch, s.sale_id, s.item) from shown s), '[]'::jsonb)
  ) into out;
  return out;
end
$function$;

revoke all on function public.client_book_lines(text, text) from public, anon;
grant execute on function public.client_book_lines(text, text) to authenticated;
