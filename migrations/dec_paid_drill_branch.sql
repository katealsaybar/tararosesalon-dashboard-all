-- Paid pop-up: add "Branch paid at" (Kate, 17 Dec 2026: every client pop-up has the complete columns, like Booked a smoothing).
-- dec_paid_drill gets one more key on each client row: 'br' = the branch code(s) where she paid since the message went out, comma separated (SAA,KCA).
-- Nothing else about the function changes: same clients, same figures, same order. Level and guard are untouched.
-- Done by editing the LIVE definition in place, so nothing another session changed is lost (the live one also has blast_id = 'dec-smoothing', which the older migrations/dec_paid_drill.sql does not).
-- Restore point: dec_sender_backup, batch 'dec_paid_drill_17dec_branch' (the whole function as it was). To roll back: select def from dec_sender_backup where batch = 'dec_paid_drill_17dec_branch' and run it.
insert into public.dec_sender_backup (batch, fn, def)
select 'dec_paid_drill_17dec_branch', 'dec_paid_drill', pg_get_functiondef(p.oid)
from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'dec_paid_drill';

do $do$
declare v text;
  pairs text[][] := array[
    array['select public.stl_key_fold(public.stl_client_key(l.client_name)) as k, l.date, l.item, l.total,',
          'select public.stl_key_fold(public.stl_client_key(l.client_name)) as k, l.date, l.item, l.total, l.branch,'],
    array['ln as (select fs.k, sl.date, sl.item, sl.total, sl.vis_ok from fs',
          'ln as (select fs.k, sl.date, sl.item, sl.total, sl.vis_ok, sl.branch from fs'],
    array['select ln.k, ln.date, ln.item, ln.total, ln.vis_ok, c.family, c.kind, c.category',
          'select ln.k, ln.date, ln.item, ln.total, ln.vis_ok, ln.branch, c.family, c.kind, c.category'],
    array['select w.k, w.client_name, w.phone, w.salon, w.grp, w.spent, w.last_d,
           string_agg(distinct initcap',
          'select w.k, w.client_name, w.phone, w.salon, w.grp, w.spent, w.last_d,
           string_agg(distinct l.branch, '','' order by l.branch) filter (where l.branch is not null) as br,
           string_agg(distinct initcap'],
    array['''cats'', p.cats, ''it'', p.it)',
          '''cats'', p.cats, ''it'', p.it, ''br'', p.br)']
  ];
  i int; n int;
begin
  select pg_get_functiondef(p.oid) into v from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = 'dec_paid_drill';
  if v is null then raise exception 'dec_paid_drill not found'; end if;
  for i in 1..array_length(pairs, 1) loop
    n := (length(v) - length(replace(v, pairs[i][1], ''))) / length(pairs[i][1]);
    if n <> 1 then raise exception 'edit % matched % times, expected 1', i, n; end if;
    v := replace(v, pairs[i][1], pairs[i][2]);
  end loop;
  execute v;
end $do$;
revoke all on function public.dec_paid_drill(text, text, text) from public, anon, authenticated;
grant execute on function public.dec_paid_drill(text, text, text) to authenticated;
