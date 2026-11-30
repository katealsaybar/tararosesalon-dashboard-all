-- Kate, 30 Nov 2026: Nov Results, the box "Came in or booked" has Came in already (paid, 123) and Booked, not come in yet (26).
-- nov_drill gets metric 'notyet' (per client): booked or came in since the message (the 'since' rule) and nothing paid at the till yet.
-- since (149) = paid (123) + notyet (26) on 30 Nov: every paid client is already inside 'since'.
-- Rollback: nov_drill_pre_notyet_30nov (copy of the function before this change); rename it back, or re-run the earlier nov_drill migration.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.nov_drill(text,text,text,text,text,text)'::regprocedure);
  if d like '%''notyet''%' then raise notice 'nov_drill already has notyet'; return; end if;
  execute replace(d, 'FUNCTION public.nov_drill(', 'FUNCTION public.nov_drill_pre_notyet_30nov(');
  n := d;
  n := replace(n, '''people'', ''both'')', '''people'', ''both'', ''notyet'')');
  n := replace(n, E'      when ''since'' then status = ''sent'' and (ahead or booked_since or came_in)\n',
                  E'      when ''since'' then status = ''sent'' and (ahead or booked_since or came_in)\n      when ''notyet'' then status = ''sent'' and (ahead or booked_since or came_in) and not coalesce(spent > 0, false)\n');
  if n = d or n not like '%when ''notyet'' then%' or n not like '%''both'', ''notyet'')%' then raise exception 'nov_drill patch did not apply'; end if;
  execute n;
end $do$;
revoke all on function public.nov_drill_pre_notyet_30nov(text,text,text,text,text,text) from public, anon, authenticated;
