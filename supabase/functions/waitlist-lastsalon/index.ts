// Holiday waiting list: which of our WhatsApp numbers each client last messaged (Kate, 29 Dec 2026).
// POST only, verify_jwt off: the check is the key in the x-key header against public.waitlist_settings 'lastsalon_token'.
// It only READS respond.io (GET). It writes last_salon, last_msg_at, also_salons and salon_checked on waitlist_requests, nothing else.
// Once someone has handled a request (status no longer 'todo') her tab stays; another salon she writes to goes in also_salons (Kate, 29 Dec 2026).
// Secret: RESPOND_TOKEN. Nothing about a client is logged or returned, only counts.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const TOK = Deno.env.get('RESPOND_TOKEN') || '';
const NUMBERS: Record<number, string> = { 340071: 'SAA', 354400: 'KCA', 346361: 'MC', 356339: 'AQ', 572200: 'CC', 569496: 'CC' };
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function rio(path: string) {
  for (let i = 0; i < 3; i++) {
    await sleep(250);
    const r = await fetch('https://api.respond.io/v2' + path, { headers: { Authorization: 'Bearer ' + TOK } });
    if (r.status === 429) { await sleep(2000); continue; }
    // 400: not a number respond.io accepts (a typing slip on the form), so there is no chat to find.
    if (r.status === 404 || r.status === 400) return null;
    if (!r.ok) throw new Error('respond ' + r.status);
    return await r.json();
  }
  throw new Error('respond busy');
}

// The form takes a number as typed: 05x, 5x, 00971..., +44...
function phone(raw: string) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('9710')) d = '971' + d.slice(4);
  if (d.length === 10 && d.startsWith('05')) d = '971' + d.slice(1);
  else if (d.length === 9 && d.startsWith('5')) d = '971' + d;
  else if (d.length === 11 && d.startsWith('07')) d = '44' + d.slice(1);   // a UK mobile typed without +44
  return d.length >= 8 && d.length <= 15 ? '+' + d : null;
}

// Her newest incoming WhatsApp message on one of our numbers, and every salon she wrote to since `since` (for "Also messaged").
// Instagram, Facebook and web chat are not salon numbers, so they are passed over.
async function lastSalon(raw: string, since: number): Promise<{ salon: string; at: string | null; recent: string[] }> {
  const recent = new Set<string>();
  let salon = 'none', at: string | null = null;
  const p = phone(raw);
  const c = p ? await rio('/contact/phone:' + encodeURIComponent(p)) : null;
  if (!c?.id) return { salon, at, recent: [] };
  let cursor = '';
  for (let page = 0; page < 20; page++) {
    const r = await rio(`/contact/id:${c.id}/message/list?limit=50${cursor ? '&cursorId=' + cursor : ''}`);
    const items: any[] = r?.items || [];
    const hits = items.filter((m) => m.traffic === 'incoming' && NUMBERS[m.channelId]).sort((a, b) => Number(b.messageId) - Number(a.messageId));
    if (hits[0] && !at) { salon = NUMBERS[hits[0].channelId]; at = new Date(Number(hits[0].messageId) / 1000).toISOString(); }
    for (const m of hits) if (Number(m.messageId) / 1000 >= since) recent.add(NUMBERS[m.channelId]);
    // Newest first: once her latest is found and this page reaches back past `since`, there is nothing more to learn.
    if (at && items.some((m) => Number(m.messageId) / 1000 < since)) break;
    cursor = String(r?.pagination?.next || '').split('cursorId=')[1]?.split('&')[0] || '';
    if (!cursor || !items.length) break;
  }
  return { salon, at, recent: [...recent] };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: set } = await sb.from('waitlist_settings').select('value').eq('key', 'lastsalon_token').maybeSingle();
  if (!set || req.headers.get('x-key') !== set.value) return new Response('key', { status: 401 });
  if (!TOK) return new Response('no token', { status: 500 });

  // Never-read first, then the ones read longest ago. Each is asked again after 30 minutes, so a new message moves her tab.
  const old = new Date(Date.now() - 30 * 60000).toISOString();
  const { data, error } = await sb.from('waitlist_requests').select('id, phone, status, last_salon, first_at').or(`salon_checked.is.null,salon_checked.lt.${old}`)
    .order('salon_checked', { ascending: true, nullsFirst: true }).limit(200);
  if (error) return new Response('db', { status: 500 });

  const start = Date.now();
  let done = 0, failed = 0;
  for (const w of data || []) {
    if (Date.now() - start > 100000) break;
    try {
      // "Also messaged" counts from two weeks before her first request, so a chat from long ago is not flagged.
      const x = await lastSalon(w.phone, Date.parse(w.first_at) - 14 * 86400000);
      const held = w.status !== 'todo' && !!w.last_salon && w.last_salon !== 'none';
      const mine = held ? w.last_salon : x.salon;
      const u = await sb.from('waitlist_requests').update({
        ...(held ? {} : { last_salon: x.salon, last_msg_at: x.at }),
        also_salons: x.recent.filter((k) => k !== mine).sort(), salon_checked: new Date().toISOString(),
      }).eq('id', w.id);
      if (u.error) failed++; else done++;
    } catch (e) { failed++; console.error(String((e as Error).message)); }
  }
  return Response.json({ done, failed });
});
