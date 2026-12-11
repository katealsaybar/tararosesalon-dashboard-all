// Newsletter, December 2026: how many people replied to the email itself (Kate, 11 Dec 2026: "connected naman sya sa info email, it should show up").
// Replies go to info@tararosesalon.com (OneSignal reply-to). This reads that mailbox through the Gmail API, READ ONLY (scope gmail.readonly), and returns COUNTS ONLY:
// how many replies, how many different people, how many automatic replies. No name, address, subject or words from a message leave this function, and nothing is stored.
// It looks for messages whose subject has "December, on rhythm" since 9 Dec 2026, spam and trash included. Left out: anything from our own domain (our test sends, our own answers),
// bounces (mailer-daemon, postmaster) and automatic replies (counted apart, so an out-of-office is not read as interest).
// Signed-in dashboard users only (verify_jwt on, and the caller must be a real user, not the public key).
// Secrets: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (the same Internal "Ads and Analytics Sync" client as recruit-mail-sync) and INFO_GMAIL_READ_REFRESH_TOKEN
// (a one-time sign-in AS info@ with gmail.readonly: scripts/get-info-gmail-read-token.py). Until that secret exists the function answers { ok: false, error: 'not set up' } and the page keeps its snapshot.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const BOX = 'info@tararosesalon.com';
const SINCE = '2026/12/09';
const START = Date.parse('2026-12-08T20:00:00Z');   // 9 Dec 2026, midnight Dubai: the first send (the same moment nl-chat-scan starts from)
const SUBJECT = 'December, on rhythm';
const OWN = '@tararosesalon.com';
const BOUNCE = /mailer-daemon|postmaster/i;
const AUTO_SUBJECT = /automatic reply|auto-?reply|out of (the )?office|away from (my )?(desk|office)|undeliverable|delivery status/i;
const MAX = 300;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const env = (k: string) => (Deno.env.get(k) || '').trim();

async function accessToken(): Promise<string> {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET'), refresh_token: env('INFO_GMAIL_READ_REFRESH_TOKEN'), grant_type: 'refresh_token' }),
  });
  const d = await r.json();
  if (!d.access_token) throw new Error('Google would not give a token (' + (d.error || r.status) + ')');
  return d.access_token;
}
async function gget(url: string, token: string) {
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) throw new Error('Gmail answered ' + r.status);
  return await r.json();
}
const hdr = (m: any, name: string) => String((m.payload?.headers || []).find((h: any) => String(h.name).toLowerCase() === name)?.value || '');
const addrOf = (from: string) => (/<([^>]+)>/.exec(from)?.[1] || from).trim().toLowerCase();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } });
  const { data: who } = await sb.auth.getUser();
  if (!who?.user) return json({ error: 'sign in first' }, 401);
  if (!env('INFO_GMAIL_READ_REFRESH_TOKEN')) return json({ ok: false, error: 'not set up: the secret INFO_GMAIL_READ_REFRESH_TOKEN is missing' });

  try {
    const token = await accessToken();
    const prof = await gget('https://gmail.googleapis.com/gmail/v1/users/me/profile', token);
    if (String(prof.emailAddress || '').toLowerCase() !== BOX) throw new Error('The stored sign-in is not ' + BOX + '. Nothing was read.');

    const ids: string[] = [];
    let page = '';
    do {
      const q = encodeURIComponent('subject:"' + SUBJECT + '" after:' + Math.floor(START / 1000));
      const l = await gget('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=100&includeSpamTrash=true&q=' + q + (page ? '&pageToken=' + encodeURIComponent(page) : ''), token);
      (l.messages || []).forEach((m: any) => ids.push(m.id));
      page = l.nextPageToken || '';
    } while (page && ids.length < MAX);

    const people = new Set<string>();
    let replies = 0, auto = 0, first = 0, last = 0;
    for (const id of ids.slice(0, MAX)) {
      const m = await gget('https://gmail.googleapis.com/gmail/v1/users/me/messages/' + id + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Auto-Submitted&metadataHeaders=X-Autoreply', token);
      if ((Number(m.internalDate) || 0) < START) continue;   // before the first send
      const labels: string[] = m.labelIds || [];
      const from = addrOf(hdr(m, 'from'));
      if (labels.includes('SENT') || from.endsWith(OWN) || BOUNCE.test(from)) continue;   // ours, or a bounce
      const subject = hdr(m, 'subject'), as = hdr(m, 'auto-submitted').toLowerCase();
      if ((as && as !== 'no') || hdr(m, 'x-autoreply') || AUTO_SUBJECT.test(subject)) { auto++; continue; }
      replies++; people.add(from);
      const ms = Number(m.internalDate) || 0;
      if (ms) { first = first ? Math.min(first, ms) : ms; last = Math.max(last, ms); }
    }
    return json({
      ok: true, since: SINCE, replies, people: people.size, auto, looked: Math.min(ids.length, MAX),
      first: first ? new Date(first).toISOString() : null, last: last ? new Date(last).toISOString() : null, at: new Date().toISOString(),
    });
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e).slice(0, 200) });
  }
});
