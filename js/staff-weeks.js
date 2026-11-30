// Staff's 13 Week. Named 13-Week Report until 1 Oct 2026, then Staff's Quarterly Performance; Kate, 7 Oct 2026: no
// quarters on this page, just Weeks 1 to 52, and the table runs across (a column a week) with every figure
// perf_core gives a week.
// Built 29 Sep 2026, Emma's ask: the Staff Benchmarks page cuts its
// week-by-week chart at the month, so it only ever shows 4 or 5 weeks. This is one
// stylist's last thirteen full weeks, Monday to Sunday, so the quarter's ups and
// downs show. Numbers come from perf_weeks (migrations/create_perf_weeks.sql), which
// runs perf_core per week, so a week here matches the same week on her own page.
// Same key as Staff Benchmarks (spfGet): the viewer key is enough, the roster it
// returns has names only.
//
// Kate, 29 Sep 2026: opens on the team grid (everyone's 13 weeks as small cards), not a
// 48-name dropdown; tap a card for her report, the back button (All staff / Hair team / Beauty team, whichever filter you came from) goes back.
let w13Data = null;       // last perf_weeks reply for one stylist
let w13Team = null;       // perf_weeks reply with no stylist: the grid
// Fixed cycles (Emma, 29 Sep 2026): Week 1 is the first week of January and the year is
// Weeks 1-13, 14-26, 27-39, 40-52. null = the default, the cycle holding the last
// complete week; otherwise the Monday the picked cycle starts on.
let w13Year = null;       // null = the year the latest complete week sits in
// The address bar carries who is open (Kate, 29 Sep 2026), same slug as Staff
// Benchmarks: ?view=staffweeks&staff=kate-siryk, plus &year= when it is not the
// latest. Read once at load; trSyncUrl() in index.html writes it back.
const w13SlugOf = n => String(n).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
let w13WantSlug = null;
try {
  const q = new URLSearchParams(location.search);
  if (q.get('view') === 'staffweeks') {
    w13WantSlug = q.get('staff') || null;
    const y = parseInt(q.get('year'), 10);
    if (y >= 2025 && y <= 2100) w13Year = y;
  }
} catch (e) { /* no address to read */ }
// What trSyncUrl() adds for this page.
function w13UrlParts() {
  const parts = [];
  const d = w13Pick ? w13Data : w13Team;
  if (w13Pick && d && d.staff) parts.push('staff=' + w13SlugOf(d.staff.name));
  else if (w13Pick && w13WantSlug) parts.push('staff=' + w13WantSlug);
  if (w13Year) parts.push('year=' + w13Year);
  return parts;
}
const w13Sync = () => { if (typeof trSyncUrl === 'function') trSyncUrl(null); };
// One long list (Emma, 29 Sep 2026: "the point is seeing all together on one big
// list"): every complete week of the year, Week 1 onwards, with the quarters as
// subtotal rows inside it. perf_year_weeks (migrations/create_perf_year_weeks.sql).
let w13Chart = null;
let w13Pick = null;       // null = the grid
let w13Dept = 'all';
// Kate, 1 Oct 2026 (Comet 13W2): the page hides the dashboard's filter bar, so a
// branch picked on any other page did not follow you here and the grid always
// showed every branch. Same answer as Google Reviews (GR3): the dashboard's branch
// is the starting point, the Branch pill on the page changes it. A seed is only
// applied when the dashboard's branch has changed since the last one, so a pick
// made here survives a trip to another page and back. null = every branch.
// Filters on each person's home branch; her cover days elsewhere stay in her totals.
let w13Branch = null, w13BranchSeed = null;
function w13SeedBranch() {
  if (typeof sel === 'undefined' || !sel.branch) return;
  const codes = sel.branch.filter(c => W13_BRANCH[c]);
  const key = codes.join(',');
  if (key === w13BranchSeed) return;
  w13BranchSeed = key;
  w13Branch = codes.length ? codes : null;
}
function w13SetBranch(v) {
  w13Branch = v === 'all' ? null : v.split(',');
  renderStaffWeeks();
}
function w13BranchPick() {
  const cur = w13Branch ? w13Branch.join(',') : 'all';
  const opts = [['all', 'All branches']].concat(Object.entries(W13_BRANCH));
  // A multi-branch seed from the dashboard keeps its own entry so the pill can show it.
  if (w13Branch && w13Branch.length > 1) opts.push([cur, w13Branch.map(c => W13_BRANCH[c]).join(' + ')]);
  return `<span class="spf-dd"><select id="w13Branch" aria-label="Branch" onchange="w13SetBranch(this.value)">
    ${opts.map(([k, l]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${w13Esc(l)}</option>`).join('')}
  </select></span>`;
}
// Chart grain, Daily or Weekly like the Staff Benchmarks chart. Always opens on Weekly
// (Kate, 29 Sep 2026), so it is not remembered.
let w13Mode = 'week';
// Daily zoom (Kate, 29 Sep 2026): a year of days is ~270 hair-thin bars, so Daily opens
// on the last month and zooms with chips (2 weeks, 1 month, 3 months, All); the arrows
// and a swipe on the chart move the window. w13Win is days shown (0 = all), w13Off how
// many days back from the latest the window ends.
let w13Win = 28, w13Off = 0;
// Kate, 1 Oct 2026 (Comet 13W3): "sales" on this page is total_revenue, which is
// services before VAT with retail left out, so every label says Service sales.
// Which measure is the bars. Sales, always: a Sales / Clients swap toggle was tried and
// taken off the same evening (Kate, 29 Sep 2026, too chunky beside the other controls).
const w13Bars = 'sales';
const w13ChartTitleText = () => (w13Mode === 'day' ? 'Day by day' : w13Mode === 'month' ? 'Month by month' : 'Week by week') + ' · ' +
  (w13Bars === 'clients' ? 'clients (bars) and sales (line)' : 'sales (bars) and clients (line)');
const W13_WINS = [[14, '2 weeks'], [28, '1 month'], [91, '3 months'], [0, 'All']];
try { w13Dept = localStorage.getItem('w13-dept') || 'all'; } catch (e) {}
// The same bar as Staff Benchmarks (Kate, 29 Sep 2026): All / Hair / Beauty, a Sort,
// and a direction. Remembered in this browser, on its own key so the two pages can
// sit on different sorts.
let w13Sort = 'branch', w13Rev = false;
try { const v = JSON.parse(localStorage.getItem('w13-sort') || 'null'); if (v && v.k) { w13Sort = v.k; w13Rev = !!v.rev; } } catch (e) {}
const W13_LADDER = ['Style Director', 'Senior Stylist', 'Stylist', 'Junior Stylist', 'Blow-Dry Specialist'];
const w13Rank = r => { const i = W13_LADDER.indexOf(r.level); return i < 0 ? -1 : W13_LADDER.length - i; };
const w13N = v => (v === null || v === undefined || Number.isNaN(Number(v))) ? -Infinity : Number(v);
const w13RebookPct = r => (r.numbers && r.numbers.clients) ? r.numbers.rebooked / r.numbers.clients : null;
const W13_SORTS = {
  level:   { label: 'Position' },
  branch:  { label: 'Branch' },
  name:    { label: 'Name',     cmp: (a, b) => a.name.localeCompare(b.name) },
  takings: { label: 'Service sales',  cmp: (a, b) => w13N((b.numbers || {}).total_revenue) - w13N((a.numbers || {}).total_revenue) },
  clients: { label: 'Clients',  cmp: (a, b) => w13N((b.numbers || {}).clients) - w13N((a.numbers || {}).clients) },
  rebook:  { label: 'Rebook %', cmp: (a, b) => w13N(w13RebookPct(b)) - w13N(w13RebookPct(a)) },
};
if (!W13_SORTS[w13Sort]) w13Sort = 'branch';

const w13Esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const w13Num = v => (v === null || v === undefined) ? '–' : Math.round(Number(v)).toLocaleString('en-GB');
const w13Aed = v => (v === null || v === undefined) ? '–' : 'AED ' + w13Num(v);
const w13Day = d => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
// The Sunday of a week, built in local time (toISOString would slip a day in UAE time).
const w13DayEnd = d => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + 6); return x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
// Kate, 29 Sep 2026: weeks read as Week 01 to Week 13, with the dates they cover under
// the number, on the chart and in the table alike.
// The year's own week number, Week 1 being the first week of January.
const w13Wk = no => 'Week ' + String(no).padStart(2, '0');
// One colour a dept for the bars (Kate, 7 Oct 2026: no quarter shades). Hair on the brand lavender, beauty on the brand coral.
const w13BarCol = dept => dept === 'Beauty' ? '#FF9B9B' : '#C4B5FD';
// What the bars and the line are (Kate, 29 Sep 2026): a bar swatch for Sales and a
// line-with-dot for Clients, in the same small labelled style as the quarter key.
function w13SeriesKey(dept) {
  const beauty = dept === 'Beauty', bar = beauty ? '#FF9B9B' : '#C4B5FD', line = beauty ? '#6D28D9' : '#0F6E56';
  return `<span class="w13-skey" aria-label="Chart key">
    <span><i class="bar" style="background:${bar}"></i>Service sales (AED)</span>
    <span><i class="line" style="--c:${line}"></i>Clients</span>
  </span>`;
}
// The Year pill, shared by the grid and her report, dressed as the Staff Benchmarks pill.
function w13YearPick(d) {
  return `<span class="spf-dd"><select id="w13Year" aria-label="Year" onchange="w13SetYear(+this.value)">
    ${(d.years || [d.year]).map(y => `<option value="${y}"${y === d.year ? ' selected' : ''}>${y}</option>`).join('')}
  </select></span>`;
}
function w13SetYear(y) {
  const latest = ((w13Team || w13Data || {}).years || [])[0];
  w13Year = y === latest ? null : y;
  w13Team = null; w13Data = null; w13Months = null;
  renderStaffWeeks();
}
// "6–12 Jul" inside one month, "27 Jul – 2 Aug" across two, so the chart labels stay short.
const w13Range = d => {
  const a = w13Day(d), b = w13DayEnd(d), am = a.split(' ')[1], bm = b.split(' ')[1];
  return am === bm ? a.split(' ')[0] + '–' + b : a + ' – ' + b;
};
const W13_BRANCH = { SAA: 'Saadiyat', KCA: 'Khalifa City A', MC: 'Motor City', AQ: 'Al Quoz' };

// "10 of 20 · 50%" — Emma's ask for rebooking everywhere: the count, not just the rate.
// The rows of the table across the page. 'g' rows are group heads; the rest are
// [label, how to show it from a week's numbers or from the year's sums].
const W13_SUMS = ['total_revenue', 'hair_services', 'treatments', 'retail', 'clients', 'salon', 'req', 'new_clients', 'ncr',
                  'rebooked', 'booked_hours', 'available_hours', 'google_reviews'];
const w13Ratio = (a, b, f) => b > 0 ? f(a / b) : '–';
const W13_ROWS = [
  ['g', 'Sales'],
  ['Service sales (AED)', n => w13Num(n.total_revenue)],
  ['Hair services (AED)', n => w13Num(n.hair_services)],
  ['Treatments (AED)', n => w13Num(n.treatments)],
  ['Retail (AED)', n => w13Num(n.retail)],
  ['Average bill (AED, Phorest sales per ledger client)', n => w13Ratio(n.total_revenue, n.clients, w13Num)],
  ['g', 'Clients'],
  ['Clients (ledger)', n => w13Num(n.clients)],
  ['Salon clients', n => w13Num(n.salon)],
  ['Requests', n => w13Num(n.req)],
  ['New clients', n => w13Num(n.new_clients)],
  ['New client requests', n => w13Num(n.ncr)],
  ['Request %', n => w13Ratio(100 * (+n.req + +n.ncr), n.clients, v => Math.round(v) + '%')],
  ['g', 'Rebooking'],
  ['Rebooked (ledger)', n => n.clients > 0 ? `${w13Num(n.rebooked)} of ${w13Num(n.clients)}` : '–'],
  ['Rebooking % (ledger)', n => w13Ratio(100 * n.rebooked, n.clients, v => Math.round(v) + '%')],
  // Phorest's Staff Performance Tracker beside the ledger (Kate's ruling, 17 Oct 2026): rebooked over Phorest visits. A dash where the
  // tracker has nothing (it starts 1 Jul 2026), so the year's total is over the weeks it has.
  ['Phorest rebooked', n => (n.phorest && n.phorest.rebook_visits > 0) ? `${w13Num(n.phorest.rebooked)} of ${w13Num(n.phorest.rebook_visits)}` : '–'],
  ['Phorest rebooking %', n => (n.phorest && n.phorest.rebook_visits > 0) ? Math.round(100 * n.phorest.rebooked / n.phorest.rebook_visits) + '%' : '–'],
  ['g', 'Column'],
  ['Column fill %', n => w13Ratio(100 * n.booked_hours, n.available_hours, v => Math.round(v) + '%')],
  ['Hours booked', n => w13Num(n.booked_hours)],
  ['Hours available', n => w13Num(n.available_hours)],
  ['g', 'Reviews'],
  ['Google reviews', n => w13Num(n.google_reviews)],
];
// Kate, 3 Nov 2026: every figure in a person's weeks opens the rows behind it (performance/my-drill.js on the shared list window, read by her staff id with the
// team key: perf_my_days_by_id). A column says which list it is; a week's row, the year's total and the week in progress say the dates.
const W13_KIND = {
  'Service sales (AED)': ['revenue'], 'Hair services (AED)': ['hair'], 'Treatments (AED)': ['treat'], 'Retail (AED)': ['retail'],
  'Average bill (AED, Phorest sales per ledger client)': ['avgbill'], 'Clients (ledger)': ['clients'], 'Salon clients': ['salon'], 'Requests': ['req'],
  'New clients': ['newc'], 'New client requests': ['ncr'], 'Request %': ['request'], 'Rebooked (ledger)': ['rebook'], 'Rebooking % (ledger)': ['rebook'],
  'Phorest rebooked': ['rebook', 'phorest'], 'Phorest rebooking %': ['rebook', 'phorest'], 'Column fill %': ['fill'], 'Hours booked': ['fill'], 'Hours available': ['fill'],
};
// html is the figure as drawn; win { from, to } its dates; who { id, name } her. A dash or a zero has no rows, so it stays plain.
function w13Fig(html, label, win, who, nd) {
  const M = window.MyDrill;
  if (!M || !M.on || !win || !who || html === '–' || html === '0' || html === '0%') return html;
  const o = { sid: who.id, from: win.from, to: win.to, nd, title: who.name + ' · ' + String(label).replace(/ \(.*\)$/, '') };
  if (label === 'Google reviews') return M.fig(html, M.reviews(o));
  const k = W13_KIND[label];
  return k ? M.fig(html, M.days(k[0], Object.assign({ src: k[1] || 'ledger' }, o))) : html;
}
// What a column means, on a tap (a phone has no hover for the title). The words are metric-glossary.js's; the few columns that are
// not a staff metric (hours, the ledger and Phorest rebooked counts) carry their own line here. A card at the foot of the screen says
// it, so it is read wherever the table is scrolled to.
const W13_MEAN_KEY = {
  'Service sales (AED)': 'total_revenue', 'Hair services (AED)': 'hair_services', 'Treatments (AED)': 'treatments', 'Retail (AED)': 'retail',
  'Average bill (AED, Phorest sales per ledger client)': 'avg_bill', 'Clients (ledger)': 'clients', 'Salon clients': 'salon', 'Requests': 'req',
  'New clients': 'new_clients', 'New client requests': 'ncr', 'Request %': 'request_pct', 'Rebooking % (ledger)': 'rebooking_pct',
  'Column fill %': 'column_fill_pct', 'Google reviews': 'google_reviews',
};
const W13_MEAN_OWN = {
  'Rebooked (ledger)': 'Clients who booked their next visit before they left, out of the clients the branch ledger counted for her that week.',
  'Phorest rebooked': 'The same, from Phorest\u2019s Staff Performance Tracker: rebooked out of Phorest visits. A dash where the tracker has nothing (it starts 1 Jul 2026).',
  'Phorest rebooking %': 'Rebooked out of Phorest visits, from Phorest\u2019s Staff Performance Tracker. A dash where the tracker has nothing (it starts 1 Jul 2026).',
  'Hours booked': 'Her booked hours that week, from Phorest.',
  'Hours available': 'Her available hours that week, from Phorest.',
};
function w13Mean(label) {
  return W13_MEAN_OWN[label] || (W13_MEAN_KEY[label] && window.trsGlossary ? trsGlossary.def(W13_MEAN_KEY[label]) : '');
}
function w13Say(th) {
  const label = th.dataset.l, text = w13Mean(label);
  let el = document.getElementById('w13Say');
  if (!text) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div'); el.id = 'w13Say'; el.className = 'w13-say'; el.setAttribute('role', 'status');
    el.onclick = () => el.remove();
    document.body.appendChild(el);
  }
  if (el.dataset.l === label) { el.remove(); return; }   // the same head again closes it
  el.dataset.l = label;
  el.innerHTML = '<b>' + w13Esc(label.replace(/ \(.*\)$/, '')) + '</b> ' + w13Esc(text) + ' <span class="w13-say-x">Tap to close</span>';
}
function w13Rebook(rebooked, clients) {
  if (!clients) return '–';
  return `${w13Num(rebooked)} of ${w13Num(clients)} · ${Math.round(100 * rebooked / clients)}%`;
}

// Kate, 1 Oct 2026 (Comet 13W4). Two things the empty weeks could not say:
// whether a week was not uploaded yet or she simply took nothing (leave, days off),
// and where her week should have landed. Coverage is how many days each branch has
// in Phorest's Staff Daily per Monday week (phorest_week_coverage(), migrations/
// create_phorest_week_coverage.sql), the same feed her sales on this page come
// from. The aim is her level's monthly take aim from Stylist Levels (perf_levels,
// the one Takings vs Rebooking reads) times 12 over 52. Beauty has no level aims
// yet, so beauty shows no aim line.
let w13Cov = null, w13CovKey = null;
async function w13LoadCoverage(from, to) {
  const key = from + '|' + to;
  if (w13Cov && w13CovKey === key) return w13Cov;
  const m = {};
  try {
    const { data, error } = await sb.rpc('phorest_week_coverage', { p_from: from, p_to: to });
    if (error) throw error;
    (data || []).forEach(r => { m[r.branch + '|' + String(r.week_start).slice(0, 10)] = Number(r.days) || 0; });
  } catch (e) { return null; }   // unknown coverage: every empty week stays plain grey, as before
  w13Cov = m; w13CovKey = key;
  return m;
}
// The Monday i weeks after `from`, as yyyy-mm-dd.
const w13WeekIso = (from, i) => { const d = new Date(from + 'T00:00:00'); d.setDate(d.getDate() + 7 * i);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// True when the branch has no Phorest day at all that week. Null coverage: unknown.
const w13NoData = (branch, weekIso) => !!w13Cov && !(w13Cov[branch + '|' + weekIso] > 0);
async function w13LoadAims() {
  const lv = (typeof tpLoadLevels === 'function') ? await tpLoadLevels() : null;
  return lv || {};
}
// Her level's weekly take aim in AED, or null (beauty, or no level set).
const w13WeekAim = (levels, level) => (levels && level && levels[level] && levels[level].take) ? levels[level].take * 12 / 52 : null;
let w13Aims = {};
// Monthly table (Kate, 30 Nov 2026): the same columns with a row a calendar month instead of a week, from perf_year_months (migrations/
// create_perf_year_months.sql). It follows the chart's Monthly button, or the Weekly / Monthly buttons above the table. w13Unit is what the
// rows are right now, 'week' or 'month'.
let w13Months = null, w13Unit = 'week';
async function w13LoadMonths(staffId, year) {
  const { data, error } = await sb.rpc('perf_year_months', { p_admin: typeof spfGet === 'function' ? spfGet() : null, p_staff_id: staffId, p_year: year });
  if (error || !data) throw error || new Error('no data');
  data.staffId = staffId;
  return data;
}
const w13MonthName = iso => new Date(String(iso).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-GB', { month: 'long' });
// "1–31 Jan" inside one month, "1 Jan – 30 Jun" across two.
const w13Span = (a, b) => { const x = w13Day(a), y = w13Day(b); return x.split(' ')[1] === y.split(' ')[1] ? x.split(' ')[0] + '–' + y : x + ' – ' + y; };

async function w13Load(staffId) {
  const { data, error } = await sb.rpc('perf_year_weeks', { p_admin: typeof spfGet === 'function' ? spfGet() : null, p_staff_id: staffId || null, p_year: w13Year });
  if (error || !data) throw error || new Error('no data');
  return data;
}

function w13Photo(keys) {
  if (typeof STAFF_PROFILES === 'undefined') return null;
  for (const k of keys || []) {
    const p = STAFF_PROFILES[String(k).toUpperCase()];
    if (p && p.photoFull) return encodeURI(p.photoFull);
    if (p && p.photo) return 'assets/staff/' + encodeURIComponent(p.photo);
  }
  return null;
}
// Thirteen small bars, one a week, scaled to her own best week, so a card shows the
// shape of her quarter at a glance. Grey where the week had nothing.
// The week still being traded rides on the end as a paler bar (Kate, 29 Sep 2026).
// 13W4: `o` = { branch, from, aim }. An empty week her branch has no Phorest day for
// is drawn as an outline (not uploaded yet); an empty week it does have is the plain
// grey (she took nothing: leave, days off). `aim` draws her weekly aim as a dotted line.
function w13Spark(weekly, cur, dept, o) {
  o = o || {};
  const v = (weekly || []).map(Number);
  if (cur !== null && cur !== undefined) v.push(Number(cur));
  const last = (cur !== null && cur !== undefined) ? v.length - 1 : -1;
  const aim = o.aim > 0 ? o.aim : null, max = Math.max(1, ...v, aim || 0);
  const bw = 7, gap = 3, h = 34, wTot = v.length * (bw + gap) - gap;
  const nd = i => i !== last && o.branch && o.from && w13NoData(o.branch, w13WeekIso(o.from, i));
  const ay = aim ? (h - h * aim / max).toFixed(1) : null;
  return `<svg class="w13-spark" viewBox="0 0 ${wTot} ${h}" preserveAspectRatio="none" aria-hidden="true">${v.map((x, i) => {
    if (!(x > 0) && nd(i)) return `<rect x="${i * (bw + gap) + .5}" y="${h - 8.5}" width="${bw - 1}" height="8" rx="1.5" class="nd"/>`;
    const bh = x > 0 ? Math.max(2, Math.round(h * x / max)) : 2;
    return `<rect x="${i * (bw + gap)}" y="${h - bh}" width="${bw}" height="${bh}" rx="1.5" class="${x > 0 ? 'on' : ''}${i === last ? ' cur' : ''}"/>`;
  }).join('')}${aim ? `<line x1="0" x2="${wTot}" y1="${ay}" y2="${ay}" class="aim"/>` : ''}</svg>`;
}

async function renderStaffWeeks() {
  const el = document.getElementById('staffWeeksContent');
  if (window.MyDrill && typeof spfGet === 'function') MyDrill.init({ admin: spfGet(), inline: true });   // Kate, 3 Nov 2026: the figures open their rows (my-drill.js)
  w13SeedBranch();
  // A link that names a stylist opens straight on her report.
  if (!w13Pick && w13WantSlug) {
    if (!w13Team) {
      el.innerHTML = '<p class="slv-muted">Loading…</p>';
      try { w13Team = await w13Load(null); } catch (e) { w13WantSlug = null; }
    }
    const hit = w13Team && w13Team.roster.find(r => w13SlugOf(r.name) === w13WantSlug);
    w13WantSlug = null;
    if (hit) w13Pick = hit.id;
  }
  if (!w13Pick) { await w13RenderTeam(el); w13Sync(); return; }
  if (!w13Data || !w13Data.staff || w13Data.staff.id !== w13Pick) {
    el.innerHTML = '<p class="slv-muted">Loading her weeks…</p>';
    try { w13Data = await w13Load(w13Pick); }
    catch (e) { el.innerHTML = '<p class="slv-muted">Staff’s 13 Week didn\'t load. Refresh to try again.</p>'; return; }
  }
  const d = w13Data, s = d.staff;
  if (!s) { w13Pick = null; await w13RenderTeam(el); w13Sync(); return; }
  [w13Aims] = await Promise.all([w13LoadAims(), w13LoadCoverage(d.from, d.to)]);
  w13Sync();
  if (w13Mode === 'month' && !(w13Months && w13Months.staffId === s.id && w13Months.year === d.year)) {
    try { w13Months = await w13LoadMonths(s.id, d.year); } catch (e) { w13Months = null; w13Mode = 'week'; }   // no months: back to weeks rather than an empty table
  }
  const byMonth = w13Mode === 'month' && !!w13Months;
  w13Unit = byMonth ? 'month' : 'week';
  const unitWord = byMonth ? 'month' : 'week';
  // A month is dressed as a week (week_start, week_no, numbers, current) so every sum and cell below reads the same either way.
  const mk = byMonth ? w13Months.months.map(m => ({ week_no: m.month_no, week_start: m.month_start, month_end: m.month_end, to: m.to, current: m.current, numbers: m.numbers })) : d.weeks;
  const lbl = w => byMonth ? w13MonthName(w.week_start) : w13Wk(w.week_no);
  const rng = w => byMonth ? (w.current ? 'MTD · ' + w13Span(w.week_start, w.to) : w13Span(w.week_start, w.month_end)) : w13Range(w.week_start);

  // Thirteen complete Mon-Sun weeks carry every total; the week still being traded
  // (current) is shown after them so its growth is visible, never added in.
  // Monthly (Kate, 30 Nov 2026): the month still running counts in the total, MTD, so it is a row of the list; Weekly keeps the week in progress out.
  const weeks = byMonth ? mk : mk.filter(w => !w.current);
  const curWk = byMonth ? null : mk.find(w => w.current);
  // Her photo, as on her Staff Benchmarks page (Kate, 29 Sep 2026). The roster carries
  // her ledger names, which is what STAFF_PROFILES is keyed on.
  const me = (d.roster || []).find(r => r.id === s.id);
  const ph = w13Photo(me && me.keys);
  const sum = k => weeks.reduce((a, w) => a + (Number(w.numbers[k]) || 0), 0);
  const tot = { sales: sum('total_revenue'), clients: sum('clients'), rebooked: sum('rebooked'), retail: sum('retail'),
                uh: sum('booked_hours'), ah: sum('available_hours') };
  const worked = weeks.filter(w => w.numbers.total_revenue > 0 || w.numbers.clients > 0).length;

  // The table runs down (Kate, 13 Oct 2026: Coach Emma could not read the 7 Oct version, a column a week, and
  // asked for it the other way round, like the 13-week table before it): a row a week, Weeks 1 to 52 with no
  // quarters, then the year's total and the week still being traded, and a column for every figure perf_core
  // gives a week, grouped Sales, Clients, Rebooking, Column and Reviews. The total row is worked out from the
  // same sums as a week, so a ratio is a ratio of totals.
  const yr = Object.fromEntries(W13_SUMS.map(k => [k, weeks.reduce((x, w) => x + (Number(w.numbers[k]) || 0), 0)]));
  yr.phorest = { rebooked: weeks.reduce((x, w) => x + (Number(w.numbers.phorest && w.numbers.phorest.rebooked) || 0), 0),
                 rebook_visits: weeks.reduce((x, w) => x + (Number(w.numbers.phorest && w.numbers.phorest.rebook_visits) || 0), 0) };
  const totFill = tot.ah > 0 ? Math.round(100 * tot.uh / tot.ah) + '%' : '–';
  const figs = W13_ROWS.filter(r => r[0] !== 'g');
  const groups = [];
  W13_ROWS.forEach(r => { if (r[0] === 'g') groups.push([r[1], 0]); else groups[groups.length - 1][1]++; });
  const figHead = l => l.replace(/ \(.*\)$/, '');
  const unitHead = byMonth ? 'Month' : 'Week';
  const head = `<tr class="w13-gh"><th></th>${groups.map(g => `<th colspan="${g[1]}">${w13Esc(g[0])}</th>`).join('')}</tr>
    <tr><th>${unitHead}${w13FltBtn(0, unitHead)}</th>${figs.map((r, i) => `<th title="${w13Esc(r[0])}"${w13Mean(r[0]) ? ` class="w13-hd" tabindex="0" role="button" onclick="w13Say(this)" data-l="${w13Esc(r[0])}"` : ''}>${w13Esc(figHead(r[0]))}${w13FltBtn(i + 1, figHead(r[0]))}</th>`).join('')}</tr>`;
  const cells = (n, win, nd) => figs.map(r => `<td>${w13Fig(r[1](n), r[0], win, s, nd)}</td>`).join('');
  const wkWin = w => byMonth ? { from: String(w.week_start).slice(0, 10), to: String(w.to).slice(0, 10) } : MyDrill.week(String(w.week_start).slice(0, 10));
  const yrWin = weeks.length && window.MyDrill ? { from: byMonth ? String(weeks[0].week_start).slice(0, 10) : String(d.from).slice(0, 10), to: wkWin(weeks[weeks.length - 1]).to } : null;   // the complete weeks (or months), as the totals are
  const rows = weeks.map((w, wi) => {
    const n = w.numbers, off = !(n.total_revenue > 0 || n.clients > 0);
    const why = (!off || byMonth) ? '' : w13NoData(d.staff.branch, String(w.week_start).slice(0, 10)) ? 'not uploaded yet' : (w13Cov ? 'leave or days off' : '');
    return `<tr class="w13-wk${off ? ' w13-off' : ''}" data-i="${wi}"><td><b>${w13Esc(lbl(w))}</b><div class="slv-note">${w13Esc(rng(w))}${why ? ' · ' + why : ''}</div></td>${cells(n, window.MyDrill && wkWin(w), w.phorest_days)}</tr>`;
  }).join('');
  const totRow = `<tr class="w13-tot"><td>${w13Esc(byMonth ? `${d.year} · ${weeks.length ? w13MonthName(weeks[0].week_start).slice(0, 3) + '–' + w13MonthName(weeks[weeks.length - 1].week_start).slice(0, 3) + (weeks[weeks.length - 1].current ? ' (MTD)' : '') : ''}` : `${d.year} · Weeks 1–${weeks.length ? weeks[weeks.length - 1].week_no : 0}`)}</td>${cells(yr, yrWin)}</tr>`;
  const curRow = curWk ? `<tr class="w13-cur"><td><b>${w13Esc(lbl(curWk))}</b><div class="slv-note">${byMonth ? 'MTD · ' + w13Esc(w13Span(curWk.week_start, curWk.to)) : `so far · ${curWk.week_start === d.data_through ? w13Esc(w13Day(d.data_through)) : `${w13Esc(w13Day(curWk.week_start))} – ${w13Esc(w13Day(d.data_through))}`}`}</div></td>${cells(curWk.numbers, window.MyDrill && wkWin(curWk), curWk.phorest_days)}</tr>` : '';
  el.innerHTML = `
    <section class="slv-intro">
      <h2>Staff&rsquo;s 13 Week</h2>
      <p>${byMonth ? `January to December, one row a calendar month, with the year's total under the last month. The columns run sales, clients, rebooking and column fill. The total counts the month still running too, as "MTD" (month to date), up to the last day with data.` : `Weeks 1 to 52, Monday to Sunday from the first week of January, one row a week, with the year's total under the last week. The columns run sales, clients, rebooking and column fill. Only complete weeks count in the total; the week still being traded shows on the end as "so far".`} Service sales are before VAT, retail not included.</p>
    </section>
    <div class="sc-bar w13-bar" style="margin-bottom:14px">
      <button type="button" class="sc-btn" onclick="w13Set(null)">← ${w13Dept === 'Hair' ? 'Hair team' : w13Dept === 'Beauty' ? 'Beauty team' : 'All staff'}</button>
      ${w13YearPick(d)}
      ${typeof rexButtons === 'function' ? rexButtons('w13Export') : ''}
    </div>
    <section class="slv-card">
      <div class="slv-head">
        <div class="w13-who">${ph ? `<img class="w13-hero" src="${ph}" alt="" onerror="this.remove()">` : ''}<div><div class="slv-eyebrow">${w13Esc(s.level || s.dept)} · ${w13Esc(W13_BRANCH[s.branch] || s.branch)}</div><h3>${w13Esc(s.name)}</h3></div></div>
        <p>${d.year}${byMonth ? (weeks.length ? `, ${w13Esc(w13MonthName(weeks[0].week_start))} to ${w13Esc(w13MonthName(weeks[weeks.length - 1].week_start))}, ${w13Esc(w13Day(weeks[0].week_start))} to ${w13Esc(w13Day(weeks[weeks.length - 1].current ? weeks[weeks.length - 1].to : weeks[weeks.length - 1].month_end))}` : '') : `${weeks.length ? `, weeks 1 to ${weeks[weeks.length - 1].week_no}` : ''}, ${w13Esc(w13Day(d.from))} to ${w13Esc(w13Day(d.to))}`}. ${worked} of ${weeks.length} ${unitWord}s with clients.</p>
      </div>
      ${(d.branches || []).length > 1 ? `<div class="w13-branches"><span class="slv-eyebrow">Worked at</span> ${d.branches.map(x =>
        `<span class="w13-br"><b>${w13Esc(W13_BRANCH[x.branch] || x.branch)}</b> ${w13Aed(x.sales)} · ${w13Num(x.clients)} clients</span>`).join('')}<div class="slv-note">Every branch is counted in the totals below, including cover days away from ${w13Esc(W13_BRANCH[s.branch] || s.branch)}.</div></div>` : ''}
      <div class="w13-tiles">
        <div class="w13-tile"><div class="slv-eyebrow">Service sales (ex retail)</div><div class="w13-val">${w13Fig(w13Aed(tot.sales), 'Service sales (AED)', yrWin, s)}</div><div class="slv-note">${worked ? w13Aed(tot.sales / worked) + ' a ' + unitWord + ' worked' : ''}</div></div>
        <div class="w13-tile"><div class="slv-eyebrow">Clients (ledger)</div><div class="w13-val">${w13Fig(w13Num(tot.clients), 'Clients (ledger)', yrWin, s)}</div><div class="slv-note">${tot.clients ? 'Average bill ' + w13Fig(w13Aed(tot.sales / tot.clients), 'Average bill (AED, Phorest sales per ledger client)', yrWin, s) + ', Phorest sales per ledger client' : ''}</div></div>
        <div class="w13-tile"><div class="slv-eyebrow">Rebooking</div><div class="w13-val">${yr.phorest.rebook_visits > 0 ? w13Fig(Math.round(100 * yr.phorest.rebooked / yr.phorest.rebook_visits) + '%', 'Phorest rebooking %', yrWin, s) : (tot.clients ? w13Fig(Math.round(100 * tot.rebooked / tot.clients) + '%', 'Rebooking % (ledger)', yrWin, s) : '–')}</div><div class="slv-note">Phorest ${yr.phorest.rebook_visits > 0 ? `${w13Fig(`${w13Num(yr.phorest.rebooked)} of ${w13Num(yr.phorest.rebook_visits)}`, 'Phorest rebooked', yrWin, s)} visits, the ${unitWord}s it has` : 'n/a'}<br>Ledger ${tot.clients ? `${w13Fig(Math.round(100 * tot.rebooked / tot.clients) + '%, ' + w13Num(tot.rebooked) + ' of ' + w13Num(tot.clients), 'Rebooked (ledger)', yrWin, s)} clients` : 'n/a'}</div></div>
        <div class="w13-tile"><div class="slv-eyebrow">Column fill</div><div class="w13-val">${w13Fig(totFill, 'Column fill %', yrWin, s)}</div><div class="slv-note">${tot.ah ? `${w13Fig(`${w13Num(tot.uh)} of ${w13Num(tot.ah)}`, 'Hours booked', yrWin, s)} hours booked` : ''}</div></div>
      </div>
      <div class="w13-chart-head">
        <div class="slv-eyebrow" id="w13ChartTitle">${w13ChartTitleText()}</div>
        <div class="w13-chart-ctl">
        ${w13SeriesKey(s.dept)}
                ${(d.days || []).length ? `<div class="sc-seg" role="group" aria-label="Chart" style="display:inline-flex">
          <button type="button" data-m="day" class="${w13Mode === 'day' ? 'on' : ''}" onclick="w13SetMode('day')">Daily</button>
          <button type="button" data-m="week" class="${w13Mode === 'week' ? 'on' : ''}" onclick="w13SetMode('week')">Weekly</button>
          <button type="button" data-m="month" class="${w13Mode === 'month' ? 'on' : ''}" onclick="w13SetMode('month')">Monthly</button>
        </div>` : ''}
        </div>
      </div>
      <div class="w13-zoom" id="w13Zoom"></div>
      <div style="position:relative;height:320px;margin-top:14px"><canvas id="w13Canvas"></canvas></div>
      <div class="w13-chart-head w13-tbl-head">
        <div class="slv-eyebrow">${byMonth ? 'Month by month' : 'Week by week'} · every figure</div>
        <div class="sc-seg" role="group" aria-label="Table rows" style="display:inline-flex">
          <button type="button" class="${byMonth ? '' : 'on'}" onclick="w13SetMode('week')">Weekly</button>
          <button type="button" class="${byMonth ? 'on' : ''}" onclick="w13SetMode('month')">Monthly</button>
        </div>
      </div>
      <div class="slv-wrap w13-down-wrap" id="w13Wrap" style="margin-top:14px"><table class="slv-table w13-table w13-down">
        <thead>${head}</thead>
        <tbody>${rows}${totRow}${curRow}</tbody>
      </table></div>
      <div class="slv-note w13-fnote" id="w13FNote" hidden></div>
      <p class="slv-muted">Sales to ${w13Esc(w13Day(d.data_through))}. ${byMonth ? 'The totals include the month still running (MTD), counted to the last day with data, so an average a month worked is pulled down by it until it closes. A month is the sum of its own days, so it will not equal the Monday to Sunday weeks that touch it.' : 'The totals are the complete weeks only; the week still being traded joins them once Sunday closes. Weeks with no clients stay in as zeros so the gaps show (leave, days off, or a week not uploaded yet).'}</p>
    </section>
    ${whyFoot()}`;
  if (typeof spfDD === 'function') spfDD(document.getElementById('w13Year'));
  // The latest weeks are the ones read first: open at the bottom, with the headings and the Week column pinned.
  const wrap = document.getElementById('w13Wrap');
  w13FltApply(s.id + ':' + w13Unit);   // a sort or filter picked on the weeks does not carry over to the months
  if (wrap) wrap.scrollTop = wrap.scrollHeight;
  w13Draw();
}

async function w13RenderTeam(el) {
  if (w13Chart) { w13Chart.destroy(); w13Chart = null; }
  if (!w13Team) {
    el.innerHTML = '<p class="slv-muted">Loading the team\'s weeks…</p>';
    try { w13Team = await w13Load(null); }
    catch (e) { el.innerHTML = '<p class="slv-muted">Staff’s 13 Week didn\'t load. Refresh to try again.</p>'; return; }
  }
  const t = w13Team;
  const tw = window.MyDrill ? { from: String(t.from).slice(0, 10), to: String(t.to).slice(0, 10) } : null;   // the window her card's figures are over
  [w13Aims] = await Promise.all([w13LoadAims(), w13LoadCoverage(t.from, t.to)]);
  const list = t.roster.filter(r => (w13Dept === 'all' || r.dept === w13Dept) && (!w13Branch || w13Branch.includes(r.branch)));
  const flip = w13Rev ? -1 : 1;
  const byTakings = (a, b) => w13N((b.numbers || {}).total_revenue) - w13N((a.numbers || {}).total_revenue);
  const grid = rs => `<div class="w13-grid">${rs.map(card).join('')}</div>`;
  const head = (txt, sub) => `<div class="slv-eyebrow" style="margin:${sub ? '10px' : '22px'} 0 10px${sub ? ';opacity:.75' : ''}">${w13Esc(txt)}</div>`;
  const card = r => {
    const n = r.numbers || {}, ph = w13Photo(r.keys);
    return `<button type="button" class="w13-card${r.dept === 'Beauty' ? ' beauty' : ''}" onclick="w13Set('${w13Esc(r.id)}')">
      <div class="w13-card-top">
        ${ph ? `<img src="${ph}" alt="" loading="lazy" onerror="this.remove()">` : ''}
        <div><div class="w13-card-name">${w13Esc(r.name)}</div><div class="slv-note">${w13Esc(r.level || r.dept)}${w13Sort === 'branch' ? '' : ' · ' + w13Esc(W13_BRANCH[r.branch] || r.branch)}</div></div>
      </div>
      <div class="w13-card-val">${w13Fig(w13Aed(n.total_revenue), 'Service sales (AED)', tw, r)}</div>
      <div class="slv-note">${w13Fig(w13Num(n.clients), 'Clients (ledger)', tw, r)} clients · ${n.clients ? `${w13Fig(`${w13Num(n.rebooked)} of ${w13Num(n.clients)}`, 'Rebooked (ledger)', tw, r)} rebooked (ledger)` : 'no clients'}${(n.phorest && n.phorest.rebook_visits > 0) ? ` · Phorest ${w13Fig(Math.round(100 * n.phorest.rebooked / n.phorest.rebook_visits) + '%', 'Phorest rebooking %', tw, r)}` : ''}</div>
      ${w13Spark(r.weekly, r.current, r.dept, { branch: r.branch, from: t.from, aim: w13WeekAim(w13Aims, r.level) })}
    </button>`;
  };
  el.innerHTML = `
    <section class="slv-intro">
      <h2>Staff&rsquo;s 13 Week</h2>
      <p>Everyone's ${t.year} so far, week by week from the first week of January: ${w13Esc(w13Day(t.from))} to ${w13Esc(w13Day(t.to))}. The small bars are her sales, one a week${t.current_week_no ? `, with Week ${t.current_week_no} so far as the paler one on the end` : ''}. Tap anyone for her full year, week by week.</p>
    </section>
    ${whyWall([
      ['Why this page', 'One person’s weeks side by side show a run, not one bad day.'],
      ['Why now', 'Three quiet weeks are easier to turn around at week three than at week ten.'],
      ['If we do nothing', 'A slow stretch becomes her normal, and the column stays empty.']],
      'Ask one person with an empty week in the last four weeks what was happening.')}
    <div class="sc-bar w13-bar">
      <div class="sc-seg" role="group" aria-label="Team">
        ${[['all', 'All'], ['Hair', 'Hair'], ['Beauty', 'Beauty']].map(([k, l]) =>
          `<button type="button" class="${w13Dept === k ? 'on' : ''}" onclick="w13SetDept('${k}')">${l}</button>`).join('')}
      </div>
      ${w13BranchPick()}
      ${w13YearPick(t)}
      <span class="spf-dd"><select id="w13Sort" aria-label="Sort by" onchange="w13SetSort(this.value, false)">
        ${Object.entries(W13_SORTS).map(([k, v]) => `<option value="${k}"${k === w13Sort ? ' selected' : ''}>Sort: ${v.label}</option>`).join('')}
      </select></span>
      <button type="button" class="sc-btn" title="Reverse the order" onclick="w13SetSort(null, true)">${['branch', 'name'].includes(w13Sort) ? (w13Rev ? 'Z–A' : 'A–Z') : (w13Rev ? 'Lowest first' : 'Highest first')} ⇅</button>
      ${typeof rexButtons === 'function' ? rexButtons('w13Export') : ''}
    </div>
    ${list.length ? w13Body(list, flip, byTakings, grid, head) : '<p class="slv-muted" style="margin-top:22px">No one on this team at this branch.</p>'}
    <p class="slv-muted">Sales are services before VAT, retail not included. A solid grey stub is a week she took nothing (leave or days off); an outlined one is a week her branch has not uploaded yet. The dotted line is her level's weekly take aim (Stylist’s Benchmarks monthly aim × 12 ÷ 52; beauty has no level aims yet).</p>
    ${whyFoot()}`;
  if (typeof spfDD === 'function') { spfDD(document.getElementById('w13Sort')); spfDD(document.getElementById('w13Year')); spfDD(document.getElementById('w13Branch')); }
}
// Branch and Position keep headed groups (busiest first inside each); the rest are
// one flat grid with the branch on each card. Same rules as Staff Benchmarks.
function w13Body(list, flip, byTakings, grid, head) {
  if (w13Sort === 'branch') {
    const bs = [...new Set(list.map(r => r.branch))].sort((a, b) => flip * (W13_BRANCH[a] || a).localeCompare(W13_BRANCH[b] || b));
    return bs.map(b => head(W13_BRANCH[b] || b) + ['Hair', 'Beauty'].filter(dp => list.some(r => r.branch === b && r.dept === dp)).map(dp =>
      (w13Dept === 'all' ? head(dp, true) : '') + grid(list.filter(r => r.branch === b && r.dept === dp).sort(byTakings))).join('')).join('');
  }
  if (w13Sort === 'level') {
    const groups = {};
    list.forEach(r => (groups[r.level || r.dept] ||= []).push(r));
    return Object.keys(groups).sort((a, b) => flip * (w13Rank(groups[b][0]) - w13Rank(groups[a][0])))
      .map(g => head(g) + grid(groups[g].sort(byTakings))).join('');
  }
  const cmp = W13_SORTS[w13Sort].cmp;
  return `<div style="margin-top:18px">${grid(list.slice().sort((a, b) => flip * cmp(a, b)))}</div>`;
}
function w13SetSort(k, flipIt) {
  if (flipIt) w13Rev = !w13Rev; else { w13Sort = k; w13Rev = false; }
  try { localStorage.setItem('w13-sort', JSON.stringify({ k: w13Sort, rev: w13Rev })); } catch (e) {}
  renderStaffWeeks();
}
function w13SetDept(k) {
  w13Dept = k;
  try { localStorage.setItem('w13-dept', k); } catch (e) {}
  renderStaffWeeks();
}

// Her level's monthly take aim in AED (the Stylist Levels figure itself), or null (beauty, or no level set).
const w13MonthAim = (levels, level) => (levels && level && levels[level] && levels[level].take) ? levels[level].take : null;
// One row a calendar month of `year` from the daily rows. The month that is running today (`today`, yyyy-mm-dd) is month to date, MTD, whatever
// its last day with data is; its tip says which days it covers.
function w13MonthRows(days, year, today) {
  const by = {};
  days.forEach(x => {
    const d = String(x.date).slice(0, 10), y = +d.slice(0, 4), m = +d.slice(5, 7);
    if (y !== year) return;
    const b = by[m] ||= { m, sales: 0, clients: 0, first: d, last: d };
    b.sales += Number(x.total_revenue) || 0; b.clients += Number(x.clients) || 0;
    if (d < b.first) b.first = d;
    if (d > b.last) b.last = d;
  });
  return Object.values(by).sort((a, b) => a.m - b.m).map(b => {
    const dt = new Date(year, b.m - 1, 1), name = dt.toLocaleDateString('en-GB', { month: 'long' });
    const mtd = today.slice(0, 7) === `${year}-${String(b.m).padStart(2, '0')}`;
    const short = dt.toLocaleDateString('en-GB', { month: 'short' });
    return { label: mtd ? [short, 'MTD'] : short, cur: mtd, sales: Math.round(b.sales * 100) / 100, clients: b.clients,
      tip: name + ' ' + year + (mtd ? ' · month to date' : ''),
      note: mtd ? w13Day(b.first) + ' – ' + w13Day(b.last) + ' so far, the month is still running' : null };
  });
}

function w13Draw() {
  const cv = document.getElementById('w13Canvas');
  if (!cv || !w13Data || !window.Chart) return;
  const css = getComputedStyle(document.documentElement);
  const muted = css.getPropertyValue('--muted'), border = css.getPropertyValue('--border');
  const daily = w13Mode === 'day' && (w13Data.days || []).length;
  const monthly = w13Mode === 'month' && (w13Data.days || []).length;
  const all = w13Data.days || [];
  const win = daily && w13Win && w13Win < all.length ? w13Win : all.length;
  w13Off = Math.max(0, Math.min(w13Off, all.length - win));
  const shown = daily ? all.slice(all.length - w13Off - win, all.length - w13Off) : [];
  w13PaintZoom(daily, all.length, win, shown);
  // Kate, 30 Nov 2026: Monthly beside Daily and Weekly. Calendar months built from the same days the Daily chart draws, so a month is the sum of
  // its days. The month still running is the paler bar, "MTD" (month to date), as the week in progress is "so far". The few days of 29 to 31 Dec
  // that sit in Week 1 belong to last year's December, so they are left out here (the table's Week 1 and the year's total still count them).
  const months = monthly ? w13MonthRows(all, w13Data.year, new Date().toLocaleDateString('en-CA')) : [];
  const rows = monthly ? months
    : daily
    ? shown.map(x => ({ label: win <= 31 ? [new Date(x.date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short' }), w13Day(x.date)] : w13Day(x.date),
        tip: new Date(x.date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }), sales: x.total_revenue, clients: x.clients }))
    : w13Data.weeks.map((w, i) => ({ label: w.current ? [w13Wk(w.week_no), 'so far'] : [w13Wk(w.week_no), w13Range(w.week_start)], cur: !!w.current, no: w.week_no, ws: w.week_start, sales: w.numbers.total_revenue, clients: w.numbers.clients }));
  // Same colours as her Staff Benchmarks chart: hair violet bars and a green line,
  // beauty pink bars and a deep violet line (Kate, 29 Sep 2026). The pink is the brand's
  // coral pillar accent, #FF9B9B (trs-brand-guardian palette), as the lavender is.
  const pal = (w13Data.staff && w13Data.staff.dept === 'Beauty') ? { bar: '#FF9B9B', line: '#6D28D9' } : { bar: '#C4B5FD', line: '#0F6E56' };
  const barKey = w13Bars === 'clients' ? 'clients' : 'sales', lineKey = barKey === 'sales' ? 'clients' : 'sales';
  // 13W4: her level's weekly aim on the bars' axis (weekly grain only; a daily
  // aim would be a seventh of a week she does not work evenly).
  const wAim = (!daily && barKey === 'sales' && w13Data.staff) ? (monthly ? w13MonthAim(w13Aims, w13Data.staff.level) : w13WeekAim(w13Aims, w13Data.staff.level)) : null;
  const home = w13Data.staff && w13Data.staff.branch;
  const whyEmpty = r => (r.sales > 0 || r.clients > 0 || r.cur || daily || monthly) ? null
    : w13NoData(home, String(r.ws || '').slice(0, 10)) ? 'Not uploaded yet' : (w13Cov ? 'No sales: leave or days off' : null);
  const LBL = { sales: 'Service sales (AED)', clients: 'Clients' }, barLbl = LBL[barKey], lineLbl = LBL[lineKey];
  if (w13Chart) w13Chart.destroy();
  w13Chart = new Chart(cv, {
    data: {
      labels: rows.map(r => r.label),
      datasets: [
        // Same look as the stylist page's chart. Lower order draws on top.
        { type: 'bar', order: 2, label: barLbl, data: rows.map(r => r[barKey]), backgroundColor: rows.map(r => r.cur ? pal.bar + '73' : pal.bar), yAxisID: 'y', borderRadius: daily ? (win <= 31 ? 4 : 2) : 6, maxBarThickness: 60 },
        { type: 'line', order: 1, label: lineLbl, data: rows.map(r => r[lineKey]), borderColor: pal.line, borderWidth: daily ? 1.5 : 2.5, backgroundColor: pal.line,
          pointRadius: daily ? (win <= 31 ? 3 : win <= 91 ? 2 : 0) : 4, pointHoverRadius: daily ? 4 : 6, pointBackgroundColor: '#fff', pointBorderColor: pal.line, pointBorderWidth: 2, yAxisID: 'y1', tension: 0.4, cubicInterpolationMode: 'monotone' },   // smooth, never overshoots (Kate, 29 Sep 2026)
        ...(wAim ? [{ type: 'line', order: 0, label: monthly ? 'Monthly aim' : 'Weekly aim', data: rows.map(() => Math.round(wAim)), borderColor: muted || '#888',
          borderWidth: 1.5, borderDash: [4, 4], pointRadius: 0, pointHoverRadius: 0, yAxisID: 'y', fill: false }] : []),
      ],
    },
    options: {
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      // The Sales / Clients key lives in the controls row (w13SeriesKey).
      plugins: { legend: { display: false },
                 tooltip: { callbacks: { title: items => { const r = rows[items[0].dataIndex]; if (r && r.tip) return r.tip; const l = items[0].chart.data.labels[items[0].dataIndex]; return Array.isArray(l) ? l.join(' · ') : l; },
                                         afterBody: items => { const r = rows[items[0].dataIndex]; const w = r && (r.note || whyEmpty(r)); return w ? [w] : []; } } } },
      scales: {
        // Left axis is always the bars, right axis the line, whichever measure each is.
        y: { beginAtZero: true, grace: '10%', ticks: { color: muted, precision: barKey === 'clients' ? 0 : undefined }, grid: { color: border } },
        y1: { position: 'right', beginAtZero: true, grace: '10%', ticks: { color: muted, precision: lineKey === 'clients' ? 0 : undefined }, grid: { display: false } },
        // A phone has room for all thirteen only as W01..W13; the tooltip and the table
        // below still give "Week 01" and its dates. Desktop shows both lines.
        x: { ticks: { color: muted, autoSkip: true, maxRotation: 0,
               callback(v) { const l = this.getLabelForValue(v); return (!daily && Array.isArray(l) && this.chart.width < 560) ? ('W' + l[0].slice(5)) : l; } },
             grid: { display: false } },
      },
    },
  });
  // Swipe the chart sideways to move a zoomed Daily window (phone), same as the arrows.
  if (!cv._w13Swipe) {
    cv._w13Swipe = true;
    let x0 = null;
    cv.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    cv.addEventListener('touchend', e => {
      if (x0 === null || w13Mode !== 'day' || !w13Win) return;
      const dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 50) w13Pan(dx > 0 ? 1 : -1);
    }, { passive: true });
  }
}
// The zoom row under the chart heading: chips, the range shown, and back/forward.
function w13PaintZoom(daily, n, win, shown) {
  const z = document.getElementById('w13Zoom');
  if (!z) return;
  if (!daily) { z.innerHTML = ''; z.style.display = 'none'; return; }
  z.style.display = '';
  const back = w13Off + win < n, fwd = w13Off > 0;
  z.innerHTML = `<div class="sc-seg" role="group" aria-label="Zoom">${W13_WINS.map(([k, l]) =>
      `<button type="button" class="${(w13Win || 0) === k ? 'on' : ''}" onclick="w13Zoom(${k})">${l}</button>`).join('')}</div>
    <div class="w13-pan">
      <button type="button" class="sc-btn" aria-label="Earlier" onclick="w13Pan(1)"${back ? '' : ' disabled'}>‹</button>
      <span class="slv-note">${shown.length ? `${w13Esc(w13Day(shown[0].date))} – ${w13Esc(w13Day(shown[shown.length - 1].date))}` : ''}</span>
      <button type="button" class="sc-btn" aria-label="Later" onclick="w13Pan(-1)"${fwd ? '' : ' disabled'}>›</button>
    </div>`;
}
function w13Zoom(k) { w13Win = k; w13Off = 0; w13Draw(); }
// Move by half a window: 1 = earlier, -1 = later.
function w13Pan(dir) { if (!w13Win) return; w13Off += dir * Math.max(1, Math.round(w13Win / 2)); w13Draw(); }
function w13RedrawForTheme() {
  const v = document.getElementById('view-staffweeks');
  if (v && v.style.display !== 'none') w13Draw();
}
function w13SetMode(m) {
  if (m === w13Mode) return;
  const tableChanges = (m === 'month') !== (w13Mode === 'month');
  w13Mode = m;
  // The table's rows are months only on Monthly (days and weeks both leave it on weeks), so it is drawn again when that changes.
  if (tableChanges) { const y = window.scrollY; renderStaffWeeks().then(() => window.scrollTo(0, y)); return; }
  document.querySelectorAll('.w13-chart-ctl .sc-seg button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  const t = document.getElementById('w13ChartTitle');
  if (t) t.textContent = w13ChartTitleText();
  w13Draw();
}
// Sort and filter on the column headings, the way a Google Sheets filter row works (Kate, 4 Nov 2026: "sticky header should follow Google Sheets filter logic"):
// a small funnel on every heading opens Sort smallest to largest / largest to smallest, Filter by condition (at least, at most, equal to, between) and Filter by
// values (a searchable tick list). A column with a sort or a filter on it shows its funnel lit. The heading rows and the Week column stay pinned while the weeks
// scroll; the year's total and the week in progress stay under the list and are never sorted or filtered away, and a line says how many weeks are showing.
// What is picked is kept while she moves between months and years for the same person; another person starts clean.
let w13Flt = { sid: null, sort: null, f: {} };      // sort: { c, dir }; f[c]: { cond, a, b, vals: Set of displayed values, or none = all }
const W13_FUNNEL = '<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M1 1.5h10L7 6.4V10.5L5 9.5V6.4z" fill="currentColor"/></svg>';
function w13FltBtn(c, label) {
  return `<button type="button" class="w13-fb" data-c="${c}" title="Sort and filter ${w13Esc(label)}" aria-label="Sort and filter ${w13Esc(label)}" aria-haspopup="dialog" onclick="w13Menu(event,this)">${W13_FUNNEL}</button>`;
}
// What a cell says to sort by: the first number in it ("5 of 8" sorts as 5, "42%" as 42, a dash as nothing); the Week column by its place in the year.
function w13CellText(tr, c) {
  const td = tr.children[c];
  if (!td) return '';
  if (c === 0) { const b = td.querySelector('b'); return (b ? b.textContent : td.textContent).trim(); }
  return td.textContent.replace(/\s+/g, ' ').trim();
}
function w13CellNum(tr, c) {
  if (c === 0) return +tr.dataset.i;
  const m = /-?\d[\d,]*\.?\d*/.exec(w13CellText(tr, c));
  return m ? parseFloat(m[0].replace(/,/g, '')) : null;
}
function w13FltOn(c) { const f = w13Flt.f[c]; return !!(f && (f.vals || f.cond)) || !!(w13Flt.sort && w13Flt.sort.c === c); }
function w13FltApply(sid) {
  if (sid != null && w13Flt.sid !== sid) w13Flt = { sid, sort: null, f: {} };
  const tb = document.querySelector('#w13Wrap tbody');
  if (!tb) return;
  const rows = [...tb.querySelectorAll('tr.w13-wk')];
  const anchor = tb.querySelector('tr.w13-tot');
  const so = w13Flt.sort;
  const order = rows.slice().sort((a, b) => {
    if (!so) return (+a.dataset.i) - (+b.dataset.i);
    const x = w13CellNum(a, so.c), y = w13CellNum(b, so.c);
    if (x == null && y == null) return (+a.dataset.i) - (+b.dataset.i);
    if (x == null) return 1;
    if (y == null) return -1;                                                // empty cells go last whichever way it sorts, as in Sheets
    return (x - y) * so.dir || (+a.dataset.i) - (+b.dataset.i);
  });
  order.forEach(r => tb.insertBefore(r, anchor));
  let shown = 0;
  rows.forEach(r => {
    let ok = true;
    Object.keys(w13Flt.f).forEach(c => {
      const f = w13Flt.f[c]; if (!f || !ok) return;
      if (f.vals && !f.vals.has(w13CellText(r, +c))) ok = false;
      if (ok && f.cond) {
        const v = w13CellNum(r, +c);
        if (v == null) ok = false;
        else if (f.cond === 'ge') ok = v >= f.a;
        else if (f.cond === 'le') ok = v <= f.a;
        else if (f.cond === 'eq') ok = v === f.a;
        else if (f.cond === 'bt') ok = v >= Math.min(f.a, f.b) && v <= Math.max(f.a, f.b);
      }
    });
    r.hidden = !ok;
    if (ok) shown++;
  });
  document.querySelectorAll('#w13Wrap .w13-fb').forEach(b => b.classList.toggle('on', w13FltOn(+b.dataset.c)));
  const note = document.getElementById('w13FNote');
  if (note) {
    const active = !!so || Object.keys(w13Flt.f).some(c => w13FltOn(+c));
    note.hidden = !active;
    note.innerHTML = active ? `Showing ${shown} of ${rows.length} ${w13Unit}s${shown < rows.length ? ', filtered' : ''}${so ? ', sorted' : ''}. ${w13Unit === 'month' ? 'The total row stays as it is.' : 'The total row and the week in progress stay as they are.'} <button type="button" class="w13-flink" onclick="w13FltClear()">Clear all</button>` : '';
  }
  w13Pin();
}
// The second heading row sits right under the first, whatever height the first one turns out to be on this screen.
function w13Pin() {
  const wrap = document.getElementById('w13Wrap'), gh = wrap && wrap.querySelector('thead tr.w13-gh');
  if (gh) wrap.style.setProperty('--w13-gh', gh.getBoundingClientRect().height + 'px');
}
window.addEventListener('resize', () => w13Pin());
function w13FltClear() { w13Flt = { sid: w13Flt.sid, sort: null, f: {} }; w13FltApply(); w13MenuClose(); }

let w13Pop = null;
function w13MenuClose() { if (w13Pop) { w13Pop.remove(); w13Pop = null; } document.removeEventListener('mousedown', w13PopAway, true); document.removeEventListener('keydown', w13PopKey, true); }
function w13PopAway(e) { if (w13Pop && !w13Pop.contains(e.target) && !(e.target.closest && e.target.closest('.w13-fb'))) w13MenuClose(); }
function w13PopKey(e) { if (e.key === 'Escape') { e.stopPropagation(); w13MenuClose(); } }
function w13Menu(ev, btn) {
  ev.stopPropagation(); ev.preventDefault();
  const c = +btn.dataset.c;
  if (w13Pop && w13Pop.dataset.c === String(c)) { w13MenuClose(); return; }
  w13MenuClose();
  const tb = document.querySelector('#w13Wrap tbody');
  const rows = [...tb.querySelectorAll('tr.w13-wk')];
  // the distinct values as written, smallest first (the Week column in week order); a dash is one of them
  const seen = new Map();
  rows.forEach(r => { const t = w13CellText(r, c); if (!seen.has(t)) seen.set(t, w13CellNum(r, c)); });
  const vals = [...seen.entries()].sort((a, b) => ((a[1] == null) - (b[1] == null)) || (a[1] - b[1]) || String(a[0]).localeCompare(b[0]));
  const f = w13Flt.f[c] || {}, so = w13Flt.sort && w13Flt.sort.c === c ? w13Flt.sort.dir : 0;
  const pick = f.vals || new Set(vals.map(v => v[0]));
  const wk = c === 0;
  const pop = document.createElement('div');
  pop.className = 'w13-pop'; pop.dataset.c = c; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Sort and filter');
  pop.innerHTML = `
    <button type="button" class="w13-po${so === 1 ? ' on' : ''}" data-s="1">${wk ? 'Oldest ' + w13Unit + ' first' : 'Sort smallest to largest'}</button>
    <button type="button" class="w13-po${so === -1 ? ' on' : ''}" data-s="-1">${wk ? 'Newest ' + w13Unit + ' first' : 'Sort largest to smallest'}</button>
    ${wk ? '' : `<div class="w13-ph">Filter by condition</div>
    <div class="w13-cond"><select class="w13-sel" aria-label="Condition"><option value="">None</option><option value="ge"${f.cond === 'ge' ? ' selected' : ''}>At least</option><option value="le"${f.cond === 'le' ? ' selected' : ''}>At most</option><option value="eq"${f.cond === 'eq' ? ' selected' : ''}>Equal to</option><option value="bt"${f.cond === 'bt' ? ' selected' : ''}>Between</option></select>
    <input class="w13-in" data-k="a" inputmode="decimal" placeholder="Value" value="${f.cond ? f.a : ''}"><input class="w13-in" data-k="b" inputmode="decimal" placeholder="and" value="${f.cond === 'bt' ? f.b : ''}"${f.cond === 'bt' ? '' : ' hidden'}></div>`}
    <div class="w13-ph">Filter by values <span class="w13-pl"><button type="button" class="w13-flink" data-all="1">Select all</button> · <button type="button" class="w13-flink" data-all="0">Clear</button></span></div>
    <input class="w13-in w13-find" type="search" placeholder="Search" aria-label="Search the values">
    <div class="w13-vals">${vals.map(([t]) => `<label><input type="checkbox" value="${w13Esc(t)}"${pick.has(t) ? ' checked' : ''}> <span>${w13Esc(t)}</span></label>`).join('')}</div>
    <div class="w13-pb"><button type="button" class="w13-flink" data-clear="1">Clear this column</button><span><button type="button" class="sc-btn" data-cancel="1">Cancel</button> <button type="button" class="sc-btn w13-ok" data-ok="1">OK</button></span></div>`;
  document.body.appendChild(pop);
  w13Pop = pop;
  const r = btn.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(innerWidth - pw - 8, r.right - pw)) + 'px';
  pop.style.top = Math.max(8, Math.min(innerHeight - ph - 8, r.bottom + 6)) + 'px';
  const q = k => pop.querySelector(k);
  let sortNow = so;
  pop.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { sortNow = sortNow === +b.dataset.s ? 0 : +b.dataset.s; pop.querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', +x.dataset.s === sortNow)); });
  const sel = q('.w13-sel');
  if (sel) sel.onchange = () => { q('[data-k="b"]').hidden = sel.value !== 'bt'; };
  q('.w13-find').oninput = e => { const t = e.target.value.toLowerCase(); pop.querySelectorAll('.w13-vals label').forEach(l => { l.hidden = !!t && !l.textContent.toLowerCase().includes(t); }); };
  pop.querySelectorAll('[data-all]').forEach(b => b.onclick = () => pop.querySelectorAll('.w13-vals label:not([hidden]) input').forEach(i => { i.checked = b.dataset.all === '1'; }));
  q('[data-cancel]').onclick = w13MenuClose;
  q('[data-clear]').onclick = () => { delete w13Flt.f[c]; if (w13Flt.sort && w13Flt.sort.c === c) w13Flt.sort = null; w13FltApply(); w13MenuClose(); };
  q('[data-ok]').onclick = () => {
    w13Flt.sort = sortNow ? { c, dir: sortNow } : (w13Flt.sort && w13Flt.sort.c === c ? null : w13Flt.sort);
    const next = {};
    if (sel && sel.value) {
      const a = parseFloat(String(q('[data-k="a"]').value).replace(/,/g, '')), b = parseFloat(String(q('[data-k="b"]').value).replace(/,/g, ''));
      if (isFinite(a) && (sel.value !== 'bt' || isFinite(b))) { next.cond = sel.value; next.a = a; next.b = b; }
    }
    const ticks = [...pop.querySelectorAll('.w13-vals input')], on = ticks.filter(i => i.checked).map(i => i.value);
    if (on.length < ticks.length) next.vals = new Set(on);
    if (next.cond || next.vals) w13Flt.f[c] = next; else delete w13Flt.f[c];
    w13FltApply(); w13MenuClose();
    const wr = document.getElementById('w13Wrap');                  // a new sort or filter starts at the top of the list it makes
    if (wr) wr.scrollTop = sortNow || next.cond || next.vals ? 0 : wr.scrollTop;
  };
  document.addEventListener('mousedown', w13PopAway, true);
  document.addEventListener('keydown', w13PopKey, true);
  q('.w13-find').focus();
}
// The styles live here so the one file carries the whole feature (the page's own sheet is index.html).
if (!document.getElementById('w13-flt-css')) {
  const st = document.createElement('style'); st.id = 'w13-flt-css';
  st.textContent = `
.w13-down thead tr:nth-child(2) th{top:var(--w13-gh,28px)}
.w13-down thead tr.w13-gh th{height:28px;box-sizing:border-box;vertical-align:middle}
.w13-fb{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;margin-left:4px;padding:0;border:0;border-radius:4px;background:transparent;color:var(--muted2);cursor:pointer;vertical-align:middle;text-decoration:none}
.w13-fb:hover,.w13-fb:focus-visible{background:var(--surface2);color:var(--text)}
.w13-fb.on{background:var(--accent);color:var(--accent-fg)}
.w13-pop{position:fixed;z-index:9000;width:272px;max-height:min(520px,calc(100vh - 16px));overflow:auto;box-sizing:border-box;padding:10px;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:10px;box-shadow:var(--shadow-card-hover,0 12px 32px rgba(0,0,0,.35));font-size:13px;text-align:left}
.w13-po{display:block;width:100%;padding:8px 10px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.w13-po:hover{background:var(--surface2)}
.w13-po.on{background:var(--accent);color:var(--accent-fg)}
.w13-ph{margin:10px 0 6px;padding-top:8px;border-top:1px solid var(--border);font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);display:flex;justify-content:space-between;align-items:center;gap:8px}
.w13-pl{text-transform:none;letter-spacing:0;white-space:nowrap}
.w13-cond{display:flex;gap:6px;flex-wrap:wrap}
.w13-sel,.w13-in{box-sizing:border-box;padding:7px 8px;border:1px solid var(--border);border-radius:6px;background:var(--surface2);color:var(--text);font:inherit;min-width:0}
.w13-sel{flex:1 1 100%}
.w13-cond .w13-in{flex:1 1 0}
.w13-find{width:100%}
.w13-vals{max-height:180px;overflow:auto;margin-top:6px}
.w13-vals label{display:flex;gap:8px;align-items:center;padding:4px 2px;cursor:pointer}
.w13-vals label[hidden]{display:none}
.w13-pb{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:10px;padding-top:8px;border-top:1px solid var(--border)}
.w13-ok{background:var(--accent);color:var(--accent-fg)}
.w13-flink{padding:0;border:0;background:none;color:var(--text);font:inherit;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.w13-fnote{margin-top:8px}
@media(max-width:619px){.w13-pop{left:8px!important;right:8px;width:auto}.w13-fb{width:26px;height:26px}}
`;
  document.head.appendChild(st);
}
function w13Set(id) {
  w13Pick = id || null;
  w13Mode = 'week'; w13Win = 28; w13Off = 0;
  window.scrollTo(0, 0);
  renderStaffWeeks();
}

/* ── DOWNLOADS (Kate, 10 Nov 2026: every report gets an XLSX and a CSV button; report-export.js draws the buttons and saves the file) ──
   The file is what is on the screen: her report as a row a week with the year's total and the week so far, or the team grid
   (everyone's year and a column a week) for the dept, branch and year picked. Ratios are real formulas in the XLSX; the CSV is figures only. */
const w13AddDays = (iso, n) => { const x = new Date(iso + 'T00:00:00'); x.setDate(x.getDate() + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
// ISO week number of a date, the same week_no the database gives (Monday weeks, Week 1 holds the first Thursday).
function w13IsoWeekNo(iso) {
  const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - w1) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7);
}
// A date with its year, for a file that is read away from the page.
const w13DayY = iso => new Date(String(iso).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const w13Slug = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const w13Q = v => (v === null || v === undefined || v === '' || Number.isNaN(Number(v))) ? null : Number(v);
// A ratio cell: the value worked out here, and the formula that works it out in the sheet (blank when the bottom is 0).
const w13RatioCell = (top, bottom, times, fmt, tk, bk) => {
  const t = w13Q(top), b = w13Q(bottom);
  return { v: (b > 0 && t !== null) ? Math.round(1e4 * times * t / b) / 1e4 : null, fmt,
           f: A => `IF(${A(bk)}>0,${times === 1 ? '' : times + '*'}${A(tk)}/${A(bk)},"")` };
};

function w13Export() {
  const t = w13Pick ? w13Data : w13Team;
  if (!t) return null;
  return w13Pick ? w13ExportOne(t) : w13ExportTeam(t);
}

// One stylist: a row a week, Weeks 1 to N, the year's total under them, then the week still being traded.
function w13ExportOne(d) {
  const s = d.staff;
  if (!s) return null;
  const byMonth = w13Unit === 'month' && !!w13Months && w13Months.staffId === s.id;
  const mk = byMonth ? w13Months.months.map(m => ({ week_no: m.month_no, week_start: m.month_start, month_end: m.month_end, to: m.to, current: m.current, numbers: m.numbers })) : d.weeks;
  const weeks = byMonth ? mk : mk.filter(w => !w.current), curWk = byMonth ? null : mk.find(w => w.current);
  const lblOf = w => byMonth ? w13MonthName(w.week_start) + (w.current ? ' (MTD)' : '') : w13Wk(w.week_no);
  const endOf = w => byMonth ? String(w.current ? w.to : w.month_end).slice(0, 10) : w13AddDays(String(w.week_start).slice(0, 10), 6);
  const num = (n, k) => w13Q(n[k]);
  const ph = (n, k) => w13Q(n.phorest && n.phorest[k]);
  // [key, heading, format, how to read it from a week's numbers, the page's own label for the legend]
  const C = [
    ['sales', 'Service sales (AED)', 'aed', n => num(n, 'total_revenue'), 'Service sales (AED)'],
    ['hair', 'Hair services (AED)', 'aed', n => num(n, 'hair_services'), 'Hair services (AED)'],
    ['treat', 'Treatments (AED)', 'aed', n => num(n, 'treatments'), 'Treatments (AED)'],
    ['retail', 'Retail (AED)', 'aed', n => num(n, 'retail'), 'Retail (AED)'],
    ['avg', 'Average bill (AED)', 'aed', null, 'Average bill (AED, Phorest sales per ledger client)'],
    ['clients', 'Clients (ledger)', 'num', n => num(n, 'clients'), 'Clients (ledger)'],
    ['salon', 'Salon clients', 'num', n => num(n, 'salon'), 'Salon clients'],
    ['req', 'Requests', 'num', n => num(n, 'req'), 'Requests'],
    ['newc', 'New clients', 'num', n => num(n, 'new_clients'), 'New clients'],
    ['ncr', 'New client requests', 'num', n => num(n, 'ncr'), 'New client requests'],
    ['reqp', 'Request %', 'pct', null, 'Request %'],
    ['reb', 'Rebooked (ledger)', 'num', n => num(n, 'rebooked'), 'Rebooked (ledger)'],
    ['rebp', 'Rebooking % (ledger)', 'pct', null, 'Rebooking % (ledger)'],
    ['phr', 'Phorest rebooked', 'num', n => ph(n, 'rebooked'), 'Phorest rebooked'],
    ['phv', 'Phorest visits', 'num', n => ph(n, 'rebook_visits'), null],
    ['phrp', 'Phorest rebooking %', 'pct', null, 'Phorest rebooking %'],
    ['ub', 'Hours booked', 'aed2', n => num(n, 'booked_hours'), 'Hours booked'],
    ['ua', 'Hours available', 'aed2', n => num(n, 'available_hours'), 'Hours available'],
    ['fill', 'Column fill %', 'pct', null, 'Column fill %'],
    ['rev', 'Google reviews', 'num', n => num(n, 'google_reviews'), 'Google reviews'],
  ];
  // The year's totals work out from the same sums as a week, so a ratio is a ratio of totals.
  const totalsN = {};
  C.forEach(c => { if (c[3]) totalsN[c[0]] = weeks.reduce((a, w) => a + (c[3](w.numbers) || 0), 0); });
  const ratio = (key, v) => key === 'avg' ? w13RatioCell(v.sales, v.clients, 1, 'aed', 'sales', 'clients')
    : key === 'reqp' ? w13RatioCell((v.req || 0) + (v.ncr || 0), v.clients, 100, 'pct', 'req', 'clients')
    : key === 'rebp' ? w13RatioCell(v.reb, v.clients, 100, 'pct', 'reb', 'clients')
    : key === 'phrp' ? w13RatioCell(v.phr, v.phv, 100, 'pct', 'phr', 'phv')
    : w13RatioCell(v.ub, v.ua, 100, 'pct', 'ub', 'ua');
  // Request % is (requests + new client requests) over clients, so its formula adds two cells.
  const fixReq = cell => { cell.f = A => `IF(${A('clients')}>0,100*(${A('req')}+${A('ncr')})/${A('clients')},"")`; return cell; };
  const rowCells = (vals, lead, sumKeys) => lead.concat(C.map(c => {
    if (c[3]) return sumKeys ? { v: vals[c[0]], f: A => `SUM(${A.col(c[0], sumKeys[0], sumKeys[1])})` } : vals[c[0]];
    const cell = ratio(c[0], vals);
    return c[0] === 'reqp' ? fixReq(cell) : cell;
  }));
  const valsOf = n => { const o = {}; C.forEach(c => { if (c[3]) o[c[0]] = c[3](n); }); return o; };
  const lastNo = weeks.length ? weeks[weeks.length - 1].week_no : 0;
  const rows = weeks.map((w, i) => {
    const n = w.numbers, off = !(n.total_revenue > 0 || n.clients > 0), iso = String(w.week_start).slice(0, 10);
    const why = (!off || byMonth) ? '' : w13NoData(s.branch, iso) ? 'Not uploaded yet' : (w13Cov ? 'Leave or days off' : '');
    return { key: 'w' + i, cells: rowCells(valsOf(n), [lblOf(w), iso, endOf(w), why]) };
  });
  if (weeks.length) rows.push({ key: 'tot', total: true, cells: rowCells(totalsN, [byMonth ? `${d.year} · ${w13MonthName(weeks[0].week_start).slice(0, 3)}–${w13MonthName(weeks[weeks.length - 1].week_start).slice(0, 3)}${weeks[weeks.length - 1].current ? ' (MTD)' : ''}` : `${d.year} · Weeks 1–${lastNo}`, byMonth ? String(weeks[0].week_start).slice(0, 10) : String(d.from).slice(0, 10), endOf(weeks[weeks.length - 1]), byMonth ? 'Includes the month running (MTD)' : 'Complete weeks only'], ['w0', 'w' + (weeks.length - 1)]) });
  if (curWk) { const iso = String(curWk.week_start).slice(0, 10);
    rows.push({ key: 'cur', cells: rowCells(valsOf(curWk.numbers), [lblOf(curWk), iso, String(byMonth ? curWk.to : d.data_through || '').slice(0, 10), byMonth ? 'MTD, not in the total' : 'So far, not in the total']) }); }
  const cols = [{ key: 'wk', label: byMonth ? 'Month' : 'Week', fmt: 'text' }, { key: 'from', label: 'Starts', fmt: 'text' }, { key: 'to', label: 'Ends', fmt: 'text' }, { key: 'note', label: 'Note', fmt: 'text' }]
    .concat(C.map(c => ({ key: c[0], label: c[1], fmt: c[2] })));
  const legend = [];
  C.forEach(c => { const m = w13Mean(c[4]); if (m && !legend.some(l => l[0] === c[1])) legend.push([c[1], m]); });
  legend.push(['Service sales', 'Before VAT, retail not included.'], ['Year total', byMonth ? 'Includes the month still running (MTD), counted to the last day with data.' : 'Complete weeks only; the week still being traded is shown after it and is not added in.']);
  return { name: 'staff-13-week-' + w13Slug(s.name) + '-' + d.year + (byMonth ? '-monthly' : ''),
    sheets: [{ name: s.name || 'Staff 13 Week', title: `Staff’s 13 Week · ${s.name}`,
      subtitle: `${s.level || s.dept} · ${W13_BRANCH[s.branch] || s.branch} · ${byMonth && weeks.length ? w13DayY(weeks[0].week_start) + ' to ' + w13DayY(endOf(weeks[weeks.length - 1])) : w13DayY(d.from) + ' to ' + w13DayY(d.to)}. Sales to ${w13DayY(d.data_through)}.`,
      blocks: [{ cols, rows }], legend }] };
}

// The team grid as a table: everyone on the dept, branch and year picked, their year so far and a column of sales a week.
function w13ExportTeam(t) {
  const list = t.roster.filter(r => (w13Dept === 'all' || r.dept === w13Dept) && (!w13Branch || w13Branch.includes(r.branch)));
  if (!list.length) return null;
  const nWeeks = Math.max(0, ...list.map(r => (r.weekly || []).length));
  const hasCur = list.some(r => r.current !== null && r.current !== undefined);
  const wkHead = i => { const iso = w13AddDays(String(t.from).slice(0, 10), 7 * i); return `Week ${String(w13IsoWeekNo(iso)).padStart(2, '0')} (${w13Day(iso)})`; };
  const cols = [{ key: 'name', label: 'Name', fmt: 'text' }, { key: 'lvl', label: 'Position', fmt: 'text' }, { key: 'dept', label: 'Department', fmt: 'text' }, { key: 'br', label: 'Branch', fmt: 'text' },
    { key: 'sales', label: 'Service sales (AED)', fmt: 'aed' }, { key: 'clients', label: 'Clients (ledger)', fmt: 'num' }, { key: 'reb', label: 'Rebooked (ledger)', fmt: 'num' }, { key: 'rebp', label: 'Rebooking % (ledger)', fmt: 'pct' },
    { key: 'phr', label: 'Phorest rebooked', fmt: 'num' }, { key: 'phv', label: 'Phorest visits', fmt: 'num' }, { key: 'phrp', label: 'Phorest rebooking %', fmt: 'pct' }]
    .concat(Array.from({ length: nWeeks }, (_, i) => ({ key: 'x' + i, label: wkHead(i), fmt: 'aed' })))
    .concat(hasCur ? [{ key: 'cur', label: `Week ${String(t.current_week_no || '').padStart(2, '0')} so far`, fmt: 'aed' }] : []);
  const rows = list.map(r => { const n = r.numbers || {}, p = n.phorest || {};
    return { cells: [r.name, r.level || r.dept, r.dept, W13_BRANCH[r.branch] || r.branch,
      w13Q(n.total_revenue), w13Q(n.clients), w13Q(n.rebooked), w13RatioCell(n.rebooked, n.clients, 100, 'pct', 'reb', 'clients'),
      w13Q(p.rebooked), w13Q(p.rebook_visits), w13RatioCell(p.rebooked, p.rebook_visits, 100, 'pct', 'phr', 'phv')]
      .concat(Array.from({ length: nWeeks }, (_, i) => w13Q((r.weekly || [])[i])))
      .concat(hasCur ? [w13Q(r.current)] : []) }; });
  const bits = [w13Dept === 'all' ? '' : w13Dept.toLowerCase(), w13Branch ? w13Branch.map(c => (W13_BRANCH[c] || c)).join('-') : ''].filter(Boolean).map(w13Slug);
  return { name: ['staff-13-week-team'].concat(bits, [t.year]).join('-'),
    sheets: [{ name: 'Team ' + t.year, title: `Staff’s 13 Week · everyone, ${t.year}`,
      subtitle: `${w13Dept === 'all' ? 'Hair and beauty' : w13Dept} · ${w13Branch ? w13Branch.map(c => W13_BRANCH[c] || c).join(' + ') : 'All branches'} · ${w13DayY(t.from)} to ${w13DayY(t.to)}. Sales to ${w13DayY(t.data_through)}.`,
      blocks: [{ cols, rows }],
      legend: [['Service sales', 'Before VAT, retail not included. The year so far is the complete weeks only.'], ['Week columns', 'Service sales for that Monday to Sunday week from Phorest.'], ['Week so far', 'The week still being traded; not in the year’s total.']] }] };
}
