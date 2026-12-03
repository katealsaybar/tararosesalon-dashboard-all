// Employee Records (Kate, 3 Dec 2026): every Phorest staff record in one list, for the Zenoti move ("Employees" on Zenoti data validation call 2).
// What Zenoti brings over from Phorest, what is missing, and four go-live checks. Built from docs/mockups/employee-records.html in the cowork repo.
//
// One call, Level 5 only (migrations/employee_records.sql): employee_records() hands back every record. employee_save() stores a department set by hand
// and the four go-live ticks. Active staff are pulled from Phorest's official API by "phorest data export/employees/sync_employees.py"; leavers and the
// Bahrain list come from the Phorest staff roster; the card's schedule is the Phorest rota (phorest_shifts, the next 14 days).
// Not in Phorest at all: gender (shown as "Not pulled yet") and a department (worked out from the position, changeable on the card).
// Nothing personal is kept in the browser: no names, phones or emails go into localStorage.
//
// Own controls (search, salon, staff, status), so the masthead filters are hidden here, as on the Client Book.
const ER = { q: '', br: 'all', staff: 'cur', stat: 'all', dept: 'all' };
const ER_STORE = 'trs-employee-records';
try { const s = JSON.parse(localStorage.getItem(ER_STORE) || '{}'); if (typeof s.br === 'string') ER.br = s.br; if (s.staff === 'all' || s.staff === 'cur') ER.staff = s.staff; } catch (e) {}
const erSave = () => { try { localStorage.setItem(ER_STORE, JSON.stringify({ br: ER.br, staff: ER.staff })); } catch (e) {} };
let erData = null, erT = null, erOpenKey = '', erSeq = 0;
const ER_BRANCH = { SAA: 'Saadiyat', KCA: 'Khalifa City A', MC: 'Motor City', AQ: 'Al Quoz', BAH: 'Bahrain' };
const ER_BR_OPTS = [['all', 'All salons'], ['SAA', 'Saadiyat'], ['KCA', 'Khalifa City A'], ['MC', 'Motor City'], ['AQ', 'Al Quoz'], ['BAH', 'Bahrain']];
const ER_DEPTS = ['Hair', 'Beauty', 'Accounts', 'Reception', 'Operations', 'Admin'];
const ER_REV = [['roles', 'Staff roles and jobs'], ['svc', 'Employee service capability'], ['sched', 'Schedules and block outs'], ['comm', 'Commissions']];
const ER_HAND = ['Hourly rate *', 'Overtime', 'Employee commissions *', 'Address'];
const ER_NOT = 'Not pulled yet';

const erEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const erNum = n => Number(n || 0).toLocaleString('en-GB');
const erLevelOk = () => typeof TRS_LEVEL !== 'undefined' && TRS_LEVEL >= 5;
const erDay = iso => {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
};
const erPhotoUrl = p => !p ? '' : (/^(https?:|data:)/.test(p) ? p : '/' + encodeURI(String(p).replace(/^\/+/, '')));

function erPrep(r) {
  r.brTxt = ER_BRANCH[r.branch] || r.branch;
  r.res = !!r.archived;
  r.live = r.src === 'live';
  r.miss = [];
  if (!r.res && r.live) {
    if (!r.mobile) r.miss.push('Phone');
    if (!r.email) r.miss.push('Email');
    if (r.svc_role && r.svc === 0) r.miss.push('Services');
    if (r.svc_role && !(r.sch || []).length) r.miss.push('Schedule');
  }
  r.st = r.res ? 'Not moving' : !r.live ? ER_NOT : r.miss.length ? 'Needs a fix' : 'Ready';
  r.act = r.res ? 'Archived' : 'Active';
  r.missTxt = r.res ? 'not moving' : !r.live ? ER_NOT.toLowerCase() : (r.miss.join(', ') || 'none');
  r.revN = ER_REV.filter(k => r.rev[k[0]]).length;
  r.svTxt = r.svc == null || !r.svc_role ? 'n/a' : String(r.svc);
  r.onTxt = r.online == null ? ER_NOT : r.online ? 'On' : 'Off';
  r.phTxt = r.mobile || (r.live ? 'none' : ER_NOT.toLowerCase());
  r.emTxt = r.email || (r.live ? 'none' : ER_NOT.toLowerCase());
  return r;
}

// The rows before the heading filters: search, salon, staff and the status a figure on the lead line picked.
function erVisible() {
  const q = ER.q.trim().toLowerCase();
  return ((erData && erData.rows) || []).filter(r => {
    if (ER.br !== 'all' && r.branch !== ER.br) return false;
    if (ER.staff === 'cur' && r.res) return false;
    if (ER.stat === 'Reviewed' && !(r.live && !r.res && r.revN === 4)) return false;
    if (ER.stat !== 'all' && ER.stat !== 'Reviewed' && r.st !== ER.stat) return false;
    if (q && ![r.name, r.pos, r.dept, r.mobile, r.email].some(v => String(v || '').toLowerCase().includes(q))) return false;
    return true;
  });
}
function erCounts() {
  const act = ((erData && erData.rows) || []).filter(r => !r.res && r.live && (ER.br === 'all' || r.branch === ER.br));
  return { all: act.length, ready: act.filter(r => r.st === 'Ready').length, fix: act.filter(r => r.st === 'Needs a fix').length, rev: act.filter(r => r.revN === 4).length };
}

function erPhoto(r, big) {
  const u = erPhotoUrl(r.photo);
  return `<span class="er-ph${big ? ' big' : ''}">${u ? `<img src="${erEsc(u)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>`;
}
const erActPill = r => `<span class="erc-pill${r.res ? '' : ' act'}">${r.act}</span>`;
const erStPill = r => `<span class="erc-pill ${r.st === 'Ready' ? 'act' : r.st === 'Needs a fix' ? 'arc' : ''}">${erEsc(r.st)}</span>`;
const erMuted = t => `<span class="erc-muted">${erEsc(t)}</span>`;

function erCols() {
  return [
    { k: 'name', l: 'Name', t: 'txt', noVals: 1, raw: r => r.name, disp: r => r.name,
      cell: r => `<span class="er-who" data-erk="${erEsc(r.k)}">${erPhoto(r)}<span class="erc-name">${erEsc(r.name)}</span></span>` },
    { k: 'act', l: 'Status', t: 'txt', raw: r => r.act, disp: r => r.act, cell: erActPill },
    { k: 'st', l: 'Go-live', t: 'txt', raw: r => r.st, disp: r => r.st, cell: erStPill },
    { k: 'miss', l: 'Missing', t: 'txt', raw: r => r.missTxt, disp: r => r.missTxt, cell: r => r.miss.length ? erEsc(r.missTxt) : erMuted(r.missTxt) },
    { k: 'rev', l: 'Reviewed', t: 'txt', raw: r => r.res ? 'n/a' : r.revN + ' of 4', disp: r => r.res ? 'n/a' : r.revN + ' of 4',
      cell: r => r.res ? erMuted('n/a') : `<span class="erc-pill${r.revN === 4 ? ' act' : ''}">${r.revN} of 4</span>` },
    { k: 'salon', l: 'Salon', t: 'txt', raw: r => r.brTxt, disp: r => r.brTxt, cell: r => erEsc(r.brTxt) },
    { k: 'pos', l: 'Position', t: 'txt', raw: r => r.pos, disp: r => r.pos, cell: r => erEsc(r.pos) },
    { k: 'dept', l: 'Department', t: 'txt', raw: r => r.dept, disp: r => r.dept, cell: r => erEsc(r.dept) },
    { k: 'phone', l: 'Phone', t: 'txt', noVals: 1, raw: r => r.phTxt, disp: r => r.phTxt, cell: r => r.mobile ? erEsc(r.mobile) : erMuted(r.phTxt) },
    { k: 'email', l: 'Email', t: 'txt', noVals: 1, raw: r => r.emTxt, disp: r => r.emTxt, cell: r => r.email ? erEsc(r.email) : erMuted(r.emTxt) },
    { k: 'gender', l: 'Gender', t: 'txt', raw: () => ER_NOT, disp: () => ER_NOT, cell: () => erMuted(ER_NOT) },
    { k: 'online', l: 'Show online', t: 'txt', raw: r => r.onTxt, disp: r => r.onTxt, cell: r => r.online == null ? erMuted(r.onTxt) : erEsc(r.onTxt) },
    { k: 'svc', l: 'Services', t: 'txt', raw: r => r.svTxt, disp: r => r.svTxt, cell: r => r.svTxt === 'n/a' ? erMuted('n/a') : erEsc(r.svTxt) },
    { k: 'code', l: 'Employee Code', t: 'txt', raw: () => 'By Zenoti', disp: () => 'By Zenoti', cell: () => erMuted('By Zenoti') }
  ];
}

function erShell() {
  const opt = (v, l, cur) => `<option value="${v}"${cur === v ? ' selected' : ''}>${erEsc(l)}</option>`;
  return `<div class="er">
    <h1>Employee Records</h1>
    <p class="er-lead" id="erLead"></p>
    ${typeof whyWall === 'function' ? whyWall([
      ['Why this page', 'One record per person, with what Zenoti brings over from Phorest, so we see the gaps before the move.'],
      ['Why now', 'Zenoti\'s data validation call was on 03 Dec 2026. What we fix in Phorest now is what we find in Zenoti.'],
      ['If we do nothing', 'People land in Zenoti with no email, no services or no schedule, and we fix them one by one after go-live.']]) : ''}
    <div class="er-bar">
      <input id="erQ" class="er-in" type="search" inputmode="search" autocomplete="off" placeholder="Name, position, phone or email" aria-label="Search staff" value="${erEsc(ER.q)}">
      <select id="erB" class="er-sel" aria-label="Salon">${ER_BR_OPTS.map(o => opt(o[0], o[1], ER.br)).join('')}</select>
      <select id="erS" class="er-sel" aria-label="Staff">${opt('cur', 'Active staff', ER.staff)}${opt('all', 'With archived', ER.staff)}</select>
      <button type="button" class="er-sel er-phone" data-sxcm="er">Sort and filter</button>
      <button type="button" class="er-btn" id="erClear" hidden>Clear filters</button>
      ${typeof rexButtons === 'function' ? rexButtons('erExport') : ''}
    </div>
    <p class="er-meta" id="erMeta" aria-live="polite"></p>
    <div class="er-card"><table id="erTbl"></table><div class="sx-pager" id="erPg"></div></div>
    <p class="er-foot">Active staff are copied from Phorest's staff list, leavers and Bahrain from the Phorest staff roster. The same person has a record at every salon where she has a Phorest login. Gender is not in Phorest, so it shows as not pulled yet and is not counted as missing. Phone and email are missing only where Phorest has none. Schedule is the Phorest rota for the next 14 days. Department is worked out from the position and can be changed on the card. Show online is the opposite of Phorest's hide from online booking.</p>
  </div>
  <div class="er-scrim" id="erScrim" hidden><div class="erc-dlg" id="erDlg" role="dialog" aria-modal="true" aria-labelledby="ercTitle"></div></div>`;
}

function erLead() {
  const el = document.getElementById('erLead'); if (!el) return;
  const c = erCounts();
  const fig = (stat, n) => `<button type="button" class="fig" data-stat="${stat}" aria-label="Show these ${n}">${erNum(n)}</button>`;
  el.innerHTML = `${fig('Ready', c.ready)} of ${fig('all', c.all)} active records are ready to move. ${fig('Needs a fix', c.fix)} need a fix first. ${fig('Reviewed', c.rev)} are fully checked for go-live.`;
}

function erAfter(T, rows) {
  const clr = document.getElementById('erClear'); if (clr) clr.hidden = !(T.active() || ER.stat !== 'all');
  const meta = document.getElementById('erMeta');
  if (meta) meta.textContent = ER.stat !== 'all' ? `Showing: ${ER.stat === 'Reviewed' ? 'fully checked' : ER.stat}. ${erNum(rows.length)} record${rows.length === 1 ? '' : 's'}.` : '';
  TRSheet.pager('#erPg', T, rows, 'records');
  document.querySelectorAll('#erTbl tbody tr').forEach(tr => {
    const w = tr.querySelector('[data-erk]'); if (!w) return;
    tr.classList.add('erc-row'); tr.dataset.erk = w.dataset.erk;
    const r = erFind(w.dataset.erk);
    if (r && r.res) tr.classList.add('er-res');
    tr.tabIndex = 0; tr.setAttribute('role', 'button'); tr.setAttribute('aria-label', 'Open ' + (r ? r.name : 'record'));
  });
}
const erFind = k => ((erData && erData.rows) || []).find(r => r.k === k);

function erPaint() {
  erLead();
  if (!erT) erT = TRSheet.table({ id: 'er', el: '#erTbl', limit: 10, rows: erVisible, cols: erCols(), after: erAfter });
  erT.draw();
}

function erWire(el) {
  const q = el.querySelector('#erQ'), b = el.querySelector('#erB'), s = el.querySelector('#erS');
  let timer = 0;
  q.addEventListener('input', () => { ER.q = q.value; clearTimeout(timer); timer = setTimeout(() => { erT.page = 0; erPaint(); }, 200); });
  b.addEventListener('change', () => { ER.br = b.value; erSave(); erT.page = 0; erPaint(); });
  s.addEventListener('change', () => { ER.staff = s.value; erSave(); erT.page = 0; erPaint(); });
  el.querySelector('#erClear').addEventListener('click', () => { erT.clear(); ER.stat = 'all'; erPaint(); });
  el.addEventListener('click', e => {
    const f = e.target.closest && e.target.closest('#erLead [data-stat]');
    if (f) { ER.stat = ER.stat === f.dataset.stat ? 'all' : f.dataset.stat; if (ER.stat !== 'all' && ER.staff === 'all') { ER.staff = 'cur'; const sv = el.querySelector('#erS'); if (sv) sv.value = 'cur'; } erT.page = 0; erPaint(); return; }
    const row = e.target.closest && e.target.closest('tr.erc-row');
    if (row && !e.target.closest('a,button')) erCard(row.dataset.erk);
  });
  el.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('erc-row')) { e.preventDefault(); erCard(e.target.dataset.erk); }
  });
  const scrim = el.querySelector('#erScrim');
  scrim.addEventListener('click', e => { if (e.target === scrim) erClose(); });
  scrim.addEventListener('click', erCardClick);
  if (!window.__erKey) { window.__erKey = 1; document.addEventListener('keydown', erKey); }
}
function erKey(e) {
  const sc = document.getElementById('erScrim');
  if (!sc || sc.hidden) return;
  if (e.key === 'Escape') erClose();
  if (e.key === 'ArrowLeft') erStep(-1);
  if (e.key === 'ArrowRight') erStep(1);
}

// ---- the card ----
let erTab = 'fields';
const erFrow = (l, v, m) => `<div class="er-f"><span class="l">${erEsc(l)}</span><span class="v">${v}</span><span class="m">${m || ''}</span></div>`;
const erOk = '<span class="er-ok">Moves over</span>', erBad = '<span class="er-bad">Missing</span>';
const erMiss = '<span class="er-bad">Missing</span>';

function erFields(r) {
  const rows = [
    erFrow('Name', erEsc(r.name), erOk),
    erFrow('Phone', r.mobile ? erEsc(r.mobile) : (r.live ? erMiss : erMuted(ER_NOT)), r.mobile ? erOk : (r.live ? erBad : '')),
    erFrow('Email', r.email ? erEsc(r.email) : (r.live ? erMiss : erMuted(ER_NOT)), r.email ? erOk : (r.live ? erBad : '')),
    erFrow('Gender', erMuted(ER_NOT + ' (not a Phorest field)'), ''),
    erFrow('Job information', `${erEsc(r.pos)} ${erMuted('Phorest position')}`, erOk),
    erFrow('Show Online flag', r.online == null ? erMuted(ER_NOT) : r.online ? 'On' : 'Off', 'Moves as it is'),
    erFrow('Service association', r.svc_role ? (r.svc == null ? erMuted(ER_NOT) : r.svc ? erNum(r.svc) + ' services linked' : erMiss) : 'Not a service role', r.svc_role && r.svc === 0 ? erBad : ''),
    erFrow('Schedules and breaks', !r.live ? erMuted(ER_NOT) : (r.sch || []).length ? erNum(r.sch.length) + ' shifts in the next 14 days' : (r.svc_role ? erMiss : 'No shifts in the next 14 days'), r.live && r.svc_role && !(r.sch || []).length ? erBad : ''),
    erFrow('Employee Code', erMuted('Assigned by Zenoti'), '')
  ];
  return `<h4>What moves to Zenoti</h4><div class="er-fl">${rows.join('')}</div>`;
}
function erSched(r) {
  if (!r.live) return `<h4>Schedule</h4><div class="erc-empty"><b>${ER_NOT}.</b><br>The Phorest rota is read for active staff at the four UAE salons.</div>`;
  const days = r.sch || [];
  if (!days.length) return `<h4>Schedule</h4><div class="erc-empty"><b>No shifts in the next 14 days.</b><br>${r.svc_role ? 'Add the rota in Phorest before go-live.' : 'This is not a service role, so it may be normal.'}</div>`;
  return `<h4>Next 14 days in Phorest</h4><div class="er-fl">${days.map(d => erFrow(erDay(d[0]), erEsc(String(d[1]).slice(0, 5) + ' to ' + String(d[2]).slice(0, 5)), '')).join('')}</div>`;
}
function erRev(r) {
  if (r.res) return '<h4>Before go-live</h4><div class="erc-empty"><b>Archived in Phorest.</b><br>Nothing to check, this record does not move.</div>';
  return `<h4>Before go-live</h4><div class="er-chk">${ER_REV.map(k => `<button type="button" data-rev="${k[0]}" aria-pressed="${r.rev[k[0]] ? 'true' : 'false'}"><span class="er-box">&#10003;</span><span>${erEsc(k[1])}</span></button>`).join('')}</div>`;
}
function erHand() {
  return `<h4>Not moving, add by hand in Zenoti</h4><div class="er-chips">${ER_HAND.map(h => `<span class="er-chip">${erEsc(h)}</span>`).join('')}</div><p class="erc-sum" style="margin-top:10px">* Add by hand on the Zenoti pages.</p>`;
}
function erDrawTab(r) {
  const p = document.getElementById('ercPane'); if (!p) return;
  p.innerHTML = erTab === 'sched' ? erSched(r) : erTab === 'rev' ? erRev(r) : erTab === 'hand' ? erHand() : erFields(r);
  document.querySelectorAll('#ercTabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === erTab ? 'true' : 'false'));
}
function erCard(k) {
  const r = erFind(k); if (!r) return;
  erOpenKey = k;
  const list = erT.rows(), ix = list.findIndex(x => x.k === k);
  const d = document.getElementById('erDlg');
  const deptSel = `<select id="ercDept" class="er-sel" aria-label="Department">${['', ...ER_DEPTS].map(v => `<option value="${v}"${(v === '' ? !r.dept_set : r.dept_set && r.dept === v) ? ' selected' : ''}>${v === '' ? (r.dept_set ? 'Automatic' : 'Automatic (' + erEsc(r.dept) + ')') : v}</option>`).join('')}</select>`;
  d.innerHTML = `<div class="erc-top"><div style="min-width:0;display:flex;align-items:flex-end;gap:14px">${erPhoto(r, 1)}<div style="min-width:0"><h3 id="ercTitle">${erEsc(r.name)}</h3>
      <div class="erc-meta">${erActPill(r)}${erStPill(r)}<span>${erEsc(r.brTxt)}</span><span>${erEsc(r.dept)}</span></div></div></div>
    <div class="erc-nav"><button class="erc-ib lbl" type="button" data-nav="-1" aria-label="Previous person"${ix <= 0 ? ' disabled' : ''}>&lsaquo;<span class="t">Previous</span></button><button class="erc-ib lbl" type="button" data-nav="1" aria-label="Next person"${ix < 0 || ix >= list.length - 1 ? ' disabled' : ''}><span class="t">Next</span>&rsaquo;</button><button class="erc-ib" type="button" data-close="1" aria-label="Close">&times;</button></div></div>
    <div class="erc-sc" id="ercSc"><div class="erc-contact"><div><span>Phone</span>${r.mobile ? erEsc(r.mobile) : erMuted(r.live ? 'No phone in Phorest' : ER_NOT)}</div><div><span>Email</span>${r.email ? erEsc(r.email) : erMuted(r.live ? 'No email in Phorest' : ER_NOT)}</div><div><span>Gender</span>${erMuted(ER_NOT)}</div><div><span>Employee Code</span>${erMuted('Assigned by Zenoti')}</div></div>
    <div class="erc-tiles">
      <button class="erc-tile" type="button" data-go="fields"><div class="k">Position</div><div class="v" style="font-size:17px">${erEsc(r.pos)}</div><div class="s">becomes the Job</div></button>
      <div class="erc-tile"><div class="k">Department</div><div class="v" style="font-size:15px">${deptSel}</div><div class="s">change if it is wrong</div></div>
      <button class="erc-tile" type="button" data-go="fields"><div class="k">Services</div><div class="v">${erEsc(r.svTxt)}</div><div class="s">${r.svc_role ? 'linked in Phorest' : 'not a service role'}</div></button>
      <button class="erc-tile" type="button" data-go="sched"><div class="k">Schedule</div><div class="v">${r.live ? ((r.sch || []).length ? r.sch.length + ' shifts' : 'none') : 'n/a'}</div><div class="s">next 14 days</div></button>
    </div>
    <div class="erc-tabs" id="ercTabs" role="tablist"><button type="button" role="tab" data-tab="fields">Moves over${r.miss.length ? `<span class="n">${r.miss.length} missing</span>` : ''}</button><button type="button" role="tab" data-tab="sched">Schedule</button><button type="button" role="tab" data-tab="rev"><span class="lg">Before go-live</span><span class="sm">Go-live</span><span class="n">${r.res ? 'n/a' : r.revN + ' of 4'}</span></button><button type="button" role="tab" data-tab="hand">By hand</button></div>
    <div class="erc-pane" id="ercPane" role="tabpanel"></div></div>`;
  document.getElementById('erScrim').hidden = false; document.body.style.overflow = 'hidden';
  erDrawTab(r);
  const sel = document.getElementById('ercDept');
  if (sel) sel.addEventListener('change', async () => {
    try { const { error } = await sb.rpc('employee_save', { p_key: r.k, p_department: sel.value, p_rev: null }); if (error) throw error; await erLoad(true); erCard(r.k); }
    catch (e) { console.error(e); alert('The department did not save. Try again.'); }
  });
}
function erClose() { const s = document.getElementById('erScrim'); if (s) s.hidden = true; document.body.style.overflow = ''; erOpenKey = ''; }
function erStep(n) {
  const list = erT.rows(), ix = list.findIndex(x => x.k === erOpenKey), nx = list[ix + n];
  if (nx) erCard(nx.k);
}
async function erCardClick(e) {
  const t = e.target; if (!t.closest) return;
  if (t.closest('[data-close]')) { erClose(); return; }
  const nv = t.closest('[data-nav]'); if (nv) { if (!nv.disabled) erStep(Number(nv.dataset.nav)); return; }
  const go = t.closest('[data-go]'); if (go) { erTab = go.dataset.go; erDrawTab(erFind(erOpenKey)); return; }
  const tb = t.closest('#ercTabs [data-tab]'); if (tb) { erTab = tb.dataset.tab; erDrawTab(erFind(erOpenKey)); return; }
  const rv = t.closest('[data-rev]');
  if (rv) {
    const r = erFind(erOpenKey); if (!r) return;
    const on = rv.getAttribute('aria-pressed') !== 'true', was = r.rev[rv.dataset.rev];
    r.rev[rv.dataset.rev] = on; rv.setAttribute('aria-pressed', on ? 'true' : 'false'); erPrep(r);
    try {
      const { error } = await sb.rpc('employee_save', { p_key: r.k, p_department: null, p_rev: r.rev });
      if (error) throw error;
    } catch (err) {
      console.error(err); r.rev[rv.dataset.rev] = was; rv.setAttribute('aria-pressed', was ? 'true' : 'false'); erPrep(r);
      alert('That tick did not save. Try again.');
    }
    const badge = document.querySelector('#ercTabs [data-tab="rev"] .n'); if (badge) badge.textContent = r.revN + ' of 4';
    erPaint();
  }
}

// XLSX and CSV: every record after the search, the salon, the staff pick and the heading filters.
async function erExport() {
  if (!erLevelOk() || !erT) return null;
  const rows = erT.rows(); if (!rows.length) return null;
  const cols = ['Name', 'Status', 'Go-live', 'Missing', 'Reviewed', 'Salon', 'Position', 'Department', 'Phone', 'Email', 'Gender', 'Show online', 'Services', 'Employee Code'].map(l => ({ label: l, fmt: 'text' }));
  const sheet = {
    name: 'Employee Records', title: 'Employee Records',
    subtitle: `${erNum(rows.length)} records. Copy of Phorest staff data. Gender is not in Phorest. Employee Code is assigned by Zenoti.`,
    blocks: [{ cols, rows: rows.map(r => ({ cells: [r.name, r.act, r.st, r.missTxt, r.res ? 'n/a' : r.revN + ' of 4', r.brTxt, r.pos, r.dept, r.mobile || '', r.email || '', '', r.onTxt, r.svTxt, 'By Zenoti'] })) }]
  };
  return { name: 'employee-records', sheets: [sheet] };
}

async function erLoad(quiet) {
  const seq = ++erSeq;
  try {
    const { data, error } = await sb.rpc('employee_records');
    if (error) throw error;
    if (seq !== erSeq) return;
    erData = { rows: (data || []).map(erPrep) };
    if (!quiet || erT) erPaint();
  } catch (e) {
    console.error(e);
    const t = document.getElementById('erTbl'); if (t && !quiet) t.outerHTML = '<p class="er-meta" style="padding:10px 4px">The records did not load. Refresh to try again.</p>';
  }
}

function renderEmployeeRecords() {
  const el = document.getElementById('employeeRecordsContent');
  if (!el) return;
  if (!document.getElementById('erCss')) { const l = document.createElement('link'); l.id = 'erCss'; l.rel = 'stylesheet'; l.href = '/css/employee-records.css?v=fdafa8bc'; document.head.appendChild(l); }
  if (!erLevelOk()) { el.innerHTML = '<div class="er"><p class="er-meta" style="padding:20px 0">Employee Records is for Level 5 only.</p></div>'; return; }
  erT = null; erData = null; ER.stat = 'all';
  el.innerHTML = erShell();
  erWire(el);
  erLoad();
}
