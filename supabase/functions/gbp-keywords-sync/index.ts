// The words people typed on Google before a salon's listing showed (Kate, 29 Nov 2026), from Metricool's Google Business Profile keywords,
// into gbp_keywords (migrations/gbp_google_profile.sql). Google gives these a calendar month at a time and only once the month is over, so
// every run reads the last few COMPLETE months again and a month already held is simply overwritten.
// Reads the Metricool API with secret METRICOOL_USER_TOKEN (Kate's account, userId 4877991), like metricool-sync.
// Body/query: { months?: how many complete months back (default 3), from_month?: 'YYYY-MM' and to_month?: 'YYYY-MM' for a backfill, only?: 'AQ' }.
// A value of 0 is Google hiding a small count; it is stored as 0.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const USER_ID = '4877991';
const API = 'https://app.metricool.com/api';
const BRANDS: Record<string, string> = { KCA: '6329614', SAA: '6555686', AQ: '6555695', MC: '6555691', BAH: '6531507' };
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
const clean = (s: any) => String(s ?? '').replace(/\u0000/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').trim();
const ym = (d: Date) => d.getFullYear() * 12 + d.getMonth();            // month number
const first = (n: number) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}-01`;
const last = (n: number) => { const d = new Date(Math.floor((n + 1) / 12), (n + 1) % 12, 0); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

Deno.serve(async (req) => {
  const u = new URL(req.url);
  let body: any = {};
  if (req.method === 'POST') { try { body = await req.json(); } catch (_) {} }
  const token = Deno.env.get('METRICOOL_USER_TOKEN') || '';
  if (!token) return json({ ok: false, error: 'METRICOOL_USER_TOKEN is not set' });
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const only = String(u.searchParams.get('only') || body.only || '').toUpperCase();
  const dubaiNow = new Date(Date.now() + 4 * 3600e3);
  const thisMonth = ym(new Date(dubaiNow.getUTCFullYear(), dubaiNow.getUTCMonth(), 1));
  const parse = (s: string) => { const m = /^(\d{4})-(\d{2})$/.exec(s || ''); return m ? +m[1] * 12 + (+m[2] - 1) : null; };
  const fromM = parse(String(u.searchParams.get('from_month') || body.from_month || ''));
  const toM = Math.min(parse(String(u.searchParams.get('to_month') || body.to_month || '')) ?? thisMonth - 1, thisMonth - 1);
  const n = Number(u.searchParams.get('months') || body.months || 3) || 3;
  const start = fromM !== null ? fromM : thisMonth - n;
  const out: any = { ok: true, months: [], report: {}, errors: [] };
  for (let m = start; m <= toM; m++) out.months.push(first(m).slice(0, 7));
  for (const [code, blog] of Object.entries(BRANDS)) {
    if (only && only !== code) continue;
    out.report[code] = {};
    for (let m = start; m <= toM; m++) {
      const month = first(m);
      try {
        const qs = new URLSearchParams({ userId: USER_ID, blogId: blog, from: `${month}T00:00:00+04:00`, to: `${last(m)}T23:59:59+04:00`, timezone: 'Asia/Dubai' });
        const r = await fetch(`${API}/v2/analytics/keywords/gbp?${qs}`, { headers: { 'X-Mc-Auth': token } });
        if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 120)}`);
        const data: any[] = (await r.json()).data || [];
        const byKey = new Map<string, number>();
        for (const x of data) { const k = clean(x.keyword); if (!k) continue; byKey.set(k, Math.max(byKey.get(k) ?? 0, Math.round(Number(x.value) || 0))); }
        const rows = [...byKey].map(([keyword, value]) => ({ branch: code, month, keyword, value, read_at: new Date().toISOString() }));
        for (let i = 0; i < rows.length; i += 500) {
          const { error } = await sb.from('gbp_keywords').upsert(rows.slice(i, i + 500), { onConflict: 'branch,month,keyword' });
          if (error) throw new Error('gbp_keywords: ' + error.message);
        }
        out.report[code][month.slice(0, 7)] = rows.length;
      } catch (e) { out.errors.push(`${code} ${month.slice(0, 7)}: ${(e as Error).message || e}`); }
    }
  }
  out.ok = !out.errors.length;
  return json(out);
});
