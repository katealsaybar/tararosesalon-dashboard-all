// Lost Clients, Performance report tab (Kate, 16 Oct 2026): the record of what the site sent through respond.io, when, and what came of it.
// Numbers from lost_send_report_get() and the log from lost_send_log_get() (migrations/lost_send_report.sql), Level 2 and above (migrations/lost_performance_report_level2.sql, 19 Oct 2026).
// Replied, STOP and blocked come from lost_wa_status, which respond-status-sync refreshes each night, so they run up to a day behind; booked is a booking
// from today on in client_bookings. The page keeps its own copy only while it is open: Refresh asks again.
//
// The money (Kate, 22 Oct 2026): a Spent card in The campaign so far and the Money from the bookings section, both from lost_campaign_money()
// (migrations/lost_campaign_money.sql, Level 3 and above, so a Level 2 reader gets no card and no section). Spend on the blast is an estimate
// (messages sent times a rate), projected spend prices each booked service at what it really charged lately, actual spend is what the clients
// we messaged have paid since.
//
// Drawn by lqShowTab('perf') in lost-queue.js, into #lqHost. Borrows lcEsc, lcNum, LC_BRANCH (lost-clients.js), LQ_TYPES (lost-queue.js) and the
// XLSX writer (lgx*), so it must load after both.
let lrSum = null, lrRowsPage = [], lrTotal = 0, lrErr = '', lrBusy = false, lrOpen = {}, lrQTimer = null;
// The Booked card split by deposit (lost_booked_deposits, migrations/lost_booked_deposits.sql). Null until the function is live: the section stays out.
let lrDep = null, lrDepView = 'visual';
// Booked since the message (lost_booked_since, migrations/lost_booked_since.sql): clients with a booking ahead plus the ones who already came in, so the
// count does not slide down as booked clients are seen. Null until the function is live: the tiles stay out.
let lrSince = null;
// After the deadline (lost_after_deadline, migrations/lost_after_deadline.sql, Kate 27 Oct 2026): two lines under Which message, the clients whose next appointment is after 31 Oct and who have not come in. Null until live.
let lrLate = null;
let lrPaid = null, lrPaidTok = 0;   // lost_paid_split (migrations/lost_paid_split.sql): paid at the till up to 31 Oct, and after (the exempted)
try { if (localStorage.getItem('lr-dep-view') === 'table') lrDepView = 'table'; } catch (e) {}
// Did our message arrive? (lost_delivery_report, migrations/lost_delivery_report.sql). Same: null until the function is live, the section stays out.
let lrBrView = 'visual', lrBrRows = [];   // 6. By branch: Visual | Table (Kate, 30 Nov 2026)
try { if (localStorage.getItem('lr-br-view') === 'table') lrBrView = 'table'; } catch (e) {}
let lrDel = null, lrDelView = 'visual';
try { if (localStorage.getItem('lr-del-view') === 'table') lrDelView = 'table'; } catch (e) {}
// The money, by the same rule: null until lost_campaign_money is live (or for Level 2), the Spent card and the section stay out.
let lrMoney = null, lrMoneyView = 'visual';
// The money one message at a time (Kate, 2 Nov 2026, from the meeting with Coach Emma): Colour, Due and Smoothing side by side in one table, each its own
// lost_campaign_money(p_type) call. Only drawn on All; fetched after the report is up so it never holds the page back. Null until it lands.
let lrMoneyBy = null, lrMoneyByTok = 0;
// Warm or standard? (Kate, 2 Nov 2026, from the meeting with Coach Emma): lost_warm_standard (migrations/lost_warm_standard.sql, Level 3 and above). Null until the
// function is live, then the section draws; it follows All only (the function counts every message type).
let lrWS = null, lrWSTok = 0;
// What it took to get a booking, day by day (Kate, 26 Oct 2026; lost_blast_record_get, migrations/lost_blast_record.sql, Level 3 and above). Null until the function is live.
let lrRec = null;
try { if (localStorage.getItem('lr-money-view') === 'table') lrMoneyView = 'table'; } catch (e) {}
let lrSel = { wave: 'all', branch: 'all', status: 'all', outcomes: [], after: 'all', q: '', page: 1, per: 10 };   // Kate, 23 Oct 2026: ten rows to start, then 20, 50, 100
// What came of each client (Kate, 26 Oct 2026, from Belle's review): the log's Outcome column and filter, and the names behind every number
// (lost_client_facts, lost_drill: migrations/lost_drill_outcomes.sql). Counts per outcome come back with every log page.
let lrOutcomes = {};
// The welcome-back terms (section 6): the appointment and the booking must both be on or before 31 Oct 2026. A client whose next appointment is later needs the exemption.
const LR_DEADLINE = '2026-10-31';
// The client's chat in respond.io (Kate, 26 Oct 2026): the contact id comes with each row (lost_wa_status). Space 250275.
const LR_RESP = 'https://app.respond.io/space/250275/inbox/';
// Name and number copy on click (Kate, 26 Oct 2026): the full number is shown, and clicking either one puts it on the clipboard.
const lrPhone = r => r.phone || ('…' + r.last4);
const lrWho = r => `<span class="lr-copy" role="button" tabindex="0" data-copy="${lcEsc(r.client)}" title="Click to copy the name" onclick="lrCopy(event,this)" onkeydown="lrCopyKey(event,this)">${lcEsc(r.client)}</span> <span class="lr-copy slv-note" role="button" tabindex="0" data-copy="${lcEsc(r.phone || '')}" title="Click to copy the number" onclick="lrCopy(event,this)" onkeydown="lrCopyKey(event,this)">${lcEsc(lrPhone(r))}</span>`;
async function lrCopy(e, el) {
  if (e) { e.stopPropagation(); e.preventDefault(); }
  const txt = el.dataset.copy || '';
  if (!txt) return;
  let ok = false;
  // the old copy command first (it runs inside the click), then the clipboard API, which can wait on a permission and never answer
  try { const ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (y) {}
  if (!ok) { try { await Promise.race([navigator.clipboard.writeText(txt), new Promise((_, no) => setTimeout(no, 800))]); ok = true; } catch (x) {} }
  const tip = document.createElement('div');
  tip.className = 'lr-tip'; tip.setAttribute('role', 'status'); tip.textContent = ok ? 'Copied: ' + txt : 'Could not copy';
  document.body.appendChild(tip);
  const r = el.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(window.innerWidth - tip.offsetWidth - 8, r.left)) + 'px';
  tip.style.top = Math.max(8, r.top - tip.offsetHeight - 6) + 'px';
  setTimeout(() => tip.remove(), 1300);
}
function lrCopyKey(e, el) { if (e.key === 'Enter' || e.key === ' ') lrCopy(e, el); }
const lrChat = cid => cid ? ` <a class="lr-chat" href="${LR_RESP}${+cid}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Open her chat in respond.io">Chat ↗</a>` : '';
const LR_OUT = { booked_nodep: ['Booked, no deposit needed', 'sent'], booked_dep: ['Booked, deposit needed', 'sent'], done: ['Done appointment', 'sent'],
  rescheduled: ['Rescheduled', ''], late: ['Booked after 31 Oct', ''], cancelled: ['Cancelled', 'lr-bad'], stop: ['STOP / opt out', 'lr-bad'] };
// The section in the address (Belle, 26 Oct 2026): the Performance report's sub-entries write #lr-money and so on, and a link that carries one opens there.
let lrCurSection = '';
const LR_HASH0 = (() => { try { return location.hash.replace(/^#/, ''); } catch (e) { return ''; } })();
let lrHashDone = false;
// One message at a time (Kate, 19 Oct 2026): the whole report, the Booked and deposit and delivery sections and the log can be cut to Smoothing,
// Colour or Due (migrations/lost_report_by_type.sql). 'all' sends no argument, so the page still works before that migration is live.
let lrType = 'all';
const LR_TYPES = [['smoothing', 'Smoothing'], ['colour', 'Colour'], ['due', 'Due (the reminder)']];
const lrArgs = () => lrType === 'all' ? undefined : { p_type: lrType };
// AED a delivered marketing message (Kate, 20 Nov 2026: 0.18, from Meta's 3,698 delivered on 15 to 19 Oct and the respond.io invoices; the old default was 0.17). Sent to the money and warm or standard functions, so the database default is not used.
const LR_RATE = 0.18;
const lrMoneyArgs = () => Object.assign({}, lrArgs() || {}, { p_rate: LR_RATE });
const lrTypeName = () => (LR_TYPES.find(t => t[0] === lrType) || [, ''])[1];

const LR_BR = ['SAA', 'KCA', 'MC', 'AQ'];
const lrPct = (a, b) => b ? (100 * a / b).toFixed(1) + '%' : '–';
const lrAed = n => 'AED ' + lcNum(Math.round(+n || 0));
// The year is added when the date is not in this year (a visit booked for 6 Mar 2027 read as 6 Mar 2026 without it).
const lrDay = d => { try { const dt = new Date(d + 'T12:00:00'); return dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(dt.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }); } catch (e) { return d; } };
const lrTime = iso => { if (!iso) return '–'; try { return new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }); } catch (e) { return '–'; } };
// "colour_story" -> Colour, story (1b);  "due_v2" -> Due, standard;  "colour_v2_stop" -> Colour, standard + STOP line
function lrMsg(tkey) {
  const t = String(tkey || '').replace(/_(story|v2_stop|v2)$/, ''), arm = /_story$/.test(tkey) ? 'story' : /_v2_stop$/.test(tkey) ? 'standard + STOP line' : 'standard';
  const nm = (typeof LQ_TYPES !== 'undefined' && LQ_TYPES[t]) ? LQ_TYPES[t][0] : t;
  return { nm, arm };
}

async function lrRenderPerf(force) {
  const host = document.getElementById('lqHost');
  if (!host || lqSel.tab !== 'perf') return;
  if (!lrSum || force) {
    host.innerHTML = '<p class="slv-muted">Loading the report…</p>';
    await lrLoad();
  }
  lrPaint();
}
// Every call here is slow (lost_send_report_get alone takes about 7 s, near the database's limit), so fired all at once one of them could fail and take the
// whole report with it (Kate, 29 Oct 2026). Now: the two the page cannot draw without go first, each retried; then the optional ones together, each retried too.
async function lrRetry(fn, tries) {
  let r;
  for (let i = 0; i < tries; i++) {
    try { r = await fn(); } catch (e) { r = { error: e }; }
    if (!r.error || /Level 3/.test(r.error.message || '')) return r;
    console.warn('retry ' + (i + 1), r.error);
    await new Promise(res => setTimeout(res, 900 * (i + 1)));
  }
  return r;
}
async function lrLoad() {
  if (lrBusy) return;
  lrBusy = true; lrErr = ''; lrMoneyBy = null; lrMoneyByTok++; lrWS = null; lrWSTok++; lrByMsg = null; lrByMsgTok++; lrPaid = null; lrPaidTok++;
  try {
    const [s, l] = await Promise.all([lrRetry(() => sb.rpc('lost_send_report_get', lrArgs()), 3), lrRetry(() => lrFetchPage(), 3)]);
    if (s.error || !s.data) throw s.error || new Error('no report');
    if (l.error || !l.data) throw l.error || new Error('no log');
    const [dp, dl, bs, rc, ad, mo] = await Promise.all([lrRetry(() => sb.rpc('lost_booked_deposits', lrArgs()), 2), lrRetry(() => sb.rpc('lost_delivery_report', lrArgs()), 2),
      lrRetry(() => sb.rpc('lost_booked_since', lrArgs()), 2), lrRetry(() => sb.rpc('lost_blast_record_get'), 2), lrRetry(() => sb.rpc('lost_after_deadline'), 2),
      lrRetry(() => sb.rpc('lost_campaign_money', lrMoneyArgs()), 2)]);
    lrSum = s.data;
    lrDep = (!dp.error && dp.data && dp.data.total) ? dp.data : null;   // optional: the report still draws without it
    if (dp.error) console.warn('lost_booked_deposits', dp.error);
    lrSince = (!bs.error && bs.data && bs.data.total) ? bs.data : null;   // optional too
    if (bs.error) console.warn('lost_booked_since', bs.error);
    lrLate = (!ad.error && ad.data && ad.data.offer) ? ad.data : null;   // optional too
    if (ad.error && !/Level 3/.test(ad.error.message || '')) console.warn('lost_after_deadline', ad.error);
    lrDel = (!dl.error && dl.data && dl.data.total) ? dl.data : null;   // optional too
    if (dl.error) console.warn('lost_delivery_report', dl.error);
    lrMoney = (!mo.error && mo.data && mo.data.cost) ? mo.data : null;   // optional too; if it failed, lrLoadMoney below keeps trying
    lrRec = (!rc.error && rc.data && (rc.data.rows || []).length) ? rc.data : null;   // optional too
    if (rc.error && !/Level 3/.test(rc.error.message || '')) console.warn('lost_blast_record_get', rc.error);
    lrRowsPage = l.data.rows || []; lrTotal = l.data.total || 0; lrOutcomes = l.data.outcomes || {};
    if (!lrMoney && mo.error && !/Level 3/.test(mo.error.message || '')) { lrBusy = false; lrLoadMoney(); return; }
  } catch (e) { console.error(e); lrErr = 'The report did not load. Refresh to try again.'; }
  lrBusy = false;
  if (lrSum && !lrErr) lrLoadByMsg();
  if (lrSum && !lrErr) lrLoadPaid();
  if (lrMoney && lrType === 'all') lrLoadMoneyBy();
  if (lrType === 'all') lrLoadWS();
}
// Warm or standard, after the report is up (one call, about 2 s). A Level 2 reader or a database without the function simply gets no section.
async function lrLoadWS() {
  const tok = ++lrWSTok;
  const r = await lrRetry(() => sb.rpc('lost_warm_standard', { p_rate: LR_RATE }), 2);
  if (tok !== lrWSTok || lrType !== 'all') return;
  if (r.error || !r.data || !r.data.groups || !r.data.groups.warm || !r.data.groups.standard) { if (r.error && !/Level 3/.test(r.error.message || '')) console.warn('lost_warm_standard', r.error); return; }
  lrWS = r.data;
  if (lrBusy || !lrSum || typeof lqSel === 'undefined' || lqSel.tab !== 'perf') return;
  const el = document.getElementById('lr-warm'), html = lrWSInner();
  if (el) el.innerHTML = html;
  else { const t = document.getElementById('lr-more-in'); if (t) { t.insertAdjacentHTML('afterbegin', `<section class="lr-sec" id="lr-warm">${html}</section>`); } }
}
// The three messages' money, one call each, run together; a failed one just leaves its row out. Repaints the money section in place when they land.
async function lrLoadMoneyBy() {
  const tok = ++lrMoneyByTok;
  const rs = await Promise.all(LR_TYPES.map(([k]) => lrRetry(() => sb.rpc('lost_campaign_money', { p_type: k, p_rate: LR_RATE }), 2)));
  if (tok !== lrMoneyByTok || lrType !== 'all') return;   // another load started, or a message was picked meanwhile
  const by = {};
  LR_TYPES.forEach(([k], i) => { const r = rs[i]; if (!r.error && r.data && r.data.cost) by[k] = r.data; });
  if (!Object.keys(by).length) return;
  lrMoneyBy = by;
  const el = document.getElementById('lr-money');
  if (el && typeof lqSel !== 'undefined' && lqSel.tab === 'perf') el.innerHTML = lrMoneyInner();
}
// The money (Kate, 29 Oct 2026): if it did not come with the report it goes again on its own, three tries, and the page repaints in place when it lands.
let lrMoneyTok = 0;
async function lrLoadMoney() {
  const tok = ++lrMoneyTok;
  for (let i = 0; i < 3; i++) {
    let r;
    try { r = await sb.rpc('lost_campaign_money', lrMoneyArgs()); } catch (e) { r = { error: e }; }
    if (tok !== lrMoneyTok) return;   // another load started (message type changed)
    if (!r.error && r.data && r.data.cost) {
      lrMoney = r.data;
      if (!lrBusy && lrSum && typeof lqSel !== 'undefined' && lqSel.tab === 'perf' && document.getElementById('lqHost')) { const y = window.scrollY; lrPaint(); window.scrollTo(0, y); }
      return;
    }
    if (r.error && /Level 3/.test(r.error.message || '')) return;   // a Level 2 reader gets no money, by design
    console.warn('lost_campaign_money, try ' + (i + 1), r.error);
    await new Promise(res => setTimeout(res, 1500));
  }
}
function lrFetchPage(offset, limit) {
  return sb.rpc('lost_send_log_get', {
    p_wave: lrSel.wave === 'all' ? null : +lrSel.wave, p_branch: lrSel.branch, p_status: lrSel.status, p_q: lrSel.q.trim(),
    p_offset: offset != null ? offset : (lrSel.page - 1) * lrSel.per, p_limit: limit || lrSel.per, ...(lrType === 'all' ? {} : { p_type: lrType }),
    ...(lrSel.outcomes.length ? { p_outcome: lrSel.outcomes.join(',') } : {}),
    ...(lrSel.after === 'all' ? {} : { p_after: LR_DEADLINE, ...(lrSel.after === 'offer' || lrSel.after === 'pending' ? { p_offer: true } : {}), ...(lrSel.after === 'pending' ? { p_pending: true } : {}) }) });
}
async function lrRefreshLog() {
  const { data, error } = await lrFetchPage();
  if (error || !data) { console.error(error); lrNote('The log did not load. Try again.'); return; }
  lrRowsPage = data.rows || []; lrTotal = data.total || 0; lrOutcomes = data.outcomes || {};
  lrPaintLog();
}
function lrSetType(v) {
  lrType = LR_TYPES.some(t => t[0] === v) ? v : 'all';
  lrSel.page = 1; lrOpen = {};
  lrRenderPerf(true);
}
function lrSet(k, v) { lrSel[k] = v; lrSel.page = 1; lrOpen = {}; lrRefreshLog(); }
function lrSearch(v) { lrSel.q = v; lrSel.page = 1; clearTimeout(lrQTimer); lrQTimer = setTimeout(lrRefreshLog, 350); }
function lrGo(p) { lrSel.page = p; lrOpen = {}; lrRefreshLog(); }
function lrPer(v) { lrSel.per = [10, 20, 50, 100].includes(+v) ? +v : 10; lrSel.page = 1; lrOpen = {}; lrRefreshLog(); }
function lrToggle(id) { lrOpen[id] = !lrOpen[id]; lrPaintLog(); }
function lrNote(t) { const n = document.getElementById('lrNote'); if (n) n.textContent = t; }

const LR_COLS = [['sent', 'Sent'], ['replied', 'Replied'], ['rate', 'Reply rate'], ['booked', 'Booked'], ['stop', 'STOP'], ['failed', 'Failed'], ['queued', 'Queued'], ['first', 'First sent'], ['last', 'Last sent']];
// A number that opens the names behind it (Kate, 26 Oct 2026: "dapat pag ni click yung number mag ppop up yung details kung sinu sino sila"). The span carries what the
// number is (data-dm) and the row it sits in (wave, branch, message, day, type); lrDrillOpen asks lost_drill for the clients. Zero is plain text.
// ctx keys: w wave, b branch, t message (template key), d day, y message type, k a line of what they bought (hair_services, hair_treat, ...).
function lrNum(n, metric, ctx, fmt) {
  const v = (fmt || lcNum)(n);
  if (!metric || !(+n > 0)) return v;
  const c = ctx || {};
  return `<span class="lr-num" role="button" tabindex="0" data-dm="${metric}"${['w', 'b', 't', 'd', 'y', 'g', 'k'].map(k => c[k] != null ? ` data-d${k}="${lcEsc(String(c[k]))}"` : '').join('')} title="See who">${v}</span>`;
}
function lrRow(label, m, ctx) {
  return `<tr><td>${label}</td><td>${lrNum(m.sent, 'sent', ctx)}</td><td>${lrNum(m.replied, 'replied', ctx)}</td><td>${lrPct(m.replied, m.sent)}</td><td>${lrNum(m.booked, 'booked', ctx)}</td>
    <td>${lrNum(m.stop, 'stop', ctx)}</td><td>${m.failed ? `<b class="lr-bad">${lrNum(m.failed, 'failed', ctx)}</b>` : '0'}</td><td>${lrNum(m.queued, 'queued', ctx)}</td><td class="lr-when">${lrTime(m.first)}</td><td class="lr-when">${lrTime(m.last)}</td></tr>`;
}
function lrTable(first, rows) {
  if (!rows.length) return '<p class="slv-muted">Nothing sent yet.</p>';
  return `<div class="lr-scroll"><table class="slv-table lr-tbl"><thead><tr><th>${first}</th>${LR_COLS.map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}
// What the messages would cost if only the ones WhatsApp delivered (seen, or delivered and not read) are charged, which is how Meta bills (Kate, 2 Nov 2026: the
// estimate below counts every message respond.io called sent, and a third of the first sends were never delivered). The count comes from the delivery report
// already on the page, so it follows the message picked. Null until that report is in. The invoice has the exact figure.
// Messages per booking and Cost per booking, live and delivered-based, the same as the November 2026 Blasts report (Kate, 11 Nov 2026): the delivered spend over the clients who booked
// (up to 31 Oct) or came in since our message, with the every-accepted-message figure beside it. Null until the booking, delivery and money figures have loaded.
const lrCostLive = () => lrSince && lrSince.total && lrSince.total.since > 0 && lrBillable() != null && lrMoney && lrMoney.cost ? { n: lrSince.total.since, sent: lrMoney.cost.sent, del: lrBillable(), rate: +lrMoney.rate } : null;
const lrBillable = () => lrDel && lrDel.total && lrDel.total.sent ? (lrDel.total.seen || 0) + (lrDel.total.delivered || 0) : null;
// Section 1 in the same joined grid as the November Results (Kate, 20 Nov 2026: "i need them to look uniform"): one block, hairlines between boxes, a small label, one big figure,
// one short line, and a "Not readable yet" box that says why. Order since 30 Nov 2026 is set in lrTiles below and matches November.
// Came in or booked = a booking up to 31 Oct, or she came in since her first message (lost_booked_since 'since'); the ones booked after 31 Oct sit in their own count.
function lrTiles(t) {
  const cell = (ti, v, d, cls) => `<div${cls ? ' class="' + cls + '"' : ''}><small>${ti}</small><b>${v}</b><span class="lr-d">${d}</span></div>`;
  const wait = (ti, why) => cell(ti, 'Not readable yet', why, 'wait');
  const m = lrMoney, sn = lrSince && lrSince.total ? lrSince.total : null, dl = lrDel && lrDel.total && lrDel.total.sent ? lrDel.total : null;
  const reached = lrBillable(), lv = lrCostLive(), rate = m && +m.rate ? +m.rate : LR_RATE;
  // Kate, 30 Nov 2026: the same order as the November Results, one block: paid at the till (October only, then special ruled), came in or booked, cost per booking,
  // messages per booking, spent, spent vs paid, booked after 31 Oct, still queued, wrote back, STOP, sent, delivered, failed. Booked ahead and Booked since the message are gone (redundant).
  const cells = [
    lrPaid ? cell('Paid at the till since the blast (October only)', lrAed(lrPaid.oct.aed), `${lcNum(lrPaid.oct.clients)} clients, sales up to 31 Oct. A ceiling, not proof the message caused it.`)
      : cell('Paid at the till since the blast (October only)', 'Not worked out yet', 'Waiting on a database function. It is written and not applied.', 'wait'),
    lrPaid ? cell('Paid at the till since the blast (special ruled)', lrAed(lrPaid.special.aed), (lrPaid.special.listed != null ? `${lcNum(lrPaid.special.clients)} of the ${lcNum(lrPaid.special.listed)} clients Coach Emma agreed to honour (booked before 31 Oct, appointment after it) have paid so far. Only their sales after 31 Oct are counted, nobody else's.` : `${lcNum(lrPaid.special.clients)} clients, sales after 31 Oct from the clients we messaged. Counted only because the end date was exempted.`))
      : cell('Paid at the till since the blast (special ruled)', 'Not worked out yet', 'Waiting on a database function. It is written and not applied.', 'wait'),
    // Kate, 30 Nov 2026: "gayahin mo" the November box. Came in already = clients who came in since her first message (done); Booked, not come in yet = a booking up to 31 Oct and not in yet (ahead).
    // Together they are Came in or booked (done and ahead never overlap in lost_booked_since). Once October is over nobody is booked ahead any more, so that line reads 0.
    sn ? `<div class="lr-pair2"><small>Came in or booked</small><span class="lr-d">Came in already: <b>${lrNum(sn.done || 0, 'done')}</b></span><span class="lr-d">Booked, not come in yet: <b>${lrNum(sn.ahead || 0, 'ahead')}</b></span><span class="lr-d">Counted from launch. Not the ones booked after 31 Oct.</span></div>` : wait('Came in or booked', 'The bookings count has not loaded.'),
    lv ? cell('Cost per booking', 'AED ' + (lv.del * lv.rate / lv.n).toFixed(2), `${lrAed(lv.del * lv.rate)} for the ${lcNum(lv.del)} delivered over ${lrNum(lv.n, 'since')} booked or came in. AED ${(lv.sent * lv.rate / lv.n).toFixed(2)} if every accepted message is charged.`)
      : wait('Cost per booking', 'Needs the bookings, delivery and money figures.'),
    lv ? cell('Messages per booking', (lv.sent / lv.n).toFixed(1), `${lcNum(lv.sent)} messages accepted for ${lrNum(lv.n, 'since')} clients who booked or came in since our message.`) : wait('Messages per booking', 'Needs the bookings and money figures.'),
    m ? cell('Spent (estimate)', lrAed(m.cost.aed), `${lrNum(m.cost.sent, 'sent')} messages at AED ${rate.toFixed(2)} each.${reached != null ? ` ${lrAed(reached * rate)} if only the ${lcNum(reached)} delivered are charged.` : ''} Meta's invoice has the exact figure.`)
      : wait('Spent (estimate)', 'The money figures have not loaded.'),
    m && m.actual && +m.actual.total > 0 && m.cost ? cell('Spent vs paid (cost of sales)', '1 : ' + (m.actual.total / m.cost.aed >= 10 ? lcNum(Math.round(m.actual.total / m.cost.aed)) : (m.actual.total / m.cost.aed).toFixed(2)), `Every AED 1 spent on messages has had AED ${m.actual.total / m.cost.aed >= 10 ? lcNum(Math.round(m.actual.total / m.cost.aed)) : (m.actual.total / m.cost.aed).toFixed(2)} paid at the till since the blast. ${lrAed(m.cost.aed)} spent, ${lrAed(m.actual.total)} paid. Spent is an estimate.`) : wait('Spent vs paid (cost of sales)', 'Needs the money figures.'),
    sn && sn.late != null ? cell('Booked after 31 Oct', lrNum(sn.late, 'late'), 'Her next appointment is after the end date and she has not come in. Counted here and not in Came in or booked, Cost per booking or the money.') : '',
    cell('Still queued', lrNum(t.queued, 'queued'), t.queued ? 'waiting for the next send window' : 'nothing waiting'),
    cell('Wrote back', lrNum(t.replied, 'replied'), `${lrPct(t.replied, t.sent)} of those sent. A STOP is counted under STOP, not here.`),
    cell('STOP', `<span class="${t.sent && t.stop / t.sent > 0.02 ? 'f' : ''}">${lrNum(t.stop, 'stop')}</span>`, `${lrPct(t.stop, t.sent)} of sent. Aim to stay under 2%.`),
    cell('Sent', lrNum(t.sent, 'sent'), t.first ? `${lcEsc(lrTime(t.first))} to ${lcEsc(lrTime(t.last))}` : 'nothing sent yet'),
    dl ? cell('Delivered or read', lcNum(reached), `${lrPct(reached, dl.sent)} of sent. ${lrNum(dl.seen || 0, 'seen')} read`) : wait('Delivered or read', 'The delivery report has not loaded.'),
    cell('Failed', `<span class="${t.failed ? 'f' : ''}">${lrNum(t.failed, 'failed')}</span>`, `${lrPct(t.failed, t.n - t.queued)} of the messages we tried to send. Aim to stay under 5%.`)
  ].filter(Boolean);
  return `<div class="lr-nums">${cells.join('')}</div>${lrDep ? '<p class="slv-note">She may have booked before our message or at the chair; Phorest does not record that.</p>' : ''}`;
}
// Booked, by deposit (Kate, 18 Oct 2026): of the clients who booked after our message, who has paid a deposit, who has not, and who
// comes today (no deposit needed). Visual by default, Table beside it like Comparison. Colours are the page's own: paid = --good,
// not paid yet = --accent, today = --muted2. Counted per client, so it can run under the Booked tile, which counts messages.
const LR_SOON = { 1: 'Tomorrow', 2: 'In 2 to 3 days', 3: 'In 4 to 7 days', 4: 'In 8 to 14 days', 5: 'Later' };
// Not paid yet, split by the deposit policy (Kate, 21 Oct 2026; migrations/lost_booked_deposits_policy.sql): need = the next appointment has a
// service the policy asks a deposit for (balayage, foils or highlights, all over colour, a restyle), none = a short service. Before that
// migration is live the function sends only unpaid, and the section draws as it did: pol is false.
const lrDepPol = d => d && d.total && d.total.need != null;
function lrDepWhy(svc) {
  const w = [];
  if (/balayage/i.test(svc)) w.push('Balayage');
  if (/foil|highlight/i.test(svc)) w.push('Foils');
  if (/all over colo/i.test(svc)) w.push('All over colour');
  if (/restyle/i.test(svc)) w.push('Restyle');
  if (/extension/i.test(svc)) w.push('Extensions');
  return w.join(', ');
}
// Every bar segment can be clicked, tapped or tabbed to for its value (Kate, 22 Oct 2026): a small label above it, "Khalifa City A: Deposit paid: 5 of 17 (29.4%)".
// The row's own name (branch, day, how soon) is read from the row when the label opens, so a segment only carries what it is and its count.
// Hover shows it too on a mouse; a click or tap keeps it open until the next click, a scroll or Escape.
function lrSegI(cls, label, n, tot, w, fmt) {
  const f = fmt || lcNum, tip = `${label}: ${f(n)}${tot ? ` of ${f(tot)} (${lrPct(n, tot)})` : ''}`;
  return `<i class="${cls}" style="width:${w}%" data-tip="${lcEsc(tip)}" tabindex="0" role="button" aria-label="${lcEsc(tip)}"></i>`;
}
let lrTipEl = null, lrTipPinned = null;
function lrTipHide() { if (lrTipEl) lrTipEl.remove(); lrTipEl = null; lrTipPinned = null; }
function lrTipShow(seg) {
  lrTipHide();
  const row = seg.closest('.lr-drow'), who = row && row.firstElementChild ? row.firstElementChild.textContent.trim() : '';
  const el = document.createElement('div');
  el.className = 'lr-tip'; el.setAttribute('role', 'status');
  el.textContent = (who ? who + ': ' : '') + seg.dataset.tip;
  document.body.appendChild(el);
  const r = seg.getBoundingClientRect(), tw = el.offsetWidth, th = el.offsetHeight;
  const left = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left + r.width / 2 - tw / 2));
  el.style.left = left + 'px';
  el.style.top = (r.top - th - 8 < 8 ? r.bottom + 8 : r.top - th - 8) + 'px';
  lrTipEl = el;
}
document.addEventListener('click', e => {
  const seg = e.target.closest && e.target.closest('.lr-dbar i[data-tip]');
  if (!seg) { lrTipHide(); return; }
  if (lrTipPinned === seg) { lrTipHide(); return; }
  lrTipShow(seg); lrTipPinned = seg;
});
document.addEventListener('mouseover', e => { const seg = e.target.closest && e.target.closest('.lr-dbar i[data-tip]'); if (seg && !lrTipPinned) lrTipShow(seg); });
document.addEventListener('mouseout', e => { if (!lrTipPinned && e.target.closest && e.target.closest('.lr-dbar i[data-tip]')) lrTipHide(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { lrTipHide(); return; }
  const seg = e.target.closest && e.target.closest('.lr-dbar i[data-tip]');
  if (seg && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (lrTipPinned === seg) lrTipHide(); else { lrTipShow(seg); lrTipPinned = seg; } }
});
window.addEventListener('scroll', lrTipHide, { passive: true });
function lrDepBar(m, scale) {
  const w = k => m.booked ? (100 * (m[k] || 0) / m.booked) : 0, seg = (cls, k, label) => lrSegI(cls, label, m[k] || 0, m.booked, w(k));
  const tail = m.need != null ? seg('d-none', 'none', 'Short service, none needed') + seg('d-need', 'need', 'Likely needed, not paid') : seg('d-unpaid', 'unpaid', 'Not paid yet');
  return `<span class="lr-dbar" style="width:${Math.max(4, scale)}%">${seg('d-paid', 'paid', 'Deposit paid')}${seg('d-today', 'today', 'Today, none needed')}${tail}</span>`;
}
function lrDepVisual(d) {
  const t = d.total, by = d.by_branch || [], pol = lrDepPol(d), soon = (pol ? d.soon_need : d.soon) || [], maxB = Math.max(1, ...by.map(b => b.booked)), maxS = Math.max(1, ...soon.map(s => s.n));
  const card = (n, ti, ds, cls, met) => `<div class="ll-card lr-card${cls ? ' ' + cls : ''}"><div class="ll-t">${ti}</div><div class="ll-n">${lrNum(n, met)}</div><div class="ll-d">${ds}</div></div>`;
  const key = pol
    ? '<div class="lr-dkey"><span><i class="d-paid"></i>Deposit paid</span><span><i class="d-today"></i>Today, none needed</span><span><i class="d-none"></i>Short service, none needed</span><span><i class="d-need"></i>Likely needed, not paid</span></div>'
    : '<div class="lr-dkey"><span><i class="d-paid"></i>Deposit paid</span><span><i class="d-today"></i>Today, none needed</span><span><i class="d-unpaid"></i>Not paid yet</span></div>';
  const cards = pol
    ? `${card(t.booked, 'Clients booked', t.appts != null ? `${lcNum(t.appts)} appointments from today on` : 'clients with a booking from today on', '', 'booked')}
      ${card(t.paid, 'Deposit paid', lrPct(t.paid, t.booked) + ' of the booked', '', 'paid')}
      ${card(t.need, 'Deposit likely needed', 'not paid yet: balayage, foils, all over colour or a restyle', 'lr-need', 'need')}
      ${card(t.none + t.today, 'No deposit needed', `by policy: ${lcNum(t.none)} short service, ${lcNum(t.today)} come today`, '', 'nodep')}`
    : `${card(t.booked, 'Clients booked', t.appts != null ? `${lcNum(t.appts)} appointments from today on` : 'clients with a booking from today on', '', 'booked')}
      ${card(t.paid, 'Deposit paid', lrPct(t.paid, t.booked) + ' of the booked', '', 'paid')}
      ${card(t.unpaid, 'Not paid yet', 'no deposit in Phorest yet', '', 'unpaid')}
      ${card(t.today, 'Today', 'booked for today, no deposit needed', '', 'today')}`;
  return `<div class="ll-cards lr-cards">
      ${cards}
    </div>
    <div class="lr-dgrid">
      <div class="lr-dcard"><h4>By branch</h4>
        ${by.map(b => `<div class="lr-drow"><span>${lcEsc(LC_BRANCH[b.k] || b.k)}</span>${lrDepBar(b, 100 * b.booked / maxB)}<b>${lrNum(b.booked, 'booked', { b: b.k })}</b></div>`).join('') || '<p class="slv-muted">Nobody yet.</p>'}
        ${key}</div>
      <div class="lr-dcard"><h4>${pol ? 'Likely needed, not paid' : 'Not paid yet'}: how soon they come</h4>
        ${soon.map(s => `<div class="lr-drow"><span>${LR_SOON[s.k] || s.k}</span><span class="lr-dbar" style="width:${Math.max(4, 100 * s.n / maxS)}%">${lrSegI(pol ? 'd-need' : 'd-unpaid', pol ? 'Likely needed, not paid' : 'Not paid yet', s.n, 0, 100)}</span><b>${lcNum(s.n)}</b></div>`).join('') || `<p class="slv-muted">${pol ? 'Nobody is waiting on a deposit.' : 'Everyone has paid, or comes today.'}</p>`}
        <p class="slv-note">${pol ? 'These are the ones reception can chase today. Check at the chair first: a client who booked her next visit before leaving the salon does not need one.' : 'The ones coming tomorrow or the day after are the ones reception can chase today.'}</p></div>
    </div>`;
}
function lrDepTable(d) {
  const t = d.total, by = d.by_branch || [], who = d.who || [], pol = lrDepPol(d), ap = t.appts != null;
  const apH = ap ? '<th>Appointments</th>' : '', apC = (m, c) => ap ? `<td>${lrNum(m.appts, 'appts', c)}</td>` : '';
  const tag = (c, x) => `<span class="lr-dtag${c ? ' ' + c : ''}">${x}</span>`;
  const stTxt = w => w.status === 'paid' ? tag('paid', `Paid (AED ${lcNum(Math.round(w.deposit))})`) : w.status === 'today' ? tag('', 'Today, none needed')
    : !pol ? 'Not paid yet' : w.st === 'need' ? tag('need', 'Likely needed, not paid') : tag('', 'None needed, short service');
  const head = pol ? '<th>Branch</th><th>Clients booked</th>' + apH + '<th>Deposit paid</th><th>Likely needed, not paid</th><th>None needed, short service</th><th>Today, none needed</th>'
    : '<th>Branch</th><th>Clients booked</th>' + apH + '<th>Deposit paid</th><th>Today, none needed</th><th>Not paid yet</th>';
  const cells = (m, c) => pol ? `<td>${lrNum(m.booked, 'booked', c)}</td>${apC(m, c)}<td>${lrNum(m.paid, 'paid', c)}</td><td>${lrNum(m.need, 'need', c)}</td><td>${lrNum(m.none, 'none', c)}</td><td>${lrNum(m.today, 'today', c)}</td>`
    : `<td>${lrNum(m.booked, 'booked', c)}</td>${apC(m, c)}<td>${lrNum(m.paid, 'paid', c)}</td><td>${lrNum(m.today, 'today', c)}</td><td>${lrNum(m.unpaid, 'unpaid', c)}</td>`;
  return `<div class="lr-scroll"><table class="slv-table lr-tbl"><thead><tr>${head}</tr></thead><tbody>
      ${by.map(b => `<tr><td>${lcEsc(LC_BRANCH[b.k] || b.k)}</td>${cells(b, { b: b.k })}</tr>`).join('')}
      <tr><td><b>All</b></td>${cells(t).replace(/<td>(.*?)<\/td>/g, '<td><b>$1</b></td>')}</tr></tbody></table></div>
    <h4 class="lr-dh">Who</h4>
    <div class="lr-scroll"><table class="slv-table lr-tbl lr-logt"><thead><tr><th>Client</th><th>Branch</th><th>Next appointment</th>${ap ? '<th>Appointments</th>' : ''}${pol ? '<th>Service booked</th>' : ''}<th>Deposit</th>${pol ? '<th>Why</th>' : ''}</tr></thead><tbody>
      ${who.map(w => `<tr><td>${lcEsc(w.name || '')}</td><td>${lcEsc(LC_BRANCH[w.branch] || w.branch)}</td><td>${lcEsc(lrDay(w.next))}</td>${ap ? `<td>${lcNum(w.n)}</td>` : ''}${pol ? `<td class="lr-dsvc">${lcEsc(w.svc || '')}</td>` : ''}<td>${stTxt(w)}</td>${pol ? `<td>${w.st === 'need' ? lcEsc(lrDepWhy(w.svc || '')) : ''}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
}
// Booked since the message (Kate, 26 Oct 2026): the Booked tiles below count a booking from today on, so a client leaves them once she has been in.
// This keeps her: booked ahead plus already came in (a sales line on or after our first message, deposits left out).
function lrSinceTiles(sc, tbl) {
  const t = sc.total, by = sc.by_branch || [];
  const card = (n, ti, ds, met) => `<div class="ll-card lr-card"><div class="ll-t">${ti}</div><div class="ll-n">${lrNum(n, met)}</div><div class="ll-d">${ds}</div></div>`;
  return `<div class="ll-cards lr-cards">
      ${card(t.since, 'Booked or came in', `${lrPct(t.since, t.sent)} of the ${lcNum(t.sent)} clients we messaged. Does not drop when they come in`, 'since')}
      ${card(t.ahead, 'Booked ahead', 'still has a booking from today to 31 Oct', 'ahead')}
      ${t.late != null ? card(t.late, 'Booked after 31 Oct', 'next appointment is after the end date and she has not come in. Not in the counts beside it', 'late') : ''}
      ${card(t.done, 'Already came in', 'visited since our message, nothing booked ahead', 'done')}
    </div>
    ${tbl ? `<div class="lr-scroll"><table class="slv-table lr-tbl"><thead><tr><th>Branch</th><th>Messaged</th><th>Booked since the message</th><th>Booked ahead</th>${t.late != null ? '<th>Booked after 31 Oct</th>' : ''}<th>Already came in</th></tr></thead><tbody>
      ${by.map(b => `<tr><td>${lcEsc(LC_BRANCH[b.k] || b.k)}</td><td>${lcNum(b.sent)}</td><td>${lrNum(b.since, 'since', { b: b.k })}</td><td>${lrNum(b.ahead, 'ahead', { b: b.k })}</td>${t.late != null ? `<td>${lrNum(b.late || 0, 'late', { b: b.k })}</td>` : ''}<td>${lrNum(b.done, 'done', { b: b.k })}</td></tr>`).join('')}
      <tr><td><b>All</b></td><td><b>${lcNum(t.sent)}</b></td><td><b>${lcNum(t.since)}</b></td><td><b>${lcNum(t.ahead)}</b></td>${t.late != null ? `<td><b>${lcNum(t.late)}</b></td>` : ''}<td><b>${lcNum(t.done)}</b></td></tr></tbody></table></div>` : ''}
    <p class="slv-note">Counted per client from the first message sent to her (${lcEsc(lrDay(sc.first_send))} on). Came in means any sale line since then except a deposit, so it can include a walk-in who never booked ahead. Sales arrive with the nightly upload.</p>`;
}
function lrDepInner() {
  const d = lrDep;
  if (!d) return '';
  const tbl = lrDepView === 'table';
  return `<div class="lr-dhd"><h3>3. Booked ahead: who has paid a deposit</h3>
      <div class="tp-seg" role="group" aria-label="View"><button type="button" class="${tbl ? '' : 'on'}" onclick="lrDepSet('visual')">Visual</button><button type="button" class="${tbl ? 'on' : ''}" onclick="lrDepSet('table')">Table</button></div></div>
    ${lrSince ? lrSinceTiles(lrSince, tbl) + '<h4 class="lr-dh">Booked ahead: who has paid a deposit</h4>' : ''}
    <p class="slv-note">Clients we messaged who now have a visit booked, and whether her deposit is in.</p>
    ${d.total.booked ? (tbl ? lrDepTable(d) : lrDepVisual(d)) : '<p class="slv-muted">Nobody has booked from today on yet.</p>'}
    <p class="slv-note">For example: a client has balayage booked for Thursday and no deposit shows in Phorest. She reads Likely needed, so reception messages her before then.</p>
    <p class="slv-note">Deposits arrive with the nightly sales upload, so one paid today shows tomorrow.</p>
    <details class="lr-fold"><summary>How this is worked out</summary>
      <p class="slv-note">Paid: the Deposit item in Phorest, after refunds, in the last 90 days, matched on the client's name. Counted once per client.</p>
      ${lrDepPol(d) ? '<p class="slv-note">Likely needed: the Booking and Deposit policy (existing client) asks for a deposit on balayage, foils or highlights, an all over colour or a restyle. If her next appointment has one of those and no deposit is in Phorest, she reads Likely needed. Any other service reads None needed.</p><p class="slv-note">Phorest cannot show an appointment over two hours, several guests, a missed or changed visit, or a next visit booked at the chair (that one needs no deposit). Check those at the desk.</p>' : ''}
    </details>`;
}
function lrDepSet(v) {
  lrDepView = v === 'table' ? 'table' : 'visual';
  try { localStorage.setItem('lr-dep-view', lrDepView); } catch (e) {}
  const el = document.getElementById('lr-deposits');
  if (el) el.innerHTML = lrDepInner();
}
// Money from the bookings (Kate, 22 Oct 2026): what the blast cost, what the clients who booked are worth, and what the clients we messaged have really spent
// since. Graph by default (cards until 29 Oct 2026), Table beside it. Projected = --accent, actual = --good (the page's own, like the deposit bars). All AED, VAT included.
// lost_campaign_money explains each number; the notes under the section say the same in plain words.
const LR_SPLIT = [['hair_services', 'Hair services', 'colour, cut and extensions'], ['hair_treat', 'Hair treatments', 'treatments'], ['beauty_services', 'Beauty services', 'beauty and nails'], ['retail_hair', 'Hair retail', 'shampoo, treatments, styling and tools'], ['retail_beauty', 'Beauty retail', 'skincare, lashes and nails'], ['retail', 'Retail', 'products, hair and beauty together'], ['other', 'Other', 'consultations and anything not sorted yet']];
// Retail is two lines (Hair retail, Beauty retail) once lost_campaign_money gives retail_hair; before that it is the one Retail line.
const lrSplitRows = a => LR_SPLIT.filter(([k]) => k === 'other' ? a.other : k === 'retail' ? a.retail_hair == null : (k === 'retail_hair' || k === 'retail_beauty') ? a.retail_hair != null : true);
// Graph view (Kate, 29 Oct 2026, mockup approved): bars instead of cards. Spent, projected and actual on ONE scale; branches side by side (projected
// above actual); what they bought as a share bar plus a bar a line. Every bar keeps the tap/hover tip lrSegI gives.
const LR_GCOL = { hair_services: 'lr-c0', hair_treat: 'lr-c1', beauty_services: 'lr-c2', retail_hair: 'lr-c3', retail_beauty: 'lr-c4', retail: 'lr-c3', other: 'lr-c4' };
function lrGLine(cls, label, v, max, metric, ctx) {
  return `<div class="lr-gline"><div class="lr-gtrack">${v > 0 ? lrSegI(cls, label, v, 0, Math.max(1, 100 * v / max), lrAed) : ''}</div><b>${metric ? lrNum(v, metric, ctx, lrAed) : lrAed(v)}</b></div>`;
}
const lrGRow = (label, sub, lines) => `<div class="lr-grow"><div class="lr-glab">${label}${sub ? `<small>${sub}</small>` : ''}</div><div class="lr-glines">${lines}</div></div>`;
function lrMoneyVisual(m) {
  const b = m.booked, a = m.actual, by = (m.by_branch || []).slice().sort((x, y) => y.actual - x.actual), spent = m.cost.aed;
  const mx = Math.max(1, b.proj, a.total, spent), bmx = Math.max(1, ...by.map(x => Math.max(x.proj, x.actual)));
  const split = lrSplitRows(a);
  const ratio = spent > 0 && a.total > 0 ? a.total / spent : 0;
  const bill = lrBillable(), billAed = bill != null ? bill * m.rate : 0, billRatio = billAed > 0 && a.total > 0 ? a.total / billAed : 0;
  const key = '<div class="lr-dkey"><span><i class="d-unpaid"></i>Projected (booked from today on)</span><span><i class="d-paid"></i>Actual (spent since our message)</span></div>';
  return `<div class="lr-dcard lr-gpanel"><h4>What we spent, and what it is worth</h4>
      <p class="slv-note">All on one scale. AED, VAT included.</p>
      ${lrGRow('Spent on messages', `${lrNum(m.cost.sent, 'sent')} sent at AED ${(+m.rate).toFixed(2)} (estimate)`, lrGLine('d-spent', 'Spent on messages (estimate)', spent, mx, 'sent'))}
      ${bill != null ? lrGRow('If only delivered are charged', `${lcNum(bill)} were delivered or seen, at AED ${(+m.rate).toFixed(2)}`, lrGLine('d-spent', 'Spent if only delivered messages are charged (estimate)', billAed, mx)) : ''}
      ${lrGRow('Projected', `${lrNum(b.clients, 'booked')} clients booked, ${lrNum(b.appts, 'appts')} appointments from today on`, lrGLine('d-unpaid', 'Projected spend', b.proj, mx, 'proj'))}
      ${lrGRow('Actual so far', `${lrNum(a.visited, 'came')} of the ${lcNum(a.messaged)} we messaged have paid`, lrGLine('d-paid', 'Actual spend so far', a.total, mx, 'actual'))}
      <p class="lr-gcall">${ratio ? `For every <b>AED 1</b> the messages cost, the clients we messaged have spent <b>AED ${lcNum(Math.round(ratio))}</b> since${billRatio ? ` (<b>AED ${lcNum(Math.round(billRatio))}</b> if only the delivered messages are charged)` : ''}. ` : ''}Average projected per client <b>${lrAed(b.clients ? b.proj / b.clients : 0)}</b> (${lrAed(b.appts ? b.proj / b.appts : 0)} per appointment).<span class="lr-gnote">Some of them may have come in anyway, so read it as a ceiling, not proof the message did it.</span></p>
    </div>
    <div class="lr-dcard lr-gpanel"><h4>By branch: projected and actual</h4>
      <p class="slv-note">Biggest actual first.</p>
      ${by.map(x => lrGRow(lcEsc(LC_BRANCH[x.k] || x.k), `${lrNum(x.booked, 'booked', { b: x.k })} booked, ${lrNum(x.visited, 'came', { b: x.k })} came in`, lrGLine('d-unpaid', 'Projected', x.proj, bmx, 'proj', { b: x.k }) + lrGLine('d-paid', 'Actual', x.actual, bmx, 'actual', { b: x.k }))).join('') || '<p class="slv-muted">Nobody yet.</p>'}
      ${key}
    </div>
    <div class="lr-dcard lr-gpanel"><h4>Actual spend, by what they bought</h4>
      <p class="slv-note">${lrNum(a.total, 'actual', null, lrAed)} in all.</p>
      <div class="lr-gstack">${split.filter(([k]) => a[k] > 0).map(([k, l]) => lrSegI(LR_GCOL[k] || 'lr-c4', l, a[k], a.total, 100 * a[k] / Math.max(1, a.total), lrAed)).join('')}</div>
      ${split.map(([k, l, d]) => lrGRow(l, d, `<div class="lr-gline"><div class="lr-gtrack">${a[k] > 0 ? lrSegI(LR_GCOL[k] || 'lr-c4', l, a[k], a.total, Math.max(1, 100 * a[k] / Math.max(1, a.total)), lrAed) : ''}</div><b>${lrNum(a[k], 'actual', { k }, lrAed)}<em>${a.total ? lrPct(a[k], a.total) : ''}</em></b></div>`)).join('')}
    </div>`;
}
function lrMoneyTable(m) {
  const b = m.booked, a = m.actual, by = m.by_branch || [];
  const row = (label, x, bold, c) => { const f = v => bold ? `<b>${v}</b>` : v; return `<tr><td>${f(label)}</td><td>${f(lrNum(x.sent, 'sent', c))}</td><td>${f(lrNum(x.cost, 'sent', c, lrAed))}</td><td>${f(lrNum(x.booked, 'booked', c))}</td><td>${f(lrNum(x.appts, 'appts', c))}</td><td>${f(lrNum(x.proj, 'proj', c, lrAed))}</td><td>${f(x.booked ? lrAed(x.proj / x.booked) : '–')}</td><td>${f(lrNum(x.visited, 'came', c))}</td><td>${f(lrNum(x.actual, 'actual', c, lrAed))}</td></tr>`; };
  const all = { sent: m.cost.sent, cost: m.cost.aed, booked: b.clients, appts: b.appts, proj: b.proj, visited: a.visited, actual: a.total };
  return `<div class="lr-scroll"><table class="slv-table lr-tbl"><thead><tr><th>Branch</th><th>Sent</th><th>Spent (estimate)</th><th>Clients booked</th><th>Appointments</th><th>Projected spend</th><th>Projected per client</th><th>Came in</th><th>Actual spend</th></tr></thead><tbody>
      ${by.map(x => row(lcEsc(LC_BRANCH[x.k] || x.k), x, false, { b: x.k })).join('')}${row('All', all, true)}</tbody></table></div>
    <h4 class="lr-dh">Actual spend, by what they bought</h4>
    <div class="lr-scroll"><table class="slv-table lr-tbl"><thead><tr><th>What</th><th>Actual spend</th><th>Share</th></tr></thead><tbody>
      ${lrSplitRows(a).map(([k, l]) => `<tr><td>${l}</td><td>${lrNum(a[k], 'actual', { k }, lrAed)}</td><td>${lrPct(a[k], a.total)}</td></tr>`).join('')}
      <tr><td><b>All</b></td><td><b>${lrNum(a.total, 'actual', null, lrAed)}</b></td><td><b>${a.total ? '100.0%' : '–'}</b></td></tr></tbody></table></div>`;
}
// The money one message at a time (Kate, 2 Nov 2026): the same columns as the table above, a row each for Colour, Due and Smoothing, and what each AED 1 spent on
// that message brought back. Only on All, and only once lrLoadMoneyBy has the three answers. Sent, booked and appointments open their clients, narrowed to that message.
function lrMoneyByInner() {
  if (lrType !== 'all' || !lrMoneyBy) return '';
  const rows = LR_TYPES.map(([k, l]) => ({ k, l, m: lrMoneyBy[k] })).filter(x => x.m);
  if (!rows.length) return '';
  const line = ({ k, l, m }) => {
    const sp = m.cost.aed, ac = m.actual.total;
    return `<tr><td><b>${lcEsc(l)}</b></td><td>${lrNum(m.cost.sent, 'sent', { y: k })}</td><td>${lrNum(sp, 'sent', { y: k }, lrAed)}</td><td>${lrNum(m.booked.clients, 'booked', { y: k })}</td><td>${lrNum(m.booked.appts, 'appts', { y: k })}</td>
      <td>${lrNum(m.booked.proj, 'proj', { y: k }, lrAed)}</td><td>${lrNum(m.actual.visited, 'came', { y: k })}</td><td>${lrNum(ac, 'actual', { y: k }, lrAed)}</td><td>${sp > 0 && ac > 0 ? 'AED ' + lcNum(Math.round(ac / sp)) : '–'}</td></tr>`;
  };
  return `<h4 class="lr-dh">One message at a time</h4>
    <div class="lr-scroll"><table class="slv-table lr-tbl"><thead><tr><th>Message</th><th>Sent</th><th>Spent (estimate)</th><th>Clients booked</th><th>Appointments</th><th>Projected spend</th><th>Came in</th><th>Actual spend</th><th title="Actual spend for every AED 1 the messages cost">AED back per AED 1</th></tr></thead><tbody>${rows.map(line).join('')}</tbody></table></div>
    <p class="slv-note">A client is counted under the message she was sent. Spent is the estimate on every message sent, so the last column is the cautious one.</p>`;
}
function lrMoneyInner() {
  const m = lrMoney;
  if (!m) return '';
  const tbl = lrMoneyView === 'table', b = m.booked, unp = b.unpriced || 0;
  return `<div class="lr-dhd"><h3>4. Money from the bookings</h3>
      <div class="tp-seg" role="group" aria-label="View"><button type="button" class="${tbl ? '' : 'on'}" onclick="lrMoneySet('visual')">Graph</button><button type="button" class="${tbl ? 'on' : ''}" onclick="lrMoneySet('table')">Table</button></div></div>
    ${tbl ? lrMoneyTable(m) : lrMoneyVisual(m)}
    ${lrMoneyByInner()}
    ${lrRecInner()}
    <p class="slv-note">What the bookings are worth, and what the messages cost.</p>
    <p class="slv-note"><b>Projected</b> is what the booked appointments should bring in. <b>Actual</b> is what the clients we messaged have paid so far. <b>Spent</b> is what the messages cost, an estimate at AED ${(+m.rate).toFixed(2)} each.</p>
    <p class="slv-note">A booking or a visit may not be because of our message: she may have booked before it, or been coming anyway.</p>
    <p class="slv-note">Every figure here opens the clients behind it, and the list adds up to the figure. Spent opens the messages sent. Came in and Actual spend are the clients who paid since our message, and Projected is the clients booked from today on.</p>
    <details class="lr-fold"><summary>How these are worked out</summary>
      <p class="slv-note"><b>Projected</b> prices each service on the booked appointments from today on at the median of what that service charged in the last 120 days, VAT included. ${unp ? `${lcNum(unp)} of the ${lcNum(b.svcs)} booked services have no price yet (a package or a free item) and count as 0, so it runs low.` : ''}</p>
      <p class="slv-note"><b>Actual</b> is everything the clients we messaged have paid since their first message, VAT included, refunds taken off, without deposits, vouchers and courses sold. It also counts clients who came in and have no booking left. Sales arrive with the nightly upload, so today shows tomorrow.</p>
    </details>`;
}
// What it took to get a booking: the day's totals saved each night, so the cost of a yes can be looked back on. "Booked since" counts a client once, her messages all count.
// How many messages each client was sent before she booked (or came in): the clients who booked since our message, split by how many messages she was sent.
function lrRecMsgs() {
  const m = (lrRec && lrRec.msgs || []).filter(x => x.n);
  const tot = m.reduce((a, x) => a + x.booked_since, 0);
  if (!tot) return '';
  const avg = m.reduce((a, x) => a + x.n * x.booked_since, 0) / tot;
  return `<h4 class="lr-dh">Messages before a yes</h4>
    <div class="lr-scroll"><table class="slv-table lr-tbl"><thead><tr><th>Messages she was sent</th><th>Clients</th><th>Booked or came in</th><th>Share who said yes</th></tr></thead><tbody>
      ${m.map(x => `<tr><td>${lcNum(x.n)} message${x.n === 1 ? '' : 's'}</td><td>${lcNum(x.clients)}</td><td>${lcNum(x.booked_since)}</td><td>${lrPct(x.booked_since, x.clients)}</td></tr>`).join('')}</tbody></table></div>
    <p class="slv-note">${lcNum(tot)} clients booked or came in since our message: on average ${avg.toFixed(2)} messages each. A client sent two messages is counted once, in the row for two. Her messages are the blast messages only, not what the team wrote to her afterwards.</p>`;
}
function lrRecInner() {
  const rows = lrRec && lrRec.rows || [];
  if (!rows.length) return '';
  const r = rows[0], f1 = v => v == null ? '–' : (+v).toFixed(1), aed2 = v => v == null ? '–' : 'AED ' + (+v).toFixed(2);
  const card = (n, ti, ds) => `<div class="ll-card lr-card"><div class="ll-t">${ti}</div><div class="ll-n">${n}</div><div class="ll-d">${ds}</div></div>`;
  return `<h4 class="lr-dh">What it took to get a booking</h4>
    ${lrRecMsgs()}
    <div class="lr-scroll"><table class="slv-table lr-tbl"><thead><tr><th>Day</th><th>Messages sent</th><th>Spent (estimate)</th><th>Replied</th><th>STOP</th><th>Booked ahead</th><th>Booked since</th><th>Messages per booking</th><th>Cost per booking</th></tr></thead><tbody>
      ${rows.map(x => `<tr><td>${lcEsc(lrDay(x.day))}</td><td>${lcNum(x.sent)}</td><td>${lrAed(x.cost_aed)}</td><td>${lcNum(x.replied)}</td><td>${lcNum(x.stop)}</td><td>${lcNum(x.booked_ahead)}</td><td>${lcNum(x.booked_since)}</td><td>${f1(x.messages_per_booking)}</td><td>${aed2(x.cost_per_booking)}</td></tr>`).join('')}</tbody></table></div>
    <p class="slv-note">Saved every night at midnight (Dubai), so you can see the cost of a booking come down as more clients say yes. Booked since is counted from the first message: the clients with a booking up to 31 Oct plus the ones who already came in after it, each counted once. Spent is the estimate at AED ${(+r.rate).toFixed(2)} a message, and every message counts, including the second one some clients were sent.</p>`;
}
function lrMoneySet(v) {
  lrMoneyView = v === 'table' ? 'table' : 'visual';
  try { localStorage.setItem('lr-money-view', lrMoneyView); } catch (e) {}
  const el = document.getElementById('lr-money');
  if (el) el.innerHTML = lrMoneyInner();
}
// The two Paid at the till boxes of section 1 (Kate, 20 Nov 2026). One call; a database without the function simply keeps the boxes on "Not worked out yet".
async function lrLoadPaid() {
  const tok = ++lrPaidTok;
  const r = await lrRetry(() => sb.rpc('lost_paid_split', lrArgs()), 2);
  if (tok !== lrPaidTok) return;
  if (r.error || !r.data || !r.data.oct || !r.data.special) { if (r.error && !/Level 3|function|schema cache/.test(r.error.message || '')) console.warn('lost_paid_split', r.error); return; }
  lrPaid = r.data;
  lrPaintTotals();
}
function lrPaintTotals() {
  const el = document.getElementById('lr-totals');
  if (!el || !lrSum || typeof lqSel === 'undefined' || lqSel.tab !== 'perf') return;
  el.innerHTML = `<h3>1. The campaign so far${lrType === 'all' ? '' : `: ${lcEsc(lrTypeName())}`}</h3><p class="slv-note">How many we sent and what came back.</p>${lrTiles(lrSum.totals || {})}`;
}
// 5. By message as cards (Kate, 20 Nov 2026, the same card as Database Blasts section 5; mockup docs/mockups/oct-performance-per-message.html): one column per message,
// one big number (booked or came in per 100 messaged), a picture of 100 dots, two key facts, the rest folded. Booked or came in is the live rule since 11 Nov 2026:
// a booking up to 31 Oct, or she came in since her first message (lost_booked_since 'since'); the ones booked after 31 Oct sit in their own count. The two calls
// per message (booked since, delivery) run after the report is up, three at a time, and the section repaints in place; nothing is written to the database.
let lrMsgView = 'visual', lrByMsg = null, lrByMsgTok = 0;
try { if (localStorage.getItem('lr-msg-view') === 'table') lrMsgView = 'table'; } catch (e) {}
const LR_MINB = 10;
const lrDMY = iso => { if (!iso) return '–'; try { return new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: 'short', year: 'numeric' }); } catch (e) { return '–'; } };
async function lrLoadByMsg() {
  const tok = ++lrByMsgTok, ks = ((lrSum && lrSum.by_type) || []).map(x => x.k).filter(k => LR_TYPES.some(t => t[0] === k)), by = {};
  if (!ks.length) return;
  ks.forEach(k => { by[k] = { since: null, del: null }; });
  const sn = await Promise.all(ks.map(k => lrRetry(() => sb.rpc('lost_booked_since', { p_type: k }), 2)));
  if (tok !== lrByMsgTok) return;
  ks.forEach((k, i) => { const r = sn[i]; if (!r.error && r.data && r.data.total) by[k].since = r.data.total; else if (r.error && !/Level 3/.test(r.error.message || '')) console.warn('lost_booked_since', k, r.error); });
  lrByMsg = by; lrPaintByMsg();
  const dl = await Promise.all(ks.map(k => lrRetry(() => sb.rpc('lost_delivery_report', { p_type: k }), 2)));
  if (tok !== lrByMsgTok) return;
  ks.forEach((k, i) => { const r = dl[i]; if (!r.error && r.data && r.data.total) by[k].del = r.data.total; else if (r.error && !/Level 3/.test(r.error.message || '')) console.warn('lost_delivery_report', k, r.error); });
  lrByMsg = by; lrPaintByMsg();
}
function lrPaintByMsg() {
  const el = document.getElementById('lr-bymsg');
  if (el && typeof lqSel !== 'undefined' && lqSel.tab === 'perf') el.innerHTML = lrByMsgInner();
}
function lrMsgSet(v) {
  lrMsgView = v === 'table' ? 'table' : 'visual';
  try { localStorage.setItem('lr-msg-view', lrMsgView); } catch (e) {}
  lrPaintByMsg();
}
function lrMsgDots(per) { const n = Math.round(per); let h = ''; for (let i = 0; i < 100; i++) h += '<i' + (i < n ? ' class="f"' : '') + '></i>'; return '<div class="lr-bb-dots" aria-hidden="true">' + h + '</div>'; }
function lrMsgCol(k, label, m) {
  const d = (lrByMsg && lrByMsg[k]) || {}, sn = d.since, dl = d.del, c = { y: k };
  const rate = lrMoney && +lrMoney.rate ? +lrMoney.rate : LR_RATE;
  const clients = sn ? sn.sent : m.sent, since = sn ? sn.since : null;
  const per = sn && sn.sent ? sn.since * 100 / sn.sent : 0;
  const reached = dl ? (dl.seen || 0) + (dl.delivered || 0) : null;
  const pct = dl && dl.sent ? Math.round(reached * 100 / dl.sent) : null;
  const cpb = since > 0 && reached != null ? reached * rate / since : null;
  const tag = since != null && since < LR_MINB ? '<span class="lr-bb-pill">Too few to compare</span>' : '';
  const hero = sn ? '<span class="n">' + (Math.round(per * 10) / 10).toFixed(1) + '</span><span class="u">per 100</span>' : '<span class="n">&ndash;</span><span class="u">counting</span>';
  const ofn = sn ? lrNum(since, 'since', c) + ' of ' + lcNum(clients) + ' clients booked or came in' : 'Counting who booked or came in';
  const key = '<span>Reached <b>' + (pct != null ? pct + '%' : '&ndash;') + '</b></span><span>' + (cpb ? '<b>' + lrAed2(cpb) + '</b> a booking' : '<b>' + (sn ? 'No booking yet' : '&ndash;') + '</b>') + '</span>';
  const row = (l, v) => '<div><span>' + l + '</span>' + v + '</div>';
  const paid = lrMoneyBy && lrMoneyBy[k] && lrMoneyBy[k].actual ? '<b>' + lrAed(lrMoneyBy[k].actual.total) + '</b>' : '<b>&ndash;</b>';
  const more = row('Messaged', lrNum(m.sent, 'sent', c)) + row('Reached', reached != null ? lcNum(reached) : '<b>&ndash;</b>') + row('Failed', lrNum(m.failed, 'failed', c)) + row('STOP', lrNum(m.stop, 'stop', c)) +
    row('Wrote back', lrNum(m.replied, 'replied', c)) + row('Paid since', paid) + row('Booked after 31 Oct 2026', sn && sn.late != null ? lrNum(sn.late, 'late', c) : '<b>&ndash;</b>');
  return '<div class="lr-bb-col"><div class="lr-bb-wv">' + lcEsc(label) + '</div><div class="lr-bb-when">Sent ' + lrDMY(m.first) + ' to ' + lrDMY(m.last) + '</div><div class="lr-bb-tags">' + tag + '</div>' +
    '<div class="lr-bb-hero">' + hero + '</div><div class="lr-bb-ofn">' + ofn + '</div>' + (sn ? lrMsgDots(per) : '<div class="lr-bb-dots ph"></div>') +
    '<div class="lr-bb-key">' + key + '</div><details class="lr-bb-more"><summary>More</summary><div class="lr-bb-ml">' + more + '</div></details></div>';
}
function lrByMsgInner() {
  if (!lrSum) return '';
  const tbl = lrMsgView === 'table', types = LR_TYPES.map(([k, l]) => ({ k, l: k === 'due' ? 'Due (the reminder)' : l, m: (lrSum.by_type || []).find(x => x.k === k) })).filter(x => x.m);
  const toggle = '<div class="tp-seg" role="group" aria-label="View"><button type="button" class="' + (tbl ? '' : 'on') + '" onclick="lrMsgSet(\'visual\')">Visual</button><button type="button" class="' + (tbl ? 'on' : '') + '" onclick="lrMsgSet(\'table\')">Table</button></div>';
  const head = '<div class="lr-dhd"><h3>5. By message</h3>' + toggle + '</div><p class="slv-note">Which message did the most? Smoothing is groups 1 and 2, Colour is group 3, Due is everyone else. A client who was sent two different messages is counted under each.</p>';
  if (!types.length) return head + '<p class="slv-muted">Nothing sent yet.</p>';
  if (tbl) return head + lrTable('Message', types.map(x => lrRow('<b>' + lcEsc(x.l) + '</b>', x.m, { y: x.k })));
  return head + '<div class="lr-bb-grp"><div class="lr-bb-gh"><h4>The three October messages</h4><span>Smoothing and Colour carried the welcome-back offer to 31 Oct 2026. Due was a reminder with no offer.</span></div><div class="lr-bb-pair">' + types.map(x => lrMsgCol(x.k, x.l, x.m)).join('') + '</div></div>' +
    '<p class="slv-note">Booked or came in is a ceiling, not proof the message caused it. Per 100 messaged and cost per booking are worked-out figures, so they stay plain. Cost is an estimate at AED ' + (lrMoney && +lrMoney.rate ? (+lrMoney.rate).toFixed(2) : LR_RATE.toFixed(2)) + ' a delivered message. The ones booked after 31 Oct 2026 are counted on their own.</p>';
}
// Did our message arrive? (Kate, 18 Oct 2026). respond.io's delivery status of each message we sent, kept by the nightly sync: seen (read),
// delivered but not read, or accepted but not delivered yet. The failed count is left off the page on purpose (Kate, 21 Oct 2026): it read like our send had
// failed when it is WhatsApp's own status on a message we did send. Visual by default, Table beside it.
// Colours are the page's own: seen = --good, delivered = --accent, not yet = --muted2. Counted per message sent.
const LR_DKEYS = [['seen', 'Seen', 'd-seen'], ['delivered', 'Delivered only', 'd-delivered'], ['sent_only', 'Not delivered yet', 'd-sentonly']];
function lrDelBar(m, scale) {
  const w = k => m.sent ? (100 * (m[k] || 0) / m.sent) : 0;
  return `<span class="lr-dbar" style="width:${Math.max(4, scale)}%">${LR_DKEYS.map(([k, l, c]) => lrSegI(c, l, m[k] || 0, m.sent, w(k))).join('')}</span>`;
}
function lrDelVisual(d) {
  const t = d.total, by = d.by_branch || [], days = d.by_day || [], maxD = Math.max(1, ...days.map(x => x.sent));
  const card = (n, ti, ds, cls, met) => `<div class="ll-card lr-card${cls ? ' ' + cls : ''}"><div class="ll-t">${ti}</div><div class="ll-n">${lrNum(n, met)}</div><div class="ll-d">${ds}</div></div>`;
  const key = `<div class="lr-dkey">${LR_DKEYS.map(([, l, c]) => `<span><i class="${c}"></i>${l}</span>`).join('')}</div>`;
  return `<div class="ll-cards lr-cards">
      ${card(t.seen, 'Seen', lrPct(t.seen, t.sent) + ' of the sent were read', '', 'seen')}
      ${card(t.delivered, 'Delivered only', lrPct(t.delivered, t.sent) + ', arrived but not read yet', '', 'delivered')}
      ${card(t.sent_only, 'Not delivered yet', 'accepted, no delivery report yet', '', 'sent_only')}
    </div>
    <div class="lr-dgrid">
      <div class="lr-dcard"><h4>By branch</h4>
        ${by.map(b => `<div class="lr-drow lr-drow2"><span>${lcEsc(LC_BRANCH[b.k] || b.k)}</span>${lrDelBar(b, 100)}<b>${lrNum(b.sent, 'sent', { b: b.k })} sent</b></div>`).join('') || '<p class="slv-muted">Nothing sent yet.</p>'}
        ${key}</div>
      <div class="lr-dcard"><h4>By day sent</h4>
        ${days.map(x => `<div class="lr-drow lr-drow2"><span>${lcEsc(lrDay(x.k))}</span>${lrDelBar(x, 100 * x.sent / maxD)}<b>${lrNum(x.sent, 'sent', { d: x.k })}</b></div>`).join('') || '<p class="slv-muted">Nothing sent yet.</p>'}
        <p class="slv-note">Each bar is a day: its length is how many went out, the colours are what happened to them. A blank part has no delivery result yet.</p></div>
    </div>`;
}
function lrDelTable(d) {
  const t = d.total, by = d.by_branch || [], days = d.by_day || [];
  const row = (label, m, bold, c) => { const b = v => bold ? `<b>${v}</b>` : v; return `<tr><td>${b(label)}</td><td>${b(lrNum(m.sent, 'sent', c))}</td><td>${b(lrNum(m.seen, 'seen', c))}</td><td>${b(lrNum(m.delivered, 'delivered', c))}</td><td>${b(lrNum(m.sent_only, 'sent_only', c))}</td></tr>`; };
  const head = first => `<thead><tr><th>${first}</th><th>Sent</th><th>Seen</th><th>Delivered only</th><th>Not delivered yet</th></tr></thead>`;
  return `<div class="lr-scroll"><table class="slv-table lr-tbl">${head('Branch')}<tbody>${by.map(b => row(lcEsc(LC_BRANCH[b.k] || b.k), b, false, { b: b.k })).join('')}${row('All', t, true)}</tbody></table></div>
    <h4 class="lr-dh">By day sent</h4>
    <div class="lr-scroll"><table class="slv-table lr-tbl">${head('Day')}<tbody>${days.map(x => row(lcEsc(lrDay(x.k)), x, false, { d: x.k })).join('')}</tbody></table></div>`;
}
function lrDelInner() {
  const d = lrDel;
  if (!d) return '';
  const tbl = lrDelView === 'table', unk = d.total.unknown || 0;
  return `<div class="lr-dhd"><h3>2. Did the message arrive?</h3>
      <div class="tp-seg" role="group" aria-label="View"><button type="button" class="${tbl ? '' : 'on'}" onclick="lrDelSet('visual')">Visual</button><button type="button" class="${tbl ? 'on' : ''}" onclick="lrDelSet('table')">Table</button></div></div>
    <p class="slv-note">Whether the messages reached the phones: seen, delivered, or not delivered yet.</p>
    ${d.total.sent ? (tbl ? lrDelTable(d) : lrDelVisual(d)) : '<p class="slv-muted">Nothing sent yet.</p>'}
    <details class="lr-fold"><summary>How this is counted</summary><p class="slv-note">From respond.io's delivery report for each message, read each night, so a message sent today shows its result tomorrow. A client who replied still counts by what happened to the message.${unk ? ` ${lcNum(unk)} sent message${unk === 1 ? ' has' : 's have'} no report yet and ${unk === 1 ? 'is' : 'are'} left out of the bars.` : ''}</p></details>`;
}
// 6. By branch. Visual is one bar a salon: its length is how many clients were messaged there, the coloured part is how many booked or came in since (the same count as the tile and
// Cost per booking). Table is the report table. Falls back to the table until the bookings count has loaded.
function lrBranchInner() {
  const sb = (lrSince && lrSince.by_branch) || [], tbl = lrBrView === 'table' || !sb.length;
  const rows = LR_BR.map(k => sb.find(x => x.k === k)).filter(Boolean).concat(sb.filter(x => !LR_BR.includes(x.k)));
  const mx = Math.max(1, ...rows.map(b => b.sent || 0));
  const bars = rows.map(b => { const n = b.sent || 0, y = b.since || 0, py = n ? 100 * y / n : 0;
    return `<div class="lr-drow lr-drow2"><span>${lcEsc(LC_BRANCH[b.k] || b.k)}</span><span class="lr-dbar" style="width:${Math.max(4, 100 * n / mx)}%">${lrSegI('d-seen', 'Booked or came in', y, n, py)}${lrSegI('d-sentonly', 'No booking yet', n - y, n, 100 - py)}</span><b>${lrNum(y, 'since', { b: b.k })} of ${lrNum(n, 'sent', { b: b.k })} (${lrPct(y, n)})</b></div>`; }).join('');
  const key = '<div class="lr-dkey"><span><i class="d-seen"></i>Booked or came in</span><span><i class="d-sentonly"></i>No booking yet</span></div>';
  return `<div class="lr-dhd"><h3>6. By branch</h3><div class="tp-seg" role="group" aria-label="View"><button type="button" class="${lrBrView === 'table' ? '' : 'on'}" onclick="lrBrSet('visual')">Visual</button><button type="button" class="${lrBrView === 'table' ? 'on' : ''}" onclick="lrBrSet('table')">Table</button></div></div>
    <p class="slv-note">Which salon got the most out of it?</p>
    ${tbl ? lrTable('Branch', lrBrRows) : `<div class="lr-dcard">${bars}${key}<p class="slv-note">A longer bar is a salon we messaged more. The coloured part is the clients who booked or came in since our message. A ceiling, not proof the message caused it.</p></div>`}`;
}
function lrBrSet(v) {
  lrBrView = v === 'table' ? 'table' : 'visual';
  try { localStorage.setItem('lr-br-view', lrBrView); } catch (e) {}
  const el = document.getElementById('lr-branches');
  if (el) { el.innerHTML = lrBranchInner(); lrSheets(); }
}
function lrDelSet(v) {
  lrDelView = v === 'table' ? 'table' : 'visual';
  try { localStorage.setItem('lr-del-view', lrDelView); } catch (e) {}
  const el = document.getElementById('lr-delivery');
  if (el) el.innerHTML = lrDelInner();
}
// Half-hour slots, one block per day: how the pace actually ran.
function lrSlots(slots) {
  if (!slots.length) return '<p class="slv-muted">Nothing sent yet.</p>';
  const days = {}; slots.forEach(s => { (days[s.d] = days[s.d] || []).push(s); });
  const max = Math.max(1, ...slots.map(s => s.n));
  return Object.keys(days).sort().map(d => {
    const rows = days[d], tot = rows.reduce((a, s) => a + s.n, 0);
    return `<div class="lr-day"><div class="lr-dayh"><b>${lcEsc(lrDay(d))}</b> <span class="slv-note">${lcNum(tot)} sent in ${rows.length} half-hour slot${rows.length === 1 ? '' : 's'}</span></div>
      ${rows.map(s => `<div class="lr-slot"><span class="lr-st">${s.t}</span><span class="lr-bar"><i style="width:${Math.max(2, 100 * s.n / max)}%"></i></span><span class="lr-sn">${lcNum(s.n)}</span></div>`).join('')}</div>`;
  }).join('');
}

// ── Warm or standard? (Kate, 2 Nov 2026) ─────────────────────────────────────────────────────────────────────────────────────────────
// Kate's three questions from the meeting with Coach Emma: which is more effective, what each cost in AED (respond.io bills in USD), and how many clients booked from each.
// One definition, shared with the Wellness Voucher blasts page: the AUDIENCE decides. Warm = her first message went out in wave 1 or 2 (she had written to us in the last
// 12 months, plus the 15 Oct pilot); Standard = wave 3 or 4 (replied 12 to 18 months ago, or no reply seen). The text each side received is listed under it. Counted per
// client from her first message. Booked = booked ahead or already came in since the message, the same count as Booked since the message above.
const lrAed2 = n => 'AED ' + (+n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const lrPer100 = (a, b) => b > 0 ? (100 * a / b).toFixed(1) : '–';
const LR_WS_USD = 0.049;   // USD a marketing message on respond.io, shown beside the AED figures
// The verdict banner (Option B, approved by Kate 2 Nov 2026): who wins on bookings per client messaged, and the three numbers Coach Emma asked for side by side.
// Fewer than 5 clients on a side is too few to name a winner (the rule the Wellness Voucher page uses too). Returns { win, html }.
function lrWSBanner(w, s) {
  const r = (g, k) => (g[k] || 0);
  if (!(r(w, 'since') > 0 || r(s, 'since') > 0)) return { win: '', html: '<div class="ws-verdict ws-flat"><div class="ws-vh">Nothing to compare yet.</div><p class="ws-caution">Nobody has booked or come in from either side.</p></div>' };
  if (r(w, 'since') < 5 || r(s, 'since') < 5) return { win: '', html: `<div class="ws-verdict ws-flat"><div class="ws-vh">Too few to call.</div><p class="ws-caution">${lcNum(r(w, 'since'))} booked or came in from warm and ${lcNum(r(s, 'since'))} from standard. Under 5 on a side is not enough to say which wins.</p></div>` };
  const bw = w.clients ? r(w, 'since') / w.clients : 0, bs = s.clients ? r(s, 'since') / s.clients : 0;
  const win = bw >= bs ? 'warm' : 'standard', Win = win === 'warm' ? 'Warm' : 'Standard';
  const times = (a, b) => Math.min(a, b) > 0 ? `${(Math.max(a, b) / Math.min(a, b)).toFixed(1)} times as many` : '';
  const rw = w.reached ? r(w, 'replied') / w.reached : 0, rs = s.reached ? r(s, 'replied') / s.reached : 0;
  const cpw = r(w, 'since') ? r(w, 'spent_sent') / r(w, 'since') : 0, cps = r(s, 'since') ? r(s, 'spent_sent') / r(s, 'since') : 0;
  const headline = Math.min(bw, bs) > 0 ? `${Win} wins: ${(Math.max(bw, bs) / Math.min(bw, bs)).toFixed(1)} times the bookings per client messaged.` : `${Win} wins: it booked clients and the other side none.`;
  const costX = cpw && cps ? (cpw <= cps ? `warm costs ${Math.round(100 * cpw / cps)}% as much` : `standard costs ${Math.round(100 * cps / cpw)}% as much`) : '';
  const stat = (k, v, x) => `<div class="ws-stat"><div class="k">${k}</div><div class="v">${v}</div><div class="x">${x}</div></div>`;
  return { win, html: `<div class="ws-verdict"><div class="ws-vh">${headline}</div><div class="ws-stats">
      ${stat('Booked or came in, per 100 messaged', `${lrPer100(r(w, 'since'), w.clients)} <s>warm against</s> ${lrPer100(r(s, 'since'), s.clients)} <s>standard</s>`, (bw >= bs ? 'warm: ' : 'standard: ') + times(bw, bs))}
      ${stat('Wrote back, of delivered', `${(100 * rw).toFixed(1)}% <s>warm against</s> ${(100 * rs).toFixed(1)}% <s>standard</s>`, times(rw, rs) ? (rw >= rs ? 'warm: ' : 'standard: ') + times(rw, rs) : '')}
      ${stat('Cost per client who booked or came in', `${cpw ? lrAed2(cpw) : '–'} <s>warm against</s> ${cps ? lrAed2(cps) : '–'} <s>standard</s>`, costX ? costX + ' per booking' : '')}
    </div><p class="ws-caution">The two went to different clients as well as with different texts (the STOP-line text only went to the standard side), so read this as a strong hint, not proof that the text did it.</p></div>` };
}
function lrWSTexts(grp) {
  const t = (lrWS.templates || []).filter(x => x.grp === grp), by = {};
  t.forEach(x => { const m = lrMsg(x.tkey), k = m.nm + ', ' + m.arm; by[k] = (by[k] || 0) + (+x.n || 0); });
  const rows = Object.keys(by).sort((a, b) => by[b] - by[a]).map(k => `${lcEsc(k)} ${lcNum(by[k])}`);
  return rows.length ? rows.join(' · ') : '–';
}
// One side as a card: the booked-or-came-in number big, a bar against the other side (per 100 messaged), then the rest as rows. Every figure with a list behind it opens it.
function lrWSCard(key, g, maxRate, winner) {
  const G = { g: key }, nm = key === 'warm' ? 'Warm' : 'Standard';
  const who = key === 'warm' ? 'Wrote to us in the last 12 months, plus the 15 Oct pilot (waves 1 and 2)' : 'Replied 12 to 18 months ago, or no reply seen (waves 3 and 4)';
  const rate = g.clients ? g.since / g.clients : 0, bar = maxRate > 0 ? Math.max(2, Math.round(100 * rate / maxRate)) : 0;
  const row = (l, v) => `<div class="ws-r"><span>${l}</span><b>${v}</b></div>`, small = t => ` <small>${t}</small>`;
  const back = g.spent_sent > 0 && g.actual > 0 ? 'AED ' + lcNum(Math.round(g.actual / g.spent_sent)) : '–';
  const backD = g.spent_delivered > 0 && g.actual > 0 ? 'AED ' + lcNum(Math.round(g.actual / g.spent_delivered)) : '';
  return `<div class="ws-card${winner === true ? ' ws-won' : winner === false ? ' ws-lost' : ''}"><div class="ws-hd"><h4>${nm}</h4>${winner === true ? '<span class="ws-win">Winner</span>' : ''}</div>
    <div class="ws-who">${who}</div>
    <div class="ws-big">${lrNum(g.since, 'ws_since', G)}</div><div class="ws-bigl">booked or came in, of ${lrNum(g.clients, 'ws_clients', G)} clients messaged (${lrPer100(g.since, g.clients)} per 100)</div>
    <div class="ws-bar"><i style="width:${bar}%"></i></div>
    ${row('Delivered', lrNum(g.reached, 'ws_reached', G) + small(lrPct(g.reached, g.clients)))}
    ${row('Wrote back', lrNum(g.replied, 'ws_replied', G) + small(lrPct(g.replied, g.reached) + ' of delivered'))}
    ${row('STOP', lrNum(g.stop, 'ws_stop', G) + small(lrPct(g.stop, g.clients)))}
    ${row('Booked ahead', lrNum(g.ahead, 'ws_ahead', G) + small(lcNum(g.appts) + ' appointments'))}
    ${row('Already came in', lrNum(g.done, 'ws_done', G))}
    ${row('Spent on messages', lrAed(g.spent_sent) + small('USD ' + lcNum(Math.round(g.msgs * LR_WS_USD))))}
    ${row('If only delivered are charged', lrAed(g.spent_delivered))}
    ${row('Paid at the till since', lrAed(g.actual) + small(lcNum(g.visited) + ' clients'))}
    ${row('AED back per AED 1 spent', back + (backD ? small(backD + ' delivered only') : ''))}
    <div class="ws-txt"><b>Text they got:</b> ${lrWSTexts(key)}</div></div>`;
}
function lrWSInner() {
  const g = lrWS && lrWS.groups, w = g && g.warm, s = g && g.standard;
  if (!w || !s) return '';
  const rate = +lrWS.rate || LR_RATE, ban = lrWSBanner(w, s);
  const maxRate = Math.max(w.clients ? w.since / w.clients : 0, s.clients ? s.since / s.clients : 0);
  const types = (lrWS.by_type || []).slice().sort((a, b) => (a.qtype > b.qtype ? 1 : a.qtype < b.qtype ? -1 : a.grp === 'warm' ? -1 : 1));
  const qn = q => (typeof LQ_TYPES !== 'undefined' && LQ_TYPES[q]) ? LQ_TYPES[q][0] : q;
  const story = (lrWS.templates || []).filter(x => /_story$/.test(x.tkey)).reduce((a, x) => a + (+x.n || 0), 0);
  const plainStd = (lrWS.templates || []).filter(x => x.grp === 'standard' && !/_(story|v2_stop)$/.test(x.tkey)).reduce((a, x) => a + (+x.n || 0), 0);
  const flags = [];
  if (story) flags.push(`<b>Story</b> (${lcNum(story)} clients, the 15 Oct pilot): it went to the warm side, but nobody has said whether its text counts as a warm template, so it sits with Warm by audience.`);
  if (plainStd) flags.push(`${lcNum(plainStd)} client${plainStd === 1 ? '' : 's'} on the standard side got the plain Standard text with no STOP line, counted as Standard by audience.`);
  return `<div class="lr-dhd"><h3>Warm or standard?</h3></div>
    <p class="slv-note">Which was more effective, what each cost, and how many clients booked. Warm went to clients who had written to us in the last 12 months, Standard to the colder ones. Spend is in AED at AED ${rate.toFixed(2)} a message (about USD ${LR_WS_USD}).</p>
    ${ban.html}
    <div class="ws-cols">${lrWSCard('warm', w, maxRate, ban.win ? ban.win === 'warm' : null)}${lrWSCard('standard', s, maxRate, ban.win ? ban.win === 'standard' : null)}</div>
    <details class="lr-fold"><summary>By message: Colour, Due and Smoothing inside each side</summary>
      <div class="lr-scroll"><table class="slv-table lr-tbl"><thead><tr><th>Message</th><th>Side</th><th>Clients</th><th>Delivered</th><th>Wrote back</th><th>STOP</th><th>Booked or came in</th><th>Paid at the till</th></tr></thead><tbody>
        ${types.map(x => { const G = { g: x.grp, y: x.qtype }; return `<tr><td>${lcEsc(qn(x.qtype))}</td><td>${x.grp === 'warm' ? 'Warm' : 'Standard'}</td><td>${lrNum(x.clients, 'ws_clients', G)}</td><td>${lrNum(x.reached, 'ws_reached', G)}</td><td>${lrNum(x.replied, 'ws_replied', G)}</td><td>${lrNum(x.stop, 'ws_stop', G)}</td><td>${lrNum(x.since, 'ws_since', G)}</td><td>${lrAed(x.actual)}</td></tr>`; }).join('')}
      </tbody></table></div></details>
    ${flags.length ? `<p class="slv-note"><b>Not clear-cut:</b> ${flags.join(' ')}</p>` : ''}
    <details class="lr-fold"><summary>How this is worked out</summary>
      <p class="slv-note">A client is Warm when her first message went out in wave 1 or 2 and Standard when it went out in wave 3 or 4, the wave rule from the To message tab. A resend queued later does not move her. Booked or came in is the same count as Booked since the message. Spent on messages is every message respond.io called sent at AED ${rate.toFixed(2)}; the delivered-only line counts the messages WhatsApp delivered, the likelier invoice. Paid at the till is everything she has paid since her first message, deposits, vouchers and courses left out, and some of those clients may have come anyway. The Wellness Voucher blasts page uses the same warm and standard idea for the 3rd and 4th blast.</p>
    </details>`;
}

// Sub-entries under Performance report in the "On this page" rail (Kate, 21 Oct 2026): the report runs for several screens, so each of its
// sections gets a link under the Performance report entry. Drawn only in the sidebar rail (lost-queue.css shows them from 1400px; below
// that the rail is a row of chips), removed when another tab opens (lqShowTab) and redrawn on every paint, so a section that is not
// there (no delivery or deposit data yet) has no link. The lit entry follows the scroll.
const LR_SUBS = [['lr-type', 'Which message'], ['lr-totals', '1. The campaign so far'], ['lr-delivery', '2. Did the message arrive?'], ['lr-deposits', '3. Booked ahead'], ['lr-money', '4. Money from the bookings'],
  ['lr-bymsg', '5. By message'], ['lr-branches', '6. By branch'], ['lr-days', '7. By day sent'], ['lr-slots', '8. Send times'], ['lr-log', '9. Send log'], ['lr-more', 'More on October']];
let lrSpy = null;
function lrRailClear() {
  document.querySelectorAll('#lostListsContent .side-sub').forEach(n => n.remove());
  if (lrSpy) { window.removeEventListener('scroll', lrSpy); lrSpy = null; }
  lrCurSection = '';
}
function lrGoSection(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function lrRailSubs() {
  lrRailClear();
  const a = document.querySelector('#lostListsContent .side-nav a[data-t="perf"]');
  const subs = LR_SUBS.filter(([id]) => document.getElementById(id));
  if (!a || !subs.length) return;
  const nav = document.createElement('div');
  nav.className = 'side-sub'; nav.setAttribute('role', 'group'); nav.setAttribute('aria-label', 'Performance report sections');
  nav.innerHTML = subs.map(([id, l]) => `<a href="#${id}" data-s="${id}" onclick="event.preventDefault();lrGoSection('${id}')">${l}</a>`).join('');
  a.insertAdjacentElement('afterend', nav);
  // the lit entry is the last section whose top has passed just under the pinned header
  const spy = () => {
    let cur = subs[0][0];
    subs.forEach(([id]) => { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top <= 150) cur = id; });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = subs[subs.length - 1][0];   // the end of the page lights the last one
    nav.querySelectorAll('a').forEach(x => x.classList.toggle('on', x.dataset.s === cur));
    // the address names the section she is reading (#lr-money), and is bare again at the very top
    const sec = window.scrollY < 120 ? '' : cur;
    if (sec !== lrCurSection) { lrCurSection = sec; if (typeof trSyncUrl === 'function') trSyncUrl(sec || null); }
  };
  lrSpy = spy;   // ten getBoundingClientRect reads per scroll event, cheap enough without a throttle
  window.addEventListener('scroll', lrSpy, { passive: true });
  // A link that names a section (#lr-money) opens there, once, after the first paint (the hash is read when this file loads: the boot rewrites the address)
  if (!lrHashDone) {
    lrHashDone = true;
    if (LR_HASH0 && subs.some(([id]) => id === LR_HASH0)) setTimeout(() => { lrGoSection(LR_HASH0); }, 150);
  }
  spy();
}
// The two notices that open the October report (Kate, 9 Nov 2026). The first is Coach Emma's ruling of 4 Nov. The second is the clients to exempt from the 31 Oct end date: the October
// terms were not set up before the blast went out, so some clients booked beyond 31 Oct. The counts are lost_after_deadline(): next appointment after 31 Oct and not in since our first message.
function lrNotices() {
  const lt = lrLate, o = lt && lt.offer, d = lt && lt.due;
  const ex = lt ? `<div class="lr-ex"><span>Colour or Smoothing<small>booked after 31 Oct without using the welcome-back rate, of ${lcNum(o.clients)} messaged</small></span><em>${lrNum(o.late || 0, 'late_offer')}</em>
      <span>Due only<small>booked after 31 Oct, of ${lcNum(d.clients)} messaged</small></span><em>${lrNum(d.late || 0, 'late_due')}</em></div>
    <p class="slv-note">${lcNum(o.late_came || 0)} more Colour or Smoothing clients and ${lcNum(d.late_came || 0)} more Due clients booked past 31 Oct but had already come in, so they are not in these counts. Tap a number to open the names.</p>` : '<p class="slv-note">The counts are loading.</p>';
  return `<div class="lr-notice"><b>Read these with one caution</b><p>Lost Clients blasts, 15 to 19 Oct. The figures move every day. The October reminder text went to Lost Clients, people already past due, not to clients who were due, so it was the wrong message for that group.</p></div>
    <div class="lr-notice"><b>Exempt from the 31 Oct end date</b><p>The October terms and conditions were not set up before the blast went out, so some clients booked beyond 31 Oct. These are the clients to exempt. Counted as: next appointment after 31 Oct and not in since our first message.</p>${ex}</div>`;
}
// Every report table is the shared Google Sheets table (Kate, 30 Nov 2026: "same for Oct 2026 blasts"): sort and filter by condition and by values on every heading, a sticky heading row, and a total row
// that follows the filter. The report is drawn as plain tables first; lrSheets then turns each one into a TRSheet table in place (the send log and the lists that open from a figure have their own).
// No filter: the total row as the report worked it out. A filter on: the sum of the rows left, with the Reply rate worked out again; any other ratio shows a dash rather than a wrong figure.
const lrsText = h => { const d = document.createElement('div'); d.innerHTML = h == null ? '' : h; return (d.textContent || '').replace(/\s+/g, ' ').trim(); };
const lrsNum = h => { const m = /-?\d[\d,]*\.?\d*/.exec(lrsText(h)); return m ? parseFloat(m[0].replace(/,/g, '')) : 0; };
const lrsIsNum = t => /^(AED\s*)?-?[\d,]+(\.\d+)?%?$/.test(t) || /^[\d,]+(\.\d+)?\s*\(.*\)$/.test(t);
function lrOffsets() {
  const side = document.querySelector('#lostListsContent .lg-side'), mast = document.getElementById('topbar'), root = document.documentElement.style;
  const edge = mast && getComputedStyle(mast).position === 'fixed' ? Math.max(0, Math.round(mast.getBoundingClientRect().bottom)) : 0;
  const nav = side && side.querySelector('.side-nav'), row = !!(nav && getComputedStyle(nav).display === 'flex' && getComputedStyle(side).position === 'sticky');
  const top = row ? (parseFloat(getComputedStyle(side).top) || edge) : edge;
  root.setProperty('--sx-top', (top + (row ? side.offsetHeight : 0)) + 'px');
}
window.addEventListener('resize', () => { if (document.getElementById('lqHost')) lrOffsets(); });
function lrSheets() {
  if (!window.TRSheet) return;
  let n = 0;
  document.querySelectorAll('#lqHost table.lr-tbl:not(.lr-logt)').forEach(tb => {
    const heads = [...tb.querySelectorAll('thead th')].map(th => th.textContent.trim()), trs = [...tb.querySelectorAll('tbody tr')];
    if (!heads.length || !trs.length || trs.some(tr => tr.children.length !== heads.length)) return;   // a table with detail rows keeps its own drawing
    const all = trs.map(tr => ({ c: [...tr.children].map(td => td.innerHTML), tot: tr.classList.contains('tot') || /^all\b/i.test(lrsText(tr.children[0].innerHTML)) }));
    const data = all.filter(r => !r.tot), tot = all.filter(r => r.tot)[0], id = 'lrs' + (++n);
    const isNum = heads.map((h, i) => { const v = data.map(r => lrsText(r.c[i])).filter(x => x && x !== '–'); return v.length > 0 && v.filter(lrsIsNum).length >= v.length * 0.6; });
    const cols = heads.map((h, i) => {
      const tx = r => lrsText(r.c[i]);
      return { k: 'c' + i, l: h, t: isNum[i] ? 'num' : 'txt', raw: isNum[i] ? r => { const v = lrsNum(r.c[i]); return isNaN(v) ? -1e12 : v; } : tx, disp: tx, cell: r => r.c[i] };
    });
    const iSent = heads.findIndex(h => /^sent$/i.test(h)), iRep = heads.findIndex(h => /^replied$/i.test(h));
    tb.id = id; tb.className = ''; tb.parentNode.className = 'lr-tw2';
    const old = TRSheet.get(id);
    const T = TRSheet.table({ id, el: '#' + id, rows: () => data, cols, total: tot ? rs => {
      const Tn = TRSheet.get(id), o = {};
      if (!(Tn && Object.keys(Tn.f || {}).length)) { heads.forEach((h, i) => { o['c' + i] = tot.c[i]; }); return o; }
      const S = heads.map((h, i) => isNum[i] ? rs.reduce((a, r) => a + lrsNum(r.c[i]), 0) : 0);
      heads.forEach((h, i) => {
        o['c' + i] = i === 0 ? `Total of the ${lcNum(rs.length)} ${rs.length === 1 ? 'row' : 'rows'} shown`
          : !isNum[i] ? '' : /rate|share|%|per /i.test(h) ? (/^reply rate$/i.test(h) && iSent >= 0 && iRep >= 0 ? lrPct(S[iRep], S[iSent]) : '–')
          : (Math.round(S[i]) === S[i] ? lcNum(S[i]) : String(Math.round(S[i] * 100) / 100));
      });
      return o;
    } : undefined });
    if (old && old.f) { T.f = old.f; T.sort = old.sort; }
    T.draw();
  });
}
function lrPaint() {
  const host = document.getElementById('lqHost');
  if (!host) return;
  lrRailClear();
  if (lrErr || !lrSum) { host.innerHTML = `<p class="slv-muted">${lcEsc(lrErr || 'No report yet.')}</p>`; return; }
  const s = lrSum, t = s.totals || {}, byB = s.by_branch || [];
  const typeRows = LR_TYPES.map(([k, l]) => { const m = (s.by_type || []).find(x => x.k === k); return m ? lrRow(`<b>${lcEsc(l)}</b>`, m, { y: k }) : null; }).filter(Boolean);
  const waveRows = (s.by_wave || []).map(w => lrRow(`<b>Wave ${w.k || '?'}</b>`, w, { w: w.k || 0 }));
  const msgRows = (s.by_message || []).map(m => { const x = lrMsg(m.k); return lrRow(`${lcEsc(x.nm)} <span class="ll-tag">${lcEsc(x.arm)}</span>`, m, { t: m.k }); });
  const brRows = LR_BR.map(b => byB.find(x => x.k === b)).filter(Boolean).map(m => lrRow(lcEsc(LC_BRANCH[m.k] || m.k), m, { b: m.k }))
    .concat(byB.filter(x => !LR_BR.includes(x.k)).map(m => lrRow(lcEsc(m.k), m, { b: m.k })));
  const dayRows = (s.by_day || []).map(d => lrRow(lcEsc(lrDay(d.k)), d, { d: d.k }));
  host.innerHTML = `
    <div class="ll-fresh">
      <span class="ll-chip">Real sends only, test messages are left out</span>
      <span class="ll-chip">Replies, STOP and blocked are read <b>each night</b></span>
      <span class="ll-chip">Report made <b>${lcEsc(lrTime(s.at))}</b></span>
      <button type="button" class="ll-chip lq-refresh" onclick="lrRenderPerf(true)" title="Ask again">Refresh</button>
    </div>
    ${lrNotices()}
    <section class="lr-sec" id="lr-type"><div class="lr-dhd"><h3>Which message</h3>
      <div class="tp-seg" role="group" aria-label="Message">${[['all', 'All']].concat(LR_TYPES.map(([k, l]) => [k, k === 'due' ? 'Due' : l])).map(([k, l]) => `<button type="button" class="${lrType === k ? 'on' : ''}" onclick="lrSetType('${k}')">${l}</button>`).join('')}</div></div>
      <p class="slv-note">${lrType === 'all' ? 'Pick one message to see every number on this page for that message alone.' : `Showing <b>${lcEsc(lrTypeName())}</b> only, everything below. Pick All to see the three together.`}</p>
    </section>
    <section class="lr-sec" id="lr-totals"><h3>1. The campaign so far${lrType === 'all' ? '' : `: ${lcEsc(lrTypeName())}`}</h3><p class="slv-note">How many we sent and what came back.</p>${lrTiles(t)}</section>
    ${lrDel ?`<section class="lr-sec" id="lr-delivery">${lrDelInner()}</section>` : ''}
    ${lrDep ? `<section class="lr-sec" id="lr-deposits">${lrDepInner()}</section>` : ''}
    ${lrMoney ? `<section class="lr-sec" id="lr-money">${lrMoneyInner()}</section>` : ''}
    <section class="lr-sec" id="lr-bymsg">${lrByMsgInner()}</section>
    <section class="lr-sec" id="lr-branches">${(lrBrRows = brRows.concat(lrRow('<b>All</b>', t, {})), lrBranchInner())}</section>
    <section class="lr-sec" id="lr-days"><h3>7. By day sent</h3><p class="slv-note">What happened on each send day?</p>${lrTable('Day', dayRows.concat(lrRow('<b>All</b>', t, {})))}</section>
    <section class="lr-sec" id="lr-slots"><h3>8. Send times</h3><p class="slv-note">When the messages went out, in half hours (Dubai time). To change the pace, use Pace on the To message tab.</p>${lrSlots(s.by_slot || [])}</section>
    <section class="lr-sec" id="lr-log"><h3>9. Send log</h3>
      <div class="lc-tools ll-tools">
        <select class="ll-sel" aria-label="Wave" onchange="lrSet('wave',this.value)">${[['all', 'All waves'], ['1', 'Wave 1'], ['2', 'Wave 2'], ['3', 'Wave 3'], ['4', 'Wave 4']].map(([v, l]) => `<option value="${v}"${lrSel.wave === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <select class="ll-sel" aria-label="Branch" onchange="lrSet('branch',this.value)"><option value="all">All branches</option>${LR_BR.map(b => `<option value="${b}"${lrSel.branch === b ? ' selected' : ''}>${lcEsc(LC_BRANCH[b] || b)}</option>`).join('')}</select>
        <select class="ll-sel" aria-label="Status" onchange="lrSet('status',this.value)">${[['all', 'Every status'], ['sent', 'Sent'], ['queued', 'Queued'], ['failed', 'Failed'], ['skipped', 'Skipped']].map(([v, l]) => `<option value="${v}"${lrSel.status === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <span class="lr-multi" id="lrOutWrap">${lrOutMulti()}</span>
        <select class="ll-sel" aria-label="Next appointment" onchange="lrSet('after',this.value)">${[['all', 'Any next appointment'], ['after', 'Next appointment after 31 Oct'], ['offer', 'After 31 Oct, got the offer'], ['pending', 'After 31 Oct, got the offer, not in yet']].map(([v, l]) => `<option value="${v}"${lrSel.after === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <input type="search" class="ll-search" placeholder="Search name or last 4 digits" value="${lcEsc(lrSel.q)}" oninput="lrSearch(this.value)">
        <span style="flex:1"></span>
        <span class="lq-btns">
          <button type="button" class="tglr lc-btn" onclick="lrSaveLog('xlsx')" title="Download the log for these filters, with the message for each">XLSX</button>
          <button type="button" class="tglr lc-btn" onclick="lrSaveLog('csv')" title="Download the log for these filters, with the message for each">CSV</button>
        </span>
        <span id="lrNote" class="slv-note" style="display:inline"></span>
      </div>
      <div id="lrLog"></div>
    </section>
    <details class="lr-fold lr-more" id="lr-more"><summary>More on October</summary><div id="lr-more-in">
      ${lrWS && lrType === 'all' ? `<section class="lr-sec" id="lr-warm">${lrWSInner()}</section>` : ''}
      <section class="lr-sec" id="lr-waves"><h3>By wave</h3>${lrTable('Wave', waveRows.concat(lrRow('<b>All</b>', t, {})))}</section>
      <section class="lr-sec" id="lr-messages"><h3>By message version</h3>${lrTable('Message', msgRows)}
        <p class="slv-note">The versions were not split at random: each went out in its own stretch of time (see First sent and Last sent), and the STOP line went only to waves 3 and 4, the colder clients, so the text and the audience move together (Warm or standard above). Reply rate here is replies over messages sent, and a message that was never delivered cannot be answered, so read the gap between versions as a hint, not a result.</p></section>
    </div></details>
`;
  lrPaintLog();
  lrRailSubs();
  lrOffsets(); lrSheets();
}

// The Outcome filter, with how many clients are in each (counted for the other filters in force). Redrawn with every page of the log.
const LR_OUT_ORDER = ['booked_nodep', 'booked_dep', 'done', 'rescheduled', 'late', 'cancelled', 'stop'];
// Pick one outcome or several (Kate, 26 Oct 2026), "–" (no outcome yet) among them so it can be left out of a select-all. Nothing ticked = every outcome.
// The server takes the picks as a comma list; 'none' is the clients with no outcome yet.
let lrOutOpen = false;
const LR_OUT_ALL = LR_OUT_ORDER.concat(['none']);
const lrOutName = k => k === 'none' ? '– No outcome yet' : LR_OUT[k][0];
function lrOutMulti() {
  const pk = lrSel.outcomes, lab = !pk.length ? 'Every outcome' : pk.length === 1 ? lrOutName(pk[0]).replace(/^– /, '') : `${pk.length} outcomes`;
  const cnt = k => lrOutcomes[k] != null ? ` <span class="slv-note">${lcNum(lrOutcomes[k])}</span>` : '';
  return `<button type="button" class="ll-sel lr-multi-btn" aria-haspopup="true" aria-expanded="${lrOutOpen}" onclick="lrOutToggle(event)">${lcEsc(lab)}</button>
    ${lrOutOpen ? `<div class="lr-multi-pop" role="group" aria-label="Outcome">
      ${LR_OUT_ALL.map(k => `<label><input type="checkbox" ${pk.includes(k) ? 'checked' : ''} onchange="lrOutPick('${k}',this.checked)"> <span>${lcEsc(lrOutName(k))}</span>${cnt(k)}</label>`).join('')}
      <div class="lr-multi-ft"><button type="button" class="tglr lc-btn" onclick="lrOutAll()">Tick all</button><button type="button" class="tglr lc-btn" onclick="lrOutClear()">Clear</button></div></div>` : ''}`;
}
function lrOutDraw() { const w = document.getElementById('lrOutWrap'); if (w) w.innerHTML = lrOutMulti(); }
function lrOutToggle(e) { if (e) e.stopPropagation(); lrOutOpen = !lrOutOpen; lrOutDraw(); }
function lrOutChanged() { lrSel.page = 1; lrOpen = {}; lrOutDraw(); lrRefreshLog(); }
function lrOutPick(k, on) { lrSel.outcomes = LR_OUT_ALL.filter(x => x === k ? on : lrSel.outcomes.includes(x)); lrOutChanged(); }
function lrOutAll() { lrSel.outcomes = LR_OUT_ALL.slice(); lrOutChanged(); }
function lrOutClear() { lrSel.outcomes = []; lrOutChanged(); }
document.addEventListener('click', e => { if (lrOutOpen && !(e.target.closest && e.target.closest('#lrOutWrap'))) { lrOutOpen = false; lrOutDraw(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && lrOutOpen) { lrOutOpen = false; lrOutDraw(); } });
// Its own column (Kate, 26 Oct 2026): a red pill for every client whose next appointment is after 31 Oct, the date the welcome-back rate ends (terms, section 6:
// booked and scheduled on or before 31 Oct). The tooltip says whether her message carried the offer.
function lrLateCell(r) {
  if (!r.next || r.next <= LR_DEADLINE) return '<span class="slv-muted">–</span>';
  // she already came in after our message (the rate could be used on that visit), so this later booking is her next visit, not a booking that missed the deadline
  if (r.came) return `<span class="ll-tag" title="She came in on ${lcEsc(lrDay(r.came))}, within the offer. This is her next visit.">Came in ${lcEsc(lrDay(r.came).replace(/^\w+ /, ''))}</span>`;
  return `<span class="ll-tag lr-bad lr-late" title="Her next appointment is after 31 Oct, when the welcome-back rate ends, and she has not come in since our message${r.offer ? '' : '. Her messages had no offer'}">After 31 Oct</span>`;
}
function lrOutcomeCell(r) {
  const o = LR_OUT[r.outcome];
  if (!o) return '<span class="slv-muted">–</span>';
  const when = r.next && (r.outcome === 'booked_nodep' || r.outcome === 'booked_dep' || r.outcome === 'rescheduled' || r.outcome === 'late') ? ` <span class="slv-note">${r.outcome === 'rescheduled' ? 'now ' : ''}${lcEsc(lrDay(r.next))}</span>` : '';
  return `<span class="ll-tag ${o[1]}">${o[0]}</span>${when}`;
}
function lrStatus(r) {
  if (r.status === 'sent') return '<span class="ll-tag sent">Sent</span>';
  if (r.status === 'queued' || r.status === 'sending') return '<span class="ll-tag">Queued</span>';
  return `<span class="ll-tag lr-bad" title="${lcEsc(r.error || '')}">${r.status === 'failed' ? 'Failed' : 'Skipped'}</span>`;
}
// The eight columns of the send log, shared with the pop-ups so a list opened from a number reads like the log under it (Kate, 26 Oct 2026):
// Branch (sticky), Client, Status, Outcome, After 31 Oct, Wave, Message, Sent, Messages to her (how many blast messages she was sent, 1 or 2).
function lrLogCells(r) {
  const m = lrMsg(r.tkey), when = r.d ? `${lcEsc(lrDay(r.d))} <span class="lr-t">${lcEsc(r.t)}</span>` : `<span class="slv-note">${r.qd ? 'queued ' + lcEsc(r.qd) : 'not sent yet'}</span>`;
  return `<td>${lcEsc(LC_BRANCH[r.branch] || r.branch)}</td><td>${lrWho(r)}${lrChat(r.cid)}</td><td>${lrStatus(r)}</td><td>${lrOutcomeCell(r)}</td>
      <td>${lrLateCell(r)}</td><td>${r.wave || '–'}</td><td>${lcEsc(m.nm)} <span class="ll-tag">${lcEsc(m.arm)}</span></td><td>${when}</td><td>${r.msgs || '–'}</td>`;
}
const LR_LOG_HEAD = '<th>Branch</th><th>Client</th><th>Status</th><th>Outcome</th><th>After 31 Oct</th><th>Wave</th><th>Message</th><th>Sent</th><th title="How many messages we sent her">Messages to her</th>';
function lrPaintLog() {
  const el = document.getElementById('lrLog');
  if (!el) return;
  const per = lrSel.per, pages = Math.max(1, Math.ceil(lrTotal / per)), p = Math.min(lrSel.page, pages);
  const rows = lrRowsPage.map(r => {
    const m = lrMsg(r.tkey), open = !!lrOpen[r.id], when = r.d ? `${lcEsc(lrDay(r.d))} <span class="lr-t">${lcEsc(r.t)}</span>` : `<span class="slv-note">queued ${lcEsc(r.qd || '')}</span>`;
    const flags = [r.replied ? 'Replied' : '', r.blocked ? 'Blocked' : ''].filter(Boolean).join(', ');
    return `<tr class="lr-row${open ? ' open' : ''}" onclick="lrToggle(${r.id})">${lrLogCells(r)}</tr>
      ${open ? `<tr class="lr-text"><td colspan="9"><div class="lq-bubble">${lcEsc(r.text || '')}</div>${r.error ? `<div class="slv-note lr-bad">${lcEsc(r.error)}</div>` : ''}<div class="slv-note">Template ${lcEsc(r.tkey)} · queued ${lcEsc(r.qd || '')}${r.by ? ' by ' + lcEsc(r.by) : ''}${r.message_id ? ' · respond.io message ' + lcEsc(r.message_id) : ''}${flags ? ' · ' + flags : ''}</div></td></tr>` : ''}`;
  }).join('');
  // Prev and Next only when there is more than one page; the rows-a-page choice whenever the log is longer than the shortest page.
  const perSel = lrTotal > 10 ? `<select class="ll-sel" aria-label="Rows a page" onchange="lrPer(this.value)">${[10, 20, 50, 100].map(n => `<option value="${n}"${lrSel.per === n ? ' selected' : ''}>${n} rows</option>`).join('')}</select>` : '';
  const pager = lrTotal > 10 ? `<div class="lr-pager">${pages > 1 ? `<button type="button" class="tglr lc-btn" ${p <= 1 ? 'disabled' : ''} onclick="lrGo(${p - 1})">‹ Prev</button>
    <span class="slv-note">Page ${lcNum(p)} of ${lcNum(pages)}</span><button type="button" class="tglr lc-btn" ${p >= pages ? 'disabled' : ''} onclick="lrGo(${p + 1})">Next ›</button>` : ''}${perSel}</div>` : '';
  lrOutDraw();
  const byClient = lrSel.outcomes.length > 0;
  el.innerHTML = `<p class="slv-note">${byClient ? `${lcNum(lrTotal)} client${lrTotal === 1 ? '' : 's'}, one row each (the latest message she was sent)` : `${lcNum(lrTotal)} message${lrTotal === 1 ? '' : 's'}`}${lrTotal ? `, newest first. Click a row to read what she was sent.` : ''}</p>
    ${lrTotal ? `<div class="lr-scroll"><table class="slv-table lr-tbl lr-logt"><thead><tr>${LR_LOG_HEAD}</tr></thead><tbody>${rows}</tbody></table></div>${pager}` : '<p class="slv-muted">Nothing matches these filters.</p>'}`;
}

// The whole log for the current filters, 500 at a time, with the text of each message.
async function lrSaveLog(kind) {
  if (typeof lgxBuild !== 'function') return;
  lrNote('Getting the log…');
  const out = [];
  for (let off = 0; ; off += 500) {
    const { data, error } = await lrFetchPage(off, 500);
    if (error || !data) { console.error(error); lrNote('The log did not download. Try again.'); return; }
    out.push(...(data.rows || []));
    lrNote(`Getting the log… ${lcNum(out.length)} of ${lcNum(data.total)}`);
    if (!data.rows || data.rows.length < 500 || out.length >= data.total) break;
  }
  const head = ['Date sent', 'Time sent (Dubai)', 'Wave', 'Branch', 'Message', 'Version', 'Template', 'Client', 'Phone', 'Status', 'Error', 'Outcome', 'Next appointment', 'Came in since the message', 'Got the offer', 'Replied', 'Booked', 'STOP', 'Blocked', 'Message sent', 'Queued at', 'Queued by', 'respond.io message', 'respond.io chat'];
  const yn = v => v ? 'Yes' : 'No';
  const lines = out.map(r => { const m = lrMsg(r.tkey);
    return [r.d || '', r.t || '', r.wave || '', LC_BRANCH[r.branch] || r.branch, m.nm, m.arm, r.tkey, r.client, r.phone || r.last4, r.status, r.error || '', (LR_OUT[r.outcome] || [''])[0], r.next || '', r.came || '', yn(r.offer), yn(r.replied), yn(r.booked), yn(r.stop), yn(r.blocked), r.text || '', r.qd || '', r.by || '', r.message_id || '', r.cid ? LR_RESP + r.cid : '']; });
  const built = lgxBuild({ sheets: [{ name: 'Send log', blocks: [{ cols: head.map(h => ({ label: h, fmt: 'text' })), rows: lines.map(l => ({ cells: l })) }] }] });
  const slug = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const name = ['lost-clients-send-log', lrSel.wave !== 'all' ? 'wave-' + lrSel.wave : '', lrSel.branch !== 'all' ? slug(LC_BRANCH[lrSel.branch] || lrSel.branch) : '',
    lrType !== 'all' ? lrType : '', lrSel.status !== 'all' ? lrSel.status : '', lrSel.outcomes.length ? lrSel.outcomes.join('-').replace(/_/g, '-') : '', lrSel.after !== 'all' ? 'after-31-oct' + (lrSel.after === 'offer' ? '-offer' : lrSel.after === 'pending' ? '-offer-not-in-yet' : '') : '', lrSel.q.trim() ? 'search' : '', new Date().toISOString().slice(0, 10)].filter(Boolean).join('-');
  if (kind === 'xlsx') lgxSave(lgxXlsxBlob(built), name + '.xlsx');
  else lgxSave(new Blob(['﻿' + lgxCsv(built[0])], { type: 'text/csv;charset=utf-8' }), name + '.csv');
  lrNote(`Saved ${lcNum(lines.length)} rows as ${kind.toUpperCase()}`);
}

// ── The names behind a number (Kate, 26 Oct 2026) ────────────────────────────────────────────────────────────────────────────────
// Any figure drawn by lrNum opens a list of the clients in it: lost_drill(metric, wave, branch, message, day, type) answers with the same
// filters as the row the figure sits in, and the page's own message pick (Which message) narrows it too. One row per message for the message
// counts (sent, replied, STOP, failed, seen ...), one row per client for the client counts (booked, deposit, came in, the outcomes).
const LR_DRILL = { sent: 'Sent', replied: 'Replied', booked: 'Clients booked', appts: 'Clients with an appointment booked', stop: 'STOP', failed: 'Failed', queued: 'Still queued',
  skipped: 'Skipped', blocked: 'Blocked', seen: 'Seen', delivered: 'Delivered, not read yet', sent_only: 'Not delivered yet', paid: 'Deposit paid',
  need: 'Deposit likely needed, not paid', none: 'No deposit needed, short service', today: 'Booked for today', nodep: 'No deposit needed', unpaid: 'Not paid yet',
  since: 'Booked since the message', ahead: 'Booked ahead, to 31 Oct', late: 'Booked after 31 Oct, outside the offer', done: 'Already came in', actual: 'Paid at the till since the message', came: 'Came in and paid', proj: 'Projected spend, booked from today on',
  late_offer: 'Booked after 31 Oct, offer not used (Colour / Smoothing)', late_due: 'Booked after 31 Oct (Due only)',
  ws_clients: 'Clients messaged', ws_reached: 'Delivered or seen', ws_replied: 'Wrote back', ws_stop: 'STOP', ws_since: 'Booked or came in since the message', ws_ahead: 'Booked ahead', ws_done: 'Already came in' };
let lrDrillEl = null, lrDrillFrom = null;
function lrDrillClose() {
  if (lrDrillEl) lrDrillEl.remove();
  lrDrillEl = null; document.body.classList.remove('lr-modal-open');
  if (lrDrillFrom && document.contains(lrDrillFrom)) lrDrillFrom.focus();
  lrDrillFrom = null;
}
function lrDrillTitle(d) {
  const bits = [LR_DRILL[d.dm] || d.dm];
  if (d.dg) bits.push(d.dg === 'warm' ? 'Warm' : 'Standard');
  if (d.dw != null) bits.push(+d.dw ? 'Wave ' + d.dw : 'No wave');
  if (d.db) bits.push(LC_BRANCH[d.db] || d.db);
  if (d.dt) { const x = lrMsg(d.dt); bits.push(x.nm + ', ' + x.arm); }
  if (d.dd) bits.push(lrDay(d.dd));
  if (d.dk) { const sp = LR_SPLIT.find(x => x[0] === d.dk); bits.push(sp ? sp[1] : d.dk); }
  const ty = d.dy || (lrType !== 'all' ? lrType : ''), tn = (LR_TYPES.find(t => t[0] === ty) || [, ''])[1];
  if (tn) bits.push(tn);
  return bits.join(' · ');
}
// The list's columns for TRSheet (Kate, 30 Nov 2026: sticky heading row and Google Sheets filters, same as the November lists): the same nine columns and cells as the send log.
const lrStTx = r => r.status === 'sent' ? 'Sent' : r.status === 'queued' || r.status === 'sending' ? 'Queued' : r.status === 'failed' ? 'Failed' : 'Skipped';
const lrLateTx = r => !r.next || r.next <= LR_DEADLINE ? '–' : r.came ? 'Came in ' + lrDay(r.came).replace(/^\w+ /, '') : 'After 31 Oct';
const lrDrillCols = () => {
  const br = r => LC_BRANCH[r.branch] || r.branch || '', ms = r => { const m = lrMsg(r.tkey); return m.nm + ' ' + m.arm; };
  return [
    { k: 'br', l: 'Branch', t: 'txt', raw: br, disp: br, cell: r => lcEsc(br(r)) },
    { k: 'cl', l: 'Client', t: 'txt', raw: r => r.client || '', disp: r => r.client || '', cell: r => lrWho(r) + lrChat(r.cid) },
    { k: 'st', l: 'Status', t: 'txt', raw: lrStTx, disp: lrStTx, cell: lrStatus },
    { k: 'ou', l: 'Outcome', t: 'txt', raw: r => (LR_OUT[r.outcome] || ['–'])[0], disp: r => (LR_OUT[r.outcome] || ['–'])[0], cell: lrOutcomeCell },
    { k: 'af', l: 'After 31 Oct', t: 'txt', raw: lrLateTx, disp: lrLateTx, cell: lrLateCell },
    { k: 'wv', l: 'Wave', t: 'txt', raw: r => String(r.wave || '–'), disp: r => String(r.wave || '–'), cell: r => String(r.wave || '–') },
    { k: 'ms', l: 'Message', t: 'txt', raw: ms, disp: ms, cell: r => { const m = lrMsg(r.tkey); return `${lcEsc(m.nm)} <span class="ll-tag">${lcEsc(m.arm)}</span>`; } },
    { k: 'sn', l: 'Sent', t: 'date', raw: r => r.d || '', disp: r => r.d ? lrDay(r.d) : 'not sent yet', cell: r => r.d ? `${lcEsc(lrDay(r.d))} <span class="lr-t">${lcEsc(r.t)}</span>` : `<span class="slv-note">${r.qd ? 'queued ' + lcEsc(r.qd) : 'not sent yet'}</span>` },
    { k: 'mg', l: 'Messages to her', t: 'num', raw: r => +r.msgs || 0, disp: r => String(+r.msgs || 0), cell: r => String(r.msgs || '–') }
  ];
};
const LR_MONEY_LISTS = ['actual', 'came', 'proj'];
// The columns of a money list (lost_money_drill): who, where, which message, and the AED that adds up to the figure she opened.
function lrMoneyCols(metric) {
  const br = r => LC_BRANCH[r.branch] || r.branch || '', ms = r => (LR_TYPES.find(t => t[0] === r.qtype) || [, r.qtype || ''])[1];
  const base = [
    { k: 'br', l: 'Branch', t: 'txt', raw: br, disp: br, cell: r => lcEsc(br(r)) },
    { k: 'cl', l: 'Client', t: 'txt', raw: r => r.client || '', disp: r => r.client || '', cell: r => `<b>${lcEsc(r.client || '')}</b>` },
    { k: 'ms', l: 'Message', t: 'txt', raw: ms, disp: ms, cell: r => lcEsc(ms(r)) }
  ];
  if (metric === 'proj') return base.concat([
    { k: 'nx', l: 'Next visit', t: 'date', raw: r => r.next_d || '', disp: r => r.next_d ? lrDay(r.next_d) : '', cell: r => r.next_d ? lcEsc(lrDay(r.next_d)) : '–' },
    { k: 'ap', l: 'Appointments', t: 'num', raw: r => +r.appts || 0, disp: r => String(+r.appts || 0), cell: r => String(r.appts || 0) },
    { k: 'un', l: 'Unpriced services', t: 'num', raw: r => +r.unpriced || 0, disp: r => String(+r.unpriced || 0), cell: r => String(r.unpriced || 0) },
    { k: 'pj', l: 'Projected', t: 'num', raw: r => +r.proj || 0, disp: r => lrAed(r.proj), cell: r => lrAed(r.proj) }
  ]);
  return base.concat([
    { k: 'sn', l: 'First message', t: 'date', raw: r => r.d || '', disp: r => r.d ? lrDay(r.d) : '', cell: r => r.d ? lcEsc(lrDay(r.d)) : '–' },
    { k: 'dy', l: 'Visit days', t: 'num', raw: r => +r.days || 0, disp: r => String(+r.days || 0), cell: r => String(r.days || 0) },
    { k: 'ld', l: 'Last visit', t: 'date', raw: r => r.last_d || '', disp: r => r.last_d ? lrDay(r.last_d) : '', cell: r => r.last_d ? lcEsc(lrDay(r.last_d)) : '–' },
    { k: 'sp', l: 'Spent', t: 'num', raw: r => +r.spent || 0, disp: r => lrAed(r.spent), cell: r => lrAed(r.spent) }
  ]);
}
function lrDrillBody(res) {
  const rows = res.rows || [];
  if (!rows.length) return '<p class="slv-muted">Nobody to show.</p>';
  if (window.TRSheet) return '<div class="lr-scroll lr-dws"><table id="lrDmTbl"></table></div><div class="sx-pg" id="lrDmPg"></div>';
  return `<div class="lr-scroll"><table class="slv-table lr-tbl lr-logt"><thead><tr>${LR_LOG_HEAD}</tr></thead><tbody>${rows.map(r => `<tr>${lrLogCells(r)}</tr>`).join('')}</tbody></table></div>`;
}
async function lrDrillOpen(el) {
  const d = el.dataset;
  lrDrillClose();
  lrDrillFrom = el;
  const box = document.createElement('div');
  box.className = 'lr-modal'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', lrDrillTitle(d));
  box.innerHTML = `<div class="lr-modal-box"><div class="lr-modal-hd"><div><h3>${lcEsc(lrDrillTitle(d))}</h3><p class="slv-note" id="lrDrillSub">Loading…</p></div>
    <button type="button" class="tglr lc-btn" data-lr-close>Close</button></div><div class="lr-modal-body" id="lrDrillBody"></div></div>`;
  box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-lr-close]')) lrDrillClose(); });
  document.body.appendChild(box); document.body.classList.add('lr-modal-open');
  lrDrillEl = box;
  const closeBtn = box.querySelector('[data-lr-close]'); if (closeBtn) closeBtn.focus();
  const ty = d.dy || (lrType !== 'all' ? lrType : null);
  // A figure on the Warm or standard? table carries its side (data-dg): lost_ws_drill answers with the same row shape (migrations/lost_warm_standard.sql).
  const money = LR_MONEY_LISTS.includes(d.dm);   // Actual, Came in and Projected spend: lost_money_drill (migrations/lost_money_drill.sql), the same rules as lost_campaign_money
  const { data, error } = money ? await sb.rpc('lost_money_drill', { p_metric: d.dm, p_branch: d.db || 'all', p_type: ty, p_bucket: d.dk || null })
    : d.dg ? await sb.rpc('lost_ws_drill', { p_metric: String(d.dm).replace(/^ws_/, ''), p_grp: d.dg, p_type: d.dy || null })
    : await sb.rpc('lost_drill', { p_metric: d.dm, p_wave: d.dw != null ? +d.dw : null, p_branch: d.db || 'all', p_tkey: d.dt || null, p_day: d.dd || null, p_type: ty });
  if (lrDrillEl !== box) return;   // closed, or another one opened, while it loaded
  const sub = box.querySelector('#lrDrillSub'), bd = box.querySelector('#lrDrillBody');
  if (error || !data) { console.error(error); sub.textContent = 'The list did not load. Close this and try again.'; return; }
  const n = data.total || 0, rows = (data.rows || []).length;
  sub.textContent = `${lcNum(n)} ${data.per_client ? 'client' : 'message'}${n === 1 ? '' : 's'}${n > rows ? `, the first ${lcNum(rows)} shown` : ''}${data.money ? `, ${lrAed(data.sum)} in all. VAT included, refunds taken off.` : data.per_client ? '. A client who was sent more than one message is listed once.' : ''}`;
  bd.innerHTML = lrDrillBody(data);
  if (window.TRSheet && (data.rows || []).length) TRSheet.table({ id: 'lrdm', el: '#lrDmTbl', limit: 10, rows: () => data.rows, cols: data.money ? lrMoneyCols(d.dm) : lrDrillCols(), after: (T, rs) => TRSheet.pager('#lrDmPg', T, rs, data.per_client ? 'clients' : 'messages') }).draw();   // 10 rows at first, Rows 10, 20, 50, 100 (Kate, 30 Nov 2026)
}
document.addEventListener('click', e => { const n = e.target.closest && e.target.closest('.lr-num'); if (n) { e.stopPropagation(); lrDrillOpen(n); } });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && lrDrillEl) { lrDrillClose(); return; }
  const n = e.target.closest && e.target.closest('.lr-num');
  if (n && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); lrDrillOpen(n); }
});
