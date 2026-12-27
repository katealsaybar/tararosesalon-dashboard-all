// Holiday waiting list as CSV, for a Google Sheet (Kate, 22 Dec 2026: "google sheets button").
// The sheet holds one formula, =IMPORTDATA("<this function>?k=<key>"), and Google re-reads it about hourly.
//   GET only. Deployed with verify_jwt off because IMPORTDATA cannot send a header; the check is a long key in the link,
//   compared with public.waitlist_settings 'sheet_token'. Anyone holding the link can read the list, so it is never in git.
//   To shut an old link: update that row with a new value and put the new link in the sheet.
// Nothing is written and nothing about a client is logged.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const STATUS: Record<string, string> = { todo: 'To call', called: 'Called', convo: 'Ongoing convo', waiting: 'Waiting for reply', booked: 'Booked', noans: 'No answer' };

const when = (ts: string | null) =>
  ts ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts)) : '';

// A leading invisible word joiner keeps "+971..." as text (not a number) and stops client typing from running as a formula.
const cell = (v: unknown) => {
  let s = String(v ?? '').replace(/[\r\n\t]+/g, ' ');
  if (/^[=+\-@]/.test(s)) s = '\u2060' + s;
  return '"' + s.replace(/"/g, '""') + '"';
};

const text = (status: number, body: string, type = 'text/plain') =>
  new Response(body, { status, headers: { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return text(405, 'method');
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const key = (new URL(req.url).searchParams.get('k') || '').trim();
  const { data: set, error: se } = await sb.from('waitlist_settings').select('value').eq('key', 'sheet_token').maybeSingle();
  if (se) return text(500, 'db');
  if (!key || !set || key !== set.value) return text(401, 'key');

  const { data, error } = await sb.from('waitlist_requests').select('*').order('received_at', { ascending: false }).limit(5000);
  if (error) return text(500, 'db');

  const head = ['Name', 'Received', 'Phone', 'Email', 'Salon', 'Service', 'Stylist', 'Wants', 'Notes', 'Status', 'Changed by', 'Times sent'];
  const rows = (data || []).map((w) => [w.name, when(w.received_at), w.phone, w.email, w.salon, w.service, w.stylist, w.wants, w.notes, STATUS[w.status] || w.status, w.status_by, w.times_sent]);
  return text(200, [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n'), 'text/csv');
});
