/* ============================================================
   TARA ROSE LADIES SALON — Dashboard Scripts
   dashboard.js
   ============================================================ */

// ── CONSTANTS & CONFIG ──────────────────────────────────────

const SUPA_URL = 'https://gvijxenafoowajqktqvd.supabase.co';
const SUPA_KEY = 'sb_publishable_e5o0vPayb-6552oARTeu7Q_KoqfT7xO';
const sb = supabase.createClient(SUPA_URL, SUPA_KEY);

// TRS One Source of Truth doctrine sets Rebooking Rate at 70+ (Treatment stays 20, see TARGETS);
// the dashboard was still scoring against the old 20/45. Raised effective September
// 2026 — a month before that was never actually asked to clear the new bar, so it
// keeps reading against the old one. Reference is whichever period is selected
// (dateTo), falling back to today before a range is picked. Kate, 14 Sep 2026.
const TARGET_CUTOVER_ISO = '2026-09-01';
function isPostTargetCutover() {
  const ref = (typeof dateTo !== 'undefined' && dateTo) ? dateTo : new Date();
  return dateToIso(ref) >= TARGET_CUTOVER_ISO;
}
const TARGETS = {
  // The avg-bill targets are AED amounts. Bahrain has none of its own yet, and a
  // peg-converted UAE figure would be a guess at Bahrain's pricing, so on the
  // Bahrain view they are unset and those rows drop out; the % targets hold.
  // The UAE figures on their own: the Podium Race reads each person against theirs, so a
  // UAE stylist keeps her aim on the UAE + Bahrain view (Kate, 8 Oct 2026).
  hairAvgBillUAE: 650, beautyAvgBillUAE: 200,
  get hairAvgBill()   { return (typeof isBahrainView === 'function' && (isBahrainView() || isGroupView())) ? null : this.hairAvgBillUAE; },
  get beautyAvgBill() { return (typeof isBahrainView === 'function' && (isBahrainView() || isGroupView())) ? null : this.beautyAvgBillUAE; },
  // Kate, 16 Oct 2026: 85% booked and busy is the sweet spot for both teams (it was hair 80, beauty 70). Over 100%
  // is clients turned away and under 60% is revenue left on the table, so a bigger figure is not a better one:
  // see UTIL_BAND and utilBand() beside aggregateUtilisation.
  retailPct: 12, hairUtilPct: 85, beautyUtilPct: 85,
  // Treatment stays at 20 (Coach Emma's figure all along); the 30 that came in with the
  // September cutover was reversed on 7 Oct 2026 (Kate). Rebooking keeps its cutover.
  treatmentPct: 20,
  get rebookPct()    { return isPostTargetCutover() ? 70 : 45; },
};

// Complaint alerts (email and WhatsApp) link to one complaint: ?view=complaintlog&cid=<id> (Kate, 29 Oct 2026). The address bar is rewritten on the
// first move, so the id is taken here, at load; complaints.js opens that record once the list is on screen. Only the id travels, no client details.
try { window.TRS_CID = Number(new URLSearchParams(location.search).get('cid')) || 0; } catch (e) { window.TRS_CID = 0; }

// The standing ratio targets as ONE function (audit 18 Oct 2026, P5-14): ledger-targets.js used to carry its own copy of these five
// and the two had to be kept in step by hand. `ym` ('YYYY-MM') is the month the caller is drawing, for the rebooking cutover; the
// other four do not move by month. The average bills are the UAE figures on purpose (TARGETS.hairAvgBill is null on a Bahrain view).
function benchmarkTargets(ym) {
  return {
    rebookPct:     (ym && ym >= TARGET_CUTOVER_ISO.slice(0, 7)) ? 70 : 45,
    treatmentPct:  TARGETS.treatmentPct,
    retailPct:     TARGETS.retailPct,
    hairAvgBill:   TARGETS.hairAvgBillUAE,
    beautyAvgBill: TARGETS.beautyAvgBillUAE,
  };
}

// `color` is the dark-theme/decorative-dot pastel; `colorLight` is the same hue darkened
// for use as a light-mode graph fill (same pattern as hairColor/beautyColor elsewhere —
// a flat pastel bar reads as too matingkad against the light-theme cream background).
const BRANCH_INFO = {
  KCA: { name: 'Khalifa City A', color: '#FFD4D9', colorLight: '#C2506D' },
  SAA: { name: 'Saadiyat',     color: '#C4B5FD', colorLight: '#7C5CD4' },
  MC:  { name: 'Motor City',   color: '#99F6E4', colorLight: '#0F8A72' },
  AQ:  { name: 'Al Quoz',      color: '#FF9B9B', colorLight: '#A32D2D' },
  FRT: { name: 'Fratelli',     color: '#EEF3C7', colorLight: '#BA7517' },
  // Marasy (Kate, 14 Oct 2026): a former branch, Phorest data 1 Jul 2021 to 24 Dec 2022 (its closing date is unproven,
  // so the chip just says Marasy). Treated exactly like Fratelli: see CLOSED_BRANCHES.
  MRY: { name: 'Marasy',       color: '#A5D8FF', colorLight: '#2B7BB9' },
  // Tara Rose Salon Bahrain: its own Phorest business, BHD, 10% VAT. country 'BH'
  // keeps it out of every UAE list below; it is shown only as its own selection.
  BAH: { name: 'Bahrain',      color: '#FDE68A', colorLight: '#B45309', country: 'BH' },
};

// Fratelli closed ~May 2026 and will never sync new data again. It stays in
// BRANCH_INFO so old records (still tagged branch=FRT) resolve a name/color, but every
// "All Branches" expansion below uses ACTIVE_BRANCHES instead so it stops appearing in
// dropdowns, the hero branch list, branch charts, and freshness checks. Kate, 2026-08-04.
// Closed branches (Kate, 14 Oct 2026). A chip for one is offered whenever the window on screen touches any of its open
// days, last day included, so 2026 so far still has Fratelli (it traded until 22 May) and 2022 has Marasy, and a year it
// had not opened in has neither. While the window touches them their rows count in the figures, as Fratelli's always did.
const CLOSED_BRANCHES = {
  FRT: { first: '2023-11-06', last: '2026-05-22' },   // first = its first ledger day; Phorest starts 1 Apr 2024
  MRY: { first: '2021-07-01', last: '2022-12-24' },
};
const UAE_ACTIVE = Object.keys(BRANCH_INFO).filter(b => !CLOSED_BRANCHES[b] && BRANCH_INFO[b].country !== 'BH');
const BH_BRANCHES = Object.keys(BRANCH_INFO).filter(b => BRANCH_INFO[b].country === 'BH');
// The live branches of whichever country is on screen: the four UAE branches, or
// Bahrain alone once its chip is picked. Mutated in place by syncCountry() (never
// reassigned), so every page that expands "all" through it follows the country
// without its own change. The chip row and the URL read UAE_ACTIVE instead.
const ACTIVE_BRANCHES = UAE_ACTIVE.slice();

// Fratelli (Kate, 9 Oct 2026), now every closed branch (14 Oct 2026): offered while the window on screen overlaps its
// open days, in the UAE view. The 9 Oct rule offered Fratelli only when the window ENDED by 22 May 2026, so "2026 so far"
// lost it although it traded for five months of it, and 2022 offered it before it existed.
function closedOffered(code) {
  const c = CLOSED_BRANCHES[code];
  // Over the Years sets years against years, so every closed branch is always on offer there (its Period chips are greyed).
  if (c && typeof CURRENT_VIEW !== 'undefined' && (CURRENT_VIEW === 'overyears' || CURRENT_VIEW === 'complaints' || CURRENT_VIEW === 'complaintsdetail' || CURRENT_VIEW === 'complaintlog')) return !isBahrainView();   // Client Complaints is all-time notes, so Marasy is always there too
  // The Group (UAE + Bahrain) offers them too (Kate, 18 Oct 2026: "wala rin dyan ang Fratelli", "add Marasy to all dashboards, lalo
  // na All time"): they are UAE branches, so the Group's UAE side counts them, and the totals already held their rows.
  return !!c && typeof dateFrom !== 'undefined' && !!dateFrom && !!dateTo
    && dateToIso(dateFrom) <= c.last && dateToIso(dateTo) >= c.first
    && !isBahrainView();
}

// Tara Rose Salon Bahrain (branch BAH) is a separate Phorest business, trading in
// BHD with 10% VAT, and its rows land in the same tables as the UAE branches. "All
// Branches" has always meant "no branch filter at all", so the day BAH rows arrive
// they would be added straight into the AED totals with no error. Every loader
// below therefore keeps the UAE branches only (FRT included, for its old records);
// Bahrain is read through its own view instead. Kate, 30 Sep 2026.
const UAE_BRANCHES = Object.keys(BRANCH_INFO).filter(b => BRANCH_INFO[b].country !== 'BH');
// Bahrain view = every selected code is a Bahrain branch. Picking Bahrain replaces
// the UAE selection rather than joining it, so the two currencies never meet.
function isBahrainView() {
  return typeof sel !== 'undefined' && sel.branch.length > 0 && sel.branch.every(b => BH_BRANCHES.includes(b));
}
// Group (Kate, 30 Sep 2026): UAE and Bahrain together, in one currency picked on
// the page (AED or BHD). Both are pegged to the US dollar (AED 3.6725, BHD 0.376),
// so one fixed rate converts every day of history the same way. It is All Branches
// plus this flag, so every page that already understands "all" works unchanged,
// and it applies on the four pages built for Bahrain; anywhere else "all" stays
// the UAE, in AED.
const BHD_TO_AED = 3.6725 / 0.376;
const GROUP_VIEWS = new Set(['dashboard', 'branchperf', 'ledgerFinancials', 'team']);
let GROUP_MODE = false;
// Kate, 30 Sep 2026: the Group reads in AED, split UAE | Bahrain, rather than offering a
// BHD version of the UAE. Kept as a variable so the conversion code stays general.
const GROUP_CUR = 'AED';
function isGroupView() {
  return GROUP_MODE && typeof sel !== 'undefined' && sel.branch.includes('all')
    && (typeof CURRENT_VIEW === 'undefined' || !CURRENT_VIEW || GROUP_VIEWS.has(CURRENT_VIEW) || CURRENT_VIEW === 'reviews');   // Google Reviews is back on All = UAE + Bahrain (Kate, 25 Nov 2026); it is not in GROUP_VIEWS because it has no currency
}
// Kate, 3 Oct 2026: Bahrain can be read in AED as well as its own BHD, at the same
// fixed rate, on the same four pages as the Group (the others keep BHD and hide the
// switch). Remembered per browser in trs-bahcur.
let BAH_CUR = 'BHD';
try { if (localStorage.getItem('trs-bahcur') === 'AED') BAH_CUR = 'AED'; } catch (e) {}
function bahCurPage() { return typeof CURRENT_VIEW === 'undefined' || !CURRENT_VIEW || GROUP_VIEWS.has(CURRENT_VIEW) || CURRENT_VIEW === 'services'; }   // Service Rankings reads Bahrain in BHD or AED (Kate, 18 Nov 2026)
function bahInAed() { return BAH_CUR === 'AED' && isBahrainView() && bahCurPage(); }
function setBahCur(v) {
  BAH_CUR = v === 'AED' ? 'AED' : 'BHD';
  try { localStorage.setItem('trs-bahcur', BAH_CUR); } catch (e) {}
}
function scopeCodes() { return isBahrainView() ? BH_BRANCHES : isGroupView() ? UAE_BRANCHES.concat(BH_BRANCHES) : UAE_BRANCHES; }
// One cache entry per country and currency, so no window is ever served in the
// wrong one.
function scopeKey() { return isBahrainView() ? (bahInAed() ? 'BH|AED|' : 'BH|') : isGroupView() ? `G|${GROUP_CUR}|` : ''; }
// Every money column the Group view converts, across the tables these pages read.
// Counts, clients, units and hours are left alone; jsonb is handled below.
const MONEY_COLS = ['services_ex_vat','services_total','courses_ex_vat','courses_total','products_ex_vat',
  'products_total','total_ex_vat','total_total','avg_spend_ex_vat','avg_spend_total',       // phorest_staff_daily
  'treatment_aed',                                                                         // branch_staff_daily
  'hair_sales','retail_total','treatments_total','beauty_sales','beauty_retail','total',   // daily_data
  'net_take','hair_retail','treatments','col_take',                                        // weekly_totals
  'services_net','services_vat','courses_net','courses_vat','products_net','products_vat',  // financial_totals
  'sales_net','sales_vat','sales_total','vouchers_sold_total','paid_into_account_total','vouchers_used_total',
  'memberships_used_total','account_used_total','non_revenue_total','sundries_total','pay_cash','pay_card',
  'pay_stripe','pay_tabby_link','total_banked','vat_service_net','vat_service_vat','vat_service_total',
  'vat_product_net','vat_product_vat','vat_product_total'];
// branch_staff_daily's "total" is a client count, not money: only daily_data's is.
const MONEY_SKIP = { branch_staff_daily: new Set(['total']) };
function toGroupCurrency(rows) {
  const to = isGroupView() ? GROUP_CUR : bahInAed() ? 'AED' : null;
  if (!to) return rows;
  return rows.map(r => {
    const from = BH_BRANCHES.includes(r.branch) ? 'BHD' : 'AED';
    if (from === to) return r;
    const f = from === 'BHD' ? BHD_TO_AED : 1 / BHD_TO_AED;
    const skip = ('ncr' in r || 'rebooked' in r) ? MONEY_SKIP.branch_staff_daily : null;   // a ledger row
    const o = { ...r };
    MONEY_COLS.forEach(k => {
      if (o[k] == null || (skip && skip.has(k))) return;
      const n = Number(o[k]); if (isFinite(n)) o[k] = n * f;
    });
    if (o.payment_types && typeof o.payment_types === 'object')
      o.payment_types = Object.fromEntries(Object.entries(o.payment_types).map(([k, v]) => [k, (Number(v) || 0) * f]));
    if (o.cashbook && typeof o.cashbook === 'object')
      o.cashbook = Object.fromEntries(Object.entries(o.cashbook).map(([k, v]) =>
        [k, (v && typeof v === 'object') ? { ...v, total: (Number(v.total) || 0) * f } : v]));
    return o;
  });
}
function syncCountry() {
  let want = isBahrainView() ? BH_BRANCHES : isGroupView() ? UAE_ACTIVE.concat(BH_BRANCHES) : UAE_ACTIVE;
  let closed = [];
  // A closed branch (Fratelli, Marasy) is a live code while it is picked, and, on All Branches, whenever the window on screen touches
  // its open days (Kate, 14 Oct 2026: "add MRY sa org pulse, everywhere applicable"). The totals already counted its rows; now
  // every branch list, card and chart on the page names it too, so the parts add up to the total. The Ledgers pages read one
  // ledger month, not the window, so there it is only live when picked.
  if (!isBahrainView() && typeof sel !== 'undefined') {
    const all = sel.branch.includes('all') && !(typeof LEDGER_VIEWS !== 'undefined' && LEDGER_VIEWS.has(CURRENT_VIEW));
    closed = Object.keys(CLOSED_BRANCHES).filter(c => sel.branch.includes(c) || (all && closedOffered(c)));
    // UAE side first, then the closed branches, Bahrain last (the chip row's order).
    want = isGroupView() ? UAE_ACTIVE.concat(closed, BH_BRANCHES) : want.concat(closed);
  }
  if (ACTIVE_BRANCHES.join() !== want.join()) ACTIVE_BRANCHES.splice(0, ACTIVE_BRANCHES.length, ...want);
}
// The currency every money figure is printed in: BHD on the Bahrain view.
// What "all" is called on screen: the Group names both countries.
function allLabel() { return isGroupView() ? 'All · UAE + Bahrain' : 'UAE Branches'; }
function CUR() { return isBahrainView() ? (bahInAed() ? 'AED' : 'BHD') : isGroupView() ? GROUP_CUR : 'AED'; }
const keepUae = rows => { syncCountry(); const codes = scopeCodes(); return toGroupCurrency((rows || []).filter(r => codes.includes(r.branch))); };

const SCOLS = ['#FFD4D9','#FF9B9B','#C4B5FD','#99F6E4','#EEF3C7','#FFB6C1','#B5EAD7','#FFDAC1'];
const MONTH_ORDER = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const rankColors  = ['gold','silver','bronze'];
const rankSymbols = ['🥇','🥈','🥉'];

// ── STATE ───────────────────────────────────────────────────

let allData = [];
let charts  = {};
const sel   = { branch: ['all'] };
let pendingSel = { branch: ['all'] }; // buffered branch selection — applied only on Save
// A branch= in the address bar sets the filter before anything renders. It is the
// only one of the four URL controls with no stored counterpart — the branch
// selection has never survived a reload — so there is nothing here for it to beat,
// only a default to replace. Comma-separated codes or "all"; anything that is not
// a live branch code is dropped, and a list with nothing left in it falls back to
// All Branches. FRT is not a live code, so an old link naming Fratelli lands on
// All Branches rather than on a branch that stopped syncing in May. Kate, 4 Sep 2026.
try {
  const u = window.trsParam ? trsParam('branch') : new URLSearchParams(location.search).get('branch');
  if (u === 'group') GROUP_MODE = true;   // sel.branch stays ['all']
  else if (u && u !== 'all') {
    const asked = u.split(',').map(x => x.trim().toUpperCase());
    let picked = asked.filter(x => UAE_ACTIVE.includes(x) || CLOSED_BRANCHES[x]);   // a closed branch is dropped again by paintFilterChips unless the window touches its open days
    if (!picked.length) picked = asked.filter(x => BH_BRANCHES.includes(x));
    if (picked.length) { sel.branch = picked; pendingSel.branch = [...picked]; }
  }
} catch (e) { /* no URL to read — All Branches stands */ }
let dateFrom = null; // JS Date object
let dateTo   = null; // JS Date object

// collapsible section open/close state (persists across re-renders)
const sectionState = {};

// daily rows cache — set during daily-mode render, used by aggByBranch
let currentDailyRows = [];

// Services + Clients state
// DEAD as of 2026-08-14 — Service Rankings and Top Clients read the masthead's
// shared sel.branch now, so these two private branch selections have no callers,
// and neither do _svcBranches / _buildBranchDrop / _toggleSvcBranch / toggleDrop
// further down. Left in place rather than deleted mid-flight; the point of this
// note is that re-wiring them would put the dashboard back to three disagreeing
// notions of "the current branch". Delete the lot, don't revive it.
const svcSel = { branch: ['all'] };
const cliSel = { branch: ['all'] };

// ── THEME ───────────────────────────────────────────────────

function toggleTheme() { (window.trsThemeSwap || (f => f()))(toggleThemeNow); }
function toggleThemeNow() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
  // The label names where the button TAKES you, not where you are — the page
  // starts light with the button reading "Dark". It was inverted, so one press
  // turned the page dark and left the button still saying "Dark".
  const lbl = document.getElementById('themeLbl');
  if (lbl) lbl.textContent = dark ? 'Dark' : 'Light';
  try { localStorage.setItem('trs-theme', dark ? 'light' : 'dark'); } catch (e) {}
  applyLogoForTheme();
  postReviewsTheme();
  // The gate used to be `if (charts.length)`, which worked only because the KPI
  // page owned two canvases. It draws its branch columns in the page's own type
  // now, so it holds no charts at all and the gate silently stopped re-rendering
  // the one view whose colours are chosen in JS. Re-render whenever the KPI view
  // is the one on screen. Kate, 2026-08-14.
  const kpi = document.getElementById('view-dashboard');
  if ((kpi && kpi.style.display !== 'none') || Object.keys(charts).length) renderDashboard();
  // Branch Performance keeps its Chart.js instances in its own registry, and
  // their axis/tooltip colours are chosen in JS at draw time — so they have to be
  // redrawn too, or a theme switch leaves four charts in the old palette. Redraw
  // only, no data reload: nothing about the figures changed.
  if (typeof bpRedrawForTheme === 'function') bpRedrawForTheme();
  if (typeof cmpRedrawForTheme === 'function') cmpRedrawForTheme();
  if (typeof w13RedrawForTheme === 'function') w13RedrawForTheme();
  if (typeof prdRedrawForTheme === 'function') prdRedrawForTheme();
  if (typeof gadsRedrawForTheme === 'function') gadsRedrawForTheme();
  if (typeof madsRedrawForTheme === 'function') madsRedrawForTheme();
  if (typeof mspendRedrawForTheme === 'function') mspendRedrawForTheme();
  if (typeof tsRedrawForTheme === 'function') tsRedrawForTheme();
  if (typeof webRedrawForTheme === 'function') webRedrawForTheme();
  if (typeof socRedrawForTheme === 'function') socRedrawForTheme();
}
// Google Reviews iframe: send it the theme (it has no toggle of its own) and size
// it to its content so the dashboard page is the only scrollbar. postMessage, not
// contentDocument, because file:// treats the iframe as another origin.
function postReviewsTheme() {
  const f = document.getElementById('reviewsFrame');
  if (f && f.contentWindow) f.contentWindow.postMessage({ type: 'trs-theme', theme: document.documentElement.getAttribute('data-theme') }, '*');
  // Staff Performance frame (performance/?embed=1) follows the same toggle.
  const sp = document.getElementById('spfFrame');
  if (sp && sp.contentWindow) sp.contentWindow.postMessage({ type: 'trs-theme', theme: document.documentElement.getAttribute('data-theme') }, '*');
  // Wellness Voucher Performance (same origin): it reads the theme on load and listens for this.
  const wv = document.getElementById('wvperfFrame');
  if (wv && wv.contentWindow) wv.contentWindow.postMessage({ type: 'trs-theme', theme: document.documentElement.getAttribute('data-theme') }, location.origin);
}
// Wellness Voucher Performance reports its own height after each draw (same origin).
window.addEventListener('message', e => {
  const w = document.getElementById('wvperfFrame');
  if (!w || e.source !== w.contentWindow || e.origin !== location.origin || !e.data) return;
  if (e.data.type === 'trs-wvperf-height' && e.data.h > 0) w.style.height = e.data.h + 'px';
  // Kate, 21 Oct 2026: its "On this page" rail, the same builder as Google Reviews' (ids wv-*, shell wvShell).
  if (e.data.type === 'trs-wvperf-sections') drawReviewsRail(e.data.items, { doc: 'wvDoc', side: 'wvSide', shell: 'wvShell', re: /^wv-[a-z]+$/ });
});
window.addEventListener('message', e => {
  const f = document.getElementById('reviewsFrame');
  if (!f || e.source !== f.contentWindow || !e.data) return;
  if (e.data.type === 'trs-reviews-ready') postReviewsTheme();
  if (e.data.type === 'trs-reviews-height' && e.data.h > 0) f.style.height = e.data.h + 'px';
  if (e.data.type === 'trs-reviews-ready') { postReviewsScroll(); postReviewsBranch(); }
  if (e.data.type === 'trs-reviews-sections') drawReviewsRail(e.data.items);
  // Kate, 14 Oct 2026: a page number in the frame keeps the pager under your finger. The frame says how far the layout moved;
  // it is the dashboard that scrolls, and at once, not smoothly (the page has smooth scrolling on).
  if (e.data.type === 'trs-reviews-scrollby' && isFinite(+e.data.dy) && +e.data.dy) window.scrollBy({ top: +e.data.dy, behavior: 'instant' });
});
// Kate, 14 Oct 2026: the "On this page" rail for Google Reviews. The frame reports its sections (id, label, top inside the
// frame) on every height change; the nav is rebuilt only when the list itself changes, so a link is never swapped under a
// click, and each section gets an empty anchor over the frame at its top, which is all lgJump() and spy() need.
function drawReviewsRail(items, o) {
  o = o || { doc: 'rvDoc', side: 'rvSide', shell: 'rvShell', re: /^rv-[a-z]+$/ };   // Google Reviews by default; Wellness Voucher Performance passes its own
  const doc = document.getElementById(o.doc), side = document.getElementById(o.side), shell = document.getElementById(o.shell);
  if (!doc || !side || !shell) return;
  items = Array.isArray(items) ? items.filter(i => i && o.re.test(i.id) && isFinite(+i.top)) : [];
  shell.classList.toggle('rv-norail', items.length < 2);
  // Kate, 22 Oct 2026 (renamed Wellness Voucher Message and Email Blasts on 23 Oct): this is the last entry of Wellness Voucher Performance's rail (Level 3 and up); it opens that page
  // rather than scrolling, and spy() leaves it out (a.side-go).
  const goBlast = o.side === 'wvSide' && typeof trsPageOpen === 'function' && trsPageOpen('wvblast', TRS_LEVEL, TRS_EXTRA);
  const nav = side.querySelector('.side-nav'), sig = items.map(i => i.id + '|' + i.label).join(';') + (goBlast ? '|blast' : '');
  if (nav && nav.dataset.sig !== sig) {
    nav.dataset.sig = sig;
    nav.innerHTML = '<div class="side-k">On this page</div>' + items.map(i =>
      `<a href="#${i.id}" onclick="lgJump(event,'${i.id}')">${escapeHtml(i.label)}</a>`).join('') +
      (goBlast ? `<a class="side-go" href="/?view=wvblast" onclick="if(!trsPlain(event))return;event.preventDefault();showView('wvblast', null)">Wellness Voucher Message and Email Blasts</a>` : '');
  }
  doc.querySelectorAll('.rv-anchor').forEach(a => { if (!items.some(i => i.id === a.id)) a.remove(); });
  items.forEach(i => {
    let a = document.getElementById(i.id);
    if (!a) { a = document.createElement('i'); a.id = i.id; a.className = 'rv-anchor'; doc.appendChild(a); }
    a.style.top = Math.round(+i.top) + 'px';
  });
  if (typeof spy === 'function') spy();
}
// Kate, 8 Oct 2026: Google Reviews no longer has its own Branch, Recency and profile
// window. It reads the masthead's Branch and Period bar like the other report pages
// (the sticky bar, and the Filters sheet on a phone), and this hands the frame what is
// picked: the branch codes (UAE Branches = the four, All = those and Bahrain) and the
// window (from null = all time), with a label for the count line. The frame keeps only
// what is specific to reviews (rating, staff, comments, search) behind its Refine bar.
// Named postReviewsBranch since 1 Oct, when it only carried the branch.
function postReviewsBranch() {
  const f = document.getElementById('reviewsFrame');
  if (!f || !f.contentWindow || typeof sel === 'undefined' || typeof dateFrom === 'undefined' || !dateFrom || !dateTo) return;
  const codes = sel.branch.includes('all')
    ? (GROUP_MODE ? [...UAE_ACTIVE, ...BH_BRANCHES] : UAE_ACTIVE.slice())
    : sel.branch.slice();
  const key = (typeof CURRENT_VIEW !== 'undefined' && CURRENT_VIEW === 'reviews') ? activePeriodKey() : '';
  const named = ['Last 30 days', 'Last 90 days', 'This month', 'Last month', 'All time'];
  const label = named.includes(key) ? key
    : (dateFrom.getFullYear() === dateTo.getFullYear()
        ? `${longD(dateFrom)} – ${longD(dateTo)} ${dateTo.getFullYear()}`
        : `${longD(dateFrom)} ${dateFrom.getFullYear()} – ${longD(dateTo)} ${dateTo.getFullYear()}`);
  f.contentWindow.postMessage({ type: 'trs-reviews-filter', codes,
    from: key === 'All time' ? null : dateToIso(dateFrom), to: dateToIso(dateTo), label }, '*');
}
// Kate, 10 Nov 2026: the frame's XLSX and CSV buttons (reviews-export.js reads the frame, report-export.js saves the file); both load on the first click.
window.addEventListener('message', async e => {
  const f = document.getElementById('reviewsFrame');
  if (!f || e.source !== f.contentWindow || !e.data || e.data.type !== 'trs-reviews-export') return;
  try { await trsLazy('rv'); } catch (err) { if (typeof lgxToast === 'function') lgxToast('The download did not load. Try again.', true); return; }
  rexRun('reviewsExportModel', e.data.kind === 'csv' ? 'csv' : 'xlsx', null);
});
// A tap on a branch's row inside the frame picks that branch up here.
window.addEventListener('message', e => {
  const f = document.getElementById('reviewsFrame');
  if (!f || e.source !== f.contentWindow || !e.data || e.data.type !== 'trs-reviews-pickbranch') return;
  const code = String(e.data.code || '');
  if (!BRANCH_INFO[code] || (typeof TRS_SCOPE !== 'undefined' && TRS_SCOPE)) return;
  GROUP_MODE = false;
  sel.branch = [code]; pendingSel.branch = [code];
  paintFilterChips();
  refreshActiveView();
});
// Reviews opens on All branches and the last 90 days, which is what that page always
// opened on, but only when the dashboard was still on its own defaults (UAE, this
// month). Anything picked is kept. Leaving puts the defaults back, and only if they
// were untouched, so the Pulse is not left reading 90 days. Called from showView,
// before the page being left or entered is drawn.
let REVIEWS_STASH = null;
function reviewsViewSwitch(prev, next) {
  if (prev === next) return;
  // All time (1 Jan 2021 to today) is on every page's Period now (18 Oct 2026), so it rides along from page to page like
  // any other window. Reviews has its own, from 2000 (reviewsPresets): see where Reviews is entered, below.
  if (prev === 'reviews') REVIEWS_KEEP_MONTH = false;
  if (prev === 'reviews' && REVIEWS_STASH) {
    const st = REVIEWS_STASH; REVIEWS_STASH = null;
    let changed = false;
    if (st.group && GROUP_MODE && sel.branch.includes('all')) { GROUP_MODE = false; changed = true; }
    // Kate, 8 Oct 2026: any window only Reviews has (Last 30, Last 90, All time) goes back,
    // not just the 90 days it opened on. All time is 1 Jan 2000, which the other pages
    // would read as a custom range and show as "1 January 2000 - today".
    if (reviewsPresets().some(isRange)) {
      const t = new Date(); t.setHours(0,0,0,0);
      const back = st.range || { from: new Date(t.getFullYear(), t.getMonth(), 1), to: t };
      dateFrom = back.from; dateTo = back.to; periodPick = null; changed = true;
    }
    if (changed) { paintFilterChips(); renderDashboard(); }
  } else if (next !== 'reviews' && dateFrom && dateFrom.getFullYear() < PERIOD_FIRST_YEAR) {
    // Kate, 9 Oct 2026: "1 January 2000 - 9 October 2026" on Branch Performance, with a growth card reading 9779 days
    // against the 9779 before. All time (1 Jan 2000) is a Reviews-only window, and it rode along to another page whenever
    // the Reviews stash was not there to put things back (a reload, a saved link, the browser's Back button). No page
    // but Reviews has data before 2021, so a window that starts earlier goes back to this month.
    const t = new Date(); t.setHours(0,0,0,0);
    dateFrom = new Date(t.getFullYear(), t.getMonth(), 1); dateTo = t; periodPick = null;
    paintFilterChips(); renderDashboard();
  }
  if (next === 'reviews') {
    REVIEWS_STASH = {};
    if (sel.branch.includes('all') && !GROUP_MODE) { GROUP_MODE = true; REVIEWS_STASH.group = true; }   // Reviews opens on All = UAE + Bahrain again (Kate, 25 Nov 2026)
    // Coming from an All time of the other pages: Reviews' own All time (from 2000) takes its place, and the 2021 one
    // is what leaving Reviews puts back.
    const t0 = new Date(); t0.setHours(0,0,0,0);
    if (dateFrom && dateTo && isRange(teamAllTime(t0))) {
      REVIEWS_STASH.range = { from: dateFrom, to: dateTo };
      const a = reviewsPresets()[2]; dateFrom = a.from; dateTo = a.to; periodPick = null;
    }
    reviewsDefaultRange();
  }
}
// Deposit Checking opens on All time (Kate, 17 Nov 2026: "make default All time ang Deposit Checking"), because an open deposit stays open until it is taken off, whatever the month it was paid in.
// Same shape as Reviews above: only when the dashboard is still on its own default (This month), anything picked is kept, and leaving puts This month back if the window is still the All time
// this page set. Called from showView, and again from loadData for a link straight to ?view=depositcheck, which opens the page before the default window exists.
let DEPCHECK_STASH = null;
function depositCheckViewSwitch(prev, next) {
  if (prev === next) return;
  if (prev === 'depositcheck' && DEPCHECK_STASH) {
    const st = DEPCHECK_STASH; DEPCHECK_STASH = null;
    if (st.range && activePeriodKey() === 'All time') { dateFrom = st.range.from; dateTo = st.range.to; periodPick = null; paintFilterChips(); renderDashboard(); }
  }
  if (next === 'depositcheck') { DEPCHECK_STASH = {}; depositCheckDefaultRange(); }
}
function depositCheckDefaultRange() {
  if (!DEPCHECK_STASH || DEPCHECK_STASH.range || !dateFrom || !dateTo || activePeriodKey() !== 'This month') return;
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const a = teamAllTime(t);
  DEPCHECK_STASH.range = { from: dateFrom, to: dateTo };
  dateFrom = a.from; dateTo = a.to; periodPick = null;
  if (typeof paintFilterChips === 'function') paintFilterChips();
}
// Split out because a link straight to ?view=reviews can open the page before the
// default window exists; loadData() calls it again once it does.
let REVIEWS_KEEP_MONTH = false;
function reviewsDefaultRange() {
  if (!REVIEWS_STASH || REVIEWS_STASH.range || !dateFrom || !dateTo || activePeriodKey() !== 'This month') return;
  if (REVIEWS_KEEP_MONTH) { REVIEWS_KEEP_MONTH = false; REVIEWS_STASH.range = { from: dateFrom, to: dateTo }; return; }
  REVIEWS_STASH.range = { from: dateFrom, to: dateTo };
  const r = reviewsPresets()[1]; dateFrom = r.from; dateTo = r.to; periodPick = null;
}
// Kate, 1 Oct 2026: the frame is as tall as its content, so the page here is what
// scrolls and the frame's own sticky filter bar never stuck; 27 screens of reviews
// left the filters behind at the top. This tells the frame how far its top has
// gone under the header, and the frame holds its filter bar there (app.js).
function postReviewsScroll() {
  const f = document.getElementById('reviewsFrame');
  if (!f || !f.contentWindow || !f.offsetParent) return;
  const tb = document.querySelector('.topbar');
  let under = tb ? Math.max(0, tb.getBoundingClientRect().bottom) : 0;
  // Below the rail's gutter widths it lies down into a row of chips pinned under the masthead; the frame's Refine bar has to clear it.
  const rs = document.getElementById('rvSide'), sh = document.getElementById('rvShell');
  if (rs && sh && !sh.classList.contains('rv-norail') && getComputedStyle(sh).display !== 'grid') under = Math.max(under, rs.getBoundingClientRect().bottom);
  f.contentWindow.postMessage({ type: 'trs-reviews-scroll', pin: Math.max(0, under - f.getBoundingClientRect().top) }, '*');
}
addEventListener('scroll', postReviewsScroll, { passive: true });
addEventListener('resize', postReviewsScroll);
// 5.png = light/white wordmark (for dark backgrounds), 6.png = dark/black wordmark (for light backgrounds)
function applyLogoForTheme() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  // The masthead takes the pre-cut, downsampled pair (see .mast-logo img in index.html).
  const src = dark ? 'assets/mast-paper.png' : 'assets/mast-ink.png';
  const header = document.getElementById('headerLogoImg');
  // The sign-in card is always light and has its own ink + mint lockup, so it stays put.
  if (header) header.src = src;
}
applyLogoForTheme();
// Hidden filters stay hidden on the next visit (Kate, 28 Sep 2026). Computers only:
// phones carry the filters in their own sheet, which has no hide.
try { if (localStorage.getItem('trs-filters') === 'closed' && matchMedia('(min-width:761px)').matches) {
  const w = document.getElementById('filtersWrap'), b = document.getElementById('filtersBtn');
  if (w && b) { w.classList.add('closed'); b.textContent = 'Show filters'; b.setAttribute('aria-expanded', 'false'); }
} } catch (e) {}
// A remembered dark theme (set in <head>) starts the button on "Light".
{ const l = document.getElementById('themeLbl'); if (l && document.documentElement.getAttribute('data-theme') === 'dark') l.textContent = 'Light'; }
const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';

// ── FILTER BAR COLLAPSE (ADHD-friendly decluttering) ─────────
// Branch + period are one line of text chips in the masthead now (#filtersWrap),
// not a toolbar of dropdowns. This opens and closes them on a real height
// transition — see the .filters-wrap rule in index.html for why it is a grid
// row rather than a display flip — then re-measures the bar, because the space
// the masthead reserves below itself just changed. Kate, 2026-08-14.
function toggleFiltersBar() {
  const wrap = document.getElementById('filtersWrap');
  const btn  = document.getElementById('filtersBtn');
  if (!wrap || !btn) return;
  const open = !wrap.classList.toggle('closed');
  btn.textContent = open ? 'Hide filters' : 'Show filters';
  btn.setAttribute('aria-expanded', String(open));
  try { localStorage.setItem('trs-filters', open ? 'open' : 'closed'); } catch (e) {}
  setTimeout(() => { if (typeof sizeTopbar === 'function') sizeTopbar(); }, 320);
}

// ── BRANCH + PERIOD CHIPS ───────────────────────────────────
// The same two choices the dropdown pair offered, written as an index line.
// Branch stays MULTI-select — a chip toggles that branch, "All Branches"
// resets — so nothing the old .ms-drop could express has been lost. Period is
// a short list of presets plus Custom, and Custom reveals the two date inputs
// that applyDateRange()/clearDateRange() have always read.

const MON_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MON_LONG  = ['January','February','March','April','May','June','July','August',
                   'September','October','November','December'];
const shortD = d => d ? `${d.getDate()} ${MON_SHORT[d.getMonth()]}` : '—';
const longD  = d => d ? `${d.getDate()} ${MON_LONG[d.getMonth()]}` : '—';

// The earliest window anyone can ask for. The Upload Portal backfill opened to
// January 2025 (Kate, 3 Sep 2026) and the Phorest history from mid-2021 followed on
// 9 Oct 2026, so the Month and Year pickers reach back to 2021. A year with nothing in
// it for the branch picked simply reads empty. LG_FIRST_MONTH in branch-ledger.js is
// the Ledgers pages' own floor and stays at January 2025 (the ledger sheets start there).
const PERIOD_FIRST_YEAR = 2021;
// Google Reviews comes from its own table, which goes back to 2015 (Kate, 8 Oct 2026),
// so its Month and Year pickers start there. Also true while the address bar says
// view=reviews, because period=year:2019 is read before the view is shown.
function periodFirstYear() {
  let rv = typeof CURRENT_VIEW !== 'undefined' && CURRENT_VIEW === 'reviews';
  if (!rv) { try { rv = new URLSearchParams(location.search).get('view') === 'reviews'; } catch (e) {} }
  return rv ? 2015 : PERIOD_FIRST_YEAR;
}

// Which picker is open under the chip row: 'Month', 'Year', 'Custom' or null.
// Held here and not read off the DOM, because paintFilterChips() replaces the
// buttons on every render.
let periodPick = null;

// Recomputed on every paint rather than frozen at load, so a dashboard left open
// overnight does not still think "this month so far" ends yesterday.
// Two named windows only (the third, Last month + this, was dropped 7 Oct 2026, Kate). Year so far and Last year were chips of their own
// until the row reached six and stopped reading as an index line; both are the
// Year picker now, and any single month is the Month picker (Kate, 3 Sep 2026).
function periodPresets() {
  const today = new Date(); today.setHours(0,0,0,0);
  const y = today.getFullYear(), m = today.getMonth();
  const base = [
    { k: 'This month',        from: new Date(y, m,   1), to: clampData(today, new Date(y, m, 1)) },
    { k: 'Last month',        from: new Date(y, m-1, 1), to: new Date(y, m, 0) },
  ];
  // Google Reviews (Kate, 8 Oct 2026) reads this same Branch and Period bar, plus the
  // rolling windows it always had: reviews arrive in a trickle, so "this month" alone
  // is a thin slice. All time sits after Year in the chip row (periodChips).
  if (typeof CURRENT_VIEW !== 'undefined' && CURRENT_VIEW === 'reviews') {
    const r = reviewsPresets();
    return [r[0], r[1], ...base, r[2]];
  }
  // All time (Kate, 18 Oct 2026: "an all time button sa universal sticky header"): a chip after Year on every page that
  // reads the Period, from the first year there is data for. It began on Podium Race and Staff Quadrant (14 Oct) and
  // Daily Performance (16 Oct); the long-window read (loadAllRows keeps closed months on the device) is what let it
  // go everywhere. The Ledgers pages and Over the Years grey the whole row, as they always did.
  return [...base, teamAllTime(today)];
}
// The Podium Race pair. applyPeriodParam reads the address bar itself, because it runs before CURRENT_VIEW moves.
function isTeamPage() {
  return typeof CURRENT_VIEW === 'string' && (CURRENT_VIEW === 'team' || CURRENT_VIEW === 'teamquad');
}
function isDailyPerfPage() {
  return typeof CURRENT_VIEW === 'string' && CURRENT_VIEW === 'dailyperf';
}
// Ends on the last day of data like every other named window (clampData), so the cover reads "shaped up" and the days
// Phorest has no revenue for yet are not counted.
const teamAllTime = today => { const from = new Date(PERIOD_FIRST_YEAR, 0, 1); return { k: 'All time', from, to: clampData(today, from) }; };
function reviewsPresets() {
  const today = new Date(); today.setHours(0,0,0,0);
  const back = n => new Date(today.getFullYear(), today.getMonth(), today.getDate() - n);
  return [
    { k: 'Last 30 days', from: back(29), to: today },
    { k: 'Last 90 days', from: back(89), to: today },
    { k: 'All time',     from: new Date(2000, 0, 1), to: today },
  ];
}

// Both windows stop at today rather than running on into days that have not
// happened: September 2026 asked for on the 3rd is 1 to 3 September, and the
// masthead says so instead of promising a month of data that is not there.
const clampToday = d => { const t = new Date(); t.setHours(0,0,0,0); return d > t ? t : d; };

// ── THE LAST DAY OF DATA ─────────────────────────────────────────
// Audit 17 Oct 2026 (P2-01, P2-02, P2-03, P5-01). Phorest, which carries the revenue, runs a day or
// two behind the ledger and behind the clock, so a window that ended "today" counted clients for days
// whose revenue had not landed: Al Quoz read AED 470 an average bill against the true 587, and
// "down 28.1% on September" set 15 days of takings against 17. One answer for the whole site now:
// the last day EVERY UAE branch has a Phorest total row (the same rule as the masthead chip and
// Comparison's cmpDataEnd). A window that would end after it ends on it instead, unless that would
// leave the window empty (the 1st of a month, before the first sync), when today stands as before.
let DATA_END = null;
function dataEnd() {
  const t = new Date(); t.setHours(0,0,0,0);
  return (DATA_END && DATA_END < t) ? DATA_END : t;
}
// Where a window that starts on `from` and would end on `d` really ends.
// Google Reviews runs on its own feed (the Google table, not Phorest), so its windows still end today.
const clampData = (d, from) => {
  if (periodFirstYear() === 2015) return clampToday(d);
  const e = dataEnd(); return (from && e >= from && d > e) ? e : clampToday(d);
};
// One tiny request per branch (newest total row), run beside weekly_data, so the first window can use it.
// Four reads of one row each; any failure or a slow answer leaves DATA_END as it was and today stands.
async function loadDataEnd() {
  try {
    const ask = Promise.all(UAE_ACTIVE.map(b => sb.from('phorest_staff_daily').select('date')
      .eq('branch', b).eq('is_total', true).order('date', { ascending: false }).limit(1)));
    const res = await Promise.race([ask, new Promise(r => setTimeout(() => r(null), 3000))]);
    if (!res) return;
    const dates = res.map(r => r && r.data && r.data[0] && r.data[0].date).filter(Boolean);
    if (dates.length !== UAE_ACTIVE.length) return;       // a branch with no row at all: do not guess
    dates.sort();
    const d = isoToDate(dates[0]);
    if (d) DATA_END = d;
  } catch (e) { /* today stands */ }
}
const monthRange = (y, m) => { const from = new Date(y, m, 1); return { from, to: clampData(new Date(y, m+1, 0), from) }; };
const yearRange  = y      => { const from = new Date(y, 0, 1);  return { from, to: clampData(new Date(y, 11, 31), from) }; };

const sameDay = (a, b) => !!a && !!b && dateToIso(a) === dateToIso(b);
const isRange = r => sameDay(r.from, dateFrom) && sameDay(r.to, dateTo);

// ── THE PREVIOUS WINDOW ──────────────────────────────────────────
// What "previous period" means for the window on screen. Until 4 Sep 2026 the
// trend arrows never looked at the period filter at all: they read the retired
// weekly_data table's second-newest UPLOAD snapshot, whose last write was 28 May
// 2026, so August was being scored against a stale May fragment and every card
// fell through the >100% mismatch guard to "No comparable previous period".
// The rule Kate asked for is the obvious one — compare like with like:
//   today            → yesterday
//   a calendar month → the same slice of the month before (1–4 Sep vs 1–4 Aug)
//   a whole year     → the same slice a year back
//   anything else    → the block of the same length ending the day before
// Month and year windows shift by the CALENDAR, not by their length in days, so
// 1–31 Mar compares against 1–28 Feb and not 29 Jan – 28 Feb.
const daysBetween = (a, b) => Math.round((b - a) / 86400000) + 1;

function previousWindow(from, to) {
  if (!from || !to || to < from) return null;
  const y = from.getFullYear(), m = from.getMonth();
  const startsMonth = from.getDate() === 1;
  const lastOfMonth = (yy, mm) => new Date(yy, mm + 1, 0).getDate();

  // Whole year or year to date: 1 Jan through any day of a LATER month of the
  // same year. January on its own is a month, not a year, and belongs to the
  // month rule below — without the month test it was comparing 1–31 Jan 2026
  // against the whole of 2025 instead of against December.
  if (startsMonth && m === 0 && to.getFullYear() === y && to.getMonth() > 0) {
    const pFrom = new Date(y - 1, 0, 1);
    const pTo   = new Date(y - 1, to.getMonth(), Math.min(to.getDate(), lastOfMonth(y - 1, to.getMonth())));
    return { from: pFrom, to: pTo, label: String(y - 1) };
  }

  // A single calendar month, whole or to date.
  if (startsMonth && to.getFullYear() === y && to.getMonth() === m) {
    const pm = m - 1, py = pm < 0 ? y - 1 : y, pmi = (pm + 12) % 12;
    const pFrom = new Date(py, pmi, 1);
    const pTo   = new Date(py, pmi, Math.min(to.getDate(), lastOfMonth(py, pmi)));
    return { from: pFrom, to: pTo, label: `${MON_LONG[pmi]}${py === y ? '' : ' ' + py}` };
  }

  // Everything else: the same number of days, ending the day before this window.
  const n = daysBetween(from, to);
  const pTo   = new Date(from.getFullYear(), from.getMonth(), from.getDate() - 1);
  const pFrom = new Date(pTo.getFullYear(), pTo.getMonth(), pTo.getDate() - (n - 1));
  const label = n === 1 ? 'the day before'
    : n === 7  ? 'the week before'
    : n <= 31  ? `the ${n} days before`
    : `the ${Math.round(n / 7)} weeks before`;
  return { from: pFrom, to: pTo, label };
}

// Named windows are tested first, so 1 to 31 August on the 3rd of September
// answers "Last month" and not "Month": the named chip is the truer label for a
// window that has a name.
function activePeriodKey() {
  const hit = periodPresets().find(p => isRange(p));
  if (hit) return hit.k;
  if (dateFrom && dateTo) {
    if (isRange(yearRange(dateFrom.getFullYear()))) return 'Year';
    if (isRange(monthRange(dateFrom.getFullYear(), dateFrom.getMonth()))) return 'Month';
  }
  return 'Custom';
}

// ── THE PERIOD IN THE URL ────────────────────────────────────
// Kate, 4 Sep 2026, last of the four: "add the period filter sa url din".
//
// The period is a date range, but what goes in the URL is the CONTROL's value,
// not the range it resolved to — the same choice Month and Split made. So
// period=this-month still means this month when the link is opened next week,
// where from=2026-09-01&to=2026-09-04 would have frozen one afternoon into it.
// Only Custom has no name, and that one carries its two dates because there is
// nothing else it could carry.
//
//   this-month            the default, and so never written
//   last-month
//   month:2026-06 · year:2025
//   2026-08-11..2026-08-17   Custom, from..to
//
// Not written on the Ledgers pages: the Period chips are dead there (they read
// the ledger month instead, which is what month= carries), so a period= on one
// of those URLs would name a control that page does not have.
const PERIOD_URL_KEYS = {
  'This month':        'this-month',
  'Last month':        'last-month',
  // Google Reviews only (periodPresets adds them there).
  'Last 30 days':      'last-30',
  'Last 90 days':      'last-90',
  'All time':          'all-time',
};

function periodParam() {
  if (!dateFrom || !dateTo) return null;
  const k = activePeriodKey();
  // The boot's own window. A bare URL already means it, so writing it would put a
  // parameter on every clean path for nothing — same rule as branch=all.
  // Google Reviews opens on the last 90 days when it is still on this month, so there this month
  // has to be written down or a refresh turns a picked This month into Last 90 days (Kate, 12 Oct 2026).
  if (k === 'This month') return (typeof CURRENT_VIEW !== 'undefined' && CURRENT_VIEW === 'reviews') ? 'this-month' : null;
  if (PERIOD_URL_KEYS[k]) return PERIOD_URL_KEYS[k];
  if (k === 'Year')  return 'year:' + dateFrom.getFullYear();
  if (k === 'Month') return `month:${dateFrom.getFullYear()}-${String(dateFrom.getMonth()+1).padStart(2,'0')}`;
  return `${dateToIso(dateFrom)}..${dateToIso(dateTo)}`;
}

// Read once at first load, after setDefaultRange() has seeded the default this
// replaces. Returns whether it took, and leaves periodPick null in every case:
// the chip row derives which chip is lit from the window itself, so a link opens
// with the right chip underlined rather than with a picker hanging open.
// A window that turns out to have a name gets that name back on the next write —
// month:2026-08 asked for in September is Last month, and the URL says so.
function applyPeriodParam() {
  let u = null;
  try { u = window.trsParam ? trsParam('period') : new URLSearchParams(location.search).get('period'); } catch (e) { return false; }
  if (!u) return false;
  const set = (from, to) => { dateFrom = from; dateTo = to; periodPick = null; return true; };

  const named = Object.keys(PERIOD_URL_KEYS).find(k => PERIOD_URL_KEYS[k] === u);
  if (named) {
    // All time, Last 30 and Last 90 are Reviews-only windows: on any other page the name means nothing (and All time
    // starts in 2000), so the default window stays (Kate, 9 Oct 2026).
    if (named === 'All time' && periodFirstYear() !== 2015) {
      // Every page's All time starts on 1 Jan 2021 (Reviews has its own, from 2000, and is read above).
      const t = new Date(); t.setHours(0,0,0,0);
      const a = teamAllTime(t);
      return set(a.from, a.to);
    }
    const p = [...periodPresets(), ...reviewsPresets()].find(x => x.k === named);
    // A this-month on the Reviews page was picked on purpose (periodParam only writes it there):
    // reviewsDefaultRange must not swap it for the 90 days.
    if (named === 'This month' && periodFirstYear() === 2015) REVIEWS_KEEP_MONTH = true;
    return p ? set(p.from, p.to) : false;
  }

  let m = /^month:(\d{4})-(\d{2})$/.exec(u);
  if (m) {
    const y = +m[1], mo = +m[2];
    if (y < periodFirstYear() || mo < 1 || mo > 12) return false;
    const r = monthRange(y, mo - 1);
    return r.to >= r.from ? set(r.from, r.to) : false;   // a month in the future has no window
  }

  m = /^year:(\d{4})$/.exec(u);
  if (m) {
    const y = +m[1];
    if (y < periodFirstYear()) return false;
    const r = yearRange(y);
    return r.to >= r.from ? set(r.from, r.to) : false;
  }

  m = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(u);
  if (m) {
    let f = isoToDate(m[1]); const t = isoToDate(m[2]);
    // A link or a saved window that starts before the first year there is data for (period=2000-01-01..) is read from
    // that year instead, so it cannot show 1 January 2000 and a growth window of 9779 days.
    const floor = new Date(periodFirstYear(), 0, 1);
    if (f && f < floor) f = floor;
    if (f && t && t >= f) return set(f, t);
  }
  return false;
}

// The two picker chips carry their window in the label, so the row still states
// what you are reading without anything being opened.
function periodChips(shown) {
  const ty = new Date().getFullYear();
  const seed = dateFrom || new Date();
  const sy = seed.getFullYear();
  const presets = periodPresets(), allTime = presets.find(p => p.k === 'All time');
  return [
    ...presets.filter(p => p !== allTime).map(p => ({ v: p.k, label: p.k })),
    { v: 'Month', label: shown === 'Month' ? `${MON_LONG[seed.getMonth()]} ${sy} \u25be` : 'Month \u25be' },
    { v: 'Year',  label: shown === 'Year'  ? `${sy}${sy === ty ? ' so far' : ''} \u25be` : 'Year \u25be' },
    ...(allTime ? [{ v: allTime.k, label: allTime.k }] : []),
    { v: 'Custom', label: 'Custom' },
  ];
}

// Separators are their own spans so the active underline hugs the word and the
// middot never becomes a click target.
// Kate, 23 Oct 2026: "since wala pa tayong targets set for Bahrain, strike out muna sya, hindi pwede pindutin". Daily Performance is read against daily targets and
// Bahrain has none yet, so on that page its chip is struck out and cannot be pressed. Add a view here when it is read against targets too.
const NO_BAH_VIEWS = new Set(['qrscans', 'dailyperf', 'quarterreport', 'clientmix', 'retention', 'stripedeposits', 'depositcheck', 'leavecal', 'orders', 'outofstock']);   // Client Mix (29 Oct 2026): its sales lines are the four UAE branches; servicecal left this list 19 Nov 2026 (Bahrain's appointments are loaded)
const bahStruck = () => typeof CURRENT_VIEW !== 'undefined' && NO_BAH_VIEWS.has(CURRENT_VIEW);
function chipRow(opts) {
  return opts.map((o, i) =>
    (i ? '<span class="sep">·</span>' : '') +
    `<button type="button" class="chip${o.cls ? ' ' + o.cls : ''}" aria-pressed="${o.on}" data-v="${escapeHtml(o.v)}"${o.disabled ? ' disabled' : ''}${o.title ? ' title="' + escapeHtml(o.title) + '"' : ''}>${escapeHtml(o.label)}</button>`
  ).join('');
}

function paintFilterChips() {
  const bEl = document.getElementById('branchChips');
  const pEl = document.getElementById('periodChips');
  if (!bEl || !pEl) return;

  // A closed branch leaves the selection when the window no longer touches its open days.
  if (sel.branch.some(b => CLOSED_BRANCHES[b] && !closedOffered(b))) {
    sel.branch = sel.branch.filter(b => !CLOSED_BRANCHES[b] || closedOffered(b));
    if (!sel.branch.length) sel.branch = ['all'];
    pendingSel.branch = [...sel.branch];
  }
  if (bahStruck() && sel.branch.some(b => BH_BRANCHES.includes(b))) { sel.branch = ['all']; pendingSel.branch = ['all']; }
  syncCountry();
  if (typeof lgClampMonth === 'function') lgClampMonth();   // the Financial Totals month goes back to this month when Marasy is dropped
  const isAll = sel.branch.includes('all');
  // No "no data" greying here. branchesWithNoData() reads allData, which comes from
  // weekly_data — a table that stopped filling at the end of May 2026 — so on any
  // range after that it reported every branch as empty and the old dropdown
  // disabled all four. The picker had been dead for months. The dashboard already
  // says "No data for this selection" when a branch really is empty, which is a
  // better answer than a chip you cannot press. Kate, 2026-08-14.
  // A scoped sign-in (Bahrain's team) gets its one branch and nothing to switch to.
  const scope = (typeof TRS_SCOPE !== 'undefined') ? TRS_SCOPE : null;
  if (scope) bEl.innerHTML = chipRow([{ v: scope, label: (BRANCH_INFO[scope] || {}).name || scope, on: true }]);
  else {
    const group = isGroupView();
    const canGroup = typeof CURRENT_VIEW === 'undefined' || !CURRENT_VIEW || GROUP_VIEWS.has(CURRENT_VIEW) || CURRENT_VIEW === 'reviews';
    // "UAE Branches | All" is one two-way switch at the front of the row, so the
    // country scope reads apart from the single-branch chips. "All" is the Group,
    // UAE + Bahrain, and only appears on the pages that can show both. Kate, 30 Sep 2026.
    const segBtn = (v, label, on) =>
      `<button type="button" class="chip seg-b" aria-pressed="${on}" data-v="${v}">${label}</button>`;
    const scopeSw = canGroup
      ? `<span class="seg" role="group" aria-label="UAE or all countries">${segBtn('all', 'UAE Branches', isAll && !group)}${segBtn('group', 'All', group)}</span>`
      : segBtn('all', 'UAE Branches', isAll && !group);
    bEl.innerHTML = scopeSw + '<span class="sep">·</span>' + chipRow([
      ...UAE_ACTIVE.map(code => ({
        v: code, label: BRANCH_INFO[code].name,
        on: !isAll && sel.branch.includes(code),
      })),
      ...Object.keys(CLOSED_BRANCHES).filter(closedOffered).map(code => ({ v: code, label: BRANCH_INFO[code].name, on: !isAll && sel.branch.includes(code) })),
      ...BH_BRANCHES.map(code => ({
        v: code, label: BRANCH_INFO[code].name,
        on: sel.branch.includes(code),
        ...(bahStruck() ? { disabled: true, cls: 'chip-strike', title: CURRENT_VIEW === 'depositcheck' ? 'Deposit Checking covers the four UAE salons' : CURRENT_VIEW === 'stripedeposits' ? 'Stripe vs Phorest covers the four UAE salons' : CURRENT_VIEW === 'clientmix' || CURRENT_VIEW === 'retention' ? (CURRENT_VIEW === 'retention' ? 'Retention covers the four UAE branches' : 'Client Mix covers the four UAE branches') : 'No targets set for Bahrain yet' } : {}),
      })),
    ]);
  }

  // The three Ledgers pages hold the ledger's own window — last month against this
  // month, month to date — because every column of that sheet is meaningless
  // against an arbitrary date range. So the Period chips go dead there and say so,
  // rather than being live controls that change nothing. The Branch chips still
  // work: it is only the period those pages fix. Kate, 2026-08-14.
  const realLedger = LEDGER_VIEWS.has(CURRENT_VIEW), onYears = CURRENT_VIEW === 'overyears';
  const onLedger = realLedger || onYears;   // a fixed period: the Period chips are greyed. Over the Years compares years itself
  if (onLedger) periodPick = null;
  const active = activePeriodKey();
  // While a picker is open its own chip stays the live one, even when the window
  // it lands on also has a named chip: pick August on the 3rd of September and
  // the Month picker keeps the underline rather than handing it to Last month.
  const shown = onLedger ? null : (periodPick || active);
  pEl.innerHTML = chipRow(periodChips(shown).map(c => ({
    v: c.v, label: c.label, on: c.v === shown, disabled: onLedger })));
  // Over the Years has no Period (it sets years against years itself), so that row is where its years are ticked. Kate, 16 Oct 2026.
  const pLbl = document.getElementById('periodLbl');
  if (pLbl) pLbl.textContent = onYears ? 'Years' : 'Period';
  if (onYears && typeof otyYearChips === 'function' && typeof otyD !== 'undefined' && otyD) pEl.innerHTML = otyYearChips();

  // Clients: no switch any more (Kate, 8 Oct 2026); the row stays hidden.
  const cRow = document.getElementById('clientRow');
  if (cRow) cRow.hidden = true;

  // Currency: Bahrain only, on the pages that can convert it (Kate, 3 Oct 2026).
  const kRow = document.getElementById('curRow'), kEl = document.getElementById('curChips');
  if (kRow && kEl) {
    kRow.hidden = !(isBahrainView() && bahCurPage());
    const b = (v, title) => `<button type="button" class="chip seg-b" aria-pressed="${BAH_CUR === v}" data-v="${v}" title="${title}">${v}</button>`;
    kEl.innerHTML = `<span class="seg" role="group" aria-label="Currency">`
      + b('BHD', 'Bahrain in its own currency')
      + b('AED', 'Bahrain converted to AED at the fixed rate, 1 BHD = 9.767 AED')
      + `</span>`;
  }

  const note = document.getElementById('filterNote');
  if (note) {
    note.hidden = !onLedger;
    if (realLedger) note.textContent =
      'The Ledgers pages read the ledger month — last month’s actuals against this month’s target, month to date. '
      + 'Use Split on the page for MTD, weekly or daily columns. Branch still filters.';
    else if (onYears) note.textContent =
      'Tick the years to compare; the Period does not apply here. Branch still filters: pick one or several, '
      + 'and the closed ones (Fratelli, Marasy) are always on offer.';
  }

  const fromInp = document.getElementById('dateRangeFrom');
  const toInp   = document.getElementById('dateRangeTo');
  if (fromInp) fromInp.value = dateToIso(dateFrom);
  if (toInp)   toInp.value   = dateToIso(dateTo);
  paintPeriodPickers(onLedger, active);

  // The masthead's meta rule says what you are reading, so it has to be repainted
  // with the chips and not only on a successful data load — otherwise a branch
  // with no rows leaves the rule describing the previous selection.
  const branchLabel = isAll ? allLabel()
    : sel.branch.map(b => BRANCH_INFO[b]?.name || b).join(' · ');
  const mb = document.getElementById('mastBranch');
  const mr = document.getElementById('mastRange');
  if (mb) mb.textContent = branchLabel;
  // One year is printed once, at the end; a range that crosses New Year names both.
  // Phones take short months (1 Sep – 28 Sep 2026) so the line fits beside the branch.
  const rD = matchMedia('(max-width:760px)').matches ? (d => d ? `${d.getDate()} ${MON_SHORT[d.getMonth()]}` : '—') : longD;
  if (mr) mr.textContent = (dateFrom && dateTo)
    ? (dateFrom.getFullYear() === dateTo.getFullYear()
        ? `${rD(dateFrom)} – ${rD(dateTo)} ${dateTo.getFullYear()}`
        : `${rD(dateFrom)} ${dateFrom.getFullYear()} – ${rD(dateTo)} ${dateTo.getFullYear()}`)
    : '';
  // The Ledgers pages read their own Month picker, not the period, so the rule
  // names that month instead of a range the tables underneath are not showing.
  // Kate, 1 Oct 2026: it said "1 September – 1 October" over an August ledger.
  if (mr && realLedger && typeof lgMonth === 'string' && typeof lgMonthLabel === 'function') {
    mr.textContent = `${lgMonthLabel(lgMonth)} · ledger month`;
  }
  if (mr && onYears) mr.textContent = (typeof otyD !== 'undefined' && otyD && otyD.years.length) ? (typeof otySelLabel === 'function' ? otySelLabel() : `${otyD.years[0]} – ${otyD.curYear}`) : 'Every year';
}

// -- THE THREE PICKERS UNDER THE CHIPS -----------------------
// Custom is two date inputs, Month is month + year, Year is one year. Only the
// one whose chip is live is on screen, and each is repainted from the window
// itself, so what a picker shows and what the page is reading cannot drift apart.

// "so far" belongs to the Year picker, where 2026 really does mean the part of it
// that has happened. Inside the Month picker the same list is only naming a year,
// so it stays bare.
function yearOptions(sel, soFar) {
  const ty = new Date().getFullYear();
  let out = '';
  for (let y = ty; y >= periodFirstYear(); y--)
    out += `<option value="${y}"${y === sel ? ' selected' : ''}>${y}${(soFar && y === ty) ? ' so far' : ''}</option>`;
  return out;
}

function paintPeriodPickers(onLedger, active) {
  const open = onLedger ? null : (periodPick || (active === 'Custom' ? 'Custom' : null));
  const box = id => document.getElementById(id);
  if (box('customDates')) box('customDates').hidden = open !== 'Custom';
  if (box('monthPick'))   box('monthPick').hidden   = open !== 'Month';
  if (box('yearPick'))    box('yearPick').hidden    = open !== 'Year';

  const today = new Date(); today.setHours(0,0,0,0);
  const ty = today.getFullYear();
  // All time starts in 2000, which the Month and Year pickers cannot show: seed them
  // from this month instead.
  const seed = (dateFrom && dateFrom.getFullYear() >= periodFirstYear()) ? dateFrom
    : new Date(ty, today.getMonth() - (dateFrom ? 0 : 1), 1);

  const mSel = box('monthPickM'), mYr = box('monthPickY');
  if (mSel && mYr) {
    const sy = seed.getFullYear(), sm = seed.getMonth();
    // Months that have not happened yet are disabled rather than dropped, so the
    // list keeps its shape from year to year.
    mSel.innerHTML = MON_LONG.map((n, i) =>
      `<option value="${i}"${i === sm ? ' selected' : ''}${(sy === ty && i > today.getMonth()) ? ' disabled' : ''}>${n}</option>`
    ).join('');
    mYr.innerHTML = yearOptions(sy);
  }
  const yOnly = box('yearPickY');
  if (yOnly) yOnly.innerHTML = yearOptions(seed.getFullYear(), true);

  paintDateEcho();
}

// Picking a year while sitting on a month that year has not reached lands on the
// nearest month it has, and the redraw shows where you actually ended up.
function pickMonthRange() {
  const mSel = document.getElementById('monthPickM');
  const mYr  = document.getElementById('monthPickY');
  if (!mSel || !mYr) return;
  const today = new Date(); today.setHours(0,0,0,0);
  let y = Number(mYr.value), m = Number(mSel.value);
  if (y === today.getFullYear() && m > today.getMonth()) m = today.getMonth();
  const r = monthRange(y, m);
  periodPick = 'Month';
  dateFrom = r.from; dateTo = r.to;
  paintFilterChips();
  refreshActiveView();
}

function pickYearRange() {
  const sel = document.getElementById('yearPickY');
  if (!sel) return;
  const r = yearRange(Number(sel.value));
  periodPick = 'Year';
  dateFrom = r.from; dateTo = r.to;
  paintFilterChips();
  refreshActiveView();
}

// Windows Chrome draws a date input as mm/dd/yyyy, so 09/03 is the 3rd of
// September to the browser and the 9th of March to everyone in this office. The
// pair is echoed back in words as it is typed, before Apply is pressed, and says
// so when the two are the wrong way round. Kate, 3 Sep 2026.
function paintDateEcho() {
  const el = document.getElementById('dateEcho');
  if (!el) return;
  const fEl = document.getElementById('dateRangeFrom');
  const tEl = document.getElementById('dateRangeTo');
  const f = isoToDate(fEl ? fEl.value : '');
  const t = isoToDate(tEl ? tEl.value : '');
  const full = d => `${longD(d)} ${d.getFullYear()}`;
  if (!f || !t) { el.className = 'f-echo'; el.textContent = 'Pick both dates.'; return; }
  if (f > t) {
    el.className = 'f-echo bad';
    el.textContent = `${full(f)} comes after ${full(t)}. The two are the wrong way round.`;
    return;
  }
  el.className = 'f-echo';
  el.textContent = `${full(f)} to ${full(t)}`;
}

document.addEventListener('input', e => {
  if (e.target && (e.target.id === 'dateRangeFrom' || e.target.id === 'dateRangeTo')) paintDateEcho();
});

// Delegated, because paintFilterChips() replaces the buttons on every render.
document.addEventListener('click', e => {
  const chip = e.target.closest('.chip');
  if (!chip || chip.disabled) return;

  if (chip.dataset.yr && chip.closest('#periodChips')) {   // Over the Years: a year tick
    if (typeof otyToggleYear === 'function') otyToggleYear(+chip.dataset.yr);
    return;
  }

  if (chip.closest('#branchChips')) {
    if (typeof TRS_SCOPE !== 'undefined' && TRS_SCOPE) return;   // one branch, nothing to change
    const v = chip.dataset.v;
    GROUP_MODE = (v === 'group');
    if (v === 'group') { sel.branch = ['all']; pendingSel.branch = ['all']; paintFilterChips(); refreshActiveView(); return; }
    if (v === 'all') sel.branch = ['all'];
    else if (BH_BRANCHES.includes(v) || isBahrainView()) sel.branch = [v];   // never mix currencies
    else if (sel.branch.includes('all')) sel.branch = [v];
    else {
      sel.branch = sel.branch.includes(v) ? sel.branch.filter(x => x !== v) : [...sel.branch, v];
      if (!sel.branch.length) sel.branch = ['all'];
    }
    pendingSel.branch = [...sel.branch];
    paintFilterChips();
    refreshActiveView();
    return;
  }

  if (chip.closest('#curChips')) {
    if (chip.dataset.v === BAH_CUR) return;
    setBahCur(chip.dataset.v);
    paintFilterChips();
    refreshActiveView();
    return;
  }

  if (chip.closest('#periodChips')) {
    const v = chip.dataset.v;
    if (v === 'Custom') {                // reveal the inputs, change nothing yet
      periodPick = 'Custom';
      paintFilterChips();
      if (typeof sizeTopbar === 'function') sizeTopbar();
      return;
    }
    if (v === 'Month' || v === 'Year') { // reveal the picker, then apply what it shows
      periodPick = v;
      paintFilterChips();                // seeds the selects off the window on screen
      if (v === 'Month') pickMonthRange(); else pickYearRange();
      if (typeof sizeTopbar === 'function') sizeTopbar();
      return;
    }
    const p = periodPresets().find(x => x.k === v);
    if (!p) return;
    periodPick = null;
    dateFrom = p.from; dateTo = p.to;
    paintFilterChips();
    refreshActiveView();
  }
});


// ── FORMATTERS / HELPERS ────────────────────────────────────

// Returns a coloured ↑↓ arrow string comparing curr vs prev value
const trendArrow = (curr, prev, higherIsBetter = true, periodLabel = '') => {
  if (prev == null || prev === 0 || curr == null) return '';
  const delta = curr - prev;
  const pct   = Math.abs(delta / prev * 100);
  if (pct < 1) return '';
  const up   = delta > 0;
  const good = higherIsBetter ? up : !up;
  const col  = good ? 'var(--good)' : 'var(--bad)';
  const tag  = periodLabel ? `<span style="font-size:11px;color:var(--muted);font-weight:400;margin-left:2px">vs ${periodLabel}</span>` : '';
  return `<span style="color:${col};font-size:15px;font-weight:700;margin-left:6px">${up?'↑':'↓'}${pct.toFixed(1)}%${tag}</span>`;
};

const sc = (v, t) => {
  if (!t) return '';
  const ratio = v / t;
  if (ratio >= 1)   return 'good';
  if (ratio >= 0.8) return 'warn';
  if (ratio < 0.2)  return 'critical';
  return 'bad';
};
const statusBanner = (status, isDark) => {
  if (status === 'critical') return `<div style="margin-top:6px;padding:3px 7px;background:rgba(255,68,68,0.15);border:1px solid rgba(255,68,68,0.4);border-radius:6px;font-size:11px;color:#FF4444;letter-spacing:0.06em;text-transform:uppercase;font-weight:700">⚠ Critical — Needs Attention</div>`;
  const bg  = isDark ? 'rgba(238,243,199,0.1)'  : 'rgba(186,117,23,0.08)';
  const br  = isDark ? 'rgba(238,243,199,0.35)' : 'rgba(186,117,23,0.4)';
  const col = isDark ? '#EEF3C7' : '#8A5F0A';
  if (status === 'bad')  return `<div style="margin-top:6px;padding:3px 7px;background:${bg};border:1px solid ${br};border-radius:6px;font-size:11px;color:${col};letter-spacing:0.06em;text-transform:uppercase;font-weight:700">⚠ Below Target — Needs Action</div>`;
  if (status === 'warn') return `<div style="margin-top:6px;padding:3px 7px;background:${bg};border:1px solid ${br};border-radius:6px;font-size:11px;color:${col};letter-spacing:0.06em;text-transform:uppercase;font-weight:700">↑ Near Target — Keep Pushing</div>`;
  return '';
};
const fmtAED = n  => CUR() + ' ' + (n || 0).toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2});
const fmtPct = n  => (+(n || 0)).toFixed(2) + '%';
const initials = name => name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
// Spreadsheet cells (staff/client names, service labels) land in innerHTML template strings
// unescaped elsewhere in this file — a stray < > " ' in a ledger/Phorest cell can inject
// markup. Apply at every interpolation point that renders free text from uploaded data.
const escapeHtml = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function smoothSlide(el, open) {
  el.style.overflow = 'hidden';
  el.style.transition = 'height 0.3s ease, opacity 0.25s ease';
  if (open) {
    el.style.display = 'block';
    el.style.height = '0px';
    el.style.opacity = '0';
    const h = el.scrollHeight;
    requestAnimationFrame(() => {
      el.style.height = h + 'px';
      el.style.opacity = '1';
      const doneOpen = e => {
        if (e.propertyName !== 'height') return;
        el.style.height = '';
        el.style.overflow = '';
        el.removeEventListener('transitionend', doneOpen);
      };
      el.addEventListener('transitionend', doneOpen);
    });
  } else {
    el.style.height = el.scrollHeight + 'px';
    el.style.opacity = '1';
    requestAnimationFrame(() => {
      el.style.height = '0px';
      el.style.opacity = '0';
      const doneClose = e => {
        if (e.propertyName !== 'height') return;
        el.style.display = 'none';
        el.style.height = '';
        el.style.overflow = '';
        el.removeEventListener('transitionend', doneClose);
      };
      el.addEventListener('transitionend', doneClose);
    });
  }
}

function getYear(label, uploaded_at) {
  const m = label && label.match(/20\d\d/);
  if (m) return m[0];
  return uploaded_at ? new Date(uploaded_at).getFullYear().toString() : String(new Date().getFullYear());
}
function getMonth(label, uploaded_at) {
  for (const mo of MONTH_ORDER) { if (label && label.includes(mo)) return mo; }
  if (uploaded_at) return new Date(uploaded_at).toLocaleDateString('en-GB', { month: 'short' });
  return '—';
}

function getWeeklyTarget(branches) {
  const map = { SAA:[450,550], KCA:[400,500], AQ:[800,900], MC:[650,750], FRT:[500,600] };
  if (branches.includes('all')) return 'Weekly target varies by branch';
  let min = 0, max = 0;
  branches.forEach(b => { if (map[b]) { min += map[b][0]; max += map[b][1]; } });
  return (min === 0 && max === 0) ? 'Weekly target varies by branch'
    : `≈ AED ${min}k–${max}k / week`;
}

// Kate, 1 Oct 2026 (Comet OP3): one client target. It used to be a hardcoded weekly
// range here (SAA 700–800 a week and so on, 2,800–3,200 for all four, which only
// matched as a MONTHLY total) while the Ledgers read a different hand-typed monthly
// figure (Saadiyat and Khalifa at a placeholder 100). Now both read the same thing:
// the monthly Total clients per branch keyed in the Upload Portal's Monthly Targets
// tab (branch_targets, via lgLoadDbTargets in ledger-targets-db.js), on the handled
// count. The Pulse prorates it to its window by days. No uploaded figure, no target.
const ymOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
function windowMonths(from, to) {
  const out = [];
  for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d <= to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) out.push(ymOf(d));
  return out;
}
async function loadClientTargets() {
  if (!dateFrom || !dateTo || typeof lgLoadDbTargets !== 'function') return;
  await Promise.all(windowMonths(dateFrom, dateTo).map(m => lgLoadDbTargets(m).catch(() => null)));
}
function getClientTarget(branches) {
  if (isGroupView()) return 'No client target for the Group (the UAE one is for the UAE alone)';
  if (branches.every(b => BH_BRANCHES.includes(b))) return 'No client target set for Bahrain yet';
  if (!dateFrom || !dateTo || typeof LG_DB_TARGETS === 'undefined') return 'No client target uploaded';
  const codes = branches.includes('all') ? UAE_ACTIVE : branches;
  let total = 0, monthly = 0, full = true;
  const missing = [];
  const wm = windowMonths(dateFrom, dateTo), multiYear = wm.length > 12;
  wm.forEach(m => {
    const [y, mo] = m.split('-').map(Number), days = new Date(y, mo, 0).getDate();
    const a = new Date(Math.max(dateFrom, new Date(y, mo - 1, 1))), b = new Date(Math.min(dateTo, new Date(y, mo - 1, days)));
    const covered = Math.round((b - a) / 86400000) + 1;
    if (covered < days) full = false;
    const t = LG_DB_TARGETS[m];
    const vals = codes.map(c => t && t.branch && t.branch[c] ? t.branch[c].totalClients : undefined);
    if (vals.some(v => v === undefined || v === null)) { missing.push(multiYear ? MON_LONG[mo - 1] + ' ' + y : MON_LONG[mo - 1]); return; }
    const sum = vals.reduce((x, v) => x + v, 0);
    monthly = sum; total += sum * covered / days;
  });
  // Kate, 18 Oct 2026: All time printed "January, February, ..." for every month since 2021, down a whole phone screen.
  if (missing.length > 4) return missing.length === wm.length ? `No client target uploaded for any of these ${wm.length} months` : `No client target uploaded for ${missing.length} of the ${wm.length} months in these dates`;
  if (missing.length) return `No client target uploaded for ${missing.join(', ')}`;
  const n = Math.round(total).toLocaleString('en-GB');
  return full ? `Target ${n} (handled, from the Monthly Targets)`
    : `Target ${n} for these dates (${monthly.toLocaleString('en-GB')} a month, handled)`;
}

// NCR (new client requests) is a COUNT, not a rate. Kate, 7 Oct 2026: 20% of clients
// was never reachable (the branches ran 1 to 8% in 2026), so the target is a number of
// requests a month per branch: Abu Dhabi 18 each, Dubai 17 each (70 for the four).
// A figure keyed in branch_targets.ncr (Monthly Targets) wins over these, so the
// number can move without a code edit. Prorated to the window by days, like the
// client target above. Bahrain and the Group have none, so those rows drop out.
const NCR_MONTHLY_TARGET = { SAA: 18, KCA: 18, MC: 17, AQ: 17 };
function ncrMonthlyTarget(code, ym) {
  const t = (typeof LG_DB_TARGETS !== 'undefined' && LG_DB_TARGETS[ym]) ? LG_DB_TARGETS[ym].branch : null;
  const v = t && t[code] ? t[code].ncr : null;
  return Number.isFinite(v) ? v : (NCR_MONTHLY_TARGET[code] ?? null);
}
function ncrTargetFor(branches, from, to) {
  if (!from || !to) return null;
  const list = (!branches || !branches.length || branches.includes('all')) ? UAE_ACTIVE : branches;
  if (!list.length || list.some(c => !(c in NCR_MONTHLY_TARGET))) return null;
  let total = 0;
  windowMonths(from, to).forEach(m => {
    const [y, mo] = m.split('-').map(Number), days = new Date(y, mo, 0).getDate();
    const a = new Date(Math.max(from, new Date(y, mo - 1, 1))), b = new Date(Math.min(to, new Date(y, mo - 1, days)));
    const covered = Math.round((b - a) / 86400000) + 1;
    list.forEach(c => { total += ncrMonthlyTarget(c, m) * covered / days; });
  });
  return total;
}
// The window's NCR count, hair plus beauty. Null where the ledger does not cover it
// (the same gate the old NCR % had: combinedNcrPct is nulled there).
function ncrCountOf(s) {
  if (!s || !Number.isFinite(s.combinedNcrPct)) return null;
  const h = s.hairBreakdown ? s.hairBreakdown.ncr : 0, b = s.beautyBreakdown ? s.beautyBreakdown.ncr : 0;
  return (Number(h) || 0) + (Number(b) || 0);
}
const ncrFmt = n => !Number.isFinite(n) ? '—' : (Number.isInteger(n) ? n.toLocaleString('en-GB') : n.toFixed(1));

// ── DROPDOWN HELPERS ────────────────────────────────────────

function toggleDrop(key) {
  const drop = document.getElementById('drop-' + key);
  const btn  = document.getElementById('btn-'  + key);
  const isOpen = drop.classList.contains('open');
  document.querySelectorAll('.ms-drop').forEach(d => d.classList.remove('open'));
  document.querySelectorAll('.ms-btn').forEach(b  => b.classList.remove('open'));
  if (!isOpen) { drop.classList.add('open'); btn.classList.add('open'); }
}

document.addEventListener('click', e => {
  if (!e.target.closest('.ms-wrap')) {
    document.querySelectorAll('.ms-drop').forEach(d => d.classList.remove('open'));
    document.querySelectorAll('.ms-btn').forEach(b  => b.classList.remove('open'));
  }
});

function buildDrop(key, options) {
  const drop   = document.getElementById('drop-' + key);
  // The KPI/Team branch picker is a chip row in the masthead now and has no
  // .ms-drop to build — only Service Rankings and Top Clients still use one.
  // Kate, 2026-08-14: this threw on every load until it was guarded.
  if (!drop) return;
  const isAll  = pendingSel[key].includes('all');
  const noData = key === 'branch' ? branchesWithNoData() : new Set();
  drop.innerHTML = `
    <div class="ms-apply-row">
      <button class="f-pill active" onclick="saveBranchSelection()">Apply</button>
    </div>
    <div class="ms-opt all-opt ${isAll ? 'selected' : ''}" data-val="all" onclick="toggleOpt('${key}','all')">
      <span class="ms-chk ${isAll ? 'on' : ''}"></span>All Branches
    </div>
    ${options.map(o => {
      const active   = !isAll && pendingSel[key].includes(o.val);
      const disabled = noData.has(o.val);
      const dot = BRANCH_INFO[o.val]
        ? `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${BRANCH_INFO[o.val].color};flex-shrink:0;"></span>` : '';
      return `<div class="ms-opt ${active ? 'selected' : ''} ${disabled ? 'no-data' : ''}" data-val="${o.val}" onclick="${disabled ? '' : `toggleOpt('${key}','${o.val}')`}">
        <span class="ms-chk ${active ? 'on' : ''}"></span>${dot}${o.label}${disabled ? ' <span class="ms-nodata-tag">no data</span>' : ''}
      </div>`;
    }).join('')}`;
  updateLabel(key, options);
}

function toggleOpt(key, val) {
  // Write to pendingSel only — dashboard re-renders on Save
  if (val === 'all') {
    pendingSel[key] = ['all'];
  } else if (pendingSel[key].includes('all')) {
    pendingSel[key] = UAE_ACTIVE.filter(b => b !== val);
    if (!pendingSel[key].length) pendingSel[key] = ['all'];
  } else {
    if (pendingSel[key].includes(val)) pendingSel[key] = pendingSel[key].filter(x => x !== val);
    else pendingSel[key].push(val);
    if (!pendingSel[key].length) pendingSel[key] = ['all'];
  }

  const drop     = document.getElementById('drop-' + key);
  const isAllNow = pendingSel[key].includes('all');
  drop.querySelectorAll('.ms-opt').forEach(el => {
    const v = el.dataset.val;
    const isSelected = el.classList.contains('all-opt') ? isAllNow : (!isAllNow && pendingSel[key].includes(v));
    el.classList.toggle('selected', isSelected);
    const chk = el.querySelector('.ms-chk');
    if (chk) chk.classList.toggle('on', isSelected);
  });
  drop.classList.add('open');
  document.getElementById('btn-' + key).classList.add('open');
}

function saveBranchSelection() {
  sel.branch = [...pendingSel.branch];
  rebuildDependentDrops();
  document.querySelectorAll('.ms-drop').forEach(d => d.classList.remove('open'));
  document.querySelectorAll('.ms-btn').forEach(b  => b.classList.remove('open'));
  refreshActiveView();
}

function rebuildDependentDrops() {
  // Sync pendingSel to match committed sel before rebuilding
  pendingSel.branch = [...sel.branch];
  buildDrop('branch', UAE_ACTIVE.map(k => ({ val: k, label: BRANCH_INFO[k].name })));
  paintFilterChips();
}

function updateLabel(key, options) {
  const lbl   = document.getElementById('lbl-' + key);
  if (!lbl) return;
  const isAll = sel[key].includes('all');
  if (isAll) lbl.textContent = key === 'branch' ? 'All Branches' : 'All ' + key + 's';
  else if (sel[key].length === 1) {
    const found = options.find(o => o.val === sel[key][0]);
    lbl.textContent = found ? found.label : sel[key][0];
  } else { lbl.textContent = sel[key].length + ' selected'; }
}

// ── DATE RANGE PICKER (plain date inputs, matches upload.html's Sheets Sync filter) ──

function dateToIso(d) {
  return d ? `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` : '';
}
function isoToDate(s) {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setHours(0,0,0,0);
  return dt;
}

// ── EDITORIAL HERO PERIOD ── the <em> in "Here's how ___ is shaping up."
// reads out the selected date range in plain-English, magazine-headline style
// instead of a static "the week". Recomputed on every renderDashboard() call
// so it always tracks whatever's in the FROM/TO pickers.
const HERO_MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function heroIsSingleWeek(from, to) {
  const diffDays = Math.round((to - from) / 86400000) + 1;
  return diffDays === 7 && from.getDay() === 1 && to.getDay() === 0; // Mon → Sun, exactly 7 days
}

function heroIsSingleCalendarMonth(from, to) {
  if (from.getDate() !== 1) return false;
  if (from.getFullYear() !== to.getFullYear() || from.getMonth() !== to.getMonth()) return false;
  const lastDayOfMonth = new Date(from.getFullYear(), from.getMonth() + 1, 0).getDate();
  return to.getDate() === lastDayOfMonth;
}

// Matches the dashboard's default range: 1st of last month → today.
function heroIsPastMonthToDate(from, to) {
  const today = new Date(); today.setHours(0,0,0,0);
  const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  return from.getFullYear() === lastMonth.getFullYear() && from.getMonth() === lastMonth.getMonth() && from.getDate() === 1 &&
    to.getFullYear() === today.getFullYear() && to.getMonth() === today.getMonth() && to.getDate() === today.getDate();
}

function computeHeroPeriodPhrase(from, to) {
  if (!from || !to) return 'the week';
  const today = new Date(); today.setHours(0,0,0,0);
  const diffDays = Math.round((to - from) / 86400000) + 1;

  // A range that ends in an earlier year is history, not "this week" or "the past
  // few months": name it. "2025" for the whole year, "March 2025" for one month
  // (via heroIsSingleCalendarMonth below), "March to June 2025" for a run of
  // months, "these days in March 2025" for part of one. Kate, 3 Sep 2026, when the
  // backfill opened to 2025.
  if (to.getFullYear() < today.getFullYear() && !heroIsSingleCalendarMonth(from, to)) {
    const y = to.getFullYear(), fy = from.getFullYear();
    const fullYear = fy === y && from.getMonth() === 0 && from.getDate() === 1 && to.getMonth() === 11 && to.getDate() === 31;
    if (fullYear) return String(y);
    const fromMon = HERO_MONTH_NAMES[from.getMonth()], toMon = HERO_MONTH_NAMES[to.getMonth()];
    if (fy === y && from.getMonth() === to.getMonth()) return `these days in ${fromMon} ${y}`;
    return fy === y ? `${fromMon} to ${toMon} ${y}` : `${fromMon} ${fy} to ${toMon} ${y}`;
  }

  if (heroIsSingleWeek(from, to)) return 'this week';
  // Kate, 1 Oct 2026: on the 1st, This month is one day and read "Here's how these
  // days is shaping up". The month so far, or one named day, says it properly.
  const sameMonthNow = from.getFullYear() === today.getFullYear() && from.getMonth() === today.getMonth() && to.getMonth() === today.getMonth();
  if (sameMonthNow && from.getDate() === 1 && to >= today) return 'this month so far';
  if (diffDays === 1) return +to === +today ? 'today' : `${to.getDate()} ${HERO_MONTH_NAMES[to.getMonth()]}`;
  if (diffDays <= 7) return 'these days';

  // Default range gets its own phrase rather than falling into "past few months"
  if (heroIsPastMonthToDate(from, to)) return 'the past month and this month so far';

  if (heroIsSingleCalendarMonth(from, to)) {
    const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    if (from.getFullYear() === lastMonth.getFullYear() && from.getMonth() === lastMonth.getMonth()) return 'last month';
    const monthName = HERO_MONTH_NAMES[from.getMonth()];
    return from.getFullYear() === today.getFullYear() ? `${monthName} this year` : `${monthName} ${from.getFullYear()}`;
  }

  const isYearToDate = from.getFullYear() === today.getFullYear() && from.getMonth() === 0 && from.getDate() === 1 &&
    to.getFullYear() === today.getFullYear() && to.getMonth() === today.getMonth() && to.getDate() === today.getDate();
  if (isYearToDate) return 'the year so far';

  // A range that never leaves one calendar month must never be read out as months.
  // 1-12 Aug fell straight past every case above (not a full month, not last
  // month-to-date, not YTD) and landed on "the past few months" (Kate, 2026-08-12).
  if (from.getFullYear() === to.getFullYear() && from.getMonth() === to.getMonth()) {
    const monthName = HERO_MONTH_NAMES[from.getMonth()];
    const isThisMonth = from.getFullYear() === today.getFullYear() && from.getMonth() === today.getMonth();
    if (isThisMonth && from.getDate() === 1) return 'this month so far';
    return `these days in ${monthName}`;
  }

  // Same trap one step wider: a five-week range straddling two months isn't
  // "months" either. Describe it by how long it actually is.
  if (diffDays < 45) return 'the past few weeks';
  // Kate, 18 Oct 2026: All time (2021 to now) read "the past few months". Two years or more is years.
  if (diffDays >= 700) return 'the past few years';
  return 'the past few months';
}

// The hero used to be four separate spans the page wrote into individually. It is
// one sentence now — the deck — so this returns the pieces and renderDashboard()
// assembles them. Kept as one place so the wording rules stay together.
function heroPeriodPhrasing() {
  const today = new Date(); today.setHours(0,0,0,0);
  const isAll = sel.branch.includes('all');
  const codes = isAll ? ACTIVE_BRANCHES : sel.branch;
  return {
    phrase: computeHeroPeriodPhrase(dateFrom, dateTo),
    verb:   (() => {
      const plural = /^these days/.test(computeHeroPeriodPhrase(dateFrom, dateTo));
      return (dateTo && dateTo < today) ? 'shaped up' : plural ? 'are shaping up' : 'is shaping up';
    })(),

    scope:  isAll ? (isGroupView() ? 'across the UAE and Bahrain' : 'across all branches')
          : codes.length === 1 ? `at ${BRANCH_INFO[codes[0]]?.name || codes[0]}`
          : `across ${codes.map(c => BRANCH_INFO[c]?.name || c).join(', ')}`,
  };
}

// ── HEADER SECTION LABEL + SCROLL PROGRESS ──────────────────────────────
// Kate's spec, 2026-08-03: the header pill names whichever section is
// currently in view (Organisation Pulse → Main Metrics → Revenue Targets →
// Benchmarks → Supporting Metrics) as you scroll the KPI Metrics dashboard,
// and a thin bar under the header fills left-to-right with scroll depth.
// A MutationObserver (not a renderDashboard() hook) drives the initial read
// so it stays correct no matter which of renderDashboard()'s early-return
// paths (loading/empty/error) last touched #mainContent.
// The masthead's small heading for each page: the page's section (or its label) from pages.js.
const VIEW_SECTION_LABELS = {};
TRS_PAGES.forEach(p => { VIEW_SECTION_LABELS[p.id] = p.section || p.label; });

// ── THE VIEW REGISTRY ────────────────────────────────────────
// One list, so adding a page means editing one line instead of three. showView()
// used to hide an inline array that had drifted out of date — it still carried
// 'khalifa' and 'saadiyat', which have not existed for months.
const ALL_VIEWS = TRS_PAGES.map(p => p.id);   // pages.js

// Which pages read the shared branch + period filters. Everything that shows a
// number: the reference pages (stylist cards) and the embedded iframes do not.
const FILTERED_VIEWS = new Set(TRS_PAGES.filter(p => p.filtered).map(p => p.id));   // pages.js

// Of those, the ones that take the Branch filter but fix the period to the ledger
// month. paintFilterChips() greys the Period chips out on these; branch-ledger.js
// explains why they have to. Branch Performance is deliberately absent — it reads
// both filters like any other page.
const LEDGER_VIEWS = new Set(TRS_PAGES.filter(p => p.ledger).map(p => p.id));   // pages.js
// Audit 18 Oct 2026 (P2-06, P3-15): pages that draw from their own loaders and take nothing from the Pulse's computed state (pages.js
// nopulse: the four Ledgers pages, Podium Race and Staff Quadrant). A first load onto one no longer runs the Pulse behind it, and a Branch
// or Period change redraws that page alone (PULSE_STALE, as for Daily Performance); the Pulse catches up when a page that needs it opens.
const NOPULSE_VIEWS = new Set(TRS_PAGES.filter(p => p.nopulse).map(p => p.id));
const NOPULSE_REDRAW = { services: 'renderServiceRankings', reviews: 'renderReviews', ledgerFinancials: 'renderLedgerFinancials', ledgerTargets: 'renderLedgerTargets', ledgerActuals: 'renderLedgerActuals', ledgerStylist: 'renderLedgerStylist', team: 'renderTeam', teamquad: 'renderTeam', supplierspend: 'renderSpend', lostclients: 'renderLostClients', complaints: 'cqRefresh', complaintlog: 'cqRefreshLog', complaintsdetail: 'cdRefresh', marketingspend: 'mspendRefresh', social: 'socMastRefresh', toolspend: 'tsRefresh', dealsperf: 'renderDealsPerf', coursesperf: 'renderCoursesPerf', qrscans: 'renderQrScans', pkkeratin: 'renderKeratin', pkpamper: 'renderPamper', pkdubai: 'renderDubai', pkads499: 'renderAds499', pkhaircolour: 'renderHairColour', pkdir: 'renderCampaignsDirectory', pkschool: 'renderBackToSchool', discountsvouchers: 'renderDiscountsVouchers', clientmix: 'renderClientMix', retention: 'renderRetention', stripedeposits: 'renderStripePhorest', depositcheck: 'renderDepositCheck', servicecal: 'renderServiceCal', leavecal: 'renderLeaveCal', orders: 'renderOrders', stockcost: 'renderStockCost', outofstock: 'renderOutOfStock' };
// Resolved by loadData() once the window, the last day of data, the address and the weekly table (its staff names classify Phorest-only
// people) are in, so a page that needs only those can open before the rest of the load (the freshness badge, the Pulse) is done.
let _winReadyRes = null;
window.trsWindowReady = new Promise(r => { _winReadyRes = r; });

let CURRENT_VIEW = 'dashboard';
// Set when a filter changed while a page that does not use the Pulse's numbers (Google Reviews) was open, so the Pulse
// redraw was skipped; showView() runs it when the next page that needs it opens.
let PULSE_STALE = false;

// Re-render whatever is actually on screen after a filter change.
//
// This replaces five copies of "render the dashboard, then render team if team
// happens to be visible". That pattern was already a near-miss — it only ever
// checked the one other view that existed — and with four ledger pages added it
// would have gone quietly wrong: change the branch on Emma's Summary and you'd
// still be looking at the old branch's numbers.
//
// renderDashboard() runs regardless of which page you are on, because it is what
// repaints the filter chips and the masthead's branch/range line.
function refreshActiveView() {
  // Kate, 9 Oct 2026: "di mapindot, nag llag" on Google Reviews. Every Branch or Period change ran the whole Pulse redraw behind the page for numbers that
  // page never shows. Google Reviews (a native page since 24 Nov 2026, js/reviews.js) is a nopulse page now, so the generic branch below redraws it alone
  // through NOPULSE_REDRAW and the Pulse waits (PULSE_STALE) until a page that needs it is opened.
  // Over the Years reads only the Branch chips (through sel.branch), so like Reviews it skips the Pulse redraw.
  if (CURRENT_VIEW === 'overyears') {
    PULSE_STALE = true;
    paintFilterChips();
    renderOverYears();
    if (typeof spy === 'function') spy();
    return Promise.resolve();
  }
  // Daily Performance reads the masthead's Branch and Period itself and takes nothing from the Pulse, so the same applies (P2-06).
  if (CURRENT_VIEW === 'dailyperf') {
    PULSE_STALE = true;
    paintFilterChips();
    renderDailyPerf();
    if (typeof spy === 'function') spy();
    return Promise.resolve();
  }
  // The pages that take nothing from the Pulse (pages.js nopulse): chips and address now, that page alone.
  const npFn = NOPULSE_VIEWS.has(CURRENT_VIEW) ? window[NOPULSE_REDRAW[CURRENT_VIEW]] : null;
  if (typeof npFn === 'function') {
    PULSE_STALE = true;
    paintFilterChips();
    return Promise.resolve(npFn()).then(() => { if (typeof spy === 'function') spy(); });
  }
  PULSE_STALE = false;
  return renderDashboard().then(() => {
    const visible = v => {
      const n = document.getElementById('view-' + v);
      return n && n.style.display !== 'none';
    };
    if (visible('team') || visible('teamquad')) renderTeam();
    if (visible('branchperf'))    renderBranchPerformance();
    if (visible('dailyperf'))      renderDailyPerf();   // follows the masthead's Branch and Period (15 Oct 2026); Measure is its own
    if (visible('ledgerFinancials')) renderLedgerFinancials();
    if (visible('ledgerTargets')) renderLedgerTargets();
    if (visible('ledgerActuals')) renderLedgerActuals();
    if (visible('ledgerStylist')) renderLedgerStylist();
    if (visible('products'))       renderProducts();
    // Every branch change comes through here — the chips and the dropdown's Save
    // both — so this is the one place the address bar has to be told. spy() rather
    // than trSyncUrl(): the re-render above rebuilds the rail underneath it.
    if (typeof spy === 'function') spy();
  });
}

// ── STYLIST CARDS VIEW ───────────────────────────────────────
// The hair team straight from STAFF_PROFILES, grouped by branch and ordered by
// seniority. Reads no Supabase data and takes no date filter, so it renders
// instantly and can't go stale — it's a reference page, not a report.
// Kate, 2026-08-12: its own nav pill under Team Performance.
// The beauty team joined on 3 Sep 2026, when their own deck gave them cards; before
// that they were left out here on purpose, because a card with no face looks broken
// rather than pending.
// Hair floor first, then the blow-dry bench, then beauty and nails — the order the
// 2nd-batch cards joined in (Sep 2026). A role missing from this list sorts first
// (indexOf -1), so new roles must be added here or they float above Style Director:
// Kim's "Senior Nail Technician" did exactly that for as long as this list still
// said "Nail Art Expert", which is what her card called her one batch earlier.
// Creative Director first (14 Oct 2026: Callum and Paul Standenmay, Phorest's own category).
const STYLIST_ROLE_ORDER = ['Creative Director', 'Style Director', 'Senior Stylist', 'Stylist', 'Junior Stylist',
  'Blow-Dry Specialist', 'Senior Beauty Therapist', 'Beauty Therapist',
  'Senior Nail Technician', 'Nail Technician', 'Assistant',
  'Receptionist']; // Kate, 16 Nov 2026: front desk joins the list with Jessa Padilla (KCA), after the Assistants; it counts as "1 receptionist" in the branch heading

// ── ONE STYLIST CARD, AS THE DESIGNED PDF ────────────────────
// Kate, 2026-08-13: the hand-built HTML replica of the A3 card was ugly, and an
// exported image loses the one thing the PDF gives you for free — the words stay
// selectable, so you can highlight and lift copy straight off the card.
//
// So this shows the real PDF. Not the decks in _source/, which are one file each
// for a whole team (hair, 40 pages; beauty, 17) - scripts/split-stylist-cards.py
// cuts those into assets/stylist-cards/<name>.pdf, one page each, ~600KB.
//
// It is drawn by pdf.js rather than handed to the browser's own PDF viewer in an
// iframe. That viewer was the first attempt and it left grey dead space: it scales
// the page to about 89% of the frame and pads the rest, and its layout sits in a
// separate process where it can be neither measured nor styled. Drawing the page
// ourselves means it fills the box exactly, with no viewer chrome, no scroll to
// trap, the same result in every browser, and — because pdf.js lays real text over
// the canvas — Ctrl+F now finds words on the card too.
//
// Capped at 860px: any wider and one stylist is three screens tall. The box states
// the A3 aspect (842.25 x 1190.25pt) so the row reserves its height before the
// file arrives.
//
// Kate, 2026-08-14: it opens SMALL. A card at 860px was three screens of scroll
// before you could even confirm it was the stylist you meant, so the preview sits
// at the .sc-detail-in width (~330px) and "Full view" is what promotes it to the
// whole row. Both live in CSS off .sc-item.full — nothing here measures anything.
// Bump when any card is re-exported. Kate, 2026-08-14: the JS files have carried
// ?v= stamps for a while and the cards did not, so Katie's redrawn card would have
// arrived looking exactly like a card that was never updated — the browser holds
// these hard, and no number of refreshes tells you which one you are looking at.
const STYLIST_CARD_V = '20261018a';

function stylistCardEmbed(name) {
  const src = `assets/stylist-cards/${encodeURIComponent(String(name || '').toLowerCase())}.pdf?v=${STYLIST_CARD_V}`;
  return `
    <div class="sc-detail" data-detail>
      <div class="sc-detail-in">
        <div class="stylistCardBox" data-card="${src}"
             style="position:relative;width:100%;aspect-ratio:842.25/1190.25;border-radius:8px;
                    overflow:hidden;box-shadow:var(--shadow);background:#2D2E37"></div>
        <div class="sc-acts">
          <button class="sc-btn" onclick="toggleStylistCardSize(this)">Full view</button>
          <a href="${src}" target="_blank" rel="noopener noreferrer">Open in a new tab &#8599;</a>
        </div>
      </div>
    </div>`;
}

// pdf.js is ~1.7MB with its worker, so it is fetched on the first card anyone
// opens and never on page load. Vendored in vendor/pdfjs (v4.10.38, Apache-2.0)
// rather than pulled from a CDN, so the dashboard has no outside dependency.
let pdfjsLibPromise = null;
function loadPdfjs() {
  if (!pdfjsLibPromise) {
    pdfjsLibPromise = import('./vendor/pdfjs/pdf.min.mjs').then(lib => {
      lib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.mjs';
      return lib;
    });
  }
  return pdfjsLibPromise;
}

async function drawStylistCard(box) {
  const url = box.dataset.card;
  if (!url) return;                       // already drawn, or drawing
  delete box.dataset.card;
  try {
    const lib = await loadPdfjs();
    const page = await (await lib.getDocument(url).promise).getPage(1);
    // Drawn at the widest the card can ever be SHOWN at, not at the box's current
    // width: the preview opens small and "Full view" widens it to 860px, and a page
    // rasterised at 330px then stretched to 860px is a smear. The canvas is CSS-
    // scaled down for the preview, which costs nothing and stays crisp both ways.
    // Bounded by the viewport so a phone doesn't allocate a desktop-sized canvas.
    const width = Math.min(860, Math.max(300, (window.innerWidth || 860) - 80));
    const scale = width / page.getViewport({ scale: 1 }).width;
    const viewport = page.getViewport({ scale });

    // Draw at the device's pixel density, capped at 2: a 3x phone would allocate
    // ~38MB of canvas for a card that looks no better than 2x.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width * dpr);
    canvas.height = Math.round(viewport.height * dpr);
    canvas.style.cssText = 'display:block;width:100%;height:auto';
    box.appendChild(canvas);
    const drawing = page.render({
      canvasContext: canvas.getContext('2d'),
      viewport,
      transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0]
    }).promise;

    // The invisible copy of the words, sitting exactly over the drawing. Built
    // without waiting on the drawing, which is the slower half and can be starved
    // outright in a background tab — the words should not hang on the picture.
    // Sized at the width we rendered at, then CSS-scaled if the column changes
    // width, which keeps the spans lined up without redrawing the page.
    const layer = document.createElement('div');
    layer.className = 'textLayer';
    layer.style.width = `${viewport.width}px`;
    layer.style.height = `${viewport.height}px`;
    layer.style.setProperty('--scale-factor', scale);
    box.appendChild(layer);
    await new lib.TextLayer({
      textContentSource: await page.getTextContent(),
      container: layer,
      viewport
    }).render();

    // Kept on the element so the things that change this box's width — "Full view",
    // switching density, a window resize — can re-fit the words over the drawing by
    // hand. A ResizeObserver was doing this alone and is still here, but it is not
    // to be trusted on its own: in the embedded preview browser it never fires at
    // all, and then the selectable text sits offset from the artwork underneath.
    const fit = () => layer.style.transform = `scale(${(box.clientWidth || width) / viewport.width})`;
    box._fitTextLayer = fit;
    fit();
    if (window.ResizeObserver) new ResizeObserver(fit).observe(box);
    await drawing;
  } catch (err) {
    // Nothing to salvage in place, so point at the file itself.
    console.error('Stylist card failed to draw', url, err);
    box.innerHTML = `<div style="padding:22px;color:#FAF8F3;font-size:15.5px;line-height:1.5">
      This card couldn&rsquo;t be drawn here. Use the link below to open the PDF.</div>`;
  }
}

function toggleStylistCard(headerEl) {
  const item = headerEl.closest('.sc-item');
  if (!item || !item.dataset.hasCard) return;
  const opening = !item.classList.contains('open');
  item.classList.toggle('open', opening);
  headerEl.setAttribute('aria-expanded', String(opening));
  // Closing forgets "Full view": reopening should give you the small preview again,
  // which is the whole point of opening small.
  if (!opening) {
    item.classList.remove('full');
    const btn = item.querySelector('.sc-acts .sc-btn');
    if (btn) btn.textContent = 'Full view';
  }
  // Drawn on first open only: 44 cards is 26MB, and a card nobody opens should cost
  // nothing. What is drawn stays drawn, so closing and reopening doesn't refetch —
  // but it may have been closed at one width and reopened at another, so the words
  // are re-fitted over the drawing either way.
  if (opening) {
    drawStylistCard(item.querySelector('.stylistCardBox'));
    refitStylistTextLayers(item);
  }
  updateStylistBar();
}

// "Full view" — the open card takes the whole row and the artwork goes to 860px.
// Only the CSS class changes: drawStylistCard() already rasterised the page at that
// width, so this is a scale of an existing canvas, not a redraw.
function toggleStylistCardSize(btn) {
  const item = btn.closest('.sc-item');
  if (!item) return;
  const full = item.classList.toggle('full');
  btn.textContent = full ? 'Smaller' : 'Full view';
  refitStylistTextLayers(item);
}

// Re-aligns the invisible selectable words over every card drawn inside `root`.
// Called wherever a card box changes width without being redrawn.
function refitStylistTextLayers(root) {
  (root || document).querySelectorAll('.stylistCardBox').forEach(box => {
    if (typeof box._fitTextLayer === 'function') box._fitTextLayer();
  });
}
addEventListener('resize', () => refitStylistTextLayers());

// ── THE STICKY BAR: DENSITY + A WAY OUT ──────────────────────
// Kate, 2026-08-14: switch density from the top right, and close everything you
// have opened without hunting back up the page for each chevron. It is sticky so
// both stay reachable however far down the team you are.
const STYLIST_VIEW_MODES = ['list', 'pills', 'cards'];
let stylistViewMode = 'cards';
try {
  const saved = localStorage.getItem('trsStylistView');
  if (STYLIST_VIEW_MODES.includes(saved)) stylistViewMode = saved;
} catch (e) { /* private mode: the default is fine */ }

// Re-classes the existing grids rather than re-rendering: a re-render would drop
// every pdf.js canvas already drawn and refetch those PDFs on the next open.
function setStylistView(mode) {
  if (!STYLIST_VIEW_MODES.includes(mode)) return;
  stylistViewMode = mode;
  try { localStorage.setItem('trsStylistView', mode); } catch (e) { /* not fatal */ }
  const host = document.getElementById('stylistCardsContent');
  if (!host) return;
  host.querySelectorAll('.sc-grid').forEach(g => {
    STYLIST_VIEW_MODES.forEach(m => g.classList.toggle('mode-' + m, m === mode));
  });
  host.querySelectorAll('.sc-seg button').forEach(b => {
    const on = b.dataset.mode === mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  // The three densities give an open card three different widths.
  refitStylistTextLayers(host);
}

function collapseAllStylistCards() {
  const host = document.getElementById('stylistCardsContent');
  if (!host) return;
  host.querySelectorAll('.sc-item.open').forEach(item => {
    item.classList.remove('open', 'full');
    const head = item.querySelector('.sc-head');
    if (head) head.setAttribute('aria-expanded', 'false');
    const btn = item.querySelector('.sc-acts .sc-btn');
    if (btn) btn.textContent = 'Full view';
  });
  updateStylistBar();
}

// The button only exists while there is something to close, and says how much.
function updateStylistBar() {
  const host = document.getElementById('stylistCardsContent');
  const btn = document.getElementById('stylistCloseAll');
  if (!host || !btn) return;
  const n = host.querySelectorAll('.sc-item.open').length;
  btn.hidden = n === 0;
  btn.textContent = `Hide ${n} open card${n === 1 ? '' : 's'}`;
}

// The hair team, de-duplicated, grouped by branch, each group ordered by seniority.
// Pulled out of renderStylistCards() so the sidebar's branch jumps are built from the
// same grouping the page is: one list, one order, one set of counts. Two readings of
// STAFF_PROFILES would eventually disagree, and a rail that offers a section the page
// doesn't have is worse than no rail.
// Kate, 16 Sep 2026: the branch heading's count read "16 stylists" for Khalifa City
// even though 6 of those 16 are beauty/nail roles, not stylists — "should be 10
// stylists · 2 blow dry specialists · 3 senior beauty therapists · 1 senior nail
// technician". The four hair-floor roles (Style Director through Junior Stylist)
// collapse into one "stylist" bucket; everything else in STYLIST_ROLE_ORDER gets its
// own count, in that order, and only roles actually present in the group are shown.
const STYLIST_COUNT_HAIR_ROLES = new Set(['Style Director', 'Senior Stylist', 'Stylist', 'Junior Stylist']);

function stylistCountLabel(list) {
  const counts = new Map();
  list.forEach(s => {
    const bucket = STYLIST_COUNT_HAIR_ROLES.has(s.role) ? 'stylist' : String(s.role || '').toLowerCase().replace(/-/g, ' ');
    counts.set(bucket, (counts.get(bucket) || 0) + 1);
  });
  const order = ['stylist', ...STYLIST_ROLE_ORDER
    .filter(r => !STYLIST_COUNT_HAIR_ROLES.has(r))
    .map(r => r.toLowerCase().replace(/-/g, ' '))];
  return order
    .filter(bucket => counts.has(bucket))
    .map(bucket => `${counts.get(bucket)} ${bucket}${counts.get(bucket) === 1 ? '' : 's'}`)
    .join(' · ');
}

// Resigned-status overrides from the staff_status table (staff_name, resigned),
// set from the Upload Portal's Team Roster tab instead of a hand edit to
// staff-profiles.js's own `resigned:true` entries. Fetched once and reused;
// loadStaffStatusOverrides() is only called again by a manual refresh path if
// one is ever added. Kate, 19 Sep 2026.
let STAFF_STATUS_OVERRIDES = null;
async function loadStaffStatusOverrides() {
  try {
    const { data, error } = await sb.from('staff_status').select('staff_name,resigned');
    if (error) throw error;
    STAFF_STATUS_OVERRIDES = new Map((data || []).map(r => [r.staff_name, r.resigned]));
  } catch (e) {
    console.error('staff_status load failed', e);
    STAFF_STATUS_OVERRIDES = new Map();
  }
  return STAFF_STATUS_OVERRIDES;
}

// bothCountries (Kate, 3 Oct 2026): every card in the UAE and Bahrain, whichever
// country the masthead is on. The Staff Cards page itself keeps to the masthead's.
function stylistBranchGroups(bothCountries) {
  if (typeof STAFF_PROFILES === 'undefined') return [];
  // Dedupe by photo: alias keys (e.g. a stylist listed under two spellings) point
  // at the same person and must not produce two cards. Falls back to photoFull,
  // then ig, then the profile's own (always-unique) name key — without that last
  // fallback, anyone with neither a photo nor an Instagram handle (e.g. Stuart,
  // Goncalo, or current assistants like Ercely) had no key at all and silently
  // never rendered. Kate, 17 Sep 2026.
  const seen = new Set();
  const people = Object.entries(STAFF_PROFILES).filter(([name, p]) => {
    const k = p.photo || p.photoFull || p.ig || name;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });

  // Kate, 19 Sep 2026: "dito mo na lang i add lahat ng former team members, gawan
  // mo na lang ng sariling tab" — former team used to sit inside their old
  // branch's section (Samantha/Sophie/Toni/Zandra inside Khalifa City, etc.),
  // which scattered them across four sections instead of being one list. Every
  // resigned person now lands in the 'other' bucket regardless of their real
  // branch — that bucket renders as "Former Stylists" below — while `branch` on
  // the profile itself is untouched (Team Roster in the Upload Portal still
  // needs it to group by where they actually worked).
  // Kate, 21 Sep 2026: "rovina is a former beautician, not stylist — gawa ka na
  // lang ng another sub section tab under former stylists" — a resigned beauty/nail
  // role (role containing "Beauty" or "Nail") now lands in its own 'other-beauty'
  // bucket, rendered as "Former Beauty Team" right after "Former Stylists" instead
  // of being mixed into the hair team's former-staff grid.
  // Kate, 14 Oct 2026: "Former Front Desk group" — a resigned receptionist or coordinator (role containing
  // "Receptionist", "Front Desk" or "Coordinator", e.g. Emmalyn Daza) lands in its own 'other-front-desk' bucket,
  // rendered as "Former Front Desk" after "Former Beauty Team", instead of under Former Stylists.
  const byBranch = new Map();
  people.forEach(([name, p]) => {
    const override = STAFF_STATUS_OVERRIDES && STAFF_STATUS_OVERRIDES.has(name)
      ? !!STAFF_STATUS_OVERRIDES.get(name) : p.resigned;
    let b;
    if (override) {
      b = /Beauty|Nail/i.test(p.role || '') ? 'other-beauty'
        : /Receptionist|Front Desk|Coordinator/i.test(p.role || '') ? 'other-front-desk' : 'other';
    } else {
      b = p.branch || 'other';
    }
    if (!byBranch.has(b)) byBranch.set(b, []);
    byBranch.get(b).push({ name, ...p, resigned: override });
    // Someone who works at two branches shows under both (Virginija, MC + SAA,
    // Kate, 2 Oct 2026). The extra copy is marked, so the card id and search
    // keep to the home branch's one.
    if (!override) (p.alsoAt || []).forEach(x => {
      if (!byBranch.has(x)) byBranch.set(x, []);
      byBranch.get(x).push({ name, ...p, resigned: false, alsoAtCopy: true });
    });
  });

  const order = bothCountries ? UAE_ACTIVE.concat(BH_BRANCHES) : ACTIVE_BRANCHES;
  return [...order, 'other', 'other-beauty', 'other-front-desk'].filter(b => byBranch.has(b)).map(b => ({
    branch: b,
    colour: BRANCH_INFO[b]?.colorLight || BRANCH_INFO[b]?.color || 'var(--muted)',
    // Kate, 19 Sep 2026: "instead of 'other', say 'Former Stylists'" — the rail's
    // "On this page" jump was printing the raw bucket key since 'other' has no
    // BRANCH_INFO entry. Matches the section heading below it, which special-cases
    // the same string. 'other-beauty' gets the same treatment, 21 Sep 2026.
    label: BRANCH_INFO[b]?.name
      || (b === 'other' ? 'Former Stylists' : b === 'other-beauty' ? 'Former Beauty Team' : b === 'other-front-desk' ? 'Former Front Desk' : b),
    list: byBranch.get(b).sort((x, y) => {
      const d = STYLIST_ROLE_ORDER.indexOf(x.role) - STYLIST_ROLE_ORDER.indexOf(y.role);
      return d !== 0 ? d : x.name.localeCompare(y.name);
    }),
  }));
}

// ── THE BRANCH JUMPS ─────────────────────────────────────────
// Kate, 2026-08-14: 44 cards across four branch sections is a long scroll, so the
// sidebar carried the branches as sub-items under Stylist Cards. They live on the
// page itself now, in its "On this page" rail — same four jumps, one level closer to
// what they move, and they do not scroll away with the sidebar. renderStylistBranchNav()
// and the .nav-kid markup went with them; this is the jump itself, which the rail calls.
//
// Lands the branch heading just below the fixed masthead AND the sticky density bar,
// which between them own the top ~100px — scrollIntoView() alone would park it
// underneath both. Only switches view when it has to: showView() re-renders, which
// would close every card you had open just to move down the page.
function jumpToStylistBranch(branch) {
  const view = document.getElementById('view-stylists');
  if (!view) return;
  if (view.style.display === 'none') {
    showView('stylists', document.querySelector('.nav-sub[onclick*="stylists"]'));
  }
  const target = document.getElementById('scBranch-' + branch);
  if (!target) return;
  const masthead = parseFloat(getComputedStyle(document.documentElement)
    .getPropertyValue('--topbar-cond-h')) || 104;
  const bar = document.querySelector('.sc-bar');
  const top = target.getBoundingClientRect().top + window.scrollY
    - masthead - (bar ? bar.offsetHeight : 0) - 10;
  window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}

async function renderStylistCards() {
  const host = document.getElementById('stylistCardsContent');
  if (!host) return;
  // The card words (stylist-cards.js) load on first use. If this draw ran before they arrived (an old pages.js beside a new index for a few minutes
  // after a push, or a draw that did not go through showView), draw again once they are in, so no card is missing from a page that says it has them.
  if (typeof STYLIST_CARDS === 'undefined' && typeof trsLazy === 'function' && !renderStylistCards._again) {
    renderStylistCards._again = true;
    trsLazy('sc').then(() => { renderStylistCards._again = false; renderStylistCards(); }, () => { renderStylistCards._again = false; });
  }
  if (typeof STAFF_PROFILES === 'undefined') {
    host.innerHTML = `<div class="loading">Stylist profiles didn’t load.</div>`;
    return;
  }
  // Fetched once per page load: a resigned toggle flipped from the Upload
  // Portal mid-session needs a refresh here to show, same as any other figure.
  if (!STAFF_STATUS_OVERRIDES) await loadStaffStatusOverrides();
  // The same "On this page" rail the Ledgers pages carry — Kate, 2026-08-14. The
  // sidebar's branch list is one nav level up and scrolls away with the sidebar;
  // this one sits in the page's own gutter and lights the branch you are reading.
  // It jumps through jumpToStylistBranch() rather than lgJump(), because this page
  // has a sticky density bar to clear on top of the masthead.
  const groups = stylistBranchGroups();
  const rail = groups.map(g =>
    [`scBranch-${g.branch}`, g.label, `event.preventDefault();jumpToStylistBranch('${g.branch}')`]);
  const sections = groups.map(({ branch: b, colour, label, list }) => {
    // Kate, 21 Sep 2026: "assistants: umbrella only" — Saadiyat's shared-cell assistant
    // rows (MYRA/APOL, MARIA/APOL, MAY/XAV, and the standalone APOL/KATHY/MARIA/XAVRINA
    // entries) were each rendering their own card, one per distinct name in
    // staff-profiles.js. Those individual STAFF_PROFILES entries stay exactly as they
    // are — the ledger reconciliation and stylistCountLabel() below still need every one
    // of them by name — but the card grid itself now shows a single "Assistants" card per
    // branch instead of one per name. `list` (unchanged) is what stylistCountLabel() above
    // already counted from, so "N assistants" in the section heading still reflects the
    // real headcount.
    const assistantCount = list.filter(s => s.role === 'Assistant').length;
    const cardsList = assistantCount
      ? [...list.filter(s => s.role !== 'Assistant'), { name: 'Assistants', role: 'Assistant', branch: b }]
      : list;
    const cards = cardsList.map(s => {
      const nameHtml = s.ig
        ? `<a href="https://instagram.com/${encodeURIComponent(s.ig)}" target="_blank" rel="noopener noreferrer"
              style="color:inherit;text-decoration:none;border-bottom:1px solid ${colour}">${escapeHtml(s.name)}</a>`
        : escapeHtml(s.name);
      const handle = s.ig
        ? `<a href="https://instagram.com/${encodeURIComponent(s.ig)}" target="_blank" rel="noopener noreferrer"
              style="font-size:13.5px;color:var(--muted);text-decoration:none">@${escapeHtml(s.ig)}</a>`
        : '';
      // Outside the Instagram link on purpose: the link is the first name, and a
      // surname that opened Instagram would be a surprise. Sized in em off .sc-name,
      // so it shrinks with the name in list and pills without a rule of its own.
      const surname = s.last ? ` <span class="sc-last">${escapeHtml(s.last)}</span>` : '';
      // No border-radius or background on the image: the rounded accent block is
      // part of the PNG, and clipping it would remove the head overhang. Sizing
      // lives in .sc-photo, which each density mode overrides.
      // `resigned` (former team, kept for the record) desaturates the photo and
      // fades the name below — see the STAFF_PROFILES comment on this section.
      // `photoFull` is a repo-relative path (used for former team whose photo lives
      // outside assets/staff/) — encodeURI, not encodeURIComponent, so its slashes
      // survive; plain `photo` stays relative to assets/staff/ as before.
      const photo = s.photoFull
        ? `<img class="sc-photo${s.resigned && !s.blank ? ' is-resigned' : ''}" src="${encodeURI(s.photoFull)}" alt="" loading="lazy" decoding="async"
               onerror="this.style.display='none'">`
        : s.photo
        ? `<img class="sc-photo${s.resigned ? ' is-resigned' : ''}" src="assets/staff/${encodeURIComponent(s.photo)}" alt="" loading="lazy" decoding="async"
               onerror="this.style.display='none'">`
        : '';
      // STYLIST_CARDS is the roster of who has artwork: its 44 keys match the 44
      // files in assets/stylist-cards/ exactly, so it answers "is there a card?"
      const card = (typeof STYLIST_CARDS !== 'undefined') ? STYLIST_CARDS[s.name] : null;
      // Collapsed by default: 44 A3 cards at once is 26MB and a wall of scroll.
      // The grid is what makes the team scannable.
      const detail = card ? stylistCardEmbed(s.name) : '';
      const chevron = card ? `<span class="sc-chev">&#9660;</span>` : '';
      // Pills mode hides the role line, so the title carries it there.
      // The id is what the hover menu's "Staff card" jump lands on (staff-links.js).
      const cardId = (typeof staffLinkId === 'function' && !s.alsoAtCopy) ? ` id="${staffLinkId(staffLinkKey(s.name))}"` : '';
      const whoName = (typeof staffWho === 'function')
        ? staffWho(s.name, nameHtml + surname, { dept: /Beauty|Nail/.test(s.role || '') ? 'beauty' : 'hair', branch: b })
        : nameHtml + surname;
      return `
        <div class="sc-item"${cardId}${card ? ' data-has-card="1"' : ''}
             title="${escapeHtml([s.name, s.last].filter(Boolean).join(' '))} · ${escapeHtml(s.title || s.role || '')}">
          <div class="sc-head"${card ? ' onclick="toggleStylistCard(this)" aria-expanded="false"' : ''}>
            ${photo}
            <div class="sc-meta">
              <div class="sc-name${s.resigned ? ' is-resigned' : ''}">${whoName}</div>
              <div class="sc-role" style="color:${colour}">${escapeHtml(s.title || s.role || '')}</div>
              <div class="sc-handle">${handle}</div>
            </div>
            ${chevron}
          </div>
          ${detail}
        </div>`;
    }).join('');
    // The id is what the sidebar's branch jumps aim at. Scoped with a prefix rather
    // than the bare branch key, which is short enough to collide with anything.
    return `
      <div class="section-label" id="scBranch-${b}" data-scrollspy="Staff Cards"
           style="display:flex;align-items:center;gap:7px;margin-top:22px;margin-bottom:10px;
                  scroll-margin-top:170px">
        <span style="display:inline-block;width:8px;height:8px;border-radius:50%;
                     background:${colour};flex-shrink:0"></span>
        <span>${escapeHtml(label)}<span class="sl-sub"><span class="sl-dot"> · </span>${stylistCountLabel(list)}</span></span>
      </div>
      <div class="sc-grid mode-${stylistViewMode}">${cards}</div>`;
  }).join('');

  // The bar is the first thing in the view and sticks under the masthead, so the
  // density switch and the way out of a pile of open cards are always to hand.
  const seg = [['list', 'List'], ['pills', 'Pills'], ['cards', 'Cards']].map(([m, label]) =>
    `<button type="button" data-mode="${m}" class="${m === stylistViewMode ? 'on' : ''}"
             aria-pressed="${m === stylistViewMode}"
             onclick="setStylistView('${m}')">${label}</button>`).join('');

  host.innerHTML = `
    <div class="sc-bar">
      <span class="sc-bar-t">Staff Cards</span>
      <span class="sc-bar-sp"></span>
      <button type="button" class="sc-btn" id="stylistCloseAll"
              onclick="collapseAllStylistCards()" hidden>Hide open cards</button>
      <div class="sc-seg" role="group" aria-label="Card density">${seg}</div>
    </div>
    <div style="font-size:15.5px;color:var(--muted);margin:8px 0 4px;max-width:760px">
      The hair and beauty teams across all four branches. Names link to Instagram.
    </div>
    ${typeof lgShell === 'function' ? lgShell(rail, sections) : sections}`;
  if (typeof spy === 'function') spy();
}

function setHeaderSectionLabel(text) {
  const el = document.getElementById('headerSectionLabel');
  if (el && text) el.textContent = text;
}

// The header pill used to name whichever section had scrolled past the top of an
// inner scroll area, and a thin bar under it filled with scroll depth. Both were
// answers to a layout that no longer exists: the page scrolls in the window now,
// and the sticky index rail down the left margin says where you are, in words,
// against the sections it can also take you to. The masthead sub-line names the
// VIEW instead, set once by showView(). Kate, 2026-08-14.
// Kept as a no-op rather than deleted: it is still called from the view switcher
// paths that predate this change, and a missing function there is a thrown error.
function updateScrollProgress() { /* superseded by the side rail's spy() */ }

// Plain-English "so what" layer above the hero KPIs — reuses the same sc()/TARGETS
// bands as the per-card statusBanner()s, just rolled up into one sentence that reacts
// to whichever branch + date range is currently selected.
function computeStatusStatement(s, branchLabel, periodPhrase, treatmentPct, retailPct) {
  // "June this year" / "May 2026" name a specific past month and read as a noun
  // phrase in the hero headline ("...is shaping up"), but need "in" once they're
  // used adverbially here ("KPIs in June this year") — relative phrases like
  // "this week"/"last month"/"the year so far" already work without it.
  // The past-year phrases ("2025", "March to June 2025", "March 2025 to June 2026")
  // are nouns in the same way and take the same "in".
  const adverbialPhrase = /^(\d{4}|[A-Z][a-z]+ (this year|\d{4})|[A-Z][a-z]+( \d{4})? to [A-Z][a-z]+ \d{4})$/.test(periodPhrase) ? `in ${periodPhrase}` : periodPhrase;
  const checks = [
    { label: 'Avg Bill',    status: sc(s.avgBill||0, TARGETS.hairAvgBill) },
    { label: 'Rebooking %', status: sc(s.rebookPct||0, TARGETS.rebookPct) },
    ...(() => { const c = ncrCountOf(s), t = (isGroupView() || isBahrainView()) ? null : ncrTargetFor(sel.branch, dateFrom, dateTo);
                return (c != null && t) ? [{ label: 'NCR', status: sc(c, t) }] : []; })(),
    { label: 'Treatment %', status: sc(treatmentPct||0, TARGETS.treatmentPct) },
    { label: 'Retail %',    status: sc(retailPct||0, TARGETS.retailPct) },
  ];
  const goodCount = checks.filter(c => c.status === 'good').length;
  const flagged   = checks.filter(c => c.status === 'bad' || c.status === 'critical').map(c => c.label);
  const warned    = checks.filter(c => c.status === 'warn').map(c => c.label);

  if (flagged.length) {
    return `${branchLabel} is on track on ${goodCount} of ${checks.length} KPIs ${adverbialPhrase} — ${flagged.join(' and ')} need${flagged.length===1?'s':''} attention.`;
  }
  if (warned.length) {
    return `${branchLabel} is close to target across the board ${adverbialPhrase} — keep pushing on ${warned.join(' and ')}.`;
  }
  return `${branchLabel} is hitting target on every KPI ${adverbialPhrase}. Strong stretch.`;
}

// "At a glance" narrative — Hair (revenue, rebooking, treatment, avg bill) then
// Beauty (revenue, rebooking, avg bill), read as two plain sentences instead of
// a KPI-count rollup. Reuses sc() so the good/warn/bad read matches the rest
// of the dashboard. Per Kate's spec, 2026-08-03.
// Kate, 3 Oct 2026: the Hair and Beauty cards print whole dirhams, like every other
// figure on the Pulse (they read "AED 12,245,992.91" and "AED 200.00").
const fmtAEDw = n => CUR() + ' ' + Math.round(n || 0).toLocaleString('en-GB');
function glanceClause(value, target, unit, goodPhrase, warnPhrase, badPhrase) {
  if (value == null) return 'not in the ledger for this period';
  if (target == null) return `at <strong>${unit === 'AED' ? fmtAEDw(value||0) : fmtPct(value||0)}</strong>, no target set for this branch yet`;
  const status = sc(value||0, target);
  const valColor = status === 'good' ? 'var(--good)' : 'var(--bad)';
  const val = `<strong style="color:${valColor}">${unit === 'AED' ? fmtAEDw(value||0) : fmtPct(value||0)}</strong>`;
  const tgt = `<strong>${unit === 'AED' ? fmtAEDw(target) : `${target}%`}</strong>`;
  if (status === 'good') return `${goodPhrase} at ${val}`;
  if (status === 'warn') return `${warnPhrase} at ${val}, just off the ${tgt} mark`;
  return `${badPhrase} at ${val} against a ${tgt} goal`;
}

function computeAtAGlanceExplanation(s, hairRevenue, hairTreatmentPct) {
  // Kate, 1 Oct 2026: services only, so say so. The receipt card's Hair net take
  // adds retail, and two different "hair" totals on one page read as an error.
  const hair = `Hair services brought in <strong>${fmtAEDw(hairRevenue)}</strong> before retail. Rebooking is ${glanceClause(s.hairRebookPct, TARGETS.rebookPct, 'pct', 'holding steady', 'getting there', 'lagging')}, treatment uptake is ${glanceClause(hairTreatmentPct, TARGETS.treatmentPct, 'pct', 'right on target', 'trending the right way', 'falling short')}, and avg bill is ${glanceClause(s.hairAvgBill, TARGETS.hairAvgBill, 'AED', 'comfortably ahead', 'nearly there', 'below where it needs to be')}.`;
  const beauty = `Beauty services brought in <strong>${fmtAEDw(s.beautySales||0)}</strong> before retail. Rebooking is ${glanceClause(s.beautyRebookPct, TARGETS.rebookPct, 'pct', 'holding steady', 'getting there', 'lagging')}, and avg bill is ${glanceClause(s.beautyAvgBill, TARGETS.beautyAvgBill, 'AED', 'comfortably ahead', 'nearly there', 'below where it needs to be')}.`;
  return { hair, beauty };
}

function applyDateRange() {
  dateFrom = isoToDate(document.getElementById('dateRangeFrom').value);
  dateTo   = isoToDate(document.getElementById('dateRangeTo').value) || dateFrom;
  periodPick = 'Custom';   // the inputs stay open, so a mistyped range can be fixed in place

  rebuildDependentDrops();
  refreshActiveView();
}

// Default range: 1st of this month → today (This month). Until 7 Oct 2026 it was the
// 1st of last month → today (Last month + this). Before that, Jan 1 (year-to-date),
// changed
// per Kate's request, 2026-08-03 — she was manually re-applying this same range
// every time. "Today" as the upper bound is still safe even if today's sync
// hasn't landed yet (branch_staff_daily/phorest_staff_daily sync daily).
// No longer matches ssSetDefaultFilterDates() in upload/sheet-sync.js — that's
// the Upload Portal's own filter (browsing everything uploaded this year), a
// different use case, and still defaults to Jan 1.
async function setDefaultRange() {
  const today = new Date(); today.setHours(0,0,0,0);
  // Kate, 7 Oct 2026: the default is This month; the Last month + this window is gone.
  const from = new Date(today.getFullYear(), today.getMonth(), 1);
  const to = clampData(today, from);
  dateFrom = from;
  dateTo   = to;
  const fromInput = document.getElementById('dateRangeFrom');
  const toInput   = document.getElementById('dateRangeTo');
  if (fromInput) fromInput.value = dateToIso(from);
  if (toInput)   toInput.value   = dateToIso(to);
}

// Kate, 18 Oct 2026: "when toggling for dates can we add a today button". Both dates become today and it applies.
function setDateToday() {
  const t = new Date(); t.setHours(0,0,0,0);
  document.getElementById('dateRangeFrom').value = dateToIso(t);
  document.getElementById('dateRangeTo').value = dateToIso(t);
  applyDateRange();
}

async function clearDateRange() {
  periodPick = null;       // back to a named window, so no picker stays open
  await setDefaultRange();
  rebuildDependentDrops();
  refreshActiveView();
}

function getWeekDatesFromLabel(label) {
  if (!label) return null;
  const monthMap = { JAN:0,FEB:1,MAR:2,APR:3,MAY:4,JUN:5,JUL:6,AUG:7,SEP:8,OCT:9,NOV:10,DEC:11 };
  const m = label.match(/\(([A-Z]{3})\s+(\d+)\s*[–\-]\s*([A-Z]{3})\s+(\d+)\)/i);
  if (!m) return null;
  const startMon = m[1].toUpperCase(), startDay = parseInt(m[2]);
  const endMon   = m[3].toUpperCase(), endDay   = parseInt(m[4]);
  const yearMatch = label.match(/20\d\d/);
  const endYear   = yearMatch ? parseInt(yearMatch[0]) : new Date().getFullYear();
  const endMonth   = monthMap[endMon];
  const startMonth = monthMap[startMon];
  const startYear = (startMonth === 11 && endMonth === 0) ? endYear - 1 : endYear;
  const start = new Date(startYear, startMonth, startDay); start.setHours(0,0,0,0);
  const end   = new Date(endYear,   endMonth,   endDay);   end.setHours(0,0,0,0);
  return { start, end };
}

function getFilteredData(ignoreBranch = false) {
  return allData.filter(d => {
    if (!ignoreBranch && !sel.branch.includes('all') && !sel.branch.includes(d.branch)) return false;
    if (dateFrom || dateTo) {
      const weekDates = getWeekDatesFromLabel(d.week_label);
      const checkDate = weekDates ? weekDates.start : (new Date(d.uploaded_at), (() => { const u = new Date(d.uploaded_at); u.setHours(0,0,0,0); return u; })());
      if (dateFrom && checkDate < dateFrom) return false;
      if (dateTo   && checkDate > dateTo)   return false;
    }
    return true;
  });
}

function branchesWithNoData() {
  const present = new Set(getFilteredData(true).map(d => d.branch));
  return new Set(Object.keys(BRANCH_INFO).filter(b => !present.has(b)));
}

function aggDailyData(dailyRows, branchStaffRows, phorestStaffRows, rebookRows) {
  const hasLedgerData = branchStaffRows && branchStaffRows.length;
  const hasPhorest    = phorestStaffRows && phorestStaffRows.length;
  if (!hasLedgerData && !hasPhorest && (!dailyRows || !dailyRows.length)) return null;

  let hairMap = {}, beautyMap = {}, branchTotals = null;
  let ledgerPart = null; // the ledger-covered days on their own, for the ratios only the ledger can give
  if (hasLedgerData) {
    // Coverage is decided per branch-day, not per window. The ledger join only keeps
    // Phorest revenue that lands on a (branch, date) the ledger also has, so any day
    // the ledger never covered used to vanish from the money and the clients while
    // the Phorest rows for it sat loaded and unread. That was invisible while the
    // ledger ran a day or two behind Phorest at most. It stopped being invisible on
    // 3 Sep 2026, when Saadiyat's 2025 ledger (23 Jun to 28 Dec, and not every day
    // of it) synced in: the whole of 2025 read AED 2.4M against Phorest's 20M, because
    // a single branch's half-year of ledger switched every other branch-day in the
    // year over to a join it could not satisfy.
    //
    // So: a branch-day the ledger wrote clients on is read through the join, as
    // before. Every other branch-day is read from Phorest alone, the way a range with
    // no ledger at all already is, and the two halves are added. A ledger day with no
    // clients on any row is a blank sheet, not a quiet day, and Phorest speaks for it.
    const ledgerClientsByDay = {};
    branchStaffRows.forEach(r => {
      const k = r.branch + '|' + r.date;
      ledgerClientsByDay[k] = (ledgerClientsByDay[k] || 0) + (Number(r.total) || 0);
    });
    const covered = new Set(Object.keys(ledgerClientsByDay).filter(k => ledgerClientsByDay[k] > 0));
    const phIn = [], phOut = [];
    (phorestStaffRows || []).forEach(r => (covered.has(r.branch + '|' + r.date) ? phIn : phOut).push(r));
    // Kate, 24 Sep 2026 (Sunitha, AQ 28 Aug): on a day the ledger covers, a Phorest
    // row for someone with no ledger row that day used to drop out of the staff
    // tables entirely. Those rows now go through the Phorest-only path instead, so
    // her services still land against her name. Totals were never affected, they
    // come from Phorest's own TOTAL line.
    const ledgerKeysByDay = {};
    branchStaffRows.forEach(r => {
      const k = r.branch + '|' + r.date;
      (ledgerKeysByDay[k] || (ledgerKeysByDay[k] = [])).push(ledgerNameKey(r.staff_name));
    });
    phIn.slice().forEach(r => {
      if (r.is_total) return;
      const pk = cleanPhorestName(r.employee_name);
      const keys = ledgerKeysByDay[r.branch + '|' + r.date] || [];
      if (!keys.some(k => k && (pk === k || pk.indexOf(k + ' ') === 0))) {
        phIn.splice(phIn.indexOf(r), 1);
        phOut.push(r);
      }
    });
    const L = buildLedgerPhorestStaffMaps(branchStaffRows, phIn);
    if (!phOut.length) {
      ({ hairMap, beautyMap, branchTotals } = L);
    } else {
      // Which side of the ledger each name sits on, for Phorest-only rows whose
      // name has no weekly_data history to say (Sunitha: Beauty on every AQ row).
      const ledgerDept = {};
      branchStaffRows.forEach(r => {
        const d = String(r.dept || '').trim().toLowerCase();
        if (d) ledgerDept[staffMapKey(r.staff_name)] = d === 'beauty' ? 'beauty' : 'hair';
      });
      const P = buildPhorestOnlyStaffMaps(phOut, ledgerDept);
      hairMap   = mergeStaffMaps(L.hairMap,   P.hairMap);
      beautyMap = mergeStaffMaps(L.beautyMap, P.beautyMap);
      branchTotals = {
        services: L.branchTotals.services + P.branchTotals.services,
        courses:  L.branchTotals.courses  + P.branchTotals.courses,
        products: L.branchTotals.products + P.branchTotals.products,
        days:     L.branchTotals.days     + P.branchTotals.days,
      };
      const phorestDays = new Set((phorestStaffRows || []).map(r => r.branch + '|' + r.date));
      const ledgerDays  = [...phorestDays].filter(k => covered.has(k)).length;
      ledgerPart = {
        summary: computeGroupSummaryFromMaps(L.hairMap, L.beautyMap, L.branchTotals),
        ledgerDays, phorestOnlyDays: phorestDays.size - ledgerDays,
        share: phorestDays.size ? ledgerDays / phorestDays.size : 1,
      };
    }
  } else if (hasPhorest) {
    // 2025 (and any range the ledger sync never reached): Phorest is all there is.
    // The page used to stop at "No data found" while the cover above it was already
    // showing the year's take from these same rows (Kate, 3 Sep 2026).
    ({ hairMap, beautyMap, branchTotals } = buildPhorestOnlyStaffMaps(phorestStaffRows));
  }

  // branch_staff_daily/phorest_staff_daily sync daily and are the source of truth once
  // present; daily_data is the older manual-XLSX-upload table (Kate confirmed it lags —
  // last touched 31 May while the auto-synced tables run through today) and is now only
  // a fallback for date ranges that predate the auto sync.
  // The branch-days this window covers, so the summary can read the product split of the retail rung with no stylist for exactly those days.
  const dayKeys = new Set();
  (branchStaffRows || []).forEach(r => dayKeys.add(r.branch + '|' + r.date));
  (phorestStaffRows || []).forEach(r => dayKeys.add(r.branch + '|' + r.date));
  const s = (hasLedgerData || hasPhorest) ? computeGroupSummaryFromMaps(hairMap, beautyMap, branchTotals, dayKeys) : computeGroupSummaryFromDailyData(dailyRows);

  let ledgerTooThin = false;
  if (ledgerPart) {
    // Money and clients above are the whole window. The percentages only the ledger
    // can supply (rebooking, NCR, treatment share) are read off the ledger-covered
    // days alone, so a Phorest-only day with zero rebookings on it cannot drag them
    // down. If the ledger covers under half of the window's branch-days it describes
    // too little of the window to stand for it (2025: Saadiyat's half-year against
    // four branches' full year, 13%), and the window reads as Phorest-only below,
    // partial treatment AED and rebooked counts included, or the hero prints a
    // "2.5% treatment" that is one branch's ledger over the whole group's services.
    // The coverage itself is kept on s._mixedCoverage either way.
    s._mixedCoverage = { ledgerDays: ledgerPart.ledgerDays, phorestOnlyDays: ledgerPart.phorestOnlyDays, share: ledgerPart.share };
    if (ledgerPart.share >= 0.5) {
      ['rebookPct','ncrPct','hairNcrPct','beautyNcrPct','combinedNcrPct','hairRebookPct','beautyRebookPct',
       'treatmentPct','retentionPct','conversionPct'].forEach(k => { s[k] = ledgerPart.summary[k]; });
    } else {
      ledgerTooThin = true;
    }
  }

  if ((!hasLedgerData && hasPhorest) || ledgerTooThin) {
    // Everything the ledger alone supplies is unknown here, not zero. Null drops
    // the benchmark rows (they filter on Number.isFinite) instead of printing a
    // 0% rebooking that nobody earned.
    s._phorestOnly = true;
    ['rebookPct','ncrPct','hairNcrPct','beautyNcrPct','combinedNcrPct','hairRebookPct','beautyRebookPct',
     'treatmentPct','retentionPct','conversionPct'].forEach(k => { s[k] = null; });
    s.treatmentSales = null; s.hairTreatments = null;
    // The ledger's client-book columns too: rebooked, NCR, request/salon split, and
    // the excl.-treatments figure that needs treatment AED to exist.
    ['totalRebooked','hairRebookedCount','beautyRebookedCount','ncrTotal','hairNCR','beautyNCR',
     'salonClientTotal','requestClientTotal','hairServicesExcl'].forEach(k => { s[k] = null; });
  }

  // The client count the ledger's own columns (rebooked, NCR) were written against. A
  // roll-up over branches divides rebooked by this, not by totalClients, which on a
  // window the ledger lags also carries Phorest-only visits that have no rebooking column.
  // Phorest's own staff counts per side (visits, RQ, new clients, services), carried on every summary
  // so each page can print them beside the ledger's (Kate, 8 Oct 2026).
  s.ph = (phorestStaffRows && phorestStaffRows.length) ? fnPhorestCounts(phorestStaffRows, null, branchStaffRows) : null;
  s.ledgerTotalClients = s._phorestOnly ? 0 : (ledgerPart ? ledgerPart.summary.totalClients : s.totalClients);
  const { hairStaff, beautyStaff } = buildStaffArraysFromMaps(hairMap, beautyMap);
  // Each stylist's own Phorest counts beside her ledger ones (st.ph). null where Phorest has
  // nothing for her (a day the ledger has and Phorest does not, or a window with no Phorest rows).
  if (phorestStaffRows && phorestStaffRows.length) {
    const by = fnPhorestPerStaff(phorestStaffRows, branchStaffRows, rebookRows);
    hairStaff.forEach(st => { st.ph = by['hair|' + staffMapKey(st.name)] || null; });
    beautyStaff.forEach(st => { st.ph = by['beauty|' + staffMapKey(st.name)] || null; });
  }
  return { summary: s, hairStaff, beautyStaff };
}

// The key every staff map below is built and merged on. Same alias resolution
// as canonicalStaffName, then trimmed/upper-cased, so a stylist logged as
// "Chalani" in one upload and "CHALANI" in the next lands in the same bucket
// instead of splitting her figures across two silent entries. Kate, 17 Sep
// 2026, found via Team Performance printing Khalifa City twice on one card —
// the branch was fine, the row for it was just cut in half by casing.
// canonicalStaffName() itself only resolves known misspellings and returns
// whatever casing it was given otherwise, which is exactly why every map here
// needs this on top of it rather than relying on canonicalStaffName alone.
// The DISPLAY name (map[key].name) is untouched — only which bucket a row's
// numbers land in changes.
function staffMapKey(name) {
  const canon = (typeof canonicalStaffName === 'function') ? canonicalStaffName(name) : name;
  return String(canon || '').trim().toUpperCase();
}

// Adds a Phorest-only staff map onto a ledger-joined one, name by name, every numeric
// field summed. ledgerClients keeps the client count that came through the ledger,
// so a stylist's rebooking and NCR percentages can be read against the clients the
// ledger actually wrote rebookings for (buildStaffArraysFromMaps), not against a
// total swollen by Phorest-only days that carry no rebooking column at all.
function mergeStaffMaps(ledgerMap, phorestMap) {
  const out = {};
  const add = (src, fromLedger) => Object.values(src || {}).forEach(st => {
    const key = staffMapKey(st.name);
    const cur = out[key] || (out[key] = { name: st.name, ledgerClients: 0 });
    Object.keys(st).forEach(k => { if (k !== 'name' && k !== 'ledgerClients' && typeof st[k] === 'number') cur[k] = (cur[k] || 0) + st[k]; });
    if (fromLedger) cur.ledgerClients += Number(st.total) || 0;
  });
  add(ledgerMap, true);
  add(phorestMap, false);
  return out;
}

// Staff maps from Phorest rows alone, shaped exactly like buildLedgerPhorestStaffMaps
// so every page downstream is unchanged. Names are folded to the ledger's first-name
// convention (Holly Branchett → HOLLY; Princess Areanne Miranda → AREANNE through the
// reconcile aliases) so stylist cards, targets and photos still find them. Clients
// are Phorest visits, new clients Phorest's own count; request/salon/rebooked and
// treatment AED have no Phorest source and stay 0. The house account and the
// assistants are left out, as the ledger path leaves them out.
// Bahrain has no ledger yet, so nothing says which side a name sits on, and the
// UAE's name-only history would hand a Bahrain name to a UAE namesake. Read off
// what each of them actually rang up in Phorest, 9 Aug-29 Sep 2026: Daisy and
// Kerryn colour and consults, Farwa blow-dries and styling, Charlene and Simi
// nails, brows and massage. Checked before any UAE source, for BAH rows only.
const BH_STAFF_DEPT = { DAISY: 'hair', KERRYN: 'hair', FARWA: 'hair', CHARLENE: 'beauty', SIMI: 'beauty' };

// Kate, 14 Oct 2026 ("catrin birkby beh"): the staff tables fold Phorest's names to the ledger's first-name convention
// (Catrin Birkby is CATRIN), so a stylist with no profile, like Marasy's, lost her surname on the Wins cards. The full
// Phorest name is kept here by that same key, filled in as the Phorest rows are read, and the cards read it back.
const PHOREST_FULL_NAMES = {};
const titleCaseName = t => String(t || '').toLowerCase().replace(/(^|[\s'’-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
function buildPhorestOnlyStaffMaps(phorestRows, ledgerDept) {
  const branchTotals = { services: 0, courses: 0, products: 0, days: 0 };
  const deptMap = (typeof buildStaffDeptMap === 'function') ? buildStaffDeptMap() : {};
  const reverse = Object.entries(PHOREST_RECONCILE_ALIASES); // [ledgerName, phorestFirstWords]
  const ledgerNameFor = pk => {
    for (const [ledger, ph] of reverse) if (pk === ph || pk.indexOf(ph + ' ') === 0) return ledger;
    return pk.split(' ')[0];
  };
  const hairMap = {}, beautyMap = {};
  (phorestRows || []).forEach(r => {
    if (r.is_total) {
      branchTotals.services += Number(r.services_ex_vat) || 0;
      branchTotals.courses  += Number(r.courses_ex_vat)  || 0;
      branchTotals.products += Number(r.products_ex_vat) || 0;
      branchTotals.days++;
      return;
    }
    const pk = cleanPhorestName(r.employee_name);
    if (!pk || LEDGER_NON_PERSON_NAMES.has(pk) || pk.indexOf('BUSINESS') === 0) return;
    const name = ledgerNameFor(pk);
    if (isLedgerAssistantName(name)) return;
    if (pk.indexOf(' ') > 0) PHOREST_FULL_NAMES[staffMapKey(name)] = pk;
    // No weekly_data history for her (Sunitha, Kate 24 Sep 2026): fall back to the
    // profile's role, so a beauty therapist does not default into Hair.
    const prof = (typeof STAFF_PROFILES !== 'undefined') ? STAFF_PROFILES[staffMapKey(name)] : null;
    const dk = staffMapKey(name);
    const bhDept = (BRANCH_INFO[r.branch] && BRANCH_INFO[r.branch].country === 'BH') ? BH_STAFF_DEPT[dk] : null;
    const isBeauty = bhDept ? bhDept === 'beauty'
      : deptMap[dk] ? deptMap[dk] === 'beauty'
      : (ledgerDept && ledgerDept[dk]) ? ledgerDept[dk] === 'beauty'
      : !!(prof && /Beauty|Nail|Therapist/i.test(prof.role || ''));
    const map = isBeauty ? beautyMap : hairMap;
    const key = staffMapKey(name);
    if (!map[key]) {
      // ledgerClients 0: nothing here came through the ledger, so rebooking, NCR and
      // retention are unknown for her, not 0% (buildStaffArraysFromMaps marks noLedger).
      map[key] = { name, total: 0, ledgerClients: 0, newC: 0, rebooked: 0, req: 0, salon: 0, newClientReq: 0,
        hairSalesNet: 0, retail: 0, treatments: 0, beautySales: 0, courses: 0, treatmentUnits: 0, retailUnits: 0 };
    }
    const st = map[key];
    st.total += Number(r.visits) || 0;
    st.newC  += Number(r.new_clients) || 0;
    const svc = (Number(r.services_ex_vat) || 0) + (Number(r.courses_ex_vat) || 0);
    if (isBeauty) st.beautySales += svc; else st.hairSalesNet += svc;
    st.courses += Number(r.courses_ex_vat) || 0;
    st.retail  += Number(r.products_ex_vat) || 0;
  });
  return { hairMap, beautyMap, branchTotals };
}

// Fallback for date ranges with no branch_staff_daily/phorest_staff_daily coverage —
// the original daily_data-based summary math, unchanged.
function computeGroupSummaryFromDailyData(dailyRows) {
  const s = {
    totalClients:0, hairRetail:0, treatmentSales:0, beautySales:0,
    netTake:0, colTake:0, rebookPct:0, ncrPct:0, _fromDaily:true,
  };
  let dHairRebooked=0, dBeautyRebooked=0, totalHairClients=0;
  let dHairNCR=0, dHairREQ=0, dHairSALON=0, dHairNEW=0;
  let dBeautyREQ=0, dBeautySALON=0, dBeautyNEW=0, dBeautyNCR=0, totalBeautyClients=0;
  dailyRows.forEach(r => {
    const hairClients   = (r.hair_clients_request||0) + (r.hair_clients_salon||0) + (r.hair_new||0) + (r.hair_ncr||0);
    const beautyClients = (r.beauty_request||0) + (r.beauty_salon||0) + (r.beauty_new||0) + (r.beauty_ncr||0);
    s.totalClients   += hairClients + beautyClients;
    s.hairRetail     += r.retail_total      || 0;
    s.treatmentSales += r.treatments_total  || 0;
    s.beautySales    += r.beauty_sales      || 0;
    s.netTake        += r.total             || 0;
    dHairRebooked        += r.hair_rebooked    || 0;
    dBeautyRebooked      += r.beauty_rebooked  || 0;
    totalHairClients     += hairClients;
    totalBeautyClients   += beautyClients;
    dHairNCR    += r.hair_ncr             || 0;
    dHairREQ    += r.hair_clients_request || 0;
    dHairSALON  += r.hair_clients_salon   || 0;
    dHairNEW    += r.hair_new             || 0;
    dBeautyREQ  += r.beauty_request       || 0;
    dBeautySALON+= r.beauty_salon         || 0;
    dBeautyNEW  += r.beauty_new           || 0;
    dBeautyNCR  += r.beauty_ncr           || 0;
  });
  const totalRebooked = dHairRebooked + dBeautyRebooked;
  s.avgBill       = s.totalClients ? s.netTake / s.totalClients : 0;
  s.hairRetailPct = s.netTake ? (s.hairRetail / s.netTake * 100) : 0;
  s.treatmentPct  = s.netTake ? (s.treatmentSales / s.netTake * 100) : 0;
  s.rebookPct     = s.totalClients ? (totalRebooked / s.totalClients * 100) : 0;
  s.totalRebooked = totalRebooked;
  s.hairBreakdown   = { ncr: dHairNCR,    req: dHairREQ,    salon: dHairSALON,   new: dHairNEW,   rebooked: dHairRebooked };
  s.beautyBreakdown = { ncr: dBeautyNCR,  req: dBeautyREQ,  salon: dBeautySALON, new: dBeautyNEW, rebooked: dBeautyRebooked };
  s.ncrPct         = totalHairClients   ? (dHairNCR   / totalHairClients   * 100) : 0;
  s.hairNcrPct     = s.ncrPct;
  s.beautyNcrPct   = totalBeautyClients ? (dBeautyNCR / totalBeautyClients * 100) : null;
  s.combinedNcrPct = s.totalClients     ? ((dHairNCR + dBeautyNCR) / s.totalClients * 100) : 0;
  s.hairAvgBill    = totalHairClients   ? ((s.netTake - s.beautySales - s.hairRetail) / totalHairClients) : 0;
  s.beautyAvgBill  = totalBeautyClients ? (s.beautySales / totalBeautyClients) : null;
  s.hairRebookPct  = totalHairClients   ? (dHairRebooked   / totalHairClients   * 100) : 0;
  s.beautyRebookPct= totalBeautyClients ? (dBeautyRebooked / totalBeautyClients * 100) : null;
  s.beautyPct      = s.netTake ? (s.beautySales / s.netTake * 100) : 0;
  s.retentionPct  = s.rebookPct;
  s.conversionPct = s.rebookPct;
  s._retailWarnings = [];
  s.totals = { hairSales: s.netTake - s.beautySales - s.hairRetail, retail: s.hairRetail, treatments: s.treatmentSales, total: s.totalClients, rebooked: totalRebooked };
  return s;
}

// Group-level rollup of Kate's full Revenue Targets / Benchmarks field list, built on
// the same branch_staff_daily (dept + client counts + ledger treatment_aed) + Phorest
// (services/courses/retail) join used for the Staff Performance tables — see
// buildLedgerPhorestStaffMaps for the name-reconciliation and revenue-mapping rationale.
//
// `branchTotals` is Phorest's own per-branch TOTAL line for the same window, and the
// RETAIL note below is why it has to be here.
function computeGroupSummaryFromMaps(hairMap, beautyMap, branchTotals, dayKeys) {
  const sum = (map, field) => Object.values(map).reduce((a, st) => a + (Number(st[field]) || 0), 0);

  const hairTotalClients = sum(hairMap, 'total');
  const hairNewClients   = sum(hairMap, 'newC');
  const hairNCR          = sum(hairMap, 'newClientReq');
  const hairRebooked     = sum(hairMap, 'rebooked');
  const hairReq          = sum(hairMap, 'req');
  const hairSalon        = sum(hairMap, 'salon');
  const hairServicesIncl = sum(hairMap, 'hairSalesNet'); // services + courses, ex-retail
  const hairTreatments   = sum(hairMap, 'treatments');   // ledger treatment_aed
  const hairRetailStaff  = sum(hairMap, 'retail');       // attributed to a named stylist
  const hairCourses      = sum(hairMap, 'courses');      // Phorest courses (performed), hair staff
  const hairTreatmentUnits = sum(hairMap, 'treatmentUnits');
  const hairRetailUnits    = sum(hairMap, 'retailUnits');

  const beautyTotalClients = sum(beautyMap, 'total');
  const beautyNewClients   = sum(beautyMap, 'newC');
  const beautyNCR          = sum(beautyMap, 'newClientReq');
  const beautyRebooked     = sum(beautyMap, 'rebooked');
  const beautyReq          = sum(beautyMap, 'req');
  const beautySalon        = sum(beautyMap, 'salon');
  const beautyServices     = sum(beautyMap, 'beautySales');
  const beautyRetailStaff  = sum(beautyMap, 'retail');   // attributed to a named therapist
  const beautyCourses      = sum(beautyMap, 'courses');
  const beautyRetailUnits  = sum(beautyMap, 'retailUnits');

  const totalClients  = hairTotalClients + beautyTotalClients;
  const newClients    = hairNewClients + beautyNewClients;
  const ncrTotal       = hairNCR + beautyNCR;
  const totalRebooked = hairRebooked + beautyRebooked;
  const salonClient   = hairSalon + beautySalon;
  const requestClient = hairReq + beautyReq;
  const servicesTotal = hairServicesIncl + beautyServices;

  // ── RETAIL READS PHOREST'S BRANCH TOTAL, NOT THE SUM OF THE STAFF ROWS ──────
  // Kate, 14 Aug 2026. A large share of retail is rung with no stylist against it —
  // Phorest books it to a house account that lands in this report as "BUSINESS TRS",
  // and LEDGER_NON_PERSON_NAMES above (rightly) keeps that out of the staff maps
  // because it is not a person. The consequence was that every retail figure on these
  // pages was only the part a named stylist happened to be credited with:
  //
  //   July 2026, attributed vs Phorest's own branch total (ex VAT)
  //     Motor City    3,480 of 12,663   — 72% of the branch's retail missing
  //     Al Quoz      10,862 of 16,206   — 33%
  //     Saadiyat     23,699 of 31,953   — 26%
  //     Khalifa City 21,157 of 24,988   — 15%
  //
  // Emma was coaching a 20,000 retail target against a figure that could not reach it.
  // So the branch-level rows read Phorest's TOTAL line and the unattributed remainder
  // is carried on Hair Retail, where the product actually sits — retail is a hair-side
  // line in the sheet, and beauty keeps only what a therapist was credited with.
  //
  // The per-stylist tables are deliberately NOT topped up: no stylist earned that
  // retail, so inventing a credit would break every stylist-vs-target row. A stylist
  // table's retail column will therefore total less than the branch's Retail Total.
  // That gap IS the unattributed retail, and it is kept on s.retailUnattributed.
  const attributedRetail = hairRetailStaff + beautyRetailStaff;
  const phorestRetail    = (branchTotals && branchTotals.days) ? branchTotals.products : null;
  // Only ever revises retail UP. A branch total below the attributed sum would mean a
  // missing or half-uploaded TOTAL line, and silently shrinking real stylist retail to
  // match a broken upload is the worse failure.
  const retailTotal        = (phorestRetail != null && phorestRetail > attributedRetail) ? phorestRetail : attributedRetail;
  const retailUnattributed = retailTotal - attributedRetail;

  // ── UNATTRIBUTED RETAIL IS SPLIT BY RATIO, NOT DUMPED ON HAIR ─────────────
  // Kate, 3 Sep 2026. Until today the whole house-account remainder landed on Hair
  // Retail, so Beauty Retail was only ever what a therapist was personally credited
  // with and read low at every branch. The remainder is now shared in the same
  // proportion as the retail that WAS credited (hair's share of attributed retail).
  // If nobody was credited with anything, fall back to each department's share of
  // services; if there are no services either, it is all hair. The two department
  // lines still add up to Phorest's Retail Total exactly, which is the point.
  const hairShare = attributedRetail
    ? (hairRetailStaff / attributedRetail)
    : (servicesTotal ? (hairServicesIncl / servicesTotal) : 1);
  // Kate, 27 Oct 2026: by what was sold when the days' sales lines are loaded (HOUSE_DAYS above), Unsorted by the same ratio; otherwise the ratio alone.
  let houseShare = hairShare, houseBasis = 'ratio';
  if (retailUnattributed > 0.005 && HOUSE_DAYS.size) {
    let h = 0, b = 0, u = 0;
    (dayKeys || []).forEach(k => {
      const x = HOUSE_DAYS.get(k);
      if (x) { h += x.hair; b += x.beauty; u += x.unsorted; }
    });
    const tot = h + b + u;
    if (tot > 0.005 && h >= 0 && b >= 0 && u >= 0) { houseShare = (h + u * hairShare) / tot; houseBasis = 'product'; }
  }
  const hairRetailOnly   = hairRetailStaff   + retailUnattributed * houseShare;
  const beautyRetailOnly = beautyRetailStaff + retailUnattributed * (1 - houseShare);

  const netTake       = servicesTotal + retailTotal;

  const s = { _fromDaily: false };
  // Existing card fields — same names the rest of the dashboard already reads, now fed
  // from the fresh ledger+Phorest join instead of the stale daily_data table.
  s.totalClients   = totalClients;
  s.hairRetail      = retailTotal; // combined retail — matches the existing "Total Retail" card's semantic
  s.treatmentSales = hairTreatments;
  s.beautySales    = beautyServices;
  s.netTake        = netTake;
  s.colTake        = 0;
  s.avgBill        = totalClients ? netTake / totalClients : 0;
  s.hairRetailPct  = netTake ? (retailTotal / netTake * 100) : 0;
  // Treatment % is a hair-only concept — ratio to hair services, not diluted by beauty/retail.
  s.treatmentPct   = hairServicesIncl ? (hairTreatments / hairServicesIncl * 100) : 0;
  s.rebookPct      = totalClients ? (totalRebooked / totalClients * 100) : 0;
  s.totalRebooked  = totalRebooked;
  s.hairBreakdown   = { ncr: hairNCR,   req: hairReq,   salon: hairSalon,   new: hairNewClients,   rebooked: hairRebooked };
  s.beautyBreakdown = { ncr: beautyNCR, req: beautyReq, salon: beautySalon, new: beautyNewClients, rebooked: beautyRebooked };
  s.ncrPct         = hairTotalClients ? (hairNCR / hairTotalClients * 100) : 0;
  s.hairNcrPct     = s.ncrPct;
  s.beautyNcrPct   = beautyTotalClients ? (beautyNCR / beautyTotalClients * 100) : null;
  s.combinedNcrPct = totalClients ? (ncrTotal / totalClients * 100) : 0;
  s.hairAvgBill    = hairTotalClients ? (hairServicesIncl / hairTotalClients) : 0;
  s.beautyAvgBill  = beautyTotalClients ? (beautyServices / beautyTotalClients) : null;
  s.hairRebookPct  = hairTotalClients ? (hairRebooked / hairTotalClients * 100) : 0;
  s.beautyRebookPct= beautyTotalClients ? (beautyRebooked / beautyTotalClients * 100) : null;
  s.beautyPct      = netTake ? (beautyServices / netTake * 100) : 0;
  s.retentionPct   = s.rebookPct;
  s.conversionPct  = s.rebookPct;
  s._retailWarnings = [];
  s.totals = { hairSales: hairServicesIncl, retail: retailTotal, treatments: hairTreatments, total: totalClients, rebooked: totalRebooked };

  // New fields for Kate's full Revenue Targets spec (2026-08-02).
  s.servicesTotal        = servicesTotal;
  s.retailTotal          = retailTotal;
  // Retail nobody was credited with — the gap between the branch's Retail Total and
  // what the stylist tables add up to. Kept so a page can explain that gap rather than
  // leave it looking like two figures disagreeing.
  s.retailAttributed     = attributedRetail;
  s.retailUnattributed   = retailUnattributed;
  // ── SERVICE REVENUE NOBODY WAS CREDITED WITH ──────────────────────────────
  // The exact same idea as retailUnattributed above, on the other side of the till,
  // and the one number that explains why this dashboard reads under Phorest's own
  // Financial Totals report. Phorest's branch TOTAL line is every dirham the branch
  // took; the figures on these pages are built by summing STAFF rows, and a staff
  // row is dropped whenever it cannot be tied to a person the ledger knows about:
  // an assistant (deliberately, since their work never attributes to a stylist and
  // crediting it would break every stylist-against-target row), or a Phorest name
  // with no ledger row that day at all.
  //
  // Kate, 4 Sep 2026, holding Saadiyat's August report against the page: services
  // and products matched the report to the fils and the total was AED 786 under it.
  // AED 481.35 of that was courses sold against courses performed, and the other
  // AED 304.76 was this — Maria Theresa on the 2nd and Lhang Ann on the 22nd, two
  // assistants at AED 152.38 each. Measuring it as a subtraction rather than by
  // tallying assistants catches every cause at once, including the one that
  // surprised us: on a day the ledger covers, a Phorest row with no ledger row is
  // not an assistant and is dropped just the same.
  //
  // Null, not 0, when there is no Phorest branch TOTAL to subtract from — a
  // ledger-only window cannot know what it is missing, and 0 would claim it does.
  s.servicesUnattributed = (branchTotals && branchTotals.days)
    ? ((branchTotals.services || 0) + (branchTotals.courses || 0)) - servicesTotal
    : null;
  s.hairServicesIncl     = hairServicesIncl;
  // Kate's revenue vocabulary (3 Sep 2026), after the Khalifa "42k shortfall" that
  // was really an excl-treatments actual read against an incl-treatments target:
  //   hair revenue  = retail out; treatments and courses IN   (what the target sheet's number is)
  //   hair services = retail, treatments AND courses out      (colour and cut, nothing else)
  s.hairRevenue          = hairServicesIncl;
  s.hairServicesExcl     = hairServicesIncl - hairTreatments - hairCourses;
  s.hairCourses          = hairCourses;
  s.beautyCourses        = beautyCourses;
  s.hairTreatmentUnits   = hairTreatmentUnits;
  s.hairRetailUnits      = hairRetailUnits;
  s.beautyRetailUnits    = beautyRetailUnits;
  s.retailHairShare      = houseShare;
  s.retailHouseBasis     = houseBasis;
  s.beautyServicesTotal  = beautyServices;
  s.hairRetailOnly       = hairRetailOnly;
  s.beautyRetailOnly     = beautyRetailOnly;
  s.hairTotalClients     = hairTotalClients;
  s.hairNewClients       = hairNewClients;
  s.hairNCR              = hairNCR;
  s.beautyTotalClients   = beautyTotalClients;
  s.beautyNewClients     = beautyNewClients;
  s.beautyNCR            = beautyNCR;
  s.hairRebookedCount    = hairRebooked;
  s.beautyRebookedCount  = beautyRebooked;
  s.newClientsTotal      = newClients;
  s.ncrTotal             = ncrTotal;
  s.salonClientTotal     = salonClient;
  s.requestClientTotal   = requestClient;

  return s;
}

// ── STAFF PERFORMANCE FROM LEDGER + PHOREST (custom/daily date ranges) ──
// branch_staff_daily gives the Hair/Beauty dept + client-count split per staff/day
// (straight from the ledger sheets), PLUS treatment_aed — a manually-tallied ledger
// column (Hair only) that can't be derived from Phorest's own totals, since Phorest's
// Staff Performance Overview report has no per-service-type breakdown to split "which
// services were treatments" out of its Services total. phorest_staff_daily supplies
// the rest of the revenue (services/courses/retail) per employee/day, with no dept
// split of its own. Reconcile employee names between the two (ledger uses first-name-
// only, Phorest uses full legal name, sometimes with a trailing "(A)" marker) and use
// the ledger's dept for each (staff, day) to attribute that day's Phorest revenue to
// Hair or Beauty.
//
// Per CALCULATIONS OF KPIS.docx + Kate 2026-08-02: hairSalesNet ("Hair services, incl.
// treatments and courses") = Phorest services + courses; treatments (a subset of that
// figure, shown separately) = the ledger's treatment_aed; retail is tracked as its own
// category, never folded into hairSalesNet.
//
// ── EVERY MONEY FIGURE HERE IS EX VAT ────────────────────────────────────────
// Kate, 14 Aug 2026: "lahat ex VAT". This join used to read Phorest's VAT-INCLUSIVE
// columns (services_total / courses_total / products_total) while the Monday Target
// Sheet it is measured against is written VAT-exclusive — its own column is literally
// "HAIR SALES TAKE VAT EXCLUSIVE". So every revenue row compared an actual inflated by
// 5% against an ex-VAT target, and Treatment % read low because the ledger's
// treatment_aed numerator was already ex VAT while the services denominator was not.
// Read the *_ex_vat columns and the two sides finally speak the same language.
//
// Phorest gives both columns per row, so this is a column swap, not arithmetic — no
// dividing by 1.05 anywhere. Do not "fix" a figure here by grossing it back up.
// Ledger name (left) to the first word of the Phorest legal name (right). The ledger
// name stays the one on the page: Tammy shows as TAMMY and Kim as KIM, the alias only
// finds their Phorest rows (Tamryn Peter, Kimberly Casas). Without it Tammy's
// 3,542 ex VAT of August 2026 services at Saadiyat went to nobody. Kate, 3 Sep 2026.
// Areanne is Princess Areanne Miranda in Phorest, one person (Kate, 3 Sep 2026); the
// ledger's AREANNE had found none of her 88 Phorest days since January.
// Khalifa City writes Arnalyn as ARNI on the days she covers there (15 Jul 2026).
// That is handled in name-aliases.js now, as ARNI -> ARNALYN, so the entry that used
// to sit here has gone: ledgerNameKey() canonicalises before it reads this map, so an
// 'ARNI' key could never match again, and ledgerNameFor() would have sent her Phorest
// rows back to a ledger name that no longer exists (Kate, 4 Sep 2026).
// Hazel Mae is the one stylist whose ledger name is two words. Phorest's legal name
// (Hazel Mae Marco) cleans to "HAZEL MAE MARCO", and ledgerNameFor()'s fallback takes
// only the first word — "HAZEL" — on any day the ledger has no row yet and her figures
// come from Phorest alone (12 Sep and 14 Sep 2026 both did this, the second landing her
// AED 229 on a phantom "HAZEL" row on Team Performance, Kate flagged 16 Sep 2026). The
// alias maps to itself so ledgerNameFor's prefix match catches the two-word case before
// it ever reaches the one-word fallback.
const PHOREST_RECONCILE_ALIASES = { 'LUCY': 'LUCIA', 'MJ': 'MARY JOY', 'TAMMY': 'TAMRYN', 'KIM': 'KIMBERLY', 'AREANNE': 'PRINCESS', 'HAZEL MAE': 'HAZEL MAE' };

// Non-person rows found in branch_staff_daily (2026-08-02 audit, ~2.8k of ~15k rows) —
// ledger summary/label rows the sync script misreads as if they were staff rows.
//
// Kate, 16 Sep 2026 — OR/ABCR/BWR are the retail sub-category codes from the same
// breakdown table parser.js sums under RETAIL (see its ['KMR','SKR','ABCR','BWR','OR',...]
// list), and KMR/SKR/ABCT/OT/FCT/BMD/GB are that table's siblings (retail + treatment
// sub-columns). All zero everywhere and showing up as phantom stylists — same class of
// bug as BUSINESS/AA/BB/CC/RETAIL above, just a different sync run that misread them.
const LEDGER_NON_PERSON_NAMES = new Set(['BUSINESS', 'AA', 'BB', 'CC', 'ASSISTANTS', 'ASISSTANTS', 'ASISTANTS', 'RETAIL', 'RETAIL SALES', ']',
  'OR', 'ABCR', 'BWR', 'KMR', 'SKR', 'ABCT', 'OT', 'FCT', 'BMD', 'GB']);

// Assistants are one pooled ASSISTANTS row per branch in the ledger, and this
// dashboard has never listed them as staff — they are above, with the other rows
// that are not a person. CHONA is an assistant too (Phorest has her role as
// Assistant), but the branch files write her by name, so she was the one assistant
// sitting in the stylist tables: no target to measure her against, a handful of
// clients, and a row that reads as a stylist who did nothing all month.
//
// Kate, 14 Aug 2026 — "lagay mo na lang under assistants para uniform sa lahat".
// Folded in here rather than on the pages, because this is the one place the staff
// maps are built: every Ledgers page, Branch Performance and the win cards agree
// without four separate edits. Her figures leave the staff tables and the branch
// summaries with her, exactly as the pooled ASSISTANTS rows already do.
//
// Kate, 1 Sep 2026 — Dorah, Pearl and the CHONA/ ESTHER row are assistants too:
// "they should be named assistants per branch talaga, no name". Same treatment as
// Chona. The branch files write the Khalifa City row as "CHONA/ ESTHER", so names
// are checked per slash-separated part, not on the raw string only.
//
// Kate, 7 Sep 2026 — Ivy (Al Quoz) too: "ivy sierra is an assistant. should be marked
// as such". Her profile already carried the role; this is what takes her out of the
// stylist table, where she sat on a row of zeros.
//
// Kate, 16 Sep 2026 — Frances (Al Quoz) is a Salon Coordinator, not a stylist: same
// row-of-zeros pattern as the assistants above (27 AQ Hair rows, every one 0 total, 0
// treatment_aed, Jan-Sep 2026), which is what put her on Team Performance's Hair floor
// at AED 0. Folded into the same set even though she is front-desk rather than an
// assistant — the effect needed (pull her out of the stylist maps) is identical.
//
// Kate, 17 Sep 2026 — Margie (Al Quoz) confirmed off Phorest's own Staff list:
// Marjorie Sevilla, an Assistant, not the misread-row bug staff-profiles.js had
// flagged her as. Same all-zeros pattern as the others; same fix.
//
// Kate, 30 Sep 2026 — Cristine (Saadiyat) was still on Daily Stylist Target as Hair.
// Team Performance already treats her and Lhang Ann as assistants (TP_ROLE_FIX), but
// that fix is local to that page, so the ledger views never heard of it. Ma. Ercely
// (Motor City) too: Phorest's "Ma. Ercely Vacal" reads as "MA." by its first word.
// And Ara (KCA), Joyce (SAA), Maan (AQ, MC), Phorest-only assistants (30 Sep).
// Kate, 9 Oct 2026: Liberty (Saadiyat) is an assistant and Jessa (Khalifa City A) is front desk, so neither
// belongs in the stylist tables or the name-match flag; same treatment as Frances above. Same day: Kaisha
// (Motor City) is reception, Shiela (Al Quoz) a Salon Coordinator, Eden (Al Quoz) an assistant.
const LEDGER_ASSISTANT_NAMES = new Set(['CHONA', 'ESTHER', 'DORAH', 'PEARL', 'IVY', 'FRANCES', 'MARGIE', 'CRISTINE', 'LHANG', 'MA.', 'ARA', 'JOYCE', 'MAAN', 'LIBERTY', 'JESSA', 'RECEPTION', 'KAISHA', 'SHIELA', 'EDEN']);

// Kate, 24 Sep 2026: Apol and Marjorie were still showing on Branch Performance as
// stylists/therapists. The set above only caught names typed into it, so anyone whose
// staff-profiles.js role is Assistant now counts too, read through the name aliases
// (MARJORIE → MARGIE). A shared cell like MYRA/APOL is checked whole first, because
// its profile is Assistant even though Myra's own entry is not.
function isAssistantPart(p) {
  const canon = staffMapKey(p);
  if (LEDGER_ASSISTANT_NAMES.has(p) || LEDGER_ASSISTANT_NAMES.has(canon)) return true;
  const prof = (typeof STAFF_PROFILES !== 'undefined') ? STAFF_PROFILES[canon] : null;
  return !!(prof && prof.role === 'Assistant');
}

function isLedgerAssistantName(rawUp) {
  const whole = String(rawUp || '').trim().toUpperCase();
  if (!whole) return false;
  if (isAssistantPart(whole.replace(/\s*\/\s*/g, '/'))) return true;
  // Kate, 9 Oct 2026: a two-word name is read by its first word as well, the way Phorest's side already
  // is ("MA. ERCELY" is MA., "LHANG ANN" is LHANG). Not for a slash name, which is checked per part below.
  if (whole.indexOf('/') < 0 && whole.indexOf(' ') > 0 && isAssistantPart(whole.split(' ')[0])) return true;
  const parts = whole.split('/').map(s => s.trim()).filter(Boolean);
  return parts.length > 0 && parts.every(isAssistantPart);
}

// Resigned, per the Team Roster override when there is one, else staff-profiles.js.
// Used to drop leavers from the staff tables on windows where they did nothing.
function isResignedStaff(name) {
  const key = staffMapKey(name);
  if (STAFF_STATUS_OVERRIDES && STAFF_STATUS_OVERRIDES.has(key)) return !!STAFF_STATUS_OVERRIDES.get(key);
  const prof = (typeof STAFF_PROFILES !== 'undefined') ? STAFF_PROFILES[key] : null;
  return !!(prof && prof.resigned);
}

function cleanPhorestName(name) {
  return String(name || '').trim().toUpperCase().replace(/\s*\(A\)\s*$/, '').trim();
}

function ledgerNameKey(name) {
  const canon = (typeof canonicalStaffName === 'function') ? canonicalStaffName(name) : name;
  const up = String(canon || '').trim().toUpperCase();
  return PHOREST_RECONCILE_ALIASES[up] || up;
}

function buildLedgerPhorestStaffMaps(branchRows, phorestRows) {
  const phorestByBranchDate = {};
  // Phorest's own per-branch TOTAL line, summed over the window. Kept rather than
  // skipped, because it is the only figure that counts retail rung with no stylist
  // against it — see the RETAIL note in computeGroupSummaryFromMaps.
  const branchTotals = { services: 0, courses: 0, products: 0, days: 0 };
  (phorestRows || []).forEach(r => {
    if (r.is_total) {
      branchTotals.services += Number(r.services_ex_vat) || 0;
      branchTotals.courses  += Number(r.courses_ex_vat)  || 0;
      branchTotals.products += Number(r.products_ex_vat) || 0;
      branchTotals.days++;
      return;
    }
    const bdKey = r.branch + '|' + r.date;
    (phorestByBranchDate[bdKey] = phorestByBranchDate[bdKey] || []).push({
      key: cleanPhorestName(r.employee_name),
      services: Number(r.services_ex_vat) || 0,
      courses:  Number(r.courses_ex_vat)  || 0,
      products: Number(r.products_ex_vat) || 0,
    });
  });

  // Audit 17 Oct 2026 (P2-09): a person on two ledger rows the same day (a hair row and a beauty row) was handed
  // the same Phorest revenue twice, which put the 2023 Pulse 0.11% above Phorest's own total. Phorest has one row
  // per person per day, so it is credited to the first ledger row that matches it and to no other.
  const usedPhorest = new Set();
  function matchRevenue(branch, date, staffName) {
    const list = phorestByBranchDate[branch + '|' + date];
    if (!list) return null;
    const key = ledgerNameKey(staffName);
    const matches = list.filter(p => !usedPhorest.has(p) && (p.key === key || p.key.indexOf(key + ' ') === 0));
    if (!matches.length) return null;
    matches.forEach(p => usedPhorest.add(p));
    return matches.reduce((acc, m) => ({
      services: acc.services + m.services,
      courses:  acc.courses  + m.courses,
      products: acc.products + m.products,
    }), { services: 0, courses: 0, products: 0 });
  }

  const hairMap = {}, beautyMap = {};
  (branchRows || []).forEach(r => {
    const name = (typeof canonicalStaffName === 'function') ? canonicalStaffName(r.staff_name) : r.staff_name;
    if (!name) return;
    // These are ledger summary/label rows the sync misreads as staff rows (not real
    // employees) — one, "RETAIL", carries a runaway NCR count (into the thousands,
    // growing day over day) that badly skews the group totals if left in. Flagged to
    // Kate as a sync-script bug to fix at the source; excluded here defensively.
    const rawUp = String(r.staff_name||'').trim().toUpperCase();
    if (LEDGER_NON_PERSON_NAMES.has(rawUp) || isLedgerAssistantName(rawUp)) return;
    const isBeauty = String(r.dept || '').trim().toLowerCase() === 'beauty';
    const rev = matchRevenue(r.branch, r.date, r.staff_name) || { services: 0, courses: 0, products: 0 };
    const map = isBeauty ? beautyMap : hairMap;
    const key = staffMapKey(name);
    if (!map[key]) {
      map[key] = {
        name, total: 0, newC: 0, rebooked: 0, req: 0, salon: 0, newClientReq: 0,
        hairSalesNet: 0, retail: 0, treatments: 0, beautySales: 0,
        // Courses PERFORMED — Phorest's "Courses (perf)" column, so redeemed sessions,
        // not courses sold. Kept apart from hairSalesNet (which still contains them)
        // so "hair services" can be read with treatments AND courses taken out.
        // Kate, 3 Sep 2026: performed is the figure she wants; there is no sold count.
        courses: 0,
        // Item counts, not money — how many treatments and how many retail lines
        // she actually sold. Ledger columns, like treatment_aed: Phorest has no
        // per-stylist equivalent. Kate, 2026-08-14.
        treatmentUnits: 0, retailUnits: 0,
      };
    }
    const st = map[key];
    st.total        += r.total      || 0;
    st.newC         += r.new_client || 0;
    st.rebooked     += r.rebooked   || 0;
    st.req          += r.req        || 0;
    st.salon        += r.salon      || 0;
    st.newClientReq += r.ncr        || 0;
    st.treatmentUnits += Number(r.treatments_unit_qty) || 0;
    st.retailUnits    += Number(r.retail_unit_qty)     || 0;
    // Services + Courses = "incl. treatments and courses" per the KPI doctrine; Treatment
    // AED is NOT derivable from Phorest's own totals (it's a manually-tallied ledger column,
    // Hair only — Phorest's report has no per-service-type breakdown to split it out from
    // Services). Retail stays outside the services figure entirely.
    if (isBeauty) {
      st.beautySales += rev.services + rev.courses;
      st.courses     += rev.courses;
      st.retail      += rev.products;
    } else {
      st.hairSalesNet += rev.services + rev.courses;
      st.courses      += rev.courses;
      st.retail       += rev.products;
      st.treatments   += Number(r.treatment_aed) || 0;
    }
  });

  return { hairMap, beautyMap, branchTotals };
}

// Shared by aggData (weekly_data staff blobs) and aggDailyData (ledger+Phorest join) —
// same derived per-staff metrics regardless of where hairMap/beautyMap came from.
function buildStaffArraysFromMaps(hairMap, beautyMap) {
  // Rebooking, retention and NCR come from the ledger, so on a window where part of
  // a stylist's clients came through Phorest alone (see mergeStaffMaps) they are
  // read against the ledger's own client count, not the combined total.
  const ledgerBase = st => (st.ledgerClients != null) ? st.ledgerClients : st.total;
  // No ledger rows at all for her (2025, Bahrain, or only Phorest-only days): the
  // ledger's rates are unknown, not 0. The rates stay 0 for the code that sums them;
  // noLedger tells the Podium Race, leagues and Quadrant to leave her off them.
  const noLedgerOf = st => st.ledgerClients === 0;
  const hairStaff = Object.values(hairMap).map((st, i) => {
    const hReturning    = (st.req||0) + (st.salon||0);
    const hBase         = ledgerBase(st);
    const hRebookPct    = hBase       ? (st.rebooked / hBase * 100) : 0;
    const hRetentionPct = hBase       ? (hReturning  / hBase * 100) : 0;
    const hConvPct      = hReturning  ? (st.rebooked / hReturning * 100) : 0;
    const retail        = Number(st.retail) || 0;
    const netSalonTake  = (st.hairSalesNet||0) + retail;
    return {
      ...st,
      noLedger: noLedgerOf(st),
      retail,
      avgBill:          st.total ? st.hairSalesNet / st.total : 0,
      rebookPct:        hRebookPct,
      retentionPct:     hRetentionPct,
      conversionPct:    hConvPct,
      ncrPct:           hBase ? ((st.newClientReq||0) / hBase * 100) : 0,
      // Treatment % is hair-only: ratio to hair services, not diluted by retail.
      treatmentPct:     st.hairSalesNet ? ((st.treatments||0) / st.hairSalesNet * 100) : 0,
      retailPct:        netSalonTake ? (retail / netSalonTake * 100) : 0,
      hairServicesExcl: (st.hairSalesNet||0) - (st.treatments||0) - (st.courses||0),
      netSalonTake,
      color: SCOLS[i % SCOLS.length]
    };
  });
  const beautyStaff = Object.values(beautyMap).map((st,i) => {
    const bReturning    = (st.req||0) + (st.salon||0);
    const bBase         = ledgerBase(st);
    const bRebookPct    = bBase      ? ((st.rebooked||0) / bBase * 100) : 0;
    const bRetentionPct = bBase      ? (bReturning / bBase * 100) : 0;
    const bConvPct      = bReturning ? ((st.rebooked||0) / bReturning * 100) : 0;
    const retail        = Number(st.retail) || 0;
    const netTake       = (st.beautySales||0) + retail;
    return {
      ...st,
      noLedger: noLedgerOf(st),
      retail,
      avgBill:       st.total ? st.beautySales/st.total : 0,
      rebookPct:     bRebookPct,
      retentionPct:  bRetentionPct,
      conversionPct: bConvPct,
      ncrPct:        bBase ? ((st.newClientReq||0)/bBase*100) : 0,
      retailPct:     netTake ? (retail / netTake * 100) : 0,
      netSalonTake:  netTake,
      color: SCOLS[(i+3) % SCOLS.length]
    };
  });
  return { hairStaff, beautyStaff };
}

// Supabase/PostgREST caps a single response at 1000 rows by default — both
// branch_staff_daily and phorest_staff_daily blow past that over a multi-month range
// (15k+ and 7k+ rows respectively), and the two truncated slices land in unrelated
// date windows (no shared ORDER BY), so a plain .select('*') silently produces near-zero
// revenue matches. Page through with .range() until a short page confirms we're done.
// ── CLOSED MONTHS KEPT ON THE DEVICE ─────────────────────────────
// Kate, 18 Oct 2026: "it loads too slow, lalo na pag mahahabang span of time". All time is 146,511 ledger rows and
// 60,714 Phorest rows, about 208 requests of 1,000, and every page that reads the Period (the Pulse, Daily
// Performance, Comparison, the Ledgers) paid for it on every load. The aggregators read rows, day by day, so the rows
// themselves cannot be swapped for totals without changing a number; what can go is downloading the same closed
// months again.
//
// A window with at least ROWS_MIN_MONTHS whole closed months in it is read in three parts: the stretch before the
// first whole month and the stretch after the last (live, as always), and the whole months in between, each from
// IndexedDB when its checksum still matches. staff_rows_fingerprint (migrations/staff_rows_fingerprint.sql) gives
// every month's row count and a checksum of its content in one request, so a backfill, a re-sync or a deleted row
// changes the checksum and that month alone is downloaded again. The checksum is read BEFORE a month is downloaded,
// so a change in between can only make the next load fetch it once more, never keep a stale month.
// The rows come back in the order the live read gives them (date, then id), so everything downstream sees the same
// array it always did. Anything that goes wrong (no IndexedDB, a private window, the function not there, a failed
// read) falls back to the live read of the whole window. Rows are stored per signed-in person and wiped at sign-out.
const ROWS_MIN_MONTHS = 3;
const ROWS_BATCH_MONTHS = 6;     // neighbouring months fetched in one request (staff_rows_pack)
let ROWS_PACK_BROKEN = false;
// Kate, 18 Oct 2026: "All time takes almost 2 minutes on my phone". The first fill of a device was still 208 requests of
// 1,000 rows, each row an object with every column name in it. staff_rows_pack (migrations/staff_rows_pack.sql) returns a run
// of months in ONE request: the column names once and each row as an array (a third of the size, and not cut at 1,000 rows).
// The rows are rebuilt here with the same keys in the same order, so they are the objects the live read returns.
async function rowsPacked(table, from, to) {
  const r = await sb.rpc('staff_rows_pack', { p_table: table, p_from: from, p_to: to });
  if (r.error) throw r.error;
  const cols = r.data && r.data.cols, rows = r.data && r.data.rows;
  if (!Array.isArray(cols) || !Array.isArray(rows)) throw new Error('staff_rows_pack: unexpected answer');
  const n = cols.length;
  return rows.map(a => { const o = {}; for (let i = 0; i < n; i++) o[cols[i]] = a[i]; return o; });
}
async function rowsFetch(table, from, to) {
  if (!ROWS_PACK_BROKEN) {
    try { return await rowsPacked(table, from, to); }
    catch (e) { if (/staff_rows_pack/.test(String((e && e.message) || ''))) ROWS_PACK_BROKEN = true; }
  }
  return loadAllRowsLive(table, from, to);
}
// A running "n%" on the page's loading line while months come down.
const ROWS_PROG = { total: 0, done: 0 };
function rowsProgress(addTotal, addDone) {
  ROWS_PROG.total += addTotal; ROWS_PROG.done += addDone;
  const el = document.querySelector('#mainContent .loading');
  if (el && ROWS_PROG.total) (el.querySelector('.load-msg') || el).textContent = `Loading daily data... ${Math.min(99, Math.round(ROWS_PROG.done / ROWS_PROG.total * 100))}%`;
  if (ROWS_PROG.done >= ROWS_PROG.total) { ROWS_PROG.total = 0; ROWS_PROG.done = 0; }
}
const ROWS_IDB = { db: null, name: 'trs-rows-v1', store: 'months' };
let ROWS_CACHE_OFF = false;      // set by anything that wants the plain live read (the numbers check, a fault)
let ROWS_FP_BROKEN = false;
const ROWS_FP_MEMO = new Map();  // table|from|to -> the checksum request, so the window and its twin share one
window.TRS_ROWS_STATS = { last: null, hist: [] };   // hist: every long-window read this page load, for timing
function rowsIdb() {
  if (ROWS_IDB.db) return ROWS_IDB.db;
  const open = new Promise((res, rej) => {
    try {
      const r = indexedDB.open(ROWS_IDB.name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(ROWS_IDB.store);
      // A delete or an upgrade asked for by another tab: let go of the connection at once, or that tab waits for this one.
      r.onsuccess = () => { const db = r.result; db.onversionchange = () => { try { db.close(); } catch (e) {} ROWS_IDB.db = null; }; res(db); };
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('blocked'));
    } catch (e) { rej(e); }
  });
  // A store that never answers (a delete held up by another tab, a private window) must never hold the page: after 4 s it is
  // given up on and the live read answers instead.
  ROWS_IDB.db = Promise.race([open, new Promise((_, rej) => setTimeout(() => rej(new Error('IndexedDB did not answer')), 4000))])
    .catch(e => { ROWS_IDB.db = null; throw e; });
  return ROWS_IDB.db;
}
function rowsIdbGet(key) {
  return rowsIdb().then(db => new Promise((res, rej) => {
    const r = db.transaction(ROWS_IDB.store, 'readonly').objectStore(ROWS_IDB.store).get(key);
    r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error);
  }));
}
function rowsIdbPut(key, val) {
  return rowsIdb().then(db => new Promise((res, rej) => {
    const tx = db.transaction(ROWS_IDB.store, 'readwrite');
    tx.objectStore(ROWS_IDB.store).put(val, key);
    tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
  }));
}
try {
  sb.auth.onAuthStateChange(ev => {
    if (ev !== 'SIGNED_OUT') return;
    ROWS_FP_MEMO.clear();
    try {
      const open = ROWS_IDB.db; ROWS_IDB.db = null;
      Promise.resolve(open).then(d => { if (d) d.close(); }).catch(() => {}).then(() => indexedDB.deleteDatabase(ROWS_IDB.name));
    } catch (e) {}
  });
} catch (e) {}
const rowsPad = n => String(n).padStart(2, '0');
// 'YYYY-MM-DD' arithmetic on plain dates, no time zones involved.
const rowsDay = (y, m, d) => `${y}-${rowsPad(m + 1)}-${rowsPad(d)}`;
const rowsMonthEnd = (y, m) => rowsDay(y, m, new Date(Date.UTC(y, m + 1, 0)).getUTCDate());
const rowsShift = (str, by) => { const d = new Date(Date.UTC(+str.slice(0, 4), +str.slice(5, 7) - 1, +str.slice(8, 10) + by)); return rowsDay(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
function rowsPlan(fromStr, toStr) {
  const fy = +fromStr.slice(0, 4), fm = +fromStr.slice(5, 7) - 1;
  const now = new Date(); const cur = now.getFullYear() * 12 + now.getMonth();
  const months = [];
  // Nothing exists before the first year there is data for, so the months start there: a window that opens earlier (the
  // twin window an All time is compared with) has its empty head read live, which costs one count.
  for (let k = Math.max(fy * 12 + fm, PERIOD_FIRST_YEAR * 12); k < cur; k++) {
    const y = Math.floor(k / 12), m = k % 12;
    const a = rowsDay(y, m, 1), b = rowsMonthEnd(y, m);
    if (a > toStr) break;
    if (a >= fromStr && b <= toStr) months.push({ key: `${y}-${rowsPad(m + 1)}`, from: a, to: b });
  }
  if (months.length < ROWS_MIN_MONTHS) return null;
  const first = months[0], last = months[months.length - 1];
  return {
    months,
    head: fromStr < first.from ? { from: fromStr, to: rowsShift(first.from, -1) } : null,
    tail: toStr > last.to ? { from: rowsShift(last.to, 1), to: toStr } : null,
  };
}
async function loadAllRows(table, fromStr, toStr) {
  if (ROWS_CACHE_OFF || ROWS_FP_BROKEN || typeof indexedDB === 'undefined') return loadAllRowsLive(table, fromStr, toStr);
  const plan = rowsPlan(fromStr, toStr);
  if (!plan) return loadAllRowsLive(table, fromStr, toStr);
  let uid = null, fps = null;
  try {
    uid = ((await sb.auth.getSession()).data.session || {}).user?.id || null;
    if (!uid) return loadAllRowsLive(table, fromStr, toStr);
    const pFrom = plan.months[0].from, pTo = plan.months[plan.months.length - 1].to;
    const fk = `${table}|${pFrom}|${pTo}`;
    if (!ROWS_FP_MEMO.has(fk)) ROWS_FP_MEMO.set(fk, (async () => {
      const r = await sb.rpc('staff_rows_fingerprint', { p_table: table, p_from: pFrom, p_to: pTo });
      if (r.error) throw r.error;
      const o = {}; (r.data || []).forEach(x => { o[x.m] = { n: Number(x.n), fp: String(x.fp) }; });
      return o;
    })().catch(e => { ROWS_FP_MEMO.delete(fk); throw e; }));
    fps = await ROWS_FP_MEMO.get(fk);
    await rowsIdb();
  } catch (e) {
    if (e && /staff_rows_fingerprint/.test(String(e.message || ''))) ROWS_FP_BROKEN = true;
    return loadAllRowsLive(table, fromStr, toStr);
  }
  const stats = { table, months: plan.months.length, fromCache: 0, fetched: 0, rowsFetched: 0, t0: performance.now() };
  const headAsk = plan.head ? rowsFetch(table, plan.head.from, plan.head.to) : Promise.resolve([]);
  const tailAsk = plan.tail ? rowsFetch(table, plan.tail.from, plan.tail.to) : Promise.resolve([]);
  const out = new Array(plan.months.length);
  const need = [];
  // Which months this device already holds, with the checksum the server gives now.
  await Promise.all(plan.months.map(async (mo, i) => {
    const f = fps[mo.key];
    if (!f || !f.n) { out[i] = []; return; }
    let hit = null;
    try { hit = await rowsIdbGet(`${uid}|${table}|${mo.key}`); } catch (e) {}
    if (hit && hit.fp === f.fp && hit.n === f.n && Array.isArray(hit.rows) && hit.rows.length === f.n) { out[i] = hit.rows; stats.fromCache++; }
    else need.push(i);
  }));
  need.sort((a, b) => a - b);
  // The rest: a run of up to ROWS_BATCH_MONTHS neighbouring months per request, four requests at a time. The rows arrive in
  // the live read's order (date, then id) and are split back into their months, each kept on the device with its checksum.
  const batches = [];
  need.forEach(i => { const cur = batches[batches.length - 1]; if (cur && cur[cur.length - 1] === i - 1 && cur.length < ROWS_BATCH_MONTHS) cur.push(i); else batches.push([i]); });
  rowsProgress(need.length, 0);
  let nextB = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (nextB < batches.length) {
      const idxs = batches[nextB++];
      const rows = await rowsFetch(table, plan.months[idxs[0]].from, plan.months[idxs[idxs.length - 1]].to);
      const by = {};
      rows.forEach(r => { const k = String(r.date).slice(0, 7); (by[k] || (by[k] = [])).push(r); });
      idxs.forEach(i => {
        const mo = plan.months[i], rr = by[mo.key] || [], f = fps[mo.key];
        out[i] = rr; stats.fetched++; stats.rowsFetched += rr.length;
        if (rr.length === f.n) rowsIdbPut(`${uid}|${table}|${mo.key}`, { fp: f.fp, n: f.n, rows: rr }).catch(() => {});
      });
      rowsProgress(0, idxs.length);
    }
  }));
  const [head, tail] = await Promise.all([headAsk, tailAsk]);
  stats.ms = Math.round(performance.now() - stats.t0);
  window.TRS_ROWS_STATS.last = stats;
  if (window.TRS_ROWS_STATS.hist.length < 40) window.TRS_ROWS_STATS.hist.push(Object.assign({ at: Math.round(performance.now()) }, stats));
  return head.concat(...out, tail);
}

async function loadAllRowsLive(table, fromStr, toStr) {
  const PAGE = 1000;

  // Get the total row count first so every page can fire at once instead of
  // waiting on each other in turn — over a multi-month range that's the
  // difference between ~1 round trip and 15-20 sequential ones.
  // Kate, 18 Oct 2026: a read that failed used to come back as "no rows". On All time the ledger's count timed out, the
  // ledger read as empty, and the Pulse quietly fell back to Phorest alone (0 of 4 targets, a Ledger funnel of zeros)
  // with nothing to say so. A failed count or page is tried once more, and then it throws, so the page says it could
  // not load instead of printing numbers that are short.
  const again = async make => { let r = await make(); if (r.error) { await new Promise(res => setTimeout(res, 700)); r = await make(); } return r; };
  const { count, error: countErr } = await again(() => sb
    .from(table)
    .select('*', { count: 'exact', head: true })
    .gte('date', fromStr)
    .lte('date', toStr));
  if (countErr) throw countErr;
  if (!count) return [];

  const pageCount = Math.ceil(count / PAGE);
  const pages = await Promise.all(
    Array.from({ length: pageCount }, (_, i) => again(() =>
      sb.from(table)
        .select('*')
        .gte('date', fromStr)
        .lte('date', toStr)
        // Two keys, not one. Ordered by date alone, rows sharing a date come back in
        // whatever order Postgres feels like, and that order is not the same from
        // one page request to the next. When a page boundary falls inside a date
        // (Saadiyat, 15 Aug 2026: rows 1000/1001 of 2107), the pages overlap on
        // some rows and miss others: 15 ledger rows loaded twice, 31 never loaded,
        // and Lucia, Reda and Mona's day counted double (+4,821 ex VAT). id is
        // unique, so the same row can only ever land on one page. Kate, 3 Sep 2026.
        .order('date', { ascending: true })
        .order('id', { ascending: true })
        .range(i * PAGE, i * PAGE + PAGE - 1)
    ))
  );
  pages.forEach(p => { if (p.error) throw p.error; });
  return pages.flatMap(p => p.data || []);
}

// Reads the view, not the table. LEDGER_NON_PERSON_NAMES below already skips the
// sheet's label rows, but it is applied in exactly one place —
// buildLedgerPhorestStaffMaps — while s.ncrPct is computed in four. The three
// paths that do not go through those maps were summing 'RETAIL' and ']' rows,
// whose retail AED sits in the ncr column, straight into new client requests.
//
// Filtering at the source covers every path at once, and the view's rule is
// behavioural as well as by-name, so the next label nobody has thought of is
// caught without editing a list here. See migration
// create_branch_staff_daily_clean_view.sql.
async function loadBranchStaffDailyRange(from, to) {
  const pad = n => String(n).padStart(2, '0');
  const fromStr = `${from.getFullYear()}-${pad(from.getMonth()+1)}-${pad(from.getDate())}`;
  const toStr   = `${to.getFullYear()}-${pad(to.getMonth()+1)}-${pad(to.getDate())}`;
  const rows = keepUae(await loadAllRows('branch_staff_daily_clean', fromStr, toStr));
  // Rachel Dawson and Rachel White are both just RACHEL in the ledger; the one before 1 Sep 2024 is Dawson (name-aliases.js).
  if (typeof splitStaffNameByDate === 'function') rows.forEach(r => { r.staff_name = splitStaffNameByDate(r.staff_name, r.date); });
  return rows;
}

async function loadPhorestStaffDailyRange(from, to) {
  const pad = n => String(n).padStart(2, '0');
  const fromStr = `${from.getFullYear()}-${pad(from.getMonth()+1)}-${pad(from.getDate())}`;
  const toStr   = `${to.getFullYear()}-${pad(to.getMonth()+1)}-${pad(to.getDate())}`;
  // Every page reads its Phorest rows through here, so this is where the product split of the retail rung with no stylist is brought in too.
  const [rows] = await Promise.all([loadAllRows('phorest_staff_daily', fromStr, toStr), loadHouseRetailDays(fromStr, toStr)]);
  return keepUae(rows);
}

// ── THE RETAIL RUNG WITH NO STYLIST, BY WHAT WAS SOLD (Kate, 27 Oct 2026) ──
// aggDailyData() used to share that retail between Hair and Beauty in proportion to the retail the stylists were credited with. It is the BUSINESS TRS
// house account, and its product names say which side it was (stl_house_dept: Hair, Beauty, or Unsorted when the name does not settle it), so the
// split now reads those, per branch and day, from drill_house_retail_days. Unsorted follows the old ratio. A window whose days are not loaded (or a
// failed read) keeps the old ratio, so a figure is never missing, only less exact.
const HOUSE_DAYS = new Map();    // 'BR|YYYY-MM-DD' -> { hair, beauty, unsorted } (AED, ex VAT)
const HOUSE_ASKED = new Map();   // 'YYYY-MM' -> when it was read; this month is read again after 5 minutes, earlier months stay
async function loadHouseRetailDays(fromStr, toStr) {
  try {
    const now = Date.now(), thisMonth = new Date().toISOString().slice(0, 7);
    const months = [];
    for (let y = +fromStr.slice(0, 4), m = +fromStr.slice(5, 7); y * 12 + m <= +toStr.slice(0, 4) * 12 + +toStr.slice(5, 7); m++) {
      if (m > 12) { m = 1; y++; }
      months.push(`${y}-${String(m).padStart(2, '0')}`);
    }
    const need = months.filter(k => !HOUSE_ASKED.has(k) || (k >= thisMonth && now - HOUSE_ASKED.get(k) > 3e5));
    if (!need.length) return;
    const a = need[0] + '-01', last = need[need.length - 1];
    const b = last + '-' + String(new Date(+last.slice(0, 4), +last.slice(5, 7), 0).getDate()).padStart(2, '0');
    const { data, error } = await sb.rpc('drill_house_retail_days', { p_from: a, p_to: b });
    if (error) throw error;
    need.forEach(k => HOUSE_ASKED.set(k, now));
    for (const k of [...HOUSE_DAYS.keys()]) if (need.includes(k.slice(-10, -3))) HOUSE_DAYS.delete(k);
    (data || []).forEach(r => {
      const k = r.b + '|' + r.d, x = HOUSE_DAYS.get(k) || { hair: 0, beauty: 0, unsorted: 0 };
      x[r.k] += +r.v || 0; HOUSE_DAYS.set(k, x);
    });
  } catch (e) { /* the old ratio stands in */ }
}

// ── UTILISATION (staff_utilisation, from upload/utilisation-pdf.js) ──
// The Staff Utilisation report has no Hair/Beauty column of its own, so each
// name is given a department off the ledger. Kate, 2026-08-03: "ibase sa names
// na makikita sa ledgers".
//
// Kate, 28 Sep 2026: the Pulse had no Utilisation card at all. The roster used
// to come only from weekly_data, whose last upload was 28 May, and it was
// matched on the exact name: Phorest writes "Tegan Skinner", the ledger writes
// "TEGAN", so not one row since the daily feed took over had matched and the
// card hid itself as "no data". The roster now comes from branch_staff_daily
// (its own dept column), weekly_data kept underneath for the old names, and a
// Phorest name matches a ledger name the way revenue already does in
// buildLedgerPhorestStaffMaps: the same name, or the ledger name plus a space
// at the start of it, longest wins (HAZEL MAE before HAZEL).
function buildStaffDeptMap(ledgerRows) {
  const map = {};
  const canon = (typeof canonicalStaffName === 'function') ? canonicalStaffName : (n => n);
  (allData || []).forEach(row => {
    const data = row.data || {};
    (data.hairStaff   || []).forEach(st => { if (st.name && st.name !== 'ASSISTANTS') map[canon(st.name).trim().toUpperCase()] = 'hair'; });
    (data.beautyStaff || []).forEach(st => { if (st.name && st.name !== 'ASSISTANTS') map[canon(st.name).trim().toUpperCase()] = 'beauty'; });
  });
  // Oldest to newest, so a stylist who moved department lands on the latest one.
  [...(ledgerRows || [])].sort((a, b) => String(a.date).localeCompare(String(b.date))).forEach(r => {
    const raw = String(r.staff_name || '').trim().toUpperCase();
    if (!raw || LEDGER_NON_PERSON_NAMES.has(raw) || isLedgerAssistantName(raw)) return;
    map[ledgerNameKey(r.staff_name)] = String(r.dept || '').trim().toLowerCase() === 'beauty' ? 'beauty' : 'hair';
  });
  return map;
}

// The roster for a utilisation window: the ledger rows already loaded for the
// page when there are some, otherwise the last 60 days of the ledger up to the
// window's end (the weekly path and the no-dates view load none).
//
// Kate, 16 Oct 2026: utilisation is about the people who take clients, the hair team, the beauty team and the
// assistants on shift that day, and nobody else. Guessing a department off a first name let a Saadiyat
// assistant ("May", matched to a Khalifa City stylist) and two weekly_data names (Chona, Dorah) into the hair
// numbers with booked hours and no available hours, and let archived leavers' empty rota days sit in the
// denominator. The team now comes from the Phorest position in phorest_staff_roster, per branch and name; the
// ledger map below only answers for a name the roster has not met yet (a new starter before the next pull).
let _utilRosterP = null;
function loadUtilRoster() {
  if (!_utilRosterP) {
    _utilRosterP = (async () => {
      const PAGE = 1000, out = {};
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await sb.from('phorest_staff_roster').select('branch,staff_name,position_clean,pulled_on')
          .order('pulled_on', { ascending: true }).order('id', { ascending: true }).range(from, from + PAGE - 1);
        if (error) throw error;
        (data || []).forEach(r => { out[r.branch + '|' + String(r.staff_name || '').trim().toUpperCase()] = utilTeamOfPosition(r.position_clean); });
        if (!data || data.length < PAGE) break;
      }
      if (!Object.keys(out).length) _utilRosterP = null;   // an empty answer (not signed in yet) is not kept
      return out;
    })().catch(e => { _utilRosterP = null; return {}; });   // a failed read is tried again next time, and the ledger map answers meanwhile
  }
  return _utilRosterP;
}

// Phorest's own position, as the team it counts in. Receptionist, Head Coordinator, Office/Admin, Owner, Consultant,
// Staff and BUSINESS are not on a rota that takes clients, so they return null and never reach a utilisation figure.
function utilTeamOfPosition(pos) {
  const p = String(pos || '').toLowerCase();
  if (p.indexOf('beautician') >= 0) return 'beauty';
  if (p.indexOf('assistant') >= 0) return 'assistant';
  if (p.indexOf('stylist') >= 0 || p.indexOf('style director') >= 0) return 'hair';
  return null;
}

async function loadUtilDeptMap(ledgerRows, to) {
  let rows = ledgerRows;
  if (!rows || !rows.length) {
    const end = to || new Date();
    rows = await loadBranchStaffDailyRange(new Date(end.getTime() - 60 * 864e5), end);
  }
  const [roster] = await Promise.all([loadUtilRoster()]);
  return { roster, ledger: buildStaffDeptMap(rows) };
}

function utilDeptFor(staffName, deptMap) {
  const canon = (typeof canonicalStaffName === 'function') ? canonicalStaffName : (n => n);
  const full = cleanPhorestName(canon(staffName || ''));
  if (deptMap[full]) return deptMap[full];
  let best = null;
  Object.keys(deptMap).forEach(k => {
    if (full.indexOf(k + ' ') === 0 && (!best || k.length > best.length)) best = k;
  });
  return best ? deptMap[best] : null;
}

async function loadUtilisationForFilter(from, to, branches) {
  const pad = n => String(n).padStart(2, '0');
  const fromStr = `${from.getFullYear()}-${pad(from.getMonth()+1)}-${pad(from.getDate())}`;
  const toStr   = `${to.getFullYear()}-${pad(to.getMonth()+1)}-${pad(to.getDate())}`;
  const PAGE = 1000;
  // Kate, 2 Oct 2026: the pages used to go one after another, each waiting on the last.
  // Jan to today across the branches is ~20 pages (one row per person per day), which
  // was 7 of the 8 seconds a long window took to draw. Now the count comes first and
  // every page goes at once, as loadAllRows does. Ordered by id, too: these pages had
  // no order, the same gap that once loaded ledger rows twice and missed others at a
  // page boundary (loadAllRows, 3 Sep 2026).
  const base = (q) => {
    q = q.lte('date_from', toStr).gte('date_to', fromStr);
    return (branches && branches.length) ? q.in('branch', branches) : q;
  };
  const { count, error: countErr } = await base(sb.from('staff_utilisation').select('*', { count: 'exact', head: true }));
  if (countErr || !count) return [];
  const pages = await Promise.all(
    Array.from({ length: Math.ceil(count / PAGE) }, (_, i) =>
      base(sb.from('staff_utilisation').select('staff_name,branch,available_hours,utilisation_hours,date_from,date_to,is_archived'))
        .order('id', { ascending: true })
        .range(i * PAGE, i * PAGE + PAGE - 1)
    )
  );
  return pages.flatMap(p => p.data || []);
}

// Hours-weighted, not a naive average of per-row percentages — mirrors
// utilAggregateByStaff's own math in upload/utilisation-pdf.js.
//
// Kate, 16 Oct 2026. A row is on the team that day when Phorest gave the person available hours that day, and a
// leaver (archived) with no booked time is not: her rota was left running after she went, and 15 Sep to 15 Oct
// that alone was 756 available hours at Al Quoz and 800 at Motor City sitting in the denominator. Booked hours on
// a day with no available hours (Phorest writes a flat 9 for a few Motor City juniors) are not capacity either, so
// they are left out of the top as well. Assistants are counted apart (assistantShifts, assistantHours) and never
// reach the percentage: Phorest books a whole shift against them, so they read ~100% whatever the day was.
// deptMap is { roster, ledger } from loadUtilDeptMap; a bare ledger map (the old shape) still works.
// perStaff (optional Map): filled with each person's own booked and rota hours, for the list behind the Utilisation figure (27 Oct 2026). It
// changes nothing in the answer.
function aggregateUtilisation(rows, deptMap, perStaff) {
  let hairHours = 0, hairAvail = 0, beautyHours = 0, beautyAvail = 0;
  let assistantShifts = 0, assistantHours = 0;
  const unmatched = new Set();
  const roster = (deptMap && deptMap.roster) || {};
  const ledger = (deptMap && deptMap.ledger) || (deptMap && !deptMap.roster ? deptMap : {});
  // One answer per branch + name, not per row (Kate, 2 Oct 2026): Jan to today is ~20k
  // rows but only a few hundred people, and the name match below is the slow part.
  const seen = new Map();
  (rows || []).forEach(r => {
    const key = r.branch + '|' + r.staff_name;
    let dept = seen.get(key);
    if (dept === undefined) {
      const rk = r.branch + '|' + String(r.staff_name || '').trim().toUpperCase();
      if (Object.prototype.hasOwnProperty.call(roster, rk)) dept = roster[rk];   // null = on the roster, not a team that takes clients
      else {
        // Not in the roster yet (a new starter): the ledger's hair or beauty answers. Bahrain has no
        // ledger to give a name its side, so its own list answers (BH_STAFF_DEPT).
        const bh = (BRANCH_INFO[r.branch] && BRANCH_INFO[r.branch].country === 'BH')
          ? BH_STAFF_DEPT[cleanPhorestName(r.staff_name || '').split(' ')[0]] : null;
        dept = bh || utilDeptFor(r.staff_name, ledger);
        if (!dept) unmatched.add(r.staff_name);
      }
      seen.set(key, dept);
    }
    if (!dept) return;
    const avail = Number(r.available_hours) || 0;
    const used  = Number(r.utilisation_hours) || 0;
    if (!(avail > 0)) return;                        // not on the rota that day
    if (r.is_archived && !(used > 0)) return;        // a leaver's empty rota day
    if (dept === 'hair')        { hairHours += used; hairAvail += avail; }
    else if (dept === 'beauty') { beautyHours += used; beautyAvail += avail; }
    else if (dept === 'assistant') { assistantShifts++; assistantHours += avail; }
    if (perStaff && (dept === 'hair' || dept === 'beauty')) {
      const x = perStaff.get(key) || (perStaff.set(key, { branch: r.branch, name: r.staff_name, dept, hours: 0, avail: 0 }), perStaff.get(key));
      x.hours += used; x.avail += avail;
    }
  });
  return { hairHours, hairAvail, beautyHours, beautyAvail, assistantShifts, assistantHours, unmatched };
}

// Kate, 16 Oct 2026: 85% booked and busy is the target. 60 to 84 is amber (room to fill), under 60 is red (revenue
// left on the table), over 100 is red too (clients turned away). A bigger number is not a better one here.
const UTIL_BAND = { target: 85, low: 60, high: 100 };
// 'on' = 85 to 100, 'warn' = 60 to under 85, 'bad' = under 60 or over 100. null in, null out.
function utilBand(v) {
  if (v == null || !isFinite(v)) return null;
  const x = Math.round(v * 100) / 100;
  if (x > UTIL_BAND.high || x < UTIL_BAND.low) return 'bad';
  return x >= UTIL_BAND.target ? 'on' : 'warn';
}
// A 0 to 1 "share of target" for a band measure, so it can be ranked beside the others: anywhere from 85 to 100 is a
// full 1.0, below 85 it is the share of 85, and past 100 it falls again (104% booked scores 0.82) because more is
// not better there.
function utilScore(v) {
  if (v == null || !isFinite(v)) return 0;
  return v <= UTIL_BAND.high ? Math.min(1, v / UTIL_BAND.target) : UTIL_BAND.target / v;
}
// The class the cards paint: good, warn or bad (utilBand's 'on' is the Daily Performance word for good).
function utilBandClass(v) { const b = utilBand(v); return b === 'on' ? 'good' : b; }
function utilBandNote(v) {
  const b = utilBand(v);
  if (b === 'on') return 'On target';
  if (b === 'warn') return 'Room to book more';
  if (b === 'bad') return v > UTIL_BAND.high ? 'Over capacity, clients turned away' : 'Under 60%, revenue left on the table';
  return '';
}

// ── WEEK RANGE HELPERS ───────────────────────────────────────

function isFullWeekRange(from, to) {
  if (!from || !to) return false;
  const diffDays = Math.round((to - from) / (1000 * 60 * 60 * 24)) + 1;
  if (diffDays % 7 !== 0) return false;
  const fromDay = from.getDay(); // 0=Sun, 1=Mon
  const toDay   = to.getDay();   // 0=Sun, 6=Sat
  return fromDay === 1 && toDay === 0;
}

async function loadWeeklyTotalsRange(from, to) {
  const pad = n => String(n).padStart(2, '0');
  const fromStr = `${from.getFullYear()}-${pad(from.getMonth()+1)}-${pad(from.getDate())}`;
  const toStr   = `${to.getFullYear()}-${pad(to.getMonth()+1)}-${pad(to.getDate())}`;
  const { data, error } = await sb
    .from('weekly_totals')
    .select('*')
    .gte('week_start', fromStr)
    .lte('week_end',   toStr)
    .order('week_start', { ascending: true });
  return (error || !data) ? [] : keepUae(data);
}

function aggWeeklyTotals(rows) {
  if (!rows || !rows.length) return null;
  const s = {
    totalClients: 0, hairRetail: 0, treatmentSales: 0,
    colTake: 0, beautySales: 0, netTake: 0,
    _fromWeeklyTotals: true,
  };
  let totalRebooked = 0, hairClients = 0, beautyClients = 0, beautyRebooked = 0, totalNcr = 0;
  let wHairRebooked = 0;
  rows.forEach(r => {
    s.totalClients   += (r.hair_clients    || 0) + (r.beauty_clients  || 0);
    s.hairRetail     += r.hair_retail      || 0;
    s.treatmentSales += r.treatments       || 0;
    s.colTake        += r.col_take         || 0;
    s.beautySales    += r.beauty_sales     || 0;
    s.netTake        += r.net_take         || 0;
    totalRebooked    += (r.hair_rebooked   || 0) + (r.beauty_rebooked || 0);
    hairClients      += r.hair_clients     || 0;
    beautyClients    += r.beauty_clients   || 0;
    beautyRebooked   += r.beauty_rebooked  || 0;
    totalNcr         += r.hair_ncr         || 0;
    wHairRebooked    += r.hair_rebooked    || 0;
  });
  s.avgBill          = s.totalClients ? s.netTake / s.totalClients : 0;
  s.hairRetailPct    = s.netTake ? (s.hairRetail / s.netTake * 100) : 0;
  s.treatmentPct     = s.netTake ? (s.treatmentSales / s.netTake * 100) : 0;
  s.rebookPct        = s.totalClients ? (totalRebooked / s.totalClients * 100) : 0;
  s.totalRebooked    = totalRebooked;
  // Per-category breakdown — new columns populated on re-upload; null = not yet uploaded
  const _wColSum = (key) => rows.some(r => r[key] != null) ? rows.reduce((a,r) => a + (r[key] || 0), 0) : null;
  s.hairBreakdown = {
    ncr:     rows.reduce((a,r) => a + (r.hair_ncr_weekend ?? r.hair_ncr ?? 0), 0),
    req:     _wColSum('hair_req'),
    salon:   _wColSum('hair_salon'),
    new:     _wColSum('hair_new'),
    rebooked: wHairRebooked,
  };
  s.beautyBreakdown = {
    ncr:     _wColSum('beauty_ncr'),
    req:     _wColSum('beauty_req'),
    salon:   _wColSum('beauty_salon'),
    new:     _wColSum('beauty_new'),
    rebooked: beautyRebooked,
  };
  s.beautyRebookPct  = beautyClients  ? (beautyRebooked / beautyClients * 100)  : 0;
  s.hairAvgBill      = hairClients ? ((s.netTake - s.beautySales - s.hairRetail) / hairClients) : 0;
  s.beautyAvgBill    = beautyClients ? (s.beautySales / beautyClients) : 0;
  s.hairRebookPct    = hairClients ? (wHairRebooked / hairClients * 100) : 0;
  s.beautyPct        = s.netTake ? (s.beautySales / s.netTake * 100) : 0;
  s.ncrPct           = hairClients ? (totalNcr / hairClients * 100) : 0;
  s.hairNcrPct       = s.ncrPct;
  const wBeautyNcr   = _wColSum('beauty_ncr');
  s.beautyNcrPct     = (wBeautyNcr != null && beautyClients) ? (wBeautyNcr / beautyClients * 100) : null;
  s.combinedNcrPct   = s.totalClients ? ((totalNcr + (wBeautyNcr||0)) / s.totalClients * 100) : 0;
  s.retentionPct     = 0;
  s.conversionPct    = 0;
  s._retailWarnings  = [];
  s.totals = {
    total:    hairClients,
    rebooked: rows.reduce((a, r) => a + (r.hair_rebooked || 0) + (r.beauty_rebooked || 0), 0),
  };
  return { summary: s, hairStaff: [], beautyStaff: [] };
}

// ── DATA AGGREGATION ────────────────────────────────────────

function aggData(datasets) {
  if (!datasets.length) return null;
  const hairMap = {}, beautyMap = {};
  const s = { totalClients:0, hairRetail:0, treatmentSales:0, colTake:0, beautySales:0, netTake:0, colPct:0, rebookPct:0 };
  let totalRebooked = 0, totalHairClients = 0;
  // Track retail mismatch warnings across all weeks aggregated
  const retailWarnings = [];

  datasets.forEach(d => {
    if (!d) return;
    const sm = d.summary || {};

    s.totalClients  += sm.totalClients  || 0;

    // Retail: parser already prioritises daily-sheet sum. Fall back to staff sum if 0.
    let weekRetail = Number(
      sm.hairRetail ??
      sm.retail ??
      sm.retailSales ??
      sm.productSales ??
      sm.product ??
      0
    ) || 0;
    if (!weekRetail && Array.isArray(d.hairStaff)) {
      weekRetail = d.hairStaff.reduce((a, st) => a + (Number(st.retail) || 0), 0);
    }
    s.hairRetail += weekRetail;
    if (sm._retailDebug && sm._retailDebug.mismatch) retailWarnings.push(sm._retailDebug.mismatch);

    s.treatmentSales+= sm.treatmentSales|| 0;
    s.colTake       += sm.colTake       || 0;
    s.beautySales   += sm.beautySales   || 0;
    s.netTake       += sm.netTake       || 0;
    totalRebooked += sm.totalRebooked != null ? sm.totalRebooked : (sm.totals?.rebooked || 0);
    if (sm.totals) totalHairClients += sm.totals.total||0;

    (d.hairStaff || []).forEach(st => {
      const retailVal = Number(
        st.retail ?? st.retailSales ?? st.productSales ?? st.product ?? 0
      ) || 0;
      const key = staffMapKey(st.name);
      if (!hairMap[key]) {
        hairMap[key] = { ...st, retail: retailVal };
      } else {
        const a = hairMap[key];
        a.total        += st.total;
        a.newC         += st.newC;
        a.rebooked     += st.rebooked;
        a.hairSalesNet += st.hairSalesNet;
        a.retail       += retailVal;
        a.treatments   += st.treatments;
        a.req          += (st.req          || 0);
        a.salon        += (st.salon        || 0);
        a.newClientReq += (st.newClientReq || 0);
      }
    });
    (d.beautyStaff || []).forEach(st => {
      const key = staffMapKey(st.name);
      if (!beautyMap[key]) beautyMap[key] = { ...st };
      else {
        beautyMap[key].total       += st.total;
        beautyMap[key].beautySales += st.beautySales;
        beautyMap[key].rebooked    += (st.rebooked || 0);
        beautyMap[key].newC        += (st.newC || 0);
        beautyMap[key].req         += (st.req || 0);
        beautyMap[key].salon       += (st.salon || 0);
      }
    });
  });

  s.avgBill = s.totalClients ? (s.netTake / s.totalClients) : 0;
  s.treatmentPct = s.netTake ? (s.treatmentSales / s.netTake * 100) : 0;

  // Retail % per locked decision: Retail ÷ Total Revenue (Net Salon Take)
  s.hairRetailPct = s.netTake ? (s.hairRetail / s.netTake * 100) : 0;
  s._retailWarnings = retailWarnings;

  s.rebookPct     = s.totalClients ? (totalRebooked / s.totalClients * 100) : 0;
  s.totalRebooked = totalRebooked;
  s.beautyPct = s.netTake ? (s.beautySales / s.netTake * 100) : 0;

  // NCR = New Client Requests (hair_ncr / newClientReq) — NOT new clients (newC)
  // Denominator excludes rebooked: req + salon + new + ncr (matches card description)
  const hairNcrSum     = Object.values(hairMap).reduce((a,st) => a+(st.newClientReq||0), 0);
  const hairClientSum  = Object.values(hairMap).reduce((a,st) => a+(st.req||0)+(st.salon||0)+(st.newC||0)+(st.newClientReq||0), 0);
  const beautyNcrSum   = Object.values(beautyMap).reduce((a,st) => a+(st.newClientReq||0), 0);
  const beautyClientSum= Object.values(beautyMap).reduce((a,st) => a+(st.req||0)+(st.salon||0)+(st.newC||0)+(st.newClientReq||0), 0);
  s.ncrPct        = hairClientSum  ? (hairNcrSum  / hairClientSum  * 100) : 0;
  s.hairNcrPct    = s.ncrPct;
  s.beautyNcrPct  = beautyClientSum ? (beautyNcrSum / beautyClientSum * 100) : null;
  const combinedNcrBase = hairClientSum + beautyClientSum;
  s.combinedNcrPct= combinedNcrBase ? ((hairNcrSum + beautyNcrSum) / combinedNcrBase * 100) : 0;

  // Per-category breakdowns for the Total Clients card dropdown
  s.hairBreakdown = {
    ncr:     Object.values(hairMap).reduce((a,st) => a+(st.newClientReq||0), 0),
    req:     Object.values(hairMap).reduce((a,st) => a+(st.req||0), 0),
    salon:   Object.values(hairMap).reduce((a,st) => a+(st.salon||0), 0),
    new:     Object.values(hairMap).reduce((a,st) => a+(st.newC||0), 0),
    rebooked:Object.values(hairMap).reduce((a,st) => a+(st.rebooked||0), 0),
  };
  s.beautyBreakdown = {
    ncr:     Object.values(beautyMap).reduce((a,st) => a+(st.newClientReq||0), 0),
    req:     Object.values(beautyMap).reduce((a,st) => a+(st.req||0), 0),
    salon:   Object.values(beautyMap).reduce((a,st) => a+(st.salon||0), 0),
    new:     Object.values(beautyMap).reduce((a,st) => a+(st.newC||0), 0),
    rebooked:Object.values(beautyMap).reduce((a,st) => a+(st.rebooked||0), 0),
  };
  s.totalRebooked = (s.hairBreakdown.rebooked || 0) + (s.beautyBreakdown.rebooked || 0);
  s.rebookPct     = s.totalClients ? (s.totalRebooked / s.totalClients * 100) : 0;

  const { hairStaff, beautyStaff } = buildStaffArraysFromMaps(hairMap, beautyMap);

  // Summary-level: Retention = (req+salon) / total hair clients
  const totalReturningH = Object.values(hairMap).reduce((a,st) => a+(st.req||0)+(st.salon||0), 0);
  s.retentionPct  = totalHairClients ? (totalReturningH / totalHairClients * 100) : 0;
  // Summary-level: Conversion = rebooked / returning (of returning, how many rebooked)
  s.conversionPct = totalReturningH  ? (totalRebooked   / totalReturningH * 100)  : 0;
  // Summary-level: Beauty Rebooking = total beauty rebooked / total beauty clients
  const totalBeautyClients  = Object.values(beautyMap).reduce((a,st) => a+(st.total||0), 0);
  const totalBeautyRebooked = Object.values(beautyMap).reduce((a,st) => a+(st.rebooked||0), 0);
  s.beautyRebookPct = totalBeautyClients ? (totalBeautyRebooked / totalBeautyClients * 100) : 0;
  const totalHairClientsAgg = Object.values(hairMap).reduce((a,st) => a+(st.total||0), 0);
  const hairSalesNetAgg     = Object.values(hairMap).reduce((a,st) => a+(st.hairSalesNet||0), 0);
  const totalHairRebookedAgg= Object.values(hairMap).reduce((a,st) => a+(st.rebooked||0), 0);
  s.hairAvgBill   = totalHairClientsAgg ? hairSalesNetAgg / totalHairClientsAgg : 0;
  s.beautyAvgBill = totalBeautyClients  ? s.beautySales / totalBeautyClients : 0;
  s.hairRebookPct = totalHairClientsAgg ? (totalHairRebookedAgg / totalHairClientsAgg * 100) : 0;

  return { summary: s, hairStaff, beautyStaff };
}

function aggByBranch() {
  const result = {};
  ACTIVE_BRANCHES.forEach(code => {
    if (dateFrom && dateTo && isFullWeekRange(dateFrom, dateTo)) {
      // Full week(s): use weekly_totals cached from render (filter by branch)
      const branchRows = (window._cachedWeeklyTotals || []).filter(r => r.branch === code);
      result[code] = branchRows.length ? aggWeeklyTotals(branchRows) : null;
    } else if (dateFrom && dateTo && window._cachedDailyJoin) {
      // Partial week: same branch_staff_daily/phorest_staff_daily join as the main summary,
      // sliced per branch — aggDailyData(dailyRows) alone (old code) silently fell back to
      // the stale daily_data table since branchStaffRows/phorestStaffRows were never passed.
      const { dailyRows, branchStaffRows, phorestStaffRows } = window._cachedDailyJoin;
      const dR = dailyRows.filter(r => r.branch === code);
      const bR = branchStaffRows.filter(r => r.branch === code);
      const pR = phorestStaffRows.filter(r => r.branch === code);
      // Phorest alone is enough (Bahrain has no ledger yet; nor does most of 2025), the
      // same rule aggDailyData() already applies to the page summary.
      // The tracker's rows for the window, when the Podium Race has loaded them (team-performance.js tpLoadRebook).
      const rR = (window._cachedDailyJoin.rebookRows || []).filter(r => r.branch === code);
      result[code] = (bR.length || dR.length || pR.length) ? aggDailyData(dR, bR, pR, rR) : null;
    } else {
      // Weekly mode: filter allData by branch + date range
      const rows = allData.filter(d => {
        if (d.branch !== code) return false;
        if (dateFrom || dateTo) {
          const weekDates = getWeekDatesFromLabel(d.week_label);
          const checkDate = weekDates
            ? weekDates.start
            : (() => { const u = new Date(d.uploaded_at); u.setHours(0,0,0,0); return u; })();
          if (dateFrom && checkDate < dateFrom) return false;
          if (dateTo   && checkDate > dateTo)   return false;
        }
        return true;
      });
      result[code] = aggData(rows.map(d => d.data));
    }
  });
  return result;
}


// ── CHART HELPERS ────────────────────────────────────────────

function destroyCharts() {
  Object.values(charts).forEach(c => { try { c.destroy(); } catch(e) {} });
  charts = {};
}

// ── CLIENT FUNNEL: LEDGER OR PHOREST ─────────────────────────────
// Kate, 8 Oct 2026. The funnel on the Pulse can read two sources, and says which.
//   Ledger   the branch ledger's own columns (branch_staff_daily_clean), nothing mixed in:
//            salon + request + new + NCR is the total, and rebooked is counted inside them.
//   Phorest  visits, requests (RQ), new clients and rebooked. Phorest has no salon or NCR,
//            so those two rows read n/a. Rebooked comes from the Staff Performance Tracker
//            (phorest_staff_rebooking), fetched the first time Phorest is shown.
// The choice is remembered (trs-funnel-src). The Pulse's other client numbers are not
// touched: they are through the door, with handled beside them.
let FN_SRC = 'ledger';
try { if (localStorage.getItem('trs-funnel-src') === 'phorest') FN_SRC = 'phorest'; } catch (e) {}

const fnNum = v => Math.round(Number(v) || 0).toLocaleString('en-GB');
const fnZero = () => ({ t: 0, salon: 0, req: 0, reb: 0, nw: 0, ncr: 0 });

// The ledger rows, summed per side, leaving out the same label rows and assistants the
// staff maps leave out.
function fnLedgerCounts(rows) {
  const out = { hair: fnZero(), beauty: fnZero() };
  (rows || []).forEach(r => {
    const up = String(r.staff_name || '').trim().toUpperCase();
    if (LEDGER_NON_PERSON_NAMES.has(up) || isLedgerAssistantName(up)) return;
    const o = String(r.dept || '').trim().toLowerCase() === 'beauty' ? out.beauty : out.hair;
    o.t += Number(r.total) || 0;       o.salon += Number(r.salon) || 0;
    o.req += Number(r.req) || 0;       o.reb += Number(r.rebooked) || 0;
    o.nw += Number(r.new_client) || 0; o.ncr += Number(r.ncr) || 0;
  });
  return out;
}
// A window with no daily rows (the weekly path): the summary's own counts, as before.
function fnLedgerFromSummary(s) {
  const side = (t, bd, nw, ncr, reb) => ({ t: t || 0, salon: (bd && bd.salon) || 0, req: (bd && bd.req) || 0, reb: reb || 0, nw: nw || 0, ncr: ncr || 0 });
  return {
    hair: side(s.hairTotalClients, s.hairBreakdown, s.hairNewClients, s.hairNCR, s.hairRebookedCount),
    beauty: side(s.beautyTotalClients, s.beautyBreakdown, s.beautyNewClients, s.beautyNCR, s.beautyBreakdown && s.beautyBreakdown.rebooked),
  };
}

// Which side of the salon one of Phorest's staff names sits on: the same rule as
// buildPhorestOnlyStaffMaps, so the funnel and the staff tables agree. null for the house
// account and the assistants.
function fnPhorestSide(employeeName, branch, ledgerDept, deptMap) {
  const who = fnPhorestPerson(employeeName, branch, ledgerDept, deptMap);
  return who ? who.side : null;
}
// The same rule, with the ledger-style name key as well, so a Phorest employee can be matched to
// the stylist the staff tables and the Podium Race already show (Holly Branchett is HOLLY).
function fnPhorestPerson(employeeName, branch, ledgerDept, deptMap) {
  const pk = cleanPhorestName(employeeName);
  if (!pk || LEDGER_NON_PERSON_NAMES.has(pk) || pk.indexOf('BUSINESS') === 0) return null;
  let name = pk.split(' ')[0];
  for (const [ledger, ph] of Object.entries(PHOREST_RECONCILE_ALIASES)) {
    if (pk === ph || pk.indexOf(ph + ' ') === 0) { name = ledger; break; }
  }
  if (isLedgerAssistantName(name)) return null;
  const dk = staffMapKey(name);
  if (pk.indexOf(' ') > 0) PHOREST_FULL_NAMES[dk] = pk;
  const prof = (typeof STAFF_PROFILES !== 'undefined') ? STAFF_PROFILES[dk] : null;
  const bhDept = (BRANCH_INFO[branch] && BRANCH_INFO[branch].country === 'BH') ? BH_STAFF_DEPT[dk] : null;
  const beauty = bhDept ? bhDept === 'beauty'
    : deptMap[dk] ? deptMap[dk] === 'beauty'
    : (ledgerDept && ledgerDept[dk]) ? ledgerDept[dk] === 'beauty'
    : !!(prof && /Beauty|Nail|Therapist/i.test(prof.role || ''));
  return { side: beauty ? 'beauty' : 'hair', key: dk };
}
// Phorest's own counts for each stylist (visits, new clients, RQ, services, retail), keyed
// 'hair|NAME' / 'beauty|NAME' on the staff map key, for the Podium Race and the staff tables to
// print beside the ledger's (Kate, 8 Oct 2026). Built per branch, since aggDailyData is.
// rebookRows (optional): Phorest's Staff Performance Tracker rows for the same window. Each person's Phorest figures then carry rbV (tracker
// visits) and rbR (rebooked), so a page can read her rebooking from Phorest beside the ledger's (Kate, 18 Oct 2026).
function fnPhorestPerStaff(phRows, ledgerRows, rebookRows) {
  const out = {};
  const deptMap = (typeof buildStaffDeptMap === 'function') ? buildStaffDeptMap() : {};
  const ledgerDept = {};
  (ledgerRows || []).forEach(r => {
    const dp = String(r.dept || '').trim().toLowerCase();
    if (dp) ledgerDept[staffMapKey(r.staff_name)] = dp === 'beauty' ? 'beauty' : 'hair';
  });
  (phRows || []).forEach(r => {
    if (r.is_total) return;
    const who = fnPhorestPerson(r.employee_name, r.branch, ledgerDept, deptMap);
    if (!who) return;
    const k = who.side + '|' + who.key;
    const o = out[k] || (out[k] = { t: 0, nw: 0, req: 0, svc: 0, retail: 0, rbV: 0, rbR: 0 });
    o.t += Number(r.visits) || 0; o.nw += Number(r.new_clients) || 0; o.req += Number(r.rqs) || 0;
    o.svc += (Number(r.services_ex_vat) || 0) + (Number(r.courses_ex_vat) || 0);
    o.retail += Number(r.products_ex_vat) || 0;
  });
  (rebookRows || []).forEach(r => {
    const who = fnPhorestPerson(r.employee_name, r.branch, ledgerDept, deptMap);
    if (!who) return;
    const k = who.side + '|' + who.key;
    const o = out[k] || (out[k] = { t: 0, nw: 0, req: 0, svc: 0, retail: 0, rbV: 0, rbR: 0 });
    o.rbV += Number(r.visits) || 0; o.rbR += Number(r.rebooked) || 0;
  });
  return out;
}
// Staff Phorest has visits for and the ledger has no rows for (the usual cause is a different spelling,
// Tamryn in Phorest and Tammy in the ledger), and the other way round. Until they are matched the per
// staff counts, ledger and Phorest, cannot agree. Kate, 8 Oct 2026: flag them on the dashboard.
// Only judged where there is enough ledger to judge by: a window the ledger has barely reached would
// flag everyone, and a branch with no Phorest rows has nothing to compare.
function staffGapFlags(codes) {
  const by = (typeof aggByBranch === 'function') ? aggByBranch() : {};
  const out = { noLedger: [], noPhorest: [] };
  const lc = st => (st.ledgerClients != null ? st.ledgerClients : (st.total || 0));
  // Judged per person across every branch picked, not branch by branch (Kate, 9 Oct 2026). A hair
  // stylist who covers a day at another branch (Blossom at Khalifa City, Olena at Saadiyat) has a name
  // that matches fine; only a person missing from a whole feed is a name to match. Same reason a
  // department slip (Xyrhy, 1 client typed under Beauty at Al Quoz) does not count.
  const branches = [];
  (codes && codes.length ? codes : ACTIVE_BRANCHES).forEach(code => {
    const bd = by[code];
    if (!bd || !bd.hairStaff) return;
    const all = (bd.hairStaff || []).map(st => ({ st, dept: 'Hair' })).concat((bd.beautyStaff || []).map(st => ({ st, dept: 'Beauty' })));
    // Only judged where there is enough ledger to judge by, and a branch with no Phorest rows has
    // nothing to compare.
    if (!all.some(x => x.st.ph) || all.filter(x => lc(x.st) > 0).length < 3) return;
    branches.push({ code, all });
  });
  const phKeys = new Set(), ledKeys = new Set();
  branches.forEach(({ all }) => all.forEach(({ st }) => {
    const k = staffMapKey(st.name);
    if (st.ph && st.ph.t > 0) phKeys.add(k);
    if (lc(st) > 0) ledKeys.add(k);
  }));
  branches.forEach(({ code, all }) => all.forEach(({ st, dept }) => {
    // Not people the floor ledger tracks: assistants and front desk (Ma. Ercely, Liberty, Jessa; Phorest
    // already leaves assistants out), and Tara (Kidd, Tara Rose Kidd), the owner, who floats across every
    // branch, so a client on one feed only is her covering.
    if (isLedgerAssistantName(String(st.name || '').toUpperCase())) return;
    const k = staffMapKey(st.name);
    if (k === 'TARA') return;
    // And no one who has no service revenue in Phorest: front desk, assistants and anyone not yet on a
    // list show up as a few visits and AED 0 of services. Kate had given these roles several times, so the
    // flag stops depending on a list of names for them (Kaisha, Shiela, Eden, 9 Oct 2026).
    const earns = st.ph && (Number(st.ph.svc) || 0) >= 500;
    if (st.ph && st.ph.t > 0 && st.ledgerClients === 0 && !ledKeys.has(k) && earns) out.noLedger.push({ code, name: st.name, dept, n: st.ph.t });
    else if (lc(st) > 0 && !(st.ph && st.ph.t > 0) && !phKeys.has(k)) out.noPhorest.push({ code, name: st.name, dept, n: lc(st) });
  }));
  return out;
}
function staffGapHtml(codes) {
  const f = staffGapFlags(codes);
  if (!f.noLedger.length && !f.noPhorest.length) return '';
  const list = (arr, unit) => {
    const shown = arr.slice(0, 6).map(x => `<b>${escapeHtml(String(x.name).toUpperCase())}</b> (${escapeHtml((BRANCH_INFO[x.code] || {}).name || x.code)}, ${Math.round(x.n).toLocaleString('en-GB')} ${unit})`).join(', ');
    return shown + (arr.length > 6 ? ` and ${arr.length - 6} more` : '');
  };
  return `<div class="gap-flag" role="note">
    <b>Names to match.</b>
    ${f.noLedger.length ? `Phorest has visits but the ledger has no rows for ${list(f.noLedger, 'Phorest visits')}.` : ''}
    ${f.noPhorest.length ? `The ledger has clients but Phorest has no visits for ${list(f.noPhorest, 'ledger clients')}.` : ''}
    A different spelling in the ledger and in Phorest is the usual cause. Until it is matched, the per staff counts do not agree.
  </div>`;
}
// Phorest's visits, requests and new clients (and rebooked, once the tracker rows are in),
// summed per side. rebooked is null until then, so it reads as unknown, not zero.
function fnPhorestCounts(phRows, rebookRows, ledgerRows) {
  const z = () => ({ t: 0, req: 0, nw: 0, svc: 0, reb: rebookRows ? 0 : null });
  const out = { hair: z(), beauty: z() };
  const deptMap = (typeof buildStaffDeptMap === 'function') ? buildStaffDeptMap() : {};
  const ledgerDept = {};
  (ledgerRows || []).forEach(r => {
    const dp = String(r.dept || '').trim().toLowerCase();
    if (dp) ledgerDept[staffMapKey(r.staff_name)] = dp === 'beauty' ? 'beauty' : 'hair';
  });
  (phRows || []).forEach(r => {
    if (r.is_total) return;
    const side = fnPhorestSide(r.employee_name, r.branch, ledgerDept, deptMap);
    if (!side) return;
    const o = out[side];
    o.t += Number(r.visits) || 0; o.req += Number(r.rqs) || 0; o.nw += Number(r.new_clients) || 0;
    o.svc += (Number(r.services_ex_vat) || 0) + (Number(r.courses_ex_vat) || 0);   // for Phorest's own average bill
  });
  (rebookRows || []).forEach(r => {
    const side = fnPhorestSide(r.employee_name, r.branch, ledgerDept, deptMap);
    if (side) out[side].reb += Number(r.rebooked) || 0;
  });
  return out;
}

// The Phorest line under the Rebooking % benchmark (Kate, 8 Oct 2026: every figure that needs
// a client count carries both computations). Rebooked is the Staff Performance Tracker's, read
// over Phorest's staff visits per side, the same as the funnel's Phorest view. The tracker only
// goes back to 1 Jul 2026, so an older window says so rather than printing a 0%.
async function phRebookFill() {
  if (!document.getElementById('phRebook')) return;
  const F = window._fn;
  const put = txt => { const el = document.getElementById('phRebook'); if (el) el.textContent = txt; };
  if (!F || !F.phorest) { put(''); return; }
  await fnLoadRebook(F);
  if (!F.rebook || !F.phorest) { put('Phorest: rebooking is not available for this window (the Staff Performance Tracker starts 1 Jul 2026)'); return; }
  const side = (lbl, o) => o.t ? `${lbl} ${(o.reb / o.t * 100).toFixed(1)}% (${fnNum(o.reb)} of ${fnNum(o.t)} staff visits)` : `${lbl} n/a`;
  put(`Phorest: ${side('Hair', F.phorest.hair)} · ${side('Beauty', F.phorest.beauty)}`);
}

// The tracker rows for the window and branches on screen. A table the signed-in person
// cannot read comes back as an error: rebooked then stays unknown, and the row says so.
async function fnLoadRebook(F) {
  if (F.rebook !== null) return;
  const rows = window._fnRows;
  if (!rows || !dateFrom || !dateTo) { F.rebook = false; return; }
  try {
    const fromStr = dateToIso(dateFrom), toStr = dateToIso(dateTo);
    let list = await cachedRange(`rebook|${fromStr}|${toStr}`, async () => {
      const r = await loadAllRows('phorest_staff_rebooking', fromStr, toStr);
      return keepUae(r);
    });
    if (!sel.branch.includes('all')) list = list.filter(r => sel.branch.includes(r.branch));
    // Nothing back is not zero rebooked: row security answers a table it will not show with an
    // empty list, not an error. Unknown stays unknown.
    if (!list.length) { F.rebook = false; return; }
    F.rebook = list;
    F.phorest = fnPhorestCounts(rows.phorest, list, rows.ledger);
  } catch (e) { F.rebook = false; }
}

const FN_LEDGER_ROWS = [
  { k: 'TOT', f: 't',     name: 'Total clients',      tip: 'Salon + request + new + NCR. Rebooked is counted inside these, not added on top.', tot: true },
  { k: 'SAL', f: 'salon', name: 'Salon client',       tip: 'Returning client with no preference, so the salon booked her.' },
  { k: 'REQ', f: 'req',   name: 'Request client',     tip: 'Returning client who asked for her stylist by name.' },
  { k: 'REB', f: 'reb',   name: 'Rebooked',           tip: 'Booked her next visit before she left.' },
  { k: 'NEW', f: 'nw',    name: 'New client',         tip: 'First visit, did not ask for anyone.' },
  { k: 'NCR', f: 'ncr',   name: 'New client request', tip: 'New client who asked for her stylist by name.' },
];
const FN_PHOREST_ROWS = [
  { k: 'TOT', f: 't',   name: 'Staff visits',       tip: 'Every visit Phorest recorded, counted per staff member: a client seen by two staff is two visits. It will not match the Clients card, which counts each client once a day.', tot: true },
  { k: 'SAL', f: 'salon', na: true, name: 'Salon client', tip: 'Not in Phorest: it does not split salon from request.' },
  { k: 'REQ', f: 'req', name: 'Request (RQ)',       tip: 'Visits where the client asked for her stylist: Phorest\u2019s RQ count.' },
  { k: 'REB', f: 'reb', name: 'Rebooked',           tip: 'Visits that rebooked before leaving, from Phorest\u2019s Staff Performance Tracker.' },
  { k: 'NEW', f: 'nw',  name: 'New client',         tip: 'Phorest\u2019s own new-client count. It counts differently from the ledger, so it will not match.' },
  { k: 'NCR', f: 'ncr', na: true, name: 'New client request', tip: 'Not in Phorest.' },
];

const fnPct = (n, t) => (t && n != null) ? (Math.round(n / t * 1000) / 10).toFixed(1) + '%' : '\u2013';
const fnBarW = (n, t) => (t && n != null) ? Math.max(n ? 1.5 : 0, n / t * 100).toFixed(1) : 0;

function fnSwitch(src) {
  return `<span class="seg fn-seg" role="group" aria-label="Where the funnel's numbers come from">`
    + [['ledger', 'Ledger', 'The branch ledger, per staff'], ['phorest', 'Phorest', 'Phorest\u2019s own visit, request and rebooking counts']]
      .map(([v, l, t]) => `<button type="button" class="chip seg-b" aria-pressed="${src === v}" title="${t}" onclick="fnSetSrc('${v}')">${l}</button>`).join('')
    + `</span>`;
}

// The funnel's rows, foot and ratios, for one source. Returns the card's sub-line and body.
function fnBuildBody(F, src) {
  const hasBeauty = F.hasBeauty, led = src === 'ledger' || !F.phorest;
  const data = led ? F.ledger : F.phorest;
  const H = data.hair, B = data.beauty;
  let rows = (led ? FN_LEDGER_ROWS : FN_PHOREST_ROWS).slice();
  if (led) {
    // Total is the ledger's own total column; where a side's four types fall short of it, the
    // gap shows as Unsplit. Ledger-only numbers normally add up, so this row rarely appears.
    const types = o => o.salon + o.req + o.nw + o.ncr;
    const uH = Math.max(0, H.t - types(H)), uB = Math.max(0, B.t - types(B));
    if (uH || uB) { rows.push({ k: 'UNS', name: 'Unsplit', uns: true, tip: 'Counted in the total, but not given one of the four types (salon, request, new, new request).' }); H.uns = uH; B.uns = uB; }
  }
  // Kate, 27 Oct 2026: a funnel number opens the staff behind it (pulse-drill.js); zero stays plain.
  const fnDn = (v, r, side) => (F.pd && v > 0 && !r.uns) ? TRSD.num(fnNum(v), PD.spec('fn', F.pd, { row: r.f, side, led, F })) : fnNum(v);
  const cell = (o, r) => r.uns ? o.uns : (r.na ? null : o[r.f]);
  // Kate, 18 Oct 2026: on All time the counts are six digits (140,555) and ran past a 30px column and out of the card on a
  // phone. The count columns take the width of the longest number in the card (--fnw), the same on every row.
  let fnMax = 3;
  rows.forEach(r => { [cell(H, r), cell(B, r)].forEach(v => { if (v != null) fnMax = Math.max(fnMax, fnNum(v).length); }); });
  const fnw = Math.ceil(fnMax * 7.6) + 2;
  const body = rows.map(r => {
    const hv = cell(H, r), bv = cell(B, r);
    const pc = (v, t, side) => `<span class="fn-pill ${side}${v == null ? ' na' : ''}">${r.tot ? '100%' : (v == null ? (r.na ? 'n/a' : '\u2013') : fnPct(v, t))}</span>`;
    const bar = (v, t, side, col) => `<div class="fn-lane ${side}"><span class="fn-bar" style="width:${fnBarW(v, t)}%;min-width:${v ? 2 : 0}px;background:var(${col});opacity:${r.tot ? .45 : 1}"></span></div>`;
    return `
    <div class="fn-grid fn-row${r.uns ? ' uns' : ''}${r.na ? ' na' : ''}" style="--fnw:${fnw}px">
      <span class="fn-n l tabular">${hv == null ? '\u2013' : fnDn(hv, r, 'hair')}</span>
      ${bar(hv, H.t, 'l', '--hair')}
      ${pc(hv, H.t, 'l')}
      <span class="fn-c" tabindex="0" aria-label="${escapeHtml(r.name)}"><span>${r.k}</span><span class="fn-tip" role="tooltip"><b>${escapeHtml(r.name)}</b>${escapeHtml(r.tip)}</span></span>
      ${pc(bv, B.t, 'r')}
      ${bar(bv, B.t, 'r', '--beauty')}
      <span class="fn-n r tabular">${bv == null ? '\u2013' : fnDn(bv, r, 'beauty')}</span>
    </div>`;
  }).join('');
  const sum = (o, ks) => ks.reduce((a, k) => a + (o[k] || 0), 0);
  // Kate, 27 Oct 2026: a ratio opens the staff it is made of (pulse-drill.js), the same way a funnel count does; a zero stays plain.
  // Ledger source: the ledger's own counts per staff (fnr). Phorest source: the funnel's own Phorest list for that row.
  const rd = (n, d, side, spec) => (F.pd && d && n > 0 && spec) ? TRSD.num(fnPct(n, d), PD.spec(spec[0], F.pd, Object.assign({ side, F }, spec[1]))) : fnPct(n, d);
  const ratio = (label, hn, hd, bn, bd, spec) =>
    `<span>${label}</span><span class="rv l">${rd(hn, hd, 'hair', spec)}</span><span class="rv r">${rd(bn, bd, 'beauty', spec)}</span>`;
  let ratios, foot;
  if (led) {
    ratios = [
      ratio('Request rate (request + NCR)', H.req + H.ncr, H.t, B.req + B.ncr, B.t, ['fnr', { key: 'ask' }]),
      ratio('Returning who asked by name', H.req, H.salon + H.req, B.req, B.salon + B.req, ['fnr', { key: 'ret' }]),
      ratio('New who asked by name', H.ncr, H.nw + H.ncr, B.ncr, B.nw + B.ncr, ['fnr', { key: 'new' }])];
    const ret = (o, t) => fnPct(o.salon + o.req, t), nw = (o, t) => fnPct(o.nw + o.ncr, t);
    foot = `Percent is of ${hasBeauty ? `each side's own ledger total: ${fnNum(H.t)} hair, ${fnNum(B.t)} beauty` : `the ${fnNum(H.t)} hair ledger total`}. `
      + (hasBeauty
        ? `${ret(H, H.t)} of hair clients and ${ret(B, B.t)} of beauty clients were returning; ${nw(H, H.t)} and ${nw(B, B.t)} were new.`
        : `${ret(H, H.t)} of clients were returning; ${nw(H, H.t)} were new.`)
      + ' Hover a code for its full name.';
  } else {
    ratios = [
      ratio('Request rate (requests / visits)', H.req, H.t, B.req, B.t, ['fn', { row: 'req', led: false }]),
      ratio('Rebooking rate (rebooked / visits)', H.reb, H.t, B.reb, B.t, ['fn', { row: 'reb', led: false }]),
      ratio('New clients / visits', H.nw, H.t, B.nw, B.t, ['fn', { row: 'nw', led: false }])];
    foot = `Percent is of ${hasBeauty ? `each side's Phorest visits: ${fnNum(H.t)} hair, ${fnNum(B.t)} beauty` : `the ${fnNum(H.t)} hair visits`}. `
      + 'Salon and NCR are ledger-only, so they read n/a here. Phorest counts new clients differently from the ledger, so New will not match it.'
      + (H.reb == null ? ' Rebooked is not available for this selection.' : '') + ' Hover a code for its full name.';
  }
  const head = `<div class="fn-grid fn-head" style="--fnw:${fnw}px"><span class="l">Hair</span><span class="c">${hasBeauty ? 'Type \u00b7 % of side' : '% \u00b7 Type'}</span><span class="r">Beauty</span></div>`;
  const sub = led
    ? (hasBeauty ? 'Every client type, mirrored down the middle. The branch ledger.' : 'Every client type from the branch ledger. This branch runs hair only, so there is nothing to mirror.')
    : (hasBeauty ? 'Phorest\u2019s own visit, request and rebooking counts, mirrored down the middle.' : 'Phorest\u2019s own visit, request and rebooking counts. This branch runs hair only.');
  return { sub, body: `${head}${body}<div class="foot">${foot}</div><div class="fn-ratios"><span class="rh" style="color:var(--muted2)">Ratio</span><span class="rh rv l" style="color:var(--hair)">Hair</span><span class="rh rv r" style="color:var(--beauty)">Beauty</span>${ratios.join('')}</div>` };
}

function fnPaint() {
  const F = window._fn, wrap = document.getElementById('fnWrap');
  if (!F || !wrap) return;
  const p = fnBuildBody(F, F.src);
  wrap.innerHTML = p.body;
  const sub = document.getElementById('fnSub'); if (sub) sub.textContent = p.sub;
  document.querySelectorAll('.fn-seg .seg-b').forEach(b => {
    b.setAttribute('aria-pressed', String((b.textContent.trim() === 'Phorest' ? 'phorest' : 'ledger') === F.src));
  });
}
async function fnSetSrc(v) {
  const F = window._fn;
  if (!F) return;
  v = v === 'phorest' ? 'phorest' : 'ledger';
  if (v === 'phorest' && !F.phorest) return;
  FN_SRC = v;
  try { localStorage.setItem('trs-funnel-src', v); } catch (e) {}
  F.src = v;
  fnPaint();                       // straight away, rebooked reads unknown until the tracker rows land
  if (v === 'phorest' && F.rebook === null) { await fnLoadRebook(F); fnPaint(); }
}


// ── COLLAPSIBLE SECTIONS ─────────────────────────────────────

function toggleSection(id) {
  sectionState[id] = !sectionState[id];
  const body  = document.getElementById('body-'  + id);
  const arrow = document.getElementById('arrow-' + id);
  const hdr   = arrow ? arrow.closest('.support-section-hdr') : null;
  if (body) { smoothSlide(body, sectionState[id]); body.classList.toggle('open', sectionState[id]); }
  if (arrow) arrow.classList.toggle('open', sectionState[id]);
  if (hdr)   hdr.classList.toggle('open', sectionState[id]);
}
function applySection(id) {
  const body  = document.getElementById('body-'  + id);
  const arrow = document.getElementById('arrow-' + id);
  const hdr   = arrow ? arrow.closest('.support-section-hdr') : null;
  const open  = sectionState[id];
  if (body) {
    // instant (no animation) on initial render; animate only on user toggle.
    // .support-section-body{max-height:0} only lifts via the .open class
    // (see .support-section-body.open{max-height:2000px} in the stylesheet) —
    // display alone doesn't uncap it, so both must be set together.
    body.style.display = open ? 'block' : 'none';
    body.classList.toggle('open', open);
  }
  if (arrow) arrow.classList.toggle('open', open);
  if (hdr)   hdr.classList.toggle('open', open);
}
function restoreSections() {
  Object.keys(sectionState).forEach(id => applySection(id));
}


// ── DASHBOARD RENDER ─────────────────────────────────────────

// AFTER — hoist filtered:
// ── RANGE FETCH CACHE ────────────────────────────────────────
// Kate, 2026-09-01: a branch chip only re-slices rows client-side, but every
// click still went back to Supabase for the whole range — ~2s of network for
// rows the page already had, so the chips felt broken. The fetch PROMISE is
// cached per date range: repeat clicks on the same range reuse the finished
// (or still in-flight) fetch and repaint instantly; a new range fetches once.
// loadData() clears it, so a range is refetched whenever someone takes an
// update; between updates the cache is the point. A failed fetch deletes its
// entry so it can retry.
const RANGE_CACHE = new Map();
function cachedRange(key, loader) {
  key = scopeKey() + key;   // UAE, Bahrain and Group (per currency) never share a cached window
  if (!RANGE_CACHE.has(key)) {
    RANGE_CACHE.set(key, loader().catch(err => { RANGE_CACHE.delete(key); throw err; }));
  }
  return RANGE_CACHE.get(key);
}

// ── CLIENTS: HANDLED OR THROUGH THE DOOR ────────────────────────
// Kate, 1 Oct 2026. "Clients" here has always been the ledgers' per-staff count
// added up, so a client who saw a colourist and a beautician counts twice: that is
// clients HANDLED, the right figure for a stylist and the one every target and
// rebooking rate is written against. The other reading is clients THROUGH THE
// DOOR: one client, one visit a day, however many staff she saw, retail-only buyers
// included, counted off Phorest's Sales Transactions (door_clients(), migrations/
// create_door_clients.sql). September 2026: 2,843 handled, 2,699 through the door.
//
// One switch in the filter bar, remembered like the theme and branch, opening on
// Through the door (Handled until 8 Oct 2026). What follows it (her call): the Clients figure and Avg bill, on the
// Pulse, Branch Performance and Comparison. What does not: rebooking and NCR,
// which only exist per stylist in the ledger, the hair/beauty split (a door client
// has no department), every staff table, and the Ledgers pages, whose targets are
// written in ledger counts. Sales Transactions has no Bahrain, so a window that
// takes in Bahrain stays on Handled and says so.
const DOOR_BRANCHES = ['SAA', 'KCA', 'MC', 'AQ', 'FRT', 'MRY'];   // Marasy has no sales lines, so it adds 0 clients
const CLIENT_VIEWS = new Set(['dashboard', 'branchperf', 'compare']);
// Kate, 8 Oct 2026: no Clients switch. Every card counts clients through the door (Phorest)
// and, where the handled count matters, says it beside it: the receipt, the Clients and
// Avg bill cards and Comparison each carry both. CLIENT_BASIS is kept as a constant for
// the code that reads it; setClientBasis does nothing now.
const CLIENT_BASIS = 'door';
function setClientBasis() {}
// { SAA: n, KCA: n, ... } for one window, fetched once per window.
// Kate, 27 Oct 2026: the browser role stops a statement at 8 seconds and door_clients over All time takes
// about 20, so the Pulse, Branch Performance and Comparison got a 500 and fell back to the handled count.
// A client-day never crosses a calendar year, so a long window is asked for one year at a time and the
// years are added up: the same number, each call well inside the limit.
function doorYearChunks(fromIso, toIso) {
  const out = [];
  for (let y = Number(fromIso.slice(0, 4)); y <= Number(toIso.slice(0, 4)); y++) {
    const a = y + '-01-01', b = y + '-12-31';
    out.push([a < fromIso ? fromIso : a, b > toIso ? toIso : b]);
  }
  return out;
}
function doorClientsByBranch(from, to) {
  return cachedRange(`door|${dateToIso(from)}|${dateToIso(to)}`, async () => {
    const parts = await Promise.all(doorYearChunks(dateToIso(from), dateToIso(to)).map(([f, t]) =>
      sb.rpc('door_clients', { p_from: f, p_to: t })));
    const m = {};
    parts.forEach(({ data, error }) => {
      if (error) throw error;
      (data || []).forEach(r => {
        m[r.branch] = (m[r.branch] || 0) + (Number(r.clients) || 0);
        m['new:' + r.branch] = (m['new:' + r.branch] || 0) + (Number(r.new_clients) || 0);   // Kate, 27 Oct 2026: first visit ever, migrations/door_new_clients.sql
        m['req:' + r.branch] = (m['req:' + r.branch] || 0) + (Number(r.request_clients) || 0);   // asked for her stylist, migrations/door_request_clients.sql
      });
    });
    return m;
  });
}
// New clients through the door for the same window and branches: a client counts on the day of her first
// visit (same visit rule as the door count), at the branch she came to. Null when the door count is null.
async function doorNewFor(from, to, codes) {
  if (!from || !to) return null;
  const list = (codes && codes.length) ? codes : scopeCodes();
  if (list.some(c => !DOOR_BRANCHES.includes(c))) return null;
  try {
    const m = await doorClientsByBranch(from, to);
    if (!list.some(c => c in m)) return null;
    return list.reduce((a, c) => a + (m['new:' + c] || 0), 0);
  } catch (e) { return null; }
}
// The door count for these branches over this window, or null when it cannot be
// told: a branch Sales Transactions does not cover (Bahrain), or nothing loaded.
async function doorClientsFor(from, to, codes) {
  if (!from || !to) return null;
  const list = (codes && codes.length) ? codes : scopeCodes();
  if (list.some(c => !DOOR_BRANCHES.includes(c))) return null;
  try {
    const m = await doorClientsByBranch(from, to);
    if (!list.some(c => c in m)) return null;
    return list.reduce((a, c) => a + (m[c] || 0), 0);
  } catch (e) { return null; }
}
// Request clients through the door: counted door clients who asked for their stylist on that visit (Phorest
// appointments, staffRequested). Same window and branches as doorNewFor. Null when the door count is null.
async function doorRequestFor(from, to, codes) {
  if (!from || !to) return null;
  const list = (codes && codes.length) ? codes : scopeCodes();
  if (list.some(c => !DOOR_BRANCHES.includes(c))) return null;
  try {
    const m = await doorClientsByBranch(from, to);
    if (!list.some(c => c in m)) return null;
    return list.reduce((a, c) => a + (m['req:' + c] || 0), 0);
  } catch (e) { return null; }
}
const doorOn    = s => CLIENT_BASIS === 'door' && !!s && s.doorClients != null;
const clientsOf = s => !s ? 0 : doorOn(s) ? s.doorClients : (s.totalClients || 0);
const avgBillOf = s => !s ? 0 : doorOn(s) ? (s.doorClients ? (s.netTake || 0) / s.doorClients : 0) : (s.avgBill || 0);
// A trend only when both windows are counted the same way.
const clientsPrevOf = (s, p) => (!p || doorOn(s) !== doorOn(p)) ? null : clientsOf(p);
// Kate, 1 Oct 2026: on a phone the Clients switch lives in the filter sheet, out of
// sight, so nobody knew it was there. The receipt carries its own copy, beside the
// figures it changes (shown on phones only, see .r-cl in index.html).
function pulseSetClients(v) {
  if (v === CLIENT_BASIS) return;
  setClientBasis(v);
  paintFilterChips();
  refreshActiveView();
}


// Starts the window on screen, the window before it, the client targets and the door
// counts all at once, into the caches renderDashboard() reads (Kate, 2 Oct 2026).
// Safe to call more than once: a window already cached or in flight isn't fetched again.
function warmDashboardWindows() {
  if (!dateFrom || !dateTo) return;
  const weekly = isFullWeekRange(dateFrom, dateTo);
  const warm = (from, to) => (weekly
    ? cachedRange(`weekly|${dateToIso(from)}|${dateToIso(to)}`, () => loadWeeklyTotalsRange(from, to))
    : cachedRange(`daily|${dateToIso(from)}|${dateToIso(to)}`, () => Promise.all([
        loadDailyRange(from, to), loadBranchStaffDailyRange(from, to), loadPhorestStaffDailyRange(from, to)])))
    .catch(() => {});
  warm(dateFrom, dateTo);
  const pw = previousWindow(dateFrom, dateTo);
  if (pw) warm(pw.from, pw.to);
  loadClientTargets().catch(() => {});
  // Audit 17 Oct 2026 (P2-05): the Pulse's extras (More measures, Phorest rebooking, the utilisation roster) were only asked for after
  // the first render, 2 s behind the headline. Asked here, they share the same caches, so the render finds them already on the way.
  if (typeof TRS_SCOPE === 'undefined' || !TRS_SCOPE) {
    opmLoad().catch(() => {});
    loadUtilRoster();
    const rf = dateToIso(dateFrom), rt = dateToIso(dateTo);
    cachedRange(`rebook|${rf}|${rt}`, async () => keepUae(await loadAllRows('phorest_staff_rebooking', rf, rt))).catch(() => {});
  }
  const doorCodes = sel.branch.includes('all') ? scopeCodes() : sel.branch;
  if (doorCodes.every(c => DOOR_BRANCHES.includes(c))) {
    doorClientsByBranch(dateFrom, dateTo).catch(() => {});
    if (pw) doorClientsByBranch(pw.from, pw.to).catch(() => {});
  }
}

// The Staff Benchmarks viewer key (SPF_AUTO) is fetched at sign-in and only set after the first
// loadData(), which is also when the first page draws. A page opened straight onto Organisation
// Pulse or Podium Race therefore asked for its extra figures with no key and got nothing back
// (Kate, 8 Oct 2026: "Could not load these just now"). This waits for it instead.
async function viewerKey() {
  let k = typeof spfGet === 'function' ? spfGet() : null;
  if (k) return k;
  try {
    if (window.TRSAuth && TRSAuth.perfKey) { k = await TRSAuth.perfKey(); if (k && !window.SPF_AUTO) window.SPF_AUTO = k; }
  } catch (e) {}
  return k || null;
}

// ── ORGANISATION PULSE: MORE MEASURES ────────────────────────────
// Kate, 8 Oct 2026: a stylist's "Holding your level" scores 19 measures and the benchmark
// strip above carries 7 of them. These are the other 8, shown together without aims (the aims
// are set per level, so an organisation total has nothing to be scored against). Request
// rate is worked out here from the ledger the page already holds; the rest come from the
// org_pulse_extra RPC (migrations/create_org_pulse_extra.sql), which covers the UAE branches
// only, since Bahrain has no perf_staff rows yet. Retention and Conversion are cohort
// figures over the last 180 days, so they do not move with the period; everything else does.
let OPM_CACHE = { key: '', data: null };
// The call in flight, so the warm-up in warmDashboardWindows() and the card that draws the numbers share one request.
let OPM_INFLIGHT = { key: '', p: null };
async function opmLoad() {
  const from = dateToIso(dateFrom), to = dateToIso(dateTo), key = from + '|' + to;
  if (OPM_CACHE.data && OPM_CACHE.key === key) return OPM_CACHE.data;
  if (OPM_INFLIGHT.p && OPM_INFLIGHT.key === key) return OPM_INFLIGHT.p;
  const p = (async () => {
    const { data, error } = await sb.rpc('org_pulse_extra', { p_admin: await viewerKey(), p_from: from, p_to: to });
    if (error || !data) throw error || new Error('no data');
    OPM_CACHE = { key, data };
    return data;
  })();
  OPM_INFLIGHT = { key, p };
  const clear = () => { if (OPM_INFLIGHT.p === p) OPM_INFLIGHT = { key: '', p: null }; };
  p.then(clear, clear);
  return p;
}
// A little ⓘ that explains a figure on hover or tap, the same as on the Staff Dashboards, so
// the page does not need a paragraph of definitions underneath (Kate, 8 Oct 2026). label may be
// empty for an icon alone.
// The "Do this" card is a checklist (Kate, 9 Oct 2026). A tick is kept in this browser only,
// per action and per deadline week, so next week's action starts unticked.
function actDone(key) { try { return localStorage.getItem('trs-act-' + key) === '1'; } catch (e) { return false; } }
function actToggle(box) {
  try { if (box.checked) localStorage.setItem('trs-act-' + box.dataset.k, '1'); else localStorage.removeItem('trs-act-' + box.dataset.k); } catch (e) {}
}
function ihTip(label, text) {
  return `<span class="ih-lbl" tabindex="0">${label}<span class="ih-i" aria-hidden="true">ⓘ</span><span class="ih-tip" role="tooltip">${escapeHtml(text)}</span></span>`;
}
const OPM_TIPS = {
  'Retention': 'Clients a stylist saw 3 to 6 months ago who came back to her in the last 3 months. Counted per stylist, so a client who saw two stylists counts for each. Looks back 180 days, so it stays the same whatever period is on screen.',
  'Request rate': 'Clients who asked for their stylist by name (requests plus new client requests) out of the clients the ledger types: request, salon, new and NCR. Per staff, from the ledgers. The Phorest line under it is Phorest’s RQ count over its staff visits.',
  'Conversion': 'New clients whose first visit was with a stylist and who came back, to anyone, within 12 weeks. Counted per stylist. Looks back 180 days, so it stays the same whatever period is on screen.',
  'Colour': 'Hair visits that included a colour service, out of all hair visits. Hair only: beauty is not tracked.',
  'Reputation': 'Average star rating of the Google reviews in the last 90 days. Shown once there are at least 3.',
  'Google reviews': 'Google reviews posted in the period, for the branches on screen.',
  'Social posts': 'Posts and collabs tagging the salon, added up over stylists.',
  'Social workdays': 'Days a stylist worked and posted or shared a story, added up over stylists.',
};

async function renderOrgPulseMore(s) {
  const el = document.getElementById('opMore');
  if (!el) return;
  const pct1 = v => (Math.round(v * 10) / 10) + '%';
  const num0 = v => Math.round(v).toLocaleString('en-GB');
  const stars = v => v.toFixed(1) + '★';
  if (!dateFrom || !dateTo) { el.innerHTML = '<div class="foot">Pick a period to see these.</div>'; return; }
  if (isBahrainView()) { el.innerHTML = '<div class="foot">Not available for Bahrain yet: these come from the stylist pages, which do not cover Bahrain.</div>'; return; }
  let x;
  try { x = await opmLoad(); }
  catch (e) { console.warn('org_pulse_extra failed', e); el.innerHTML = '<div class="foot">Could not load these just now. Refresh to try again.</div>'; return; }
  // The page may have moved on while the call was out.
  if (el !== document.getElementById('opMore')) return;

  const uae = ['AQ', 'KCA', 'MC', 'SAA'];
  const codes = sel.branch.includes('all') ? uae : sel.branch.filter(b => uae.includes(b));
  const staff = (x.staff || []).filter(r => codes.includes(r.branch));
  const sum = (dept, k) => staff.filter(r => !dept || r.dept === dept).reduce((a, r) => a + (Number(r[k]) || 0), 0);
  const rate = (n, d) => d > 0 ? n / d * 100 : NaN;
  // Kate, 27 Oct 2026: each figure opens the stylists (or the reviews) behind it (pulse-drill.js). Only while the Pulse on screen is the one this
  // belongs to; the payload and the branches it was cut by go with the context, so the lists add up to the tiles.
  const pc = (window._pdCtx && window._pdCtx.s === s) ? window._pdCtx : null;
  if (pc) { pc.extra = x; pc.extraCodes = codes; }
  const mdn = (html, name, dept) => pc ? TRSD.num(html, PD.spec(name === 'Request rate' ? 'ask' : 'more', pc, { name, dept })) : html;

  // Kate, 8 Oct 2026 (option A): eight tiles, the figure for everyone large, hair and beauty
  // beneath in their own colours. The two social counts also carry a stacked bar.
  const tile = (name, comb, f, hair, beauty, o) => {
    o = o || {};
    const c = o.cnt || {};
    const part = (lbl, v, cls, none, cn) => Number.isFinite(v) ? `<span class="${cls}">${lbl} ${mdn(f(v), name, lbl.toLowerCase())}${cn ? `<small>${cn}</small>` : ''}</span>` : (none ? `<span class="opm-na">${lbl} ${none}</span>` : '');
    const split = (o.stack && Number.isFinite(hair) && Number.isFinite(beauty) && hair + beauty > 0)
      ? `<div class="opm-stack" title="Hair ${f(hair)}, Beauty ${f(beauty)}"><span style="width:${(hair / (hair + beauty) * 100).toFixed(1)}%;background:var(--hair)"></span><span style="width:${(beauty / (hair + beauty) * 100).toFixed(1)}%;background:var(--beauty)"></span></div>` : '';
    return `<div class="opm-tile${o.cnt ? ' opm-wide' : ''}">
      <div class="opm-k">${OPM_TIPS[name] ? ihTip(name, OPM_TIPS[name]) : name}</div>
      <div class="opm-big tabular">${Number.isFinite(comb) ? mdn(f(comb), name, null) : '<span class="opm-na">–</span>'}</div>
      ${c.comb ? `<div class="opm-cnt tabular">${c.comb}</div>` : ''}
      ${o.note ? `<div class="opm-sub">${o.note}</div>` : `<div class="opm-sp">${part('Hair', hair, 'opm-h', o.hairNone, c.hair)}${part('Beauty', beauty, 'opm-b', o.beautyNone, c.beauty)}</div>`}
      ${o.ph ? `<div class="opm-ph">${o.ph}</div>` : ''}
      ${split}
    </div>`;
  };

  // Request rate: clients who asked for their stylist (requested, or new and asking) over all clients.
  const bd = b => b ? { ask: (b.req || 0) + (b.ncr || 0), all: (b.req || 0) + (b.salon || 0) + (b.new || 0) + (b.ncr || 0) } : { ask: 0, all: 0 };
  const hb = bd(s && s.hairBreakdown), bb = bd(s && s.beautyBreakdown);

  // The numbers behind each percentage (Kate, 8 Oct 2026: "need ng numbers, hindi lang percentages").
  const xof = (n, d, unit) => d > 0 ? `${num0(n)} of ${num0(d)}${unit ? ' ' + unit : ''}` : '';
  const PHx = (window._fnRows && window._fnRows.phorest && window._fnRows.phorest.length)
    ? fnPhorestCounts(window._fnRows.phorest, null, window._fnRows.ledger) : null;
  const phReq = PHx ? `Phorest RQ: ${xof(PHx.hair.req + PHx.beauty.req, PHx.hair.t + PHx.beauty.t, 'staff visits')}${PHx.beauty.t ? ` · Hair ${xof(PHx.hair.req, PHx.hair.t)} · Beauty ${xof(PHx.beauty.req, PHx.beauty.t)}` : ''}` : '';

  const reviews = (x.reviews || []).filter(r => codes.includes(r.branch));
  const rvN = reviews.reduce((a, r) => a + r.n_window, 0);
  const n90 = reviews.reduce((a, r) => a + r.n90, 0), stars90 = reviews.reduce((a, r) => a + r.stars90, 0);

  const tiles = [
    tile('Retention', rate(sum(null, 'ret_back'), sum(null, 'ret_n')), pct1, rate(sum('Hair', 'ret_back'), sum('Hair', 'ret_n')), rate(sum('Beauty', 'ret_back'), sum('Beauty', 'ret_n')),
      { cnt: { comb: xof(sum(null, 'ret_back'), sum(null, 'ret_n'), 'clients came back'), hair: xof(sum('Hair', 'ret_back'), sum('Hair', 'ret_n')), beauty: xof(sum('Beauty', 'ret_back'), sum('Beauty', 'ret_n')) } }),
    tile('Request rate', rate(hb.ask + bb.ask, hb.all + bb.all), pct1, rate(hb.ask, hb.all), rate(bb.ask, bb.all),
      { cnt: { comb: xof(hb.ask + bb.ask, hb.all + bb.all, 'clients asked (ledgers, per staff)'), hair: xof(hb.ask, hb.all), beauty: xof(bb.ask, bb.all) }, ph: phReq }),
    tile('Conversion', rate(sum(null, 'conv_back'), sum(null, 'conv_n')), pct1, rate(sum('Hair', 'conv_back'), sum('Hair', 'conv_n')), rate(sum('Beauty', 'conv_back'), sum('Beauty', 'conv_n')),
      { cnt: { comb: xof(sum(null, 'conv_back'), sum(null, 'conv_n'), 'new clients came back'), hair: xof(sum('Hair', 'conv_back'), sum('Hair', 'conv_n')), beauty: xof(sum('Beauty', 'conv_back'), sum('Beauty', 'conv_n')) } }),
    tile('Colour', rate(sum('Hair', 'colour'), sum('Hair', 'visits')), pct1, rate(sum('Hair', 'colour'), sum('Hair', 'visits')), NaN,
      { beautyNone: 'n/a', cnt: { comb: xof(sum('Hair', 'colour'), sum('Hair', 'visits'), 'hair visits had colour'), hair: xof(sum('Hair', 'colour'), sum('Hair', 'visits')) } }),
    tile('Reputation', n90 >= 3 ? stars90 / n90 : NaN, stars, NaN, NaN, { note: n90 >= 3 ? `last 90 days, ${num0(n90)} reviews` : 'needs 3 reviews in 90 days' }),
    tile('Google reviews', rvN, num0, NaN, NaN, { note: 'posted in the period' }),
    tile('Social posts', sum(null, 'social_feed'), num0, sum('Hair', 'social_feed'), sum('Beauty', 'social_feed'), { stack: true }),
    tile('Social workdays', sum(null, 'social_workdays'), num0, sum('Hair', 'social_workdays'), sum('Beauty', 'social_workdays'), { stack: true }),
  ].join('');
  el.innerHTML = `<div class="opm-grid">${tiles}</div>
    <div class="foot">${isGroupView() ? 'UAE branches only. ' : ''}The big figure is hair and beauty together. Hover the ⓘ on a tile for how it is counted. No aims here: they are set for each level on a stylist’s own page.</div>`;
}

// The rows of the window on screen, loaded the way renderDashboard() loads them (same cachedRange keys, so a Pulse that runs later
// finds them) and left where Podium Race, the Quadrant and aggByBranch() read them, without computing or drawing the Pulse.
async function ensureWindowData() {
  if (!dateFrom || !dateTo) return false;
  if (isFullWeekRange(dateFrom, dateTo)) {
    window._cachedWeeklyTotals = await cachedRange(`weekly|${dateToIso(dateFrom)}|${dateToIso(dateTo)}`, () => loadWeeklyTotalsRange(dateFrom, dateTo));
    currentDailyRows = [];
    window._cachedDailyTrend = null;
    window._cachedDailyJoin = null;
  } else {
    const [dailyRows, branchStaffRows, phorestStaffRows] = await cachedRange(`daily|${dateToIso(dateFrom)}|${dateToIso(dateTo)}`, () => Promise.all([
      loadDailyRange(dateFrom, dateTo),
      loadBranchStaffDailyRange(dateFrom, dateTo),
      loadPhorestStaffDailyRange(dateFrom, dateTo),
    ]));
    currentDailyRows = dailyRows;
    window._cachedDailyJoin = { dailyRows, branchStaffRows, phorestStaffRows };   // pre-branch-filter, as renderDashboard leaves it
  }
  return true;
}

async function renderDashboard() {
  paintFilterChips();
  const main = document.getElementById('mainContent');
  let d;
  let filtered = [];   // ← hoist here
  // Which loader served this window, so the previous window is fetched the same
  // way and the two summaries are built by the same aggregator.
  let usedWeeklyPath = false;
  window._fnRows = null;   // the funnel's own rows; set below on the daily path only

  // Kate, 2 Oct 2026: everything below used to be asked for one after another (this
  // window, utilisation, the previous window, targets, door clients now, door clients
  // before), ~1.5s of waiting in a row. It is all asked for here at once instead. Each
  // loader keeps its own cache or in-flight dedupe (cachedRange, lgDbInflight), so the
  // awaits further down pick up these same requests rather than fetching again.
  const utilBranches = sel.branch.includes('all') ? ACTIVE_BRANCHES : sel.branch;
  const utilAsk = loadUtilisationForFilter(dateFrom || new Date('2025-01-01T00:00:00'), dateTo || new Date(), utilBranches);
  utilAsk.catch(() => {});
  warmDashboardWindows();

  try {

    if (dateFrom && dateTo) {
    if (isFullWeekRange(dateFrom, dateTo)) {
      const cacheKey = `weekly|${dateToIso(dateFrom)}|${dateToIso(dateTo)}`;
      // Only say "Loading" when we really are going to the network — on a cache
      // hit the old numbers stay up until the new ones replace them, no flash.
      if (!RANGE_CACHE.has(cacheKey)) main.innerHTML = '<div class="loading">Loading weekly data...</div>';
      let weekRows = await cachedRange(cacheKey, () => loadWeeklyTotalsRange(dateFrom, dateTo));
      window._cachedWeeklyTotals = weekRows;
      currentDailyRows = [];
      window._cachedDailyTrend = null; // trend chart uses window._cachedWeeklyTotals for this path
      window._cachedDailyJoin = null;
      if (!sel.branch.includes('all')) {
        weekRows = weekRows.filter(r => sel.branch.includes(r.branch));
      }
      if (!weekRows.length) {
        destroyCharts();
        main.innerHTML = '<div class="empty">No weekly data found for this date range. Upload the XLSX first.</div>';
        return;
      }
      d = aggWeeklyTotals(weekRows);
      usedWeeklyPath = true;
    } else {
      const cacheKey = `daily|${dateToIso(dateFrom)}|${dateToIso(dateTo)}`;
      if (!RANGE_CACHE.has(cacheKey)) main.innerHTML = '<div class="loading">Loading daily data...</div>';
      let [dailyRows, branchStaffRows, phorestStaffRows] = await cachedRange(cacheKey, () => Promise.all([
        loadDailyRange(dateFrom, dateTo),
        loadBranchStaffDailyRange(dateFrom, dateTo),
        loadPhorestStaffDailyRange(dateFrom, dateTo),
      ]));
      currentDailyRows = dailyRows;
      window._cachedDailyJoin = { dailyRows, branchStaffRows, phorestStaffRows }; // pre-branch-filter, so aggByBranch() can slice per code

      if (!sel.branch.includes('all')) {
        dailyRows        = dailyRows.filter(r => sel.branch.includes(r.branch));
        branchStaffRows  = branchStaffRows.filter(r => sel.branch.includes(r.branch));
        phorestStaffRows = phorestStaffRows.filter(r => sel.branch.includes(r.branch));
      }
      if (!dailyRows.length && !branchStaffRows.length && !phorestStaffRows.length) {
        destroyCharts();
        main.innerHTML = '<div class="empty">No data found for this date range.</div>';
        return;
      }
      window._fnRows = { ledger: branchStaffRows, phorest: phorestStaffRows };   // after the branch filter
      d = aggDailyData(dailyRows, branchStaffRows, phorestStaffRows);
    }
  } else {
    currentDailyRows = [];
    window._cachedDailyTrend = null; // trend chart falls back to the weekly summary table for this path
    window._cachedWeeklyTotals = [];
    filtered = getFilteredData();   // ← assign to hoisted var
    if (!filtered.length) {
      destroyCharts();
      main.innerHTML = '<div class="empty">No data for this selection.</div>';
      return;
    }
    d = aggData(filtered.map(f => f.data));
  }

  } catch(err) {
    destroyCharts();
    main.innerHTML = `<div class="empty" style="border:1px solid rgba(255,68,68,0.3);color:var(--bad)">
      <div style="font-size:16px;font-weight:600;margin-bottom:6px">⚠ Failed to load data</div>
      <div style="font-size:14px;opacity:0.8">Check your connection and try refreshing the page.</div>
      ${err && err.message ? `<div style="font-size:12px;opacity:0.5;margin-top:6px;font-family:monospace">${err.message}</div>` : ''}
    </div>`;
    return;
  }

  if (!d) return;
  const s = d.summary;
  window._lastDashState = s;

  // Utilisation — nice-to-have, don't break the render if the fetch/match fails.
  // No explicit dateFrom/dateTo (weekly-view default) falls back to the whole
  // backfill window, branch-filtered only, rather than an exact period match.
  try {
    // the backfill start, opened to 2025 (Kate, 3 Sep 2026); asked for at the top (utilAsk)
    const utilTo   = dateTo   || new Date();
    const utilRows = await utilAsk;
    const utilPer  = new Map();
    const utilAgg  = aggregateUtilisation(utilRows, await loadUtilDeptMap(window._cachedDailyJoin && window._cachedDailyJoin.branchStaffRows, utilTo), utilPer);
    s._utilPer = utilPer;   // each person's hours, for the list behind Utilisation
    s.hairUtilHours      = utilAgg.hairHours;
    s.hairUtilAvailHours = utilAgg.hairAvail;
    s.hairUtilPct        = utilAgg.hairAvail   ? (utilAgg.hairHours   / utilAgg.hairAvail   * 100) : null;
    s.beautyUtilHours      = utilAgg.beautyHours;
    s.beautyUtilAvailHours = utilAgg.beautyAvail;
    s.beautyUtilPct        = utilAgg.beautyAvail ? (utilAgg.beautyHours / utilAgg.beautyAvail * 100) : null;
    const combinedHours = utilAgg.hairHours + utilAgg.beautyHours;
    const combinedAvail = utilAgg.hairAvail + utilAgg.beautyAvail;
    s.utilHours = combinedHours;
    s.utilAvailHours = combinedAvail;
    s.utilPct = combinedAvail ? (combinedHours / combinedAvail * 100) : null;
    s.assistantShifts = utilAgg.assistantShifts;
    s.assistantHours  = utilAgg.assistantHours;
    if (utilAgg.unmatched.size) console.warn('Utilisation: staff name(s) not in the Phorest roster or the ledger hair/beauty roster —', [...utilAgg.unmatched]);
  } catch(e) { /* utilisation is a nice-to-have — don't break the page */ }

  // ── PREVIOUS PERIOD ──────────────────────────────────────────────
  // Fetched over previousWindow() with the same loader and the same aggregator
  // that built the window on screen, so the trend arrows compare like with like.
  // The old version read weekly_data upload snapshots and ignored the period
  // filter entirely — see the note on previousWindow() (Kate, 4 Sep 2026).
  let prevS = null;
  let prevPeriodLabel = 'prev period';
  const prevWin = (dateFrom && dateTo) ? previousWindow(dateFrom, dateTo) : null;
  if (prevWin) {
    prevPeriodLabel = prevWin.label;
    try {
      if (usedWeeklyPath) {
        const pKey = `weekly|${dateToIso(prevWin.from)}|${dateToIso(prevWin.to)}`;
        let pRows = await cachedRange(pKey, () => loadWeeklyTotalsRange(prevWin.from, prevWin.to));
        if (!sel.branch.includes('all')) pRows = pRows.filter(r => sel.branch.includes(r.branch));
        const pD = aggWeeklyTotals(pRows);
        if (pD) prevS = pD.summary;
      } else {
        const pKey = `daily|${dateToIso(prevWin.from)}|${dateToIso(prevWin.to)}`;
        let [pDaily, pBranchStaff, pPhorestStaff] = await cachedRange(pKey, () => Promise.all([
          loadDailyRange(prevWin.from, prevWin.to),
          loadBranchStaffDailyRange(prevWin.from, prevWin.to),
          loadPhorestStaffDailyRange(prevWin.from, prevWin.to),
        ]));
        if (!sel.branch.includes('all')) {
          pDaily        = pDaily.filter(r => sel.branch.includes(r.branch));
          pBranchStaff  = pBranchStaff.filter(r => sel.branch.includes(r.branch));
          pPhorestStaff = pPhorestStaff.filter(r => sel.branch.includes(r.branch));
        }
        if (pDaily.length || pBranchStaff.length || pPhorestStaff.length) {
          const pD = aggDailyData(pDaily, pBranchStaff, pPhorestStaff);
          if (pD) prevS = pD.summary;
        }
      }
    } catch(e) { prevS = null; }   // a missing previous window is "no comparison", not a broken page
  } else {
    // No date range at all (the weekly-view default before setDefaultRange runs).
    // There is no window to step back from, so fall back to the old behaviour:
    // the second-newest weekly_data upload snapshot, aggregated the same way as
    // the figures on screen.
    try {
      const byUpload = {};
      allData
        .filter(dd => sel.branch.includes('all') || sel.branch.includes(dd.branch))
        .forEach(dd => {
          const key = new Date(dd.uploaded_at).toISOString().slice(0, 10);
          (byUpload[key] = byUpload[key] || []).push(dd);
        });
      const keys = Object.keys(byUpload).sort();
      if (keys.length >= 2) {
        const prevD = aggData(byUpload[keys[keys.length - 2]].map(r => r.data));
        if (prevD) prevS = prevD.summary;
        const diffDays = Math.round((new Date(keys[keys.length-1]) - new Date(keys[keys.length-2])) / 86400000);
        prevPeriodLabel = diffDays <= 8 ? 'the week before' : diffDays <= 35 ? 'the month before' : `the ${Math.round(diffDays/7)} weeks before`;
      }
    } catch(e) { prevS = null; }
  }

  // The month(s) of client targets the Clients card reads (OP3).
  try { await loadClientTargets(); } catch (e) { /* no target is a valid answer */ }

  // Clients through the door, for the switch in the filter bar. Fetched either way,
  // so flipping it never waits on the network twice.
  {
    const codes = sel.branch.includes('all') ? null : sel.branch;
    s.doorClients = await doorClientsFor(dateFrom, dateTo, codes);
    s.doorNew = await doorNewFor(dateFrom, dateTo, codes);
    s.doorRequest = await doorRequestFor(dateFrom, dateTo, codes);
    if (prevS && prevWin) { prevS.doorClients = await doorClientsFor(prevWin.from, prevWin.to, codes); prevS.doorNew = await doorNewFor(prevWin.from, prevWin.to, codes); prevS.doorRequest = await doorRequestFor(prevWin.from, prevWin.to, codes); }
  }

  destroyCharts();

  const dark = isDark();
  const donutBorder = dark ? '#383944' : '#fff';
  const donutColors = dark ? ['#FFD4D9','#C4B5FD','#99F6E4'] : ['#5C5557','#c0b0ad','#e8d5cc'];
  const ttStyle = { backgroundColor: dark?'#2D2E37':'#fff', titleColor:dark?'#FAF8F3':'#5C5557', bodyColor:dark?'rgba(250,248,243,.7)':'#9a8a87', borderColor:dark?'rgba(250,248,243,.1)':'#e8d5cc', borderWidth:1 };
  const gc = dark ? 'rgba(250,248,243,0.06)' : 'rgba(92,85,87,0.07)';
  const tc = dark ? 'rgba(250,248,243,0.45)' : '#9a8a87';
  const branchLabel = sel.branch.includes('all') ? allLabel() : sel.branch.map(b => BRANCH_INFO[b]?.name||b).join(', ');

  // Period label for section headers
  const _hasDateRangeSect = !!(dateFrom && dateTo);
  let _weekCountSect = 1;
  try {
    if (!_hasDateRangeSect) {
      const _wSet = new Set((allData||[]).filter(dd =>
  
        (sel.branch.includes('all') || sel.branch.includes(dd.branch))
      ).map(r => r.week_label));
      const _bCount = (sel.branch.includes('all') ? ACTIVE_BRANCHES : sel.branch).length || 1;
      _weekCountSect = Math.max(1, Math.round(_wSet.size / _bCount));
    } else {
      _weekCountSect = Math.max(1, Math.round((dateTo - dateFrom) / 86400000 / 7));
    }
  } catch(e) {}
  const sectionPeriodLabel = _weekCountSect === 1 ? '1 wk' : _weekCountSect === 4 ? '~4 wks' : `${_weekCountSect} wks`;

  // Revenue Run tab pre-computed values
  const rvHairSvc    = s.netTake - (s.beautySales||0) - (s.hairRetail||0);
  // Treatment is a ledger column: unknown (not 0%) on a Phorest-only window, as rvHBTxPct below.
  const rvHairTxPct  = s._phorestOnly ? null : rvHairSvc ? ((s.treatmentSales||0) / rvHairSvc * 100) : 0;
  const rvHairRetPct = rvHairSvc ? ((s.hairRetail||0) / rvHairSvc * 100) : 0;
  const rvBSvc       = s.beautySales||0;
  // Beauty: no per-dept treatment or retail split in uploaded data — rendered as static "—"
  // H+B tab: denominator is total service revenue (net take minus retail)
  const rvHBSvc      = s.netTake - (s.hairRetail||0);
  // Treatment AED is a ledger column; on a Phorest-only range (2025) it is unknown,
  // not zero, and null keeps the row off the benchmark list rather than scoring 0%.
  const rvHBTxPct    = s._phorestOnly ? null : (rvHBSvc ? ((s.treatmentSales||0) / rvHBSvc * 100) : 0);
  const rvHBRetPct   = rvHBSvc ? ((s.hairRetail||0) / rvHBSvc * 100) : 0;

  /* ══ THE PULSE DOCUMENT ═══════════════════════════════════════════
     Everything from here down writes the Organisation Pulse the way the approved
     v3 draft lays it out (`add ons/organisation-pulse-v3-sample.html`), on live
     figures instead of the draft's one fixed pull. The draft's own comments have
     been kept wherever they explain a decision — each of them was a bug first.
     Kate, 2026-08-14. */

  const aed0 = n => CUR() + ' ' + Math.round(n || 0).toLocaleString('en-GB');
  const num0 = n => Math.round(n || 0).toLocaleString('en-GB');
  const pct2 = n => (+(n || 0)).toFixed(2) + '%';
  const shareOf = (a, b) => b ? Math.round((a || 0) / b * 100) : 0;
  // Targets are round numbers. Printing the actual at two decimals is the point —
  // 1.62% and 1.94% are different facts — but "a 20.00% target" is just noise.
  const tidyTarget = txt => String(txt).replace(/\.00(?=%|$)/, '');
  // sc() has a fourth band, 'critical', that only the old KPI cards ever painted.
  // Nothing in this document distinguishes it from 'bad', so fold it here rather
  // than carry a colour class that resolves to nothing.
  const band = (v, t) => { const x = sc(v, t); return x === 'critical' ? 'bad' : (x || 'bad'); };

  // Department-scoped ratios: each divided by its OWN department's take, not the
  // combined total. s.treatmentPct / s.hairRetailPct carry different meanings
  // depending on which aggregation path produced this render, so they are
  // recomputed here, where the definition is unambiguous.
  const hairNetSalonTake     = (s.hairServicesIncl || 0) + (s.hairRetailOnly || 0);
  const beautyNetTakeDept    = (s.beautyServicesTotal || 0) + (s.beautyRetailOnly || 0);
  const hairTreatmentPctDept = s._phorestOnly ? null : ((s.hairServicesIncl || 0) ? ((s.treatmentSales || 0)   / s.hairServicesIncl  * 100) : 0);
  const hairRetailPctDept    = hairNetSalonTake  ? ((s.hairRetailOnly   || 0) / hairNetSalonTake  * 100) : 0;
  const beautyRetailPctDept  = beautyNetTakeDept ? ((s.beautyRetailOnly || 0) / beautyNetTakeDept * 100) : null;

  // Motor City has no beauty department, and neither did Fratelli. Their only
  // "beauty" rows in the ledger are the AA/BB/CC placeholder labels, which
  // LEDGER_NON_PERSON_NAMES already strips — so the department comes through with
  // zero clients and zero money. Printing that as "Beauty AED 0.00 against a AED
  // 200 goal" reads as a department failing badly rather than one that does not
  // exist, so every beauty figure is suppressed instead. Derived from the data,
  // not from a list of branch codes: the day Motor City opens a beauty room the
  // page follows it without an edit. Kate, 2026-08-14.
  const hasBeauty = (s.beautyTotalClients || 0) > 0;
  const noBeautyNote = 'no beauty team in this selection';
  // Kate, 1 Oct 2026: on the 1st, "This month" opened to "0 of 5 targets hit.
  // Treatment is the one that matters", worst NCR 0%, and "UAE Branches is hair
  // only", all scored off a day nothing had happened in yet. A window with no
  // clients and no money is empty, not failing, so nothing is scored or ranked.
  const noSales = !(s.totalClients > 0) && !(s.netTake > 0);

  // byBranch feeds the standing column chart AND the branch read in the
  // standfirst, so it is computed once, before anything renders.
  let byBranch = {};
  try { byBranch = aggByBranch(); } catch(e) { /* the column chart tolerates an empty object */ }
  // Kate, 1 Oct 2026: the column chart's "visits" per branch followed the Clients switch.
  // Kate, 8 Oct 2026: Branch Performance is Phorest's clients through the door, always: the
  // revenue is Phorest's, so the visits and the average bill beside it are too. Every
  // branch gets its door count whatever the switch says; the switch still rules the
  // Pulse's own Clients card and Comparison. Same cached window as s.doorClients, so this
  // is at most one fetch.
  {
    try {
      const m = await doorClientsByBranch(dateFrom, dateTo);
      Object.keys(byBranch).forEach(c => {
        const bs = byBranch[c] && byBranch[c].summary;
        if (bs && DOOR_BRANCHES.includes(c) && c in m) bs.doorClients = m[c];
      });
    } catch (e) { /* stays on handled */ }
  }

  // ── BOTH COMPUTATIONS (Kate, 8 Oct 2026) ─────────────────────────
  // Every figure that needs a client count carries both: the ledgers (per staff, the
  // basis the targets are written on) and Phorest. PH is Phorest's Staff Daily read per
  // side: visits per staff, requests (RQ), new clients and services, so a Phorest
  // average bill is that side's services over that side's Phorest visits. Phorest has no
  // salon or NCR split, so those stay ledger. null on a window with no Phorest rows.
  const PH = (window._fnRows && window._fnRows.phorest && window._fnRows.phorest.length)
    ? fnPhorestCounts(window._fnRows.phorest, null, window._fnRows.ledger) : null;
  const phVisits  = PH ? PH.hair.t + PH.beauty.t : null;
  const phAvg     = side => (PH && PH[side].t) ? PH[side].svc / PH[side].t : null;
  const phAvgTxt  = side => phAvg(side) == null ? 'n/a' : aed0(phAvg(side));

  // ── BENCHMARKS ───────────────────────────────────────────────────
  // The draft scored eight rows; this scores seven. Total Clients is deliberately
  // NOT one of them. It keeps its place in the headline three, with its target
  // printed as a note rather than raced against a bar. Kate, 2026-08-14. (Since
  // 1 Oct 2026 that target is the uploaded monthly figure, prorated to the window:
  // see getClientTarget.)
  // NCR is a count against a monthly unit target per branch (7 Oct 2026), not a % of
  // clients. `splitless`: the target is for hair and beauty together, so the two bars
  // carry no tick and neither is scored short on its own.
  const ncrCount  = ncrCountOf(s);
  const ncrTarget = (isGroupView() || isBahrainView()) ? null : ncrTargetFor(sel.branch, dateFrom, dateTo);
  const benchAll = [
    { name:'NCR',             sub: ncrTarget == null ? 'no target set' : `target ${ncrFmt(ncrTarget)}`,
      hair:s.hairNCR, beauty:s.beautyNCR, combined:ncrCount, target:ncrTarget, fmt:ncrFmt, splitless:true,
      ph: PH ? `Phorest has no NCR split. Requests (RQ): Hair ${num0(PH.hair.req)} · Beauty ${num0(PH.beauty.req)}` : '' },
    { name:'Rebooking %',     sub:`target ${TARGETS.rebookPct}%`,
      hair:s.hairRebookPct, beauty:s.beautyRebookPct, combined:s.rebookPct, target:TARGETS.rebookPct, fmt:pct2,
      ph: PH ? '<span id="phRebook">Phorest: loading the Staff Performance Tracker…</span>' : '' },
    // Treatment before Retail, always — Kate/Mette, 2026-09-21. Source order
    // matters even though hitRows/lowRows re-sort by attainment: Array#sort is
    // stable, so a tie between the two keeps this array's order, and the
    // strip's benchRows.length reads (unsorted) do too.
    { name:'Treatment %',     sub:`target ≥ ${TARGETS.treatmentPct}%`,
      hair:hairTreatmentPctDept, beauty:null, combined:rvHBTxPct, target:TARGETS.treatmentPct, fmt:pct2,
      beautyNote:'not tracked' },
    { name:'Retail %',        sub:`target ≥ ${TARGETS.retailPct}%`,
      hair:hairRetailPctDept, beauty:beautyRetailPctDept, combined:rvHBRetPct, target:TARGETS.retailPct, fmt:pct2 },
    { name:'Beauty Avg Bill', sub:`target ${CUR()} ${TARGETS.beautyAvgBill}`,
      hair:null, beauty:s.beautyAvgBill, combined:s.beautyAvgBill, target:TARGETS.beautyAvgBill, fmt:aed0,
      hairNote:'counted under Hair Avg Bill',
      },
    // Kate, 16 Oct 2026: a band, not a floor. 85 to 100 is on target, 60 to 84 amber, under 60 or over 100 red
    // (see utilBand). Hair and beauty teams only; the assistants on shift are a line of their own, never scored.
    { name:'Utilisation %',   sub:`target ${UTIL_BAND.target}% · red under ${UTIL_BAND.low} or over ${UTIL_BAND.high}`, isUtil:true,
      hair:s.hairUtilPct, beauty:s.beautyUtilPct, combined:s.utilPct,
      target:TARGETS.hairUtilPct, beautyTarget:TARGETS.beautyUtilPct, fmt:pct2,
      ph: s.assistantShifts ? `Assistants on shift: ${num0(s.assistantShifts)} shift${s.assistantShifts === 1 ? '' : 's'}, ${num0(s.assistantHours)} h on the rota. Not scored: Phorest books a whole shift against them.` : '' },
    { name:'Hair Avg Bill',   sub:`target ${CUR()} ${TARGETS.hairAvgBill}`,
      hair:s.hairAvgBill, beauty:null, combined:s.hairAvgBill, target:TARGETS.hairAvgBill, fmt:aed0,
      beautyNote:'counted under Beauty Avg Bill',
      },
  ]
  // No data, no card. Utilisation is null whenever the period has no matching
  // roster hours, and a null scored against 80% would print as a catastrophic
  // miss rather than as the absence it actually is. The same rule takes Beauty Avg
  // Bill off the list entirely at a branch with no beauty team.
  .map(r => hasBeauty ? r : ({
    ...r, beauty: null, beautyTarget: undefined,
    // Hair Avg Bill's note points at a Beauty Avg Bill row that is not on the
    // page in this case, so it is replaced rather than left dangling.
    beautyNote: r.name === 'Treatment %' ? r.beautyNote : noBeautyNote,
    combined: r.name === 'Beauty Avg Bill' ? null : r.combined,
  }));
  const benchRows = benchAll
  .filter(r => !noSales && Number.isFinite(r.combined) && r.target != null)   // no target (Bahrain avg bills): not scored
  .map(r => ({ ...r,
    // Utilisation is read against a band, so its "share of target" falls again past 100%: 104% booked scores 82, not 122.
    att: r.isUtil ? utilScore(r.combined) : (r.target ? r.combined / r.target : 0),
    // Kate, 1 Oct 2026 (Comet OP4): a row was "on target" off the combined figure
    // while one department sat under its own bar (Utilisation on the hair 80%
    // with beauty short of its own, say). Since the second pass the row counts as
    // a miss (see `met` below).
    short: r.splitless ? [] : [['Hair', r.hair, r.target], ['Beauty', r.beauty, Number.isFinite(r.beautyTarget) ? r.beautyTarget : r.target]]
      .filter(([, v, t]) => Number.isFinite(v) && Number.isFinite(t) && (r.isUtil ? utilBand(v) !== 'on' : v < t))
      .map(([d, v, t]) => ({ dept: d, v, t })) }))
  // Kate, 1 Oct 2026, OP4 second pass: a department under its own bar is a miss,
  // not a flagged hit. `met` is what "x of y hit" counts; `gap` is how far the row
  // really is (the shorter department's share of its bar, when that is lower than
  // the combined figure), and is what Below target and Fix first sort on. `att`
  // stays the combined figure for the chips that print it.
  .map(r => ({ ...r, met: r.isUtil ? (utilBand(r.combined) === 'on' && !r.short.length) : (r.att >= 1 && !r.short.length),
    gap: r.short.length ? Math.min(r.att, ...r.short.map(x => r.isUtil ? utilScore(x.v) : x.v / x.t)) : r.att }));
  // Kate, 30 Sep 2026: on Bahrain (and the Group) the strip keeps every benchmark,
  // greyed with the reason, instead of shrinking to the one or two that can be
  // scored: rebooking, NCR and treatment wait on Bahrain's ledger, the avg bills on
  // a BHD target. Not counted in "x of y", which stays what was actually scored.
  // Beauty Avg Bill still leaves a branch with no beauty team, as everywhere.
  const LEDGER_ONLY = new Set(['NCR', 'Rebooking %', 'Treatment %']);
  const unscored = (!noSales && (isBahrainView() || isGroupView()))
    ? benchAll.filter(r => !benchRows.some(b => b.name === r.name) && (hasBeauty || r.name !== 'Beauty Avg Bill'))
        .map(r => ({ ...r, why: Number.isFinite(r.combined) ? 'no target yet'
          : (s._phorestOnly && LEDGER_ONLY.has(r.name)) ? 'no ledger yet' : 'no data' }))
    : [];

  const hitRows = benchRows.filter(r => r.met).sort((a, b) => b.att - a.att);
  const lowRows = benchRows.filter(r => !r.met).sort((a, b) => a.gap - b.gap);
  // Treatment and Retail are the standing priority (Kate/Mette, 21 Sep 2026) —
  // whichever of the two is short wins the headline/"fix first" slot even when
  // another benchmark (NCR etc.) is mathematically further below target. The
  // true worst, if different, still gets named — just as a second line, not
  // the headline. Falls back to the plain worst-gap pick when neither is short.
  const priorityLow = lowRows.filter(r => r.name === 'Treatment %' || r.name === 'Retail %');
  const worst     = priorityLow[0] || lowRows[0] || null;
  const alsoWorst = (worst && lowRows[0] && worst !== lowRows[0]) ? lowRows[0] : null;

  const attRow = (r, rank) => {
    const vals = [r.hair, r.beauty, r.combined, r.target, r.beautyTarget].filter(Number.isFinite);
    const max  = (Math.max(...vals) * 1.15) || 1;
    const part = r.att >= 1 && r.short && r.short.length;   // hit overall, a department short (OP4)
    const st   = part ? 'warn' : (r.isUtil ? (utilBandClass(r.combined) || 'bad') : band(r.combined, r.target));
    const line = (lbl, val, color, tgt, tickLbl) => !Number.isFinite(val) ? '' : `
      <div class="bar-line">
        <span class="bar-lbl">${lbl}</span>
        <span class="bar-track">
          <span class="bar-fill" style="width:${Math.min(100, Math.max(1.5, val / max * 100)).toFixed(1)}%;background:${color}"></span>
          ${Number.isFinite(tgt) ? `<span class="bar-tick" style="left:${Math.min(98, tgt / max * 100).toFixed(1)}%"><b>${tickLbl}</b></span>` : ''}
        </span>
        <span class="bar-val tabular">${dn(r.fmt(val), 'bench', { name: r.name, dept: lbl === 'Hair' ? 'hair' : 'beauty' })}</span>
      </div>`;
    const note = txt => `<div class="bar-line"><span class="bar-lbl"></span><span class="bar-note">${txt}</span></div>`;
    const both = Number.isFinite(r.beautyTarget);
    return `
      <div class="att-row">
        <div class="att-top">
          <div class="att-id">
            <span class="att-rank ${st === 'good' ? 'st-good' : ''}">${rank}</span>
            <span class="att-name">${r.name}<small>${r.sub}</small></span>
          </div>
          <div class="att-side">
            <div class="att-big tabular ${st}">${dn(r.fmt(r.combined), 'bench', { name: r.name })}</div>
            <div class="att-chip chip-${st}">${r.isUtil
              ? `${utilBandNote(r.combined)}${part ? ` · ${r.short.map(x => `${x.dept} ${x.v > UTIL_BAND.high ? 'over' : 'off'}`).join(' and ')}` : ''}`
              : `${Math.round(r.att * 100)}% of target${part ? ` · ${r.short.map(x => x.dept).join(' and ')} short` : ''}`}</div>
          </div>
        </div>
        <div class="att-bars">
          ${Number.isFinite(r.hair)   ? line('Hair',   r.hair,   'var(--hair)',   r.splitless ? null : r.target, both ? 'H' : 'Target')
                                      : note('Hair · '   + (r.hairNote   || 'no data for this period'))}
          ${Number.isFinite(r.beauty) ? line('Beauty', r.beauty, 'var(--beauty)', r.splitless ? null : (both ? r.beautyTarget : r.target), both ? 'B' : 'Target')
                                      : note('Beauty · ' + (r.beautyNote || 'no data for this period'))}
        </div>
        ${r.ph ? `<div class="att-ph">${r.ph}</div>` : ''}
      </div>`;
  };

  // ── HERO: the cover ──────────────────────────────────────────────
  const phr = heroPeriodPhrasing();
  // Kate, 9 Oct 2026: "walang years". With 2025 and 2026 both pickable, 1 Jan – 31 Dec says nothing.
  // The year goes on the end, or on both ends when the window crosses a year.
  const rangeLabel = (dateFrom && dateTo)
    ? (dateFrom.getFullYear() === dateTo.getFullYear()
        ? `${shortD(dateFrom)} – ${shortD(dateTo)} ${dateTo.getFullYear()}`
        : `${shortD(dateFrom)} ${dateFrom.getFullYear()} – ${shortD(dateTo)} ${dateTo.getFullYear()}`)
    : 'this period';

  const headlineEl   = document.getElementById('pulseHeadline');
  const deckEl       = document.getElementById('pulseDeck');
  const standfirstEl = document.getElementById('pulseStandfirst');

  if (headlineEl) {
    // The draft's headline is a count plus the one name that matters. Both are
    // read off the same scored rows the Below-target list is built from, so the
    // sentence can never disagree with the card underneath it.
    headlineEl.innerHTML = noSales ? 'Nothing on the books <em>yet</em>.'
      : benchRows.length
      ? (worst
          ? `${hitRows.length} of ${benchRows.length} targets hit. <em>${escapeHtml(worst.name.replace(/\s*%$/, ''))}</em> is the one that matters.`
          : `All ${benchRows.length} targets hit. <em>Hold it</em> — that is the whole job now.`)
      : 'No scored targets for this selection.';
  }
  if (deckEl) deckEl.textContent = `Here's how ${phr.phrase} ${phr.verb} ${phr.scope}.`;

  // ── THE TARGET STRIP ───────────────────────────────────────
  // Kate, 2026-08-14: the headline claims "1 of 6 targets hit" and the six were
  // three screens down, behind a button. They are on the cover now — every scored
  // benchmark, named, one bar each, worst first so the strip reads in the same
  // order as the sentence above it.
  //
  // Same benchRows the headline and the Below-target list are built from, so the
  // three cannot disagree. The fuller version — hair and beauty split out per
  // benchmark — is still inside, under Below target and Working.
  const stripEl = document.getElementById('heroTargets');
  if (stripEl) {
    // One bar cut into as many segments as there are scored targets, lit for the
    // ones hit. The headline says "1 of 6"; this is that same 1 of 6 as a shape
    // you can read without counting. Hits first, so the lit run is unbroken —
    // a lit-gap-lit pattern reads as a sequence rather than a score.
    const strip = [...hitRows, ...lowRows, ...unscored];
    // One builder, two sizes: the cover carries the names under each segment, the
    // rail is 240px wide and carries the segments alone. Same rows, same order,
    // so the two can never show a different score.
    const segHtml = withLabels => { const tap = ' role="button" tabindex="0"'; return `
      <div class="ht-k">${hitRows.length} of ${benchRows.length} targets reached${(() => {
        const n = lowRows.filter(r => r.att >= 1).length;
        return n ? ` · ${n} missed on a department` : '';
      })()}</div>
      <div class="ht-seg">
        ${strip.map(r => {
          if (r.why) return `<span class="ht-cell na"${tap} title="${escapeHtml(r.name.replace(/\s*%$/, ''))}: ${r.why}">
            <span class="ht-bar"></span>
            ${withLabels ? `<span class="ht-lbl">${escapeHtml(r.name.replace(/\s*%$/, '').replace(/ Avg Bill$/, ' bill'))}<small>${r.why}</small></span>` : ''}
          </span>`;
          const pct = Math.round(r.att * 100);
          const part = r.att >= 1 && r.short && r.short.length;
          return `<span class="ht-cell${r.met ? ' on' : ''}${part ? ' part' : ''}"${tap}
            title="${escapeHtml(r.name.replace(/\s*%$/, ''))}: ${r.isUtil ? `${r.fmt(r.combined)} · ${utilBandNote(r.combined)} (85 to 100 is on target)` : `${r.fmt(r.combined)} of ${r.fmt(r.target)} · ${pct}%`}${part
              ? ' · ' + r.short.map(x => `${x.dept} ${r.fmt(x.v)}${r.isUtil ? '' : ` of ${r.fmt(x.t)}`}`).join(', ') : ''}">
            <span class="ht-bar"></span>
            ${withLabels ? `<span class="ht-lbl">${escapeHtml(r.name.replace(/\s*%$/, '').replace(/ Avg Bill$/, ' bill'))}</span>` : ''}
          </span>`;
        }).join('')}
      </div><div class="ht-read" aria-live="polite">Select a bar to see which target it is.</div>`; };

    // Kate, 2 Oct 2026: under 560px the names go and the figures were only in the
    // title tooltip, which a tap never shows. Each cover segment is a button now:
    // tap, hover or focus one and the line under the strip says which target it is.
    // The readout is hidden above 560px, where the names are on the page already.
    stripEl.innerHTML = !strip.length ? '' : segHtml(true);
    // The line under a strip says which target the bar is and how far it got; where a list stands behind the target, it links to it (the same list as the
    // figure in Below target). Both strips, the cover and the rail, do this on every screen size.
    const linkFor = i => { const r = strip[i]; return (r && !r.why && typeof dn === 'function') ? dn('See the list \u203a', 'bench', { name: r.name }) : ''; };   // looked up when a bar is picked: dn is declared further down this function
    const wire = host => {
      const pick = cell => {
        const read = host.querySelector('.ht-read');
        if (!cell || !read) return;
        host.querySelectorAll('.ht-cell.sel').forEach(c => c.classList.remove('sel'));
        cell.classList.add('sel');
        const i = [...host.querySelectorAll('.ht-cell')].indexOf(cell);
        const lk = linkFor(i);
        read.innerHTML = escapeHtml(cell.getAttribute('title')) + (lk ? ' <span class="ht-open">' + lk + '</span>' : '');
      };
      host.onclick = e => { if (e.target.closest('.ht-read')) return; pick(e.target.closest('.ht-cell')); };
      host.onmouseover = e => { if (e.target.closest('.ht-read')) return; pick(e.target.closest('.ht-cell')); };
      host.onfocusin = e => pick(e.target.closest('.ht-cell'));
      host.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { const c = e.target.closest('.ht-cell'); if (c) { e.preventDefault(); pick(c); } } };
    };
    wire(stripEl);

    const sideEl = document.getElementById('sideTargets');
    if (sideEl) { sideEl.innerHTML = !strip.length ? '' : segHtml(false); if (strip.length) wire(sideEl); }
  }

  if (standfirstEl && noSales) {
    // The way out is one click, so it is offered rather than taken: the chip row
    // still says This month, and an auto-switch would fight the saved period.
    const k = activePeriodKey();
    const alt = k === 'Last month' ? null : 'Last month';
    // Kate, 1 Oct 2026: the way out was a bare <a>, so it showed in browser-default
    // blue. It is a pill button on its own line now, in the page's own ink.
    standfirstEl.innerHTML = `No sales have come through for ${rangeLabel} yet, so there is nothing to score.` +
      (alt ? `<button type="button" class="sf-alt" onclick="document.querySelector('#periodChips .chip[data-v=&quot;${alt}&quot;]')?.click()">See ${alt.toLowerCase()} instead <span aria-hidden="true">→</span></button>` : '');
  } else if (standfirstEl) {
    const hairShare   = shareOf(hairNetSalonTake, s.netTake);
    const beautyShare = shareOf(beautyNetTakeDept, s.netTake);
    const beautyClientShare = shareOf(s.beautyTotalClients, s.totalClients);
    const parts = [];
    // "the group" is only true at All Branches; with one branch picked it reads as
    // a claim about the whole company off one branch's numbers.
    const whole = sel.branch.includes('all') ? 'the group' : branchLabel;
    parts.push(!hasBeauty
      // "Hair is carrying X: AED 297,130 of the AED 297,130, 100%" is the same
      // number twice and a share of itself. Nothing is being carried — it is the
      // only department there is.
      ? `${branchLabel} is hair only: ${aed0(s.netTake)} across ${num0(clientsOf(s))} clients${doorOn(s) ? ' through the door' : ''}.`
      : hairShare >= 60
        ? `Hair is carrying ${whole}: ${aed0(hairNetSalonTake)} of the ${aed0(s.netTake)}, ${hairShare}% of everything that came in.`
        : `Hair brought in ${aed0(hairNetSalonTake)} of the ${aed0(s.netTake)}, ${hairShare}% of the take.`);
    if (s.beautyTotalClients) {
      parts.push(`Beauty is ${beautyClientShare}% of the clients counted by staff and ${beautyShare}% of the money.`);
    }
    // Kate, 23 Oct 2026 (ALD2-01): "isn't in the same conversation as the rest" read as an
    // idiom to a second-language reader, and the headline named one number while this
    // sentence named another. It now says where to start, then the widest gap. Percent
    // figures read as whole numbers here; money keeps its own format.
    const plainFig = (r, v) => { const t = r.fmt(v); return /^-?[\d.]+%$/.test(t) ? Math.round(parseFloat(t)) + '%' : t; };
    if (worst) {
      parts.push(`Start with ${worst.name.replace(/\s*%$/, '')}: ${plainFig(worst, worst.combined)} against a ${tidyTarget(plainFig(worst, worst.target))} aim.`);
    }
    if (alsoWorst) {
      parts.push(`${alsoWorst.name.replace(/\s*%$/, '')} is the widest gap, ${plainFig(alsoWorst, alsoWorst.combined)} against ${tidyTarget(plainFig(alsoWorst, alsoWorst.target))}, and comes next.`);
    }
    standfirstEl.textContent = parts.join(' ');
  }

  // ── THE RECEIPT ──────────────────────────────────────────────────
  // Itemises the targets the headline counts. Only the ones that HIT are listed:
  // the ones below already appear in full, with their bars and their targets, in
  // the Below target card, so printing them twice made the receipt 500px tall and
  // left a dead 150px beside it in the hero. The summary row carries the worst of
  // them and links to the full list.
  // The Group's country split (see THREE below): worked out here, ahead of the
  // receipt, which prints it too.
  let country = null;
  if (isGroupView()) {
    const bs = BH_BRANCHES.map(c => { const d = (typeof aggByBranch === 'function') ? aggByBranch()[c] : null; return d && d.summary; }).filter(Boolean);
    const bNet = bs.reduce((n, x) => n + (x.netTake || 0), 0), bCli = bs.reduce((n, x) => n + (x.totalClients || 0), 0);
    country = { bNet, bCli, uNet: (s.netTake || 0) - bNet, uCli: (s.totalClients || 0) - bCli,
      bhd: n => 'BHD ' + Math.round(n / BHD_TO_AED).toLocaleString('en-GB') };
  }
  const receiptEl = document.getElementById('heroReceipt');
  if (receiptEl) {
    const rTRow = r =>
      `<div class="r-t ${r.met ? 'hit' : 'low'}"><span class="n">${r.name}</span>` +
      `<span class="v tabular">${r.isUtil ? Math.round(r.combined) : Math.round(r.att * 100)}%</span></div>`;
    const targetsBlock = benchRows.length ? `
      <div class="r-rule"></div>
      <div class="r-sec"><span>Targets</span><span>${hitRows.length} of ${benchRows.length} hit</span></div>
      ${hitRows.length ? hitRows.map(rTRow).join('') : '<div class="r-t low"><span class="n">None hit yet</span><span class="v">—</span></div>'}
      ${lowRows.length ? `
        <div class="r-gap"></div>
        <a class="r-more" href="#s-below" onclick="reveal()">
          <span>${lowRows.length} below target</span>
          <span>worst ${escapeHtml(lowRows[0].name.replace(/\s*%$/, ''))} ${Math.round(lowRows[0].gap * 100)}% ↓</span>
        </a>` : ''}` : '';

    receiptEl.innerHTML = `
      <div class="mark"><img src="assets/logo-ink-mint.png" alt="Tara Rose Salons"></div>
      <div class="r-word">Salons</div>
      <div class="r-sub">${escapeHtml(branchLabel)} · ${rangeLabel}</div>
      <div class="r-rule"></div>
      ${country ? `
      <div class="r-row"><span class="r-label">UAE net take</span><span class="r-val tabular">${num0(country.uNet)}</span></div>
      <div class="r-row"><span class="r-label">Bahrain net take</span><span class="r-val tabular">${num0(country.bNet)}</span></div>
      <div class="r-row"><span class="r-label" style="padding-left:10px;opacity:.75">in BHD</span><span class="r-val tabular" style="opacity:.75">${country.bhd(country.bNet).replace('BHD ', '')}</span></div>
      <div class="r-rule"></div>` : hasBeauty ? `
      <div class="r-row"><span class="r-label">Hair net take</span><span class="r-val tabular">${num0(hairNetSalonTake)}</span></div>
      <div class="r-row"><span class="r-label">Beauty net take</span><span class="r-val tabular">${num0(beautyNetTakeDept)}</span></div>
      <div class="r-rule"></div>` : ''}
      <div class="r-row"><span class="r-label">Net take</span><span class="r-val tabular">${num0(s.netTake)}</span></div>
      ${(s.hairRetail || 0) > 0 ? `<div class="r-row"><span class="r-label" style="padding-left:10px;opacity:.75">of which retail</span><span class="r-val tabular" style="opacity:.75">${num0(s.hairRetail)}</span></div>` : ''}
      <div class="r-row"><span class="r-label">Clients${doorOn(s) ? ' through the door' : ''}</span><span class="r-val tabular">${num0(clientsOf(s))}</span></div>
      ${doorOn(s) ? `<div class="r-row"><span class="r-label" style="padding-left:10px;opacity:.75">per staff, ledgers (hand-typed)</span><span class="r-val tabular" style="opacity:.75">${num0(s.totalClients)}</span></div>` : ''}
      <div class="r-row"><span class="r-label">Avg bill${doorOn(s) ? ' per staff' : ''}</span><span class="r-val tabular">${num0(s.avgBill)}</span></div>
      ${doorOn(s) ? `<div class="r-row"><span class="r-label" style="padding-left:10px;opacity:.75">per visit, through the door</span><span class="r-val tabular" style="opacity:.75">${num0(avgBillOf(s))}</span></div>` : ''}
      ${targetsBlock}
      <div class="r-rule"></div>
      <div class="r-foot">All money in ${CUR()}, takings before staff cost.</div>`;
  }

  // ── HEADLINE THREE ───────────────────────────────────────────────
  // Net take and Clients are scored against the previous period; the Clients
  // card prints its uploaded monthly target (getClientTarget) as a note. Avg bill has a real target on both sides, so it gets
  // the blended one and is scored properly.
  const noCompare = { status:'warn', txt:'No comparable previous period', verdict:'No comparison' };
  const trendOf = (curr, prev) => {
    if (prev == null || !prev || !curr) return noCompare;
    const d = (curr - prev) / prev * 100;
    // The 14 Aug guard capped this at ±100% because prevS was the second-newest
    // weekly_data UPLOAD snapshot, a window unrelated to the filter and often a
    // fraction of its size — that is where "up 1319% on prev month" came from.
    // prevS is now the matching window fetched the same way (see previousWindow),
    // so a big swing is a result, not a mismatch, and only an arithmetic blow-up
    // or a prior window that is plainly the wrong size is still suppressed.
    // Kate, 2026-09-04.
    if (!Number.isFinite(d) || Math.abs(d) > 500) return noCompare;
    if (d >=  2) return { status:'good', txt:`Up ${d.toFixed(1)}% on ${prevPeriodLabel}`, verdict:'Growing' };
    // Kate, 23 Oct 2026 (ALD2-02): a fall on the last period is a direction, not a miss of any aim, so it is
    // grey with a down arrow. Red stays for "below the aim" (the Avg bill card), one red with one meaning.
    if (d <= -2) return { status:'flat', txt:`Down ${Math.abs(d).toFixed(1)}% on ${prevPeriodLabel}`, verdict:`<span aria-hidden="true">↓</span> Down on ${prevPeriodLabel}` };
    return { status:'warn', txt:`Level with ${prevPeriodLabel}`, verdict:'Holding' };
  };
  const blendedAvgTarget = s.totalClients
    ? ((TARGETS.hairAvgBill * (s.hairTotalClients || 0)) + (TARGETS.beautyAvgBill * (s.beautyTotalClients || 0))) / s.totalClients
    : TARGETS.hairAvgBill;
  const hairAvgOk   = (s.hairAvgBill || 0) >= TARGETS.hairAvgBill;
  const beautyAvgOk = s.beautyAvgBill != null && s.beautyAvgBill >= TARGETS.beautyAvgBill;
  // OP4: the blended figure can clear its bar while one department misses its own.
  // Then the card says which, in amber, instead of a plain "On target".
  const avgShort = [!hairAvgOk && s.hairAvgBill != null ? 'Hair' : null,
                    hasBeauty && s.beautyAvgBill != null && !beautyAvgOk ? 'Beauty' : null].filter(Boolean);
  // Kate, 1 Oct 2026: on Through the door the avg bill is net take over fewer
  // clients, so it is read against the same bar scaled the same way (target x
  // handled / door). The verdict is then exactly the Handled one; only the
  // figures change with the switch.
  // Kate, 9 Oct 2026: the card now leads with the per staff figure, so it is read against the
  // per staff bar again (the door scaling of 1 Oct is gone with the door figure).
  const avgBand = TARGETS.hairAvgBill == null ? '' : band(s.avgBill || 0, blendedAvgTarget);
  // OP4 second pass (Kate, 1 Oct 2026): a department short is a miss, so red.
  const avgBillStatus = (avgBand === 'good' && avgShort.length) ? 'bad' : avgBand;
  const avgBillVerdict = TARGETS.hairAvgBill == null ? 'No target yet'
    : avgBand === 'good' ? (avgShort.length ? `${avgShort.join(' and ')} below target` : 'On target')
    : (hairAvgOk && s.beautyAvgBill != null && !beautyAvgOk) ? 'Beauty is dragging it'
    : avgBillStatus === 'warn' ? 'Nearly' : 'Below target';

  const netTrend    = trendOf(s.netTake,      prevS ? prevS.netTake      : null);
  // Kate, 9 Oct 2026: the Clients card leads with the per staff count, like Avg bill, because the
  // targets are written on it; through the door is the snippet underneath.
  const clientTrend = trendOf(s.totalClients, prevS ? prevS.totalClients : null);

  const splitBar = sp => `
    <div class="sp">
      <span class="sp-k">${sp.k}</span>
      <span class="sp-track"><i class="sp-fill" style="width:${Math.min(100, Math.max(3, sp.of ? sp.val / sp.of * 100 : 0)).toFixed(1)}%;background:${sp.color}"></i></span>
      <span class="sp-v tabular">${sp.txt}</span>
      <span class="sp-x tabular ${sp.cls || ''}">${sp.extra}</span>
    </div>`;

  // With no beauty team the splits are "Hair 100% / Beauty 0%" on every card,
  // which is three rows of nothing. The card keeps its figure and its verdict and
  // drops the split block entirely.
  const splitsOf = arr => hasBeauty ? arr : [];

  // Kate, 27 Oct 2026: every figure opens the rows behind it (drill.js, pulse-drill.js). dn() is the figure as a clickable span, or the plain
  // text when this window has nothing behind it (the Pulse is on the weekly totals, or the piece has no rows).
  const pdCtx = (typeof PD !== 'undefined' && typeof TRSD !== 'undefined' && !(typeof TRS_LEVEL !== 'undefined' && TRS_LEVEL === 2))   // Kate, 28 Oct 2026: Level 2 sees the Pulse's figures plain; the lists behind them hold client rows (Level 3 and above)
    ? PD.snap(s, { net: s.netTake, hairNet: hairNetSalonTake, beautyNet: beautyNetTakeDept, hairSvc: s.hairServicesIncl, beautySvc: s.beautyServicesTotal }, `${branchLabel}, ${rangeLabel}`, rangeLabel) : null;
  window._pdCtx = pdCtx;   // the More measures tiles are drawn later, by renderOrgPulseMore, and read it
  const dn =(html, kind, o) => (pdCtx && kind) ? TRSD.num(html, PD.spec(kind, pdCtx, o)) : html;
  const THREE = [
    { k:'Net take', def:'Services + treatments + retail, hair and beauty, before staff cost.',
      // Audit 18 Oct 2026 (P2-12): the Pulse adds up credited staff rows; Financial Totals reads Phorest's own Sales block.
      tip: 'Added up from the staff rows in the ledgers, so it leaves out any service Phorest took that no staff row was credited with, and it counts a course when it is performed. Financial Totals reads Phorest’s own Sales block, which counts a course when it is sold, so the two can differ by a small amount.',
      v: dn(aed0(s.netTake), 'net'), status: netTrend.status, t: netTrend.txt, verdict: netTrend.verdict,
      splits: splitsOf([
        { k:'Hair',   val:hairNetSalonTake,  of:s.netTake, txt:dn(aed0(hairNetSalonTake), 'net', { dept:'hair' }),  extra:`${shareOf(hairNetSalonTake, s.netTake)}%`,  color:'var(--hair)' },
        { k:'Beauty', val:beautyNetTakeDept, of:s.netTake, txt:dn(aed0(beautyNetTakeDept), 'net', { dept:'beauty' }), extra:`${shareOf(beautyNetTakeDept, s.netTake)}%`, color:'var(--beauty)' },
      ]) },
    { k:'Clients', def: doorOn(s) ? 'Clients counted by staff (ledgers). Each client once a day, through the door, is below.' : 'Per staff, from the ledgers.',
      tip: doorOn(s)
        ? `Two counts, because a client can be counted two ways. THROUGH THE DOOR: each client once a day, however many staff she saw (Phorest Sales Transactions); a deposit, a balance payment or a voucher bought on its own is not a visit. PER STAFF, LEDGERS: what reception types into the ledger for each staff member (${num0(s.totalClients)}), so a client seen by two staff counts twice; the targets are written on it. The Hair and Beauty split is per staff.`
        : CLIENT_BASIS === 'door'
          ? 'Handled, not through the door: Phorest’s Sales Transactions have no count for this selection (Bahrain is not in them), so this is each staff member’s clients from the ledgers.'
          : 'Handled: each staff member counts the clients she served (ledgers), hair and beauty.',
      v: dn(num0(s.totalClients), 'clients'), status: clientTrend.status,
      pill: doorOn(s) ? 'Per staff' : null,
      sub: (doorOn(s) ? [['Per visit, through the door', dn(num0(clientsOf(s)), 'door')]] : []),
      // ALD2-02: when no aim is uploaded the line says what the card is read against instead.
      t: getClientTarget(sel.branch).replace(/^No client target uploaded for (?!any of|\d+ of)([A-Za-z0-9, ]+)$/,
        (m, months) => `No client aim set for ${months}, so this is read against ${prevPeriodLabel} only.`), verdict: clientTrend.verdict,
      splits: splitsOf([
        { k:'Hair',   val:s.hairTotalClients,   of:s.totalClients, txt:dn(`${num0(s.hairTotalClients)} by staff`, 'clients', { dept:'hair' }),   extra:`${shareOf(s.hairTotalClients, s.totalClients)}%`,   color:'var(--hair)' },
        { k:'Beauty', val:s.beautyTotalClients, of:s.totalClients, txt:dn(`${num0(s.beautyTotalClients)} by staff`, 'clients', { dept:'beauty' }), extra:`${shareOf(s.beautyTotalClients, s.totalClients)}%`, color:'var(--beauty)' },
      ]) },
    { k:'Avg bill', def: doorOn(s) ? 'Net take per client counted by staff (ledgers). Per visit, through the door, is below.' : 'Net take per client.',
      tip: doorOn(s) ? 'Net take divided by the clients staff counted in the ledgers, which is what the targets are set against. The per visit line divides by clients through the door instead: what one visit is worth. Hair and Beauty are that side’s services over that side’s clients, per staff.' : 'Net take divided by clients: what one visit is worth.',
      // Kate, 9 Oct 2026: per staff leads ("baliktad ka"), because the targets are per staff;
      // per visit, through the door, is the snippet underneath.
      v: dn(aed0(s.avgBill), 'avg'), status: avgBillStatus,
      pill: doorOn(s) ? 'Per staff' : null,
      sub: (doorOn(s) ? [[`Per visit, through the door (${num0(s.doorClients)})`, dn(aed0(avgBillOf(s)), 'door', { perVisit:true })]] : []),
      t: TARGETS.hairAvgBill == null ? 'No avg-bill target set for this branch yet'
        : `Hair target ${TARGETS.hairAvgBill} · Beauty target ${TARGETS.beautyAvgBill}`, verdict: avgBillVerdict,
      splits: splitsOf([
        { k:'Hair', val:s.hairAvgBill, of:Math.max(s.hairAvgBill || 0, s.beautyAvgBill || 0, TARGETS.hairAvgBill || 0),
          txt:dn(aed0(s.hairAvgBill), 'avg', { dept:'hair' }),
          extra: TARGETS.hairAvgBill == null ? '' : `${(s.hairAvgBill || 0) >= TARGETS.hairAvgBill ? '+' : '−'}${Math.abs(Math.round(((s.hairAvgBill || 0) / TARGETS.hairAvgBill - 1) * 100))}%`,
          cls: TARGETS.hairAvgBill == null ? '' : hairAvgOk ? 'good' : 'bad', color:'var(--hair)' },
        s.beautyAvgBill == null
          ? { k:'Beauty', val:0, of:1, txt:'—', extra:'no data', color:'var(--beauty)' }
          : { k:'Beauty', val:s.beautyAvgBill, of:Math.max(s.hairAvgBill || 0, s.beautyAvgBill || 0, TARGETS.hairAvgBill || 0),
              txt:dn(aed0(s.beautyAvgBill), 'avg', { dept:'beauty' }),
              extra: TARGETS.beautyAvgBill == null ? '' : `${beautyAvgOk ? '+' : '−'}${Math.abs(Math.round((s.beautyAvgBill / TARGETS.beautyAvgBill - 1) * 100))}%`,
              cls: TARGETS.beautyAvgBill == null ? '' : beautyAvgOk ? 'good' : 'bad', color:'var(--beauty)' },
      ]) },
  ];

  // The Group splits by country instead of by department (Kate, 30 Sep 2026: "UAE |
  // BAH, para kita ang distinction"). One total in AED, then the UAE and Bahrain
  // under it, Bahrain also in its own BHD so the converted figure never hides it.
  // Bahrain's share comes off aggByBranch (already in AED on the Group); the UAE
  // is the rest, which keeps Fratelli's old rows in it where a window has them.
  if (country) {
    const { uNet, bNet, uCli, bCli, bhd } = country;
    const UAEC = 'var(--good)', BAHC = BRANCH_INFO.BAH.colorLight;
    THREE[0].splits = [
      { k:'UAE',     val:uNet, of:s.netTake, txt:aed0(uNet), extra:`${shareOf(uNet, s.netTake)}%`, color:UAEC },
      { k:'Bahrain', val:bNet, of:s.netTake, txt:aed0(bNet), extra:`${bhd(bNet)} · ${shareOf(bNet, s.netTake)}%`, color:BAHC },
    ];
    THREE[1].splits = [
      { k:'UAE',     val:uCli, of:s.totalClients, txt:`${num0(uCli)} clients`, extra:`${shareOf(uCli, s.totalClients)}%`, color:UAEC },
      { k:'Bahrain', val:bCli, of:s.totalClients, txt:`${num0(bCli)} clients`, extra:`${shareOf(bCli, s.totalClients)}%`, color:BAHC },
    ];
    const uAvg = uCli ? uNet / uCli : 0, bAvg = bCli ? bNet / bCli : 0;
    THREE[2].splits = [
      { k:'UAE',     val:uAvg, of:Math.max(uAvg, bAvg), txt:aed0(uAvg), extra:'', color:UAEC },
      { k:'Bahrain', val:bAvg, of:Math.max(uAvg, bAvg), txt:aed0(bAvg), extra:bhd(bAvg), color:BAHC },
    ];
  }

  // ── THE READ: hair vs beauty, in words ───────────────────────────
  // The prose is the templated glance copy, which pulse-narrative.js overwrites
  // in place once the model's version comes back AND every figure in it checks
  // out. The headings are derived here so they can never contradict the figures
  // in the stat chips beside them.
  const glance = computeAtAGlanceExplanation(s, rvHairSvc, rvHairTxPct);
  const hairShareOfTake = shareOf(hairNetSalonTake, s.netTake);
  const hairHeading = hairShareOfTake >= 60
    ? (hairAvgOk ? 'Doing the lifting, and doing it above target.' : 'Doing the lifting, but not at the bill it should be.')
    : 'Carrying its share of the take.';
  const beautyHeading = hasBeauty
    ? `${shareOf(s.beautyTotalClients, s.totalClients)}% of the clients counted by staff, ${shareOf(beautyNetTakeDept, s.netTake)}% of the money.`
    : 'No beauty team here.';
  // The templated glance copy reads every beauty figure as a miss against target,
  // so at a hair-only branch it says beauty is "lagging at 0.00%" — which is a
  // sentence about a department that does not exist. Say that instead.
  const beautyBody = hasBeauty ? glance.beauty
    : `${escapeHtml(branchLabel)} runs hair only, so there are no beauty figures to read. Pick a branch with a beauty room, or All Branches, to see them.`;
  const statChip = (v, label) => `<span class="stat"><b>${v}</b> ${label}</span>`;

  // ── WINS ─────────────────────────────────────────────────────────
  const winnersFor = (staff, revKey, dept) => {
    const pool = (staff || []).filter(st => st.name && st.name !== 'ASSISTANTS' && (st.total || 0) > 0);
    if (!pool.length) return [];
    // A one-visit stylist can post a huge average bill and take the card off a
    // single client, so avg bill has a floor. If nobody clears it the whole pool
    // is used rather than dropping the card, and the visit count prints either
    // way, which is what makes the thin ones obvious.
    const best = (key, minVisits) => {
      const eligible = minVisits ? pool.filter(p => (p.total || 0) >= minVisits) : [];
      return (eligible.length ? eligible : pool).reduce((a, b) => ((b[key] || 0) > (a[key] || 0) ? b : a));
    };
    const tBill = best(revKey), tAvg = best('avgBill', 10), tReq = best('req'), tNew = best('newC');
    // Kate, 27 Oct 2026: each figure on a card opens that person's days (her net take, clients, requests and new clients day by day).
    const pw = (html, p, what) => dept ? dn(html, 'person', { name: p.name, dept, what, card: { net: p.netSalonTake, total: p.total, req: p.req, newC: p.newC } }) : html;
    return [
      { k:'Top biller',       p:tBill, n:tBill[revKey] || 0,  v:`<b>${pw(aed0(tBill[revKey] || 0), tBill, 'Top biller')}</b> net take · ${pw(num0(tBill.total) + ' clients', tBill, 'Top biller')}` },
      { k:'Highest avg bill', p:tAvg,  n:tAvg.avgBill  || 0,  v:`<b>${pw(aed0(tAvg.avgBill || 0), tAvg, 'Highest avg bill')}</b> avg · ${pw(num0(tAvg.total) + ' clients', tAvg, 'Highest avg bill')}` },
      // Kate, 1 Oct 2026: `req` is returning clients who asked for her by name, not
      // the tables' NCR column (new clients who did), so the card says which it is.
      { k:'Requested by regulars', p:tReq, n:tReq.req || 0, v:`<b>${pw(num0(tReq.req || 0) + ' requests', tReq, 'Requested by regulars')}</b> of ${pw(num0(tReq.total) + ' clients', tReq, 'Requested by regulars')}` },
      { k:'Most new clients', p:tNew,  n:tNew.newC     || 0,  v:`<b>${pw(num0(tNew.newC || 0) + ' new', tNew, 'Most new clients')}</b> of ${pw(num0(tNew.total) + ' clients', tNew, 'Most new clients')}` },
    ].filter(w => w.n > 0);   // no data, no card
  };

  const winCard = w => {
    const prof = (typeof staffProfile === 'function') ? staffProfile(w.p.name) : null;
    const nm = escapeHtml(w.p.name);
    // The soft-square block with the head breaking out over its top edge is baked
    // into the PNG, so no border-radius, background or border here — any of the
    // three clips the overhang and the card falls back to a plain circle.
    const av = (prof && prof.photo)
      ? `<img class="av" src="assets/staff/${encodeURIComponent(prof.photo)}" alt="" loading="lazy" decoding="async" onerror="this.style.display='none'">`
      // Leavers have no cutout, only the card crop (photoFull). Kate, 9 Oct 2026:
      // a stylist who has resigned still shows her face on the Wins she won.
      : (prof && prof.photoFull)
      ? `<img class="av av-full" src="${encodeURI(prof.photoFull)}" alt="" loading="lazy" decoding="async" onerror="this.style.display='none'">`
      : `<div class="av-ph" title="Portrait to come"><b>${escapeHtml(initials(w.p.name))}</b></div>`;
    const name = (prof && prof.ig)
      ? `<a href="https://instagram.com/${encodeURIComponent(prof.ig)}" target="_blank" rel="noopener noreferrer" title="@${escapeHtml(prof.ig)} on Instagram">${nm}</a>`
      : nm;
    // Outside the Instagram link, same convention as the stylist cards' sc-last. No profile: the rest of her Phorest name.
    const phFull = !prof ? PHOREST_FULL_NAMES[staffMapKey(w.p.name)] : null;
    // No card, no profile (2022 and 2023 winners like Maricel, Dina, Paul): the surname map still knows her.
    const mapLast = (typeof staffSurname === 'function') ? staffSurname(w.p.name) : null;
    const surname = prof && prof.last ? ` <span class="win-last">${escapeHtml(prof.last)}</span>`
      : mapLast ? ` <span class="win-last">${escapeHtml(mapLast)}</span>`
      : (phFull && phFull.indexOf(' ') > 0 ? ` <span class="win-last">${escapeHtml(titleCaseName(phFull.slice(phFull.indexOf(' ') + 1)))}</span>` : '');
    // The branch comes from the profile or not at all. Falling back to the current
    // filter label printed "All Branches" under every beauty therapist, which reads
    // as a claim that they work at all four. No profile, no tag.
    // A closed branch picked on its own (Marasy 2022): every figure on the card was earned there, whatever branch she works at today.
    const soloClosed = (typeof sel !== 'undefined' && sel.branch.length === 1 && CLOSED_BRANCHES[sel.branch[0]]) ? sel.branch[0] : null;
    const tag = soloClosed ? BRANCH_INFO[soloClosed].name
      : (prof && prof.branch)
      ? [prof.branch, ...(prof.alsoAt || [])]
          .map(c => BRANCH_INFO[c] ? BRANCH_INFO[c].name : c).join(' · ') : null;
    return `
      <div class="win">
        ${av}
        <div style="min-width:0">
          <div class="win-k">${w.k}</div>
          <div class="win-name">${name}${surname}</div>
          <div class="win-v tabular">${w.v}</div>
          ${tag ? `<span class="tagb">${escapeHtml(tag)}</span>` : ''}
        </div>
      </div>`;
  };
  // Kate, 1 Oct 2026 (Comet OP5): Top biller read services only (hairSalesNet /
  // beautySales) while every staff table ranks and prints Net take, retail in, so
  // the card's figure never matched the table row beside it (Kate Siryk, Sept:
  // 92,199 on the card, 95,226 in the table). Both read Net take now.
  const winsHair   = winnersFor(d.hairStaff,   'netSalonTake', 'hair').map(winCard).join('');
  const winsBeauty = winnersFor(d.beautyStaff, 'netSalonTake', 'beauty').map(winCard).join('');
  // Shoutouts for the Loading lines (loading-facts.js), from the Wins above and the top three of the Podium for the same window, by name and
  // no numbers (Kate, 18 Oct 2026: "just base it on their stats... may wins tayo sa org pulse, meron din tayong rankings sa podium race").
  // Built here, in the signed-in page, and kept in memory: nothing with a name is in a file that is served to anyone. Only for the windows
  // that read naturally ("this month", "last month", "this year"); any other window leaves the old ones in place.
  try {
    const when = { 'this month so far': 'this month', 'the past month and this month so far': 'this month', 'last month': 'last month', 'the year so far': 'this year' }[computeHeroPeriodPhrase(dateFrom, dateTo)];
    if (when && typeof window.trsSetShoutouts === 'function') {
      const lines = [];
      const nameOf = p => { const prof = typeof staffProfile === 'function' ? staffProfile(p.name) : null; const last = (prof && prof.last) || (typeof staffSurname === 'function' ? staffSurname(p.name) : '') || ''; return (titleCaseName(p.name) + (last ? ' ' + last : '')).trim(); };
      const cat = { 'Top biller': 'top biller', 'Highest avg bill': 'highest average bill', 'Requested by regulars': 'most requested by regulars', 'Most new clients': 'most new clients' };
      const team = (staff, label) => {
        winnersFor(staff, 'netSalonTake').forEach(w => { if (cat[w.k]) lines.push(`Shoutout to ${nameOf(w.p)}, ${cat[w.k]} in ${label} ${when}.`); });
        const top = (staff || []).filter(st => st.name && st.name !== 'ASSISTANTS' && (st.total || 0) > 0).sort((a, b) => (b.netSalonTake || 0) - (a.netSalonTake || 0)).slice(0, 3);
        if (top.length === 3) lines.push(`Leading the ${label} podium ${when}: ${top.map(p => titleCaseName(p.name)).join(', ')}.`);
      };
      team(d.hairStaff, 'hair');
      if (hasBeauty) team(d.beautyStaff, 'beauty');
      if (lines.length) window.trsSetShoutouts(lines);
    }
  } catch (e) { /* the Loading lines stay as they were */ }

  // ── CLIENT FUNNEL ────────────────────────────────────────────────
  // Kate, 8 Oct 2026: Ledger | Phorest switch (fnBuildBody and friends, above). Ledger is
  // the branch ledger's own columns, nothing mixed in; Phorest is Phorest's visits,
  // requests, rebooked and new clients. Each side is scaled against its OWN total: hair
  // turns over roughly ten times beauty's volume and a shared scale would flatten beauty.
  const fnRows = window._fnRows || null;
  window._fn = {
    hasBeauty,
    ledger: fnRows ? fnLedgerCounts(fnRows.ledger) : fnLedgerFromSummary(s),
    phorest: (fnRows && fnRows.phorest && fnRows.phorest.length) ? fnPhorestCounts(fnRows.phorest, null, fnRows.ledger) : null,
    rebook: null,       // Staff Performance Tracker rows, fetched the first time Phorest is shown
    src: FN_SRC,
  };
  {
    const F = window._fn;
    // A window the ledger has nothing for (Bahrain) reads Phorest, the only source there is.
    if (F.phorest && !(F.ledger.hair.t + F.ledger.beauty.t)) F.src = 'phorest';
    if (!F.phorest) F.src = 'ledger';
  }
  window._fn.pd = pdCtx;   // the lists behind the funnel's numbers read the Pulse's rows through it (pulse-drill.js)
  const fnParts = fnBuildBody(window._fn, window._fn.src);
  const fnSwitchHtml = window._fn.phorest ? fnSwitch(window._fn.src) : '';
  if (window._fn.src === 'phorest' && window._fn.phorest) setTimeout(() => fnLoadRebook(window._fn).then(fnPaint), 0);

  // ── BRANCH PERFORMANCE, standing columns ─────────────────────────
  // Replaces the Chart.js bar chart that used to live here: the same four
  // figures, drawn in the page's own type, with no canvas to destroy and rebuild
  // on every theme flip. The chosen branch keeps its colour and the rest step
  // back, so the branch chips genuinely drive this card.
  const brCols = ACTIVE_BRANCHES.map(code => {
    const bs = byBranch[code] && byBranch[code].summary;
    if (!bs || !(bs.netTake > 0)) return null;
    return { code, name: BRANCH_INFO[code].name, rev: bs.netTake, visits: bs.totalClients || 0, bs,
             color: dark ? BRANCH_INFO[code].color : BRANCH_INFO[code].colorLight };
  }).filter(Boolean).sort((a, b) => b.rev - a.rev);
  // Door counts only when every column has one (Bahrain has none, so a window that takes
  // it in falls back to handled for all of them): four branches side by side on two
  // different counts would rank them on the source, not on the floor.
  const brDoor = brCols.length > 0 && brCols.every(b => b.bs.doorClients != null);
  if (brDoor) brCols.forEach(b => { b.visits = b.bs.doorClients; });
  const brVisitWord = brDoor ? 'visits through the door' : 'visits';
  const brTotal = brCols.reduce((a, b) => a + b.rev, 0);
  const brAvg   = brCols.length ? brTotal / brCols.length : 0;
  const brMax   = brCols.length ? Math.max(...brCols.map(b => b.rev)) * 1.16 : 1;
  const brDim   = b => !sel.branch.includes('all') && !sel.branch.includes(b.code);
  // What the XLSX and CSV buttons write (pulse-export.js, Kate 10 Nov 2026): the page as it was just worked out.
  window._pulseExport = { s, prevS, prevLabel: prevS ? prevPeriodLabel : '', rangeLabel, branchLabel, hasBeauty, brCols, brDoor, fn: window._fn,
    bench: benchRows.map(r => Object.assign({}, r, { fmt: undefined })).concat(unscored),
    fromIso: (dateFrom && dateTo) ? dateToIso(dateFrom) : '', toIso: (dateFrom && dateTo) ? dateToIso(dateTo) : '' };
  // Kate, 27 Oct 2026: a branch's figures open that branch's own staff list, or its door clients (pulse-drill.js branchCtx), whatever the Branch filter says.
  const dnb = (html, b, kind, o) => { const c = pdCtx ? PD.branchCtx(pdCtx, b.code, b.bs) : null; return c ? TRSD.num(html, PD.spec(kind, c, o)) : html; };
  const colsPlot = brCols.length ? `
    <div class="avgline" style="bottom:${(brAvg / brMax * 100).toFixed(1)}%"><b>Group avg ${aed0(brAvg)}</b></div>
    ${brCols.map(b => `
      <div class="col${brDim(b) ? ' dim' : ''}">
        <span class="cv tabular">${dnb(num0(b.rev / 1000) + 'k', b, 'net')}</span>
        <span class="cbar" style="height:${(b.rev / brMax * 100).toFixed(1)}%;background:${b.color}"></span>
      </div>`).join('')}` : '';
  const colsX = brCols.map(b => `
    <div class="${brDim(b) ? 'dim' : ''}">
      <div class="cx-k">${escapeHtml(b.code)}</div>
      <div class="cx-s">${dnb(num0(b.visits), b, brDoor ? 'door' : 'clients')} ${brDoor ? 'door visits' : 'visits'}<br>${b.visits ? dnb(aed0(b.rev / b.visits), b, brDoor ? 'door' : 'avg', brDoor ? { perVisit: true } : undefined) : '—'} avg</div>
    </div>`).join('');
  // This card deliberately keeps ALL four branches even when one is picked — the
  // point of it is where that branch sits against the others. So the footnote is
  // chosen by the SELECTION, not by how many columns are drawn: pick one branch
  // and it reads that branch against the group, instead of repeating the group
  // read you were already looking at.
  const onlyPicked = (!sel.branch.includes('all') && sel.branch.length === 1)
    ? brCols.find(b => b.code === sel.branch[0]) : null;
  const branchFoot = !brCols.length
    ? 'No per-branch figures for this selection.'
    : onlyPicked
      ? `${onlyPicked.name}: ${aed0(onlyPicked.rev)} across ${num0(onlyPicked.visits)} ${brVisitWord}, ${onlyPicked.visits ? aed0(onlyPicked.rev / onlyPicked.visits) : '—'} a visit. That is ${shareOf(onlyPicked.rev, brTotal)}% of the ${brCols.length}-branch total and ${onlyPicked.rev >= brAvg ? 'above' : 'below'} the group average of ${aed0(brAvg)}.`
      : `Total ${aed0(brTotal)} across ${brCols.length} branches. ${brCols[0].name} is the biggest at ${shareOf(brCols[0].rev, brTotal)}% of it; ${brCols.filter(b => b.rev < brAvg).length} sit below the group average of ${aed0(brAvg)}.`;

  // ── DO THIS ──────────────────────────────────────────────────────
  // The single worst-attaining benchmark, named, with the deadline set to the
  // next Monday. One action, one owner, one deadline — no buffet.
  const nextMonday = (() => {
    const dte = new Date(); dte.setHours(0, 0, 0, 0);
    dte.setDate(dte.getDate() + ((8 - dte.getDay()) % 7 || 7));
    return `${MON_LONG[dte.getMonth()].slice(0, 3)} ${dte.getDate()}`;
  })();
  // Once the period on screen has ended (last month, a past year) there is nothing left to do about it,
  // so the card reads as what could have been done, with no deadline and no tick box (Kate, 9 Oct 2026).
  const periodOver = !!(dateTo && dateToIso(dateTo) < dateToIso(new Date()));
  const actTitle = periodOver ? 'What could have been done' : 'Do this';
  const actNav = document.querySelector('a[href="#s-action"]');
  if (actNav) actNav.textContent = actTitle;
  const actItem = (text, key) => periodOver
    ? `<ul class="act-list"><li class="act-item act-past"><span class="act-dot" aria-hidden="true">•</span><span><b>${text}</b><small>Owner Kate</small></span></li></ul>`
    : `<ul class="act-list"><li><label class="act-item"><input type="checkbox" data-k="${escapeHtml(key)}" onchange="actToggle(this)"${actDone(key) ? ' checked' : ''}><span><b>${text}</b><small>Kate · by Monday ${nextMonday}</small></span></label></li></ul>`;
  const worstName = worst ? escapeHtml(worst.name.replace(/\s*%$/, '')) : '';
  // Kate, 27 Oct 2026: the figures in the action line open the same staff list as the benchmark they are about.
  const wd = (v, dept) => worst ? dn(worst.fmt(v), 'bench', { name: worst.name, dept }) : '';
  const actionHtml = worst ? `
    <div class="action">
      <div class="tag">✦ ${periodOver ? 'Should have been fixed first' : 'Fix first'}</div>
      <h2>${worstName} at ${wd(worst.combined)}. ${
        alsoWorst
          ? `${escapeHtml(alsoWorst.name.replace(/\s*%$/, ''))} is the wider gap, but Treatment and Retail are the standing priority.`
          : lowRows.length > 1 ? 'Every other gap is small next to this one.' : 'It is the only gap left.'
      }</h2>
      <p class="why">Target ${tidyTarget(worst.fmt(worst.target))}${worst.isUtil ? ', and over 100% turns clients away' : ''}. ${worst.isUtil
        ? `${wd(worst.combined)}: ${utilBandNote(worst.combined).toLowerCase()}`
        : worst.att >= 1 && worst.short.length
        ? `${wd(worst.combined)} clears it combined, but ${worst.short.map(x => `${x.dept.toLowerCase()} is ${wd(x.v, x.dept.toLowerCase())} against ${worst.fmt(x.t)}`).join(' and ')}`
        : `${wd(worst.combined)} is ${Math.round(worst.att * 100)}% of the way there`}${Number.isFinite(worst.hair) && Number.isFinite(worst.beauty) ? `; hair ${wd(worst.hair, 'hair')}, beauty ${wd(worst.beauty, 'beauty')}` : ''}.</p>
      ${actItem(periodOver ? `Audit how ${worstName} was captured and coached at reception` : `Audit how ${worstName} is captured and coached at reception`, 'fix-' + worstName.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + nextMonday.replace(/\s+/g, ''))}
    </div>` : `
    <div class="action">
      <div class="tag">✦ ${periodOver ? 'What held' : 'Hold the line'}</div>
      <h2>${periodOver ? 'Every scored target was hit. The job was keeping it there.' : 'Every scored target is being hit. The job is keeping it there.'}</h2>
      ${actItem(periodOver ? 'Write down what changed, so it can be repeated' : 'Write down what changed, before it is forgotten', 'hold-' + nextMonday.replace(/\s+/g, ''))}
    </div>`;

  main.innerHTML = `
<div class="rex-row"><span class="rex-bar" role="group" aria-label="Download this report">
  <button type="button" class="sc-btn rex-btn" title="Download the Pulse as an Excel file" onclick="pulseExport('xlsx',this)">XLSX</button>
  <button type="button" class="sc-btn rex-btn" title="Download the Pulse as a CSV file" onclick="pulseExport('csv',this)">CSV</button></span></div>
<!-- ══ HEADLINE THREE ══ -->
<div class="eyebrow" id="s-three"><span class="bar"></span>The headline three</div>
<div class="three">
  ${THREE.map(m => `
    <div class="metric st-${m.status}">
      <div class="m-k">${m.k}${m.pill ? `<span class="m-pill">${m.pill}</span>` : ''}${m.tip ? ihTip('', m.tip) : ''}</div>
      <div class="m-def">${m.def}</div>
      <div class="m-v tabular ${m.status === 'good' ? 'good' : m.status === 'warn' ? 'warn' : m.status === 'flat' ? '' : 'bad'}">${m.v}</div>
      <div class="m-t">${m.t}</div>
      ${(m.sub || []).map(([k, v]) => `<div class="m-sub"><span>${k}</span><span class="tabular">${v}</span></div>`).join('')}
      ${m.splits.length ? `<div class="m-split">${m.splits.map(splitBar).join('')}</div>` : ''}
      ${(m.foot || []).map(([k, v]) => `<div class="m-sub"><span>${k}</span><span class="tabular">${v}</span></div>`).join('')}
      <span class="verdict st-${m.status}">${m.verdict}</span>
    </div>`).join('')}
</div>

${staffGapHtml(sel.branch.includes('all') ? ACTIVE_BRANCHES : sel.branch)}
<!-- ══ THE READ ══ -->
<div class="eyebrow" id="s-read"><span class="bar"></span>What's going on · Hair vs Beauty</div>
<div class="read">
  <div class="read-col">
    <div class="read-k">Hair</div>
    <div class="read-h">${hairHeading}</div>
    <div class="read-p">${glance.hair}</div>
    <div class="read-stats">
      ${statChip(dn(hairShareOfTake + '%', 'net', { dept:'hair' }), 'of net take')}
      ${statChip(dn(num0(s.hairTotalClients), 'clients', { dept:'hair' }), 'clients by staff')}
      ${statChip(dn(aed0(s.hairAvgBill), 'avg', { dept:'hair' }), 'avg bill per staff')}
      ${statChip(dn(shareOf((s.hairBreakdown && s.hairBreakdown.req) || 0, s.hairTotalClients) + '%', 'req', { dept:'hair' }), 'requested')}
    </div>
  </div>
  <div class="read-col b">
    <div class="read-k">Beauty</div>
    <div class="read-h">${beautyHeading}</div>
    <div class="read-p">${beautyBody}</div>
    ${hasBeauty ? `
    <div class="read-stats">
      ${statChip(dn(shareOf(beautyNetTakeDept, s.netTake) + '%', 'net', { dept:'beauty' }), 'of net take')}
      ${statChip(dn(num0(s.beautyTotalClients), 'clients', { dept:'beauty' }), 'clients by staff')}
      ${statChip(s.beautyAvgBill != null ? dn(aed0(s.beautyAvgBill), 'avg', { dept:'beauty' }) : '—', 'avg bill per staff')}
      ${statChip(dn(shareOf((s.beautyBreakdown && s.beautyBreakdown.req) || 0, s.beautyTotalClients) + '%', 'req', { dept:'beauty' }), 'requested')}
    </div>` : ''}
  </div>
</div>

<!-- ══ WINS ══ -->
<div class="eyebrow" id="s-wins"><span class="dot" style="background:var(--hair)"></span>Wins · Hair · ${rangeLabel}</div>
<div class="wins">${winsHair || '<div class="foot">No staff-level hair figures for this date range.</div>'}</div>

${hasBeauty ? `
<div class="eyebrow eyebrow-sm"><span class="dot" style="background:var(--beauty)"></span>Wins · Beauty · ${rangeLabel}</div>
<div class="wins">${winsBeauty || '<div class="foot">No staff-level beauty figures for this date range.</div>'}</div>` : ''}

<!-- ══ PERFORMANCE OVERVIEW ══ -->
<div class="eyebrow" id="s-perf"><span class="dot" style="background:var(--accent-lavender)"></span>${escapeHtml(branchLabel)} · Performance Overview</div>
<div class="perf2">
  <div class="card${hasBeauty ? '' : ' hair-only'}">
    <div class="fn-top"><div class="card-title">Client Funnel${hasBeauty ? ' · Hair vs Beauty' : ' · Hair'}</div>${fnSwitchHtml}</div>
    <div class="card-sub" id="fnSub">${fnParts.sub}</div>
    <div class="fn-wrap" id="fnWrap">${fnParts.body}</div>
  </div>
  <div class="card">
    <div class="card-title">Branch Performance<span class="m-pill">${brDoor ? 'Per visit' : 'Per staff'}</span></div>
    <div class="card-sub">Net revenue by branch. The dashed line is the group average.${brDoor ? ' Visits are clients through the door, from Phorest.' : ''}</div>
    <div class="cols-plot">${colsPlot}</div>
    <div class="cols-x">${colsX}</div>
    <div class="foot">${branchFoot}</div>
  </div>
</div>

<!-- ══ TARGET BARS ══ -->
<div class="eyebrow" id="s-below"><span class="bar bad"></span>Below target, worst first</div>
<div class="card">
  <div class="card-title">Benchmarks</div>
  <div class="card-sub">The bar is the actual and the tick is the target. <span style="color:var(--hair)">■</span> hair, <span style="color:var(--beauty)">■</span> beauty</div>
  <div id="attBelow">${lowRows.length ? lowRows.map((r, i) => attRow(r, i + 1)).join('') : '<div class="foot">Nothing below target this period.</div>'}</div>
</div>

<div class="eyebrow" id="s-working"><span class="bar good"></span>Working</div>
<div class="card">
  <div class="card-title">On target</div>
  <div class="card-sub">Listed, deliberately without commentary. If it is working it does not need explaining.</div>
  <div id="attGood">${hitRows.length ? hitRows.map(r => attRow(r, '✓')).join('') : '<div class="foot">Nothing is at target yet this period.</div>'}</div>
</div>

<div class="eyebrow" id="s-more"><span class="bar"></span>More measures</div>
<div class="card opm">
  <div class="card-title">The rest of "Holding your level"</div>
  <div class="card-sub">Every stylist is also read on these. Added up for the branches on screen, no aims. <span style="color:var(--hair)">■</span> hair, <span style="color:var(--beauty)">■</span> beauty</div>
  <div id="opMore"><div class="foot">Loading…</div></div>
</div>

<!-- ══ ONE ACTION ══ -->
<div class="eyebrow" id="s-action"><span class="bar"></span>${actTitle}</div>
${actionHtml}

<!-- ══ WHERE THE FIGURES LIVE NOW ══
     Kate, 2026-08-14: the detail stack moved to its own page. This read ends on
     the one action, which is the point of it; the ~120 tiles that used to sit
     under here are Branch Performance, restructured into the ledger's grouping
     so they carry a target and a variance instead of a bare number. -->
<div class="eyebrow" id="s-detail"><span class="bar"></span>The detail</div>
<div class="card">
  <div class="card-title">Every figure behind this read</div>
  <div class="card-sub">Day by day against each target, where the money came from, who came in, and the full staff tables.</div>
  <a class="r-cta" href="/?view=dailyperf" onclick="if(!trsPlain(event))return;showView('dailyperf', document.querySelector('[onclick*=&quot;dailyperf&quot;]'));return false">Open Daily Performance <span aria-hidden="true">→</span></a>
</div>

<!-- Kate, 1 Oct 2026: the notes fold into a dropdown (nobody reads them unasked), and
     only two stay: what net take means, and the sources in plain words. -->
<details class="fine">
  <summary>How these figures are worked out</summary>
  <p><b>What net take means</b>. Everything the salon billed in the period: hair and beauty services, treatments and courses, plus retail, added together, before staff cost. Hair net take and beauty net take are each that department's own services plus its own retail, so the two add up to the total.</p>
  <p><b>Sources</b>. The Clients and Avg bill headlines count each client once a day, through the door (Phorest Sales Transactions), with the per staff count from the ledgers beside them. The hair and beauty split, the funnel's ledger side, rebooking, NCR and treatments are per staff, from the branch ledger; revenue comes from Phorest, matched to the ledger by staff and day. Figures tagged <span style="font-size:10px;font-weight:700;letter-spacing:.06em;color:var(--muted);border:1px solid var(--border);border-radius:8px;padding:1px 5px;vertical-align:middle">LEDGER</span> on Branch Performance are hand-tallied and have no Phorest equivalent.</p>
</details>
  `;

  // Nothing on this page collapses any more — the five support sections that did
  // are Branch Performance's now, and it opens them itself. restoreSections() is
  // deliberately still called: the shared sectionState is what keeps a section
  // you collapsed over there collapsed when you come back to it.
  restoreSections();
  renderOrgPulseMore(s);
  phRebookFill();

  // The funnel and the branch columns are drawn in the template above, in the
  // page's own type, so there is no canvas left on this view to build or destroy.
  // The document just changed height under a fixed masthead and a sticky index
  // rail, so both have to be told: sizeTopbar() re-reserves the space the bar
  // occupies, spy() re-reads the sections it now has to track.
  if (typeof sizeTopbar === 'function') sizeTopbar();
  if (typeof spy === 'function') spy();
}


// ── TEAM PERFORMANCE ─────────────────────────────
// Lives in team-performance.js now — podium, floor, compare tray. It is a page of
// its own with its own state, the same way Branch Performance and the Ledgers
// moved out into branch-ledger.js. renderTeam() is still the entry point, so
// every caller in this file and showView() are unchanged.

let allDailyData = [];

async function loadDailyRange(from, to) {
  const pad = n => String(n).padStart(2, '0');
  const fromStr = `${from.getFullYear()}-${pad(from.getMonth()+1)}-${pad(from.getDate())}`;
  const toStr   = `${to.getFullYear()}-${pad(to.getMonth()+1)}-${pad(to.getDate())}`;
  const { data, error } = await sb
    .from('daily_data')
    .select('*')
    .gte('date', fromStr)
    .lte('date', toStr)
    .order('date', { ascending: true });
  return (error || !data) ? [] : keepUae(data);
}

// ── DATA LOAD + INIT ─────────────────────────────────────────

async function loadData() {
  // Dropping the range cache is what makes this a real reload: renderDashboard()
  // below refetches, and every chip click until the next one reuses that fetch
  // instead of paying Supabase again.
  RANGE_CACHE.clear();
  ROWS_FP_MEMO.clear();
  // .then() sends it now; a Supabase query only goes out once something awaits it.
  const weeklyAsk = sb.from('weekly_data').select('*').order('uploaded_at', { ascending:true }).then(r => r);
  // Audit 17 Oct 2026 (P2-06): Daily Performance and Comparison load their own figures and read nothing the Pulse computes, yet a
  // first load onto either ran the whole Pulse behind them (about 37 requests of its own). On those two pages the Pulse now waits
  // (PULSE_STALE, as for Reviews and Over the Years) until a page that needs it is opened.
  const firstLoad = !dateFrom || !dateTo;
  let initView = null; try { initView = new URLSearchParams(location.search).get('view'); } catch (e) {}
  const pulseFree = firstLoad && (initView === 'dailyperf' || initView === 'compare' || initView === 'branchperf' || NOPULSE_VIEWS.has(initView));
  // The last day of data (audit 17 Oct, P2-01). Asked now, awaited before the default window is set.
  const endAsk = loadDataEnd();
  const oldDataEnd = DATA_END;
  // Only seed the default (Jan 1 → today) range on first load — loadData() runs
  // again every time someone takes an update, and re-applying the default there
  // would wipe out any custom range they had picked (Kate, 2026-08-03).
  // Kate, 2 Oct 2026: seeded before weekly_data comes back rather than after (the
  // range never read it), so the window's own data starts loading alongside it.
  if (!dateFrom || !dateTo) {
    await endAsk;
    await setDefaultRange();
    // Then let a period= in the address bar replace that default, before the first
    // render reads the window. Inside this branch and not after it, so taking an
    // update never re-seeds over a range picked since.
    applyPeriodParam();
    if (typeof CURRENT_VIEW !== 'undefined' && CURRENT_VIEW === 'reviews') reviewsDefaultRange();
    if (typeof CURRENT_VIEW !== 'undefined' && CURRENT_VIEW === 'depositcheck') depositCheckDefaultRange();
  }
  else {
    // Taking an update: a window that ended on the old last day of data moves on to the new one.
    await endAsk;
    if (oldDataEnd && DATA_END && DATA_END > oldDataEnd && dateTo && sameDay(dateTo, oldDataEnd)
        && DATA_END.getMonth() === dateTo.getMonth() && DATA_END.getFullYear() === dateTo.getFullYear()) {
      dateTo = DATA_END;
      const toInput = document.getElementById('dateRangeTo');
      if (toInput) toInput.value = dateToIso(dateTo);
    }
  }
  if (!pulseFree) warmDashboardWindows();
  const { data, error } = await weeklyAsk;
  if (error || !data) {
    document.getElementById('mainContent').innerHTML = '<div class="empty">No data available yet.</div>';
    return;
  }
  allData = data;
  // The window, the last day of data and the weekly names are in. aggDailyData() reads those names (buildStaffDeptMap) to give a Phorest-only
  // person a department, so a page that aggregates the daily rows waits for them too, but not for the Pulse that follows.
  if (_winReadyRes) { _winReadyRes(); _winReadyRes = null; }
  const branches = ACTIVE_BRANCHES.map(k => ({ val:k, label:BRANCH_INFO[k].name }));
  buildDrop('branch', branches);
  rebuildDependentDrops();
  if (pulseFree) { PULSE_STALE = true; paintFilterChips(); } else renderDashboard();
  // Freshness badge — auto-detects the most recent date where EVERY branch has
  // actually synced, instead of trusting created_at of whatever row landed last.
  // A sync can touch the table today for one branch while others are still days
  // behind — that mismatch is exactly why the badge was showing "2 Aug" when the
  // real last complete data was 31 Jul (ledger) / 1 Aug (Phorest) (Kate, 2026-08-03).
  const [ledgerInfo, phorestInfo] = await Promise.all([
    getLatestCompleteDate('branch_staff_daily'),
    getLatestCompleteDate('phorest_staff_daily'),
  ]);
  // Kate, 17 Nov 2026: "it should include not only the date today but the last time it got synced". The cloud sync
  // replaces a day's rows each run, so the newest created_at on the newest days is when Phorest was last pulled.
  // Kate, 20 Nov 2026: the stamp is the pull of the day the chip names, not the newest row from that day on. The 9 am pull only writes
  // today's (still empty) rows, so "from 19 Nov on" gave 9:03 am beside "up to 19 Nov" when 19 Nov was last written by the night pull.
  if (phorestInfo && phorestInfo.date) {
    phorestInfo.syncedAt = await getLastSyncStamp('phorest_staff_daily', phorestInfo.date);
    const dubaiToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
    phorestInfo.syncedAtToday = phorestInfo.date < dubaiToday ? await getLastSyncStamp('phorest_staff_daily', dubaiToday) : phorestInfo.syncedAt;
  }
  renderFreshnessBadge(ledgerInfo, phorestInfo);
  // Comparison's presets stop at the last day Phorest synced (compare.js).
  window._freshness = { ledgerInfo, phorestInfo };
  // The signature the figures now on screen were drawn from. Everything the
  // newer-data watch says afterwards is measured against this line, so it has to
  // be stamped here — at the end of the load that drew them — and nowhere else.
  const sig = await readWatchSig();
  if (sig) watchBase = sig;
  watchSeen = null;
  watchDrawnAt = new Date();
  hideUpdateNotice();
}

// The column whose sum tells a real synced day apart from a blank placeholder
// row. Both weekly-ledger backfill and the daily sync write the whole roster
// ahead of time for days that haven't happened yet — full staff list, every
// figure zero (the "arrived blank" pattern documented in
// backfill-weekly-ledgers.gs) — so a row existing is not proof the day's
// actual numbers are in yet.
const FRESHNESS_ACTIVITY_COLUMN = {
  branch_staff_daily: 'total',
  phorest_staff_daily: 'total_total',
};

// Pulls every branch+date pair from `since` onwards, in 1000-row pages, so the
// freshness badge sees the whole window instead of PostgREST's first 1000 rows.
async function loadDatesSince(table, sinceStr) {
  const activityCol = FRESHNESS_ACTIVITY_COLUMN[table];
  const cols = activityCol ? `branch,date,${activityCol}` : 'branch,date';
  const PAGE = 1000;
  const { count, error: countErr } = await sb
    .from(table)
    .select('*', { count: 'exact', head: true })
    .gte('date', sinceStr);
  if (countErr || !count) return [];
  const pages = await Promise.all(
    Array.from({ length: Math.ceil(count / PAGE) }, (_, i) =>
      sb.from(table)
        .select(cols)
        .gte('date', sinceStr)
        .order('id', { ascending: true })
        .range(i * PAGE, i * PAGE + PAGE - 1)
    )
  );
  return pages.flatMap(p => p.data || []);
}

// Finds the most recent date (within the last 21 days) where every branch in
// ACTIVE_BRANCHES has at least one synced row carrying real, non-zero figures
// — a genuinely "complete" data day, not just whichever row happened to sync
// last, and not a future day whose roster was written ahead with every figure
// still at zero. Falls back to the newest date with any (even blank) data
// (flagged incomplete, with the missing branches listed) if no fully-complete
// day exists in the window.
// Uses ACTIVE_BRANCHES (not BRANCH_INFO) — Fratelli closed ~May 2026 and will never
// sync again, so counting it here meant `complete` could never be true and the header
// permanently showed "(partial branches)" (Kate, 2026-08-04).
// Al Quoz trades five days a week, closed Sunday and Monday — a standing fact,
// not a data gap. Without this, the completeness check below could never be
// satisfied on either day (AQ's real-activity total is genuinely zero), so the
// badge froze on the last Friday until Tuesday's AQ numbers landed, a 3-4 day
// lag every week. Kate, 21 Sep 2026.
const BRANCH_WEEKLY_CLOSURE = { AQ: [0, 1] }; // Date#getDay(): 0 = Sun, 1 = Mon
function isKnownClosedDay(branch, dateStr) {
  const days = BRANCH_WEEKLY_CLOSURE[branch];
  return !!days && days.includes(new Date(dateStr + 'T00:00:00').getDay());
}

async function getLatestCompleteDate(table) {
  const expectedBranches = UAE_ACTIVE.length;
  const activityCol = FRESHNESS_ACTIVITY_COLUMN[table];
  const since = new Date();
  since.setDate(since.getDate() - 21);
  const sinceStr = since.toISOString().slice(0, 10);
  // PostgREST caps one response at 1000 rows, and 21 days across four branches is
  // ~3-4k in branch_staff_daily. The un-paged select therefore only ever saw the
  // OLDEST slice of the window, so the header froze on "Ledger: 24 Jul" for weeks
  // while every branch had in fact synced through to 11 Aug (Kate, 2026-08-12).
  // Page through like loadAllRows does, ordered by id so pages can't overlap or skip.
  const data = await loadDatesSince(table, sinceStr);
  if (!data.length) return { date: null, complete: false, missing: [], gaps: [] };
  // Two maps: "any row at all" (for the fallback/missing list, same as before)
  // and "a row with real figures" (what counts toward complete). A branch/date
  // with only zero-everywhere rows sits in the first map but not the second.
  const byDateAny = new Map();
  const byDateReal = new Map();
  data.forEach(r => {
    if (!byDateAny.has(r.date)) byDateAny.set(r.date, new Set());
    byDateAny.get(r.date).add(r.branch);
    const hasActivity = !activityCol || Number(r[activityCol]) !== 0;
    if (hasActivity) {
      if (!byDateReal.has(r.date)) byDateReal.set(r.date, new Set());
      byDateReal.get(r.date).add(r.branch);
    }
  });
  const datesDesc = [...byDateAny.keys()].sort((a, b) => b.localeCompare(a));
  let completeDate = null;
  for (const d of datesDesc) {
    const realSet = byDateReal.get(d) || new Set();
    const satisfied = UAE_ACTIVE.filter(b => realSet.has(b) || isKnownClosedDay(b, d)).length;
    if (satisfied >= expectedBranches) { completeDate = d; break; }
  }
  // Kate, 17 Sep 2026: "which branch/date is missing" is the question the badge
  // gets asked in chat every time it looks stale, so it answers itself on hover
  // instead. Every date newer than the complete one (up to today) that still has
  // a branch with no real figures — no row synced at all, or only the "arrived
  // blank" placeholder — goes in `gaps`, oldest first, for the tooltip to read out.
  // A branch's own known closure day is not a gap, so it's excluded here too.
  const todayStr = new Date().toISOString().slice(0, 10);
  const gaps = datesDesc
    .filter(d => d <= todayStr && (completeDate === null || d > completeDate))
    .map(d => ({ date: d, missing: UAE_ACTIVE.filter(b => !(byDateReal.get(d) || new Set()).has(b) && !isKnownClosedDay(b, d)) }))
    .filter(g => g.missing.length > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (completeDate) return { date: completeDate, complete: true, missing: [], gaps };
  const newest = datesDesc[0];
  const missing = UAE_ACTIVE.filter(b => !byDateAny.get(newest).has(b));
  return { date: newest, complete: false, missing, gaps };
}

// How old each feed is, on the masthead's meta rule. Only the date is stated; the
// age is derived from it, so "1 day ago" does not become a lie overnight. Two days
// or older goes amber — that is the whole point of putting it up there.
// Kate, 23 Oct 2026 (ALD1-01, ALD1-02): "Ledger" and "Phorest" meant nothing to a stylist and "GST +04:00" read as the
// tax. The chip now says what each feed is (Branch sheets, Phorest sales) and the dates are "up to" dates; the meaning,
// who is late and the time zone sit in the panel that opens on a tap (or a hover on a desktop). `feed` is what
// search.js looks for, so it does not depend on the words.
// When the feed was last pulled: the newest created_at among the rows from `fromDate` on (the index on date keeps it a few rows).
// Null when it cannot be read, and the line then shows only the date as before.
async function getLastSyncStamp(table, onDate) {
  try {
    const { data, error } = await sb.from(table).select('created_at').eq('date', onDate).order('created_at', { ascending: false }).limit(1);
    return error || !data || !data[0] ? null : (data[0].created_at || null);
  } catch (_) { return null; }
}

// "5:37 pm" if it was today in Dubai, "16 Nov, 9:01 pm" if it was an earlier day. UAE time whatever the viewer's computer says.
function syncedLabel(stamp) {
  const d = new Date(stamp);
  if (!stamp || isNaN(d)) return '';
  const tz = 'Asia/Dubai';
  const time = d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?[AP]M$/i, m => ' ' + m.trim().toLowerCase());
  const day = d.toLocaleDateString('en-CA', { timeZone: tz }), now = new Date().toLocaleDateString('en-CA', { timeZone: tz });
  if (day === now) return time;
  const dt = new Date(day + 'T00:00:00');
  return `${dt.getDate()} ${MON_SHORT[dt.getMonth()]}, ${time}`;
}

// Phorest only (Kate, 18 Nov 2026): a pull before the salons have sold anything writes today's rows with every figure at zero,
// so "synced 9:03 am" sat beside "up to 17 Nov" and read as a sync that did not work. This is its own small line under the chips
// (inside the chip it made the row too long and pushed the i onto a line of its own). Empty when today has nothing to say.
// The date itself still moves only when every UAE branch has real figures for the day.
// Kate, 19 Nov 2026: "di nanaman sya nag ssync nang maayos, nov 18 pa rin pero 11am naman". The pull was fine, the day was not complete:
// the chip kept the last complete day beside a fresh pull time and read as a failed sync. Once at least one salon has sold today
// the chip itself says today's date and how many salons are in. `info.date` and the complete-day rule are untouched, so Compare
// and every page that reads window._freshness still stop on the last day every salon has.
function phorestTodayPartial(info) {
  if (!info || !info.complete || !info.date) return null;
  const dubaiToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
  const g = (info.gaps || []).find(x => x.date === dubaiToday);
  if (!g || info.date >= dubaiToday) return null;
  const total = (typeof UAE_ACTIVE !== 'undefined' && UAE_ACTIVE.length) || 4;
  return { date: dubaiToday, inCount: total - g.missing.length, total };
}

// Under the chips only when nothing has been sold today yet; with one salon or more the chip says it.
function freshnessTodayNote(info) {
  const t = phorestTodayPartial(info);
  if (!t || t.inCount > 0) return '';
  const nice = iso => { const d = new Date(iso + 'T00:00:00'); return `${d.getDate()} ${MON_SHORT[d.getMonth()]}`; };
  return `<span class="fl fl-today" data-feed="phorest-today">Today (${nice(t.date)}): no sales in yet, so ${nice(info.date)} is the latest full day</span>`;
}

function freshnessLine(label, info, feed) {
  if (!info || !info.date) return `<span class="fl stale" data-feed="${feed}">${label}: <b>no syncs yet</b></span>`;
  const part = feed === 'phorest' ? phorestTodayPartial(info) : null;
  const showPart = !!(part && part.inCount > 0);
  const synced = new Date((showPart ? part.date : info.date) + 'T00:00:00');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((today - synced) / 86400000);
  // The ledger of a day is only filled the day after (Kate, 23 Oct 2026), so today never counts:
  // Ledger 20 Oct read on the 23rd is 2 days behind (21 and 22 are missing), not "3 days ago".
  const behind = label === 'Ledger' ? Math.max(0, diffDays - 1) : null;
  const age = showPart ? `${part.inCount} of ${part.total} in`
    : behind !== null
    ? (behind === 0 ? 'up to date' : behind === 1 ? '1 day behind' : `${behind} days behind`)
    : diffDays <= 0 ? 'today' : diffDays === 1 ? '1 day ago' : `${diffDays} days ago`;
  const dateStr = `${synced.getDate()} ${MON_SHORT[synced.getMonth()]}`;
  const flag = info.complete ? ''
    : ` <span title="Missing: ${escapeHtml(info.missing.map(b=>BRANCH_INFO[b]?.name||b).join(', '))}">(partial)</span>`;
  // Hover tooltip on the whole badge: which branch is still missing or blank, per
  // date, from the shown date up to today. Native title attribute — no extra
  // markup or CSS, and it degrades to nothing when there's nothing to report.
  const gaps = info.gaps || [];
  const gapTitle = gaps.length
    ? gaps.map(g => {
        const gd = new Date(g.date + 'T00:00:00');
        const gStr = `${gd.getDate()} ${MON_SHORT[gd.getMonth()]}`;
        return `${gStr}: ${g.missing.map(b => BRANCH_INFO[b]?.name || b).join(', ')}`;
      }).join('\n')
    : '';
  // The hover title is gone: the panel says the same in words a phone can reach.
  // Kate, 20 Nov 2026 (third time): "9:03 am last sync pero nov 19 nakalagay... dapat up to 19 Nov (today, last pull 1:00 am)".
  // The time is the last pull of the day the chip names (not of today's still-empty rows), and the word before it says which day
  // that pull was: "today, last pull 1:00 am". An earlier pull carries its own date ("last pull 18 Nov, 9:01 pm").
  const stamp = showPart ? info.syncedAtToday : info.syncedAt;
  const pulledAt = stamp ? syncedLabel(stamp) : '';
  const pulledToday = !!pulledAt && !/^\d{1,2} [A-Z][a-z]{2}, /.test(pulledAt);
  const inside = !pulledAt ? age
    : showPart ? `${age}, last pull <b>${pulledAt}</b>`
    : `${pulledToday ? 'today, ' : ''}last pull <b>${pulledAt}</b>`;
  return `<span class="fl ${diffDays >= 2 || !info.complete ? 'stale' : ''}" data-feed="${feed}"${showPart ? ' data-partial="today"' : ''}>${label}: up to <b>${dateStr}</b> (${inside})${flag}</span>`;
}

// "19 and 20 Oct", "30 Sep and 1 Oct": the missing days for one branch, same month folded together.
function freshnessDays(dates) {
  const byMon = [];
  dates.forEach(d => {
    const dt = new Date(d + 'T00:00:00'), m = MON_SHORT[dt.getMonth()];
    const last = byMon[byMon.length - 1];
    if (last && last.m === m) last.days.push(dt.getDate()); else byMon.push({ m, days: [dt.getDate()] });
  });
  const say = days => days.length > 1 ? days.slice(0, -1).join(', ') + ' and ' + days[days.length - 1] : String(days[0]);
  return byMon.map(g => `${say(g.days)} ${g.m}`).join(' and ');
}

// The panel under the freshness line. Built from the same gap list the old hover read, so the late branches are the
// same ones; the words for the two feeds are the approved ones (ALD1-01, ALD1-02). Late is only the branch sheets:
// those are typed in by a coordinator, so there is someone to ask.
function freshnessPanelHtml(ledgerInfo) {
  const byBranch = new Map();
  ((ledgerInfo && ledgerInfo.gaps) || []).forEach(g => g.missing.forEach(b => {
    if (!byBranch.has(b)) byBranch.set(b, []);
    byBranch.get(b).push(g.date);
  }));
  const late = [...byBranch].map(([b, dates]) =>
    `<p class="mf-late"><b>Late:</b> ${escapeHtml(BRANCH_INFO[b]?.name || b)} has not sent ${freshnessDays(dates)}. Ask the branch coordinator to send it.</p>`);
  return `<p><b>Branch sheets</b> are the daily sheets each branch types in. Client counts and rebooking come from them.</p>`
    + `<p><b>Phorest sales</b> come straight from the till. Takings come from here. They are pulled at 1 am, 10 am, 12 nn, 2 pm, 4 pm, 6 pm, 8 pm and 10 pm, and the time shown is the last pull. Today’s date shows as soon as one salon has sold something, with how many salons are in so far (1 of 4 in). Until then it still shows yesterday. The pages and reports keep using the last day every salon has.</p>`
    + (late.length ? late.join('') : '<p class="mf-ok">Everything is up to date.</p>')
    + '<p class="mf-tz">All times are UAE time.</p>';
}

// One panel for the page, opened under the line. It is a child of body and fixed, because the masthead rule clips
// anything that hangs out of it. Tap or Enter opens it, a tap elsewhere or Escape closes it; on a desktop a hover does too.
(function () {
  let panel = null, hideTimer = 0;
  const line = () => document.getElementById('mastFresh');
  const isOpen = () => !!panel && !panel.hidden;
  const close = () => { if (panel) panel.hidden = true; const l = line(); if (l) l.setAttribute('aria-expanded', 'false'); };
  const open = () => {
    const l = line(); if (!l || !l.dataset.panel) return;
    if (!panel) {
      panel = document.createElement('div');
      panel.className = 'mf-panel'; panel.id = 'mfPanel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'What these dates mean');
      panel.addEventListener('mouseenter', () => clearTimeout(hideTimer));
      panel.addEventListener('mouseleave', () => { hideTimer = setTimeout(close, 200); });
      document.body.appendChild(panel);
    }
    panel.innerHTML = l.dataset.panel;
    panel.hidden = false;
    const r = l.getBoundingClientRect(), w = Math.min(340, window.innerWidth - 24);
    panel.style.width = w + 'px';
    panel.style.top = (r.bottom + 6) + 'px';
    panel.style.left = Math.max(12, Math.min(window.innerWidth - w - 12, window.innerWidth < 760 ? r.left : r.right - w)) + 'px';
    l.setAttribute('aria-expanded', 'true');
  };
  document.addEventListener('click', e => {
    const l = line();
    if (l && l.contains(e.target)) { isOpen() ? close() : open(); return; }
    if (isOpen() && !panel.contains(e.target)) close();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') close();
    else if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.id === 'mastFresh') { e.preventDefault(); isOpen() ? close() : open(); }
  });
  document.addEventListener('mouseover', e => {
    if (!window.matchMedia('(hover:hover)').matches) return;
    const l = line();
    if (l && l.contains(e.target)) { clearTimeout(hideTimer); open(); }
  });
  document.addEventListener('mouseout', e => {
    if (!window.matchMedia('(hover:hover)').matches) return;
    const l = line();
    if (l && l.contains(e.target) && !(e.relatedTarget && (l.contains(e.relatedTarget) || (panel && panel.contains(e.relatedTarget))))) hideTimer = setTimeout(close, 200);
  });
  window.addEventListener('scroll', close, { passive: true });
})();

function renderFreshnessBadge(ledgerInfo, phorestInfo) {
  const el = document.getElementById('mastFresh');
  if (!el) return;
  el.innerHTML = freshnessLine('Branch sheets', ledgerInfo, 'ledger')
    + freshnessLine('Phorest sales', phorestInfo, 'phorest')
    + '<span class="mf-i" aria-hidden="true">i</span>'
    + freshnessTodayNote(phorestInfo);
  el.dataset.panel = freshnessPanelHtml(ledgerInfo);
  el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0'); el.setAttribute('aria-haspopup', 'dialog');
  el.setAttribute('aria-label', 'Data dates. What these mean and who is late');
  if (typeof sizeTopbar === 'function') sizeTopbar();
}

// ── NEWER-DATA WATCH ─────────────────────────────────────────
// Kate, 4 Sep 2026: "can we not make it blink and refresh on its own — if there
// are data changes, then that's the time the viewer would be asked to refresh."
//
// The 60s poll used to BE loadData(): it refetched every feed and redrew every
// card, so a page you were mid-read of rearranged under you once a minute and
// the figures flickered while you were looking at them. The poll survives, but
// it is a signature read now — one count and one newest stamp per feed, four
// requests, nothing written to the page. When that signature moves away from the
// one the visible figures were drawn from, the notice top right says which feed
// moved and by how much, and the viewer takes the update when it suits them.
//
// The freshness badge on the masthead is deliberately NOT restamped by the poll:
// it describes the read on screen, and quietly ageing it forward to a date whose
// numbers are not up yet would make it lie.

const WATCH_MS = 60000;

// One entry per feed the visible figures are built from. `stamp` is the column
// that moves when new days land; the count catches a re-upload of days already
// there, which leaves the newest date exactly where it was.
const WATCH_FEEDS = [
  { key:'weekly',  table:'weekly_data',         stamp:'uploaded_at', label:'Weekly ledger uploads',
    affects:'Organisation Pulse totals and Team Performance' },
  { key:'ledger',  table:'branch_staff_daily',  stamp:'date',        label:'Branch ledger',
    affects:'clients, hair/beauty split, treatments, every Ledgers page' },
  { key:'phorest', table:'phorest_staff_daily', stamp:'date',        label:'Phorest revenue',
    affects:'net take, average bill, retail' },
  { key:'util',    table:'staff_utilisation',   stamp:'date_to',     label:'Staff utilisation',
    affects:'the utilisation benchmark' },
];

let watchBase = null;      // the signature the figures on screen were drawn from
let watchSeen = null;      // the change the viewer has already been shown and waved off
let watchDrawnAt = null;   // when that read was drawn, so the notice can say so
let watchTimer = null;

// Count and newest stamp in one request per feed: PostgREST puts the exact count
// in Content-Range even when the range asked for is a single row.
// Kate, 4 Dec 2026: Shiela corrected a checkout in Phorest, the day was re-synced, and no card appeared: the rows were replaced one
// for one, so the count and the newest date were exactly where they had been. watch_signature() (docs/WATCH-SIGNATURE-FUNCTION.sql)
// answers the same count and newest date plus `h`, an md5 of the last 60 days of values (created_at and id left out, so pushing identical
// rows again changes nothing). One request instead of four. If it is missing or errors, the four plain reads below carry on as before.
async function readWatchSig() {
  try {
    const { data, error } = await sb.rpc('watch_signature');
    if (!error && data && WATCH_FEEDS.every(f => data[f.key] && typeof data[f.key].count === 'number')) {
      return Object.fromEntries(WATCH_FEEDS.map(f => [f.key, {
        count: data[f.key].count, stamp: data[f.key].stamp || null, h: data[f.key].h || null }]));
    }
  } catch (e) { /* fall through to the plain reads */ }
  const reads = await Promise.all(WATCH_FEEDS.map(async f => {
    const { data, count, error } = await sb
      .from(f.table)
      .select(f.stamp, { count:'exact' })
      .order(f.stamp, { ascending:false })
      .limit(1);
    if (error) return null;
    return [f.key, { count: count || 0, stamp: (data && data[0] && data[0][f.stamp]) || null }];
  }));
  // A half-read signature would cry wolf on the feed that failed, so one error
  // throws the whole tick away and the next one tries again.
  if (reads.some(r => r === null)) return null;
  return Object.fromEntries(reads);
}

function watchSigKey(sig) {
  if (!sig) return '';
  return WATCH_FEEDS.map(f => `${f.key}:${sig[f.key].count}:${sig[f.key].stamp}:${sig[f.key].h || ''}`).join('|');
}

// "2026-09-03" and "2026-09-03T11:20:14Z" both read as "3 Sep".
function watchStampLabel(stamp) {
  if (!stamp) return null;
  const d = new Date(String(stamp).slice(0, 10) + 'T00:00:00');
  if (isNaN(d)) return null;
  return `${d.getDate()} ${MON_SHORT[d.getMonth()]}`;
}

// What actually moved, in words, so the notice can say why it is worth taking
// rather than just that something happened.
function watchChanges(from, to) {
  const out = [];
  WATCH_FEEDS.forEach(f => {
    const a = from[f.key], b = to[f.key];
    if (!a || !b) return;
    const bits = [];
    // Kate, 9 Oct 2026: "we're syncing old data, so instead of new data, older data has landed?" Rows added while
    // the newest date stays where it was are days from before what is on screen (a backfill), not newer days.
    const older = f.stamp !== 'uploaded_at' && b.stamp === a.stamp && b.count > a.count;
    if (b.stamp !== a.stamp) {
      const now = watchStampLabel(b.stamp), was = watchStampLabel(a.stamp);
      if (now && was)  bits.push(`now through <b>${now}</b>, was ${was}`);
      else if (now)    bits.push(`first rows in, <b>${now}</b>`);
    }
    const d = b.count - a.count;
    if (d > 0)      bits.push(older
      ? `<b>${d.toLocaleString()}</b> earlier ${d === 1 ? 'row' : 'rows'} filled in, newest date still ${watchStampLabel(b.stamp) || 'the same'}`
      : `<b>${d.toLocaleString()}</b> new ${d === 1 ? 'row' : 'rows'}`);
    else if (d < 0) bits.push(`<b>${(-d).toLocaleString()}</b> ${-d === 1 ? 'row' : 'rows'} removed`);
    // Same rows, same newest date, different figures: a day already on screen was corrected and re-synced (a checkout moved to another
    // stylist, a voucher fixed). Only when both reads carry a value fingerprint, so the plain-read fallback never claims it.
    const corrected = !bits.length && f.stamp !== 'uploaded_at' && a.h && b.h && a.h !== b.h;
    if (corrected) bits.push(`figures for days already in were corrected, newest date still ${watchStampLabel(b.stamp) || 'the same'}`);
    if (bits.length) out.push({ label:f.label, affects:f.affects, text:bits.join(' · '), older: older || corrected });
  });
  return out;
}

function renderUpdateNotice(changes) {
  const box  = document.getElementById('updNotice');
  const full = document.getElementById('updFull');
  if (!box || !full || !changes.length) return;
  const drawn = watchDrawnAt
    ? watchDrawnAt.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })
    : null;
  // Only earlier days filled in (a backfill): say older, not newer. Anything newer in the mix keeps "Newer".
  const allOlder = changes.every(c => c.older);
  const pill = box.querySelector('.upd-pill');
  if (pill) pill.textContent = allOlder ? 'Older data filled in. See what changed' : 'Newer data. See what changed';
  full.innerHTML = `
    <div class="upd-eye">${allOlder ? 'Older data has landed' : 'Newer data has landed'}</div>
    <p class="upd-lead">Nothing on this page has moved. These figures are the ones
      that were up when you opened it — take the update when you are ready.</p>
    <ul class="upd-list">
      ${changes.map(c => `<li><b>${escapeHtml(c.label)}</b> — ${c.text}
        <span class="upd-aff">affects ${escapeHtml(c.affects)}</span></li>`).join('')}
    </ul>
    <p class="upd-foot">${drawn ? `This read was drawn at ${drawn}. ` : ''}Your branch
      and date filters are kept when you take it.</p>
    <div class="upd-acts">
      <button class="upd-btn" id="updGo" onclick="refreshNow(this)">Refresh figures</button>
      <button class="upd-btn ghost" onclick="dismissUpdateNotice()">Later</button>
    </div>`;
  box.classList.remove('mini');
  box.hidden = false;
}

// Waved off, not resolved: the card folds to a pill so the page never quietly
// pretends the figures on it are current.
function dismissUpdateNotice() {
  const box = document.getElementById('updNotice');
  if (box) box.classList.add('mini');
}

function expandUpdateNotice() {
  const box = document.getElementById('updNotice');
  if (box) box.classList.remove('mini');
}

function hideUpdateNotice() {
  const box = document.getElementById('updNotice');
  if (!box) return;
  box.hidden = true;
  box.classList.remove('mini');
}

async function watchTick() {
  const sig = await readWatchSig();
  if (!sig) return;
  if (!watchBase) { watchBase = sig; return; }
  const key = watchSigKey(sig);
  // Back to what is on screen (a bad upload reverted, say): the notice goes away
  // on its own, because there is nothing left to take.
  if (key === watchSigKey(watchBase)) { hideUpdateNotice(); watchSeen = null; return; }
  if (key === watchSeen) return;   // already shown; the pill is still up
  watchSeen = key;
  renderUpdateNotice(watchChanges(watchBase, sig));
}

function startFreshnessWatch() {
  if (watchTimer) clearInterval(watchTimer);
  watchTimer = setInterval(watchTick, WATCH_MS);
  // A laptop that has been shut since this morning should not sit for another
  // minute before being told: check the moment the tab is looked at again.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) watchTick(); });
}

// The only thing that redraws figures, and only because someone asked it to.
async function refreshNow(btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Refreshing…'; }
  // Every cache holding already-fetched rows, so this actually goes back to
  // Supabase: loadData() clears RANGE_CACHE, the Ledgers pages keep their own
  // month cache in window._lgSeries.
  window._lgSeries = null;
  await loadData();          // refetches, redraws the Pulse, restamps the badge
  redrawCurrentView();       // and the page the viewer is actually on
  hideUpdateNotice();
}

// showView() dispatches the same way. This deliberately is not showView(): that
// scrolls to top and relabels the masthead, which is not what a refresh should
// do to someone reading halfway down a table.
function redrawCurrentView() {
  const v = (typeof CURRENT_VIEW === 'string') ? CURRENT_VIEW : 'dashboard';
  if ((v === 'team' || v === 'teamquad') && (allData.length || (dateFrom && dateTo))) renderTeam();
  else if (v === 'stylists')           renderStylistCards();
  else if (v === 'services')           initSvcView();
  else if (v === 'reviews' && typeof renderReviews === 'function') renderReviews(true);
  else if (v === 'clients')            initCliView();
  else if (v === 'branchperf')         renderBranchPerformance();
  else if (v === 'compare')            renderCompare();
  else if (v === 'overyears')          renderOverYears();
  else if (v === 'dailyperf')          renderDailyPerf();
  else if (v === 'ledgerFinancials')   renderLedgerFinancials();
  else if (v === 'ledgerTargets')      renderLedgerTargets();
  else if (v === 'ledgerActuals')      renderLedgerActuals();
  else if (v === 'ledgerStylist')      renderLedgerStylist();
}

// ── STARTUP ──────────────────────────────────────────────────

// Init is triggered by doLogin() and checkSession() in index.html


// ══════════════════════════════════════════════════════════════
//  SERVICES + CLIENTS
// ══════════════════════════════════════════════════════════════

function _svcBranches() {
  return ACTIVE_BRANCHES.map(k => [k, BRANCH_INFO[k]]);
}

function _buildBranchDrop(dropId, selObj, onChangeFn) {
  const drop = document.getElementById('drop-' + dropId);
  if (!drop) return;
  const branches = _svcBranches();
  const render = () => {
    drop.innerHTML =
      `<div class="ms-opt all-opt ${selObj.branch[0]==='all'?'selected':''}" onclick="_toggleSvcBranch('${dropId}')">All Branches</div>` +
      branches.map(([k,v]) =>
        `<div class="ms-opt ${selObj.branch.includes(k)?'selected':''}" onclick="_toggleSvcBranch('${dropId}','${k}')">${v.name}</div>`
      ).join('');
  };
  drop._render = render;
  drop._selObj = selObj;
  drop._onChange = onChangeFn;
  render();
}

function _toggleSvcBranch(dropId, code) {
  const drop = document.getElementById('drop-' + dropId);
  if (!drop) return;
  const selObj = drop._selObj;
  if (!code || code === 'all') {
    selObj.branch = ['all'];
  } else {
    selObj.branch = selObj.branch.filter(b => b !== 'all');
    if (selObj.branch.includes(code)) {
      selObj.branch = selObj.branch.filter(b => b !== code);
      if (!selObj.branch.length) selObj.branch = ['all'];
    } else {
      selObj.branch.push(code);
    }
  }
  const lbl = document.getElementById('lbl-' + dropId);
  if (lbl) {
    if (selObj.branch[0] === 'all') lbl.textContent = 'All Branches';
    else if (selObj.branch.length === 1) lbl.textContent = BRANCH_INFO[selObj.branch[0]]?.name || selObj.branch[0];
    else lbl.textContent = selObj.branch.length + ' Branches';
  }
  drop._render();
  if (drop._onChange) drop._onChange();
}

// ── SERVICES VIEW ────────────────────────────────────────────

// ── THE MASTHEAD WINDOW ──────────────────────────────────────
// Branch and period as the masthead has them, in the shape the older service and client
// RPCs took (year, from, to, branches). Only search.js reads it now, to fetch the names it
// can find before a page is opened. Service Rankings, Top Clients and Client Mix carry
// their own controls and no longer follow the masthead.
const _iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

function _svcWindow() {
  const branches = (!sel.branch || sel.branch.includes('all')) ? UAE_ACTIVE.slice() : sel.branch.slice();   // AED page: UAE on "all"
  if (dateFrom && dateTo) {
    // get_top_services / get_top_clients filter on p_year as well as the range, so a
    // window that crosses New Year would silently lose everything after 31 Dec.
    // Read the year the range starts in, stop at its end, and say so on the page.
    const year = dateFrom.getFullYear();
    const spansYears = dateTo.getFullYear() !== year;
    const to = spansYears ? `${year}-12-31` : _iso(dateTo);
    return { year, from: _iso(dateFrom), to, branches, ranged: true, spansYears };
  }
  const year = new Date().getFullYear();
  return { year, from: `${year}-01-01`, to: `${year}-12-31`, branches, ranged: false };
}

// Service Rankings draws itself (service-rankings.js, own controls); the old page, its Per Branch and
// Combined views and the get_top_services calls behind them are gone.
function initSvcView() {
  if (typeof renderServiceRankings === 'function') renderServiceRankings();
}

// Top Clients was rebuilt on 7 Oct 2026 (top-clients.js, own controls).
function initCliView() {
  if (typeof renderTopClients === 'function') renderTopClients();
}

function _rankCls(i) { return i===0?'gold':i===1?'silver':i===2?'bronze':''; }

// ── CLIENTS VIEW ─────────────────────────────────────────────

// Kate, 10 Nov 2026: XLSX and CSV of the Pulse as drawn (pulse-export.js reads window._pulseExport, report-export.js saves it); both load on the first click.
async function pulseExport(kind, btn) {
  try { await trsLazy('px'); } catch (e) { if (typeof lgxToast === 'function') lgxToast('The download did not load. Try again.', true); return; }
  return rexRun('pulseExportModel', kind, btn);
}
