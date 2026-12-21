// dec-blast-chats (Kate, 16 Dec 2026: "2. replies 3. taps 4. chats"): reads, for EVERY December blast, who wrote back, which button she tapped, whether the chat has a person on it
// and whether the last word is hers. Pairs with migrations/dec_blast_chats.sql. READ ONLY on respond.io: it only GETs a contact and its messages. It sends nothing to a client and writes no tag.
// Counts only are kept (dec_blast_chat): a contact id, times, button titles and three yes/no facts. None of her words are stored and no name or phone number is read from here.
//
// Each run (body { max?: 150, key }):
//   1. dec_qa_config.enabled must be on (the same switch as the smoothing chat reader), otherwise it answers { off: true }.
//   2. dec_bc_todo(max) lists contacts with every blast message sent to them: new ones first, then the least recently read. A contact who replied is read again after 20 minutes.
//   3. For a contact, its messages since the first blast message are read (newest first, up to 4 pages of 50). An incoming message belongs to the LATEST blast sent to her before it,
//      except a button tap whose title is in an earlier blast's list and not in a later one's: that stays with the earlier blast (see owner(), 21 Dec 2026).
//      replied = she wrote anything for that blast. A TAP = respond.io marks the message as a button reply, or its text is one of the blast's button titles (dec_blast_buttons).
//      waiting = the last message in the whole chat is hers. assigned = the contact has an assignee (a person) in respond.io, read only for contacts who replied.
//   4. dec_bc_save writes one row per blast message.
// Who may call it: the schedule (body.key = dec_qa_cron.run_key, the same pattern as dec-chat-qa) or the service role. Secret: RESPOND_TOKEN (already on this project).
// The reply carries a few diagnostics (message types seen, contact field names) so the first live run can be checked without opening a chat.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const TOK = Deno.env.get('RESPOND_TOKEN') || '';
const API = 'https://api.respond.io/v2';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BUDGET_MS = 95_000;
const POOL = 3;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Job = { id: number; blast: string; salon: string; sent_at: string };
type In = { ts: number; type: string; text: string };

async function rio(path: string): Promise<{ status: number; data: any }> {
  let r = await fetch(API + path, { headers: { Authorization: `Bearer ${TOK}` } });
  for (let i = 0; i < 3 && r.status === 429; i++) {
    await sleep(Math.min(Number(r.headers.get('retry-after') || 2), 10) * 1000 + 300);
    r = await fetch(API + path, { headers: { Authorization: `Bearer ${TOK}` } });
  }
  let data: any = null;
  try { data = await r.json(); } catch (_) { /* not json */ }
  return { status: r.status, data };
}

const norm = (s: string) => s.toLowerCase().replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').trim();
function textOf(m: any): string {
  const x = m.message || {};
  const c = [x.text, x.title, x.reply && x.reply.title, x.button && x.button.text, x.button && x.button.title, x.payload && x.payload.title, x.interactive && x.interactive.title];
  for (const v of c) if (typeof v === 'string' && v.trim()) return v;
  return '';
}

type Chat = { msgs: { ts: number; incoming: boolean; type: string; text: string }[] };
// The messages of one contact from the earliest blast message onward, oldest first (the newest message of all is last).
async function chatOf(contactId: number, sinceMs: number): Promise<Chat['msgs']> {
  const out: Chat['msgs'] = [];
  let cursor = '';
  for (let page = 0; page < 4; page++) {
    const r = await rio(`/contact/id:${contactId}/message/list?limit=50${cursor ? '&cursorId=' + cursor : ''}`);
    if (r.status !== 200 || !r.data) throw new Error('messages ' + r.status);
    const items: any[] = r.data.items || [];
    let oldest = Infinity;
    for (const m of items) {
      const ms = Math.floor(Number(m.messageId) / 1000);   // respond.io messageId is in MICROseconds
      oldest = Math.min(oldest, ms);
      if (ms < sinceMs - 60_000) continue;
      out.push({ ts: ms, incoming: m.traffic === 'incoming', type: String((m.message && m.message.type) || ''), text: textOf(m) });
    }
    const next = r.data.pagination && r.data.pagination.next;
    if (!next || !items.length || oldest < sinceMs - 60_000) break;
    cursor = String(next).split('cursorId=')[1]?.split('&')[0] || '';
    if (!cursor) break;
    await sleep(150);
  }
  out.sort((a, b) => a.ts - b.ts);
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
  if (!TOK) return json({ error: 'no token' }, 500);
  const url = Deno.env.get('SUPABASE_URL')!, svc = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const auth = req.headers.get('Authorization') || '';
  // verify_jwt is on, so the gateway has already checked the signature: the role inside the token can be trusted.
  let tokenRole = '';
  try { tokenRole = JSON.parse(atob(auth.replace(/^Bearer /i, '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role || ''; } catch (_) { /* not a jwt */ }
  let body: any = {}; try { body = await req.json(); } catch (_) { /* empty */ }
  const sb = createClient(url, svc);
  let isCron = false;
  if (body && body.key) { const { data: ck } = await sb.from('dec_qa_cron').select('run_key').eq('id', 1).single(); isCron = !!ck && String(body.key) === String(ck.run_key); }
  if (!isCron && auth !== 'Bearer ' + svc && tokenRole !== 'service_role') return json({ error: 'Schedule or service role only' }, 403);
  const { data: cfg } = await sb.from('dec_qa_config').select('enabled').eq('id', 1).single();
  if (!cfg || !cfg.enabled) return json({ off: true });

  const max = Math.min(Math.max(Number(body.max) || 150, 1), 400);
  const until = Date.now() + BUDGET_MS;
  const { data: bt } = await sb.from('dec_blast_buttons').select('blast_id,title');
  const btn = new Map<string, Map<string, string>>();
  for (const b of (bt || []) as any[]) { if (!btn.has(b.blast_id)) btn.set(b.blast_id, new Map()); btn.get(b.blast_id)!.set(norm(b.title), b.title); }

  const { data: todo, error: te } = await sb.rpc('dec_bc_todo', { p_n: max });
  if (te) return json({ error: 'todo: ' + te.message }, 500);
  const queue = ((todo || []) as any[]).slice();
  const n = { contacts: 0, replied_jobs: 0, taps: 0, errors: 0, left: 0 };
  const seen: Record<string, number> = {};
  let contactKeys: string[] = [], assigneeKeys: string[] = [], errSample = '';

  async function one(c: { contact_id: number; jobs: Job[] }) {
    const jobs = c.jobs.slice().sort((a, b) => Date.parse(a.sent_at) - Date.parse(b.sent_at));
    const since = Date.parse(jobs[0].sent_at);
    const msgs = await chatOf(Number(c.contact_id), since);
    const acc = jobs.map((j) => ({ j, ms: Date.parse(j.sent_at), replied: false, first: 0, n_in: 0, taps: new Set<string>(), waiting: false }));
    // Which blast a message belongs to (21 Dec 2026, Kate: clients who got 2 blasts must still show which one they ordered from).
    // Default: the LATEST blast sent before it. But a tap on a button title that belongs to an EARLIER blast (and not to the later ones) stays with that earlier blast:
    // among the blasts sent before the message, those whose button list (dec_blast_buttons) has this title are the candidates, and the latest of them wins.
    // A free-text reply, or a title nobody lists, still goes to the latest blast, as before.
    const owner = (ts: number, t = '') => {
      const before = acc.filter((a) => a.ms <= ts);
      const own = t ? before.filter((a) => { const k = btn.get(a.j.blast); return !!k && k.has(t); }) : [];
      const pool = own.length ? own : before;
      return pool.length ? pool[pool.length - 1] : null;
    };
    for (const m of msgs) {
      if (!m.incoming) continue;
      seen[m.type || '(none)'] = (seen[m.type || '(none)'] || 0) + 1;
      const t = norm(m.text);
      const a = owner(m.ts, t); if (!a) continue;
      a.replied = true; a.n_in++; if (!a.first || m.ts < a.first) a.first = m.ts;
      const known = btn.get(a.j.blast);
      const byType = /quick_?reply|button|interactive|postback/i.test(m.type);
      if (known && t && known.has(t)) a.taps.add(known.get(t)!);
      else if (byType && t) a.taps.add(m.text.slice(0, 60));
    }
    const last = msgs.length ? msgs[msgs.length - 1] : null;
    if (last && last.incoming) { const a = owner(last.ts, norm(last.text)); if (a) a.waiting = true; }
    let assigned: boolean | null = null;
    if (acc.some((a) => a.replied)) {
      const r = await rio(`/contact/id:${c.contact_id}`);
      if (r.status === 200 && r.data) {
        if (!contactKeys.length) contactKeys = Object.keys(r.data).slice(0, 40);
        const as = r.data.assignee;
        if (as && typeof as === 'object' && !assigneeKeys.length) assigneeKeys = Object.keys(as).slice(0, 12);
        assigned = !!(as && (typeof as !== 'object' || Object.keys(as).length));
      }
    }
    const rows = acc.map((a) => ({
      job: a.j.id, blast: a.j.blast, salon: a.j.salon, contact: c.contact_id, sent_at: a.j.sent_at, replied: a.replied,
      first_in: a.first ? new Date(a.first).toISOString() : '', n_in: a.n_in, taps: [...a.taps], waiting: a.waiting, assigned: a.replied ? assigned : null,
    }));
    const sv = await sb.rpc('dec_bc_save', { p_rows: rows });
    if (sv.error) throw new Error('save: ' + sv.error.message);
    n.contacts++; n.replied_jobs += rows.filter((x) => x.replied).length; n.taps += rows.filter((x) => x.taps.length).length;
  }

  async function worker() {
    while (queue.length && Date.now() < until) {
      const c = queue.shift();
      try { await one(c); } catch (e) { n.errors++; errSample = String((e as Error).message || e).slice(0, 200); }
      await sleep(200);
    }
  }
  await Promise.all(Array.from({ length: POOL }, worker));
  n.left = queue.length;
  return json({ ...n, seen_types: seen, ...(contactKeys.length ? { contact_keys: contactKeys } : {}), ...(assigneeKeys.length ? { assignee_keys: assigneeKeys } : {}), ...(errSample ? { error_sample: errSample } : {}) });
});
