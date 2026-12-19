// Campaigns Directory (Kate, 26 Nov 2026): the table of contents of every campaign page, in four lists: Blasts, Packages, Courses and Offers (Kate: "ilagay mo na lahat diyan",
// split "one blasts, two packages, three courses"; Offers holds Active Deals and Discounts and Vouchers, which are none of those three). One row per campaign with a link to its page.
// REVAMP (Kate, 17 Dec 2026, approved mockup docs/mockups/campaigns-directory.html in the cowork repo): a "Right now" section (what runs today and what starts next, with counts), a Search box
// over every list, a Month dropdown (All months or one month: a campaign is in a month when its days touch it; it filters every list, the tiles and Right now; added 17 Dec 2026 on Kate's ask, not in the first mockup), Status (Live, Upcoming, Finished, Parked, worked out from the dates in Dubai time), Kind, a Description column that can be hidden, and three figures per campaign: Overall clients,
// Overall visits and Overall sales (AED). Newest first. "Who sees it" is gone (a row is still left out for a reader who may not open that page). Parked pages show only when "Show parked" is ticked.
// FIGURES: the three figures are read from the same function the campaign page itself uses, so the number here is the number there. Today that is dec_blast_live(blast) for the six December blasts
// (PKD_FIG): Overall clients = clients who paid at the till after the blast reached her (a client already booked ahead counts for nothing), Overall sales = what they spent. Counts only, no client rows.
// That function has no visit count, so Overall visits reads "Not read yet" until it has one, and every campaign with no function in PKD_FIG reads a dash. A reader the function refuses (Levels 3 and 5 only) sees a dash.
// Packages carry figures too: when a group launched, when it last sold, packages sold, sales, AED and clients, read with each group's own function in summary mode (pk_keratin(true),
// pk_pamper_2025(true), pk_back_to_school(true), pk_hair_colour(true), pk_ads499(true), pk_dubai_deals(true)): totals only, Level 2 and above, no client rows, nothing new in the
// database. A row is listed only when its page is on the dashboard (pages.js) and the reader may open it (trsPageOpen), so a Level 2 reader does not see the Level 3 blast pages. Nothing is added across
// groups or campaigns (two can share an offer, one client can be in several campaigns), so there is no grand total. A price test is never inside a total: it sits beside it as "+N by price".
// Lifetime figures, so the masthead's Branch and Period are not used. Every table has the Google Sheets heading menus (TRSheet), the first column frozen and, on a phone, one card per row.
// Self-contained: it needs sb, TRS_LEVEL, TRS_EXTRA, TRS_PAGES, trsPageOpen, TRSD (drill.js), TRSheet (sheet-table.js), trsPlain(), showView(), lgJump(), spy().
const PKD_GROUPS = [
  { id: 'pkpamper', name: 'Pamper Packages 2025', cat: 'PACKAGES (April 2025 post)', fn: 'pk_pamper_2025' },
  { id: 'pkkeratin', name: 'Keratin Packages', cat: '1TREATMENT - KERATIN', fn: 'pk_keratin' },
  { id: 'pkschool', name: 'Back to School Offer', cat: 'PACKAGES (Back to School)', fn: 'pk_back_to_school' },
  { id: 'pkhaircolour', name: 'Hair Colour Packages', cat: '1HAIR COLOR', fn: 'pk_hair_colour' },
  { id: 'pkads499', name: 'ADS 499 Packages', cat: 'ADS - PACKAGE', fn: 'pk_ads499' },
  { id: 'pkdubai', name: 'Dubai Daily Deals', cat: 'DUBAI DEALS', fn: 'pk_dubai_deals' }
];
// The campaign pages whose figures are read here: page id -> the blast id dec_blast_live() takes (the same ids as the DBID map on each December page).
const PKD_FIG = { decsmoothing: 'dec-smoothing', decblowdry: 'dec-blowdry', declapsed: 'dec-lapsed', declost: 'dec-lost', dec499: 'dec-499', decgifting: 'dec-gifting' };
// Kate, 18 Dec 2026: "everything for December should be under Database Blasts, December". In the Message blasts list the parent page is decblasts and these are its children: they sit directly under it,
// indented, newest first, while the list is in its default order (Ran, newest first). Sorting by another column puts them in that order, like any other row.
const PKD_DEC_PARENT = 'decblasts';
const PKD_DEC_KIDS = ['decsending', 'decsmoothing', 'decblowdry', 'declapsed', 'declost', 'dec499', 'decgifting', 'deccheatsheet', 'decnewsletter', 'giftsell', 'gifttracker'];
const pkdSortKey = r => r.view === PKD_DEC_PARENT ? '2026-12-31~z' : PKD_DEC_KIDS.includes(r.view) ? '2026-12-31~' + r.start : r.start;
// The other three lists. ran = what a person reads; start and end (ISO days, end null = no end day) make the Status; kind says what the page is.
// A new campaign page is one more line here, with the page's id from pages.js.
const PKD_LISTS = [
  { id: 'pd-blasts', tbl: 'pdb', title: 'Message blasts', rail: 'Message blasts', what: 'The WhatsApp and email pushes to clients, plus the team guide and till tools that go with them. Newest first.', park: true, rows: [
    { view: 'decblowdry', kind: 'Blast', name: 'Database Blasts, December: Blow-dry package', what: 'The AED 2,500 three-month blow-dry package: message as it looks on the phone, buttons, who gets it, what is left to do and the live results.', ran: '16 Dec 2026, 1 PM and 5 PM; wave 3 on 17 Dec 2026, 11 AM', start: '2026-12-16', end: '2026-12-17' },
    { view: 'declapsed', kind: 'Blast', name: 'Database Blasts, December: Lapse 999', what: 'Lapsed clients with colour history, AED 999: the message, tiers A1 and A2, buttons, set-up checks and the live results.', ran: '17 Dec 2026, 11 AM, 2 PM and 4 PM', start: '2026-12-17', end: '2026-12-17' },
    { view: 'decgifting', kind: 'Blast', name: 'Database Blasts, December: Gift giving', what: 'The six gift ideas to the 6 month list: message, buttons, friend referrals, set-up checks and the live results.', ran: '18 Dec and 20 Dec 2026, 11 AM each', start: '2026-12-18', end: '2026-12-20' },
    { view: 'decsmoothing', kind: 'Blast', name: 'Database Blasts, December: Smoothing', what: 'The December smoothing WhatsApp blast: 20% off until 24 Dec 2026, the message as it looks on the phone, the three button replies, and what is left to do before it goes.', ran: 'From 11 Dec 2026', start: '2026-12-11', end: '2026-12-24' },
    { view: 'decsending', kind: 'Overview', name: 'Database Blasts, December: Sending and delivery', what: 'Getting the December blasts out: the sender and failure gate, the week and queue forecast, who gets what, what arrived and why not, and the WhatsApp bill estimate.', ran: '11 to 24 Dec 2026', start: '2026-12-10', end: '2026-12-24' },
    { view: 'decblasts', kind: 'Overview', name: 'Database Blasts, December', what: 'What the December blasts earned: clients paid, what they spent, what each blast cost and the return, blast by blast and salon by salon. Sending and delivery are on their own page.', ran: '11 to 24 Dec 2026', start: '2026-12-10', end: '2026-12-24' },
    { view: 'deccheatsheet', kind: 'Team guide', name: 'December Offers Cheat Sheet (Call Centre and Reception)', what: 'The team’s quick guide to the December offers: which offer she is answering, what to say, and the links. Private, for the team only.', ran: '15 to 24 Dec 2026', start: '2026-12-15', end: '2026-12-24' },
    { view: 'giftsell', kind: 'Tool', name: 'Sell a gift', what: 'The December gift till: pick the gift, take the giver and receiver, save it, then copy the card and the WhatsApp message to send.', ran: 'From 14 Dec 2026', start: '2026-12-14', end: null },
    { view: 'gifttracker', kind: 'Tool', name: 'Gift tracker', what: 'Every gift saved on Sell a gift, from sold to sent to redeemed, with what is still to send and what expires soon.', ran: 'From 14 Dec 2026', start: '2026-12-14', end: null },
    { view: 'declost', kind: 'Blast', name: 'Database Blasts, December: Lost 999', what: 'Lost clients with no colour in 24 months, AED 999: the message, tier B, buttons, set-up checks and the live results.', ran: '15 Dec 2026, 2 PM and 4 PM', start: '2026-12-15', end: '2026-12-15' },
    { view: 'decnewsletter', kind: 'Email', name: 'Newsletter, December 2026', what: 'The December email sent from OneSignal in stages: who got it, what each message did, and every button in it. A snapshot read on 10 Dec 2026.', ran: '9 to 10 Dec 2026', start: '2026-12-09', end: '2026-12-10' },
    { view: 'novblasts', kind: 'Blast', name: 'Database Blasts, November 2026', what: 'The November database blasts to the client list, by segment and send day.', ran: 'November 2026', start: '2026-11-01', end: '2026-11-30' },
    { view: 'lostlists', kind: 'Blast', name: 'Lost Client Blasts, October 2026', what: 'The lapsed-client outreach: the lists, the waves, the templates and the results.', ran: 'October 2026', start: '2026-10-01', end: '2026-10-31' },
    { view: 'wvperf', kind: 'Performance', name: 'Wellness Voucher Performance', what: 'Redemptions and credit against the campaign target. Its Message and Email Blasts page, every blast with its wave and results, sits inside it.', ran: '2026, closes 31 Dec 2026', start: '2026-01-01', end: '2026-12-31' },
    { view: 'dec499', kind: 'Blast', name: 'Database Blasts, December: 499 Mix and Match', what: 'The AED 499 Mix and Match beauty package, launched from each salon’s own WhatsApp (not sent from the site): Abu Dhabi and Dubai artwork, buttons, who it is for and the live results.', ran: 'From 17 Dec 2026, each salon’s WhatsApp', start: '2026-12-17', end: null },
    { view: 'hairrhythm', parked: true, kind: 'Blast', name: 'The Hair Rhythm (Junior Campaign)', what: 'The junior campaign’s nine always-on WhatsApp messages as they look on the phone, who gets each one, Coach Emma’s review and Kate’s list before sending.', ran: '7 Dec 2026 to 15 Feb 2027', start: '2026-12-07', end: '2027-02-15' }] },
  { id: 'pd-packages', tbl: 'pdtab', title: 'Packages', rail: 'Packages', packages: true },
  { id: 'pd-courses', tbl: 'pdc', title: 'Courses', rail: 'Courses', items: 'courses', drop: ['coursesperf', 'glowclub'], pages: [['coursesperf', 'Courses Performance'], ['glowclub', 'Glow Club Performance']], what: 'Courses are sold once and used over several visits: Glow Club, and every course on the Phorest Courses list.', rows: [
    { view: 'coursesperf', kind: 'Performance', name: 'Courses Performance', what: 'Every prepaid course sold at the till and the sessions used, with Glow Club kept apart.', ran: '2026', start: '2026-01-01', end: null },
    { view: 'glowclub', kind: 'Performance', name: 'Glow Club Performance', what: 'The membership course: Silver, Gold and Platinum members, renewals and perks used.', ran: '2025', start: '2025-01-01', end: null }] },
  { id: 'pd-offers', tbl: 'pdo', title: 'Offers', rail: 'Offers', items: 'offers', drop: ['dealsperf'], pages: [['dealsperf', 'Active Deals Performance']], what: 'The deals and discount codes that are neither a blast, a package nor a course.', rows: [
    { view: 'dealsperf', kind: 'Performance', name: 'Active Deals Performance', what: 'The 2026 brochure deals: what each offer sold, per branch.', ran: '2026', start: '2026-01-01', end: '2026-12-31' },
    { view: 'discountsvouchers', kind: 'Performance', name: 'Discounts and Vouchers', what: 'Phorest’s Discounts and Client Vouchers lists, archived ones included, with balances and what is outstanding.', ran: '2026', start: '2026-01-01', end: null }] }
];
let pkdRows = [], pkdFailed = [], pkdAt = '', pkdBusy = false, pkdTs = {}, pkdVis = [], pkdFig = {}, pkdItems = {};
let pkdDecOpen = true;   // the December pages under Database Blasts, December are shown (the small arrow on that row hides them)
let pkdQ = '', pkdPark = false, pkdDesc = true, pkdMonth = 'all';   // search words, "Show parked" ticked, Description column on, Month picked (all or 2026-12)

const pkdEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pkdN = v => Math.round(Number(v) || 0).toLocaleString('en-GB');
const pkdSum = (l, k) => l.reduce((a, r) => a + (Number(r[k]) || 0), 0);
const pkdArr = a => (Array.isArray(a) ? a : []).reduce((x, y) => x + (Number(y) || 0), 0);
const pkdOk = () => typeof TRS_LEVEL !== 'undefined' && TRS_LEVEL >= 2;
const pkdDay = iso => { try { return iso ? new Date(String(iso).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '–'; } catch (e) { return iso || '–'; } };
const pkdWhen = iso => { try { return new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).replace(' at ', ', '); } catch (e) { return ''; } };
const pkdPl = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const pkdToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });   // today in Dubai, as 2026-12-17
const pkdDays = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
// Status from the dates: Parked is set by hand; Live from its first day to its last (no end day stays Live); Upcoming before; Finished after.
const pkdStat = (r, today) => r.parked ? 'Parked' : (r.start > today ? 'Upcoming' : (r.end && r.end < today ? 'Finished' : 'Live'));
// A page is listed when it is on the dashboard and this reader may open it.
const pkdPage = id => typeof TRS_PAGES !== 'undefined' ? TRS_PAGES.find(p => p.id === id) : null;
const pkdCan = id => { const p = pkdPage(id); if (!p) return false; return typeof trsPageOpen === 'function' ? !!trsPageOpen(id, TRS_LEVEL, typeof TRS_EXTRA !== 'undefined' ? TRS_EXTRA : []) : TRS_LEVEL >= (p.min || 1); };
// The page of a campaign: a link that opens it inside the dashboard (a click with a modifier key opens it in a new tab as a link should).
const pkdGo = (id, txt, cls, tip) => `<a class="${cls || 'pd-link'}" href="/?view=${id}"${tip ? ` title="${pkdEsc(tip)}"` : ''} onclick="if(trsPlain(event)){event.preventDefault();if(typeof TRSD!=='undefined')TRSD.close();showView('${id}', null)}">${txt}</a>`;
const pkdOpen = (g, txt, n) => n && typeof TRSD !== 'undefined' ? TRSD.num(txt, pkdSpec(g)) : `<span class="ad-zero">${txt}</span>`;

// Status and kind icons: inline SVG in the pill's own colour (a text symbol can turn into a coloured emoji on a phone). A word always goes with the icon.
const PKD_SVG = p => `<svg class="pd-ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">${p}</svg>`;
const PKD_IC = {
  Live: PKD_SVG('<circle cx="8" cy="8" r="4" fill="currentColor"/>'),
  Upcoming: PKD_SVG('<circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 2.4a5.6 5.6 0 0 1 0 11.2z" fill="currentColor"/>'),
  Finished: PKD_SVG('<path d="M3 8.6l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'),
  Parked: PKD_SVG('<rect x="4" y="3.5" width="2.8" height="9" rx="1" fill="currentColor"/><rect x="9.2" y="3.5" width="2.8" height="9" rx="1" fill="currentColor"/>'),
  warn: PKD_SVG('<rect x="6.9" y="2.4" width="2.2" height="7.2" rx="1.1" fill="currentColor"/><circle cx="8" cy="12.6" r="1.3" fill="currentColor"/>'),
  ok: PKD_SVG('<path d="M3 8.6l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>')
};
const pkdPill = s => `<span class="pd-pill ${{ Live: 'live', Upcoming: 'soon', Finished: 'done', Parked: 'park' }[s]}">${PKD_IC[s]}${s}</span>`;

// One group from its summary: counted packages make the totals; a price test and a package with no sale stay apart.
function pkdPrep(meta, d) {
  const pk = (d.packages || []).map(p => ({ k: p.k, n: p.n, pl: p.pl || '', cnt: p.cnt !== false, sales: Number(p.sales) || 0, aed: Number(p.aed) || 0, clients: p.clients == null ? null : Number(p.clients), first: p.first || '', last: p.last || '' }));
  const c = pk.filter(p => p.cnt), pt = pk.filter(p => !p.cnt && p.sales > 0), pkSales = pkdSum(c, 'sales');
  const g = Object.assign({}, meta, { pk, n: pk.length, withSale: c.filter(p => p.sales > 0).length, pkSales, sales: d.sales != null ? Number(d.sales) : pkSales, aed: pkdSum(c, 'aed'),
    clients: d.clients == null ? null : Number(d.clients), pt, ptS: pkdSum(pt, 'sales'), ptA: pkdSum(pt, 'aed'),
    first: c.filter(p => p.first).map(p => p.first).sort()[0] || '', last: c.filter(p => p.last).map(p => p.last).sort().slice(-1)[0] || '' });
  g.match = pt.length ? 'Exact, price test apart' : 'Exact';
  return g;
}

// The three figures of the December blasts, each from the function its own page uses. A refused or failed read is marked, not guessed.
async function pkdReadFigs() {
  const ids = Object.keys(PKD_FIG).filter(v => pkdCan(v));
  const res = await Promise.allSettled(ids.map(v => sb.rpc('dec_blast_live', { p_blast: PKD_FIG[v] })));
  const out = {};
  res.forEach((r, i) => {
    const d = r.status === 'fulfilled' && !r.value.error ? r.value.data : null;
    // first and last are the blast's own first_send and last_send (what the sender actually did), used for the Ran column.
    out[ids[i]] = d && Array.isArray(d.paid) ? { c: pkdArr(d.paid), s: Math.round(pkdArr(d.rev)), first: d.first_send || '', last: d.last_send || '' } : { err: true };
    if (!d) console.error('dec_blast_live', PKD_FIG[ids[i]], r.reason || (r.value && r.value.error));
  });
  return out;
}

// Courses and Offers, one row each (Kate, 17 Dec 2026: "isang row bawat course at offer"). They come from the two pages' own reports, courses_performance() and active_deals_performance(), the same
// functions and the same lists of names as Courses Performance and Active Deals Performance (CP_CR in js/courses-perf.js, AD_OFFERS in js/active-deals.js, loaded with this page). Lifetime figures:
// a course's sales are the AED paid for it, its sessions used are the visits that used it; an offer's sales are the AED paid for it. Neither report has client ids, so Overall clients is a dash.
// A course or deal the till sells under a NEW name does not appear until that name is added to the two lists in those pages' SQL and JS. If those lists did not load, the two page rows show instead.
const pkdIso = d => String(d || '').slice(0, 10);
function pkdCourseRows(d) {
  if (typeof CP_CR === 'undefined' || !d || !Array.isArray(d.sales)) return null;
  const nc = typeof CP_NC === 'undefined' ? 24 : CP_NC, out = [];
  CP_CR.forEach((c, ci) => {
    const s = d.sales.filter(r => +r[0] === ci), buys = s.filter(r => !+r[5]), sess = (d.sess || []).filter(r => +r[0] === ci).length;
    const days = buys.map(r => pkdIso(r[2])).sort(), first = days[0] || '', last = days[days.length - 1] || '', aed = Math.round(s.reduce((a, r) => a + (+r[4] || 0), 0));
    const open = c.g === 'list' || c.g === 'mem' || c.g === 'new';
    if (!open && !buys.length) return;   // an old name never sold: nothing to list
    out.push({ view: ci >= nc && ci <= nc + 2 ? 'glowclub' : 'coursesperf', item: true, kind: 'Course', name: c.n,
      what: 'Phorest: ' + c.st + (c.p ? ' · AED ' + pkdN(c.p) : '') + (c.pk ? ' · ' + c.pk + ' sessions' : '') + ' · ' + pkdPl(buys.length, 'sale') + ', ' + pkdPl(sess, 'session') + ' used',
      ran: first ? pkdDay(first) + (last !== first ? ' to ' + pkdDay(last) : '') : 'Not sold yet', start: first, end: open ? null : last,
      fig: { c: null, v: sess, s: aed, why: { c: 'The till report has no client ids, so clients are not counted', v: '', s: '' }, tip: { v: 'Sessions used: visits that used this course', s: 'AED paid for this course (refunds taken off)' } } });
  });
  return out;
}
function pkdOfferRows(d) {
  if (typeof AD_OFFERS === 'undefined' || !d || !Array.isArray(d.rows)) return null;
  return AD_OFFERS.map(o => {
    const s = d.rows.filter(r => r[0] === o.k), sold = s.reduce((a, r) => a + (+r[3] || 0), 0), aed = Math.round(s.reduce((a, r) => a + (+r[4] || 0), 0)), days = s.filter(r => +r[3] > 0).map(r => pkdIso(r[2])).sort();
    const first = days[0] || '', last = days[days.length - 1] || '';
    return { view: 'dealsperf', item: true, kind: 'Offer', name: o.n,
      what: 'Brochure deal · ' + (o.pl || 'AED ' + o.p) + ' · ' + o.cat + ' · ' + pkdPl(sold, 'sale') + (o.c === 'warn' ? ' · counted by price (a price test, not a till name)' : ''),
      ran: first ? pkdDay(first) + (last !== first ? ' to ' + pkdDay(last) : '') : 'Not sold yet', start: first, end: null,
      fig: { c: null, v: null, s: aed, why: { c: 'The till report has no client ids, so clients are not counted', v: 'Not counted: an offer has no visit count', s: '' }, tip: { s: 'AED paid for this offer' + (o.c === 'warn' ? ' (a price test, counted by price: not exact)' : '') } } };
  });
}
async function pkdReadItems() {
  const out = {};
  const [cr, ad] = await Promise.allSettled([pkdCan('coursesperf') ? sb.rpc('courses_performance') : Promise.resolve(null), pkdCan('dealsperf') ? sb.rpc('active_deals_performance') : Promise.resolve(null)]);
  const ok = r => r.status === 'fulfilled' && r.value && !r.value.error ? r.value.data : null;
  out['pd-courses'] = pkdCourseRows(ok(cr)); out['pd-offers'] = pkdOfferRows(ok(ad));
  [cr, ad].forEach(r => { if (r.status !== 'fulfilled' || (r.value && r.value.error)) console.error('courses/offers report', r.reason || (r.value && r.value.error)); });
  return out;
}

async function renderCampaignsDirectory(force) {
  const el = document.getElementById('pkDirContent');
  if (!el || !pkdOk()) return;
  if (pkdRows.length && !force) { pkdPaint(); return; }
  if (pkdBusy) return;
  pkdBusy = true;
  el.innerHTML = '<div class="ad-state">Reading the till…</div>';
  // A package group is listed once its page is on the dashboard and the reader may open it, so the Directory never points at a page that is not there.
  const live = PKD_GROUPS.filter(m => pkdCan(m.id));
  const [res, figs, items] = await Promise.all([Promise.allSettled(live.map(m => sb.rpc(m.fn, { p_summary: true }))), pkdReadFigs().catch(e => { console.error(e); return {}; }), pkdReadItems().catch(e => { console.error(e); return {}; })]);
  const rows = [], bad = []; let at = '';
  res.forEach((r, i) => {
    const d = r.status === 'fulfilled' && !r.value.error ? r.value.data : null;
    if (d && Array.isArray(d.packages)) { rows.push(pkdPrep(live[i], d)); if (d.at && d.at > at) at = d.at; } else { bad.push(live[i].name); console.error(live[i].fn, r.reason || (r.value && r.value.error)); }
  });
  pkdRows = rows; pkdFailed = bad; pkdAt = at || new Date().toISOString(); pkdFig = figs; pkdItems = items; pkdBusy = false;
  pkdPaint();
}

// The window a figure opens: the packages of that group. The sales behind a package are on the group's own page, one tap on.
function pkdSpec(g) {
  return { title: g.name, tip: 'See the packages', cur: 'AED', views: [{ id: 'packages', label: 'Packages', load: async () => {
    const c = g.pk.filter(p => p.cnt);
    const tag = p => p.sales ? (p.cnt ? '<span class="ad-tag ok">Exact</span>' : '<span class="ad-tag warn">Price test</span>') : '<span class="ad-tag">No sale</span>';
    const zero = '<span class="ad-zero">0</span>';
    return {
      sub: g.cat + ' · ' + pkdPl(g.n, 'package') + ' · ' + pkdPl(g.sales, 'sale') + ' · AED ' + pkdN(g.aed) + (g.clients == null ? '' : ' · ' + pkdPl(g.clients, 'client')),
      note: 'This is the last step here: the sales behind a package, line by line, are on the page for ' + g.name + ' (tap a number to open it). '
        + (g.pkSales !== g.sales ? 'One sale holds two packages, so the packages add to ' + pkdN(g.pkSales) + ' and the sales are ' + pkdN(g.sales) + '. ' : '')
        + (g.pt.length ? 'The price test (' + pkdPl(g.ptS, 'sale') + ', AED ' + pkdN(g.ptA) + ') is not in the total. ' : ''),
      cols: [{ k: 'n', l: 'Package' }, { k: 'pl', l: 'Price' }, { k: 'ct', l: 'Match', t: 'html' }, { k: 'f', l: 'First sold', t: 'date' }, { k: 'l', l: 'Last sold', t: 'date' },
        { k: 's', l: 'Sales', t: 'html' }, { k: 'a', l: 'AED', t: 'html' }, { k: 'c', l: 'Clients', t: 'html' }],
      rows: g.pk.map(p => ({ n: p.n, pl: p.pl || '–', ct: tag(p), f: p.first || '', l: p.last || '', s: p.sales ? pkdGo(g.id, pkdN(p.sales)) : zero, a: p.sales ? pkdGo(g.id, pkdN(p.aed)) : zero,
        c: p.clients == null ? '–' : (p.sales ? pkdGo(g.id, pkdN(p.clients)) : zero) })),
      foot: { n: 'Total: ' + c.length + ' counted' + (g.pk.length > c.length ? ' (the rest left out)' : ''), s: pkdN(g.pkSales), a: pkdN(g.aed) } };
  } }] };
}

// The rows of a list as the reader sees them now: Month, the Search words and the "Show parked" tick apply on top of what the reader may open.
// Month (Kate, 17 Dec 2026: "per month campaign"): a campaign is in a month when its days touch it. Blasts, courses and offers use their start and end day (no end day = still running, so every month up to this one);
// a package group uses its launch day to its last sale. A group with no sale yet has no month, so it shows under All months only.
const pkdSpan = r => { const s = String(r.start || r.first || '').slice(0, 10); if (!s) return null; const e = String(r.end || r.last || '').slice(0, 10) || (r.start ? pkdToday() : s); return [s, e < s ? s : e]; };
const pkdInMonth = r => { if (pkdMonth === 'all') return true; const sp = pkdSpan(r); return !!sp && sp[0].slice(0, 7) <= pkdMonth && sp[1].slice(0, 7) >= pkdMonth; };
const pkdMonthName = m => { try { return new Date(m + '-15T12:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }); } catch (e) { return m; } };
// Every month any listed campaign touches, newest first (so the list grows by itself as campaigns are added).
function pkdMonths() {
  const set = new Set(), last = pkdToday().slice(0, 7);
  pkdVis.forEach(l => l.shown.forEach(r => { const sp = r.parked ? null : pkdSpan(r); if (!sp) return; let [y, m] = sp[0].slice(0, 7).split('-').map(Number); const end = sp[1].slice(0, 7);
    for (let i = 0; i < 120; i++) { const k = y + '-' + String(m).padStart(2, '0'); set.add(k); if (k >= end) break; if (++m > 12) { m = 1; y++; } } }));
  set.add(last); if (pkdMonth !== 'all') set.add(pkdMonth);
  return [...set].sort().reverse();
}
const pkdMatch = r => !pkdQ || pkdQ.toLowerCase().split(/\s+/).filter(Boolean).every(w => ((r.name || '') + ' ' + (r.what || '') + ' ' + (r.cat || '') + ' ' + (r.kind || '')).toLowerCase().includes(w));
// A search always shows its matches, so the December pages are only folded away when nothing is typed.
const pkdRowsOf = l => (l.packages ? pkdRows : l.shown).filter(r => (l.packages || pkdPark || !r.parked) && pkdInMonth(r) && pkdMatch(r) && !(r.kid && !pkdDecOpen && !pkdQ));
const pkdKidN = () => { const l = pkdVis.find(x => x.id === 'pd-blasts'); return l ? l.shown.filter(r => r.kid && !r.parked && pkdInMonth(r)).length : 0; };
const pkdTog = r => { const n = r.view === PKD_DEC_PARENT && !pkdQ ? pkdKidN() : 0; return n ? `<div><button type="button" class="pd-tog" data-pkd="dec" aria-expanded="${pkdDecOpen}" aria-label="Show or hide the ${n} December pages"><span class="chev" aria-hidden="true">▾</span><span>${n} December pages</span></button></div>` : ''; };

// A figure of a campaign: the number as a link to its page, a dash with the reason when it is not read. A course or offer row carries its own figures (r.fig); a campaign's come from its page's function.
const pkdFigOf = r => r.fig || pkdFig[r.view];
function pkdFigCell(r, k) {
  const f = pkdFigOf(r);
  if (f && !f.err && f[k] != null) return pkdGo(r.view, pkdN(f[k]), 'pd-link', f.tip && f.tip[k]);
  const why = r.fig ? (r.fig.why && r.fig.why[k]) || 'Not counted' : r.stat === 'Upcoming' ? 'Not started yet' : f && f.err ? 'Not available to you, or it did not load' : k === 'v' && f ? 'Not read yet: the page’s function has no visit count' : 'Not read here yet: open the page for its figures';
  return `<span class="ad-zero" title="${pkdEsc(why)}">–</span>`;
}
// Ran: for a blast that has sent, the real first and last send from its own results, in Dubai time (Kate, 18 Dec 2026: the typed times were not accurate). Before a blast has sent, the planned times typed on the row show.
const pkdDubai = (iso, withDay) => {
  const d = new Date(iso), o = { timeZone: 'Asia/Dubai' };
  const day = d.toLocaleDateString('en-GB', Object.assign({ day: 'numeric', month: 'short', year: 'numeric' }, o));
  const tm = d.toLocaleTimeString('en-GB', Object.assign({ hour: 'numeric', minute: '2-digit', hour12: true }, o)).toUpperCase();
  return withDay ? day + ', ' + tm : tm;
};
function pkdRan(r) {
  const f = r.view && pkdFig[r.view];
  if (!f || f.err || !f.first) return r.ran;
  const a = new Date(f.first), b = f.last ? new Date(f.last) : null, key = x => x.toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai' });
  const tail = r.view === 'dec499' ? ', each salon’s WhatsApp' : '';
  if (r.end == null) return 'From ' + pkdDubai(f.first, true) + tail;
  if (!b || +a === +b) return pkdDubai(f.first, true) + tail;
  return (key(a) === key(b) ? pkdDubai(f.first, true) + ' to ' + pkdDubai(f.last, false) : pkdDubai(f.first, true) + ' to ' + pkdDubai(f.last, true)) + tail;
}
// Kate, 18 Dec 2026: "by default, arranged per month". While a list is sorted by Ran (its default, newest first) a heading row opens each month: December 2026, November 2026, October 2026 and so on.
// A row belongs to the month it started in (the December pages all to December). Sort by another column and the headings step aside, like any other group heading in the shared table.
const pkdMonthGroup = { k: 'fs', key: r => String(pkdSortKey(r) || '').slice(0, 7), head: (g, r, n) => {
  // Kate, 18 Dec 2026: a month with one campaign gets no heading (it only adds clutter); the December pages count even while they are folded away.
  const all = n + (g === '2026-12' && !pkdDecOpen && !pkdQ ? pkdKidN() : 0);
  return all < 2 ? '' : `<b>${pkdEsc(pkdMonthName(g))}</b><span class="pd-gn">${all} rows</span>`;
} };
const pkdFigRaw = (r, k) => { const f = pkdFigOf(r); return f && !f.err && f[k] != null ? f[k] : -1; };
const pkdFigDisp = (r, k) => { const f = pkdFigOf(r); return f && !f.err && f[k] != null ? String(f[k]) : '–'; };

const pkdCol = (k, l, t, raw, disp, cell, x) => ({ k, l, t, raw, disp, cell, x });
function pkdMake(id, rows, cols, extra) {
  if (typeof TRSheet === 'undefined' || !document.getElementById(id)) return null;
  const old = pkdTs[id];
  // Kate, 15 Dec 2026: a list over 10 rows was cut off with no way to the rest (Lost part 2, Gifting and the gift pages sat below row 10 of Message blasts). Every table opens on 20 rows and gets the pager under it: 1 to 15 of 15, Rows, Previous, Next.
  const own = extra && extra.after;
  const T = TRSheet.table(Object.assign({ id, el: '#' + id, rows: typeof rows === 'function' ? rows : () => rows, cols, limit: 20 }, extra || {}, {
    after: (T2, rs, all) => {
      const tb = document.getElementById(id); if (!tb) return;
      let pg = document.getElementById(id + 'Pg');
      if (!pg) { pg = document.createElement('div'); pg.id = id + 'Pg'; pg.className = 'sx-pg'; tb.insertAdjacentElement('afterend', pg); }
      TRSheet.pager(pg, T2, rs, 'rows');
      if (own) own(T2, rs, all);
    } }));
  T.sort = old ? old.sort : (extra && extra.sort) || { k: 'fs', dir: -1 }; if (old) { T.f = old.f; T.more = old.more; }
  pkdTs[id] = T; T.draw(); return T;
}
function pkdTables() {
  const camp = l => [
    pkdCol('g', 'Campaign', 'txt', r => r.name, r => r.name, r => (r.kid ? '<span class="pd-kid" aria-label="Part of Database Blasts, December">↳ </span>' : '') + '<b>' + pkdGo(r.view, pkdEsc(r.kid ? r.name.replace(/^Database Blasts, December: /, '') : r.name), 'pd-link', pkdDesc ? '' : r.what) + '</b><span class="pd-mst">' + pkdPill(r.stat) + '</span>' + pkdTog(r)),
    Object.assign(pkdCol('ds', 'Description', 'txt', r => r.what, r => r.what, r => '<span class="pd-desc">' + pkdEsc(r.what) + '</span>'), { hide: () => !pkdDesc }),
    pkdCol('st', 'Status', 'txt', r => r.stat, r => r.stat, r => pkdPill(r.stat)),
    pkdCol('kd', 'Kind', 'txt', r => r.kind, r => r.kind, r => '<span class="ad-tag">' + pkdEsc(r.kind) + '</span>'),
    pkdCol('fs', 'Ran', 'txt', r => pkdSortKey(r), r => pkdRan(r), r => pkdEsc(pkdRan(r))),
    pkdCol('oc', 'Overall clients', 'num', r => pkdFigRaw(r, 'c'), r => pkdFigDisp(r, 'c'), r => pkdFigCell(r, 'c')),
    pkdCol('ov', 'Overall visits', 'num', r => pkdFigRaw(r, 'v'), r => pkdFigDisp(r, 'v'), r => pkdFigCell(r, 'v')),
    pkdCol('os', 'Overall sales (AED)', 'num', r => pkdFigRaw(r, 's'), r => pkdFigDisp(r, 's'), r => pkdFigCell(r, 's'))];
  pkdVis.forEach(l => {
    if (l.packages) {
      const mx = Math.max(1, ...pkdRows.map(g => g.aed));
      pkdMake('pdtab', () => pkdRowsOf(l), [
        pkdCol('g', 'Package group', 'txt', g => g.name, g => g.name, g => '<b>' + pkdGo(g.id, pkdEsc(g.name)) + '</b><span class="pd-sub">' + pkdEsc(g.cat) + ' · ' + pkdPl(g.n, 'package') + '</span>'),
        pkdCol('fs', 'Launched', 'txt', g => g.first, g => pkdDay(g.first), g => pkdDay(g.first)),
        pkdCol('ls', 'Last sold', 'txt', g => g.last, g => pkdDay(g.last), g => pkdDay(g.last)),
        pkdCol('pk', 'Packages sold', 'num', g => g.withSale, g => g.withSale + ' of ' + g.n, g => pkdOpen(g, g.withSale + ' of ' + g.n, g.n)),
        pkdCol('s', 'Sales', 'num', g => g.sales, g => String(g.sales), g => pkdOpen(g, pkdN(g.sales), g.sales) + (g.ptS ? '<span class="pd-sub">' + pkdOpen(g, '+' + g.ptS + ' by price', g.ptS) + '</span>' : '')),
        pkdCol('a', 'AED', 'num', g => g.aed, g => pkdN(g.aed), g => pkdOpen(g, pkdN(g.aed), g.sales) + '<span class="ad-mini pd-bar-in" aria-hidden="true"><i style="width:' + Math.round(g.aed / mx * 100) + '%"></i></span>'),
        pkdCol('c', 'Clients', 'num', g => g.clients == null ? -1 : g.clients, g => g.clients == null ? '–' : String(g.clients), g => g.clients == null ? '<span class="ad-zero">–</span>' : pkdOpen(g, pkdN(g.clients), g.clients)),
        pkdCol('mt', 'Match', 'txt', g => g.match, g => g.match, g => '<span class="pd-pill ' + (g.pt.length ? 'soon' : 'live') + '">' + (g.pt.length ? PKD_IC.warn : PKD_IC.ok) + pkdEsc(g.match) + '</span>', true),
        pkdCol('av', 'AED a sale', 'num', g => g.sales ? Math.round(g.aed / g.sales) : 0, g => g.sales ? pkdN(g.aed / g.sales) : '–', g => g.sales ? pkdN(g.aed / g.sales) : '<span class="ad-zero">–</span>', true)],
        { sort: { k: 's', dir: -1 } });
    } else pkdMake(l.tbl, () => pkdRowsOf(l), camp(l), { group: l.id === 'pd-blasts' ? pkdMonthGroup : undefined, rowCls: r => r.view === PKD_DEC_PARENT && l.id === 'pd-blasts' ? 'pd-parent' : r.kid ? 'pd-kidrow' : '' });
  });
}

const pkdPhone = id => `<button type="button" class="ad-btn ad-phone" data-sxcm="${id}" aria-label="Sort and filter">Sort or filter</button>`;

// The message above the lists when Search matches nothing in any of them.
function pkdNone() {
  const box = document.getElementById('pkdNone'); if (!box) return;
  const none = (pkdQ || pkdMonth !== 'all') && pkdVis.every(l => !pkdRowsOf(l).length), mo = pkdMonth !== 'all' ? ' in ' + pkdMonthName(pkdMonth) : '';
  box.innerHTML = none ? `<div class="ad-state" role="status"><b>No campaign matches${pkdQ ? " “" + pkdEsc(pkdQ) + "”" : ""}${mo}</b><br>${pkdQ ? "Check the spelling, or try one word like “gift” or “999”." : "Pick another month, or All months."}<br><button class="ad-btn" type="button" data-pkd="clearq">${pkdQ ? "Clear search" : "Show all months"}</button></div>` : '';
}
// Search, Show parked and Description change what the tables draw, so they draw again without rebuilding the page (the Search box keeps the cursor).
function pkdRedraw() {
  Object.keys(pkdTs).forEach(id => { const T = pkdTs[id]; if (T && document.getElementById(id)) { T.page = 0; T.draw(); } });
  document.querySelectorAll('#pkDirContent [data-pkd="desc"]').forEach(b => { b.textContent = pkdDesc ? 'Hide description' : 'Show description'; b.setAttribute('aria-pressed', pkdDesc ? 'true' : 'false'); });
  pkdNone();
}

function pkdPaint() {
  const el = document.getElementById('pkDirContent'); if (!el) return;
  const today = pkdToday();
  const head = () => `<div class="ad-top"><div><h1 class="ad-t">Campaigns Directory</h1><p class="ad-sub">${pkdAt ? 'As of ' + pkdEsc(pkdWhen(pkdAt)) + '. ' : ''}Every campaign page, in one list.</p></div>
    <div class="ad-toplinks pd-tools"><div class="pd-month"><label for="pkdMonth">Month</label><select id="pkdMonth"><option value="all">All months</option>${pkdMonths().map(m => `<option value="${m}"${m === pkdMonth ? ' selected' : ''}>${pkdEsc(pkdMonthName(m))}</option>`).join('')}</select></div>
    <div class="pd-search"><label class="pd-sr" for="pkdQ">Search campaigns</label><input id="pkdQ" type="search" placeholder="Search campaigns" autocomplete="off" enterkeyhint="search" value="${pkdEsc(pkdQ)}"></div>
    <button class="ad-btn" type="button" onclick="renderCampaignsDirectory(true)">Refresh</button></div></div>`;
  // The lists this reader has rows in, in order. A list with no rows is left out, and so is its entry in On this page.
  const pkdShown = l => { const it = l.items && pkdItems[l.id], base = l.rows.filter(r => pkdCan(r.view) && !(it && l.drop.includes(r.view))); return base.concat(it || []).map(r => Object.assign({}, r, { stat: pkdStat(r, today), kid: l.id === 'pd-blasts' && PKD_DEC_KIDS.includes(r.view) })); };
  pkdVis = PKD_LISTS.map(l => l.packages ? Object.assign({}, l, { shown: pkdRows }) : Object.assign({}, l, { shown: pkdShown(l) }))
    .filter(l => l.packages ? l.shown.length : l.shown.some(r => !r.parked));
  if (!pkdVis.length) { el.innerHTML = head() + `<div class="ad-state">The directory did not load. Press Refresh to try again.</div>`; pkdRail(false); return; }
  const lists = pkdVis.filter(l => !l.packages), real = lists.reduce((a, l) => a.concat(l.shown.filter(r => !r.parked && pkdInMonth(r))), []);
  const nLive = real.filter(r => !r.item && r.stat === 'Live').length, nOf = l => l.shown.filter(r => (l.packages || !r.parked) && pkdInMonth(r)).length;
  // Right now: the blasts and emails that run today, or start next, soonest first.
  const soon = real.filter(r => r.end && (r.kind === 'Blast' || r.kind === 'Email') && r.stat !== 'Finished')
    .map(r => { const up = r.stat === 'Upcoming'; return { r, up, d: up ? pkdDays(today, r.start) : pkdDays(today, r.end) }; }).sort((a, b) => (a.up - b.up) || (a.d - b.d)).slice(0, 5);
  const when = x => x.up ? (x.d === 1 ? 'Starts tomorrow' : 'Starts in ' + x.d + ' days') : (x.d <= 0 ? 'Today' : (x.d === 1 ? 'Ends tomorrow' : 'Ends in ' + x.d + ' days'));
  const card = x => pkdGo(x.r.view, `<span class="pd-when ${x.up ? 'soon' : 'live'}">${PKD_IC[x.up ? 'Upcoming' : 'Live']}${when(x)}</span><span class="pd-nm">${pkdEsc(x.r.name.replace('Database Blasts, December: ', 'December: '))}</span><span class="pd-meta">${pkdEsc(x.r.ran)}</span>`, 'pd-card');
  const tile = (id, n, l) => `<a class="ad-tile pd-tile" href="#${id}" onclick="lgJump(event,'${id}')"><div class="l">${l}</div><div class="v">${n}</div></a>`;
  const tiles = tile('pd-blasts', nLive, 'pages live now') + pkdVis.map(l => tile(l.id, nOf(l), (l.packages ? 'package groups' : l.title.toLowerCase().replace(/s$/, '') + (nOf(l) === 1 ? '' : 's')))).join('');
  let h = head() + `<div id="pkdNone"></div>
    <section class="ad-card" id="pd-now"><h2>Right now <span class="pd-n">${pkdEsc(new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}, Dubai time</span></h2>
      <div class="ad-tiles pd-tiles">${tiles}</div>
      ${soon.length ? `<p class="ad-sub">Today’s sends and the next ones, soonest first. A campaign with no end day is not listed here.</p><div class="pd-cards">${soon.map(card).join('')}</div>` : `<p class="ad-sub">${pkdMonth !== "all" ? "No blast or email in " + pkdEsc(pkdMonthName(pkdMonth)) + " is running today or starting soon." : "Nothing is running today or starting soon."}</p>`}
      ${pkdFailed.length ? `<p class="ad-sub"><span class="ad-status warn">${PKD_IC.warn}${pkdEsc(pkdFailed.join(', '))} did not load, so ${pkdFailed.length === 1 ? 'it is' : 'they are'} not listed in Packages. Press Refresh.</span></p>` : ''}
      <details class="more"><summary>Why this page</summary>
        <p class="ad-sub">Every campaign has its own page, and the sidebar grows each time. This is the one table of contents: blasts, packages, courses and offers, each with a link.</p>
        <p class="ad-sub">Older campaigns are off the brochure and out of the sidebar’s view, so their results sit on pages that are easy to lose. Without this list nobody finds them, and the next campaign is planned without knowing what the last ones did.</p></details></section>`;
  pkdVis.forEach((l, i) => {
    h += `<section class="ad-card" id="${l.id}"><h2>${i + 1} ${l.title} <span class="pd-n">${pkdPl(nOf(l), l.packages ? 'group' : (l.items && l.shown.some(r => r.item)) ? l.title.toLowerCase().replace(/s$/, '') : 'page')}</span></h2><p class="ad-sub">${pkdEsc(l.packages ? 'Every package group that has its own page: when it launched, what it sold, and a link to its page. Tap a group name to open its page, or a number to see that group’s packages. Groups are not added up: two of them can share an offer.' : l.what)}</p>${(l.pages && l.shown.some(r => r.item)) ? '<p class="ad-sub">Each row is one ' + l.title.toLowerCase().replace(/s$/, '') + ', read from the till (lifetime). Tap a name or a number to open the page: ' + l.pages.filter(p => pkdCan(p[0])).map(p => pkdGo(p[0], pkdEsc(p[1]))).join(' · ') + '.</p>' : ''}`;
    if (l.packages) {
      h += `<div class="pd-bar"><button class="ad-btn" id="pkdAll" type="button" aria-pressed="${pkdTs.pdtab && pkdTs.pdtab.more ? 'true' : 'false'}">All columns</button></div>
        <div>${pkdPhone('pdtab')}<table id="pdtab"></table></div>
        <p class="pd-note">The 2026 brochure deals are on Active Deals Performance (Offers), not here.</p></section>`;
    } else {
      const parked = l.park ? l.shown.filter(r => r.parked).length : 0;
      h += `<div class="pd-bar">${parked ? `<label class="pd-chk"><input type="checkbox" class="sx-chk" data-pkd="park"${pkdPark ? ' checked' : ''}> Show parked (${parked}): set aside, not running</label>` : ''}<button class="ad-btn" type="button" data-pkd="desc" aria-pressed="${pkdDesc}">${pkdDesc ? 'Hide description' : 'Show description'}</button></div>
        <div>${pkdPhone(l.tbl)}<table id="${l.tbl}"></table></div></section>`;
    }
  });
  h += `<details class="more" id="pd-counted"><summary>How these numbers are counted</summary>
      <p class="ad-sub"><b>Overall clients</b> are the clients who paid at the till after the blast reached her. A client who was already booked ahead when the list was built counts for nothing. <b>Overall sales (AED)</b> is what those clients spent. Both are read from the same function as that campaign’s own page, so the number here is the number there. Only the December blast pages are read so far, and a campaign you may not read shows a dash.</p>
      <p class="ad-sub"><b>Ran</b>, for a December blast that has sent, is the time of its first and last send read from its own results (Dubai time). Before it has sent, the planned times show.</p>
      <p class="ad-sub"><b>Overall visits</b> are not read yet: the function behind the blast pages has no visit count. Until it does, every row shows a dash. A dash on any figure means the page has no figures here yet, or the campaign has not started. It is never a zero.</p>
      <p class="ad-sub"><b>Courses and Offers</b> have one row each, read from Courses Performance and Active Deals Performance (lifetime). On a course row, <b>Overall sales (AED)</b> is what was paid for that course (refunds taken off) and <b>Overall visits</b> are the sessions used on it. On an offer row, Overall sales is what was paid for that offer, and visits are not counted. <b>Overall clients</b> is a dash on both, because those two reports have no client ids. An offer found by price is marked a price test and is not exact. A course or deal sold under a new name shows up here once that name is added to the two pages’ lists.</p>
      <p class="ad-sub">These are never added across campaigns, because one client can be in several of them. Click a number to open that campaign’s page.</p>
      <p class="ad-sub"><b>Status</b> is worked out from the dates, in Dubai time (GST): Live from its first day until its last day, Upcoming before, Finished after. A campaign with no end day stays Live. Parked is set by hand and is hidden until you tick Show parked.</p>
      <p class="ad-sub"><b>Launched</b> is the day of the first sale at the till under a package’s name: Phorest keeps no launch date, and a price test never sets it. <b>Last sold</b> is the latest such sale.</p>
      <p class="ad-sub"><b>Sales</b> (Packages) are distinct sales (branch, date, sale number): a package is one sale made of lines, so we count sales, not lines. Only packages with their name at the till are in the total. A price test, where a package left no name and its page found it by price, is a guess, so it sits beside the total as “+N by price” and is in no total.</p>
      <p class="ad-sub"><b>Clients</b> (Packages) are the different people on that group’s page. They are never added across groups, so one person is one client.</p>
      <p class="ad-sub">Two package groups can share offers (Polish and Pamper, Peaceful Pause), so adding the rows up would count a sale twice and the page has no grand total. Sale lines start on 23 May 2021, so a launch before that cannot show. Bahrain has none of these packages, and Marasy (closed) is included where it sold. A row is left out for anyone who cannot open that page.</p></details>`;
  el.innerHTML = h;
  pkdTables(); pkdRail(true); pkdOffsets(); pkdNone();
  const all = document.getElementById('pkdAll');
  if (all) all.addEventListener('click', () => { const T = pkdTs.pdtab; if (T) { T.toggleMore(); all.setAttribute('aria-pressed', T.more ? 'true' : 'false'); } });
  const q = document.getElementById('pkdQ');
  if (q) q.addEventListener('input', () => { pkdQ = q.value.trim(); pkdRedraw(); });
}
// Buttons and ticks that change what the tables show (one listener for the page, so a repaint does not stack them).
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('#pkDirContent [data-pkd]'); if (!b) return;
  if (b.dataset.pkd === 'desc') { pkdDesc = !pkdDesc; pkdRedraw(); }
  if (b.dataset.pkd === 'dec') { pkdDecOpen = !pkdDecOpen; pkdRedraw(); const nb = document.querySelector('#pkDirContent [data-pkd="dec"]'); if (nb) nb.focus(); }
  if (b.dataset.pkd === 'clearq') { const hadQ = !!pkdQ; pkdQ = ''; if (!hadQ) pkdMonth = 'all'; pkdPaint(); }
});
document.addEventListener('change', e => {
  if (e.target && e.target.id === 'pkdMonth') { pkdMonth = e.target.value; pkdPaint(); const s = document.getElementById('pkdMonth'); if (s) s.focus(); return; }   // the tiles and Right now follow the month, so the page is drawn again
  const b = e.target.closest && e.target.closest('#pkDirContent [data-pkd="park"]'); if (!b) return;
  pkdPark = b.checked; pkdRedraw();
});

// ── ON THIS PAGE rail (the same shell as Active Deals Performance's), built from the lists this reader has ──────────
function pkdRail(on) {
  const shell = document.getElementById('pdShell'), side = document.getElementById('pdSide');
  if (!shell || !side) return;
  shell.classList.toggle('rv-norail', !on);
  const nav = side.querySelector('.side-nav'); if (!nav) return;
  const items = on ? [['pd-now', 'Right now']].concat(pkdVis.map((l, i) => [l.id, (i + 1) + ' ' + l.rail]), [['pd-counted', 'How counted']]) : [], sig = items.map(x => x[0]).join(',');
  if (on && nav.dataset.sig !== sig) {
    nav.dataset.sig = sig;
    nav.innerHTML = '<div class="side-k">On this page</div>' + items.map(r => `<a href="#${r[0]}" onclick="lgJump(event,'${r[0]}')">${r[1]}</a>`).join('');
  }
  if (typeof spy === 'function') spy();
}

// Kate, 1 Dec 2026: the tables' heading rows stick just under the masthead (and under the "On this page" chips where they show), read from the page. This page never set
// --sx-top, so it took the value the last page visited had left on the root: the heading row stuck too low, rows slid up above it and the ones under it were cut off.
function pkdOffsets() {
  const side = document.getElementById('pdSide'), nav = side && side.querySelector('.side-nav');
  const chips = side && nav && nav.offsetParent && getComputedStyle(side).position === 'sticky' && getComputedStyle(nav).display === 'flex' ? side : null;
  const top = chips ? parseFloat(getComputedStyle(chips).top) || 0 : (parseInt(getComputedStyle(document.documentElement).getPropertyValue('--topbar-cond-h'), 10) || 104);
  document.documentElement.style.setProperty('--sx-top', (top + (chips ? chips.offsetHeight : 0)) + 'px');
}
window.addEventListener('resize', () => { const v = document.getElementById('view-pkdir'); if (v && v.style.display !== 'none') pkdOffsets(); });
