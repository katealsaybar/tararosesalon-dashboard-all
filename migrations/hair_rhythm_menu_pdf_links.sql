-- Kate, 11 Dec 2026: the Hair Rhythm Blasts menu (hr_blast_items id 'meta', data.menu.rows) now also sends the Hair Rhythm PDFs.
-- APPLIED on Supabase gvijxenafoowajqktqvd on 11 Dec 2026. Safe to run again: it does nothing once the PDF links are in.
-- Blow-dries -> Blow-dry Packages PDF; Treatments and Colour -> Colour Maintenance and Treatments PDF; Smoothing -> Keratin and Smoothing PDF
-- (the smoothing PDF carries the December offer, which ends 24 December 2026). The website link stays first in every row.
update public.hr_blast_items
set data = jsonb_set(data, '{menu,rows}', (
  select jsonb_agg(
    case r->>'k'
      when 'blowdry' then jsonb_set(r, '{t}', to_jsonb((r->>'t') || E'\n\nPrefer it as a PDF? The blow-dry packages, with the terms: https://trk-salon-os.com/assets/hair-rhythm-pdfs/Hair-Rhythm-Blow-dry-Packages.pdf'))
      when 'treatment' then jsonb_set(r, '{t}', to_jsonb((r->>'t') || E'\n\nPrefer it as a PDF? Colour maintenance and treatments, with the terms: https://trk-salon-os.com/assets/hair-rhythm-pdfs/Hair-Rhythm-Colour-Maintenance-and-Treatments.pdf'))
      when 'colour' then jsonb_set(r, '{t}', to_jsonb((r->>'t') || E'\n\nPrefer it as a PDF? Colour maintenance and treatments, with the terms: https://trk-salon-os.com/assets/hair-rhythm-pdfs/Hair-Rhythm-Colour-Maintenance-and-Treatments.pdf'))
      when 'smoothing' then jsonb_set(r, '{t}', to_jsonb((r->>'t') || E'\n\nPrefer it as a PDF? Keratin and Smoothing, with the December offer terms: https://trk-salon-os.com/assets/hair-rhythm-pdfs/Hair-Rhythm-Keratin-and-Smoothing.pdf'))
      else r end
    order by ord)
  from jsonb_array_elements(data->'menu'->'rows') with ordinality as x(r, ord)))
where id = 'meta' and position('hair-rhythm-pdfs' in (data->'menu')::text) = 0;

-- ROLLBACK (removes the added PDF paragraph from every row):
-- update public.hr_blast_items set data = jsonb_set(data, '{menu,rows}', (select jsonb_agg(jsonb_set(r, '{t}', to_jsonb(split_part(r->>'t', E'\n\nPrefer it as a PDF?', 1))) order by ord) from jsonb_array_elements(data->'menu'->'rows') with ordinality as x(r, ord))) where id = 'meta';
