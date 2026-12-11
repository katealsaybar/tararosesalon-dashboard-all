// Newsletter, December 2026: how many WhatsApp chats the email started (Kate, 11 Dec 2026).
// The email's 22 buttons open WhatsApp on the call centre number with a message that starts "Hi, I saw your December 2026 Newsletter, and ...".
// The respond.io workflow "December 2026 newsletter - tag WhatsApp chats" adds the tag nl-dec-2026 to a contact whose chat opens with that message.
// This function reads the contacts that carry the tag (respond.io, read only), finds that message in each chat and returns COUNTS ONLY:
// how many chats, and how many per button (the words after "and"). No name, number or message text of a client leaves this function.
// Found 11 Dec 2026: the tag filter needs field: null; for a tag no contact carries, respond.io ignores the filter and lists everyone, hence the check on each contact's own tags.
// Staff contacts (staff_phones) are left out, so a team test of a button is not counted. Proven 11 Dec 2026 with a test chat: tagged, then left out as staff.
// Since 11 Dec 2026 the count also adds the contacts the daily read found (nl_chat_hits), and read_through says the last day that read finished for.
// Signed-in dashboard users only (verify_jwt on, and the caller must be a real user, not the public key). Secret: RESPOND_TOKEN.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const API = 'https://api.respond.io/v2';
const TOK = Deno.env.get('RESPOND_TOKEN') || '';
const TAG = 'nl-dec-2026';
const PHRASE = /december\s+2026\s+newsletter/i;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function rio(method: string, path: string, body?: unknown) {
  for (let i = 0; ; i++) {
    const r = await fetch(API + path, { method, headers: { Authorization: 'Bearer ' + TOK, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    if ((r.status === 429 || r.status >= 500) && i < 3) { await sleep(1500 * (i + 1)); continue; }
    let data: any = null; try { data = JSON.parse(text); } catch (_) { /* not JSON */ }
    return { status: r.status, data, text: text.replace(/\s+/g, ' ').slice(0, 200) };
  }
}
const cursorOf = (next: any) => (next ? String(next).split('cursorId=')[1]?.split('&')[0] || '' : '');
const tagsOf = (c: any): string[] => (c?.tags || []).map((t: any) => String(t?.name ?? t));
function msgText(it: any): string {
  const m = it?.message;
  const t = (m && (typeof m === 'string' ? m : m.text ?? m.caption)) ?? it?.text ?? '';
  return typeof t === 'string' ? t.replace(/\s+/g, ' ').trim() : '';
}
// "Hi, I saw your December 2026 Newsletter, and I'd like to book a visit." -> "I'd like to book a visit." (straight apostrophe, as the page lists it with a curly one)
function askOf(t: string): string {
  const m = /newsletter,?\s*(?:and\s+)?(.*)$/i.exec(t);
  return (m ? m[1] : '').replace(/[\u2018\u2019]/g, "'").trim().slice(0, 90);
}

// The ways respond.io's contact list may want a tag filter written; the first that answers 200 is used. (Without "field" it answers 400.)
const filtersFor = (tag: string) => [
  { $and: [{ category: 'contactTag', field: null, operator: 'hasAnyOf', value: [tag] }] },
  { $and: [{ category: 'contactTag', field: null, operator: 'hasAllOf', value: [tag] }] },
  { $and: [{ category: 'contactTag', field: 'tags', operator: 'hasAnyOf', value: [tag] }] },
];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (!TOK) return json({ error: 'no token' }, 500);
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } });
  const { data: who } = await sb.auth.getUser();
  if (!who?.user) return json({ error: 'sign in first' }, 401);

  // { probe: "<tag>" } answers only: does the tag filter work? One page per way of writing it, and how many of the contacts on it carry the tag. No chat is read.
  let probe = '';
  try { probe = String((await req.json())?.probe || '').slice(0, 60); } catch (_) { /* no body */ }
  if (probe) {
    const out: unknown[] = [];
    for (const filter of filtersFor(probe)) {
      const r = await rio('POST', '/contact/list?limit=50', { search: '', timezone: 'Asia/Dubai', filter });
      const items: any[] = r.data?.items || [];
      out.push({ status: r.status, listed: items.length, carry: items.filter((c) => tagsOf(c).includes(probe)).length, more: !!r.data?.pagination?.next, detail: r.status === 200 ? null : r.text });
    }
    return json({ probe, tries: out });
  }

  let contacts: any[] | null = null, tried = '';
  for (const filter of filtersFor(TAG)) {
    const got: any[] = [];
    let cursor = '', ok = true;
    for (let page = 0; page < 20; page++) {
      const r = await rio('POST', '/contact/list?limit=100' + (cursor ? '&cursorId=' + cursor : ''), { search: '', timezone: 'Asia/Dubai', filter });
      if (r.status !== 200 || !r.data) { ok = false; tried += r.status + ' ' + r.text + ' | '; break; }
      got.push(...(r.data.items || []));
      cursor = cursorOf(r.data.pagination?.next);
      if (!cursor || !(r.data.items || []).length) break;
    }
    if (ok) { contacts = got; break; }
  }
  if (!contacts) return json({ error: 'respond.io would not list the tagged contacts', detail: tried.slice(0, 600) }, 502);
  // A filter respond.io ignores would return everyone: keep only contacts that really carry the tag.
  contacts = contacts.filter((c) => tagsOf(c).includes(TAG));
  // Staff who test a button are not clients: a contact listed in staff_phones is left out (the same rule as respond-complaint-sync).
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: staff, error: staffErr } = await admin.from('staff_phones').select('respond_contact_id');
  if (staffErr) return json({ error: 'could not read the staff list' }, 500);
  const staffIds = new Set((staff || []).map((x: any) => Number(x.respond_contact_id)).filter(Boolean));
  const tagged = contacts.length;
  contacts = contacts.filter((c) => !staffIds.has(Number(c.id)));

  const by: Record<string, number> = {};
  let chats = 0, unread = 0, first = 0, last = 0;
  for (const c of contacts.slice(0, 300)) {
    const m = await rio('GET', `/contact/id:${c.id}/message/list?limit=50`);
    const items: any[] = m.status === 200 ? (m.data?.items || m.data?.data || []) : [];
    const hits = items.filter((it) => it.traffic === 'incoming' && PHRASE.test(msgText(it)));
    if (!hits.length) { unread++; continue; }   // tagged, but the message is further back than the last 50
    chats++;
    const seen = new Set<string>();
    for (const h of hits) {
      const a = askOf(msgText(h)) || 'Other';
      if (!seen.has(a)) { seen.add(a); by[a] = (by[a] || 0) + 1; }
      const ms = Math.round(Number(h.messageId) / 1000);
      if (ms > 1e12) { first = first ? Math.min(first, ms) : ms; last = Math.max(last, ms); }
    }
    await sleep(150);
  }
  // The daily read (nl-chat-scan, after 4 pm Dubai) finds what the tag misses: a chat that was already open, and 9 to 11 Dec before the tag existed.
  // One client is one chat, whichever way she was found; a tagged contact is counted above, so only the others are added here.
  const taggedIds = new Set(contacts.map((c) => Number(c.id)));
  const { data: hits } = await admin.from('nl_chat_hits').select('contact_id,first_at,last_at,asks');
  const { data: scan } = await admin.from('nl_chat_scan').select('done_day,finished_at,to_day').eq('id', 1).maybeSingle();
  let scanned = 0;
  for (const h of hits || []) {
    const id = Number(h.contact_id);
    if (staffIds.has(id) || taggedIds.has(id)) continue;
    scanned++; chats++;
    for (const a of new Set<string>(h.asks || [])) by[a] = (by[a] || 0) + 1;
    const f = Date.parse(h.first_at), l = Date.parse(h.last_at);
    first = first ? Math.min(first, f) : f; last = Math.max(last, l);
  }
  return json({
    tag: TAG, tagged, staff: tagged - contacts.length, chats: chats + unread, read: chats, scanned, read_through: scan?.done_day || null,
    by: Object.entries(by).map(([ask, n]) => ({ ask, n })).sort((a, b) => b.n - a.n),
    first: first ? new Date(first).toISOString() : null, last: last ? new Date(last).toISOString() : null, at: new Date().toISOString(),
  });
});
