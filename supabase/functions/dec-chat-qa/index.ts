// dec-chat-qa (Kate, 11 Dec 2026): reads the chats of the December smoothing blast and rates the closed ones.
// Pairs with migrations/dec_chat_qa.sql (applied 11 Dec 2026). Read only on respond.io: it only GETs a contact's messages. It sends nothing to a client and writes no tag.
//
// Each run (body { max?: 40, rate?: 10 }):
//   1. dec_qa_config.enabled must be on, otherwise it answers { off: true } and does nothing.
//   2. Reading: dec_qa_todo gives the contacts who were sent the December message and have not been looked at (oldest send first), then chats still open, then, every 3 hours, those with no
//      reply yet. For each one the messages since the send are read from respond.io. A contact who wrote nothing back after the send is marked looked-at and is not a chat.
//   3. A chat is saved with times worked out HERE from the message times, not by Claude: opened (her first message after the send), first reply (our first message after hers that is not
//      automatic), last message, handling time (first message to the last). Every chat is saved, nothing is sampled.
//   4. Rating: chats with no message for quiet_hours (24) that have not been read, or changed since, go to Claude, which answers five yes/no checks, whether a price was given, one line on what
//      happened and one line of coaching. The score is the number of yes. 4 or 5 good, 3 okay, 0 to 2 needs work. Phone numbers and emails are masked before Claude sees the text.
//
// AUTOMATIC MESSAGES: the blast's reply flow (button taps, STOP) answers by itself. Those are not a person answering, so they must not count as the first reply. A message counts as automatic when
// respond.io says it came from a workflow or bot (the sender fields, read defensively because the shape has not been checked on a December chat yet), or when it comes within 10 seconds of her
// message. TO CHECK on the first live run: three real chats against respond.io, that the first reply time is the person's and not the flow's.
//
// Who may call it: the schedule (body.key, see v4), the service role, or a signed-in Level 5 (the Read new chats now button). Secrets: RESPOND_TOKEN, ANTHROPIC_API_KEY (both already on this project).
// v2 (11 Dec 2026): the service role is recognised by the role inside the token (verify_jwt has checked the signature), because the cron key is not the same string as the function's own key.
// v3 (11 Dec 2026, Kate: button did nothing): respond.io messageId is in MICROseconds (messageId / 1000 is the time in ms). v2 read it as ms, so every chat got a year-58000 time, dec_qa_save_chat refused it, and the
//   error was never looked at: chats counted as saved, none were. Now the id is divided by 1000, a save error is thrown, and the first error comes back as error_sample so the page can show it.
// v4 (14 Dec 2026): also accepts the schedule: body.key must equal dec_qa_cron.run_key (service-role-only table, migrations/dec_chat_qa_schedule.sql). The cron job's Bearer is the public key.
// v5 (14 Dec 2026, Kate: "go" on the Every enquiry mockup): also reads a TOPIC for each chat (dec_qa_untopiced, dec_qa_save_topic, migrations/dec_chat_topic.sql). Claude sees only what the CLIENT wrote (numbers and emails masked) and picks smoothing, blowdry, colour, price, booking or other; smoothing wins if she mentioned it at all. Opt-outs are settled in the database, not by Claude. A chat with a new message is read again.
// v6 (14 Dec 2026): a tap on a button of our smoothing message ("Tell me more") is smoothing, said in the prompt; an unreadable topic answer now throws with its stop_reason so error_sample shows why.
// DEPLOYED as v6 on Supabase gvijxenafoowajqktqvd (14 Dec 2026). Scheduled by pg_cron job 'dec-chat-qa' (migrations/dec_chat_qa_schedule.sql); the button still works.
import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'jsr:@supabase/supabase-js@2';

const TOK = Deno.env.get('RESPOND_TOKEN') || '';
const API = 'https://api.respond.io/v2';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BUDGET_MS = 100_000;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const CHECKS = [
  'Replied within the answer window',
  'Said what is included',
  'Gave the right price for her hair length',
  'Offered a consultation and a time',
  'Asked for the booking',
];

type Msg = { w: 'c' | 's'; ts: number; t: string; auto?: boolean };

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

function bodyText(m: any): string {
  const x = m.message || {};
  if (x.text) return String(x.text);
  const tpl = x.template && Array.isArray(x.template.components) ? x.template.components.find((c: any) => c.type === 'body') : null;
  if (tpl && tpl.text) return String(tpl.text);
  if (x.attachment) return x.attachment.description ? String(x.attachment.description) : '[' + (x.attachment.type || 'file') + ']';
  return x.type ? '[' + x.type + ']' : '[message]';
}
const mask = (s: string) => s.replace(/\+?\d[\d\s().-]{6,}\d/g, '[number]').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]');
const isBotSender = (m: any) => /workflow|automat|bot|system|broadcast|api/i.test(String(m.sender?.source ?? m.sender?.type ?? m.source ?? m.message?.sender ?? ''));

// The messages of one contact from the send onward, oldest first.
async function chatOf(contactId: number, sentAtMs: number): Promise<Msg[]> {
  const out: Msg[] = [];
  let cursor = '';
  for (let page = 0; page < 6; page++) {
    const r = await rio(`/contact/id:${contactId}/message/list?limit=50${cursor ? '&cursorId=' + cursor : ''}`);
    if (r.status !== 200 || !r.data) break;
    const items: any[] = r.data.items || [];
    let oldest = Infinity;
    for (const m of items) {
      const ms = Math.floor(Number(m.messageId) / 1000);   // respond.io messageId is in MICROseconds (v3 fix)
      oldest = Math.min(oldest, ms);
      if (ms < sentAtMs - 60_000) continue;
      out.push({ w: m.traffic === 'incoming' ? 'c' : 's', ts: Math.floor(ms / 1000), t: bodyText(m), ...(m.traffic !== 'incoming' && isBotSender(m) ? { auto: true } : {}) });
    }
    const next = r.data.pagination && r.data.pagination.next;
    if (!next || !items.length || oldest < sentAtMs - 60_000) break;
    cursor = String(next).split('cursorId=')[1]?.split('&')[0] || '';
    if (!cursor) break;
    await sleep(250);
  }
  out.sort((a, b) => a.ts - b.ts);
  // our own messages within 10 seconds of hers are the flow answering (and the template itself, sent by the blast)
  for (let i = 0; i < out.length; i++) {
    if (out[i].w !== 's' || out[i].auto) continue;
    const prev = [...out.slice(0, i)].reverse().find((x) => x.w === 'c');
    if (!prev || out[i].ts - prev.ts <= 10) out[i].auto = true;
  }
  return out.slice(-120);
}

const SCHEMA = {
  type: 'object',
  properties: {
    checks: { type: 'array', items: { type: 'boolean' }, description: 'Exactly five: ' + CHECKS.join(' | ') },
    gave_price: { type: 'boolean', description: 'A price was given to her in the chat' },
    outcome: { type: 'string', description: 'One plain line: what happened, for example "Booked a medium keratin for Saturday" or "Asked the price, no answer after two days". No names.' },
    note: { type: 'string', description: 'One short line of coaching for the team. Kind, specific, about the chat and never about a person.' },
  },
  required: ['checks', 'gave_price', 'outcome', 'note'],
  additionalProperties: false,
};
const SYSTEM = `You review a WhatsApp chat between a client and Tara Rose Ladies Salon about the December smoothing offer (20% off Keratin Frizz-Free and Keratin Supreme Straightening, until 24 December 2026). The salon wants good chats copied and the team coached. You are not ranking people.
Answer five yes or no checks about OUR side of the chat:
1 ${CHECKS[0]}: our first message that is a person (not marked auto) came within the number of minutes you are told.
2 ${CHECKS[1]}: we said what the service includes.
3 ${CHECKS[2]}: we gave a price that fits the hair length she told us, after the 20% off. If she never asked or never gave a length and we asked for it, answer yes only if we asked.
4 ${CHECKS[3]}: we offered a consultation and a day or time.
5 ${CHECKS[4]}: we asked her to book, or confirmed a booking.
Messages marked "auto" are the automatic flow, not a person. Arabic and Tagalog may appear. Never invent details that are not in the chat. Keep the note kind and specific.`;

async function rate(anthropic: any, model: string, answerMins: number, msgs: Msg[], firstReplyMins: number | null) {
  const lines = msgs.slice(-60).map((m) => `${new Date(m.ts * 1000).toISOString().slice(0, 16).replace('T', ' ')} ${m.w === 'c' ? 'CLIENT' : m.auto ? 'US(auto)' : 'US'}: ${mask(m.t.replace(/\s+/g, ' ')).slice(0, 400)}`).join('\n');
  const res = await anthropic.beta.messages.create({
    model, max_tokens: 700, system: SYSTEM,
    output_config: { format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content: `Answer window: ${answerMins} minutes. Minutes from her first message to our first person reply: ${firstReplyMins == null ? 'no reply' : firstReplyMins}.\n\nChat, oldest first:\n${lines}` }],
  });
  if (res.stop_reason === 'refusal') return null;
  const t = res.content.find((b: any) => b.type === 'text');
  const v = t && 'text' in t ? JSON.parse(t.text) : null;
  if (!v || !Array.isArray(v.checks) || v.checks.length !== 5) return null;
  return v;
}

const TOPICS = ['smoothing', 'blowdry', 'colour', 'price', 'booking', 'other'];
const TOPIC_SCHEMA = {
  type: 'object',
  properties: { topic: { type: 'string', enum: TOPICS, description: 'smoothing if she mentioned smoothing, keratin, the offer or its price at any point. Otherwise the main thing she asked about.' } },
  required: ['topic'],
  additionalProperties: false,
};
const TOPIC_SYSTEM = `You read what a CLIENT wrote to Tara Rose Ladies Salon on WhatsApp after we sent her the December smoothing offer (20% off keratin smoothing). Pick the ONE topic of her enquiry.
smoothing: she mentioned smoothing, keratin, straightening, frizz, the offer or its price at any point. This always wins, even if she also asked about something else.
blowdry: blow-dry, blowout, styling for an event.
colour: colour, highlights, balayage, blonde, toner, grey cover.
price: she asked for the price list or prices in general (not for smoothing).
booking: she wants to book, change, cancel or move a booking, or asked what time is free (not about smoothing).
other: anything else, a greeting only, a thank you, a question we cannot place.
A tap on a button of our smoothing message, such as "Tell me more", is about smoothing.
Arabic and Tagalog may appear. Answer with the topic only.`;
async function topicOf(anthropic: any, model: string, msgs: Msg[]): Promise<string | null> {
  const lines = msgs.filter((m) => m.w === 'c').slice(0, 25).map((m) => mask(m.t.replace(/\s+/g, ' ')).slice(0, 300)).join('\n');
  if (!lines.trim()) return 'other';
  const res = await anthropic.beta.messages.create({
    model, max_tokens: 60, system: TOPIC_SYSTEM,
    output_config: { format: { type: 'json_schema', schema: TOPIC_SCHEMA } },
    messages: [{ role: 'user', content: `What the client wrote, oldest first:\n${lines}` }],
  });
  const t = res.content.find((b: any) => b.type === 'text');
  let v: any = null; try { v = t && 'text' in t ? JSON.parse(t.text) : null; } catch (_) { /* not json */ }
  if (v && TOPICS.indexOf(v.topic) > -1) return v.topic;
  throw new Error('topic unreadable, stop_reason=' + res.stop_reason + ', text=' + (t && 'text' in t ? String(t.text).slice(0, 80) : 'none'));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
  if (!TOK) return json({ error: 'no token' }, 500);
  const url = Deno.env.get('SUPABASE_URL')!, svc = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const auth = req.headers.get('Authorization') || '';
  // verify_jwt is on, so the gateway has already checked the signature: the role inside the token can be trusted (the cron key and the function's own key are not always the same string).
  let tokenRole = '';
  try { tokenRole = JSON.parse(atob(auth.replace(/^Bearer /i, '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role || ''; } catch (_) { /* not a jwt */ }
  let body: any = {}; try { body = await req.json(); } catch (_) { /* empty */ }
  const sb = createClient(url, svc);
  // The schedule (pg_cron) sends the public key, which proves nothing, so it also sends body.key = dec_qa_cron.run_key (a table only the service role reads), the same way nl-chat-scan does.
  let isCron = false;
  if (body && body.key) { const { data: ck } = await sb.from('dec_qa_cron').select('run_key').eq('id', 1).single(); isCron = !!ck && String(body.key) === String(ck.run_key); }
  if (!isCron && auth !== 'Bearer ' + svc && tokenRole !== 'service_role') {   // not the schedule or the service role: a signed-in Level 5
    const who = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const me = await who.rpc('dashboard_me');
    if (!(Array.isArray(me.data) && me.data[0] && Number(me.data[0].level) === 5)) return json({ error: 'Level 5 only' }, 403);
  }
  const { data: cfg } = await sb.from('dec_qa_config').select('*').eq('id', 1).single();
  if (!cfg || !cfg.enabled) return json({ off: true });
  const max = Math.min(Math.max(Number(body.max) || 40, 1), 80), rateN = Math.min(Math.max(Number(body.rate) || 10, 0), 25);
  const until = Date.now() + BUDGET_MS;
  const n = { looked: 0, chats: 0, rated: 0, errors: 0, left_to_rate: 0 };
  let errSample = '';

  const { data: todo } = await sb.rpc('dec_qa_todo', { p_n: max });
  for (const c of (todo || []) as any[]) {
    if (Date.now() > until) break;
    try {
      const sentMs = Date.parse(c.sent_at);
      const msgs = await chatOf(Number(c.contact_id), sentMs);
      n.looked++;
      const first = msgs.find((m) => m.w === 'c' && m.ts * 1000 > sentMs);
      const lastTs = msgs.length ? msgs[msgs.length - 1].ts : null;
      if (!first) { await sb.rpc('dec_qa_save_scan', { p_contact: c.contact_id, p_job: c.id, p_had: false, p_last: lastTs }); await sleep(300); continue; }
      const after = msgs.filter((m) => m.ts >= first.ts);
      const reply = after.find((m) => m.w === 's' && !m.auto);
      const last = after[after.length - 1];
      const lastPerson = [...after].reverse().find((m) => m.w === 'c' || !m.auto) || last;
      const handled = Math.round((last.ts - first.ts) / 60);
      const sv = await sb.rpc('dec_qa_save_chat', {
        p_contact: c.contact_id, p_src: 'blast', p_salon: c.salon, p_grp: c.grp, p_key: c.client_key, p_name: c.client_name, p_sent: c.sent_at,
        p_opened: new Date(first.ts * 1000).toISOString(), p_last: new Date(last.ts * 1000).toISOString(), p_last_from: lastPerson.w === 'c' ? 'client' : 'us',
        p_reply: reply ? new Date(reply.ts * 1000).toISOString() : null, p_reply_mins: reply ? Math.max(0, Math.round((reply.ts - first.ts) / 60)) : null,
        p_handled: handled, p_count: after.length, p_msgs: after,
      });
      if (sv.error) throw new Error('save chat: ' + sv.error.message);
      await sb.rpc('dec_qa_save_scan', { p_contact: c.contact_id, p_job: c.id, p_had: true, p_last: lastTs });
      n.chats++;
    } catch (e) { n.errors++; errSample = String((e as Error).message || e).slice(0, 200); }
    await sleep(350);
  }

  const akey = Deno.env.get('ANTHROPIC_API_KEY');
  // topic of every saved chat (new ones, and ones with new messages), up to 30 a run
  const tn = { topics: 0, topic_errors: 0 };
  if (akey) {
    const { data: nt } = await sb.rpc('dec_qa_untopiced', { p_n: 30 });
    if ((nt || []).length) {
      const anth = new Anthropic({ apiKey: akey });
      for (const r of nt as any[]) {
        if (Date.now() > until) break;
        try {
          const tp = await topicOf(anth, cfg.model, r.msgs as Msg[]);
          if (!tp) { tn.topic_errors++; continue; }
          await sb.rpc('dec_qa_save_topic', { p_id: r.id, p_topic: tp, p_msgs: r.msg_count });
          tn.topics++;
        } catch (e) { tn.topic_errors++; errSample = errSample || ('topic: ' + String((e as Error).message || e).slice(0, 160)); }
      }
    }
  }

  // rating of the closed chats
  const { data: un } = await sb.rpc('dec_qa_unrated', { p_n: rateN });
  if (akey && (un || []).length) {
    const anthropic = new Anthropic({ apiKey: akey });
    for (const r of un as any[]) {
      if (Date.now() > until) { n.left_to_rate++; continue; }
      try {
        const { data: row } = await sb.from('dec_chat_review').select('first_reply_mins').eq('id', r.id).single();
        const v = await rate(anthropic, cfg.model, cfg.answer_mins, r.msgs as Msg[], row ? row.first_reply_mins : null);
        if (!v) { n.errors++; continue; }
        // check 1 is a fact about the clock, not an opinion: it is set from the times
        const q = [...v.checks]; q[0] = row && row.first_reply_mins != null && row.first_reply_mins <= cfg.answer_mins;
        await sb.rpc('dec_qa_save_rating', { p_id: r.id, p_q: q, p_gave_price: v.gave_price, p_outcome: v.outcome, p_note: v.note, p_model: cfg.model });
        n.rated++;
      } catch (_) { n.errors++; }
    }
  }
  await sb.rpc('dec_qa_mark_run', { p_run: n });
  return json({ ...n, ...tn, ...(errSample ? { error_sample: errSample } : {}) });
});
