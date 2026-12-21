// Holiday waiting list intake (Kate, 21 Dec 2026, Babel card #36).
// The Gravity Forms "Waitlist form" on tararosesalon.com (form 2) sends every new entry here through its Webhooks feed
// (Forms > Waitlist form > Settings > Webhooks, POST, request format JSON, "Select fields" with the keys below).
//   POST only. Deployed with verify_jwt off because WordPress cannot send a Supabase JWT; the check is a long key in the link
//   (?k=...), compared with public.waitlist_settings 'intake_token'. A wrong or missing key stores nothing and answers 401.
// Keys read from the body (JSON or form fields), first one found wins:
//   name, phone, email, salon (or branch), service, stylist, wants (or date), notes, entry_id
// One row per phone number (last 9 digits): a second entry from the same number updates the details and keeps the status,
// except No answer, which goes back to To call. Nothing is logged except counts; no name, phone or email goes to the logs.
// Answers: 200 stored, 400 no name or no usable phone, 401 wrong key, 405 not POST, 500 database trouble (the form retries).
import { createClient } from 'jsr:@supabase/supabase-js@2';

const pick = (o: Record<string, unknown>, keys: string[], max: number): string | null => {
  for (const k of keys) {
    const v = o[k];
    if (v == null) continue;
    // Gravity Forms choice labels can carry an invisible word joiner (U+2060) or other zero-width marks (seen on the
    // branch, 21 Dec 2026). Strip them so the same branch is always the same text on the dashboard.
    const s = (Array.isArray(v) ? v.join(', ') : String(v)).replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '').replace(/\s+/g, ' ').trim();
    if (s) return s.slice(0, max);
  }
  return null;
};

const J = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return J(405, { ok: false, error: 'method' });
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const key = (new URL(req.url).searchParams.get('k') || req.headers.get('x-waitlist-key') || '').trim();
  const { data: set, error: se } = await sb.from('waitlist_settings').select('value').eq('key', 'intake_token').maybeSingle();
  if (se) return J(500, { ok: false, error: 'db' });
  if (!key || !set || key !== set.value) return J(401, { ok: false, error: 'key' });

  let body: Record<string, unknown> = {};
  try {
    const ct = req.headers.get('content-type') || '';
    if (ct.includes('application/json')) body = await req.json();
    else { const f = await req.formData(); f.forEach((v, k) => { body[k] = typeof v === 'string' ? v : ''; }); }
  } catch (_) { return J(400, { ok: false, error: 'body' }); }

  const name = pick(body, ['name', 'Name'], 120);
  const phone = pick(body, ['phone', 'Phone'], 40);
  const phoneKey = (phone || '').replace(/\D/g, '').slice(-9);
  if (!name || phoneKey.length < 7) return J(400, { ok: false, error: 'name or phone' });

  const row = {
    name, phone, phone_key: phoneKey,
    email: pick(body, ['email', 'Email'], 160),
    salon: pick(body, ['salon', 'branch', 'Branch'], 60),
    service: pick(body, ['service', 'Service'], 160),
    stylist: pick(body, ['stylist', 'Stylist'], 120),
    wants: pick(body, ['wants', 'date', 'Date'], 60),
    notes: pick(body, ['notes', 'Notes'], 1000),
    gf_entry_id: pick(body, ['entry_id', 'id'], 30),
  };

  const ins = await sb.from('waitlist_requests').insert(row);
  if (!ins.error) return J(200, { ok: true, repeat: false });
  if (ins.error.code !== '23505') return J(500, { ok: false, error: 'db' });

  // Same phone number again: newest details win, status stays (No answer goes back to To call).
  const { data: cur, error: ce } = await sb.from('waitlist_requests').select('id, status, times_sent').eq('phone_key', phoneKey).maybeSingle();
  if (ce || !cur) return J(500, { ok: false, error: 'db' });
  const up = await sb.from('waitlist_requests').update({
    ...row, received_at: new Date().toISOString(), times_sent: (cur.times_sent || 1) + 1,
    ...(cur.status === 'noans' ? { status: 'todo', status_by: null, status_at: null } : {}),
  }).eq('id', cur.id);
  if (up.error) return J(500, { ok: false, error: 'db' });
  return J(200, { ok: true, repeat: true });
});
