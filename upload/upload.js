const SUPA_URL = 'https://gvijxenafoowajqktqvd.supabase.co';
const SUPA_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd2aWp4ZW5hZm9vd2FqcWt0cXZkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU3MTA1OTksImV4cCI6MjA5MTI4NjU5OX0.GL3YXupXOBGfN4FCyelbQWraUw12VJNJu-wUB3zR7Zw';
const sb = supabase.createClient(SUPA_URL, SUPA_KEY);

const BRANCHES = {
  KCA:{ name:'Khalifa City A', sub:'KCA',         color:'#FFD4D9' },
  SAA:{ name:'Saadiyat',     sub:'SAA',         color:'#C4B5FD' },
  MC: { name:'Motor City',   sub:'MC',          color:'#99F6E4' },
  AQ: { name:'Al Quoz',      sub:'AQ',          color:'#FF9B9B' },
  FRT:{ name:'Fratelli',     sub:'Barber Shop', color:'#EEF3C7' },
  // Kate, 14 Oct 2026: Marasy, a former branch. Historical only, like Fratelli: its Phorest reports run 1 Jul 2021 to
  // 24 Dec 2022 (the closing date itself is unproven, so the label says what the data covers, not "closed").
  MRY:{ name:'Marasy',       sub:'Phorest data to 24 Dec 2022', color:'#A5D8FF' },
  // Kate, 14 Oct 2026: Bahrain (own Phorest business, account 115218, opened 9 Aug 2026, BHD, 10% VAT). It was missing from every
  // tab. Shown for progress and Today strips; its reports load through the daily Bahrain run (own layout), so the save paths refuse it.
  BAH:{ name:'Bahrain',      sub:'BHD, from 9 Aug 2026', color:'#FDE68A' },
};
const BRANCH_KEYS = Object.keys(BRANCHES);
const BRANCH_DETECT = {
  KCA:['kca','khalifa'], SAA:['saa','saadiyat'], MC:['mc','motor'], AQ:['aq','ladies','quoz'], FRT:['frt','fratelli','barber'], MRY:['mry','marasy'], BAH:['bah','bahrain'],
};
const DAY_SHEETS = ['MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY'];
const MONTH_ORDER = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

let allData = [];
const openState = {};
const fileSlots = {};
const fileSlotsDaily = {};
BRANCH_KEYS.forEach(k => { fileSlots[k] = []; fileSlotsDaily[k] = []; });

// existing records cache per branch
let existingWeekly = {}; // branch -> Set of week_labels
let existingDaily  = {}; // branch -> Set of dates

// ── THEME ──
// 5.png is the WHITE wordmark and 6.png the INK one, which is the dashboard's own
// convention (applyLogoForTheme in dashboard.js). The portal's header hardcoded the
// white one, and the header background is var(--surface) — so in light mode it was a
// white wordmark on a white bar and the logo simply was not there (Kate, 4 Sep 2026).
//
// The login card is NOT handled here: .login-wrap is #FFFEFA in both themes, so its
// logo is the ink one permanently rather than a swap. That one had been invisible in
// dark mode too.
function upApplyLogoForTheme() {
  const img = document.getElementById('upHeaderLogo');
  if (!img) return;
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  img.src = dark ? '../assets/mast-paper.png' : '../assets/mast-ink.png';
}

function toggleTheme() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
  document.getElementById('themeLbl').textContent = dark ? 'Light' : 'Dark';
  upApplyLogoForTheme();
}
// ── TAB ──
// Phones (Kate, 2 Oct 2026): ten tabs made a 1,850px sideways strip, so under 700px
// the bar shows only the open tab; tapping it unfolds all ten as a grid (index.html),
// and picking one folds it again.
const TAB_FOLD = matchMedia('(max-width:700px)');
function switchTab(e, tab) {
  const bar = e.currentTarget.closest('.tab-bar');
  if (bar && TAB_FOLD.matches && e.currentTarget.classList.contains('active') && !bar.classList.contains('open')) {
    bar.classList.add('open');
    if (typeof measureStickyChrome === 'function') measureStickyChrome();
    return;
  }
  if (bar) bar.classList.remove('open');
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.remove('active');
  });

  // currentTarget, not target — the tab labels carry a <span class="tab-qual">
  // for the "Phorest"/"Yearly" qualifier, and clicking that span used to hand
  // the active class to the span instead of the button (Kate, 2026-08-13).
  e.currentTarget.classList.add('active');
  // On a phone the tabs are one sideways row, so bring the chosen one into view (Kate, 30 Sep 2026).
  if (e.currentTarget.scrollIntoView && innerWidth < 980 && !TAB_FOLD.matches) e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest' });
  if (TAB_FOLD.matches && typeof measureStickyChrome === 'function') measureStickyChrome();

  document.querySelectorAll('.tab-content').forEach(el => {
    el.classList.remove('active');
  });

  document.getElementById('tab-' + tab).classList.add('active');

  trRememberTab(tab);
  trShowTabInAddress(tab);

  if (tab === 'daily') loadDailyOverview();
  if (tab === 'staffperf') initStaffPerfTab();
  if (tab === 'sheetsync') initSheetSyncTab();
  if (tab === 'ops' && typeof initUtilTab === 'function') initUtilTab();
  if (tab === 'fin' && typeof initFinTab === 'function') initFinTab();
  if (tab === 'salestx' && typeof initSalesTxTab === 'function') initSalesTxTab();
  if (tab === 'targets' && typeof initTargetsTab === 'function') initTargetsTab();
  if (tab === 'roster' && typeof initRosterTab === 'function') initRosterTab();
  if (tab === 'payslips' && typeof initPayslipsTab === 'function') initPayslipsTab();

  // Each tab's band is its own height, and Ledgers has two segments where the
  // others have three, so the chrome has to be re-read on every switch.
  measureStickyChrome();
}

// ── TAB MEMORY ──
// Which tab the portal opens on is a per-device preference rather than one
// fixed default: whoever is on the ledgers machine wants Ledgers, whoever is
// pasting Phorest wants Staff Daily, and neither should have to click past the
// other every morning. Saved on every switch, read back at login. localStorage
// and not sessionStorage — it is a property of the device, not the session —
// and wrapped, because a locked-down browser throws on both (Kate, 2026-09-04).
const TR_TAB_KEY = 'tr_upload_tab';
function trRememberTab(tab){
  try { localStorage.setItem(TR_TAB_KEY, tab); } catch (e) {}
}
// ── TAB ADDRESSES ──
// Each tab has its own address, /upload/payslips, /upload/ledgers and so on, so
// a section can be bookmarked or sent to someone. Pages has no file at those
// paths: 404.html sends them on to /upload/?tab=<slug>, and the address is put
// back to /upload/<slug> here once the tab opens. No trailing slash, so the
// page's relative links still resolve from /upload/ (Kate, 2 Oct 2026).
const TR_TAB_SLUGS = {
  sheetsync: 'ledgers', staffperf: 'staff-daily', ops: 'utilisation', fin: 'financial',
  salestx: 'sales-transactions', targets: 'targets', payslips: 'payslips',
  products: 'products', service: 'services', roster: 'team-roster'
};
function trTabFromAddress(){
  const q = new URLSearchParams(location.search).get('tab');
  const m = location.pathname.match(/\/upload\/([a-z-]+)\/?$/i);
  const slug = (q || (m && m[1]) || '').toLowerCase();
  return Object.keys(TR_TAB_SLUGS).find(k => TR_TAB_SLUGS[k] === slug) || null;
}
function trShowTabInAddress(tab){
  const slug = TR_TAB_SLUGS[tab];
  if (!slug || !history.replaceState) return;
  const q = new URLSearchParams(location.search); q.delete('tab');
  const rest = q.toString();
  try { history.replaceState(null, '', '/upload/' + slug + (rest ? '?' + rest : '') + location.hash); } catch (e) {}
}
function trOpenRememberedTab(){
  // An address that names a tab wins over the one this device last used.
  let want = trTabFromAddress();
  if (!want) try { want = localStorage.getItem(TR_TAB_KEY); } catch (e) {}
  // Falls back to the first button in the bar, so the default follows the tab
  // order rather than being typed in a second place.
  const btn = (want && document.querySelector(`.tab-btn[data-tab="${want}"]`))
           || document.querySelector('.tab-btn');
  // Clicked rather than class-swapped: switchTab is what runs the tab's init,
  // remeasures the chrome and keeps the pane and the button in step.
  if (btn) btn.click();
}

// ── SEGMENTS ──
// Each of the daily tabs used to be four full-height cards stacked in one
// scroll: paste, bulk PDF, backfill progress, browse. You only ever want one of
// them at a time, so they are now three segments — Upload · Progress · Browse —
// and only the chosen one is in the document flow. The cards themselves are
// untouched, they just live inside a .seg-pane now (Kate, 2026-09-03).
function switchSeg(e, tab, seg){
  const bar = e.currentTarget.closest('.seg-bar');
  if (bar) bar.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
  e.currentTarget.classList.add('active');
  document.querySelectorAll(`#tab-${tab} > .seg-pane`).forEach(p => {
    p.classList.toggle('active', p.id === `seg-${tab}-${seg}`);
  });
  // Browse is the one segment you read a long table in, so the day strip lets
  // go of the top there and the segment row keeps the pin on its own. The class
  // goes on the band; the CSS does the rest (Kate, 2026-09-04).
  const pane = document.getElementById(`tab-${tab}`);
  if (pane) pane.classList.toggle('browsing', seg === 'browse');
  measureStickyChrome();

  if (seg === 'browse') trRunBrowseOnce(tab);
}

// Browse pulls a whole date range and renders every row of it, which on Staff
// Daily is ~7,900 rows for the year. It used to run on tab open, into a card
// nobody had asked for yet, which is what made opening the tab feel stuck.
// Now it runs the first time you actually open Browse (Kate, 2026-09-03).
const trBrowseRan = {};
const TR_BROWSE_RUNNERS = {
  staffperf: 'runStaffPerfFilter',
  ops:       'runUtilFilter',
  sheetsync: 'runSheetSyncFilter',
  targets:   'runTargetsFilter',
  salestx:   'runStxFilter',
};
function trRunBrowseOnce(tab){
  if (trBrowseRan[tab]) return;
  const fn = TR_BROWSE_RUNNERS[tab];
  if (!fn || typeof window[fn] !== 'function') return;
  trBrowseRan[tab] = true;
  // The table does not exist until the runner has rendered it, and the TOTAL
  // row pins against the header row's measured height, so the chrome is read
  // again once the rows are actually on screen (Kate, 2026-09-04).
  Promise.resolve(window[fn]()).finally(measureStickyChrome);
}

// Same switch, driven from somewhere other than the segment button itself
// (the Today strip's paste shortcut).
function switchSegTo(tab, seg){
  const btn = document.querySelector(`#tab-${tab} .seg-btn[data-seg="${seg}"]`);
  if (btn) btn.click();
}

// ── TODAY STRIP ──
// Answers "is today's data in yet" without scrolling or reading a 611-day
// count. Rows come from the coverage set the backfill progress already
// fetched, so it costs no extra query. Also drives the tab's pip.
// `opts` only rewords the strip for a tab whose bar is not literally today:
// Ledgers arrives on Apps Script's own schedule and allows a day's grace, so
// it says "Synced" and "behind" rather than "Today" and "still to come"
// (Kate, 2026-09-04). Every default matches the two Phorest tabs unchanged.
function spRenderTodayStrip(hostId, pipId, pasteTab, rows, opts = {}){
  const badge   = opts.badge || 'Today';
  const inWord  = opts.pillTitle || 'in for today';
  const live    = rows.filter(r => !r.ended);
  // On a day the group does not trade there is nothing to chase, so the strip
  // says so and the pip stays green rather than nagging for a report nobody
  // ran (Kate, 2026-09-04).
  const shut    = typeof spClosedDay === 'function' ? spClosedDay(new Date()) : null;
  const missing = shut ? [] : live.filter(r => !r.in);
  const host = document.getElementById(hostId);
  if (host){
    const today = new Date().toLocaleDateString('en-GB', { weekday:'short', day:'numeric', month:'short', year:'numeric' });
    host.innerHTML = `
      <div class="today-date">${today}<span>${badge}</span></div>
      <div class="today-pills">` +
        rows.map(r => r.ended
          ? `<span class="today-pill ended" title="Past this branch's last day">– ${r.label}</span>`
          : `<span class="today-pill ${r.in ? 'in' : 'out'}" title="${r.title || (r.in ? r.label + ' — ' + inWord : r.label + ' — not ' + inWord)}">${r.in ? '&#10003;' : '&#9675;'} ${r.label}</span>`
        ).join('') +
      `</div>
      <span class="today-note">${shut ? 'closed, ' + shut.why
        : missing.length ? missing.length + ' ' + (opts.missingWord || 'still to come')
        : (opts.allInWord || 'all in')}</span>` +
      (missing.length && pasteTab ? `<button class="btn" style="width:auto;padding:9px 18px" onclick="spJumpToPaste('${pasteTab}')">Paste now</button>` : '');
  }
  const pip = document.getElementById(pipId);
  if (pip){
    pip.classList.toggle('clear', missing.length === 0);
    pip.classList.toggle('warn', missing.length > 0);
    pip.title = missing.length
      ? `${missing.length} branch${missing.length === 1 ? '' : 'es'} ${opts.pipMissing || 'missing today'}`
      : shut ? `closed today, ${shut.why} — nothing due`
      : `every branch ${opts.pipClear || 'in for today'}`;
  }

  // The segment row pins directly under this strip, so its offset depends on
  // how tall the strip just became. The strip arrives from a Supabase read
  // well after switchTab has run, and on the two tabs that are not the default
  // it was landing 39px after the last measurement, which pinned the segment
  // row inside the strip. Measured here, where the height actually changes,
  // rather than left to the resize observer (Kate, 2026-09-04).
  if (typeof measureStickyChrome === 'function') measureStickyChrome();
}

function spJumpToPaste(tab){
  switchSegTo(tab, 'upload');
  if (tab === 'staffperf'){
    if (typeof spPasteCollapsed !== 'undefined' && spPasteCollapsed) spTogglePasteCollapse();
    document.getElementById('spPasteBody')?.scrollIntoView({ behavior:'smooth', block:'center' });
  } else if (tab === 'ops'){
    if (typeof utilPasteCollapsed !== 'undefined' && utilPasteCollapsed) utilTogglePasteCollapse();
    document.getElementById('utilPasteBody')?.scrollIntoView({ behavior:'smooth', block:'center' });
  }
}

// ── DATE PRESETS ──
// The browse filters wanted two dates typed in before every look. The four
// windows anyone actually asks for are now chips; the From/To pair only shows
// up under Custom (Kate, 2026-09-03).
const TR_DATE_PRESETS = {
  today:     () => { const t = new Date(); return [t, t]; },
  week:      () => { const t = new Date(), f = new Date(); f.setDate(f.getDate() - 6); return [f, t]; },
  month:     () => { const t = new Date(); return [new Date(t.getFullYear(), t.getMonth(), 1), t]; },
  lastmonth: () => { const t = new Date(); return [new Date(t.getFullYear(), t.getMonth() - 1, 1), new Date(t.getFullYear(), t.getMonth(), 0)]; },
  year:      () => { const t = new Date(); return [new Date(t.getFullYear(), 0, 1), t]; },
};

// prefix is the shared half of the filter input ids: spf | utilf | ssf.
function trDatePreset(e, prefix, key, runFn){
  const bar = e.currentTarget.closest('.date-chips');
  if (bar) bar.querySelectorAll('.date-chip').forEach(c => c.classList.remove('active'));
  e.currentTarget.classList.add('active');

  const custom = document.getElementById(`${prefix}Custom`);
  if (custom) custom.classList.toggle('show', key === 'custom');
  if (key === 'custom') return;

  const [from, to] = TR_DATE_PRESETS[key]();
  const fromEl = document.getElementById(`${prefix}From`);
  const toEl   = document.getElementById(`${prefix}To`);
  if (fromEl) fromEl.value = trIsoDate(from);
  if (toEl)   toEl.value   = trIsoDate(to);
  if (typeof window[runFn] === 'function') window[runFn]();
}

// One Intl.NumberFormat per shape, built once. `v.toLocaleString(undefined,
// {...})` builds a formatter on every call, and a year of Staff Daily is ~40,000
// numeric cells, which is where the redraw on every sort was going
// (Kate, 2026-09-03).
const TR_NUM_FMT = {
  0: new Intl.NumberFormat(undefined, { minimumFractionDigits:0, maximumFractionDigits:0 }),
  2: new Intl.NumberFormat(undefined, { minimumFractionDigits:2, maximumFractionDigits:2 }),
};

function trIsoDate(d){
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

// Reset puts the dates back to 1 Jan → today, so the chip row has to follow it
// back to "This year" and fold Custom away again.
function trResetChips(tab, prefix){
  const chips = document.querySelectorAll(`#tab-${tab} .date-chip`);
  chips.forEach(c => c.classList.toggle('active', c.textContent.trim() === 'This month'));
  document.getElementById(`${prefix}Custom`)?.classList.remove('show');
}

// ── SAVE BAR COUNT ──
// The sticky Save All says how many boxes it is about to save, so a paste that
// silently landed in the wrong box (or nowhere) shows up before saving.
function trCountFilledBoxes(){
  [
    { prefix: 'spBox_',   out: 'spFilledCount' },
    { prefix: 'utilBox_', out: 'utilFilledCount' },
  ].forEach(({ prefix, out }) => {
    const el = document.getElementById(out);
    if (!el) return;
    const boxes  = Array.from(document.querySelectorAll(`textarea[id^="${prefix}"]`));
    const filled = boxes.filter(t => t.value.trim());
    const empty  = boxes.filter(t => !t.value.trim())
      .map(t => t.id.slice(prefix.length))
      .map(code => BRANCHES[code]?.name || code);
    el.textContent = !boxes.length ? ''
      : !filled.length ? 'No boxes filled yet'
      : `${filled.length} of ${boxes.length} boxes filled${empty.length ? '. Still empty: ' + empty.join(', ') : ''}`;
  });
}

// ── SERVICES PERIOD ──
function svcTogglePeriod(){
  const row = document.getElementById('svcPeriodRow');
  const btn = document.getElementById('svcPeriodToggleBtn');
  if (!row || !btn) return;
  const open = row.style.display !== 'none';
  row.style.display = open ? 'none' : 'flex';
  btn.textContent = open ? 'Set report period ▾' : 'Hide report period ▴';
}

// ── AUTH ──
window.addEventListener('DOMContentLoaded', () => {

  document.getElementById('prodFile')?.addEventListener('change', function(){
    document.getElementById('prodFileName').textContent = this.files[0]?.name || '';
  });

  // Delegated — the paste boxes are rendered later, per branch, by both the
  // Staff Daily and Utilisation tabs.
  document.addEventListener('input', e => {
    if (e.target.tagName === 'TEXTAREA' && /^(spBox_|utilBox_)/.test(e.target.id || '')) trCountFilledBoxes();
  });

  watchStickyChrome();
  upApplyLogoForTheme();

  // showPortal() runs from the sign-in guard in upload.html once Google sign-in checks out.
  buildFileSlotsDaily();
});

// ── STICKY CHROME ──
// The tab bar pins below the header and each tab's strip-and-segments band pins
// below the tab bar, so the second and third layers have to know how tall the
// layers above them are. Measured rather than typed into the CSS: the header
// wraps to two rows on a narrow window, and the tab bar's height moved the day
// the type size did. Kate, 2026-09-04.
function measureStickyChrome() {
  const root = document.documentElement.style;
  const hdr  = document.querySelector('header');
  const bar  = document.querySelector('.tab-bar');
  const hdrH = hdr ? hdr.offsetHeight : 0;
  // Above 980px the rail is the fixed sidebar, so it sits BESIDE the content and
  // contributes nothing to the band pinned above it — the day strip belongs
  // directly under the header there, not 72px below it. Read off the live
  // position rather than a second media query, the same way the strip and the
  // segment row are read below. Written unconditionally, because the whole point
  // is that the value can legitimately be 0 (Kate, 4 Sep 2026).
  const barH = (bar && getComputedStyle(bar).position !== 'fixed') ? bar.offsetHeight : 0;
  if (hdrH) root.setProperty('--hdr-h', hdrH + 'px');
  root.setProperty('--tabbar-h', barH + 'px');

  // --chrome-h is the bottom edge of everything pinned above the content, which
  // is what the browse tables are sized against. It is read off the live
  // computed position rather than assumed, so the 700px release and the Browse
  // release both fall out of it without a second rule: whatever is not sticky
  // right now does not count towards the chrome.
  const pane = document.querySelector('.tab-content.active');
  const band = pane && pane.querySelector('.tab-sticky');
  const seg  = pane && pane.querySelector('.seg-wrap');
  const bandOn = band && getComputedStyle(band).position === 'sticky';
  const segOn  = seg  && getComputedStyle(seg).position  === 'sticky';
  // The segment row pins under the strip, so it needs the strip's height, and
  // that is 0 in Browse where the strip has let go.
  root.setProperty('--strip-h', (bandOn ? band.offsetHeight : 0) + 'px');
  let chrome = hdrH + barH;
  if (bandOn) chrome += band.offsetHeight;
  if (segOn)  chrome += seg.offsetHeight;
  root.setProperty('--chrome-h', chrome + 'px');

  // The TOTAL row pins directly under the column headers, so it needs their
  // height. One measurement serves every table: same font, same padding.
  const th = document.querySelector('.sp-table thead th');
  if (th && th.offsetHeight) root.setProperty('--th-h', th.offsetHeight + 'px');

  // How much page there is BELOW the table: the card's own bottom padding plus
  // the page's. It matters because it is what lets the page scroll further than
  // it needs to. The table is capped at viewport - chrome - tail, and at that
  // height the page's furthest scroll lands the table's top exactly on the
  // chrome's bottom edge rather than 68px under it, which is what was taking
  // the pinned column headers behind the band. Measured, because the tail is
  // one card's padding on one tab and a different card's on the next, and it
  // does not depend on the cap, so one pass settles it (Kate, 2026-09-04).
  const wrap = [...document.querySelectorAll('.sp-table-wrap')].find(w => w.offsetParent);
  if (wrap) {
    const r = wrap.getBoundingClientRect();
    const tail = Math.round(document.documentElement.scrollHeight - (r.bottom + window.scrollY));
    if (tail >= 0) root.setProperty('--table-tail', tail + 'px');
  }
}

// The tab bar sits inside #portalSection, which is display:none until login, so
// it measures 0 before showPortal(). The observer fires on the 0 to n change and
// on every reflow after it, which covers the login, the window resize and a
// wrapping header without a scroll handler.
function watchStickyChrome() {
  measureStickyChrome();
  window.addEventListener('resize', measureStickyChrome);
  if (!window.ResizeObserver) return;
  const ro = new ResizeObserver(measureStickyChrome);
  // The day strip is rendered from a Supabase read, so at the end of switchTab
  // it is still an empty 50px box and measures short; the segment row then pins
  // 39px up inside it. Observing the bands as well as the header means the
  // strip filling out re-reads the chrome on its own, which also covers the
  // strip wrapping its branch pills to a second row (Kate, 2026-09-04).
  ['header', '.tab-bar', '.tab-sticky', '.seg-wrap'].forEach(sel => {
    document.querySelectorAll(sel).forEach(el => ro.observe(el));
  });
}

function showPortal() {
  const portalSection = document.getElementById('portalSection');
  const logoutBtn     = document.getElementById('logoutBtn');

  if (portalSection) portalSection.style.display = 'block';
  if (logoutBtn) logoutBtn.style.display = 'inline-block';
  // The sidebar's gutter is on .page, which also holds the login card, so the
  // offset is gated on being logged in rather than on the viewport alone.
  document.body.classList.add('up-in');

  measureStickyChrome();

  trOpenRememberedTab();

  // Nothing here redraws on a timer. The watch only compares a count and a
  // newest date per table and puts a notice up when a Backfill Progress card
  // has fallen behind the table it was drawn from (Kate, 4 Sep 2026).
  if (typeof startUploadWatch === 'function') startUploadWatch();
  if (typeof hcRun === 'function') hcRun();
}

// Signs out of Google for the whole site (dashboard too) and lands on its sign-in.
async function logout() {
  if (typeof stopUploadWatch === 'function') stopUploadWatch();
  try { await TRSAuth.client().auth.signOut(); } catch (e) {}
  location.replace('../');
}

// ── FILE SLOTS ──
function slotHTML(code, mode) {
  const info = BRANCHES[code];
  const pre = mode === 'daily' ? 'd' : '';
  return `
    <div class="file-slot" id="${pre}slot_${code}" onclick="${mode==='daily'?'dSlotClick':'slotClick'}('${code}')">
      <div class="slot-accent" style="background:${info.color}"></div>
      <div class="slot-branch-name">${info.name}</div>
      <div class="slot-branch-sub">${info.sub}</div>
      <div class="slot-drop-area" id="${pre}slotDrop_${code}">
        <span class="slot-icon">📊</span>
        <div class="slot-hint">Click or drag & drop<br>.xlsx file here</div>
      </div>
      <button class="slot-clear" id="${pre}slotClear_${code}" style="display:none" onclick="event.stopPropagation();${mode==='daily'?'dClearSlot':'clearSlot'}('${code}')">✕</button>
      <input type="file" id="${pre}slotInput_${code}" accept=".xlsx" style="display:none" multiple
        onchange="${mode==='daily'?'dSlotFilesChosen':'slotFilesChosen'}('${code}',this.files)">
    </div>`;
}
function setupDnD(code, mode) {
  const pre = mode === 'daily' ? 'd' : '';
  const el = document.getElementById(`${pre}slot_${code}`);
  if (!el) return;
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('dragover'); });
  el.addEventListener('dragleave', () => el.classList.remove('dragover'));
  el.addEventListener('drop', e => {
    e.preventDefault(); el.classList.remove('dragover');
    const files = e.dataTransfer.files;
    if (files.length) mode==='daily' ? dSlotFilesChosen(code,files) : slotFilesChosen(code,files);
  });
}
// Both slot grids belong to the old Weekly and Daily tabs, and neither container
// is in upload.html any more — so buildFileSlotsDaily threw on every single page
// load, from the unconditional call in the DOMContentLoaded handler above.
// Guarded rather than deleted: these are still the only copy of the slot-building
// logic if those tabs ever come back (Kate, 2026-08-13).
function buildFileSlots() {
  const host = document.getElementById('fileSlots');
  if (!host) return;
  host.innerHTML = BRANCH_KEYS.map(c => slotHTML(c,'weekly')).join('');
  BRANCH_KEYS.forEach(c => setupDnD(c,'weekly'));
}
function buildFileSlotsDaily() {
  const host = document.getElementById('fileSlotsDaily');
  if (!host) return;
  host.innerHTML = BRANCH_KEYS.map(c => slotHTML(c,'daily')).join('');
  BRANCH_KEYS.forEach(c => setupDnD(c,'daily'));
}

function slotClick(code)  { document.getElementById('slotInput_'+code).click(); }
function dSlotClick(code) { document.getElementById('dslotInput_'+code).click(); }

function detectBranch(filename) {
  const lower = filename.toLowerCase();
  for (const [code, kws] of Object.entries(BRANCH_DETECT)) {
    if (kws.some(kw => lower.includes(kw))) return code;
  }
  return null;
}

function slotFilesChosen(slotCode, files) {
  if (!files || !files.length) return;
  for (const file of Array.from(files)) {
    const detected = detectBranch(file.name);
    const target = detected || slotCode;
    if (detected && detected !== slotCode) {
      addSlotFile(detected, file, true, 'weekly');
      showToast(`Auto-assigned → ${BRANCHES[detected].name}`);
    } else {
      addSlotFile(target, file, !!detected, 'weekly');
    }
  }
  checkWeeklyBtn();
}
// Keep old name as alias so drag-drop still works
function slotFileChosen(slotCode, file) { slotFilesChosen(slotCode, [file]); }
function dSlotFilesChosen(slotCode, files) {
  if (!files || !files.length) return;
  for (const file of Array.from(files)) {
    const detected = detectBranch(file.name);
    const target = detected || slotCode;
    if (detected && detected !== slotCode) {
      dAddSlotFile(detected, file, true);
      showToast(`Auto-assigned → ${BRANCHES[detected].name}`);
    } else {
      dAddSlotFile(target, file, !!detected);
    }
  }
  checkDailyBtn();
}
function dSlotFileChosen(slotCode, file) { dSlotFilesChosen(slotCode, [file]); }

function addSlotFile(code, file, auto, mode) {
  if (!Array.isArray(fileSlots[code])) fileSlots[code] = [];
  if (!fileSlots[code].find(f => f.name === file.name)) fileSlots[code].push(file);
  const slot = document.getElementById(`slot_${code}`);
  const drop = document.getElementById(`slotDrop_${code}`);
  const clr  = document.getElementById(`slotClear_${code}`);
  slot.classList.add('has-file');
  clr.style.display = 'block';
  const count = fileSlots[code].length;
  drop.innerHTML = `
    <span class="slot-icon" style="opacity:1">✅</span>
    <div class="slot-filename">${count} file${count>1?'s':''} queued</div>
    <div style="font-size:11px;color:var(--muted2);margin-top:3px;line-height:1.4">${fileSlots[code].map(f=>'• '+f.name).join('<br>')}</div>
    <div class="slot-auto-tag ${auto?'detected':''}"></div>`;
}

function dAddSlotFile(code, file, auto) {
  if (!Array.isArray(fileSlotsDaily[code])) fileSlotsDaily[code] = [];
  if (!fileSlotsDaily[code].find(f => f.name === file.name)) fileSlotsDaily[code].push(file);
  const slot = document.getElementById(`dslot_${code}`);
  const drop = document.getElementById(`dslotDrop_${code}`);
  const clr  = document.getElementById(`dslotClear_${code}`);
  slot.classList.add('has-file');
  clr.style.display = 'block';
  let existWarn = '';
  if (existingDaily[code] && existingDaily[code].size > 0) {
    existWarn = `<div class="slot-existing">⚠️ ${existingDaily[code].size} day(s) already in system</div>`;
    slot.classList.add('has-existing');
  }
  const count = fileSlotsDaily[code].length;
  drop.innerHTML = `
    <span class="slot-icon" style="opacity:1">✅</span>
    <div class="slot-filename">${count} file${count>1?'s':''} queued</div>
    <div style="font-size:11px;color:var(--muted2);margin-top:3px;line-height:1.4">${fileSlotsDaily[code].map(f=>'• '+f.name).join('<br>')}</div>
    <div class="slot-auto-tag ${auto?'detected':''}"></div>
    ${existWarn}`;
}

// Keep old name as alias for drag-drop
function setSlotFile(code, file, auto, mode) {
  if (mode === 'daily') dAddSlotFile(code, file, auto);
  else addSlotFile(code, file, auto, mode);
}

function clearSlot(code) {
  fileSlots[code] = [];
  resetSlot(code, 'weekly');
  checkWeeklyBtn();
}
function dClearSlot(code) {
  fileSlotsDaily[code] = [];
  resetSlot(code, 'daily');
  checkDailyBtn();
}
function resetSlot(code, mode) {
  const pre = mode==='daily' ? 'd' : '';
  const slot = document.getElementById(`${pre}slot_${code}`);
  const drop = document.getElementById(`${pre}slotDrop_${code}`);
  const clr  = document.getElementById(`${pre}slotClear_${code}`);
  slot.classList.remove('has-file','has-existing','dragover');
  clr.style.display = 'none';
  drop.innerHTML = `<span class="slot-icon">📊</span><div class="slot-hint">Click or drag & drop<br>.xlsx file here</div>`;
  const inp = document.getElementById(`${pre}slotInput_${code}`);
  if (inp) inp.value = '';
}

function checkWeeklyBtn() {
  const hasFile = BRANCH_KEYS.some(k => Array.isArray(fileSlots[k]) ? fileSlots[k].length > 0 : !!fileSlots[k]);
  const hasLabel = document.getElementById('weekLabel').value.trim().length > 0;
  document.getElementById('uploadWeeklyBtn').disabled = !(hasFile && hasLabel);
}
function checkDailyBtn() {
  document.getElementById('uploadDailyBtn').disabled = !BRANCH_KEYS.some(k => Array.isArray(fileSlotsDaily[k]) ? fileSlotsDaily[k].length > 0 : !!fileSlotsDaily[k]);
}

// ── DAILY STYLIST EXTRACTOR ──
function extractDailyStylists(rows, date, dayOfWeek, branchCode) {
  const BEAUTY_NAMES = new Set(['MIMI','GRACE','SHILA','KIM','KIMBERLY','REDA','CHONA']);
  const SKIP = new Set(['STAFF','TOTALS','TYPE','TYPE ','BUSINESS','TARA','ASISSTANTS','ASSISTANTS',
    'HAIR RETAIL SALES','TREATMENT SALES','COL TAKE AED','CBD TAKE AED','BEAUTY SALES',
    'BEAUTY RETAIL SALES','NET SALON TAKE','TOTAL CLIENTS','TOTAL','']);

  const stylistRows = [];

  // Find the name row — row where stylist names are column headers
  let nameRowIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const row = rows[i];
    const nonNull = row.filter(v => v !== null && v !== undefined && String(v).trim() !== '');
    if (nonNull.length >= 3 && typeof nonNull[0] === 'string' && nonNull[0].length > 1) {
      const first = String(nonNull[0]).trim().toUpperCase();
      if (!['MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY',
            'DATE','WEEK','BRANCH'].includes(first) && !SKIP.has(first)) {
        nameRowIdx = i;
        break;
      }
    }
  }
  if (nameRowIdx === -1) return [];

  // Build stylist → col index map
  const stylistCols = {};
  rows[nameRowIdx].forEach((cell, idx) => {
    const name = cell ? String(cell).trim() : '';
    const upper = name.toUpperCase();
    if (name && !SKIP.has(upper)) stylistCols[name] = idx;
  });

  // Find metric rows by label in col 0
  const labelRows = {};
  const TARGETS = ['REQUEST','REQ','SALON','NEW','REBOOKED','TOTAL','COLOUR','COL',
                   'HAIR SALES','HAIR SALES TAKE','BEAUTY SALES','BEAUTY SALES TAKE',
                   'RETAIL','TOTAL RETAIL','TREATMENT','TREATMENTS','AV.BILL','AVG BILL',
                   'REBOOKING %','COL%','NCR%'];
  for (let i = nameRowIdx + 1; i < rows.length; i++) {
    const lbl = rows[i][0] ? String(rows[i][0]).trim().toUpperCase() : '';
    if (TARGETS.includes(lbl) && labelRows[lbl] === undefined) labelRows[lbl] = i;
  }

  const get = (label, col) => {
    const idx = labelRows[label];
    if (idx === undefined || !rows[idx]) return 0;
    return parseFloat(String(rows[idx][col] || '').replace(/[^0-9.\-]/g,'')) || 0;
  };

  for (const [name, col] of Object.entries(stylistCols)) {
    const upper = name.toUpperCase();
    const isBeauty = BEAUTY_NAMES.has(upper);

    const total     = get('TOTAL', col) || get('TOTAL', col+1) || 0;
    const hairSales = get('HAIR SALES TAKE', col) || get('HAIR SALES', col) || 0;
    const beautySales = get('BEAUTY SALES TAKE', col) || get('BEAUTY SALES', col) || 0;

    if (total === 0 && hairSales === 0 && beautySales === 0) continue;

    const req      = get('REQUEST', col) || get('REQ', col) || 0;
    const salon    = get('SALON', col) || 0;
    const rebooked = get('REBOOKED', col) || 0;
    const newC     = get('NEW', col) || 0;
    const col_     = get('COLOUR', col) || get('COL', col) || 0;
    const retail   = get('TOTAL RETAIL', col) || get('RETAIL', col) || 0;
    const treatments = get('TREATMENTS', col) || get('TREATMENT', col) || 0;
    const avgBill  = get('AV.BILL', col) || get('AVG BILL', col) || 0;
    const rebookPct = total > 0 ? (rebooked / total) * 100 : 0;
    const ncrPct    = (req + salon) > 0 ? (req / (req + salon)) * 100 : 0;
    const colPct    = total > 0 ? (col_ / total) * 100 : 0;

    stylistRows.push({
      branch: branchCode,
      date,
      day_of_week: dayOfWeek,
      name: name.trim(),
      is_beauty: isBeauty,
      total: Math.round(total),
      req: Math.round(req),
      salon: Math.round(salon),
      new_c: Math.round(newC),
      rebooked: Math.round(rebooked),
      rebook_pct: +rebookPct.toFixed(2),
      hair_sales_net: +hairSales.toFixed(2),
      hair_sales: +hairSales.toFixed(2),
      beauty_sales: +beautySales.toFixed(2),
      avg_bill: +avgBill.toFixed(2),
      col: Math.round(col_),
      col_pct: +colPct.toFixed(2),
      retail: +retail.toFixed(2),
      treatments: +treatments.toFixed(2),
      ncr_pct: +ncrPct.toFixed(2),
    });
  }
  return stylistRows;
}

// ── XLSX PARSER: DAILY ──
async function parseXLSXDaily(file, branchCode) {
  const ab = await file.arrayBuffer();
  // Read WITHOUT cellDates — get raw serial numbers, handle dates ourselves
  const wb = XLSX.read(ab, { type:'array', cellDates:false });
  const results = [];

  // Convert Excel serial to YYYY-MM-DD (accounts for Excel 1900 leap year bug)
  function serialToDate(serial) {
    if (!serial || typeof serial !== 'number') return null;
    // Excel serial: days since Jan 1, 1900 (with +1 correction for leap year bug)
    const ms = (serial - 25569) * 86400 * 1000; // correct Excel serial to Unix
    const d = new Date(ms);
    const yr = d.getUTCFullYear();
    const mo = String(d.getUTCMonth()+1).padStart(2,'0');
    const dy = String(d.getUTCDate()).padStart(2,'0');
    return `${yr}-${mo}-${dy}`;
  }

  for (const sheetName of wb.SheetNames) {
    const upper = sheetName.toUpperCase();
    if (!DAY_SHEETS.includes(upper)) continue;
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, { header:1, defval:null });

    // Get date from A1
    let date = null;
    const cell0 = rows[0] && rows[0][0];
    if (typeof cell0 === 'number') {
      date = serialToDate(cell0);
    } else if (typeof cell0 === 'string' && cell0.includes('/')) {
      const p = cell0.split('/');
      if (p.length === 3) date = `${p[2]}-${p[1].padStart(2,'0')}-${p[0].padStart(2,'0')}`;
    } else if (typeof cell0 === 'string' && cell0.match(/\d{4}-\d{2}-\d{2}/)) {
      date = cell0.slice(0,10);
    }
    if (!date) continue;

    // Find summary w/o Tax
    let summaryRow=-1;
    for (let i=0;i<rows.length;i++){
      if(rows[i]&&rows[i][0]&&String(rows[i][0]).includes('w/o Tax')){summaryRow=i;break;}
    }
    if (summaryRow===-1) continue;

    const g=(r,c)=>{const row=rows[summaryRow+r];return row?(parseFloat(row[c])||0):0;};
    results.push({
      branch:branchCode, date, day_of_week:upper,
      hair_sales:g(2,3), retail_total:g(3,3), treatments_total:g(4,3),
      beauty_sales:g(5,3), beauty_retail:g(6,3), total:g(8,3),
      hair_clients_request:g(11,1), hair_clients_salon:g(12,1),
      hair_new:g(13,1), hair_ncr:g(14,1), hair_rebooked:g(15,1),
      beauty_request:g(11,3), beauty_salon:g(12,3),
      beauty_new:g(13,3), beauty_ncr:g(14,3), beauty_rebooked:g(15,3),
      new_clients:g(12,6), col_units:g(2,7), ker_units:g(3,7), ext_units:0,
    });
  }
  return results;
}

// ── UPLOAD WEEKLY ──
async function uploadAllWeekly() {
  const weekLabel = document.getElementById('weekLabel').value.trim();
  if (!weekLabel) { alert('Please enter a week label.'); return; }
  const toUpload = BRANCH_KEYS.filter(k => Array.isArray(fileSlots[k]) ? fileSlots[k].length > 0 : !!fileSlots[k]);
  if (!toUpload.length) { alert('Please add at least one XLSX file.'); return; }
  if (toUpload.includes('BAH')) { alert('Bahrain ledgers are not loaded here (BHD, 10% VAT, its own template). Take the Bahrain file out and upload again.'); return; }
  document.getElementById('uploadWeeklyBtn').disabled = true;
  document.getElementById('uploadWeeklyBtn').textContent = 'Uploading...';
  const prog = document.getElementById('uploadProgress');
  prog.style.display = 'block';
  prog.innerHTML = toUpload.map(code=>`
    <div class="prog-row">
      <span class="prog-branch">${BRANCHES[code].name}</span>
      <div class="prog-bar-track"><div class="prog-bar-fill" id="pb_${code}" style="background:${BRANCHES[code].color}"></div></div>
      <span class="prog-status pending" id="ps_${code}">Waiting…</span>
    </div>`).join('');
  let allOk=true;
  for (const code of toUpload) {
    document.getElementById('ps_'+code).textContent='Parsing…';
    document.getElementById('ps_'+code).className='prog-status loading';
    document.getElementById('pb_'+code).style.width='30%';
    try {
      const files = Array.isArray(fileSlots[code]) ? fileSlots[code] : [fileSlots[code]];
      // Upload each file in this slot as a separate weekly entry
      for (const singleFile of files) {
      const data = await parseXLSXWeekly(singleFile);
      document.getElementById('pb_'+code).style.width='60%';

      // ── RETAIL AUDIT BADGE ─────────────────────────────────
      // Surface where retail came from + flag mismatches before insert.
      const rd = data.summary && data.summary._retailDebug;
      if (rd) {
        const retailVal = data.summary.hairRetail || 0;
        let badge = '';
        if (retailVal === 0) {
          badge = `<div style="margin-top:4px;padding:6px 8px;background:rgba(239,68,68,.15);border-left:3px solid #ef4444;border-radius:4px;font-size:13px;color:#fca5a5">⚠️ <strong>${BRANCHES[code].name}:</strong> No retail detected (source: ${rd.source}). Check spreadsheet labels.</div>`;
        } else if (rd.mismatch) {
          const m = rd.mismatch;
          badge = `<div style="margin-top:4px;padding:6px 8px;background:rgba(251,191,36,.12);border-left:3px solid #fbbf24;border-radius:4px;font-size:13px;color:#fcd34d">⚠️ <strong>${BRANCHES[code].name}:</strong> Retail mismatch — daily AED ${(m.daily||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})} vs summary AED ${(m.summary||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})} (${m.pctDiff}% drift). Using daily total.</div>`;
        } else {
          badge = `<div style="margin-top:4px;padding:4px 8px;font-size:12px;color:var(--muted)">Retail: AED ${(retailVal||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})} (source: ${rd.source}, ${rd.daysWithRetail}/${rd.daysScanned} days)</div>`;
        }
        const psEl = document.getElementById('ps_'+code);
        if (psEl && psEl.parentElement) {
          // Append after the prog-row
          const audit = document.createElement('div');
          audit.id = 'audit_'+code;
          audit.innerHTML = badge;
          // Remove prior audit if re-uploading
          const prior = document.getElementById('audit_'+code);
          if (prior) prior.remove();
          psEl.parentElement.insertAdjacentElement('afterend', audit);
        }
      }

      await sb.from('weekly_data').delete().eq('branch',code).eq('week_label',weekLabel);
const {error} = await sb.from('weekly_data').insert({branch:code,week_label:weekLabel,data});
      if (error) throw error;
      document.getElementById('pb_'+code).style.width='100%';
      } // end files loop
      document.getElementById('ps_'+code).textContent=`✅ Done (${files.length} file${files.length>1?'s':''})`;
      document.getElementById('ps_'+code).className='prog-status ok';
    } catch(e) {
      document.getElementById('pb_'+code).style.width='100%';
      document.getElementById('pb_'+code).style.background='var(--bad)';
      document.getElementById('ps_'+code).textContent='❌ Failed';
      document.getElementById('ps_'+code).className='prog-status err';
      console.error(code,e); allOk=false;
    }
  }
  if (allOk) {
    showToast('✅ All weekly files uploaded!');
    document.getElementById('weekLabel').value='';
    BRANCH_KEYS.forEach(k=>{if(Array.isArray(fileSlots[k])?fileSlots[k].length:fileSlots[k])clearSlot(k);});
    // Hide faster if no audit warnings, slower if there are warnings to read
    const hasWarnings = document.querySelectorAll('[id^="audit_"]').length > 0;
    const hideDelay = hasWarnings ? 12000 : 2000;
    setTimeout(()=>{prog.style.display='none';prog.innerHTML='';},hideDelay);
  }
  document.getElementById('uploadWeeklyBtn').disabled=false;
  document.getElementById('uploadWeeklyBtn').textContent='Upload All';
  await loadData();
}

// ── WEEKEND TOTALS EXTRACTOR ──
function extractWeekendTotals(wb, branchCode, dailyRows) {
  function serialToDate(serial) {
    if (!serial || typeof serial !== 'number') return null;
    const ms = (serial - 25569) * 86400 * 1000;
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
  }
  function getSheetDate(sheetName) {
    const ws = wb.Sheets[sheetName];
    if (!ws) return null;
    const rows = XLSX.utils.sheet_to_json(ws, { header:1, defval:null });
    const cell0 = rows[0] && rows[0][0];
    if (typeof cell0 === 'number') return serialToDate(cell0);
    if (typeof cell0 === 'string' && cell0.includes('/')) {
      const p = cell0.split('/');
      if (p.length === 3) return `${p[2]}-${p[1].padStart(2,'0')}-${p[0].padStart(2,'0')}`;
    }
    return null;
  }
  const weekStart = getSheetDate('MONDAY');
  const weekEnd   = getSheetDate('SUNDAY');
  if (!weekStart || !weekEnd) return null;
  const { hairStaff, beautyStaff, summary } = parseWeekendSheet(wb);
  if (!hairStaff.length && !beautyStaff.length) return null;
  const hairClients    = hairStaff.reduce((s, st) => s + (st.rebookBase || st.total || 0), 0);
  const hairRebooked   = hairStaff.reduce((s, st) => s + (st.rebooked || 0), 0);
  const beautyClients  = beautyStaff.reduce((s, st) => s + (st.rebookBase || st.total || 0), 0);
  const beautyRebooked = beautyStaff.reduce((s, st) => s + (st.rebooked || 0), 0);
  const hairNcr        = (dailyRows || []).reduce((s, r) => s + (r.hair_ncr || 0), 0);
  // Per-category breakdown (from WEEKEND sheet parser)
  const hairNcrW   = hairStaff.reduce((s, st) => s + (st.newClientReq || 0), 0);
  const hairReq    = hairStaff.reduce((s, st) => s + (st.req || 0), 0);
  const hairSalon  = hairStaff.reduce((s, st) => s + (st.salon || 0), 0);
  const hairNew    = hairStaff.reduce((s, st) => s + (st.newC || 0), 0);
  const beautyNcr  = beautyStaff.reduce((s, st) => s + (st.newClientReq || 0), 0);
  const beautyReq  = beautyStaff.reduce((s, st) => s + (st.req || 0), 0);
  const beautySalon= beautyStaff.reduce((s, st) => s + (st.salon || 0), 0);
  const beautyNew  = beautyStaff.reduce((s, st) => s + (st.newC || 0), 0);
  return {
    branch:           branchCode,
    week_start:       weekStart,
    week_end:         weekEnd,
    hair_clients:     hairClients,
    hair_rebooked:    hairRebooked,
    beauty_clients:   beautyClients,
    beauty_rebooked:  beautyRebooked,
    total_clients:    hairClients + beautyClients,
    hair_ncr_weekend: hairNcrW,
    hair_req:         hairReq,
    hair_salon:       hairSalon,
    hair_new:         hairNew,
    beauty_ncr:       beautyNcr,
    beauty_req:       beautyReq,
    beauty_salon:     beautySalon,
    beauty_new:       beautyNew,
    net_take:        summary.netTake        || 0,
    hair_retail:     summary.hairRetail     || 0,
    treatments:      summary.treatmentSales || 0,
    col_take:        summary.colTake        || 0,
    beauty_sales:    summary.beautySales    || 0,
    hair_ncr:        hairNcr,
  };
}

// ── UPLOAD DAILY ──
async function uploadAllDaily() {
  const toUpload = BRANCH_KEYS.filter(k => Array.isArray(fileSlotsDaily[k]) ? fileSlotsDaily[k].length > 0 : !!fileSlotsDaily[k]);
  if (!toUpload.length) { alert('Please add at least one XLSX file.'); return; }
  if (toUpload.includes('BAH')) { alert('Bahrain ledgers are not loaded here (BHD, 10% VAT, its own template). Take the Bahrain file out and upload again.'); return; }
  const btn = document.getElementById('uploadDailyBtn');
  btn.disabled=true; btn.textContent='Uploading...';
  const prog = document.getElementById('uploadProgressDaily');
  prog.style.display='block';
  prog.innerHTML = toUpload.map(code=>`
    <div class="prog-row">
      <span class="prog-branch">${BRANCHES[code].name}</span>
      <div class="prog-bar-track"><div class="prog-bar-fill" id="dpb_${code}" style="background:${BRANCHES[code].color}"></div></div>
      <span class="prog-status pending" id="dps_${code}">Waiting…</span>
    </div>`).join('');
  let allOk=true;
  for (const code of toUpload) {
    document.getElementById('dps_'+code).textContent='Parsing…';
    document.getElementById('dps_'+code).className='prog-status loading';
    document.getElementById('dpb_'+code).style.width='20%';
    try {
      const files = Array.isArray(fileSlotsDaily[code]) ? fileSlotsDaily[code] : [fileSlotsDaily[code]];
      let totalDays = 0;
      for (const singleFile of files) {
        const dailyRows = await parseXLSXDaily(singleFile, code);
        if (!dailyRows.length) continue;
        document.getElementById('dpb_'+code).style.width='50%';
        document.getElementById('dps_'+code).textContent=`Uploading ${dailyRows.length} days…`;
        // Delete existing for same branch + dates (overwrite)
        const dates = dailyRows.map(r=>r.date);
        await sb.from('daily_data').delete().eq('branch',code).in('date',dates);
        const {error} = await sb.from('daily_data').insert(dailyRows);

        // Also extract + save per-stylist rows to daily_stylist_data
        const wb2 = XLSX.read(await singleFile.arrayBuffer(), { type:'array', cellDates:false });
        let allStylistRows = [];
        for (const sheetName of wb2.SheetNames) {
          const upper = sheetName.toUpperCase();
          if (!DAY_SHEETS.includes(upper)) continue;
          const ws2 = wb2.Sheets[sheetName];
          const sheetRows = XLSX.utils.sheet_to_json(ws2, { header:1, defval:null });
          const matchingDay = dailyRows.find(r => r.day_of_week === upper);
          if (!matchingDay) continue;
          const stylistRows = extractDailyStylists(sheetRows, matchingDay.date, upper, code);
          allStylistRows = allStylistRows.concat(stylistRows);
        }
        if (allStylistRows.length) {
          await sb.from('daily_stylist_data').delete().eq('branch',code).in('date',dates);
          await sb.from('daily_stylist_data').insert(allStylistRows);
        }
        const weekTotals = extractWeekendTotals(wb2, code, dailyRows);
        if (weekTotals) {
          await sb.from('weekly_totals').delete().eq('branch', code).eq('week_start', weekTotals.week_start);
          await sb.from('weekly_totals').insert(weekTotals);
        }
        if (error) throw error;
        totalDays += dailyRows.length;
      }
      if (totalDays === 0) throw new Error('No daily sheets found');
      document.getElementById('dpb_'+code).style.width='100%';
      document.getElementById('dps_'+code).textContent=`✅ ${totalDays} days (${files.length} file${files.length>1?'s':''})`;
      document.getElementById('dps_'+code).className='prog-status ok';
    } catch(e) {
      document.getElementById('dpb_'+code).style.width='100%';
      document.getElementById('dpb_'+code).style.background='var(--bad)';
      document.getElementById('dps_'+code).textContent='❌ Failed';
      document.getElementById('dps_'+code).className='prog-status err';
      console.error(code,e); allOk=false;
    }
  }
  if (allOk) {
    showToast('✅ All daily data uploaded!');
    BRANCH_KEYS.forEach(k=>{ if(Array.isArray(fileSlotsDaily[k]) ? fileSlotsDaily[k].length : fileSlotsDaily[k]) dClearSlot(k); });
    setTimeout(()=>{prog.style.display='none';prog.innerHTML='';},2000);
  }
  btn.disabled=false; btn.textContent='Upload All Daily Data';
  await loadDailyOverview();
}

// ── LOAD DATA ──
async function loadData(){
  const {data,error} = await sb.from('weekly_data').select('id,branch,week_label,uploaded_at').order('uploaded_at',{ascending:false});
  allData = (error||!data) ? [] : data;
  existingWeekly = {};
  BRANCH_KEYS.forEach(k => existingWeekly[k] = new Set());
  allData.forEach(d => existingWeekly[d.branch]?.add(d.week_label));
  renderBulkRename();
  renderColumns(); // openState is preserved — only undefined keys default to false
}

async function loadDailyOverview() {
  const {data,error} = await sb.from('daily_data')
    .select('id,branch,date,day_of_week,total,hair_sales,beauty_sales')
    .order('date',{ascending:false});

  existingDaily = {};
  BRANCH_KEYS.forEach(k => existingDaily[k] = new Set());
  if (data) data.forEach(d => existingDaily[d.branch]?.add(d.date));

  const container = document.getElementById('dailyOverview');
  if (error||!data||!data.length) {
    container.innerHTML='<div style="font-size:14px;color:var(--muted2);padding:8px 0">No daily data uploaded yet.</div>';
    return;
  }

  // Group by branch → year → month → week
  const byBranch={};
  data.forEach(d=>{
    if(!byBranch[d.branch])byBranch[d.branch]=[];
    byBranch[d.branch].push(d);
  });

  // Get Monday of week for a date string
  function getMondayOf(dateStr) {
    const d = new Date(dateStr+'T00:00:00Z');
    const day = d.getUTCDay(); // 0=Sun,1=Mon...6=Sat
    const diff = day === 0 ? -6 : 1 - day; // adjust to Monday
    const mon = new Date(d);
    mon.setUTCDate(d.getUTCDate() + diff);
    return mon.toISOString().split('T')[0];
  }
  function getSundayOf(mondayStr) {
    const d = new Date(mondayStr+'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + 6);
    return d.toISOString().split('T')[0];
  }
  function fmtShort(dateStr) {
    const d = new Date(dateStr+'T00:00:00Z');
    return d.toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
  }

  const MONTHS_FULL=['January','February','March','April','May','June','July','August','September','October','November','December'];

  container.innerHTML=`<div class="daily-grid">${
    BRANCH_KEYS.filter(k=>byBranch[k]).map(k=>{
      const rows=byBranch[k];
      const grandTotal=rows.reduce((s,r)=>s+(r.total||0),0);

      // Build year→month→week structure
      const byYear={};
      rows.forEach(r=>{
        const d=new Date(r.date+'T00:00:00Z');
        const yr=d.getUTCFullYear();
        const mo=d.getUTCMonth(); // 0-11
        const wk=getMondayOf(r.date);
        if(!byYear[yr])byYear[yr]={};
        if(!byYear[yr][mo])byYear[yr][mo]={};
        if(!byYear[yr][mo][wk])byYear[yr][mo][wk]=[];
        byYear[yr][mo][wk].push(r);
      });

      const years=Object.keys(byYear).sort((a,b)=>b-a);
      const DAY_ORDER=['MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY'];

      return `
        <div class="daily-branch-card" id="card_${k}">
          <div class="daily-branch-name">${BRANCHES[k].name}</div>
          <div class="daily-accent" style="background:${BRANCHES[k].color}"></div>
          <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:8px;align-items:center">
            <span style="color:var(--muted)">${rows.length} days total</span>
            <span style="color:var(--good);font-weight:700">AED ${(grandTotal||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</span>
          </div>
          <!-- BULK DELETE BAR -->
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px">
            <input type="checkbox" id="selAll_${k}" onchange="toggleSelectAll('${k}',this.checked)" title="Select all">
            <span style="font-size:12px;color:var(--muted);letter-spacing:0.06em;text-transform:uppercase">Select All</span>
            <button class="bulk-delete-btn" id="bulkDel_${k}" style="display:none;margin-left:auto" onclick="bulkDeleteBranch('${k}')">🗑 Delete Selected</button>
          </div>
          <!-- YEAR → MONTH → WEEK TREE -->
          <div style="max-height:380px;overflow-y:auto">
            ${years.map(yr=>{
              const yrRows=Object.values(byYear[yr]).flatMap(m=>Object.values(m).flat());
              const yrTotal=yrRows.reduce((s,r)=>s+(r.total||0),0);
              const yrIds=yrRows.map(r=>r.id);
              const yrKey=`dy_${k}_${yr}`;
              return `
                <div style="margin-bottom:6px">
                  <div style="display:flex;align-items:center;gap:4px">
                    <div onclick="toggleDailySection('${yrKey}')" style="flex:1;display:flex;justify-content:space-between;align-items:center;padding:5px 8px;background:var(--surface);border-radius:7px;cursor:pointer;font-size:13px;font-weight:700;color:var(--text);border:1px solid var(--border2)">
                      <span>${yr}</span>
                      <span style="color:var(--good);font-size:12px">AED ${(yrTotal||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</span>
                    </div>
                    <button class="btn-danger" style="padding:3px 7px;font-size:12px;flex-shrink:0" title="Delete entire year" onclick="deleteGroup(${JSON.stringify(yrIds)},'${yr} (${yrRows.length} days)')">🗑</button>
                  </div>
                  <div id="${yrKey}" style="display:none;margin-left:8px;margin-top:4px">
                    ${Object.keys(byYear[yr]).sort((a,b)=>b-a).map(mo=>{
                      const moRows=Object.values(byYear[yr][mo]).flat();
                      const moTotal=moRows.reduce((s,r)=>s+(r.total||0),0);
                      const moIds=moRows.map(r=>r.id);
                      const moKey=`dy_${k}_${yr}_${mo}`;
                      return `
                        <div style="margin-bottom:4px">
                          <div style="display:flex;align-items:center;gap:4px">
                            <div onclick="toggleDailySection('${moKey}')" style="flex:1;display:flex;justify-content:space-between;align-items:center;padding:4px 8px;background:var(--surface2);border-radius:6px;cursor:pointer;font-size:13px;color:var(--muted);border:1px solid var(--border2)">
                              <span style="font-weight:600">${MONTHS_FULL[parseInt(mo)]}</span>
                              <span style="color:var(--good);font-size:12px">AED ${(moTotal||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})} · ${moRows.length}d</span>
                            </div>
                            <button class="btn-danger" style="padding:3px 7px;font-size:12px;flex-shrink:0" title="Delete entire month" onclick="deleteGroup(${JSON.stringify(moIds)},'${MONTHS_FULL[parseInt(mo)]} ${yr} (${moRows.length} days)')">🗑</button>
                          </div>
                          <div id="${moKey}" style="display:none;margin-left:8px;margin-top:2px">
                            ${Object.keys(byYear[yr][mo]).sort((a,b)=>b.localeCompare(a)).map(wk=>{
                              const wkRows=byYear[yr][mo][wk];
                              const wkTotal=wkRows.reduce((s,r)=>s+(r.total||0),0);
                              const wkIds=wkRows.map(r=>r.id);
                              const sun=getSundayOf(wk);
                              const wkKey=`dy_${k}_${yr}_${mo}_${wk}`;
                              const sorted=[...wkRows].sort((a,b)=>DAY_ORDER.indexOf(a.day_of_week)-DAY_ORDER.indexOf(b.day_of_week));
                              return `
                                <div style="margin-bottom:3px">
                                  <div style="display:flex;align-items:center;gap:4px">
                                    <div onclick="toggleDailySection('${wkKey}')" style="flex:1;display:flex;justify-content:space-between;align-items:center;padding:3px 8px;border-radius:5px;cursor:pointer;font-size:12px;color:var(--muted2);border-bottom:1px solid var(--border2)">
                                      <span>Week: ${fmtShort(wk)} – ${fmtShort(sun)}</span>
                                      <span style="color:var(--good)">AED ${(wkTotal||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})} · ${wkRows.length}d</span>
                                    </div>
                                    <button class="btn-danger" style="padding:3px 7px;font-size:12px;flex-shrink:0" title="Delete entire week" onclick="deleteGroup(${JSON.stringify(wkIds)},'week ${fmtShort(wk)}–${fmtShort(sun)} (${wkRows.length} days)')">🗑</button>
                                  </div>
                                  <div id="${wkKey}" style="display:none">
                                    ${sorted.map(r=>`
                                      <div class="daily-record" id="rec_${r.id}">
                                        <input type="checkbox" class="rec-cb cb_${k}" data-id="${r.id}" onchange="onRecordCheck('${k}')">
                                        <div style="flex:1;min-width:0">
                                          <div class="daily-record-date">${r.date}</div>
                                          <div class="daily-record-day">${r.day_of_week}</div>
                                        </div>
                                        <div class="daily-record-total" style="font-size:12px">AED ${(r.total||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</div>
                                        <div class="daily-record-actions">
                                          <button class="btn-dl" onclick="downloadDailyRecord('${r.id}','${r.branch}','${r.date}')" title="Download">↓</button>
                                          <button class="btn-danger" onclick="deleteDailyRecord('${r.id}','${r.date}')" title="Delete">✕</button>
                                        </div>
                                      </div>`).join('')}
                                  </div>
                                </div>`;
                            }).join('')}
                          </div>
                        </div>`;
                    }).join('')}
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>`;
    }).join('')
  }</div>`;
}

function toggleDailySection(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

function toggleSelectAll(branchCode, checked) {
  document.querySelectorAll(`.cb_${branchCode}`).forEach(cb => cb.checked = checked);
  onRecordCheck(branchCode);
}

function onRecordCheck(branchCode) {
  const checked = [...document.querySelectorAll(`.cb_${branchCode}`)].filter(cb => cb.checked);
  const btn = document.getElementById(`bulkDel_${branchCode}`);
  const selAll = document.getElementById(`selAll_${branchCode}`);
  const all = document.querySelectorAll(`.cb_${branchCode}`).length;
  if (btn) {
    btn.style.display = checked.length > 0 ? 'inline-block' : 'none';
    btn.textContent = `🗑 Delete ${checked.length}`;
  }
  if (selAll) selAll.indeterminate = checked.length > 0 && checked.length < all;
}

async function bulkDeleteBranch(branchCode) {
  const checked = [...document.querySelectorAll(`.cb_${branchCode}:checked`)];
  if (!checked.length) return;
  const ids = checked.map(cb => cb.dataset.id);
  openModal({
    title: `Delete ${ids.length} Records?`,
    sub: `This will permanently delete ${ids.length} daily record(s) for ${BRANCHES[branchCode].name}. Cannot be undone.`,
    confirmText: `🗑 Delete ${ids.length} Records`,
    danger: true,
    onConfirm: async () => {
      closeModal();
      // Delete in batches of 50
      for (let i=0; i<ids.length; i+=50) {
        await sb.from('daily_data').delete().in('id', ids.slice(i,i+50));
      }
      showToast(`🗑 ${ids.length} records deleted`);
      await loadDailyOverview();
    }
  });
}

// ── DELETE / DOWNLOAD ──
async function deleteGroup(ids, label) {
  openModal({
    title: `Delete ${label}?`,
    sub: `This will permanently delete all ${ids.length} records. Cannot be undone.`,
    confirmText: `🗑 Delete All`,
    danger: true,
    onConfirm: async () => {
      closeModal();
      for (let i=0; i<ids.length; i+=50) {
        await sb.from('daily_data').delete().in('id', ids.slice(i,i+50));
      }
      showToast(`🗑 ${ids.length} records deleted`);
      await loadDailyOverview();
    }
  });
}

async function deleteDailyRecord(id, date) {
  openModal({
    title: 'Delete Daily Record?',
    sub: `This will permanently delete the record for ${date}. This cannot be undone.`,
    confirmText: '🗑 Delete',
    danger: true,
    onConfirm: async () => {
      closeModal();
      await sb.from('daily_data').delete().eq('id',id);
      showToast('🗑 Record deleted');
      await loadDailyOverview();
    }
  });
}

async function downloadDailyRecord(id, branch, date) {
  const {data,error} = await sb.from('daily_data').select('*').eq('id',id).single();
  if (error||!data) { showToast('❌ Download failed'); return; }
  const rows=[
    ['Branch','Date','Day','Hair Sales','Retail','Treatments','Beauty Sales','Beauty Retail','Total','Hair Req','Hair Salon','Hair New','Hair NCR','Hair Rebooked','Beauty Req','Beauty Salon','Beauty New','Beauty Rebooked','New Clients','COL Units','KER Units'],
    [data.branch,data.date,data.day_of_week,data.hair_sales,data.retail_total,data.treatments_total,data.beauty_sales,data.beauty_retail,data.total,data.hair_clients_request,data.hair_clients_salon,data.hair_new,data.hair_ncr,data.hair_rebooked,data.beauty_request,data.beauty_salon,data.beauty_new,data.beauty_rebooked,data.new_clients,data.col_units,data.ker_units]
  ];
  const csv=rows.map(r=>r.join(',')).join('\n');
  const blob=new Blob([csv],{type:'text/csv'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url; a.download=`${branch}_${date}.csv`; a.click();
  URL.revokeObjectURL(url);
  showToast('✅ Downloaded!');
}

async function deleteWeek(id) {
  openModal({
    title: 'Delete Weekly Entry?',
    sub: 'This will permanently delete this weekly upload. Cannot be undone.',
    confirmText: '🗑 Delete',
    danger: true,
    onConfirm: async () => {
      closeModal();
      await sb.from('weekly_data').delete().eq('id',id);
      showToast('🗑 Entry deleted');
      await loadData();
    }
  });
}

async function downloadWeekly(id, branch, label) {
  const {data,error} = await sb.from('weekly_data').select('*').eq('id',id).single();
  if (error||!data) { showToast('❌ Download failed'); return; }
  const json = JSON.stringify(data.data, null, 2);
  const blob = new Blob([json], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href=url; a.download=`${branch}_${label.replace(/[^a-z0-9]/gi,'_')}.json`; a.click();
  URL.revokeObjectURL(url);
  showToast('✅ Downloaded!');
}

// ── BULK RENAME ──
function renderBulkRename() {
  const labelMap={};
  allData.forEach(d=>{if(!labelMap[d.week_label])labelMap[d.week_label]=[];labelMap[d.week_label].push({id:d.id,branch:d.branch});});
  const sorted=Object.keys(labelMap).sort((a,b)=>{
    const aL=Math.max(...labelMap[a].map(r=>new Date(allData.find(d=>d.id===r.id)?.uploaded_at||0)));
    const bL=Math.max(...labelMap[b].map(r=>new Date(allData.find(d=>d.id===r.id)?.uploaded_at||0)));
    return bL-aL;
  });
  const container=document.getElementById('bulkWeekList');
  if(!sorted.length){container.innerHTML='<div style="font-size:14px;color:var(--muted2);padding:12px 0">No data uploaded yet.</div>';return;}
  container.innerHTML=sorted.map(lbl=>{
    const rows=labelMap[lbl];
    const names=rows.map(r=>BRANCHES[r.branch]?.name||r.branch).join(', ');
    const safeId='bwr_'+btoa(encodeURIComponent(lbl)).replace(/[^a-zA-Z0-9]/g,'').slice(0,16);
    const safeVal=lbl.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
    return `
      <div class="bulk-week-row" id="${safeId}">
        <div style="flex:1;min-width:0">
          <div class="bulk-week-label" id="blbl_${safeId}">${lbl}</div>
          <div class="bulk-week-count">${rows.length} branch${rows.length>1?'es':''}: ${names}</div>
          <div class="bulk-inline-edit" id="bedit_${safeId}">
            <input type="text" value="${safeVal}" id="binp_${safeId}" onkeydown="if(event.key==='Escape')cancelBulkEdit('${safeId}')">
            <button class="bulk-save-btn" onclick="requestBulkSave('${safeId}')">💾 Save All</button>
            <button class="bulk-cancel-btn" onclick="cancelBulkEdit('${safeId}')">Cancel</button>
          </div>
        </div>
        <button class="bulk-edit-btn" id="bebtn_${safeId}" onclick="startBulkEdit('${safeId}')">✏️ Rename</button>
      </div>`;
  }).join('');
  window._bulkLabelMap=labelMap;
}
function startBulkEdit(id){document.getElementById('bedit_'+id).style.display='flex';document.getElementById('bebtn_'+id).style.display='none';document.getElementById('binp_'+id).focus();document.getElementById('binp_'+id).select();}
function cancelBulkEdit(id){document.getElementById('bedit_'+id).style.display='none';document.getElementById('bebtn_'+id).style.display='inline-block';}
function requestBulkSave(safeId){
  const newVal=document.getElementById('binp_'+safeId).value.trim();
  const oldVal=document.getElementById('blbl_'+safeId).textContent.trim();
  if(!newVal||newVal===oldVal){cancelBulkEdit(safeId);return;}
  const rows=window._bulkLabelMap[oldVal]||[];
  const names=rows.map(r=>BRANCHES[r.branch]?.name||r.branch).join(', ');
  openModal({
    title:'Rename Across All Branches?',
    sub:'This will update the week label for all branches listed below.',
    showChange:true, from:oldVal, to:newVal, branches:'📍 Affects: '+names,
    confirmText:'💾 Save All',
    onConfirm:async()=>{
      closeModal();
      const {error}=await sb.from('weekly_data').update({week_label:newVal}).in('id',rows.map(r=>r.id));
      if(error){alert('Save failed: '+error.message);return;}
      showToast(`✅ Renamed across ${rows.length} branch${rows.length>1?'es':''}!`);
      await loadData();
    }
  });
}

// ── COLUMNS ──
function renderColumns() {
  const grid=document.getElementById('branchesGrid');
  grid.innerHTML=Object.entries(BRANCHES).map(([code,info])=>{
    const rows=allData.filter(d=>d.branch===code);
    const byYear={};
    rows.forEach(d=>{
      const yr=extractYear(d.week_label,d.uploaded_at);
      const mo=extractMonth(d.week_label,d.uploaded_at);
      if(!byYear[yr])byYear[yr]={};
      if(!byYear[yr][mo])byYear[yr][mo]=[];
      byYear[yr][mo].push(d);
    });
    // Sort each month's entries newest first by uploaded_at
    Object.keys(byYear).forEach(yr=>{
      Object.keys(byYear[yr]).forEach(mo=>{
        byYear[yr][mo].sort((a,b)=>new Date(b.uploaded_at)-new Date(a.uploaded_at));
      });
    });
    const years=Object.keys(byYear).sort((a,b)=>b-a);
    return `
      <div class="branch-col">
        <div class="branch-col-header">
          <div class="branch-col-name">${info.name}</div>
          <div class="branch-col-sub">${info.sub}</div>
          <div class="branch-col-accent" style="background:${info.color}"></div>
          <div style="display:flex;align-items:center;gap:8px;margin-top:8px">
            <input type="checkbox" id="wSelAll_${code}" onchange="toggleWeekSelectAll('${code}',this.checked)" title="Select all" style="width:13px;height:13px;accent-color:var(--accent);cursor:pointer">
            <label for="wSelAll_${code}" style="font-size:12px;color:var(--muted);cursor:pointer;letter-spacing:0.08em;text-transform:uppercase">Select All</label>
            <button class="bulk-delete-btn" id="wBulkDel_${code}" style="display:none;margin-left:auto" onclick="bulkDeleteWeekly('${code}')">🗑 Delete Selected</button>
          </div>
        </div>
        <div class="branch-col-body">
          ${rows.length===0?'<div class="empty-col">No uploads yet</div>':
            years.map(yr=>{
              const yrKey=code+'_'+yr;
              if(openState[yrKey]===undefined)openState[yrKey]=false;
              const yrOpen=openState[yrKey];
              const moKeys=Object.keys(byYear[yr]).sort((a,b)=>MONTH_ORDER.indexOf(b)-MONTH_ORDER.indexOf(a));
              return `<div class="year-section">
                <div class="year-toggle" onclick="toggleSection('${yrKey}')"><span>${yr}</span><span class="year-arrow ${yrOpen?'open':''}">▼</span></div>
                <div id="ys_${yrKey}" style="display:${yrOpen?'block':'none'}">
                  ${moKeys.map(mo=>{
                    const moKey=yrKey+'_'+mo;
                    if(openState[moKey]===undefined)openState[moKey]=false;
                    const moOpen=openState[moKey];
                    const moRows=byYear[yr][mo];
                    return `<div class="month-section">
                      <div class="month-toggle" onclick="toggleSection('${moKey}')">
                        <span>${mo}<span class="month-count">(${moRows.length})</span></span>
                        <span class="month-arrow ${moOpen?'open':''}">▼</span>
                      </div>
                      <div id="ms_${moKey}" style="display:${moOpen?'block':'none'}">
                        <div class="weeks-list">${renderWeekGroupsHTML(code, moRows, moKey)}</div>
                      </div>
                    </div>`;
                  }).join('')}
                </div>
              </div>`;
            }).join('')}
        </div>
      </div>`;
  }).join('');
}

function extractWeekRange(label) {
  // Try to extract start date from label like "Apr 2026 Week 4 (20–26)" or "Apr 2026 Week 3 (13-19)"
  if (!label) return null;
  const rangeMatch = label.match(/\((\d{1,2})[–\-—](\d{1,2})\)/);
  const monthMatch = label.match(/(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)/i);
  const yearMatch = label.match(/20\d\d/);
  if (rangeMatch && monthMatch && yearMatch) {
    const MONTH_MAP = {jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
    const mo = MONTH_MAP[monthMatch[1].toLowerCase()];
    const yr = parseInt(yearMatch[0]);
    const startDay = parseInt(rangeMatch[1]);
    return new Date(Date.UTC(yr, mo, startDay));
  }
  return null;
}

function renderWeekGroupsHTML(branchCode, moRows, moKey) {
  // Group by week range derived from label
  const weekMap = {};
  moRows.forEach(w => {
    const d = extractWeekRange(w.week_label);
    // Use the label itself as the week group key if we can't parse a date
    const wkKey = d ? d.toISOString().split('T')[0] : ('label:' + w.week_label);
    if (!weekMap[wkKey]) weekMap[wkKey] = { label: w.week_label, date: d, rows: [] };
    weekMap[wkKey].rows.push(w);
  });

  const wkKeys = Object.keys(weekMap).sort((a, b) => {
    const dA = weekMap[a].date, dB = weekMap[b].date;
    if (dA && dB) return dB - dA;
    return b.localeCompare(a);
  });

  // If only 1 week group OR all are unparseable, just render flat
  if (wkKeys.length <= 1) return moRows.map(w => weekItemHTML(w)).join('');

  return wkKeys.map(wkKey => {
    const grp = weekMap[wkKey];
    const subKey = moKey + '_wk_' + wkKey.replace(/[^a-zA-Z0-9]/g,'_');
    if (openState[subKey] === undefined) openState[subKey] = false;
    const isOpen = openState[subKey];
    return `<div style="margin-bottom:3px">
      <div onclick="toggleSection('${subKey}')" style="display:flex;justify-content:space-between;align-items:center;padding:4px 8px;border-radius:6px;cursor:pointer;font-size:12px;color:var(--muted2);border-bottom:1px solid var(--border2)">
        <span style="font-weight:600">${grp.label}</span>
        <span style="display:flex;align-items:center;gap:6px">
          <span style="color:var(--muted2)">${grp.rows.length} file${grp.rows.length>1?'s':''}</span>
          <span class="month-arrow ${isOpen?'open':''}">▼</span>
        </span>
      </div>
      <div id="ys_${subKey}" style="display:${isOpen?'block':'none'};margin-left:4px">
        ${grp.rows.map(w => weekItemHTML(w)).join('')}
      </div>
    </div>`;
  }).join('');
}

function weekItemHTML(w) {
  const date=new Date(w.uploaded_at).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
  return `
    <div class="week-item" id="item_${w.id}">
      <div class="week-row">
        <input type="checkbox" class="week-cb wcb_${w.branch}" data-id="${w.id}" onchange="onWeekCheck('${w.branch}')" style="width:13px;height:13px;accent-color:var(--accent);cursor:pointer;flex-shrink:0;margin-right:6px">
        <div style="flex:1"><div class="week-label-text">${w.week_label}</div><div class="week-date">${date}</div></div>
        <div class="week-actions">
          <button class="icon-btn dl" title="Download" onclick="downloadWeekly('${w.id}','${w.branch}','${w.week_label}')">↓</button>
          <button class="icon-btn del" title="Delete" onclick="deleteWeek('${w.id}')">✕</button>
        </div>
      </div>
    </div>`;
}
function toggleWeekSelectAll(branchCode, checked) {
  document.querySelectorAll(`.wcb_${branchCode}`).forEach(cb => cb.checked = checked);
  onWeekCheck(branchCode);
}
function onWeekCheck(branchCode) {
  const checked = [...document.querySelectorAll(`.wcb_${branchCode}`)].filter(cb => cb.checked);
  const btn = document.getElementById(`wBulkDel_${branchCode}`);
  const selAll = document.getElementById(`wSelAll_${branchCode}`);
  const all = document.querySelectorAll(`.wcb_${branchCode}`).length;
  if (btn) { btn.style.display = checked.length > 0 ? 'inline-block' : 'none'; btn.textContent = `🗑 Delete ${checked.length}`; }
  if (selAll) selAll.indeterminate = checked.length > 0 && checked.length < all;
}
async function bulkDeleteWeekly(branchCode) {
  const checked = [...document.querySelectorAll(`.wcb_${branchCode}:checked`)];
  if (!checked.length) return;
  const ids = checked.map(cb => cb.dataset.id);
  openModal({
    title: `Delete ${ids.length} Weekly Entries?`,
    sub: `This will permanently delete ${ids.length} weekly upload(s) for ${BRANCHES[branchCode].name}. Cannot be undone.`,
    confirmText: `🗑 Delete ${ids.length}`,
    danger: true,
    onConfirm: async () => {
      closeModal();
      for (let i=0; i<ids.length; i+=50) {
        await sb.from('weekly_data').delete().in('id', ids.slice(i,i+50));
      }
      showToast(`🗑 ${ids.length} weekly entries deleted`);
      await loadData();
    }
  });
}

function collapseAll(){
  // Set all known open states to false
  Object.keys(openState).forEach(k => openState[k] = false);
  // Directly hide ALL ys_ and ms_ elements in the DOM regardless of openState
  document.querySelectorAll('[id^="ys_"],[id^="ms_"]').forEach(el => {
    el.style.display = 'none';
  });
  // Remove all open classes from arrows
  document.querySelectorAll('.year-arrow,.month-arrow').forEach(a => a.classList.remove('open'));
}

function toggleBulkRename() {
  const body  = document.getElementById('bulkRenameBody');
  const btn   = document.getElementById('bulkRenameArrow');
  const isOpen = body.style.maxHeight !== '0px' && body.style.maxHeight !== '';
  if (isOpen) {
    body.style.maxHeight = '0';
    btn.textContent = 'Expand All ▼';
  } else {
    body.style.maxHeight = body.scrollHeight + 'px';
    btn.textContent = 'Collapse All ▲';
  }
}

function toggleSection(key){
  openState[key]=!openState[key];
  const el=document.getElementById('ys_'+key)||document.getElementById('ms_'+key);
  if(!el)return;
  el.style.display=openState[key]?'block':'none';
  const arrow=el.previousElementSibling&&el.previousElementSibling.querySelector('.year-arrow,.month-arrow');
  if(arrow)arrow.classList.toggle('open',openState[key]);
}

// ── HELPERS ──
function extractYear(label,uploaded_at){const m=label&&label.match(/20\d\d/);if(m)return m[0];return uploaded_at?new Date(uploaded_at).getFullYear().toString():'2026';}
function extractMonth(label,uploaded_at){
  if(!label)return uploaded_at?new Date(uploaded_at).toLocaleDateString('en-GB',{month:'short'}):'—';
  const u=label.toUpperCase().replace(/\s+/g,' ');
  const months={JAN:'Jan',FEB:'Feb',MAR:'Mar',APR:'Apr',MAY:'May',JUN:'Jun',JUL:'Jul',AUG:'Aug',SEP:'Sep',OCT:'Oct',NOV:'Nov',DEC:'Dec'};
  const found=u.match(/(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)/g);
  if(found)return months[found[found.length-1]];
  return uploaded_at?new Date(uploaded_at).toLocaleDateString('en-GB',{month:'short'}):'—';
} 
// ── MODAL ──
let _modalCb=null;
function openModal({title,sub,showChange,from,to,branches,confirmText,danger,onConfirm}){
  document.getElementById('modalTitle').textContent=title;
  document.getElementById('modalSub').textContent=sub;
  const chg=document.getElementById('modalChange');
  if(showChange){chg.style.display='block';document.getElementById('modalFrom').textContent=from;document.getElementById('modalTo').textContent=to;document.getElementById('modalBranches').textContent=branches||'';}
  else chg.style.display='none';
  const btn=document.getElementById('modalConfirmBtn');
  btn.textContent=confirmText||'Confirm';
  btn.className='modal-confirm'+(danger?' danger':'');
  _modalCb=onConfirm;
  btn.onclick=()=>{if(_modalCb)_modalCb();};
  document.getElementById('confirmModal').classList.add('open');
}
function closeModal(){document.getElementById('confirmModal').classList.remove('open');_modalCb=null;}
window.addEventListener('DOMContentLoaded',function(){
  document.getElementById('confirmModal').addEventListener('click',function(e){if(e.target===this)closeModal();});
});

// ── TOAST ──
function showToast(msg){
  const t=document.getElementById('toast');
  t.textContent=msg;t.style.opacity='1';
  clearTimeout(t._h);
  t._h=setTimeout(()=>t.style.opacity='0',2500);
}

function parseCSV(text) {
  const lines = text.split('\n').filter(l => l.trim());
  const headers = lines[0].split(',');

  return lines.slice(1).map(line => {
    const values = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);
    const obj = {};
    headers.forEach((h, i) => obj[h.trim()] = values[i]?.trim());
    return obj;
  });
}

async function uploadOpsData() {
  const prodFile = document.getElementById('prodFile').files[0];

  if (!prodFile) {
    alert('Upload a Product Usage CSV file.');
    return;
  }

  const text = await prodFile.text();
  const rows = parseCSV(text);

  const clean = rows.map(r => ({
    date: r.date || null,
    staff_name: r.staff_name,
    product: r.product,
    category: r.category,
    brand: r.brand,
    qty: Number(r.qty)
  }));

  const { error: prodErr } = await sb.from('product_usage').insert(clean);
  if (prodErr) {
    console.error(prodErr);
    alert('Product upload failed');
    return;
  }

  alert('Uploaded successfully.');
}

function computeUtilisation(data) {
  const totalAvail = data.reduce((s,r)=>s+Number(r.available_hours||0),0);
  const totalUsed  = data.reduce((s,r)=>s+Number(r.utilisation_hours||0),0);
  return totalAvail ? (totalUsed / totalAvail) * 100 : 0;
}

function computeByRole(data, role) {
  const filtered = data.filter(r => r.role === role);
  return computeUtilisation(filtered);
}

// ── SERVICE DATA UPLOAD ──────────────────────────────────────
// Two Phorest exports land here, auto-detected per sheet, any mix of files:
//   1. Transaction format (the original): one workbook, sheets KCA/SAA/MC/AQ,
//      fixed columns [date serial, ?, client, service, category, amount].
//      → service_data (per-row dates + client names; also feeds Top Clients).
//   2. "Top Services" summary report: one sheet per branch, header row
//      # / Category / Description / Qty / Price / Time (hrs) / Revenue / Profit,
//      no dates, no clients — Phorest exports it as .xls 97, .xlsx or PDF.
//      → top_services (aggregates; Service Rankings falls back to this feed).
//   The summary must NEVER be written into service_data: the yearly wipe there
//   would delete the transaction rows (and with them the Top Clients data).
// Accepts .xlsx, .xls (97 workbook — SheetJS reads BIFF natively), .csv and
// .pdf, multiple files at once, branch detected from sheet name or filename.

let svcQueue = [];

function svcFilesChosen(fileList) {
  if (!fileList || !fileList.length) return;
  for (const f of Array.from(fileList)) {
    if (!/\.(xlsx|xls|csv|pdf)$/i.test(f.name)) { showToast(`Skipped ${f.name} — not xlsx/xls/csv/pdf`); continue; }
    if (!svcQueue.some(q => q.name === f.name && q.size === f.size)) svcQueue.push(f);
  }
  const match = svcQueue.map(f => f.name.match(/20\d\d/)).find(Boolean);
  if (match) {
    const inp = document.getElementById('svc-year-inp');
    if (inp) inp.value = match[0];
  }
  // Default the report period to Jan 1 → today so a YTD export needs no typing.
  const yr = parseInt(document.getElementById('svc-year-inp')?.value) || new Date().getFullYear();
  const pf = document.getElementById('svc-period-from');
  const pt = document.getElementById('svc-period-to');
  if (pf && !pf.value) pf.value = `${yr}-01-01`;
  if (pt && !pt.value) {
    const t = new Date();
    pt.value = yr === t.getFullYear()
      ? `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`
      : `${yr}-12-31`;
  }
  svcRenderQueue();
  const finp = document.getElementById('svcFileInput');
  if (finp) finp.value = '';
}

function svcRemoveFile(i) { svcQueue.splice(i, 1); svcRenderQueue(); }

function svcRenderQueue() {
  const nameEl = document.getElementById('svc-filename');
  if (nameEl) {
    if (!svcQueue.length) { nameEl.textContent = 'No file selected'; nameEl.style.color = ''; }
    else {
      nameEl.style.color = '';
      nameEl.innerHTML = svcQueue.map((f, i) => {
        const b = detectBranch(f.name);
        return `<span class="svc-file-row">
          <span>${escSvc(f.name)}</span>
          <span class="svc-branch-badge${b ? '' : ' unknown'}">${b || 'branch?'}</span>
          <button type="button" class="svc-remove-btn" title="Remove this file" aria-label="Remove ${escSvc(f.name)}"
                  onclick="event.stopPropagation();svcRemoveFile(${i})">✕</button>
        </span>`;
      }).join('');
    }
  }
  const btn = document.getElementById('uploadSvcBtn');
  if (btn) btn.disabled = !svcQueue.length;
}

function escSvc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

function svcSerialToDate(serial) {
  if (!serial || typeof serial !== 'number') return null;
  const ms = (serial - 25569) * 86400 * 1000;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
}

// Phorest writes numbers as text ('67,200.5', 'AED 250') as often as numbers.
function svcNum(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v).replace(/,/g, '').replace(/aed/i, '').trim());
  return isNaN(n) ? null : n;
}

const SVC_BRANCH_SHEETS = ['KCA', 'SAA', 'MC', 'AQ'];

// Finds the Top Services header row within the first rows of a sheet and maps
// its columns by header text, so column order/extra columns don't break parsing.
function svcFindTopHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const cells = (rows[i] || []).map(c => String(c ?? '').toLowerCase().trim());
    const idx = name => cells.findIndex(c => c.includes(name));
    const cat = idx('categor'), desc = idx('description'), qty = idx('qty'), rev = idx('revenue');
    if (cat >= 0 && desc >= 0 && (qty >= 0 || rev >= 0)) {
      return { row: i, cat, desc, qty, rev, rank: idx('#'), price: idx('price'), time: idx('time'), profit: idx('profit') };
    }
  }
  return null;
}

// One sheet → rows for whichever table its shape belongs to.
function svcParseSheet(ws, sheetName, fileName, out) {
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
  if (!rows.length) return;

  const top = svcFindTopHeader(rows);
  if (top) {
    const sheetCode = String(sheetName).trim().toUpperCase();
    const branch = SVC_BRANCH_SHEETS.includes(sheetCode) ? sheetCode : detectBranch(fileName);
    if (!branch) { out.unknownBranch.push(`${fileName} → sheet "${sheetName}"`); return; }
    for (let i = top.row + 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row) continue;
      const name = top.desc >= 0 && row[top.desc] ? String(row[top.desc]).trim() : null;
      const revenue = top.rev >= 0 ? svcNum(row[top.rev]) : null;
      if (!name || revenue === null) continue;
      out.topRows.push({
        branch,
        rank: top.rank >= 0 ? (svcNum(row[top.rank]) ?? null) : null,
        category: top.cat >= 0 && row[top.cat] ? String(row[top.cat]).trim() : null,
        service_name: name,
        qty: (top.qty >= 0 ? svcNum(row[top.qty]) : null) ?? 0,
        price: top.price >= 0 ? svcNum(row[top.price]) : null,
        time_hrs: top.time >= 0 ? svcNum(row[top.time]) : null,
        revenue,
        profit: top.profit >= 0 ? svcNum(row[top.profit]) : null,
        source_file: fileName
      });
    }
    return;
  }

  // Transaction format: only recognised on the original per-branch sheet names,
  // fixed columns, date serial in col A — unchanged from the original uploader.
  const sheetCode = String(sheetName).trim().toUpperCase();
  if (!SVC_BRANCH_SHEETS.includes(sheetCode)) return;
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length < 5) continue;
    const purchaseDate = typeof row[0] === 'number' ? svcSerialToDate(row[0]) : null;
    if (!purchaseDate) continue;
    const amount = parseFloat(row[5]) || 0;
    const serviceName = row[3] ? String(row[3]).trim() : null;
    if (!serviceName && amount === 0) continue;
    out.txRows.push({
      branch: sheetCode,
      purchase_date: purchaseDate,
      client_name: row[2] ? String(row[2]).trim() : null,
      service_name: serviceName,
      category: row[4] ? String(row[4]).trim() : null,
      amount
    });
  }
}

// Top Services PDF export, best effort: cluster text items into visual rows by
// y (same approach as utilisation-pdf.js), cells sorted by x. A data row is
// [rank, category, ...description, qty, price, time, revenue, profit].
async function svcParsePdf(file, out) {
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const Y_TOL = 3;
  const branch = detectBranch(file.name);
  let branchFromBody = null;
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const items = content.items.filter(it => it.str.trim() !== '')
      .sort((a, b) => b.transform[5] - a.transform[5]);
    const rowsY = [];
    items.forEach(it => {
      const y = it.transform[5];
      let r = rowsY.find(c => Math.abs(c.y - y) <= Y_TOL);
      if (!r) { r = { y, cells: [] }; rowsY.push(r); }
      r.cells.push(it);
    });
    for (const r of rowsY) {
      const cells = r.cells.sort((a, b) => a.transform[4] - b.transform[4]).map(it => it.str.trim());
      if (p === 1 && !branch && !branchFromBody) branchFromBody = detectBranch(cells.join(' '));
      if (cells.length < 7 || !/^\d+$/.test(cells[0])) continue;
      const nums = [];
      let cut = cells.length;
      for (let i = cells.length - 1; i >= 1; i--) {
        const n = svcNum(cells[i]);
        if (n === null || nums.length >= 5) break;
        nums.unshift(n); cut = i;
      }
      if (nums.length < 4 || cut < 3) continue;
      const [qty, price, time, revenue, profit] = nums.length === 5 ? nums : [nums[0], nums[1], null, nums[2], nums[3]];
      out.topRows.push({
        branch: branch || branchFromBody,
        rank: parseInt(cells[0], 10),
        category: cells[1],
        service_name: cells.slice(2, cut).join(' '),
        qty: qty ?? 0, price, time_hrs: time, revenue, profit,
        source_file: file.name
      });
    }
  }
  const missing = out.topRows.filter(r => r.source_file === file.name && !r.branch);
  if (missing.length) {
    out.topRows = out.topRows.filter(r => !(r.source_file === file.name && !r.branch));
    out.unknownBranch.push(file.name);
  }
}

async function uploadServiceData() {
  if (!svcQueue.length) return;
  const year = parseInt(document.getElementById('svc-year-inp').value);
  if (!year || isNaN(year)) { showToast('❌ Enter a valid year'); return; }
  const pFromEl = document.getElementById('svc-period-from');
  const pToEl = document.getElementById('svc-period-to');
  const periodFrom = pFromEl && pFromEl.value ? pFromEl.value : null;
  const periodTo = pToEl && pToEl.value ? pToEl.value : null;

  const btn = document.getElementById('uploadSvcBtn');
  const prog = document.getElementById('svc-progress');
  btn.disabled = true; btn.textContent = 'Uploading...';
  prog.style.display = 'block';
  prog.innerHTML = 'Parsing files...';

  try {
    const out = { txRows: [], topRows: [], unknownBranch: [] };
    for (const file of svcQueue) {
      prog.innerHTML = `Parsing ${escSvc(file.name)}...`;
      if (/\.pdf$/i.test(file.name)) {
        await svcParsePdf(file, out);
      } else {
        const ab = await file.arrayBuffer();
        const wb = XLSX.read(ab, { type: 'array', cellDates: false });
        for (const sn of wb.SheetNames) svcParseSheet(wb.Sheets[sn], sn, file.name, out);
      }
    }

    if (out.unknownBranch.length) {
      throw new Error(`Could not tell which branch these belong to: ${out.unknownBranch.join(', ')}. ` +
        `Put the branch code (KCA / SAA / MC / AQ) in the filename or sheet name.`);
    }
    if (!out.txRows.length && !out.topRows.length) {
      throw new Error('No valid data rows found. Supported: the 4-sheet transaction export ' +
        '(KCA/SAA/MC/AQ sheets with dates), or Phorest Top Services reports (# / Category / Description / Qty...) as xlsx, xls, csv or PDF.');
    }
    if (out.topRows.length && (!periodFrom || !periodTo)) {
      throw new Error('Top Services reports carry no dates — set the "Report covers" From and To so the dashboard can label the period.');
    }
    if (periodFrom && periodTo && periodFrom > periodTo) throw new Error('"Report covers" From is after To.');

    const doneBits = [];

    // Transaction rows → service_data (original behaviour: wipe year+branch, insert)
    if (out.txRows.length) {
      const txAll = out.txRows.map(r => ({ year, ...r }));
      const branches = [...new Set(txAll.map(r => r.branch))];
      prog.innerHTML = `Parsed <strong>${txAll.length.toLocaleString()}</strong> transaction rows. Clearing existing ${year} data (${branches.join(', ')})...`;
      for (const b of branches) {
        const { error: delErr } = await sb.from('service_data').delete().eq('year', year).eq('branch', b);
        if (delErr) throw delErr;
      }
      const BATCH = 500;
      for (let i = 0; i < txAll.length; i += BATCH) {
        const { error } = await sb.from('service_data').insert(txAll.slice(i, i + BATCH));
        if (error) throw error;
        prog.innerHTML = `Uploading transactions... <strong>${Math.min(i + BATCH, txAll.length).toLocaleString()} / ${txAll.length.toLocaleString()}</strong>`;
      }
      doneBits.push(`${txAll.length.toLocaleString()} transaction rows (${branches.join(', ')})`);
    }

    // Top Services rows → top_services (replace per year+branch; service_data untouched)
    if (out.topRows.length) {
      const topAll = out.topRows.map(r => ({ year, period_from: periodFrom, period_to: periodTo, ...r }));
      const branches = [...new Set(topAll.map(r => r.branch))];
      prog.innerHTML = `Parsed <strong>${topAll.length.toLocaleString()}</strong> Top Services rows. Replacing ${year} rankings (${branches.join(', ')})...`;
      for (const b of branches) {
        const { error: delErr } = await sb.from('top_services').delete().eq('year', year).eq('branch', b);
        if (delErr) throw delErr;
      }
      const BATCH = 500;
      for (let i = 0; i < topAll.length; i += BATCH) {
        const { error } = await sb.from('top_services').insert(topAll.slice(i, i + BATCH));
        if (error) throw error;
        prog.innerHTML = `Uploading Top Services... <strong>${Math.min(i + BATCH, topAll.length).toLocaleString()} / ${topAll.length.toLocaleString()}</strong>`;
      }
      const perBranch = branches.map(b => `${b} ${topAll.filter(r => r.branch === b).length.toLocaleString()}`).join(' · ');
      doneBits.push(`Top Services ${year} (${perBranch})`);
    }

    prog.innerHTML = `<span style="color:var(--good)">✅ Uploaded: ${doneBits.join(' + ')}</span>`;
    showToast('✅ Service data uploaded');
    svcQueue = [];
    svcRenderQueue();
  } catch(e) {
    console.error(e);
    prog.innerHTML = `<span style="color:var(--bad)">❌ Upload failed: ${escSvc(e.message)}</span>`;
    showToast('❌ Upload failed');
  }

  btn.disabled = false; btn.textContent = 'Upload Service Data';
}
