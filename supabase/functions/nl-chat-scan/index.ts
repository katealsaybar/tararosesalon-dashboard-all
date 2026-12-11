// Newsletter, December 2026: the daily read of respond.io chats for the email's message (Kate, 11 Dec 2026).
// The tag workflow misses a client whose chat was already open, and everything before 11 Dec 12:23 pm. This function reads the chats of
// every contact active since the last read (respond.io, read only) and keeps one row per contact who sent "Hi, I saw your December 2026
// Newsletter, and ..." in nl_chat_hits: contact id, when, and the words after "and". No name, number or full message is kept.
// Runs from the schedule after 4 pm Dubai (so it never competes with a blast for respond.io's rate limit), in pieces: each run reads for
// about 100 seconds and saves its place in nl_chat_scan. Stops by itself after 31 Dec 2026.
// Caller: the schedule only. The body must carry key = nl_chat_scan.run_key (a table only the service role reads); the cron jobs' Bearer is the public key, so it proves nothing.
// Body: { key } continue the day's read · { contact: <id> } read one contact only (a check) · { force: true } run before 4 pm.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const API = 'https://api.respond.io/v2';
const TOK = Deno.env.get('RESPOND_TOKEN') || '';
const PHRASE = /december\s+2026\s+newsletter/i;
const START = Date.parse('2026-12-08T20:00:00Z');      // 9 Dec 2026, midnight Dubai: the first send
const FIRST_DAY = '2026-12-09', LAST_DAY = '2026-12-31';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
const dubai = (ms: number) => new Date(ms + 4 * 3600e3).toISOString().slice(0, 10);
const cursorOf = (next: any) => (next ? String(next).split('cursorId=')[1]?.split('&')[0] || '' : '');

async function rio(method: string, path: string, body?: unknown) {
  for (let i = 0; ; i++) {
    const r = await fetch(API + path, { method, headers: { Authorization: 'Bearer ' + TOK, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    if ((r.status === 429 || r.status >= 500) && i < 3) { await sleep(1500 * (i + 1)); continue; }
    let data: any = null; try { data = JSON.parse(text); } catch (_) { /* not JSON */ }
    return { status: r.status, data };
  }
}
function msgText(it: any): string {
  const m = it?.message;
  const t = (m && (typeof m === 'string' ? m : m.text ?? m.caption)) ?? it?.text ?? '';
  return typeof t === 'string' ? t.replace(/\s+/g, ' ').trim() : '';
}
function askOf(t: string): string {
  const m = /newsletter,?\s*(?:and\s+)?(.*)$/i.exec(t);
  return (m ? m[1] : '').replace(/[\u2018\u2019]/g, "'").trim().slice(0, 90) || 'Other';
}
// One contact's chat: her messages since 9 Dec that carry the email's words. null = could not be read.
async function readOne(id: number) {
  const hits: { ts: number; ask: string }[] = [];
  let cur = '';
  for (let page = 0; page < 4; page++) {
    const r = await rio('GET', `/contact/id:${id}/message/list?limit=50` + (cur ? '&cursorId=' + cur : ''));
    if (r.status !== 200 || !r.data) return page ? hits : null;
    const items: any[] = r.data.items || [];
    let oldest = Infinity;
    for (const m of items) {
      const ts = Math.floor(Number(m.messageId) / 1000);
      oldest = Math.min(oldest, ts);
      if (m.traffic !== 'incoming' || ts < START) continue;
      const text = msgText(m);
      if (PHRASE.test(text)) hits.push({ ts, ask: askOf(text) });
    }
    cur = cursorOf(r.data.pagination?.next);
    if (!cur || !items.length || oldest < START) break;
  }
  return hits;
}
async function save(sb: any, found: Map<number, { ts: number; ask: string }[]>) {
  if (!found.size) return;
  const ids = [...found.keys()];
  const { data: old } = await sb.from('nl_chat_hits').select('contact_id,first_at,last_at,asks').in('contact_id', ids);
  const was = new Map((old || []).map((o: any) => [Number(o.contact_id), o]));
  const rows = ids.map((id) => {
    const h = found.get(id)!, o: any = was.get(id);
    const ts = h.map((x) => x.ts).concat(o ? [Date.parse(o.first_at), Date.parse(o.last_at)] : []);
    return { contact_id: id, first_at: new Date(Math.min(...ts)).toISOString(), last_at: new Date(Math.max(...ts)).toISOString(),
      asks: [...new Set([...(o?.asks || []), ...h.map((x) => x.ask)])] };
  });
  const { error } = await sb.from('nl_chat_hits').upsert(rows, { onConflict: 'contact_id' });
  if (error) throw new Error('save: ' + error.message);
}

Deno.serve(async (req) => {
  if (!TOK) return json({ error: 'no token' }, 500);
  let body: any = {};
  try { body = await req.json(); } catch (_) { /* no body */ }
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: st0 } = await sb.from('nl_chat_scan').select('*').eq('id', 1).maybeSingle();
  if (!st0?.run_key || String(body.key || '') !== String(st0.run_key)) return json({ error: 'not allowed' }, 403);
  const t0 = Date.now(), until = t0 + 100_000;

  if (body.contact) {
    const id = Number(body.contact), h = await readOne(id);
    if (h && h.length) await save(sb, new Map([[id, h]]));
    return json({ one: true, read: h !== null, messages: h ? h.length : 0, asks: h ? [...new Set(h.map((x) => x.ask))] : [] });
  }

  const today = dubai(t0), hour = new Date(t0 + 4 * 3600e3).getUTCHours();
  if (today > LAST_DAY) return json({ ended: true });
  if (hour < 16 && body.force !== true) return json({ waiting: 'runs after 4 pm Dubai' });
  let st: any = st0;
  if (st.finished_at && st.to_day === today) return json({ done: true, day: today, contacts_read: st.contacts_read });
  if (!st.to_day || st.finished_at || st.to_day !== today) {
    // A new read: from the last day fully read (read again, since that day was not over when it was read) to today.
    st = { id: 1, run_key: st0.run_key, from_day: st.done_day || FIRST_DAY, to_day: today, cursor: '', contacts_read: 0, started_at: new Date().toISOString(), finished_at: null, done_day: st.done_day || null, note: null };
    await sb.from('nl_chat_scan').upsert(st);
  }

  let pages = 0, read = 0, failed = 0, found = 0, finished = false;
  while (Date.now() < until - 25_000) {
    const r = await rio('POST', '/contact/list?limit=100' + (st.cursor ? '&cursorId=' + st.cursor : ''), { search: '', timezone: 'Asia/Dubai',
      filter: { $and: [{ category: 'contactField', field: 'lastInteractionTime', operator: 'isTimestampBetween', value: { from: st.from_day, to: st.to_day } }] } });
    if (r.status !== 200 || !r.data) { await sb.from('nl_chat_scan').update({ last_run_at: new Date().toISOString(), note: 'contact list ' + r.status }).eq('id', 1); return json({ error: 'contact list ' + r.status }, 502); }
    const items: any[] = r.data.items || [];
    const hit = new Map<number, { ts: number; ask: string }[]>();
    let i = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (i < items.length) {
        const c = items[i++], h = await readOne(Number(c.id));
        if (h === null) failed++; else { read++; if (h.length) hit.set(Number(c.id), h); }
      }
    }));
    await save(sb, hit);
    found += hit.size; pages++;
    const next = cursorOf(r.data.pagination?.next);
    st.contacts_read += items.length;
    if (!next || !items.length) { finished = true; break; }
    st.cursor = next;
    await sb.from('nl_chat_scan').update({ cursor: st.cursor, contacts_read: st.contacts_read, last_run_at: new Date().toISOString() }).eq('id', 1);
  }
  if (finished) await sb.from('nl_chat_scan').update({ cursor: '', contacts_read: st.contacts_read, finished_at: new Date().toISOString(), done_day: st.to_day, last_run_at: new Date().toISOString(), note: null }).eq('id', 1);
  return json({ day: today, from: st.from_day, pages, read, failed, found, contacts_read: st.contacts_read, finished, seconds: Math.round((Date.now() - t0) / 1000) });
});
