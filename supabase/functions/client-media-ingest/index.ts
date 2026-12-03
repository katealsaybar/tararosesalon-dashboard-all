// Client Book media loader (Kate, 3 Dec 2026). Takes the client photo files pulled from Phorest (pull_client_extras.py) and puts them in the private
// storage bucket client-book-media, so they survive the Zenoti move. The bucket has no write policy for anyone: this function writes with the service
// role, and only after the push pass (the same one push_insert / push_replace use, push_passes.token) checks out.
// AUTH: gateway JWT (the anon key) plus body.pass = an active push pass.
// Body: { pass, items: [{ path: 'UAE/<client id>/<photo id>.jpg', type: 'image/jpeg', b64: '<file as base64>' }] }, up to 8 items and about 4 MB a call.
// The answer holds counts only. Paths are checked, so nothing can be written outside the bucket's BRANCH/CLIENT/FILE shape.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const supa = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const BUCKET = 'client-book-media';
const PATH_OK = /^(UAE|BAH)\/[A-Za-z0-9_-]{6,40}\/[A-Za-z0-9_-]{6,60}\.(jpg|png|pdf)$/;
const TYPES = new Set(['image/jpeg', 'image/png', 'application/pdf']);
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const pass = String(body?.pass || '');
  if (!/^[0-9a-f-]{36}$/i.test(pass)) return json({ error: 'bad pass' }, 401);
  const { data: ok } = await supa.from('push_passes').select('token').eq('token', pass).eq('active', true).maybeSingle();
  if (!ok) return json({ error: 'bad pass' }, 401);
  const items = Array.isArray(body.items) ? body.items.slice(0, 8) : [];
  let stored = 0; const failed: string[] = [];
  for (const it of items) {
    const path = String(it?.path || ''); const type = String(it?.type || '');
    if (!PATH_OK.test(path) || !TYPES.has(type) || typeof it?.b64 !== 'string') { failed.push(path.slice(0, 80) + ' (refused)'); continue; }
    try {
      const bin = Uint8Array.from(atob(it.b64), (c) => c.charCodeAt(0));
      if (bin.length > 5 * 1024 * 1024) { failed.push(path + ' (too big)'); continue; }
      const { error } = await supa.storage.from(BUCKET).upload(path, bin, { contentType: type, upsert: true });
      if (error) failed.push(path + ' (' + error.message.slice(0, 60) + ')'); else stored++;
    } catch (e) { failed.push(path + ' (' + String(e).slice(0, 60) + ')'); }
  }
  return json({ stored, failed });
});
