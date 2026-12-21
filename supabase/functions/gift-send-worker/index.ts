// Sell a gift: the card sender (Kate, 21 Dec 2026: "dapat auto send na yan pag na ring up na ni recep / call centre").
// When the front desk or call centre taps "I rang it up", the page saves the card PDF in the private bucket gift-cards and asks for the send (gift_send_request).
// This function takes the queued jobs (gift_send_claim) and sends each one through respond.io's Developer API as a WhatsApp template message from the call centre brand number
// (channel in gift_send_config), with the card as the document header, to the GIFTER (the person who bought it), who passes it on herself. The receiver is never written to.
// Uses secret RESPOND_TOKEN, the same one the blast senders use. The page calls this with the signed-in person's token (verify_jwt on); it does the database work with the service role.
//
// GUARDS (in the database): gift_send_claim hands out nothing unless gift_send_config.enabled is true and a template name is filled in. A job made while dry_run was on never reaches
// respond.io: it is marked sent as "dry-run" (and a note, not "sent", goes on the gift). One live job per gift (unique index), so a second tap cannot send twice.
// A send that respond.io refuses for good (4xx) is failed with its own words and is NOT retried. A 429 or 5xx is retried 5 minutes later, three tries. A connection that drops DURING
// the send call is marked failed, never re-sent (it may have gone): no double messages. A contact blocked in respond.io is skipped. Each failure puts a note on the gift saying to send by hand.
//
// EMAIL (Kate, 21 Dec 2026: "ausin mo na yung emailing"): the same tap also queues an email job when the gifter has an email on file and gift_send_config.email_enabled is true. It is the same card
// PDF as an attachment, sent over Gmail SMTP (port 465, as the payslip and complaint mailers do) from the mailbox in the secrets GIFT_SMTP_USER and GIFT_SMTP_PASS (that mailbox's Google App Password).
// No secret, no send: the job is skipped with a note on the gift. Dry runs never send. An email that the server refuses (5xx) is failed; a temporary refusal (4xx) or a connect failure is retried;
// a connection that drops after the message was handed over is failed, never re-sent.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.16';

const TOK = Deno.env.get('RESPOND_TOKEN') || '';
const API = 'https://api.respond.io/v2';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BUDGET_MS = 45_000;
const SMTP_USER = Deno.env.get('GIFT_SMTP_USER') || '';
const SMTP_PASS = Deno.env.get('GIFT_SMTP_PASS') || '';
const TERMS_URL = 'https://www.tararosesalon.com/en/ae/gift-terms/';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Job = {
  id: number; channel: string; email: string | null; phone: string; giver_name: string; first_name: string; expiry_text: string; file_path: string; dry: boolean;
  channel_id: number; template: string; language: string; body_text: string;
};

async function rio(method: string, path: string, body?: unknown): Promise<Response> {
  const go = () => fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${TOK}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let r = await go();
  for (let i = 0; method === 'GET' && i < 3 && r.status === 429; i++) {
    await sleep(Math.min(Number(r.headers.get('retry-after') || 2), 10) * 1000 + 300);
    r = await go();
  }
  return r;
}
const errText = async (r: Response) => { try { return (await r.text()).replace(/\s+/g, ' ').slice(0, 240); } catch (_) { return ''; } };

// The template: the card as the document header, and the body with {{1}} (her first name) and {{2}} (the last day it can be used) filled in.
function buildPayload(j: Job, link: string) {
  const params = [j.first_name, j.expiry_text];
  const text = j.body_text.replace(/\{\{(\d)\}\}/g, (_m, n) => params[Number(n) - 1] ?? '');
  return {
    channelId: j.channel_id,
    message: {
      type: 'whatsapp_template',
      template: {
        name: j.template,
        languageCode: j.language,
        components: [
          // the shape respond.io itself shows for the approved tr_hair_rhythm_card_v2 (View payload, 21 Dec 2026): a header with a document link and caption, no format key
          { type: 'header', parameters: [{ type: 'document', document: { link, caption: j.file_path } }] },
          { type: 'body', text, parameters: params.map((p) => ({ type: 'text', text: p })) },
        ],
      },
    },
  };
}

// She (the gifter) is not in respond.io yet: make the contact with her name and number, then read its id. respond.io makes a new contact a moment later, so look a few times.
async function makeContact(j: Job): Promise<{ id?: number; error?: string; retry?: boolean }> {
  const full = j.giver_name.replace(/\s+/g, ' ').trim();
  const first = j.first_name;
  const last = full.toLowerCase().startsWith(first.toLowerCase() + ' ') ? full.slice(first.length).trim() : '';
  const cr = await rio('POST', '/contact/create_or_update/phone:' + encodeURIComponent(j.phone), { firstName: first || 'Client', lastName: last || undefined, phone: j.phone });
  if (cr.status === 429 || cr.status >= 500) return { error: `create contact ${cr.status}`, retry: true };
  if (!cr.ok) return { error: `Could not add her to respond.io: ${cr.status} ${await errText(cr)}`, retry: false };
  let id: number | null = null;
  try { const cj = await cr.json(); id = Number(cj.contactId ?? cj.id ?? 0) || null; } catch (_) { /* look it up below */ }
  for (let i = 0; !id && i < 4; i++) {
    await sleep(2000);
    const again = await rio('GET', '/contact/phone:' + encodeURIComponent(j.phone));
    if (again.ok) id = Number((await again.json()).id) || null;
    else if (again.status !== 404) break;
  }
  return id ? { id } : { error: 'Added to respond.io, but its id could not be read yet', retry: true };
}

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;
type Fin = (status: string, error: string | null, extra?: Record<string, unknown>) => unknown;
async function sendMail(sb: ReturnType<typeof createClient>, j: Job, finish: Fin): Promise<'sent' | 'retry' | 'failed' | 'skipped'> {
  if (!SMTP_USER || !SMTP_PASS) { await finish('skipped', 'The email sender is not set up yet.'); return 'skipped'; }
  if (!j.email) { await finish('failed', 'No email address on this job.'); return 'failed'; }
  const dl = await sb.storage.from('gift-cards').download(j.file_path);
  if (dl.error || !dl.data) { await finish('failed', `The card file is missing: ${dl.error?.message || 'no file'}`); return 'failed'; }
  const bytes = new Uint8Array(await dl.data.arrayBuffer());
  const code = j.file_path.replace(/\.pdf$/i, '');
  const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const lead = `Hi ${j.first_name}, your gift card from Tara Rose Salons is attached, ready for you to pass on. It has everything your friend needs to book. It can be used on or before ${j.expiry_text}.`;
  const text = `${lead}\n\nGift terms: ${TERMS_URL}\n\nReference number: ${code}`;
  const html = `<p>Hi ${esc(j.first_name)}, your gift card from Tara Rose Salons is attached, ready for you to pass on. It has everything your friend needs to book. It can be used on or before ${esc(j.expiry_text)}.</p>`
    + `<p>Gift terms: <a href="${TERMS_URL}">${TERMS_URL}</a></p><p>Reference number: ${esc(code)}</p>`;
  let handed = false;
  try {
    transport ||= nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: SMTP_USER, pass: SMTP_PASS }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000 });
    handed = true;
    const info = await transport.sendMail({
      from: { name: 'Tara Rose Salons', address: SMTP_USER }, to: j.email, subject: 'Your gift card, ready to pass on', text, html,
      attachments: [{ filename: `Tara-Rose-Gift-${code}.pdf`, content: bytes, contentType: 'application/pdf' }],
    });
    handed = false;
    // it has gone: if writing that down fails, never fall into the retry below (that would send it twice)
    try { await finish('sent', null, { p_message_id: String(info.messageId || 'sent') }); } catch (_) { /* the gift note is missing, the email is not */ }
    return 'sent';
  } catch (e) {
    const er = e as { code?: string; command?: string; responseCode?: number; message?: string };
    const msg = String(er.message || e).slice(0, 200);
    if (er.code === 'EAUTH') { await finish('failed', 'The email sender was refused its password. ' + msg); return 'failed'; }
    if (er.responseCode && er.responseCode >= 500) { await finish('failed', `The mail server refused it: ${msg}`); return 'failed'; }
    if ((er.responseCode && er.responseCode >= 400) || er.command === 'CONN') { await finish('queued', msg); return 'retry'; }
    if (handed) { await finish('failed', 'The connection dropped while sending. Look in the sender\'s Sent folder before you retry; it may have gone.'); return 'failed'; }
    await finish('queued', msg); return 'retry';
  }
}

async function sendOne(sb: ReturnType<typeof createClient>, j: Job): Promise<'sent' | 'retry' | 'failed' | 'skipped'> {
  const finish = (status: string, error: string | null, extra: Record<string, unknown> = {}) =>
    sb.rpc('gift_send_finish', { p_id: j.id, p_status: status, p_error: error, p_message_id: null, p_contact_id: null, p_retry_min: 5, ...extra });
  if (j.dry) { await finish('sent', null, { p_message_id: 'dry-run' }); return 'sent'; }
  if (j.channel === 'email') return await sendMail(sb, j, finish);
  let posting = false;
  try {
    const signed = await sb.storage.from('gift-cards').createSignedUrl(j.file_path, 86400);
    if (signed.error || !signed.data?.signedUrl) { await finish('failed', `The card file is missing: ${signed.error?.message || 'no link'}`); return 'failed'; }
    const link = signed.data.signedUrl;

    const c = await rio('GET', '/contact/phone:' + encodeURIComponent(j.phone));
    let contact: { id: number; isBlocked?: boolean };
    if (c.status === 404) {
      const made = await makeContact(j);
      if (!made.id) { await finish(made.retry ? 'queued' : 'failed', made.error || 'Could not add her to respond.io'); return made.retry ? 'retry' : 'failed'; }
      contact = { id: made.id, isBlocked: false };
    } else {
      if (c.status === 429 || c.status >= 500) { await finish('queued', `contact ${c.status}`); return 'retry'; }
      if (!c.ok) { await finish('failed', `contact ${c.status} ${await errText(c)}`); return 'failed'; }
      contact = await c.json();
    }
    if (contact.isBlocked) { await finish('skipped', 'She is blocked in respond.io.', { p_contact_id: contact.id }); return 'skipped'; }

    posting = true;
    let cid = contact.id;
    let s = await rio('POST', `/contact/id:${cid}/message`, buildPayload(j, link));
    // Two contacts can hold one number: respond.io answers 400 "already connected to a contact" with the id it means. Send to that one.
    if (s.status === 400) {
      const txt = await errText(s);
      const m = /already connected to a contact.*?"contactId":\s*(\d+)/.exec(txt);
      if (m && Number(m[1]) !== cid) {
        cid = Number(m[1]);
        s = await rio('POST', `/contact/id:${cid}/message`, buildPayload(j, link));
      } else { posting = false; await finish('failed', `respond.io 400: ${txt}`, { p_contact_id: contact.id }); return 'failed'; }
    }
    posting = false;
    if (s.status === 429 || s.status >= 500) { await finish('queued', `send ${s.status} ${await errText(s)}`); return 'retry'; }
    if (!s.ok) { await finish('failed', `respond.io ${s.status}: ${await errText(s)}`, { p_contact_id: cid }); return 'failed'; }
    let mid: string | null = null;
    try { const sj = await s.json(); mid = String(sj.messageId ?? sj.id ?? '') || null; } catch (_) { /* a body is not needed */ }
    await finish('sent', null, { p_message_id: mid || 'sent', p_contact_id: cid });
    return 'sent';
  } catch (e) {
    if (posting) { await finish('failed', 'The connection dropped while sending. Look in respond.io before you retry; it may have gone.'); return 'failed'; }
    await finish('queued', String(e).slice(0, 200));
    return 'retry';
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
  if (!TOK) return json({ error: 'no token' }, 500);
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const until = Date.now() + BUDGET_MS;
  const n = { claimed: 0, sent: 0, retry: 0, failed: 0, skipped: 0 };

  const { data: jobs, error } = await sb.rpc('gift_send_claim', {});
  if (error) return json({ error: error.message }, 500);
  for (const j of (jobs || []) as Job[]) {
    if (Date.now() > until) { await sb.rpc('gift_send_finish', { p_id: j.id, p_status: 'queued', p_error: 'run out of time', p_message_id: null, p_contact_id: null, p_retry_min: 1 }); continue; }
    n.claimed++;
    const r = await sendOne(sb, j);
    n[r === 'sent' ? 'sent' : r === 'retry' ? 'retry' : r === 'failed' ? 'failed' : 'skipped']++;
    if (!j.dry) await sleep(400);
  }
  if (n.claimed) {
    const now = new Date().toISOString();
    await sb.from('sync_health').upsert({ name: 'gift-send-worker', last_run_at: now, last_ok_at: n.failed ? undefined : now, last_error: n.failed ? `${n.failed} failed` : null }, { onConflict: 'name' }).then(() => {}, () => {});
  }
  return json(n);
});
