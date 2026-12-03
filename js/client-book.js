// Client Book (Kate, 22 Oct 2026): the Phorest client list, contact details, client notes and the notes on each
// visit, in one place. Pulled from Phorest on 21 Oct 2026 for the Zenoti move, so it is a snapshot, not live.
//
// Two calls (migrations/client_book.sql), both Level 5 only and both read only:
//   client_book_search   a page of clients: name, phone, email, branches, and whether there is a note
//   client_book_card     one client: contact details, the client note, every visit that has a note
// Heading menus (Kate, 2 Dec 2026): sort and filters reach all the clients, not only the rows on screen. client_book_list takes the sort and the column
// filters, client_book_values gives the tick list for Branch, Status and Notes (migrations/client_book_sort_filter.sql, Status added by client_book_status.sql). Until that migration is applied the
// page falls back to client_book_search and the menus work on the rows on the page, and says so.
// The tables behind them are owner_read only and the functions refuse anyone under Level 5, because the
// dashboard's table policies check membership, not level. Nothing here is stored in the browser except the
// branch pick: no names, phones, emails or notes ever go into localStorage.
//
// Own controls (search, branch), so the masthead filters are hidden here, as on Client Mix.
// Not in the pull: photos on visits (only how many), patch tests, consultation forms, reviews tabs.
const CB_STORE = 'trs-client-book';
const CB = { branch: 'all', q: '', page: 0, size: 10, legacy: false };
const CB_SIZES = [10, 20, 50, 100];   // rows on a page (Kate, 11 Nov 2026: 10 to start, then 20, 50, 100; the search call itself stops at 100)
try {
  const s = JSON.parse(localStorage.getItem(CB_STORE) || '{}');
  if (typeof s.branch === 'string') CB.branch = s.branch;
  if (CB_SIZES.includes(s.size)) CB.size = s.size;
} catch (e) {}
const cbSave = () => { try { localStorage.setItem(CB_STORE, JSON.stringify({ branch: CB.branch, size: CB.size })); } catch (e) {} };
let cbData = null, cbSeq = 0, cbTimer = 0, cbOpen = '', cbT = null;
const CB_BRANCH = { SAA: 'Saadiyat', KCA: 'Khalifa City A', MC: 'Motor City', AQ: 'Al Quoz', MRY: 'Marasy', FRA: 'Fratelli', BAH: 'Bahrain' };
const CB_TOGGLE = [['all', 'All branches'], ['SAA', 'Saadiyat'], ['KCA', 'Khalifa City A'], ['MC', 'Motor City'], ['AQ', 'Al Quoz'],
  ['MRY', 'Marasy (closed)'], ['FRA', 'Fratelli (closed)'], ['BAH', 'Bahrain']];

const cbEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cbNum = n => Number(n || 0).toLocaleString('en-GB');
// Phorest has "-" or "." typed into the last name box when there is none: drop those.
const cbName = r => [r.first, r.last].filter(x => x && /[\p{L}\p{N}]/u.test(x)).join(' ').trim() || 'No name';
const cbDay = iso => {
  if (!iso) return 'No date';
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};
const cbBranches = list => (list || []).map(c => cbEsc(CB_BRANCH[c] || c)).join(', ');
const cbKey = (b, i) => b + '|' + i;
// Phorest note text is free typing: keep the line breaks, escape everything else.
const cbText = s => cbEsc(s).replace(/\r?\n/g, '<br>');
const cbLevelOk = () => typeof TRS_LEVEL !== 'undefined' && TRS_LEVEL >= 5;

function cbShell() {
  const opts = CB_TOGGLE.map(([k, l]) => `<option value="${k}"${CB.branch === k ? ' selected' : ''}>${cbEsc(l)}</option>`).join('');
  return `<style>
    .cb h1{font-family:'Playfair Display',Georgia,serif;font-weight:500;font-size:28px;margin:6px 0 4px}
    .cb .cb-sub{color:var(--muted);font-size:13px;margin:0 0 16px;max-width:780px;line-height:1.5}
    .cb-bar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-bottom:12px}
    .cb-in{flex:1 1 280px;min-width:0;border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:999px;padding:8px 16px;font:inherit;font-size:14px}
    .cb-sel{border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:999px;padding:7px 12px;font:inherit;font-size:13px}
    .cb-meta{color:var(--muted);font-size:12px;margin:0 0 8px;min-height:16px}
    .cb-card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-card);padding:6px 14px 10px;margin-bottom:14px}
    .cb{--sx-top:var(--topbar-cond-h,104px)}
    #cbTbl{width:100%;border-collapse:collapse;font-size:13px}
    #cbTbl td{padding:9px 8px;border-bottom:1px solid var(--border2);vertical-align:top}
    #cbTbl tr.cb-row{cursor:pointer}
    #cbTbl tr.cb-row:hover td,#cbTbl tr.cb-row:focus-visible td,#cbTbl tr.cb-row.on td{background:var(--surface2)}
    #cbTbl tr.cb-row:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
    #cbTbl td.cb-det{padding:14px 12px 18px;background:var(--surface2)}
    #cbTbl tr.cb-detrow td.cb-det::before{content:none!important}
    .cb-phone{display:none}
    .cb-pill{display:inline-block;border-radius:999px;padding:1px 8px;font-size:11px;background:var(--surface2);color:var(--muted);margin-right:4px;white-space:nowrap}
    .cb-pill.warn{background:var(--warn-bg);color:var(--warn)}
    .cb-muted{color:var(--muted)}
    .cb-grid{display:grid;grid-template-columns:minmax(220px,300px) 1fr;gap:18px 28px}
    .cb-eye{font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);margin:0 0 6px}
    .cb-kv{margin:0 0 4px;font-size:13px;line-height:1.5;overflow-wrap:anywhere}
    .cb-kv span{color:var(--muted)}
    .cb-note{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.5;margin:0 0 14px;overflow-wrap:anywhere}
    .cb-visit{border-top:1px solid var(--border);padding:9px 0}
    .cb-visit:first-of-type{border-top:0}
    .cb-visit b{font-weight:600}
    .cb-visit .cb-at{color:var(--muted);font-size:12px;margin-left:6px}
    .cb-visit p{margin:4px 0 0;font-size:13px;line-height:1.5;overflow-wrap:anywhere}
    .cb-visit .cb-svc{color:var(--muted);font-size:12px;margin-top:3px}
    .cb-more{display:none}.cb-visits.all .cb-more{display:block}
    .cb-btn{border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:999px;padding:5px 14px;font:inherit;font-size:13px;cursor:pointer}
    .cb-btn:disabled{opacity:.4;cursor:default}
    .cb-pager{display:flex;flex-wrap:wrap;align-items:center;gap:10px;justify-content:flex-end;padding:10px 0 2px}
    .cb-pgtxt{margin-right:auto;color:var(--muted);font-size:13px}
    .cb-foot{color:var(--muted);font-size:12px;line-height:1.5;margin:12px 0 0;max-width:780px}
    @media (max-width:760px){.cb-phone{display:inline-block}.cb-in,.cb-sel{min-height:44px}.cb-meta,.cb-foot,.cb-pill{font-size:13px}.cb-grid{grid-template-columns:1fr}.cb h1{font-size:24px}.cb-btn{min-height:44px}}
  </style>
  <div class="cb">
    <h1>Client Book</h1>
    <p class="cb-sub">Every Phorest client with their phone, email, client note and the notes on their visits. Search by name, phone number or email, then tap a client to open the card. Level 6 only. This is a copy taken from Phorest on 21 Oct 2026, so anything typed in Phorest after that is not here.</p>
    ${whyWall([
      ['Why this page', 'It is where a client\'s contact details, her client note and the notes written on her visits sit together, so you know who she is before you reach out.'],
      ['Why now', 'The list is a copy taken on 21 Oct 2026, so it shows how each client stood on that date and nothing newer.'],
      ['If we do nothing', 'Client notes and visit notes stay scattered, and we meet a client without what we already know about her.']],
      'Kate opens three client cards from different branches and checks the notes read correctly, before anyone relies on this copy.')}
    <div class="cb-bar">
      <input id="cbQ" class="cb-in" type="search" inputmode="search" autocomplete="off" placeholder="Name, phone number or email" aria-label="Search clients" value="${cbEsc(CB.q)}">
      <select id="cbB" class="cb-sel" aria-label="Branch">${opts}</select>
      <select id="cbN" class="cb-sel" aria-label="Rows on a page">${CB_SIZES.map(n => `<option value="${n}"${CB.size === n ? ' selected' : ''}>${n} rows</option>`).join('')}</select>
      <button type="button" class="cb-sel cb-phone" data-sxcm="cb">Sort and filter</button>
      <button type="button" class="cb-btn" id="cbClear" hidden>Clear filters</button>
      ${typeof rexButtons === 'function' ? rexButtons('cbExport') : ''}
    </div>
    <p class="cb-meta" id="cbMeta" aria-live="polite"></p>
    <div class="cb-card"><div id="cbBody"><p class="cb-meta">Loading…</p></div></div>
    <p class="cb-foot">A client sits under every Phorest branch whose list they are on, so one person can show two branches. Marasy and Fratelli are closed, and the Marasy, Khalifa City A and Saadiyat labels are matched from the data, not named by Phorest. Only visits that have a note are kept. Photos on a visit show as a count only. Patch tests, consultation forms and review tabs were not pulled. Email shows only when it is a real one: a shared or missing email shows as a label.</p>
  </div>`;
}

function cbWire() {
  const el = document.getElementById('cbQ'), sel = document.getElementById('cbB'), body = document.getElementById('cbBody');
  if (el && !el.dataset.w) {
    el.dataset.w = '1';
    el.addEventListener('input', () => {
      CB.q = el.value; CB.page = 0; cbOpen = '';
      clearTimeout(cbTimer); cbTimer = setTimeout(cbLoad, 300);
    });
  }
  if (sel && !sel.dataset.w) {
    sel.dataset.w = '1';
    sel.addEventListener('change', () => { CB.branch = sel.value; CB.page = 0; cbOpen = ''; cbSave(); cbLoad(); });
  }
  const nsel = document.getElementById('cbN');
  if (nsel && !nsel.dataset.w) {
    nsel.dataset.w = '1';
    nsel.addEventListener('change', () => { CB.size = Number(nsel.value) || 10; CB.page = 0; cbOpen = ''; cbSave(); cbLoad(); });
  }
  const clr = document.getElementById('cbClear');
  if (clr && !clr.dataset.w) { clr.dataset.w = '1'; clr.addEventListener('click', () => { if (cbT) { cbT.clear(); cbOpen = ''; cbT.apply(); } }); }
  if (body && !body.dataset.w) {
    body.dataset.w = '1';
    body.addEventListener('click', cbClick);
    body.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('cb-row')) { e.preventDefault(); cbClick(e); }
    });
  }
}

function cbClick(e) {
  const t = e.target;
  const pg = t.closest && t.closest('[data-pg]');
  if (pg) { CB.page = Math.max(0, CB.page + Number(pg.dataset.pg)); cbOpen = ''; cbLoad(); return; }
  const more = t.closest && t.closest('[data-more]');
  if (more) { const v = more.parentNode.querySelector('.cb-visits'); if (v) { v.classList.add('all'); more.remove(); } return; }
  const row = t.closest && t.closest('tr.cb-row');
  if (row) cbToggle(row);
}

async function cbToggle(row) {
  const ref = row.querySelector('[data-cbi]');
  if (!ref) return;
  const key = cbKey(ref.dataset.cbb, ref.dataset.cbi);
  const body = document.getElementById('cbBody');
  body.querySelectorAll('tr.cb-detrow').forEach(r => r.remove());
  body.querySelectorAll('tr.cb-row.on').forEach(r => r.classList.remove('on'));
  if (cbOpen === key) { cbOpen = ''; return; }
  cbOpen = key;
  row.classList.add('on');
  const cols = row.children.length;
  const det = document.createElement('tr');
  det.className = 'cb-detrow';
  det.innerHTML = `<td class="cb-det" colspan="${cols}"><p class="cb-meta">Loading the card…</p></td>`;
  row.after(det);
  try {
    const { data, error } = await sb.rpc('client_book_card', { p_branch: ref.dataset.cbb, p_id: ref.dataset.cbi });
    if (error) throw error;
    if (cbOpen !== key) return;
    det.firstChild.innerHTML = data ? cbCard(data) : '<p class="cb-meta">This client is not in the copy any more.</p>';
  } catch (err) {
    console.error(err);
    if (cbOpen === key) det.firstChild.innerHTML = '<p class="cb-meta">The card did not load. Tap the row to try again.</p>';
    cbOpen = '';
  }
}

function cbCard(c) {
  const email = c.email_status === 'real' ? cbEsc(c.email)
    : `<span class="cb-muted">${c.email_status === 'no email' ? 'No email on file' : 'Shared email, not theirs (' + cbEsc(c.email || '') + ')'}</span>`;
  const note = c.note && c.note.notes && String(c.note.notes).trim() ? c.note : null;
  const visits = c.visits || [];
  const vHtml = visits.map((v, n) => {
    const items = (v.items || []).map(s => {
      const bad = s.state === 'CANCELED' ? 'Cancelled' : s.state === 'NO_SHOW' ? 'No show' : '';
      return `${cbEsc(s.desc || 'Service')}${s.st ? ' with ' + cbEsc(s.st) : ''}${bad ? ` <span class="cb-pill warn">${bad}</span>` : ''}`;
    });
    return `<div class="cb-visit${n >= 10 ? ' cb-more' : ''}"><b>${cbEsc(cbDay(v.date))}</b><span class="cb-at">${cbEsc(String(v.at || '').trim())}</span>
      ${v.notes && String(v.notes).trim() ? `<p>${cbText(v.notes)}</p>` : ''}
      ${items.length ? `<div class="cb-svc">${items.join(' · ')}</div>` : ''}
      ${v.images ? `<div class="cb-svc">${cbNum(v.images)} photo${v.images === 1 ? '' : 's'} on this visit in Phorest, not copied here</div>` : ''}</div>`;
  }).join('');
  return `<div class="cb-grid">
    <div>
      <div class="cb-eye">Contact</div>
      <p class="cb-kv"><span>Phone</span> ${c.mobile ? cbEsc(c.mobile) : '<span class="cb-muted">None on file</span>'}</p>
      <p class="cb-kv"><span>Email</span> ${email}</p>
      <p class="cb-kv"><span>Branches</span> ${cbBranches(c.branches) || '<span class="cb-muted">Not matched</span>'}</p>
      ${c.archived ? '<p class="cb-kv"><span class="cb-pill warn">Archived in Phorest</span></p>' : ''}
      <p class="cb-kv"><span>Phorest ID</span> ${cbEsc(c.id)}</p>
      <p class="cb-kv"><span>Copied</span> ${cbEsc(cbDay(c.pulled_at))}</p>
    </div>
    <div>
      <div class="cb-eye">Client note</div>
      ${note ? `<div class="cb-note">${cbText(note.notes)}${note.archived ? ' <span class="cb-pill">archived note</span>' : ''}</div>` : '<p class="cb-kv cb-muted" style="margin-bottom:14px">No note on the client card.</p>'}
      <div class="cb-eye">Visit notes${visits.length ? ` (${cbNum(visits.length)})` : ''}</div>
      ${visits.length ? `<div class="cb-visits">${vHtml}</div>${visits.length > 10 ? `<button type="button" class="cb-btn" data-more="1" style="margin-top:8px">Show all ${cbNum(visits.length)} visits</button>` : ''}` : '<p class="cb-kv cb-muted">No visit has a note.</p>'}
    </div>
  </div>`;
}

// The list is the shared Sheets table (sheet-table.js): a menu on every heading (sort, filter by condition, filter by values), one labelled card per row on a phone.
// The search call hands back one page at a time (10 to 100 of 44,938), so the heading menus work on the rows on screen; the search box and Branch reach everyone.
const cbMailTxt = r => r.email ? r.email : (r.email_status === 'no email' ? 'none' : 'shared, not theirs');
const cbNotesTxt = r => [r.has_note ? 'client note' : '', r.visit_notes ? `${cbNum(r.visit_notes)} visit note${r.visit_notes === 1 ? '' : 's'}` : ''].filter(Boolean).join(' + ') || 'none';
const cbStatusTxt = r => r.archived ? 'Archived' : 'Active';
const cbBranchTxt = r => (r.branches || []).map(c => CB_BRANCH[c] || c).join(', ') || 'not matched';
// What the server is asked: the sort and the column filters the Sheets menus hold (cbT.sort, cbT.f). skip leaves one column's own filter out (its tick list).
function cbFilters(skip) {
  const o = {};
  if (cbT) Object.keys(cbT.f).forEach(k => {
    if (k === skip) return;
    const f = cbT.f[k];
    o[k] = { op: f.op || '', a: f.a == null ? '' : String(f.a), vals: f.vals ? Array.from(f.vals) : null };
  });
  return o;
}
const cbSort = () => cbT && cbT.sort ? { k: cbT.sort.k, dir: cbT.sort.dir } : null;
const cbListArgs = (q, br, limit, offset) => ({ p_q: q, p_branch: br, p_limit: limit, p_offset: offset, p_sort: cbSort(), p_filters: cbFilters() });
const cbNoFn = e => !!e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function|does not exist/i.test(String(e.message || '')));
const cbRemote = {
  change: () => { CB.page = 0; cbOpen = ''; cbLoad(); },
  values: async key => {
    const { data, error } = await sb.rpc('client_book_values', { p_col: key, p_q: CB.q.trim(), p_branch: CB.branch, p_filters: cbFilters(key) });
    if (error) throw error;
    return (data && data.values) || [];
  }
};
// The same count again under the table, next to Previous and Next (Kate, 2 Dec 2026: "i need the totals below"): "1 to 10 of 3,429 clients, after the heading filters. Page 1 of 343".
const cbPgTxt = (total, rows) => total
  ? `${cbNum(CB.page * CB.size + 1)} to ${cbNum(CB.page * CB.size + rows.length)} of ${cbNum(total)} client${total === 1 ? '' : 's'}${!CB.legacy && cbFiltersOn() ? ', after the heading filters' : ''}. Page ${cbNum(CB.page + 1)} of ${cbNum(Math.max(1, Math.ceil(total / CB.size)))}`
  : '';
const cbFiltersOn = () => !!(cbT && Object.keys(cbT.f).length);
const cbMetaTxt = (total, rows) => total
  ? `${cbNum(CB.page * CB.size + 1)} to ${cbNum(CB.page * CB.size + rows.length)} of ${cbNum(total)} client${total === 1 ? '' : 's'}${CB.legacy ? `. Sort and filters work on the ${cbNum(rows.length)} on this page.` : (cbFiltersOn() ? ', after the heading filters' : '')}`
  : (cbFiltersOn() ? 'No client matches the heading filters.' : '');
function cbCols() {
  return [
    { k: 'name', l: 'Name', t: 'txt', noVals: 1, raw: r => cbName(r), disp: r => cbName(r),
      cell: r => `<b data-cbb="${cbEsc(r.branch)}" data-cbi="${cbEsc(r.id)}">${cbEsc(cbName(r))}</b>` },
    { k: 'phone', l: 'Phone', t: 'txt', noVals: 1, raw: r => r.mobile || '', disp: r => r.mobile || 'none',
      cell: r => r.mobile ? cbEsc(r.mobile) : '<span class="cb-muted">none</span>' },
    { k: 'email', l: 'Email', t: 'txt', noVals: 1, raw: cbMailTxt, disp: cbMailTxt,
      cell: r => r.email ? cbEsc(r.email) : `<span class="cb-muted">${cbEsc(cbMailTxt(r))}</span>` },
    { k: 'branch', l: 'Branch', t: 'txt', raw: cbBranchTxt, disp: cbBranchTxt,
      cell: r => (r.branches || []).length ? cbBranches(r.branches) : '<span class="cb-muted">not matched</span>' },
    { k: 'status', l: 'Status', t: 'txt', raw: cbStatusTxt, disp: cbStatusTxt,
      cell: r => r.archived ? '<span class="cb-pill warn">Archived</span>' : '<span class="cb-pill">Active</span>' },
    { k: 'notes', l: 'Notes', t: 'txt', raw: cbNotesTxt, disp: cbNotesTxt, sk: r => (r.has_note ? 1000 : 0) + Number(r.visit_notes || 0),
      cell: r => (r.has_note ? '<span class="cb-pill">client note</span>' : '') + (r.visit_notes ? `<span class="cb-pill">${cbNum(r.visit_notes)} visit note${r.visit_notes === 1 ? '' : 's'}</span>` : '') }
  ];
}
function cbAfterDraw(T) {
  const clr = document.getElementById('cbClear'); if (clr) clr.hidden = !T.active();
  document.querySelectorAll('#cbTbl tbody tr.cb-row').forEach(tr => {
    const b = tr.querySelector('[data-cbi]');
    tr.tabIndex = 0; tr.setAttribute('role', 'button'); tr.setAttribute('aria-label', 'Open ' + (b ? b.textContent : 'client'));
  });
}
function cbPaint() {
  const body = document.getElementById('cbBody'), meta = document.getElementById('cbMeta');
  if (!body || !cbData) return;
  const rows = cbData.rows || [], total = Number(cbData.total || 0);
  const to = CB.page * CB.size + rows.length;
  if (meta) meta.textContent = cbMetaTxt(total, rows);
  const filtered = cbFiltersOn();
  const clr = document.getElementById('cbClear'); if (clr) clr.hidden = !filtered;
  if (!rows.length && !filtered) { body.innerHTML = `<p class="cb-meta" style="padding:10px 4px">${CB.q ? 'No client matches that.' : 'No clients in this branch.'}</p>`; return; }
  body.innerHTML = `<table id="cbTbl"></table>
    <div class="cb-pager"><span class="cb-pgtxt" id="cbPgTxt">${cbEsc(cbPgTxt(total, rows))}</span><button type="button" class="cb-btn" data-pg="-1"${CB.page === 0 ? ' disabled' : ''}>Previous</button>
    <button type="button" class="cb-btn" data-pg="1"${to >= total ? ' disabled' : ''}>Next</button></div>`;
  if (!cbT) cbT = TRSheet.table({ id: 'cb', el: '#cbTbl', rows: () => (cbData && cbData.rows) || [], rowCls: () => 'cb-row', cols: cbCols(), after: cbAfterDraw });
  cbT.cfg.remote = CB.legacy ? null : cbRemote;   // legacy: the migration is not applied yet, the menus work on the rows on the page
  cbT.draw();
}

async function cbLoad() {
  const body = document.getElementById('cbBody');
  if (!body) return;
  const seq = ++cbSeq;
  try {
    let res = null;
    if (!CB.legacy) {
      res = await sb.rpc('client_book_list', cbListArgs(CB.q.trim(), CB.branch, CB.size, CB.page * CB.size));
      if (res.error && cbNoFn(res.error)) { CB.legacy = true; res = null; }
    }
    if (!res) res = await sb.rpc('client_book_search', { p_q: CB.q.trim(), p_branch: CB.branch, p_limit: CB.size, p_offset: CB.page * CB.size });
    const { data, error } = res;
    if (error) throw error;
    if (seq !== cbSeq) return;
    cbData = data;
    cbPaint();
  } catch (e) {
    console.error(e);
    if (seq !== cbSeq) return;
    body.innerHTML = '<p class="cb-meta" style="padding:10px 4px">The client list did not load. Refresh to try again.</p>';
  }
}

// XLSX and CSV (Kate, 11 Nov 2026): every client the search and branch pick match, not just the page on screen. The search call hands back at
// most 100 a page, so the export reads it 100 at a time, four pages together, and says how far it is in the line above the list. Contact details
// only (no client or visit notes): the notes stay on the card. Level 5 and over only, like the page; the call refuses anyone lower.
async function cbExport() {
  if (!cbLevelOk()) return null;
  const meta = document.getElementById('cbMeta'), q = CB.q.trim(), br = CB.branch, N = 100;
  const call = off => CB.legacy ? sb.rpc('client_book_search', { p_q: q, p_branch: br, p_limit: N, p_offset: off }) : sb.rpc('client_book_list', cbListArgs(q, br, N, off));
  const first = await call(0);
  if (first.error) throw first.error;
  const total = Number(first.data.total || 0), rows = (first.data.rows || []).slice();
  if (!total) return null;
  const offs = []; for (let o = N; o < total; o += N) offs.push(o);
  const pages = {};
  let next = 0, done = 0;
  const worker = async () => {
    while (next < offs.length) {
      const o = offs[next++], r = await call(o);
      if (r.error) throw r.error;
      pages[o] = r.data.rows || [];
      done++;
      if (meta) meta.textContent = `Collecting the clients for the file: ${cbNum(Math.min(total, (done + 1) * N))} of ${cbNum(total)}`;
    }
  };
  try { await Promise.all([worker(), worker(), worker(), worker()]); }
  finally { cbPaint_meta(); }
  offs.forEach(o => rows.push(...pages[o]));
  const bn = CB_TOGGLE.find(x => x[0] === br);
  const cols = [['Name', 'text'], ['Phone', 'text'], ['Email', 'text'], ['Email status', 'text'], ['Branches', 'text'], ['Status', 'text'],
    ['Client note', 'text'], ['Visit notes', 'num'], ['Phorest ID', 'text']];
  const status = r => r.email_status === 'real' ? 'Real' : r.email_status === 'no email' ? 'None' : 'Shared, not theirs';
  const sheet = {
    name: 'Client Book', title: 'Client Book', subtitle: `${bn ? bn[1] : 'All branches'}${q ? ', search: ' + q : ''}${!CB.legacy && cbT && cbT.active() ? ', with the heading filters on' : ''}. ${cbNum(rows.length)} clients. Copy of Phorest taken on 21 Oct 2026.`,
    blocks: [{ cols: cols.map(c => ({ label: c[0], fmt: c[1] })), rows: rows.map(r => ({ cells: [cbName(r), r.mobile || '', r.email || '', status(r),
      (r.branches || []).map(c => CB_BRANCH[c] || c).join(', '), r.archived ? 'Archived' : 'Active', r.has_note ? 'Yes' : 'No', Number(r.visit_notes || 0), r.id] })) }]
  };
  return { name: 'client-book' + (br !== 'all' ? '-' + br.toLowerCase() : ''), sheets: [sheet] };
}
function cbPaint_meta() {   // put the "1 to 10 of N" line back after the export's progress line
  const meta = document.getElementById('cbMeta');
  if (!meta || !cbData) return;
  meta.textContent = cbMetaTxt(Number(cbData.total || 0), cbData.rows || []);
  const pt = document.getElementById('cbPgTxt'); if (pt) pt.textContent = cbPgTxt(Number(cbData.total || 0), cbData.rows || []);
}

function renderClientBook() {
  const el = document.getElementById('clientBookContent');
  if (!el) return;
  if (!cbLevelOk()) { el.innerHTML = '<div class="cb"><p class="cb-meta" style="padding:20px 0">The Client Book is for Level 6 only.</p></div>'; return; }
  try {   // a link from another page (Stripe vs Phorest) arrives as ?view=clientbook&cbq=Name: search that name in all branches, once
    const u = new URL(location.href), n = u.searchParams.get('cbq');
    if (n) { CB.q = n.slice(0, 80); CB.branch = 'all'; CB.page = 0; u.searchParams.delete('cbq'); history.replaceState(null, '', u.pathname + (u.search || '') + u.hash); }
  } catch (e) {}
  if (cbT) cbT.clear();   // a fresh visit starts with no heading filters
  el.innerHTML = cbShell();
  cbWire();
  cbOpen = '';
  cbLoad();
}
