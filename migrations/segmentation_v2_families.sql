-- Segmentation (Kate, 26 Dec 2026: "konti lang families? ibase mo sa client mix"): the Client Mix families, and Phorest's categories under them.
-- Needs segmentation_v2.sql. Patches the live function text and stops if the text it expects is not there. Restore: segmentation_v2_ROLLBACK.sql.
create materialized view public.seg_cats as
with items as materialized (select i.*, public.stl_item_kind(i.item) as kd from public.item_classes((select array_agg(distinct coalesce(item, '')) from public.sales_transaction_lines)) i)
select l.client_id as pid, l.date as d,
  array_remove(array_agg(distinct case i.family when 'colour' then 'Colour' when 'treat' then 'Hair treatments' when 'keratin' then 'Keratin & Smoothing' when 'cut' then 'Cut & style'
    when 'nails' then 'Nails' when 'beauty' then 'Beauty' when 'retail' then 'Retail' when 'extensions' then 'Hair extensions' when 'consult' then 'Consultations' when 'other' then 'Other' end), null) as fams,
  array_remove(array_agg(distinct case when i.family not in ('skip', 'unmapped') then i.category end), null) as cats
from public.sales_transaction_lines l
join items i on i.item = coalesce(l.item, '')
where l.client_id is not null and l.branch <> 'BAH' and i.kd not in ('non_sale', 'voucher') and i.item !~* 'refund'
group by l.client_id, l.date;
create unique index seg_cats_k on public.seg_cats (pid, d);
create index seg_cats_d on public.seg_cats (d);
revoke all on public.seg_cats from public, anon, authenticated;

do $patch$
declare src text;
  procedure_missing text := 'segmentation patch: expected text not found: ';
begin
  src := pg_get_functiondef('public._seg_rows(jsonb)'::regprocedure);
  if position('  never_out boolean :=' in src) = 0 or position('  ), sv as (' in src) = 0 or position('from public.seg_days d where rc_days is not null' in src) = 0
     or position('coalesce(wd.fv, ''{}''::text[]) as fv,' in src) = 0 or position('left join wd on wd.pid = s.pid' in src) = 0 or position('(f_mode is null or cardinality(f_sel) = 0' in src) = 0
  then raise exception '% _seg_rows', procedure_missing; end if;
  src := replace(src, '  never_out boolean :=', '  f_cat text[] := case when jsonb_typeof(o -> ''family'' -> ''cats'') = ''array'' then array(select jsonb_array_elements_text(o -> ''family'' -> ''cats'')) else ''{}''::text[] end;
  never_out boolean :=');
  src := replace(src, '  ), sv as (', '  ), fc as (
    select k.pid, array_agg(distinct f.x) as fv from public.seg_cats k cross join lateral unnest(k.fams) f(x) where k.d > w_from and k.d <= w_to group by k.pid
  ), cc as (
    select k.pid, array_agg(distinct f.x) as cv from public.seg_cats k cross join lateral unnest(k.cats) f(x) where cardinality(f_cat) > 0 and k.d > w_from and k.d <= w_to group by k.pid
  ), sv as (');
  src := replace(src, 'from public.seg_days d where rc_days is not null', 'from public.seg_cats d where rc_days is not null');
  src := replace(src, 'coalesce(wd.fv, ''{}''::text[]) as fv,', 'coalesce(fc.fv, ''{}''::text[]) as fv, coalesce(cc.cv, ''{}''::text[]) as cv,');
  src := replace(src, 'left join wd on wd.pid = s.pid', 'left join wd on wd.pid = s.pid left join fc on fc.pid = s.pid left join cc on cc.pid = s.pid');
  src := regexp_replace(src, '\(f_mode is null or cardinality\(f_sel\) = 0[^\n]*as c_family,',
    '(f_mode is null or (cardinality(f_cat) = 0 and cardinality(f_sel) = 0) or case f_mode when ''had'' then case when cardinality(f_cat) > 0 then b.cv && f_cat else b.fv && f_sel end
        when ''none'' then not (case when cardinality(f_cat) > 0 then b.cv && f_cat else b.fv && f_sel end) else true end) as c_family,');
  execute src;

  src := pg_get_functiondef('public.seg_overview(jsonb)'::regprocedure);
  if position('''pulled'', jsonb_build_object(' in src) = 0 then raise exception '% seg_overview', procedure_missing; end if;
  src := replace(src, '''pulled'', jsonb_build_object(', '''cats'', (select coalesce(jsonb_agg(jsonb_build_object(''f'', t.f, ''c'', t.category) order by t.f, t.category), ''[]''::jsonb) from (
      select distinct case s.family when ''colour'' then ''Colour'' when ''treat'' then ''Hair treatments'' when ''keratin'' then ''Keratin & Smoothing'' when ''cut'' then ''Cut & style''
        when ''nails'' then ''Nails'' when ''beauty'' then ''Beauty'' when ''retail'' then ''Retail'' when ''extensions'' then ''Hair extensions'' when ''consult'' then ''Consultations'' when ''other'' then ''Other'' end as f, s.category
      from public.service_families s where s.family not in (''skip'', ''unmapped'') and exists (select 1 from public.seg_cats k where s.category = any (k.cats))) t),
    ''pulled'', jsonb_build_object(');
  execute src;

  src := pg_get_functiondef('public.seg_refresh()'::regprocedure);
  if position('concurrently public.seg_extra;' in src) = 0 then raise exception '% seg_refresh', procedure_missing; end if;
  src := replace(src, 'concurrently public.seg_extra;', 'concurrently public.seg_extra;
  refresh materialized view concurrently public.seg_cats;');
  execute src;
end $patch$;
