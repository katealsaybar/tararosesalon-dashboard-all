// December blasts: what WhatsApp did with ONE test message (Kate, 21 Dec 2026).
// Why it exists: the Test to Kate's number button said "sent" when respond.io had only accepted the message. Meta can still refuse it afterwards (21 Dec: error #132000, the gifting
// template wants 2 parameters and the test sent 1), so nothing reached the phone while the page said sent. dec-send-worker only looks at real sends, never at tests.
// This function reads respond.io for the one test row the page asks about, saves delivered / read / failed (with Meta's reason) on that row with dec_send_status_save, and answers with it.
// Read only on respond.io. Nothing is sent, queued, tagged or closed. A STOP is never read from a test (Kate's own number must not go on the opt-out list).
// Only a signed-in Level 5 user gets an answer: the caller's own login is used to run dec_send_test_get (it refuses anyone else) before anything is read. verify_jwt on.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const TOK = Deno.env.get('RESPOND_TOKEN') || '';
const API = 'https://api.respond.io/v2';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Same reading of a message's status as dec-send-worker (best word reached wins).
function statusWords(it: any): string[] {
  const raw = it?.status ?? it?.message?.status ?? it?.deliveryStatus;
  const out: string[] = [];
  const add = (v: any) => {
    if (typeof v === 'string') out.push(v.trim().toLowerCase());
    else if (v && typeof v === 'object') { const x = v.value ?? v.status ?? v.name; if (typeof x === 'string') out.push(x.trim().toLowerCase()); }
  };
  if (Array.isArray(raw)) raw.forEach(add); else add(raw);
  return out;
}
function deliveryOf(it: any): string | null {
  const w = statusWords(it);
  if (!w.length) return null;
  if (w.some((x) => x === 'read' || x === 'seen')) return 'read';
  if (w.some((x) => x === 'delivered')) return 'delivered';
  if (w.some((x) => x === 'failed' || x === 'undelivered' || x === 'error')) return 'failed';
  if (w.some((x) => x === 'sent' || x === 'pending' || x === 'queued' || x === 'accepted')) return 'sent';
  return null;
}
function strsIn(o: any, out: string[], depth = 0) {
  if (o == null || depth > 6) return;
  if (typeof o === 'string') { out.push(o.replace(/\s+/g, ' ').trim()); return; }
  if (Array.isArray(o)) { o.forEach((x) => strsIn(x, out, depth + 1)); return; }
  if (typeof o === 'object') for (const k of Object.keys(o)) strsIn(o[k], out, depth + 1);
}
const STATUS_WORDS = new Set(['failed', 'sent', 'delivered', 'read', 'pending', 'queued', 'accepted', 'undelivered', 'error', 'seen']);
function failReason(it: any): string {
  const parts: string[] = [];
  for (const p of [it?.status, it?.message?.status, it?.error, it?.message?.error, it?.failedReason, it?.message?.failedReason, it?.failure, it?.message?.failure]) strsIn(p, parts);
  const text = [...new Set(parts.filter((s) => s && !STATUS_WORDS.has(s.toLowerCase())))].join(' | ');
  return (text || 'Failed after respond.io accepted it, no reason in the message data').slice(0, 280);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
  if (!TOK) return json({ error: 'no token' }, 500);
  let id = 0;
  try { id = Number((await req.json())?.id); } catch (_) { /* below */ }
  if (!id) return json({ error: 'no id' }, 400);

  // Only a Level 5 user who may read this test row (dec_send_test_get refuses everyone else, and answers nothing for a row that is not a test).
  const url = Deno.env.get('SUPABASE_URL')!;
  const who = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } });
  const g = await who.rpc('dec_send_test_get', { p_id: id });
  if (g.error || !g.data) return json({ error: 'not allowed' }, 403);

  const sb = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: t } = await sb.from('dec_send_jobs').select('id, contact_id, message_id, sent_at, status, dry, is_test').eq('id', id).eq('is_test', true).maybeSingle();
  if (t && !t.dry && t.status === 'sent' && t.contact_id && t.message_id) {
    const m = await fetch(`${API}/contact/id:${t.contact_id}/message/list?limit=30`, { headers: { Authorization: `Bearer ${TOK}` } });
    if (m.ok) {
      const mj = await m.json();
      const items: any[] = mj.items || mj.data || [];
      const out = items.find((it) => it.traffic === 'outgoing' && String(it.messageId) === String(t.message_id));
      const delivery = out ? deliveryOf(out) : null;
      const code = out && delivery === 'failed' ? failReason(out) : null;
      if (delivery) await sb.rpc('dec_send_status_save', { p_id: id, p_delivery: delivery, p_err_code: code, p_stop: false });
    }
  }
  const { data: r } = await sb.from('dec_send_jobs').select('status, error, dry, delivery, err_code').eq('id', id).eq('is_test', true).maybeSingle();
  return json(r || {});
});
