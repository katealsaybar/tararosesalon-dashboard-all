// Segmentation (Kate, 18 Dec 2026), built from the approved mockup docs/mockups/segmentation-dashboard.html in the cowork repo (the mockup stays there).
//
// Phase 1: the Overview and the Builder, on real counts. Four calls (migrations/segmentation_base.sql and segmentation_functions.sql), all read only:
//   seg_overview   every client on file in her segment, what can be messaged, spend, top clients, and who the standard rules leave out
//   seg_run        the builder: the narrowing steps, the match, what the standard rules leave out, who can be messaged, by salon, who is in it, what it is worth
//   seg_list       the clients who can be messaged (name, phone, salon): Level 5 only, up to 100, the same gate as the Client Book
//   seg_access     who may open the page (coordinators and up, the same gate as Out of Stock)
// Counts only on the page: no names or phones are drawn except in the Level 5 client list, and nothing is kept in the browser (the view lives in the address, as ?sg=).
// Nothing here sends, queues or saves a message. If the database part is not applied yet, the page says so in one line and draws nothing.
//
// Five segments, every client in exactly one (Kate, 18 Dec 2026): New, Active, Lapsed, Lost, and "No visit on file" (the 5th segment: no sale on file for her).
// Second version (26 Dec 2026, migrations/segmentation_v2.sql and segmentation_v2_families.sql): seven more switches, Client Mix families, more windows.
// Not live yet: voucher balance (no client on a voucher) and replied to a blast.
// Phase 2 and 3, later: how the base moves month by month, past blast results, the value of a segment if it is messaged, saved segments.
// Needs from dashboard.js (shared script scope): sb; from sheet-table.js TRSheet; TRS_LEVEL from index.html.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n0 = v => Math.round(+v || 0).toLocaleString('en-GB');
  const aed = v => 'AED ' + n0(v);
  const aedM = v => v >= 1e6 ? 'AED ' + (v / 1e6).toFixed(1) + 'M' : aed(v);   // a tile shows the short form with the exact figure under it
  const pct = (n, d) => (d ? ((n / d) * 100).toFixed(1) : '0.0') + '%';
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const clone = o => JSON.parse(JSON.stringify(o));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? (+m[3]) + ' ' + MON[+m[2] - 1] + ' ' + m[1] : ''; };
  const fdt = ts => {
    if (!ts) return '';
    const d = new Date(ts); if (isNaN(d)) return '';
    const day = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
    const t = d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Dubai', hour: 'numeric', minute: '2-digit', hour12: true });
    return fd(day) + ', ' + t.replace(/\s?([ap])m/i, (m, x) => ' ' + x.toLowerCase() + 'm') + ' GST';
  };
  const LV5 = () => typeof TRS_LEVEL !== 'undefined' && TRS_LEVEL >= 5;   // old numbering: 5 is Level 5, like the Client Book

  // ── WHAT THE PAGE KNOWS ──────────────────────────────────────────────────────────────
  const SEGS = [['new', 'New'], ['active', 'Active'], ['lapsed', 'Lapsed'], ['lost', 'Lost'], ['none', 'No visit on file']];
  const SEGNAME = Object.fromEntries(SEGS);
  const SEGDEF = {
    new: 'First ever visit in the last 3 months.',
    active: 'Last visit in the last 18 weeks, and not new.',
    lapsed: 'Last visit 18 weeks to 12 months ago.',
    lost: 'No visit for more than 12 months.',
    none: 'No sale on file for her, so there is no visit date.'
  };
  const FAMS = ['Colour', 'Hair treatments', 'Keratin & Smoothing', 'Cut & style', 'Nails', 'Beauty', 'Retail', 'Hair extensions', 'Consultations'];   // the Client Mix families
  const OLDFAM = { Treatments: ['Hair treatments', 'Keratin & Smoothing'], Cut: ['Cut & style'], Extensions: ['Hair extensions'] };   // links copied before 26 Dec 2026
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WINS = ['6w', 3, 6, 12, 24, 'custom'];
  const BRN = { SAA: 'Saadiyat', KCA: 'Khalifa City A', MC: 'Motor City', AQ: 'Al Quoz', FRA: 'Fratelli (closed)', MRY: 'Marasy (closed)', UAE: 'No salon on file' };
  const BORD = ['KCA', 'SAA', 'MC', 'AQ', 'FRA', 'MRY', 'UAE'];
  const BOPEN = ['SAA', 'KCA', 'MC', 'AQ'];
  const brName = c => BRN[c] || c;
  const STD = [
    ['closed', 'Fratelli and Marasy clients (and Bahrain)', 'Always left out (Kate, 18 Dec 2026). Her latest salon is Fratelli or Marasy, both closed. Bahrain clients are not in the base at all.'],
    ['mobile', 'No usable mobile number', 'No valid mobile number on her Phorest file, so there is nowhere to send it.'],
    ['wa', 'Not on WhatsApp', 'respond.io checked her number and it cannot receive WhatsApp, or it was not found there. Only numbers that were checked can be left out here.'],
    ['optout', 'Opted out, STOP or Do not contact', 'On the do-not-contact list, a WhatsApp STOP, an opt-out or blocked chat, or a coordinator’s mark.'],
    ['sayno', 'Said no to Phorest marketing', 'Phorest asked her and she opted out of marketing. “Said yes” clients stay in.'],
    ['meta', 'Meta refused an earlier message', 'An earlier blast to her number failed with Meta error 131049 or 130472, or was undeliverable.'],
    ['dup', 'Same phone as another client', 'One message per phone (a family). The client seen most recently gets it.']
  ];
  const STEPS = ['segment', 'recency', 'freq', 'ctype', 'tenure', 'spend', 'ticket', 'family', 'branch', 'email', 'quiet', 'service', 'recent', 'stylist', 'birthday', 'loyalty', 'complaint', 'blastbk'];

  // The switches that work today. ctl: multi (several chips), single (one chip), between (two numbers), atleast (one number), family (mode and chips).
  const P = [
    { g: 'Visits', id: 'segment', label: 'Standard segment', how: 'New, Active, Lapsed, Lost or No visit on file, as on the overview. Pick one or more.', ctl: 'multi', opts: SEGS.map(s => s[1]), def: ['Lapsed'], what: 'Segment' },
    { g: 'Visits', id: 'recency', label: 'Last visit', how: 'Her latest visit, at any salon, was this long ago.', ctl: 'between', unit: 'months ago', def: [6, 12], min: 0, max: 60 },
    { g: 'Visits', id: 'freq', label: 'Number of visits', how: 'Days she came in during the window. Two services on one day count once.', ctl: 'atleast', unit: 'visits or more', def: 2, min: 1, max: 60, win: 1 },
    { g: 'Visits', id: 'ctype', label: 'New or returning', how: 'New means her first ever visit is inside the window.', ctl: 'single', opts: ['New', 'Returning'], def: 'Returning', win: 1 },
    { g: 'Visits', id: 'tenure', label: 'Client since', how: 'How long ago her first visit was.', ctl: 'atleast', unit: 'years or more', def: 2, min: 0, max: 15 },
    { g: 'Spend', id: 'spend', label: 'Total spend', how: 'Everything she paid in the window, in AED. Refunds, deposits and vouchers are left out.', ctl: 'atleast', unit: 'AED or more', def: 1500, min: 0, max: 200000, step: 100, win: 1 },
    { g: 'Spend', id: 'ticket', label: 'Average ticket', how: 'Her total spend divided by her visit days in the window.', ctl: 'atleast', unit: 'AED or more', def: 400, min: 0, max: 50000, step: 50, win: 1 },
    { g: 'Services', id: 'family', label: 'Service family', how: 'The same families as Client Mix. Pick a family to see Phorest’s categories under it; a picked category is matched instead of the families. “Had none” leaves out everyone who had any of them.', ctl: 'family', def: { mode: 'had', sel: ['Colour'], cats: [] }, win: 1 },
    { g: 'Services', id: 'service', label: 'Specific service', how: 'Part of the service name on the till, for example balayage or gel.', ctl: 'text', def: '', win: 1 },
    { g: 'Services', id: 'recent', label: 'Had a service recently', how: 'She had one of these families in the last few days. The window does not change this one.', ctl: 'recent', def: { sel: ['Colour'], days: 42 } },
    { g: 'Services', id: 'stylist', label: 'Preferred stylist', how: 'The team member she saw on the most visit days in the last 24 months.', ctl: 'multi', opts: [], def: [] },
    { g: 'Branch and contact', id: 'branch', label: 'Branch', how: 'The salon on her Phorest record. She counts once, even if she is on more than one.', ctl: 'multi', opts: BOPEN, def: ['SAA', 'KCA'], names: BRN },
    { g: 'Branch and contact', id: 'email', label: 'Has an email', how: 'A real email on her Phorest card.', ctl: 'single', opts: ['Yes', 'No'], def: 'Yes' },
    { g: 'Branch and contact', id: 'birthday', label: 'Birthday month', how: 'From her Phorest date of birth. Most clients have none on file.', ctl: 'multi', opts: MONTHS, def: ['Jan'] },
    { g: 'Branch and contact', id: 'loyalty', label: 'Loyalty points', how: 'Points on her Phorest loyalty card at the last pull.', ctl: 'atleast', unit: 'points or more', def: 500, min: 1, max: 1000000, step: 50 },
    { g: 'Branch and contact', id: 'complaint', label: 'Has had a complaint', how: 'A complaint on Client Complaints linked to her Phorest file.', ctl: 'single', opts: ['Has had one', 'Never'], def: 'Never' },
    { g: 'Blast history', id: 'quiet', label: 'Not messaged lately', how: 'No blast or outgoing WhatsApp reached her in this many days.', ctl: 'atleast', unit: 'days or more', def: 14, min: 1, max: 365 },
    { g: 'Blast history', id: 'blastbk', label: 'Booked after a blast', how: 'Of clients sent a November, December or lost-client blast: booked or came in after the first one, or did neither.', ctl: 'single', opts: ['Booked', 'Did not book'], def: 'Booked' }
  ];
  const PBY = Object.fromEntries(P.map(p => [p.id, p]));
  const GROUPS = [...new Set(P.map(p => p.g))];
  const LATER = [
    ['Gift voucher or prepaid balance', 'Vouchers are copied from Phorest without the client, so a balance cannot be matched to her yet.'],
    ['Replied to a blast', 'Replies are not held for every blast yet.']
  ];
  const PRESETS = [
    ['Last visit 6 to 12 months ago', { recency: [6, 12] }],
    ['Colour clients, quiet 30 days', { family: { mode: 'had', sel: ['Colour'] }, quiet: 30 }],
    ['New clients', { segment: ['New'] }],
    ['Spent AED 4,000 or more', { spend: 4000 }]
  ];

  // ── STATE ────────────────────────────────────────────────────────────────────────────
  const S = { win: 12, from: '', to: '', never: 'in', booked: true, on: {}, val: {}, open: {}, ov: null, run: null, ostate: 'loading', rstate: 'loading', emsg: '', oseq: 0, rseq: 0, tab: 'Last visit', built: false, loadedAt: 0, T: null, TL: null, list: null, listBr: 'all', lseq: 0 };
  P.forEach(p => { S.on[p.id] = false; S.val[p.id] = clone(p.def); });
  GROUPS.forEach(g => { S.open[g] = g === 'Visits' || (typeof innerWidth !== 'undefined' && innerWidth >= 900); });
  S.open.__later = true; S.showLater = false; S.showGroups = null; S.open.__std = typeof innerWidth !== 'undefined' && innerWidth >= 900;
  let RT = 0, UT = 0, TT = 0;

  function perr(p, v) {
    if (p.ctl === 'between') {
      if (!isFinite(v[0]) || !isFinite(v[1])) return 'Enter both numbers';
      if (v[0] < p.min || v[1] > p.max || v[0] > p.max || v[1] < p.min) return 'Use numbers from ' + p.min + ' to ' + p.max;
      if (v[0] > v[1]) return 'From is bigger than To';
      return '';
    }
    if (p.ctl === 'atleast') { if (!isFinite(v)) return 'Enter a number'; if (v < p.min || v > p.max) return 'Use a number from ' + n0(p.min) + ' to ' + n0(p.max); return ''; }
    if (p.ctl === 'multi') return v.length ? '' : 'Pick at least one';
    if (p.ctl === 'text') return String(v).trim().length >= 2 ? '' : 'Type at least 2 letters';
    if (p.ctl === 'recent') { if (!v.sel.length) return 'Pick at least one family'; return v.days >= 1 && v.days <= 730 ? '' : 'Use 1 to 730 days'; }
    return '';
  }
  const stdSpec = () => Object.assign({ win: S.win, never: S.never, booked: S.booked }, S.win === 'custom' ? { from: S.from, to: S.to } : {});
  // the window in words: "last 6 weeks", "last 12 months", "1 Jan 2026 to 31 Jan 2026"
  const winWords = () => S.win === 'custom' ? fd(S.from) + ' to ' + fd(S.to) : 'last ' + (S.win === '6w' ? '6 weeks' : S.win + ' months');
  const isoDay = back => new Date(Date.now() - back * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
  const isDay = v => typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v);
  const bad = () => P.filter(p => S.on[p.id] && perr(p, S.val[p.id]));
  function fullSpec() {
    const on = {};
    P.forEach(p => { if (S.on[p.id] && !perr(p, S.val[p.id])) on[p.id] = clone(S.val[p.id]); });
    return Object.assign(stdSpec(), { on });
  }
  const anyOn = () => P.some(p => S.on[p.id]);

  // ── CALLS ────────────────────────────────────────────────────────────────────────────
  async function rpc(name, args) {
    const r = await sb.rpc(name, args);
    if (r.error) {
      const m = r.error.message || 'The call failed';
      const e = new Error(m);
      e.missing = r.error.code === 'PGRST202' || /could not find the function|does not exist|schema cache/i.test(m);
      throw e;
    }
    if (r.data && r.data.denied) { const e = new Error('denied'); e.denied = true; throw e; }
    return r.data;
  }
  async function loadOver() {
    const my = ++S.oseq; S.ostate = 'loading'; paintOver(); paintHead();
    try {
      const d = await rpc('seg_overview', { p_spec: stdSpec() });
      if (my !== S.oseq) return;
      S.ov = d; S.ostate = 'ok'; S.loadedAt = Date.now(); paintBuilder();
    } catch (e) {
      if (my !== S.oseq) return;
      S.ostate = e.denied ? 'denied' : e.missing ? 'missing' : 'error'; S.emsg = e.message || '';
    }
    paintAll();
  }
  async function loadRun() {
    const my = ++S.rseq;
    if (bad().length) { S.rstate = 'invalid'; paintResult(); paintWho(); paintBranch(); return; }
    S.rstate = 'loading'; paintResult();
    try {
      const d = await rpc('seg_run', { p_spec: fullSpec() });
      if (my !== S.rseq) return;
      S.run = d; S.rstate = 'ok';
    } catch (e) {
      if (my !== S.rseq) return;
      S.rstate = e.denied ? 'denied' : e.missing ? 'missing' : 'error'; S.emsg = e.message || '';
    }
    paintResult(); paintWho(); paintBranch();
  }
  function schedule() { clearTimeout(RT); S.rstate = bad().length ? 'invalid' : 'loading'; paintResult(); RT = setTimeout(loadRun, 350); writeUrl(); }

  // ── THE VIEW IN THE ADDRESS ──────────────────────────────────────────────────────────
  function writeUrl() {
    clearTimeout(UT);
    UT = setTimeout(() => {
      try {
        const u = new URL(location.href), on = {};
        P.forEach(p => { if (S.on[p.id]) on[p.id] = S.val[p.id]; });
        const dirty = Object.keys(on).length || S.win !== 12 || S.never !== 'in' || !S.booked;
        if (dirty) u.searchParams.set('sg', linkState(on)); else u.searchParams.delete('sg');
        history.replaceState(history.state, '', u.pathname + u.search + u.hash);
      } catch (e) { /* the address is only a convenience */ }
    }, 250);
  }
  const linkState = on => JSON.stringify(Object.assign({ w: S.win, n: S.never, b: S.booked ? 1 : 0, on }, S.win === 'custom' ? { f: S.from, t: S.to } : {}));
  function readUrl() {
    try {
      const raw = new URL(location.href).searchParams.get('sg'); if (!raw) return;
      const o = JSON.parse(raw); if (!o || typeof o !== 'object') return;
      if (o.w === 'custom') { if (isDay(o.f) && isDay(o.t) && o.f <= o.t) { S.win = 'custom'; S.from = o.f; S.to = o.t; } } else if (WINS.includes(o.w)) S.win = o.w;
      if (o.n === 'out') S.never = 'out';
      if (o.b === 0) S.booked = false;
      if (o.on && typeof o.on === 'object') P.forEach(p => {
        if (!(p.id in o.on)) return;
        const v = o.on[p.id];
        if (p.ctl === 'multi' && Array.isArray(v)) { const ok = v.filter(x => typeof x === 'string' && (p.id === 'stylist' || p.opts.includes(x))); if (ok.length) { S.on[p.id] = true; S.val[p.id] = ok; } }
        else if (p.ctl === 'single' && p.opts.includes(v)) { S.on[p.id] = true; S.val[p.id] = v; }
        else if (p.ctl === 'between' && Array.isArray(v) && v.length === 2 && v.every(x => typeof x === 'number')) { S.on[p.id] = true; S.val[p.id] = v; }
        else if (p.ctl === 'atleast' && typeof v === 'number') { S.on[p.id] = true; S.val[p.id] = v; }
        else if (p.ctl === 'text' && typeof v === 'string') { S.on[p.id] = true; S.val[p.id] = v.slice(0, 60); }
        else if (p.ctl === 'recent' && v && Array.isArray(v.sel) && typeof v.days === 'number') { S.on[p.id] = true; S.val[p.id] = { sel: v.sel.filter(x => FAMS.includes(x)), days: v.days }; }
        else if (p.ctl === 'family' && v && typeof v === 'object' && (v.mode === 'had' || v.mode === 'none') && Array.isArray(v.sel)) {
          S.on[p.id] = true;
          S.val[p.id] = { mode: v.mode, sel: [].concat(...v.sel.map(x => OLDFAM[x] || [x])).filter(x => FAMS.includes(x)), cats: Array.isArray(v.cats) ? v.cats.filter(x => typeof x === 'string') : [] };
        }
      });
    } catch (e) { /* a bad link is ignored */ }
  }

  // ── THE SHELL ────────────────────────────────────────────────────────────────────────
  const CSS = `
  .sgm{--sgm-new:#f47230;--sgm-active:#257de0;--sgm-lapsed:#00b894;--sgm-lost:#f2a600;--sgm-none:#8a857c;--sgm-grid:#e7e7e7}
  [data-theme="dark"] .sgm{--sgm-new:#e76624;--sgm-active:#338ced;--sgm-lapsed:#00a888;--sgm-lost:#d28e05;--sgm-none:#a8a39a;--sgm-grid:rgba(250,248,243,.12)}
  .sgm{font-variant-numeric:tabular-nums}
  .sgm h1{font-family:'Playfair Display',Georgia,serif;font-weight:500;font-size:clamp(26px,4vw,34px);margin:6px 0 4px}
  .sgm h2{font-family:'Playfair Display',Georgia,serif;font-weight:500;font-size:24px;margin:0 0 4px;line-height:1.2}
  .sgm h3{font-family:'Playfair Display',Georgia,serif;font-weight:500;font-size:18px;margin:0}
  .sgm-sub{color:var(--muted);font-size:14px;margin:0;max-width:760px;line-height:1.5}
  .sgm-asof{color:var(--muted);font-size:13px;margin:2px 0 0}
  .sgm-head{display:flex;gap:10px 24px;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;margin-bottom:6px}
  .sgm-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .sgm-tools label{font-size:13px;font-weight:600;color:var(--muted)}
  .sgm select,.sgm input[type=text],.sgm input[type=number]{height:44px;border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:12px;padding:0 12px;font:inherit;font-size:16px}
  .sgm select{border-radius:999px;padding:0 14px}
  .sgm-btn{border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:999px;padding:0 16px;min-height:44px;font:inherit;font-size:14px;font-weight:600;cursor:pointer}
  .sgm-btn.pri{background:var(--accent,var(--text));color:var(--bg);border-color:var(--accent,var(--text))}
  .sgm-btn.sm{min-height:44px;font-size:13px}
  .sgm-btn:disabled{opacity:.45;cursor:default}
  .sgm :focus-visible{outline:2px solid var(--accent,var(--text));outline-offset:2px}
  .sgm-sec{margin-top:30px;scroll-margin-top:calc(var(--topbar-cond-h,104px) + 12px)}
  .sgm-lede{margin:0 0 14px;color:var(--muted);font-size:14px;max-width:72ch;line-height:1.5}
  .sgm-card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card,12px);padding:16px}
  .sgm-card+.sgm-card{margin-top:14px}
  .sgm-kpis{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));margin-bottom:14px}
  .sgm-kpi{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card,12px);padding:14px 16px}
  /* Kate, 18 Dec 2026: cards lift and glow on hover, same as the December blast pages (hub/dec-blasts-overview.html .db-pr.hv) */
  .sgm-kpi,.sgm-seg{cursor:default;transition:transform .15s,box-shadow .15s,border-color .15s}
  @media (hover:hover){.sgm-kpi:hover,.sgm-seg:hover,.sgm-seg:focus-within{transform:translateY(-3px);border-color:var(--accent);box-shadow:0 0 0 1px var(--accent),0 8px 20px -8px var(--accent)}}
  @media (prefers-reduced-motion:reduce){.sgm-kpi,.sgm-seg{transition:none}.sgm-kpi:hover,.sgm-seg:hover,.sgm-seg:focus-within{transform:none}}
  .sgm-kpi .k{font-size:12.5px;font-weight:600;color:var(--muted)}
  .sgm-kpi .v{font:500 clamp(26px,4vw,34px)/1.1 'Playfair Display',Georgia,serif;margin:4px 0 2px;overflow-wrap:anywhere}
  .sgm-kpi .s{font-size:13px;color:var(--muted)}
  .sgm-bar1{display:flex;gap:2px;height:16px;margin:14px 0 6px}
  .sgm-bar1 i{display:block;height:100%;min-width:3px}
  .sgm-bar1 i:first-child{border-radius:8px 0 0 8px}.sgm-bar1 i:last-child{border-radius:0 8px 8px 0}
  .sgm-leg{display:flex;gap:6px 16px;flex-wrap:wrap;font-size:13.5px;color:var(--muted);margin:6px 0 14px}
  .sgm-leg span{display:inline-flex;gap:6px;align-items:center}
  .sgm-dot{width:12px;height:12px;border-radius:3px;flex:none;display:inline-block;background:var(--c)}
  .sgm-c-new{--c:var(--sgm-new)}.sgm-c-active{--c:var(--sgm-active)}.sgm-c-lapsed{--c:var(--sgm-lapsed)}.sgm-c-lost{--c:var(--sgm-lost)}.sgm-c-none{--c:var(--sgm-none)}
  .sgm-bar1 i{background:var(--c)}
  .sgm-dot.sgm-c-none,.sgm-bar1 i.sgm-c-none{background:repeating-linear-gradient(135deg,var(--sgm-none) 0 3px,var(--surface) 3px 6px)}
  .sgm-dot.sgm-c-none{border:1px solid var(--sgm-none)}
  .sgm-segs{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(230px,1fr))}
  .sgm-seg{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card,12px);padding:16px;display:flex;flex-direction:column;gap:6px}
  .sgm-seg h3{display:flex;align-items:center;gap:8px;font-size:20px}
  .sgm-seg .n{font:500 32px/1.1 'Playfair Display',Georgia,serif}
  .sgm-seg .df{font-size:13px;color:var(--muted)}
  .sgm-seg .ln{display:flex;justify-content:space-between;gap:8px;font-size:14px;border-top:1px solid var(--border);padding-top:6px}
  .sgm-seg .ln b{font-weight:600;white-space:nowrap}
  .sgm-seg .sgm-btn{margin-top:auto}
  #sgmStd{margin-top:14px}
  .sgm-cols{display:grid;gap:20px;grid-template-columns:minmax(0,1fr)}
  @media(min-width:900px){.sgm-cols{grid-template-columns:minmax(0,1fr) 400px;align-items:start}
    .sgm-res{position:sticky;top:calc(var(--topbar-cond-h,104px) + 14px);max-height:calc(100dvh - var(--topbar-cond-h,104px) - 28px);overflow:auto}}
  .sgm-presets{display:flex;gap:6px;flex-wrap:nowrap;overflow-x:auto;align-items:center;margin:0 0 14px}
  .sgm-presets>*{flex:none;white-space:nowrap}
  .sgm-presets .sgm-chip{padding:0 10px;font-size:13px}
  .sgm-presets>span{font-size:13px;color:var(--muted);font-weight:600}
  .sgm-chip{border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:999px;padding:0 14px;min-height:44px;font:inherit;font-size:14px;font-weight:500;display:inline-flex;align-items:center;gap:6px;cursor:pointer}
  .sgm-chip[aria-pressed="true"]{background:var(--accent,var(--text));color:var(--bg);border-color:var(--accent,var(--text));font-weight:600}
  .sgm-chips{display:flex;gap:6px;flex-wrap:wrap}
  .sgm-gh{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;background:none;border:0;padding:0;text-align:left;color:var(--text);font:inherit;cursor:pointer}
  .sgm-gh .t{flex:1;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:var(--muted);font-weight:700}
  .sgm-gh .c{font-size:12.5px;font-weight:700;color:var(--muted)}.sgm-gh .c.hot{color:var(--good)}
  .sgm-gh .chev{transition:transform .15s;font-size:16px}
  .sgm-gh[aria-expanded="true"] .chev{transform:rotate(180deg)}
  .sgm-gb[hidden]{display:none}
  .sgm-prow{border-top:1px solid var(--border);padding:12px 0}
  .sgm-gb>.sgm-prow:first-child{border-top:0}
  .sgm-ptop{display:flex;gap:12px;align-items:flex-start}
  .sgm-ptop label{flex:1;cursor:pointer;min-height:44px;display:block}
  .sgm-ptop .nm{font-weight:600;display:block}
  .sgm-ptop .hw{font-size:13px;color:var(--muted);display:block;line-height:1.4}
  .sgm-tag{display:inline-block;font-size:12px;font-weight:700;background:var(--surface2);color:var(--muted);border-radius:999px;padding:1px 8px;margin-left:6px;vertical-align:1px}
  .sgm-st{font-size:12.5px;font-weight:700;color:var(--muted);align-self:center;min-width:34px;text-align:right}
  .sgm-prow.on .sgm-st{color:var(--good)}
  .sgm-pc{margin:8px 0 2px 62px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  .sgm-pc[hidden]{display:none}
  .sgm-pc .u{font-size:13.5px;color:var(--muted)}
  .sgm-pc input[type=number]{width:104px}
  .sgm-pc input[aria-invalid="true"]{border-color:var(--bad);background:var(--bad-bg)}
  .sgm-err{flex-basis:100%;font-size:13px;color:var(--bad);font-weight:600}
  .sgm-err:empty{display:none}
  @media(max-width:520px){.sgm-pc{margin-left:0}}
  .sgm input[type=checkbox].sgm-sw{-webkit-appearance:none;appearance:none;flex:none;width:50px;height:30px;border-radius:999px;border:1.5px solid var(--muted);background:var(--surface2);position:relative;margin:7px 0 0;cursor:pointer;transition:background .15s,border-color .15s}
  .sgm input[type=checkbox].sgm-sw::before{content:"";position:absolute;inset:-7px -4px}   /* the switch looks 50 by 30 and is tapped as 58 by 44 */
  .sgm input[type=checkbox].sgm-sw::after{content:"";position:absolute;top:3px;left:3px;width:21px;height:21px;border-radius:50%;background:var(--muted);transition:transform .15s,background .15s}
  .sgm input[type=checkbox].sgm-sw:checked{background:var(--accent,var(--text));border-color:var(--accent,var(--text))}
  .sgm input[type=checkbox].sgm-sw:checked::after{transform:translateX(20px);background:var(--bg)}
  .sgm-lock{display:inline-flex;gap:4px;align-items:center;font-size:12px;font-weight:700;background:var(--warn-bg);color:var(--warn);border-radius:999px;padding:2px 9px;white-space:nowrap}
  .sgm-xrow{display:flex;gap:10px;align-items:flex-start;justify-content:space-between;border-top:1px solid var(--border);padding:9px 0}
  .sgm-xrow b{display:block;font-weight:600;font-size:14.5px}
  .sgm-xrow .hw{display:block;font-size:13px;color:var(--muted);line-height:1.4}
  .sgm-xrow .cnt{font-weight:600;white-space:nowrap}
  .sgm-xch{border-top:1px solid var(--border);padding:10px 0}
  .sgm-xch b{display:block;font-weight:600;font-size:14.5px}
  .sgm-xch .hw{display:block;font-size:13px;color:var(--muted);margin-bottom:6px;line-height:1.4}
  .sgm-big{font:500 clamp(40px,8vw,54px)/1 'Playfair Display',Georgia,serif;margin:2px 0}
  .sgm-cap{font-size:14px;color:var(--muted);margin:0}
  .sgm-fun{margin:14px 0 0;padding:0;list-style:none;display:grid;gap:10px}
  .sgm-fun li{display:grid;gap:3px}
  .sgm-fun .l{display:flex;justify-content:space-between;gap:8px;font-size:13.5px}
  .sgm-fun .l span:last-child{color:var(--muted);white-space:nowrap}
  .sgm-fun .b{height:10px;border-radius:999px;background:var(--surface2);overflow:hidden}
  .sgm-fun .b i{display:block;height:100%;border-radius:999px;background:var(--accent,var(--text));opacity:.85}
  .sgm-fun li.rm .b i{background:var(--bad);opacity:.7}
  .sgm-fun li.fin .b i{background:var(--good);opacity:1}
  .sgm-note{font-size:13px;color:var(--muted);margin:10px 0 0;line-height:1.5}
  .sgm-banner{border-radius:12px;padding:12px 14px;font-size:14.5px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:10px}
  .sgm-banner.bad{background:var(--bad-bg);color:var(--bad);border:1px solid var(--bad)}
  .sgm-banner.warn{background:var(--warn-bg);color:var(--warn);border:1px solid var(--border)}
  .sgm-skel{height:14px;border-radius:8px;background:linear-gradient(90deg,var(--surface2),var(--border),var(--surface2));background-size:200% 100%;animation:sgsk 1.2s linear infinite;margin:10px 0}
  @keyframes sgsk{to{background-position:-200% 0}}
  .sgm-mini{display:grid;gap:4px;margin:12px 0 0;font-size:14px}
  .sgm-mini div{display:flex;justify-content:space-between;gap:8px;border-top:1px solid var(--border);padding-top:4px}
  .sgm-mini b{font-weight:600}
  .sgm-rb{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
  .sgm-rb .sgm-btn{flex:1 1 150px}
  .sgm-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}
  .sgm-who{display:grid;gap:6px}
  .sgm-wr{display:grid;grid-template-columns:minmax(110px,190px) minmax(0,1fr) auto;gap:4px 12px;align-items:center;font-size:14px;min-height:34px}
  .sgm-wr .bar{height:12px;border-radius:999px;background:var(--surface2);overflow:hidden}
  .sgm-wr .bar i{display:block;height:100%;border-radius:999px;background:var(--accent,var(--text));opacity:.85}
  .sgm-wr .r{text-align:right;white-space:nowrap}
  .sgm-wr .r small{color:var(--muted);font-size:12.5px}
  .sgm-wr.tot{border-top:1px solid var(--border);padding-top:6px;font-weight:600}
  @media(max-width:560px){.sgm-wr{grid-template-columns:minmax(0,1fr) auto}.sgm-wr .bar{grid-column:1/-1;order:3}}
  .sgm-t2{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:6px 0 10px;font-size:14px;color:var(--muted)}
  .sgm-lk{background:none;border:0;padding:0;font:inherit;font-weight:600;color:var(--text);text-decoration:underline dotted;text-underline-offset:3px;cursor:pointer;min-height:32px}
  .sgm-phone{display:none}
  @media(max-width:760px){.sgm-phone{display:inline-flex}}
  @media(max-width:1100px){.sgm-lk{min-height:44px;min-width:44px}}
  .sgm-how{display:grid;gap:10px;margin:10px 0 0}
  .sgm-how div{border-top:1px solid var(--border);padding-top:8px;font-size:14.5px;line-height:1.5}
  .sgm-how b{display:block}
  .sgm-how span{color:var(--muted);font-size:13.5px}
  .sgm-dlg{margin:auto;border:1px solid var(--border);border-radius:16px;background:var(--surface);color:var(--text);padding:0 16px 16px;--sx-top:0px;width:min(1000px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto}
  .sgm-dlg::backdrop{background:rgba(0,0,0,.5)}
  .sgm-dh{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:8px;padding-top:16px}
  .sgm-x{min-width:44px;min-height:44px;border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:50%;font-size:22px;line-height:1;cursor:pointer}
  @media(max-width:700px){.sgm-dlg{width:100vw;max-width:none;height:100dvh;max-height:none;margin:0;border-radius:0;border:0}}
  .sgm-fbar{display:none}
  @media(max-width:899px){.sgm-fbar.on{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:40;background:var(--surface);border-top:1px solid var(--border);padding:0 16px env(safe-area-inset-bottom);align-items:center;gap:8px;height:calc(28px + env(safe-area-inset-bottom));font-size:13px;color:var(--muted)}
    .sgm-fbar b{font-size:15px;color:var(--text)}}
  @media(max-height:480px){.sgm-fbar.on{display:none}}
  #sgmToast{position:fixed;left:50%;bottom:76px;transform:translateX(-50%) translateY(20px);opacity:0;pointer-events:none;background:var(--text);color:var(--bg);border-radius:12px;padding:10px 16px;font-size:14px;z-index:90;max-width:calc(100vw - 32px);transition:opacity .2s,transform .2s}
  #sgmToast.on{opacity:1;transform:translateX(-50%) translateY(0)}
  @media(prefers-reduced-motion:reduce){.sgm *{animation:none!important;transition:none!important}}
  @media print{.sgm-tools,.sgm-presets,.sgm-btn,.sgm-fbar,.sgm-chip,.sgm-dlg,#sgmToast{display:none!important}.sgm-res{position:static;max-height:none}.sx-t thead{display:table-header-group}.sgm-card,.sgm-kpi,.sgm-seg{break-inside:avoid}}`;

  function shell() {
    return `<style>${CSS}</style>
    <div class="sgm" id="sgmRoot">
      <header class="sgm-head">
        <div>
          <h1>Segmentation</h1>
          <p class="sgm-sub">Your whole client base, and a builder for any segment. Counts only, no names on the page.</p>
          <p class="sgm-asof" id="sgmAsof" aria-live="polite"></p>
        </div>
        <div class="sgm-tools">
          <button type="button" class="sgm-btn" data-clear aria-label="Clear all switches">Clear</button>
          <button type="button" class="sgm-btn" data-copylink>Copy link</button>
        </div>
      </header>

      <section class="sgm-sec" id="sgm-1">
        <h2>Your client base today</h2>
        <p class="sgm-lede">Every client on file sits in exactly one of five segments. Press “Build a segment from this” to open one in the builder below.</p>
        <div id="sgmOver"></div>
      </section>

      <section class="sgm-sec" id="sgm-2">
        <h2>Build your segment</h2>
        <p class="sgm-lede">Every switch is off until you turn it on. Switched-on rules are combined with AND: a client must pass all of them. The standard blast rules are always applied first.</p>
        <div class="sgm-cols">
          <div>
            <div class="sgm-presets" id="sgmPresets"></div>
            <div id="sgmBuilder"></div>
            <div class="sgm-card" id="sgmStd"></div>
          </div>
          <div class="sgm-res" id="sgmResWrap"><div class="sgm-card" id="sgmResult" aria-live="polite"></div></div>
        </div>
      </section>

      <section class="sgm-sec" id="sgm-3">
        <h2>Who is in it</h2>
        <p class="sgm-lede">The clients who can be messaged, split a few ways. Each split adds up to “Can be messaged”, except service family (a client can have more than one).</p>
        <div class="sgm-card" id="sgmWho"></div>
      </section>

      <section class="sgm-sec" id="sgm-4">
        <h2>By salon</h2>
        <p class="sgm-lede">The same segment, split by the salon she is messaged from (the salon of her latest sale, else the salon on her record).<span id="sgmL5"></span></p>
        <div class="sgm-t2"><span id="sgmBrCount" aria-live="polite"></span><button type="button" class="sgm-btn sm" id="sgmBrClear" hidden>Clear all filters</button><button type="button" class="sgm-btn sm sgm-phone" data-sxcm="sgmBr">Sort and filter</button><button type="button" class="sgm-btn sm" data-csv>Export counts (CSV)</button></div>
        <div id="sgmBrWrap"><table id="sgmBrTbl" aria-label="Segment counts by salon"></table></div>
      </section>

      <section class="sgm-sec" id="sgm-5">
        <h2>How this is counted</h2>
        <div class="sgm-how" id="sgmHow"></div>
      </section>
    </div>
    <div class="sgm-fbar" id="sgmFbar" aria-hidden="true"><span>Can be messaged</span><b id="sgmFn">0</b></div>
    <div id="sgmToast" role="status"></div>
    <dialog class="sgm-dlg" id="sgmDlg" aria-labelledby="sgmDt">
      <div class="sgm-dh"><div><h3 id="sgmDt">Clients who can be messaged</h3><p class="sgm-note" id="sgmDsub" style="margin:2px 0 0"></p></div><button type="button" class="sgm-x" data-dclose aria-label="Close client list">&times;</button></div>
      <div class="sgm-t2"><span class="sgm-lock">Level 5 only</span><label for="sgmDbr" style="margin:0;font-weight:600">Salon</label><select id="sgmDbr" aria-label="Salon"></select><span id="sgmDcount" aria-live="polite"></span><button type="button" class="sgm-btn sm sgm-phone" data-sxcm="sgmLst">Sort and filter</button></div>
      <div id="sgmDwrap"><table id="sgmLstTbl" aria-label="Clients who can be messaged"></table></div>
      <p class="sgm-note">The first 100 by latest visit. A name opens her Client Book in its own window. No export from this list.</p>
    </dialog>`;
  }

  // ── DRAWING ──────────────────────────────────────────────────────────────────────────
  const skel = n => Array.from({ length: n }, () => '<div class="sgm-skel"></div>').join('');
  const errBox = (msg, retry) => `<div class="sgm-banner bad" role="alert"><span>${esc(msg)}</span>${retry ? '<button type="button" class="sgm-btn sm" data-retry>Try again</button>' : ''}</div>`;
  const fatalMsg = () => S.ostate === 'denied' ? 'Segmentation is for coordinators and above. Your sign-in does not open it.'
    : 'Segmentation is not switched on yet. The numbers behind it have not been set up in the database, so there is nothing to show.';
  const isFatal = () => S.ostate === 'denied' || S.ostate === 'missing';

  function paintHead() {
    const a = $('sgmAsof'); if (!a) return;
    paintWin();
    if (S.ostate === 'ok' && S.ov) {
      const age = Date.now() - new Date(S.ov.asof).getTime();
      a.textContent = 'As of ' + fdt(S.ov.asof) + '. Refreshed every hour.' + (age > 3 * 3600 * 1000 ? ' The hourly refresh is late, so these numbers may be a few hours old.' : '');
    } else a.textContent = S.ostate === 'loading' ? 'Loading the numbers…' : '';
  }
  function paintAll() { paintHead(); paintOver(); paintStd(); paintResult(); paintWho(); paintBranch(); paintHow(); }

  function paintOver() {
    const el = $('sgmOver'); if (!el) return;
    if (S.ostate === 'loading') { el.innerHTML = skel(4); return; }
    if (isFatal()) { el.innerHTML = errBox(fatalMsg(), false); return; }
    if (S.ostate === 'error') { el.innerHTML = errBox('The overview could not be read. ' + S.emsg, true); return; }
    const o = S.ov, base = o.base, segs = o.segs || [];
    const win = winWords();
    const kpi = (k, v, s) => `<div class="sgm-kpi"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
    const sumSeg = segs.reduce((a, s) => a + s.n, 0);
    el.innerHTML = `<div class="sgm-kpis">
      ${kpi('Clients on file', n0(base), 'UAE salons, Phorest, not archived')}
      ${kpi('Can be messaged', n0(o.can), pct(o.can, base) + ' (' + n0(o.can) + ' of ' + n0(base) + ') after the standard rules')}
      ${kpi('Not checked on WhatsApp yet', n0(o.wa_unchecked), n0(o.wa_unchecked) + ' of ' + n0(o.can) + ' who can be messaged. They stay in until respond.io checks them.')}
      ${kpi('Spent, ' + win, aedM(o.spend), aed(o.spend) + ', all clients on file, sales only')}
      ${kpi('Top clients', n0(o.top), 'Spent AED 4,000 or more, ' + win + '. ' + n0(o.top_can) + ' of them can be messaged.')}
    </div>
    <div class="sgm-card">
      <div class="sgm-bar1" role="img" tabindex="0" data-bh data-bh-multi aria-label="${esc(segs.map(s => SEGNAME[s.seg] + ' ' + n0(s.n)).join(', '))}" data-tip="${esc(segs.map(s => SEGNAME[s.seg] + ' ' + n0(s.n)).join(', ') + ', of ' + n0(base) + ' clients on file.')}">${segs.map(s => `<i class="sgm-c-${s.seg}" data-bh-fill style="flex:${Math.max(s.n, 1)}" data-t="${esc(SEGNAME[s.seg] + ': ' + n0(s.n) + ' of ' + n0(base) + ' clients (' + pct(s.n, base) + ')')}"></i>`).join('')}</div>
      <div class="sgm-leg">${segs.map(s => `<span><i class="sgm-dot sgm-c-${s.seg}"></i>${esc(SEGNAME[s.seg])} ${n0(s.n)}</span>`).join('')}</div>
      <p class="sgm-note" style="margin-top:0">${n0(sumSeg)} of ${n0(base)} clients on file, the five segments add up${sumSeg === base ? '' : ' (they should: tell Kate)'}.</p>
    </div>
    <div class="sgm-segs" style="margin-top:14px">${segs.map(s => `<div class="sgm-seg">
      <h3><i class="sgm-dot sgm-c-${s.seg}"></i>${esc(SEGNAME[s.seg])}</h3>
      <div class="n">${n0(s.n)}</div>
      <div class="df">${pct(s.n, base)} (${n0(s.n)} of ${n0(base)}). ${esc(SEGDEF[s.seg])}</div>
      <div class="ln"><span>Can be messaged</span><b>${n0(s.can)}</b></div>
      <div class="ln"><span>Spent, ${win}</span><b>${aed(s.spend)}</b></div>
      <div class="ln"><span>Top clients</span><b>${n0(s.top)}</b></div>
      <button type="button" class="sgm-btn" data-seg="${esc(SEGNAME[s.seg])}">Build a segment from this</button>
    </div>`).join('')}</div>`;
  }

  // The builder is drawn again only when a switch, a fold or a chip changes; typing in a number never redraws it, so the cursor stays.
  function ctl(p) {
    const v = S.val[p.id], id = p.id;
    const chip = (attr, text, on) => `<button type="button" class="sgm-chip" aria-pressed="${on ? 'true' : 'false'}" ${attr}>${esc(text)}</button>`;
    if (p.id === 'stylist') p.opts = [...new Set(((S.ov && S.ov.stylists) || []).concat(v))];
    if (p.id === 'stylist' && !p.opts.length) return '<span class="u">Loading the names…</span>';
    if (p.ctl === 'text') return `<input type="text" aria-label="${esc(p.label)}" data-in="${id}" data-k="s" value="${esc(v)}" maxlength="60" placeholder="balayage">`;
    if (p.ctl === 'recent') return `<div class="sgm-chips" role="group" aria-label="Service families">${FAMS.map(f => chip(`data-rf="${esc(f)}"`, f, v.sel.includes(f))).join('')}</div><span class="u">in the last</span><input type="number" inputmode="numeric" aria-label="Days" data-in="${id}" data-k="d" value="${esc(v.days)}" min="1" max="730"><span class="u">days</span>`;
    if (p.ctl === 'multi') return `<div class="sgm-chips" role="group" aria-label="${esc(p.label)}">${p.opts.map(o => chip(`data-mc="${id}" data-v="${esc(o)}"`, (p.names && p.names[o]) || o, v.includes(o))).join('')}</div>`;
    if (p.ctl === 'single') return `<div class="sgm-chips" role="group" aria-label="${esc(p.label)}">${p.opts.map(o => chip(`data-sc="${id}" data-v="${esc(o)}"`, o, v === o)).join('')}</div>`;
    if (p.ctl === 'between') return `<input type="number" inputmode="numeric" aria-label="${esc(p.label)} from" data-in="${id}" data-k="0" value="${esc(v[0])}" min="${p.min}" max="${p.max}"><span class="u">to</span><input type="number" inputmode="numeric" aria-label="${esc(p.label)} to" data-in="${id}" data-k="1" value="${esc(v[1])}" min="${p.min}" max="${p.max}"><span class="u">${esc(p.unit)}</span>`;
    if (p.ctl === 'atleast') return `<input type="number" inputmode="numeric" aria-label="${esc(p.label)}" data-in="${id}" data-k="n" value="${esc(v)}" min="${p.min}" max="${p.max}"${p.step ? ` step="${p.step}"` : ''}><span class="u">${esc(p.unit)}</span>`;
    if (p.ctl === 'family') return `<div class="sgm-chips" role="group" aria-label="Had or had none">${chip(`data-fm="had"`, 'Had', v.mode === 'had')}${chip(`data-fm="none"`, 'Had none', v.mode === 'none')}</div><div class="sgm-chips" role="group" aria-label="Service families">${FAMS.map(f => chip(`data-ff="${esc(f)}"`, f, v.sel.includes(f))).join('')}</div>${catChips(v)}`;
    return '';
  }
  // Phorest's categories under the picked families (seg_overview cats)
  function catChips(v) {
    const list = ((S.ov && S.ov.cats) || []).filter(c => v.sel.includes(c.f) || (v.cats || []).includes(c.c));
    if (!list.length) return '';
    const name = c => c.toLowerCase().replace(/(^|[\s\-(\/])([a-z])/g, (m, a, b) => a + b.toUpperCase());
    return `<div class="sgm-chips" role="group" aria-label="Phorest categories" style="flex-basis:100%">${list.map(c => `<button type="button" class="sgm-chip" aria-pressed="${(v.cats || []).includes(c.c)}" data-fc="${esc(c.c)}">${esc(name(c.c))}</button>`).join('')}</div>`;
  }
  function paintBuilder() {
    const el = $('sgmBuilder'); if (!el) return;
    // hidden by default; a switch that is on (Quick start, a shared link) opens them until the button is pressed
    const nOn = P.filter(p => S.on[p.id]).length, show = S.showGroups === null ? nOn > 0 : S.showGroups;
    const html = `<button type="button" class="sgm-btn" data-groups aria-expanded="${show}">${show ? 'Hide' : 'Show'} filters</button><div id="sgmGroups"${show ? '' : ' hidden'} style="margin-top:14px">` + GROUPS.map(g => {
      const ps = P.filter(p => p.g === g), on = ps.filter(p => S.on[p.id]).length, open = S.open[g];
      return `<div class="sgm-card"><button type="button" class="sgm-gh" data-fold="${esc(g)}" aria-expanded="${open}"><span class="t">${esc(g)}</span><span class="c${on ? ' hot' : ''}">${on ? on + ' on' : 'All off'}</span><span class="chev" aria-hidden="true">⌄</span></button>
        <div class="sgm-gb"${open ? '' : ' hidden'}>${ps.map(p => `<div class="sgm-prow${S.on[p.id] ? ' on' : ''}" id="sgmrow-${p.id}">
          <div class="sgm-ptop"><input type="checkbox" class="sgm-sw" role="switch" id="sgmsw-${p.id}" data-sw="${p.id}"${S.on[p.id] ? ' checked' : ''}><label for="sgmsw-${p.id}"><span class="nm">${esc(p.label)}${p.win ? '<span class="sgm-tag">Uses the window</span>' : ''}</span><span class="hw">${esc(p.how)}</span></label><span class="sgm-st" aria-hidden="true">${S.on[p.id] ? 'On' : 'Off'}</span></div>
          <div class="sgm-pc" id="sgmpc-${p.id}"${S.on[p.id] ? '' : ' hidden'}>${ctl(p)}<div class="sgm-err" id="sgmerr-${p.id}" role="alert">${S.on[p.id] ? esc(perr(p, S.val[p.id])) : ''}</div></div></div>`).join('')}</div></div>`;
    }).join('') + `<button type="button" class="sgm-btn sm" data-later aria-expanded="${S.showLater}" style="margin-top:14px">${S.showLater ? 'Hide' : 'Show'} switches that are not live yet (${LATER.length})</button><div class="sgm-card"${S.showLater ? '' : ' hidden'} style="margin-top:8px"><button type="button" class="sgm-gh" data-fold="__later" aria-expanded="${S.open.__later}"><span class="t">Not live yet</span><span class="c">${LATER.length} switches</span><span class="chev" aria-hidden="true">⌄</span></button>
      <div class="sgm-gb"${S.open.__later ? '' : ' hidden'}>${LATER.map(([n, why]) => `<div class="sgm-xrow"><div><b>${esc(n)}</b><span class="hw">${esc(why)}</span></div><span class="sgm-lock">Not live yet</span></div>`).join('')}</div></div></div>`;
    const keep = document.activeElement && document.activeElement.id;
    el.innerHTML = html;
    if (keep) { const k = $(keep); if (k) k.focus(); }
    const pr = $('sgmPresets'); if (pr && !pr.dataset.done) { pr.dataset.done = '1'; pr.innerHTML = '<span>Quick start:</span>' + PRESETS.map((x, i) => `<button type="button" class="sgm-chip" data-preset="${i}">${esc(x[0])}</button>`).join(''); }
  }

  function paintStd() {
    const el = $('sgmStd'); if (!el) return;
    const out = S.ostate === 'ok' && S.ov ? S.ov.out : null;
    const open = S.open.__std;
    el.innerHTML = `<button type="button" class="sgm-gh" data-fold="__std" aria-expanded="${open}"><span class="t">Always left out</span><span class="c"><span class="sgm-lock">Locked</span></span><span class="chev" aria-hidden="true">⌄</span></button>
      <div class="sgm-gb"${open ? '' : ' hidden'}>
      <p class="sgm-note" style="margin-top:2px">These are applied to every segment, in this order, before anything else. The count is how many of all ${S.ov ? n0(S.ov.base) : ''} clients on file each one leaves out, counted in this order, so a client is counted once.</p>
      ${STD.map(([k, n, how]) => `<div class="sgm-xrow"><div><b>${esc(n)}</b><span class="hw">${esc(how)}</span></div><span class="cnt">${out && out[k] != null ? n0(out[k]) : ''}</span></div>`).join('')}
      <div class="sgm-xch"><b>Has an appointment booked from today</b><span class="hw">Left out by default, so nobody who is already booked gets a message. Your choice:</span>
        <div class="sgm-chips" role="group" aria-label="Clients already booked">
        <button type="button" class="sgm-chip" aria-pressed="${S.booked}" data-bk="1">Leave them out${out && S.booked ? ' (' + n0(out.booked) + ')' : ''}</button><button type="button" class="sgm-chip" aria-pressed="${!S.booked}" data-bk="0">Keep them in</button></div></div>
      <div class="sgm-xch"><b>Phorest marketing: “Never answered”</b><span class="hw">Phorest never asked her, or she did not answer. They are kept in by default. Your choice:</span>
        <div class="sgm-chips" role="group" aria-label="Clients who never answered">
        <button type="button" class="sgm-chip" aria-pressed="${S.never === 'in'}" data-nv="in">Keep them in</button><button type="button" class="sgm-chip" aria-pressed="${S.never === 'out'}" data-nv="out">Leave them out${out && S.never === 'out' ? ' (' + n0(out.never) + ')' : ''}</button></div></div>
      <p class="sgm-note">WhatsApp is only known for numbers respond.io has been asked about. A number that was never checked stays in, and the result says how many.</p>
      </div>`;
  }

  function paintResult() {
    const el = $('sgmResult'); if (!el) return;
    const fb = $('sgmFbar'), fn = $('sgmFn');
    const setBar = t => { if (fn) fn.textContent = t; };
    el.style.opacity = '';
    const dim = (S.rstate === 'loading' || S.rstate === 'invalid') && S.run ? '.5' : '';   // the splits below keep the last numbers, dimmed, until the new ones arrive
    ['sgmWho', 'sgmBrWrap'].forEach(i => { const e = $(i); if (e) e.style.opacity = dim; });
    if (isFatal()) { el.innerHTML = errBox(fatalMsg(), false); setBar('0'); return; }
    if (S.rstate === 'invalid') { el.innerHTML = '<p class="sgm-cap">One of the switches has a number that is not valid. Fix it (it is marked in red) and the count updates.</p>'; setBar('…'); return; }
    if (!S.run || S.rstate === 'loading') {
      if (S.run && S.rstate === 'loading') { /* keep the last numbers dimmed while the new ones load */ el.style.opacity = '.55'; return; }
      el.innerHTML = skel(5); setBar('…'); return;
    }
    el.style.opacity = '';
    if (S.rstate === 'error') { el.innerHTML = errBox('The count could not be read. ' + S.emsg, true); return; }
    const r = S.run, st = r.steps, base = st.base;
    setBar(n0(r.can));
    const on = P.filter(p => S.on[p.id]).sort((a, b) => STEPS.indexOf(a.id) - STEPS.indexOf(b.id));   // the order the database narrows in
    const step = (cls, label, n, of) => `<li class="${cls}"><div class="l"><span>${label}</span><span>${n0(n)}</span></div><div class="b"><i style="width:${base ? Math.max(0.6, (n / base) * 100).toFixed(1) : 0}%"></i></div></li>`;
    const outs = STD.filter(([k]) => r.out[k] != null).map(([k, n]) => [k, n, r.out[k]]).concat(S.booked ? [['booked', 'Already booked', r.out.booked]] : [], S.never === 'out' ? [['never', 'Never answered Phorest', r.out.never]] : []);
    const left = outs.filter(x => x[2] > 0);
    el.innerHTML = `<div class="sgm-cap" style="font-weight:600">Can be messaged</div>
      <div class="sgm-big">${n0(r.can)}</div>
      <p class="sgm-cap">${pct(r.can, base)} (${n0(r.can)} of ${n0(base)} clients on file)${anyOn() ? '' : '. No switch is on, so this is everyone.'}</p>
      ${r.can === 0 ? '<div class="sgm-banner warn">Nobody matches. Loosen a switch, or look at the steps below to see where it dropped to zero.</div>' : ''}
      <ul class="sgm-fun" aria-label="How the count narrows">
        ${step('', 'Clients on file', base)}
        ${on.map(p => step('', esc(p.label), st[p.id])).join('')}
        ${on.length ? step('', 'In the segment', r.match) : ''}
        ${left.map(x => step('rm', 'Left out: ' + esc(x[1]), x[2])).join('')}
        ${step('fin', 'Can be messaged', r.can)}
      </ul>
      <p class="sgm-note">The red lines are clients the standard rules take out of the segment. ${n0(r.match)} in the segment − ${n0(left.reduce((a, x) => a + x[2], 0))} left out = ${n0(r.can)}.</p>
      <div class="sgm-mini">
        <div><span>Not checked on WhatsApp yet</span><b>${n0(r.wa_unchecked)} of ${n0(r.can)}</b></div>
        <div><span>Spent, ${winWords()}</span><b>${aed(r.worth.spend)}</b></div>
        <div><span>Top clients (AED 4,000+)</span><b>${n0(r.worth.top)}</b></div>
      </div>
      <div class="sgm-rb">${LV5() ? `<button type="button" class="sgm-btn pri" data-list="all"${r.can ? '' : ' disabled'}>Show clients</button>` : ''}<button type="button" class="sgm-btn" data-copylink>Copy link to this view</button></div>`;
  }

  const TABS = ['Last visit', 'Segment', 'Spend', 'Phorest marketing', 'Service family'];
  function paintWho() {
    const el = $('sgmWho'); if (!el) return;
    if (isFatal()) { el.innerHTML = errBox(fatalMsg(), false); return; }
    if (!S.run) { el.innerHTML = skel(4); return; }
    if (S.rstate === 'error') { el.innerHTML = errBox('This could not be read. ' + S.emsg, true); return; }
    const w = S.run.who, can = S.run.can;
    const rows = {
      'Last visit': ['Under 3 months ago', '3 to 6 months ago', '6 to 12 months ago', '1 to 2 years ago', 'Over 2 years ago', 'No visit on file'].map((l, i) => [l, (w.last || [])[i] || 0]),
      'Segment': SEGS.map(([k, n]) => [n, (w.seg || {})[k] || 0]),
      'Spend': ['Under AED 500', 'AED 500 to 1,499', 'AED 1,500 to 3,999', 'AED 4,000 or more'].map((l, i) => [l, (w.spend || [])[i] || 0]),
      'Phorest marketing': ['Said yes', 'Never answered', 'Not checked'].map(k => [k, (w.mkt || {})[k] || 0]),
      'Service family': FAMS.map(f => [f, (w.fam || {})[f] || 0])
    }[S.tab] || [];
    const add = S.tab !== 'Service family';
    const tot = rows.reduce((a, r) => a + r[1], 0);
    el.innerHTML = `<div class="sgm-tabs" role="group" aria-label="Split by">${TABS.map(t => `<button type="button" class="sgm-chip" aria-pressed="${S.tab === t}" data-tab="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <div class="sgm-who">${rows.map(([l, n]) => `<div class="sgm-wr"><span>${esc(l)}</span><span class="bar"><i style="width:${can ? Math.max(n ? 0.6 : 0, (n / can) * 100).toFixed(1) : 0}%"></i></span><span class="r">${n0(n)} <small>${pct(n, can)} (${n0(n)} of ${n0(can)})</small></span></div>`).join('')}
        ${add ? `<div class="sgm-wr tot"><span>Total</span><span></span><span class="r">${n0(tot)} <small>${tot === can ? 'equals Can be messaged' : 'does not equal ' + n0(can) + ': tell Kate'}</small></span></div>` : '<p class="sgm-note">A client can have more than one family, so these do not add up to Can be messaged. Families are counted, ' + winWords() + '.</p>'}
      </div>`;
  }

  // ── THE BY-SALON TABLE (the shared Sheets table) ─────────────────────────────────────
  const brRows = () => (S.run && S.run.rows ? S.run.rows : []).map(r => ({ k: r.b, name: brName(r.b), clients: r.clients, match: r.match, can: r.can, o: BORD.indexOf(r.b) < 0 ? 99 : BORD.indexOf(r.b) })).sort((a, b) => a.o - b.o);
  function paintBranch() {
    const wrap = $('sgmBrWrap'); if (!wrap) return;
    const l5 = $('sgmL5'); if (l5) l5.textContent = LV5() ? ' Press a “Can be messaged” count to open that salon’s client list (Level 5 only, like the Client Book).' : '';
    if (isFatal() || S.rstate === 'error') { $('sgmBrTbl').innerHTML = `<tbody><tr><td>${esc(isFatal() ? fatalMsg() : 'This could not be read.')}</td></tr></tbody>`; return; }
    if (!S.run) { $('sgmBrTbl').innerHTML = '<tbody><tr><td>Loading…</td></tr></tbody>'; return; }
    if (typeof TRSheet === 'undefined') { $('sgmBrTbl').innerHTML = '<tbody><tr><td>The table could not load. Reload the page.</td></tr></tbody>'; return; }
    if (!S.T) {
      const tc = () => brRows().reduce((a, r) => a + r.can, 0);
      S.T = TRSheet.table({
        id: 'sgmBr', el: '#sgmBrTbl', rows: brRows,
        cols: [
          { k: 'name', l: 'Salon', t: 'txt', raw: r => r.name, disp: r => r.name, cell: r => esc(r.name) },
          { k: 'clients', l: 'Clients on file', sub: 'by salon messaged from', t: 'num', raw: r => r.clients, disp: r => n0(r.clients), cell: r => n0(r.clients) },
          { k: 'match', l: 'In the segment', sub: 'before the standard rules', t: 'num', raw: r => r.match, disp: r => n0(r.match), cell: r => n0(r.match) },
          { k: 'can', l: 'Can be messaged', t: 'num', raw: r => r.can, disp: r => n0(r.can), cell: r => LV5() && r.can ? `<button type="button" class="sgm-lk" data-list="${esc(r.k)}" aria-label="Open the ${esc(r.name)} client list">${n0(r.can)}</button>` : n0(r.can) },
          { k: 'share', l: 'Share of who can be messaged', t: 'num', raw: r => tc() ? r.can / tc() * 100 : 0, disp: r => pct(r.can, tc()), cell: r => pct(r.can, tc()) + ' <small style="display:block;color:var(--muted)">' + n0(r.can) + ' of ' + n0(tc()) + '</small>' }
        ],
        total: rs => {
          const c = rs.reduce((a, r) => a + r.can, 0);
          return { name: S.T && S.T.active() ? 'Total (filtered)' : 'Total', clients: n0(rs.reduce((a, r) => a + r.clients, 0)), match: n0(rs.reduce((a, r) => a + r.match, 0)), can: n0(c), share: pct(c, tc()) + ' <small style="display:block;color:var(--muted)">' + n0(c) + ' of ' + n0(tc()) + '</small>' };
        },
        after: (T, rows, all) => {
          const c = $('sgmBrCount'); if (c) c.textContent = 'Showing ' + rows.length + ' of ' + all.length + ' salons';
          const b = $('sgmBrClear'); if (b) b.hidden = !T.active();
        }
      });
    }
    S.T.draw();
  }
  function exportCsv() {
    if (!S.T || !S.run) return;
    const rows = S.T.rows(), q = v => '"' + String(v).replace(/"/g, '""') + '"';
    const head = ['Salon', 'Clients on file', 'In the segment', 'Can be messaged'];
    const lines = [head.map(q).join(',')].concat(rows.map(r => [q(r.name), r.clients, r.match, r.can].join(',')));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'segmentation-by-salon-' + new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' }) + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function paintHow() {
    const el = $('sgmHow'); if (!el) return;
    const rows = [
      ['Segments', 'Every client on file is in exactly one. New: first ever visit in the last 3 months. Active: last visit within 18 weeks (126 days), not new. Lapsed: last visit 18 weeks to 12 months ago. Lost: no visit for more than 12 months. No visit on file: no sale on file for her (' + (S.ov ? n0((S.ov.segs.find(s => s.seg === 'none') || {}).n) + ' clients' : 'these clients') + ').'],
      ['A visit', 'A day she has a sale line that is not a deposit or a voucher. Two services on one day are one visit.'],
      ['Spend', 'The total of those sale lines in the window, in AED, with refund lines left out. The window is ' + winWords() + '.'],
      ['Service families', 'The Client Mix families and Phorest’s own categories. A client can have several.'],
      ['Clients on file', 'Phorest UAE clients who are not archived, one row per Phorest client. Bahrain is not in at all. Fratelli and Marasy clients are on file but always left out of “Can be messaged”.'],
      ['Salon', 'The salon of her latest sale; if she has none, the first salon on her Phorest record. In “Branch”, the salons on her record.'],
      ['The standard rules', 'Applied in this order to every segment: Fratelli or Marasy client (both closed), no usable mobile, not on WhatsApp, opted out or STOP or Do not contact, said no to Phorest marketing, Meta refused an earlier message, same phone as another client, then (your choice) already booked from today and “Never answered”. A client is counted under the first rule that takes her out, so the left-out lines add up.'],
      ['WhatsApp not checked yet', 'respond.io has only checked some of the numbers. A number that was never checked is not left out, and the page says how many of the clients who can be messaged have not been checked.'],
      ['Counts only', 'No names or phone numbers are on this page. Level 5 can open the list of clients behind a count; it is the Client Book’s own list, 100 at a time, with no export.'],
      ['As of', S.ov ? fdt(S.ov.asof) + '. The numbers are rebuilt every hour, 3 minutes after the Client Book. Dubai time.' : 'Rebuilt every hour, 3 minutes after the Client Book. Dubai time.']
    ];
    el.innerHTML = rows.map(([b, t]) => `<div><b>${esc(b)}</b><span>${esc(t)}</span></div>`).join('');
  }

  // ── THE CLIENT LIST (Level 5) ────────────────────────────────────────────────────────
  async function openList(br) {
    if (!LV5()) return;
    const dlg = $('sgmDlg'); if (!dlg) return;
    S.listBr = br || 'all'; S.list = null;
    const sel = $('sgmDbr');
    sel.innerHTML = '<option value="all">All salons</option>' + brRows().filter(r => r.can > 0).map(r => `<option value="${esc(r.k)}">${esc(r.name)}</option>`).join('');
    sel.value = S.listBr;
    $('sgmDsub').textContent = 'The segment you built, the standard rules applied.';
    if (!dlg.open) { try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } }
    await loadList();
  }
  async function loadList() {
    const my = ++S.lseq, tb = $('sgmLstTbl'), cnt = $('sgmDcount');
    cnt.textContent = 'Loading…'; tb.innerHTML = '<tbody><tr><td>Loading…</td></tr></tbody>';
    try {
      const d = await rpc('seg_list', { p_spec: fullSpec(), p_branch: S.listBr, p_lim: 100 });
      if (my !== S.lseq) return;
      S.list = d.rows || [];
      cnt.textContent = 'Showing ' + n0(S.list.length) + ' of ' + n0(d.total);
      if (!S.TL) {
        S.TL = TRSheet.table({
          id: 'sgmLst', el: '#sgmLstTbl', rows: () => S.list || [],
          cols: [
            { k: 'name', l: 'Client', t: 'txt', raw: r => r.name, disp: r => r.name, cell: r => `<a class="dr-cb" href="/?view=clientbook&amp;cbq=${encodeURIComponent(r.phone || r.name)}" target="trsClientBook" rel="noopener">${esc(r.name)}</a>` },
            { k: 'phone', l: 'Phone', t: 'txt', raw: r => r.phone || '', disp: r => r.phone || '', cell: r => esc(r.phone || '') },
            { k: 'branch', l: 'Messaged from', t: 'txt', raw: r => brName(r.branch), disp: r => brName(r.branch), cell: r => esc(brName(r.branch)) },
            { k: 'group', l: 'Group', t: 'txt', raw: r => SEGNAME[r.group] || r.group, disp: r => SEGNAME[r.group] || r.group, cell: r => esc(SEGNAME[r.group] || r.group) },
            { k: 'last', l: 'Last visit', t: 'date', raw: r => r.last || '', disp: r => fd(r.last) || 'No visit', cell: r => esc(fd(r.last) || 'No visit') },
            { k: 'spend', l: 'Spent (AED)', sub: 'in the window', t: 'num', raw: r => +r.spend || 0, disp: r => n0(r.spend), cell: r => n0(r.spend) },
            { k: 'fam', l: 'Services', t: 'txt', raw: r => (r.fam || []).join(', '), disp: r => (r.fam || []).join(', '), cell: r => esc((r.fam || []).join(', ')) }
          ]
        });
      }
      S.TL.draw();
    } catch (e) {
      if (my !== S.lseq) return;
      cnt.textContent = '';
      tb.innerHTML = `<tbody><tr><td>${esc(e.denied ? 'The client list is for Level 5 only.' : 'The list could not be read. ' + (e.message || ''))}</td></tr></tbody>`;
    }
  }

  // ── SMALL ACTIONS ────────────────────────────────────────────────────────────────────
  function toast(m) { const t = $('sgmToast'); if (!t) return; t.textContent = m; t.classList.add('on'); clearTimeout(TT); TT = setTimeout(() => t.classList.remove('on'), 3200); }
  function copyLink() {
    clearTimeout(UT);
    const u = new URL(location.href), on = {};
    P.forEach(p => { if (S.on[p.id]) on[p.id] = S.val[p.id]; });
    u.searchParams.set('view', 'segmentation'); u.searchParams.set('sg', linkState(on));
    const text = u.href;
    const done = () => toast('Link copied. It opens the same switches.');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => toast('Could not copy. Copy the address from the browser bar.'));
    else toast('Could not copy. Copy the address from the browser bar.');
  }
  function clearAll() { P.forEach(p => { S.on[p.id] = false; S.val[p.id] = clone(p.def); }); S.never = 'in'; S.booked = true; paintBuilder(); paintStd(); schedule(); loadOver(); }
  function setOn(id, on) {
    S.on[id] = on; const row = $('sgmrow-' + id), pc = $('sgmpc-' + id), p = PBY[id];
    if (row) { row.classList.toggle('on', on); const st = row.querySelector('.sgm-st'); if (st) st.textContent = on ? 'On' : 'Off'; }
    if (pc) { pc.hidden = !on; const e = $('sgmerr-' + id); if (e) e.textContent = on ? perr(p, S.val[id]) : ''; }
    const g = $('sgmBuilder').querySelector(`[data-fold="${CSS_ESC(p.g)}"] .c`);
    if (g) { const n = P.filter(x => x.g === p.g && S.on[x.id]).length; g.textContent = n ? n + ' on' : 'All off'; g.classList.toggle('hot', !!n); }
  }
  const CSS_ESC = s => String(s).replace(/"/g, '\\"');
  function buildFrom(name) {
    P.forEach(p => { S.on[p.id] = false; S.val[p.id] = clone(p.def); });
    S.on.segment = true; S.val.segment = [name];
    paintBuilder(); schedule();
    const el = $('sgm-2'); if (el && typeof lgJump === 'function') lgJump(null, 'sgm-2'); else if (el) el.scrollIntoView({ behavior: 'smooth' });
  }
  function applyPreset(i) {
    const x = PRESETS[i]; if (!x) return;
    P.forEach(p => { S.on[p.id] = false; S.val[p.id] = clone(p.def); });
    Object.entries(x[1]).forEach(([id, v]) => { S.on[id] = true; S.val[id] = clone(v); });
    paintBuilder(); schedule();
  }

  // ── EVENTS ───────────────────────────────────────────────────────────────────────────
  function wire(root) {
    // The segment bar: the shared bar card (js/bar-hover.js) says which segment the pointer is on, above the bar, so the legend stays readable. No native title tooltip.
    const barTip = e => { const i = e.target.closest && e.target.closest('.sgm-bar1 i[data-t]'); if (i) i.parentElement.setAttribute('data-tip', i.getAttribute('data-t')); };
    ['mouseover', 'mousemove', 'click'].forEach(ev => root.addEventListener(ev, barTip));
    root.addEventListener('click', e => {
      const t = e.target, q = s => t.closest && t.closest(s);
      let b;
      if ((b = q('[data-groups]'))) { const g = $('sgmGroups'); S.showGroups = g.hidden; g.hidden = !S.showGroups; b.setAttribute('aria-expanded', S.showGroups); b.textContent = (S.showGroups ? 'Hide' : 'Show') + ' filters'; return; }
      if ((b = q('[data-later]'))) { S.showLater = !S.showLater; b.setAttribute('aria-expanded', S.showLater); b.textContent = (S.showLater ? 'Hide' : 'Show') + ' switches that are not live yet (' + LATER.length + ')'; b.nextElementSibling.hidden = !S.showLater; return; }
      if ((b = q('[data-fold]'))) { const k = b.dataset.fold; S.open[k] = !S.open[k]; b.setAttribute('aria-expanded', S.open[k]); const body = b.nextElementSibling; if (body) body.hidden = !S.open[k]; return; }
      if ((b = q('[data-mc]'))) { const id = b.dataset.mc, v = b.dataset.v, a = S.val[id], i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); b.setAttribute('aria-pressed', i < 0); const er = $('sgmerr-' + id); if (er) er.textContent = perr(PBY[id], a); schedule(); return; }
      if ((b = q('[data-sc]'))) { const id = b.dataset.sc; S.val[id] = b.dataset.v; b.parentNode.querySelectorAll('[data-sc]').forEach(x => x.setAttribute('aria-pressed', x === b)); schedule(); return; }
      if ((b = q('[data-fm]'))) { S.val.family.mode = b.dataset.fm; b.parentNode.querySelectorAll('[data-fm]').forEach(x => x.setAttribute('aria-pressed', x === b)); schedule(); return; }
      if ((b = q('[data-ff]'))) {
        const v = S.val.family, a = v.sel, f = b.dataset.ff, i = a.indexOf(f); if (i >= 0) a.splice(i, 1); else a.push(f);
        const have = (S.ov && S.ov.cats) || []; v.cats = (v.cats || []).filter(c => have.some(h => h.c === c && a.includes(h.f)));   // a category leaves with its family
        paintBuilder(); schedule(); return; }
      if ((b = q('[data-fc]'))) { const a = S.val.family.cats || (S.val.family.cats = []), c = b.dataset.fc, i = a.indexOf(c); if (i >= 0) a.splice(i, 1); else a.push(c); b.setAttribute('aria-pressed', i < 0); schedule(); return; }
      if ((b = q('[data-rf]'))) { const a = S.val.recent.sel, f = b.dataset.rf, i = a.indexOf(f); if (i >= 0) a.splice(i, 1); else a.push(f); b.setAttribute('aria-pressed', i < 0); const er = $('sgmerr-recent'); if (er) er.textContent = perr(PBY.recent, S.val.recent); schedule(); return; }
      if ((b = q('[data-seg]'))) { buildFrom(b.dataset.seg); return; }
      if ((b = q('[data-preset]'))) { applyPreset(+b.dataset.preset); return; }
      if ((b = q('[data-tab]'))) { S.tab = b.dataset.tab; paintWho(); return; }
      if ((b = q('[data-bk]'))) { S.booked = b.dataset.bk === '1'; paintStd(); schedule(); loadOver(); return; }
      if ((b = q('[data-nv]'))) { S.never = b.dataset.nv; paintStd(); schedule(); loadOver(); return; }
      if ((b = q('[data-list]'))) { openList(b.dataset.list); return; }
      if (q('[data-clear]')) { clearAll(); return; }
      if (q('[data-copylink]')) { copyLink(); return; }
      if (q('[data-csv]')) { exportCsv(); return; }
      if (q('[data-retry]')) { loadOver(); loadRun(); return; }
      if (q('#sgmBrClear')) { if (S.T) { S.T.clear(); S.T.draw(); } return; }
      if (q('[data-dclose]')) { const d = $('sgmDlg'); if (d && d.close) d.close(); return; }
    });
    root.addEventListener('change', e => {
      const t = e.target;
      if (t.matches && t.matches('[data-sw]')) { setOn(t.dataset.sw, t.checked); schedule(); return; }
      if (t.id === 'sgmDbr') { S.listBr = t.value; loadList(); return; }
    });
    root.addEventListener('input', e => {
      const t = e.target; if (!t.matches || !t.matches('[data-in]')) return;
      const id = t.dataset.in, p = PBY[id], k = t.dataset.k, x = t.value === '' ? NaN : +t.value;
      if (k === 'n') S.val[id] = x; else if (k === 's') S.val[id] = t.value; else if (k === 'd') S.val[id].days = x; else S.val[id][+k] = x;
      const er = $('sgmerr-' + id), v = S.val[id], m = perr(p, v);
      if (er) er.textContent = m;
      root.querySelectorAll(`[data-in="${id}"]`).forEach(i => i.setAttribute('aria-invalid', m ? 'true' : 'false'));
      schedule();
    });
  }

  // ── THE WINDOW, in the pinned header (index.html #sgmWinBox) ──────────────────────────
  function paintWin() {
    const w = $('sgmWin'); if (w) w.value = String(S.win);
    const box = $('sgmWinDates'); if (!box) return;
    if (S.win !== 'custom') box.hidden = true;
    const f = $('sgmFrom'), t = $('sgmTo'); if (f && S.from) f.value = S.from; if (t && S.to) t.value = S.to;
    const ed = w && w.querySelector('[value="dates"]'); if (ed) ed.hidden = ed.disabled = S.win !== 'custom';
  }
  function wireWin() {
    const w = $('sgmWin'), box = $('sgmWinDates'); if (!w || !box) return;
    const reload = () => { paintWin(); paintBuilder(); paintHow(); loadOver(); schedule(); };
    w.addEventListener('change', () => {
      if (w.value === 'dates') { w.value = 'custom'; box.hidden = false; return; }
      if (w.value === 'custom') { if (!S.from) { S.from = isoDay(90); S.to = isoDay(0); } S.win = 'custom'; reload(); box.hidden = false; return; }
      S.win = w.value === '6w' ? '6w' : +w.value; reload();
    });
    $('sgmWinApply').addEventListener('click', () => {
      const f = $('sgmFrom').value, t = $('sgmTo').value;
      if (!isDay(f) || !isDay(t) || f > t) { toast('Pick a From date on or before the To date.'); return; }
      S.from = f; S.to = t; box.hidden = true; reload();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') box.hidden = true; });
  }

  function watchBar() {
    const fb = $('sgmFbar'), sec = $('sgm-2'); if (!fb || !sec || !('IntersectionObserver' in window)) return;
    new IntersectionObserver(es => { fb.classList.toggle('on', es[0].isIntersecting); }, { rootMargin: '0px 0px -30% 0px' }).observe(sec);
  }

  // ── ENTRY (called by showView) ───────────────────────────────────────────────────────
  window.renderSegmentation = function () {
    const host = $('segmentationContent'); if (!host) return;
    if (!S.built) {
      S.built = true; readUrl();
      host.innerHTML = shell();
      wire(host);
      paintBuilder(); paintStd(); paintHow(); watchBar();
      wireWin(); paintWin();
      loadOver(); loadRun();
      return;
    }
    if (Date.now() - S.loadedAt > 5 * 60 * 1000) { loadOver(); loadRun(); }
  };
})();
