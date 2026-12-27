// Client Book (Kate, 22 Oct 2026): the Phorest client list, contact details, client notes and the notes on each
// visit, in one place. Pulled from Phorest on 21 Oct 2026 for the Zenoti move, so it is a snapshot, not live.
//
// Two calls (migrations/client_book.sql), both Level 5 only and both read only:
//   client_book_search   a page of clients: name, phone, email, branches, and whether there is a note
//   client_book_card     one client: contact details, the client note, every visit that has a note
// DNC column (Kate, 3 Dec 2026): migrations/client_book_dnc.sql. A client is DNC when her number is on the opt-out list, a WhatsApp STOP or a coordinator's Do not contact mark.
// Phorest marketing column (Kate, 3 Dec 2026, kept separate from DNC): migrations/client_book_marketing.sql and phorest data export/new clients/sync_client_marketing.py. Said no = Phorest asked her and she opted out of marketing SMS.
// Last visit and Phorest ID columns (instead of Notes) and "Client since" on the card (Kate, 3 Dec 2026): migrations/client_book_columns_fast.sql. The same migration holds the
// finished client rows in client_book_base (read hourly), which is what makes the heading menus open at once instead of after 1 to 2 seconds.
// Heading menus (Kate, 2 Dec 2026): sort and filters reach all the clients, not only the rows on screen. client_book_list takes the sort and the column
// filters, client_book_values gives the tick list for Branch, Status and Notes (migrations/client_book_sort_filter.sql, Status added by client_book_status.sql). Until that migration is applied the
// page falls back to client_book_search and the menus work on the rows on the page, and says so.
// The tables behind them are owner_read only and the functions refuse anyone under Level 5, because the
// dashboard's table policies check membership, not level. Nothing here is stored in the browser except the
// branch pick: no names, phones, emails or notes ever go into localStorage.
//
// The client card is a pop-up (Kate, 3 Dec 2026): tap a row and it opens in front of the list with Visits and prices, Services and Client note tabs.
// Prices and who did each service come from client_book_lines (migrations/client_book_lines.sql), the till lines of that client from 23 May 2021.
//
// Own controls (search, branch), so the masthead filters are hidden here, as on Client Mix.
// Photos, reviews, consultation forms and patch tests (Kate, 3 Dec 2026, migrations/client_book_media.sql): the card shows a tab for each one the client has,
// read with client_book_extras; the picture files sit in the private bucket client-book-media and are shown with short-lived signed links.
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
const CB_BRANCH = { SAA: 'Saadiyat', KCA: 'Khalifa City A', MC: 'Motor City', AQ: 'Al Quoz', MRY: 'Marasy', FRA: 'Fratelli', FRT: 'Fratelli', BAH: 'Bahrain' };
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
// Kate, 26 Dec 2026: Level 2 and up, view only. CB_CAN is set by hub/client-book for Reception and Call Centre; the database decides (client_book_can_read).
const cbLevelOk = () => window.CB_CAN === true || (typeof TRS_LEVEL !== 'undefined' && (TRS_LEVEL >= 2 || (TRS_LEVEL === 1 && window.TRS_STAFF_FD === true)));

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
    .cb{--sx-top:var(--topbar-cond-h,104px);--bh:45px}
    .cb-az{position:sticky;top:var(--sx-top);z-index:7;display:flex;gap:2px;align-items:center;height:45px;overflow-x:auto;scrollbar-width:none;background:var(--surface);border-bottom:1px solid var(--border)}
    .cb-az::-webkit-scrollbar{display:none}
    .cb-az[hidden]{display:none}
    .cb-az button{flex:1 0 32px;white-space:nowrap;height:32px;border:0;background:none;color:var(--text);border-radius:999px;font:inherit;font-size:13px;font-weight:600;cursor:pointer;padding:0 4px}
    .cb-az button[aria-pressed="true"]{background:var(--accent);color:var(--accent-fg)}
    @media (hover:hover){.cb-az button:not([aria-pressed="true"]):hover{background:var(--surface2)}}
    #cbTbl{width:100%;border-collapse:collapse;font-size:13px}
    #cbTbl td{padding:9px 8px;border-bottom:1px solid var(--border2);vertical-align:top}
    #cbTbl tr.cb-row{cursor:pointer}
    #cbTbl tr.cb-row:hover td,#cbTbl tr.cb-row:focus-visible td,#cbTbl tr.cb-row.on td{background:var(--surface2)}
    #cbTbl tr.cb-row:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
    .cb-phone{display:none}
    .cb-pill{display:inline-block;border-radius:999px;padding:1px 8px;font-size:11px;background:var(--surface2);color:var(--muted);margin-right:4px;white-space:nowrap}
    .cb-pill.warn{background:var(--warn-bg);color:var(--warn)}
    .cb-muted{color:var(--muted)}
    .cb-id{font-size:13px;color:var(--muted);overflow-wrap:anywhere}
    .cb-btn{border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:999px;padding:5px 14px;font:inherit;font-size:13px;cursor:pointer}
    .cb-btn:disabled{opacity:.4;cursor:default}
    .cb-pager{display:flex;flex-wrap:wrap;align-items:center;gap:10px;justify-content:flex-end;padding:10px 0 2px}
    .cb-pgtxt{margin-right:auto;color:var(--muted);font-size:13px}
    .cb-pill.act{background:var(--good-bg);color:var(--good)}
    .cb-fig{border:0;background:none;padding:0;margin:0;font:inherit;color:inherit;font-variant-numeric:tabular-nums;text-decoration:underline dotted;text-underline-offset:3px;cursor:pointer}
    .cb-seg{display:inline-flex;border:1px solid var(--border);border-radius:999px;background:var(--surface);overflow-x:auto;max-width:100%;scrollbar-width:none;flex:0 0 auto}
    .cb-seg::-webkit-scrollbar{display:none}
    .cb-seg button{border:0;background:none;color:var(--text);padding:6px 14px;min-height:32px;white-space:nowrap;border-radius:999px;cursor:pointer;font:inherit;font-size:13.5px;flex:0 0 auto}
    .cb-seg button[aria-pressed="true"]{background:var(--accent);color:var(--accent-fg);font-weight:600}
    .cbk-scrim{position:fixed;inset:0;z-index:500;background:rgba(20,16,14,.55);display:flex;align-items:center;justify-content:center;padding:16px}
    .cbk-scrim[hidden]{display:none}
    .cbk-dlg{--sx-top:0px;--bh:0px;width:min(980px,100%);height:min(92vh,900px);max-height:92vh;display:flex;flex-direction:column;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:16px;box-shadow:var(--shadow);overflow:hidden;font-size:14px}
    .cbk-top{display:flex;gap:12px;align-items:flex-start;padding:16px 20px 12px;border-bottom:1px solid var(--border)}
    .cbk-top h3{font-family:'Playfair Display',Georgia,serif;font-weight:500;font-size:26px;line-height:1.15;margin:0;overflow-wrap:anywhere}
    .cbk-meta{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;margin-top:6px;font-size:13px;color:var(--muted)}
    .cbk-nav{margin-left:auto;display:flex;gap:6px;flex:none}
    .cbk-ib{border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:999px;min-width:44px;min-height:44px;cursor:pointer;font:inherit;font-size:18px;line-height:1;display:inline-flex;align-items:center;justify-content:center;padding:0 12px}
    .cbk-ib:disabled{opacity:.35;cursor:default}
    .cbk-ib.lbl{font-size:13px;gap:6px}
    .cbk-sc{overflow:auto;flex:1;min-height:0}
    .cbk-contact{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px 18px;padding:14px 20px 4px}
    .cbk-contact div{min-width:0;font-size:14px;overflow-wrap:anywhere}
    .cbk-contact div>span:first-child{display:block;font-size:11.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted2);margin-bottom:2px}
    .cbk-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;padding:12px 20px 6px}
    .cbk-tile{border:1px solid var(--border);background:var(--bg);color:var(--text);font:inherit;border-radius:14px;padding:10px 14px;text-align:left;cursor:pointer;min-width:0}
    @media (hover:hover){.cbk-tile:hover{border-color:var(--muted2)}}
    .cbk-tile .k{font-size:11.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted2)}
    .cbk-tile .v{font-family:'Playfair Display',Georgia,serif;font-size:24px;line-height:1.15;margin-top:2px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
    .cbk-tile .s{font-size:12.5px;color:var(--muted)}
    .cbk-tabs{position:sticky;top:0;z-index:8;background:var(--surface);display:flex;gap:4px;padding:6px 20px 0;border-bottom:1px solid var(--border);overflow-x:auto;scrollbar-width:none}
    .cbk-tabs button{border:0;background:none;font:inherit;padding:10px 14px;min-height:44px;font-size:14.5px;color:var(--muted);cursor:pointer;border-bottom:3px solid transparent;margin-bottom:-1px;white-space:nowrap}
    .cbk-tabs button[aria-selected="true"]{color:var(--text);font-weight:600;border-bottom-color:var(--accent)}
    .cbk-tabs .n{display:inline-block;margin-left:6px;font-size:12px;background:var(--surface2);border-radius:999px;padding:0 8px;color:var(--muted)}
    .cbk-tabs .sm{display:none}
    .cbk-pane{padding:14px 20px 22px}
    .cbk-pane h4{font-size:11.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted2);margin:0 0 8px;font-weight:600}
    .cbk-v{border:1px solid var(--border);border-radius:14px;margin:0 0 12px;overflow:hidden;background:var(--bg)}
    .cbk-vh{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;padding:10px 14px;background:var(--surface2)}
    .cbk-vh b{font-size:15px}
    .cbk-vh .at{color:var(--muted);font-size:13px}
    .cbk-vh .tt{margin-left:auto;font-variant-numeric:tabular-nums;font-weight:600}
    .cbk-vh .tt small{font-weight:400;color:var(--muted2);font-size:12px;margin-left:4px}
    .cbk-l,.cbk-lh{display:grid;grid-template-columns:minmax(0,1fr) 130px 90px 100px;gap:8px;padding:8px 14px;border-top:1px solid var(--border2);font-size:14px;align-items:baseline}
    .cbk-l .r,.cbk-lh .r{text-align:right;font-variant-numeric:tabular-nums}
    .cbk-l .w{color:var(--muted)}
    .cbk-l .dc{color:var(--good);font-size:13px}
    .cbk-lh{padding:6px 14px 4px;border-top:0;font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted2)}
    .cbk-vn{padding:10px 14px;border-top:1px solid var(--border2);font-size:14px;line-height:1.5;overflow-wrap:anywhere}
    .cbk-vn span{display:block;font-size:11.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted2);margin-bottom:2px}
    .cbk-gap{padding:10px 14px;border-top:1px solid var(--border2);font-size:13.5px;color:var(--muted)}
    .cbk-cnote{border:1px solid var(--border);border-radius:14px;padding:12px 14px;background:var(--bg);font-size:14.5px;line-height:1.55;overflow-wrap:anywhere}
    .cbk-empty{border:1px dashed var(--border);border-radius:14px;padding:18px;color:var(--muted);font-size:14px}
    .cbk-sum{font-size:13.5px;color:var(--muted);margin:0 0 10px}
    .cbk-gd{font-size:13.5px;font-weight:600;margin:14px 0 8px}
    .cbk-ph{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px}
    .cbk-ph button{position:relative;border:1px solid var(--border);border-radius:14px;padding:0;background:var(--surface2);cursor:pointer;overflow:hidden;aspect-ratio:3/4;min-height:44px;color:var(--muted);font:inherit;font-size:13px}
    .cbk-ph img{width:100%;height:100%;object-fit:cover;display:block}
    .cbk-ph .t{position:absolute;left:6px;bottom:6px;font-size:13px;background:var(--surface);color:var(--text);border-radius:999px;padding:1px 9px}
    .cbk-lb{position:fixed;inset:0;z-index:600;background:rgba(0,0,0,.88);display:flex;align-items:center;justify-content:center;padding:10px}
    .cbk-lb img{max-width:100%;max-height:100%;border-radius:10px;object-fit:contain}
    .cbk-lb button{position:absolute;top:10px;right:10px;min-height:44px;min-width:44px;border-radius:999px;border:0;padding:0 16px;font:inherit;font-size:14px;background:var(--surface);color:var(--text);cursor:pointer}
    .cbk-x{border:1px solid var(--border);border-radius:14px;padding:12px 14px;margin:0 0 10px;background:var(--bg);font-size:14.5px;line-height:1.5}
    .cbk-xh{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}
    .cbk-xh b{font-weight:600}
    .cbk-star{color:var(--warn);letter-spacing:2px;white-space:nowrap}
    .cbk-xs{color:var(--muted);font-size:13.5px;margin-top:4px}
    .cbk-xt{margin-top:6px;overflow-wrap:anywhere}
    .cbk-x details summary{cursor:pointer;min-height:44px;display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;list-style:none}
    .cbk-x details summary::-webkit-details-marker{display:none}
    .cbk-x details summary::before{content:'\\25B8';color:var(--muted)}
    .cbk-x details[open] summary::before{content:'\\25BE'}
    .cbk-ah{font-weight:600;margin:12px 0 2px}
    .cbk-ar{display:grid;grid-template-columns:minmax(120px,42%) 1fr;gap:4px 12px;padding:6px 0;border-top:1px solid var(--border);font-size:14px;overflow-wrap:anywhere}
    .cbk-ar .q{color:var(--muted)}
    .cbk-sig{display:block;max-width:240px;width:100%;background:#fff;border:1px solid var(--border);border-radius:8px;margin-top:8px}
    @media (max-width:560px){.cbk-ar{grid-template-columns:1fr}.cbk-ph{grid-template-columns:repeat(2,1fr)}}
    .cbk-tw{border:1px solid var(--border);border-radius:14px}
    .cbk-pane table{font-size:14px}
    .cbk-pane td.fc,.cbk-pane th.fc{background:var(--surface)}
    .cbk-vbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px}
    .cbk-vbar h4{margin:0}
    .dcl{display:none;font-style:normal;color:var(--muted2)}
    .cb-foot{color:var(--muted);font-size:13px;line-height:1.5;margin:14px 0 0;max-width:780px}
    .cb-foot-h{font-weight:600;color:var(--text);margin-bottom:2px}
    .cb-foot ul{margin:0;padding-left:18px}
    .cb-foot li{margin:2px 0}
    @media (max-width:760px){
      .cbk-scrim{padding:0;align-items:stretch}
      .cbk-dlg{width:100%;max-height:100%;height:100%;border-radius:0;border:0}
      .cbk-top{padding:12px 10px 10px}.cbk-top h3{font-size:22px}
      .cbk-nav .lbl .t{display:none}
      .cbk-contact{grid-template-columns:1fr 1fr;padding:10px 10px 2px;gap:8px 14px}
      .cbk-contact div:nth-child(2){grid-column:1 / -1;order:3}
      .cbk-contact div:nth-child(4){display:none}
      .cbk-tiles{grid-template-columns:1fr 1fr;padding:8px 10px 4px;gap:8px}
      .cbk-tile{padding:8px 12px}.cbk-tile .v{font-size:20px}.cbk-tile .s{display:none}
      .cbk-tabs{padding:4px 10px 0;flex-wrap:wrap;gap:0 2px}.cbk-tabs button{padding:10px 10px}
      .cbk-tabs .lg{display:none}.cbk-tabs .sm{display:inline}
      .cbk-pane{padding:12px 10px 22px}
      .cbk-l,.cbk-lh{grid-template-columns:minmax(0,1fr) 84px}
      .cbk-lh .x{display:none}
      .cbk-l .w{grid-column:1 / 2;grid-row:2;font-size:13px}
      .cbk-l .dc{grid-column:1 / 2;grid-row:3;text-align:left}
      .cbk-l .dc:empty,.cbk-l .w:empty{display:none}
      .cbk-l .pd{grid-column:2;grid-row:1 / 3;align-self:center}
      .dcl{display:inline}
      .cbk-pill,.cbk-meta,.cbk-tile .s,.cbk-vh .at,.cbk-contact div>span:first-child,.cbk-tile .k,.cbk-pane h4,.cbk-tabs .n,.cbk-lh,.cbk-vn span,.cbk-vh .tt small,.cbk-l .dc{font-size:13px}
      .cb-fig{display:inline-flex;align-items:center;justify-content:flex-start;min-height:44px;min-width:44px}
      .cb-seg button{min-height:44px}
    }
    @media (max-width:760px){.cb{--bh:53px}.cb-az{height:53px}.cb-az button{flex-basis:44px;height:44px;font-size:15px}}
    @media (max-width:760px){.cb-phone{display:inline-block}.cb-in,.cb-sel{min-height:44px}.cb-meta,.cb-foot,.cb-pill{font-size:13px}.cb h1{font-size:24px}.cb-btn{min-height:44px}}
  </style>
  <div class="cb">
    <h1>Client Book</h1>
    <p class="cb-sub">Every Phorest client with their phone, email, client note and the notes on their visits. Search by name, phone number or email, then tap a client to open the card. View only. This is a copy taken from Phorest on 21 Oct 2026, so anything typed in Phorest after that is not here.</p>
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
    <div class="cb-card"><div class="cb-az" id="cbAz" role="group" aria-label="First name starts with">${['', 'AZ', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(l => `<button type="button" data-az="${l}" aria-pressed="${!l}"${!l ? ' aria-label="All, newest visit first"' : l === 'AZ' ? ' aria-label="All, in alphabetical order"' : ''}>${l === 'AZ' ? 'A–Z' : l || 'All'}</button>`).join('')}</div><div id="cbBody"><p class="cb-meta">Loading…</p></div></div>
    <div class="cb-foot"><div class="cb-foot-h">Good to know</div><ul><li>One client can show two branches.</li><li>All shows everyone, newest visit first.</li><li>A–Z shows everyone in alphabetical order.</li><li>A letter shows the clients whose first name starts with it.</li><li>Marasy and Fratelli are closed.</li><li>Branch names are matched from the data, not named by Phorest.</li><li>The card lists every visit with a till line or a note.</li><li>Till prices start on 23 May 2021.</li><li>Photos, reviews, forms and patch tests were copied from Phorest on 3 Dec 2026.</li><li>They show as tabs on the card when she has any.</li><li>Email shows only when it is a real one.</li><li>DNC: her number is on an opt-out list, or marked do not contact.</li><li>Phorest marketing: Said no means Phorest asked her and she opted out of marketing SMS. Never answered means she was not asked, so Phorest's own opt-out says nothing. It is separate from DNC.</li></ul></div>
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
  const az = document.getElementById('cbAz');
  if (az && !az.dataset.w) { az.dataset.w = '1'; az.addEventListener('click', e => { const b = e.target.closest('[data-az]'); if (b) cbLetter(b.dataset.az); }); }
  if (body && !body.dataset.w) {
    body.dataset.w = '1';
    body.addEventListener('click', cbClick);
    body.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('cb-row')) { e.preventDefault(); cbClick(e); }
    });
  }
}

// A to Z above the heading row (Kate, 26 Dec 2026): a letter is the Name heading's own "starts with" filter, so the server applies it to every client, not only the page on screen.
function cbLetter(l) {
  if (!cbT) return;
  const off = l && l === cbAzOn();   // tapping the lit button again goes back to All
  delete cbT.f.name;
  cbT.sort = null;
  if (!off && l === 'AZ') cbT.sort = { k: 'name', dir: 1 };
  else if (!off && l) cbT.f.name = { op: 'sw', a: l };
  cbOpen = ''; CB.page = 0; cbAzPaint();
  const card = document.getElementById('cbAz').parentElement, top = parseFloat(getComputedStyle(document.getElementById('cbAz')).top) || 0;
  if (card.getBoundingClientRect().top < top) window.scrollBy(0, card.getBoundingClientRect().top - top);   // from deep in the list, back to the first row
  cbT.apply();
}
// Which button is lit: a letter, A–Z (everyone by name), or '' for All.
const cbAzOn = () => {
  const f = cbT && cbT.f.name;
  if (f) return f.op === 'sw' && !f.vals && /^[A-Z]$/.test(f.a) ? f.a : '?';
  return cbT && cbT.sort && cbT.sort.k === 'name' && cbT.sort.dir > 0 ? 'AZ' : '';
};
function cbAzPaint() {
  const az = document.getElementById('cbAz'); if (!az) return;
  az.hidden = CB.legacy;   // without the server filter a letter would only search the page on screen
  const on = cbAzOn();
  az.querySelectorAll('[data-az]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.az === on)));
}

function cbClick(e) {
  const t = e.target;
  const pg = t.closest && t.closest('[data-pg]');
  if (pg) { CB.page = Math.max(0, CB.page + Number(pg.dataset.pg)); cbOpen = ''; cbLoad(); return; }
  const row = t.closest && t.closest('tr.cb-row');
  if (row) cbOpenCard(row);
}

// ---- The client card is a pop-up (Kate, 3 Dec 2026) ----
// Tap a row and her card opens in front of the list: contact, four figures, then three tabs. Visits and prices puts one visit in one block (date, salon, every service
// with who did it, the discount and what she paid, and what was written on that visit). Services is one row per service. Client note is the card note.
// Prices come from client_book_lines (migrations/client_book_lines.sql), the till lines of that one client from 23 May 2021. Until that function exists the card still
// opens, with the visit notes as before and a line saying prices are not available.
const CBK = { tab: 'visits', sort: 'new', visits: [], svc: [], data: null, lines: null, x: null, urls: {}, err: '', row: null, seq: 0, T: null, prevOverflow: '' };
const CB_PRICE_FROM = '2021-05-23';
const cbMoney = n => Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const cbIso = d => String(d || '').slice(0, 10);

function cbModal() {
  let m = document.getElementById('cbkScrim');
  if (!m) {
    m = document.createElement('div');
    m.id = 'cbkScrim'; m.className = 'cbk-scrim'; m.hidden = true;
    m.innerHTML = '<div class="cbk-dlg" id="cbkDlg" role="dialog" aria-modal="true" aria-labelledby="cbkTitle"></div>';
    document.body.appendChild(m);
    m.addEventListener('click', cbkClick);
  }
  return m;
}
const cbRowKey = r => cbKey(r.branch, r.id);
function cbMark() { document.querySelectorAll('#cbTbl tbody tr.cb-row').forEach(tr => { const b = tr.querySelector('[data-cbi]'); tr.classList.toggle('on', !!b && !!cbOpen && cbKey(b.dataset.cbb, b.dataset.cbi) === cbOpen); }); }
const cbListIx = () => ((cbData && cbData.rows) || []).findIndex(r => cbRowKey(r) === cbOpen);

async function cbOpenCard(row) {
  const ref = row.querySelector('[data-cbi]');
  if (!ref) return;
  const b = ref.dataset.cbb, id = ref.dataset.cbi;
  cbOpen = cbKey(b, id); CBK.row = row; CBK.data = null;
  const seq = ++CBK.seq;
  cbMark();
  const listRow = ((cbData && cbData.rows) || []).find(r => cbRowKey(r) === cbOpen);
  cbkSkeleton(listRow);
  try {
    const [c, l, x] = await Promise.all([sb.rpc('client_book_card', { p_branch: b, p_id: id }), sb.rpc('client_book_lines', { p_branch: b, p_id: id }),
      sb.rpc('client_book_extras', { p_branch: b, p_id: id })]);
    if (c.error) throw c.error;
    if (seq !== CBK.seq) return;
    CBK.err = l.error ? (cbNoFn(l.error) ? 'missing' : 'failed') : '';
    if (l.error && !cbNoFn(l.error)) console.error(l.error);
    CBK.lines = l.error ? null : l.data;
    CBK.x = x.error ? null : x.data;   // photos, reviews, forms, patch tests (missing until client_book_media.sql is applied: the card just has no such tabs)
    if (!c.data) { document.getElementById('cbkBody').innerHTML = '<p class="cb-meta" style="padding:22px 20px">This client is not in the copy any more.</p>'; return; }
    CBK.data = c.data;
    CBK.visits = cbMerge(c.data, CBK.lines);
    CBK.svc = cbSvcRows(CBK.lines);
    CBK.tab = CBK.visits.length ? 'visits' : (cbNote(c.data) ? 'note' : 'visits');
    cbkDraw(true);
  } catch (err) {
    console.error(err);
    if (seq !== CBK.seq) return;
    document.getElementById('cbkBody').innerHTML = '<p class="cb-meta" style="padding:22px 20px">The card did not load. Close it and tap the row to try again.</p>';
  }
}
const cbNote = c => (c.note && c.note.notes && String(c.note.notes).trim()) ? c.note : null;

// One visit = one block. The till lines of a day and salon are one visit; every note written that day is attached to it; a note with no till line is a visit of its own.
function cbMerge(c, L) {
  const out = [], by = new Map();
  ((L && L.rows) || []).forEach(l => {
    const k = cbIso(l.d) + '|' + l.b;
    let v = by.get(k);
    if (!v) { v = { d: cbIso(l.d), b: l.b, at: '', lines: [], notes: [], images: 0, items: [] }; by.set(k, v); out.push(v); }
    v.lines.push(l);
  });
  (c.visits || []).forEach(n => {
    const d = cbIso(n.date);
    let v = out.find(x => x.d === d);
    if (!v) { v = { d, b: '', at: String(n.at || '').trim(), lines: [], notes: [], images: 0, items: [] }; out.push(v); }
    if (n.notes && String(n.notes).trim()) v.notes.push(String(n.notes));
    v.images += Number(n.images || 0);
    if (!v.lines.length) v.items = v.items.concat(n.items || []);
  });
  out.forEach(v => { v.paid = v.lines.reduce((a, l) => a + Number(l.paid || 0), 0); });
  return out;
}
// Every service she has had, one row each: who did it, how often, what she usually paid and what she paid in all.
function cbSvcRows(L) {
  const m = new Map();
  ((L && L.rows) || []).forEach(l => {
    let x = m.get(l.i);
    if (!x) { x = { name: l.i, k: l.k, n: 0, tot: 0, last: '', who: {} }; m.set(l.i, x); }
    if (!l.r) { x.n++; if (l.e) x.who[l.e] = (x.who[l.e] || 0) + 1; }
    x.tot += Number(l.paid || 0);
    if (cbIso(l.d) > x.last) x.last = cbIso(l.d);
  });
  return Array.from(m.values()).map(x => {
    const names = Object.keys(x.who).sort((a, b) => x.who[b] - x.who[a] || a.localeCompare(b));
    x.sty = names.map(s => names.length > 1 ? `${s} (${x.who[s]})` : s).join(', ');
    x.avg = x.n ? x.tot / x.n : 0;
    return x;
  });
}
const cbUsual = L => {
  const m = {}; let best = '';
  ((L && L.rows) || []).forEach(l => { if (l.e && !l.r && l.k === 'service') { m[l.e] = (m[l.e] || 0) + 1; if (!best || m[l.e] > m[best]) best = l.e; } });
  return best;
};
const cbSalon = v => v.b ? (CB_BRANCH[v.b] || v.b) : v.at;

function cbkStatus(c) { return c.archived ? '<span class="cb-pill warn">Archived</span>' : '<span class="cb-pill act">Active</span>'; }
function cbkNav(ix, n) {
  return `<div class="cbk-nav"><button class="cbk-ib lbl" type="button" data-nav="-1" aria-label="Previous client"${ix <= 0 ? ' disabled' : ''}>&lsaquo;<span class="t">Previous</span></button>` +
    `<button class="cbk-ib lbl" type="button" data-nav="1" aria-label="Next client"${ix < 0 || ix >= n - 1 ? ' disabled' : ''}><span class="t">Next</span>&rsaquo;</button>` +
    '<button class="cbk-ib" type="button" data-close aria-label="Close the card">&times;</button></div>';
}
function cbkShow() {
  const m = cbModal();
  if (m.hidden) { CBK.prevOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
  m.hidden = false;
}
function cbkSkeleton(r) {
  const rows = (cbData && cbData.rows) || [];
  document.getElementById('cbkDlg') || cbModal();
  document.getElementById('cbkDlg').innerHTML = `<div class="cbk-top"><div style="min-width:0"><h3 id="cbkTitle">${cbEsc(r ? cbName(r) : 'Client')}</h3><div class="cbk-meta">${r ? cbkStatus(r) : ''}</div></div>${cbkNav(cbListIx(), rows.length)}</div>` +
    '<div class="cbk-sc" id="cbkSc"><div id="cbkBody"><p class="cb-meta" style="padding:22px 20px">Loading the card…</p></div></div>';
  cbkShow();
  const x = document.querySelector('#cbkDlg [data-close]'); if (x && !CBK.keepFocus) x.focus();
}

function cbkVisitHtml(v) {
  const salon = cbSalon(v);
  const head = `<div class="cbk-vh"><b>${cbEsc(cbDay(v.d))}</b>${salon ? `<span class="at">${cbEsc(salon)}</span>` : ''}${v.lines.length ? `<span class="tt">AED ${cbMoney(v.paid)}<small>paid, VAT included</small></span>` : ''}</div>`;
  let lines;
  if (v.lines.length) {
    lines = '<div class="cbk-lh"><span>Service</span><span class="x">With</span><span class="r x">Discount</span><span class="r">Paid (AED)</span></div>' + v.lines.map(l =>
      `<div class="cbk-l"><span>${cbEsc(l.i)}${l.r ? ' <span class="cb-pill warn">Refund</span>' : ''}${l.k === 'product' ? ' <span class="cb-pill">Product</span>' : ''}</span>` +
      `<span class="w">${l.e ? `<i class="dcl">with </i>${cbEsc(l.e)}` : ''}</span><span class="r dc">${Number(l.disc) ? `<i class="dcl">Discount </i>&minus;${cbMoney(l.disc)}` : ''}</span>` +
      `<span class="r pd">${cbMoney(l.paid)}</span></div>`).join('');
  } else {
    const items = (v.items || []).map(s => {
      const bad = s.state === 'CANCELED' ? 'Cancelled' : s.state === 'NO_SHOW' ? 'No show' : '';
      return `${cbEsc(s.desc || 'Service')}${s.st ? ' with ' + cbEsc(s.st) : ''}${bad ? ` <span class="cb-pill warn">${bad}</span>` : ''}`;
    });
    const why = CBK.err ? 'Prices are not available right now.' : v.d < CB_PRICE_FROM ? 'No prices for this visit. The dashboard holds till lines from 23 May 2021, and this visit is older.' : 'No till lines found for this visit.';
    lines = (items.length ? `<div class="cbk-gap">${items.join(' &middot; ')}</div>` : '') + `<div class="cbk-gap">${why}</div>`;
  }
  const notes = v.notes.map(t => `<div class="cbk-vn"><span>Note on this visit</span>${cbText(t)}</div>`).join('');
  const img = v.images ? `<div class="cbk-gap">${cbNum(v.images)} photo${v.images === 1 ? '' : 's'} on this visit in Phorest, not copied here.</div>` : '';
  return `<div class="cbk-v">${head}${lines}${notes}${img}</div>`;
}

function cbkDraw(full) {
  const c = CBK.data; if (!c) return;
  const L = CBK.lines, rows = (cbData && cbData.rows) || [], ix = cbListIx();
  const paidOn = CBK.visits.filter(v => v.lines.length).length;
  const spent = ((L && L.rows) || []).reduce((a, l) => a + Number(l.paid || 0), 0), nLines = L ? Number(L.count || 0) : 0;
  const last = CBK.visits.reduce((a, v) => v.d > a ? v.d : a, '');
  const usual = cbUsual(L);
  const email = c.email_status === 'real' ? cbEsc(c.email) : `<span class="cb-muted">${c.email_status === 'no email' ? 'No email on file' : 'Shared email, not theirs (' + cbEsc(c.email || '') + ')'}</span>`;
  const na = CBK.err ? 'Not available' : 'none';
  document.getElementById('cbkDlg').innerHTML =
    `<div class="cbk-top"><div style="min-width:0"><h3 id="cbkTitle">${cbEsc(cbName(c))}</h3><div class="cbk-meta">${cbkStatus(c)}<span>${cbBranches(c.branches) || 'Not matched'}</span><span class="cb-muted">Phorest ID ${cbEsc(c.id)}</span></div></div>${cbkNav(ix, rows.length)}</div>` +
    `<div class="cbk-sc" id="cbkSc"><div class="cbk-contact"><div><span>Phone</span>${c.mobile ? cbEsc(c.mobile) : '<span class="cb-muted">None on file</span>'}</div><div><span>Email</span>${email}</div><div><span>Branches</span>${cbBranches(c.branches) || '<span class="cb-muted">Not matched</span>'}</div><div><span>Client since</span>${c.since ? cbEsc(cbDay(c.since)) : '<span class="cb-muted">Not recorded</span>'}</div></div>` +
    '<div class="cbk-tiles">' +
      `<button class="cbk-tile" type="button" data-go="visits"><div class="k">Visits</div><div class="v">${cbNum(CBK.visits.length)}</div><div class="s">${paidOn ? cbNum(paidOn) + ' with prices' : (CBK.err ? 'prices not available' : 'no prices found')}</div></button>` +
      `<button class="cbk-tile" type="button" data-go="services"><div class="k">Paid in all</div><div class="v">${nLines ? 'AED ' + cbMoney(spent) : na}</div><div class="s">${nLines ? (L.more ? 'newest 1,500 lines' : 'VAT included') : (CBK.err ? '&nbsp;' : 'no till lines')}</div></button>` +
      `<button class="cbk-tile" type="button" data-go="visits"><div class="k">Last visit</div><div class="v" style="font-size:20px">${last ? cbEsc(cbDay(last)) : 'none'}</div><div class="s">&nbsp;</div></button>` +
      `<button class="cbk-tile" type="button" data-go="services"><div class="k">Usually with</div><div class="v">${cbEsc(usual || na)}</div><div class="s">${usual ? 'most services' : '&nbsp;'}</div></button>` +
    '</div>' +
    `<div class="cbk-tabs" id="cbkTabs" role="tablist"><button type="button" role="tab" data-tab="visits"><span class="lg">Visits and prices</span><span class="sm">Visits</span><span class="n">${cbNum(CBK.visits.length)}</span></button><button type="button" role="tab" data-tab="services">Services<span class="n">${cbNum(CBK.svc.length)}</span></button><button type="button" role="tab" data-tab="note">Client note${cbNote(c) ? '<span class="n">1</span>' : ''}</button>${CBX_TABS.filter(t => cbXN(t[0])).map(t => `<button type="button" role="tab" data-tab="${t[0]}">${t[1]}<span class="n">${cbNum(cbXN(t[0]))}</span></button>`).join('')}</div>` +
    '<div class="cbk-pane" id="cbkBody" role="tabpanel"></div></div>';
  cbkShow();
  cbkTab();
  const sc = document.getElementById('cbkSc'); if (sc && full) sc.scrollTop = 0;
  const x = document.querySelector('#cbkDlg [data-close]'); if (x && full && !CBK.keepFocus) x.focus();
}

// The table's heading row sticks just under the tabs, not at the top of the card where it slid over them (Kate, 26 Dec 2026). The tabs wrap on a phone, so their height is read.
function cbkFitHead() {
  const dlg = document.getElementById('cbkDlg'), tabs = document.getElementById('cbkTabs');
  if (dlg && tabs && tabs.offsetHeight) dlg.style.setProperty('--sx-top', tabs.offsetHeight + 'px');
}
window.addEventListener('resize', cbkFitHead);
function cbkTab() {
  const c = CBK.data, p = document.getElementById('cbkBody'); if (!c || !p) return;
  document.querySelectorAll('#cbkTabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === CBK.tab)));
  cbkFitHead();
  if (CBK.tab === 'visits') {
    const vs = CBK.visits.slice().sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0) * (CBK.sort === 'new' ? -1 : 1));
    const paidOn = CBK.visits.filter(v => v.lines.length).length, L = CBK.lines;
    const sum = CBK.err ? 'Prices are not available right now, so only the visit notes show.'
      : (paidOn ? `${cbNum(paidOn)} visit${paidOn === 1 ? '' : 's'} with prices, ${cbNum(CBK.visits.length - paidOn)} with a note only.` : 'No till lines found for this client.') + (L && L.more ? ` Showing the newest 1,500 of ${cbNum(L.count)} lines.` : '');
    p.innerHTML = `<div class="cbk-vbar"><h4>Visits</h4><div class="cb-seg" id="cbkSort" role="group" aria-label="Sort visits by date"><button type="button" data-vs="new" aria-pressed="${CBK.sort === 'new'}">Newest first</button><button type="button" data-vs="old" aria-pressed="${CBK.sort === 'old'}">Oldest first</button></div></div><p class="cbk-sum">${cbEsc(sum)}</p>` +
      (vs.length ? vs.map(cbkVisitHtml).join('') : '<div class="cbk-empty"><b>No visits in the copy.</b><br>This client is in Phorest but has no visit with a note and no till line, so there is nothing to list yet.</div>');
  } else if (CBK.tab === 'services') {
    if (!CBK.svc.length) { p.innerHTML = `<div class="cbk-empty"><b>No services to list.</b><br>${CBK.err ? 'Prices are not available right now.' : 'There are no till lines for this client.'}</div>`; return; }
    p.innerHTML = '<h4>Every service she has had</h4><p class="cbk-sum">One row per service: who did it, how often, and what she paid in all.</p><div class="cbk-tw"><table id="cbkSv"></table></div>';
    const go = h => `<button type="button" class="cb-fig" data-go="visits">${h}</button>`;
    CBK.T = TRSheet.table({ id: 'cbsv', el: '#cbkSv', rows: () => CBK.svc, limit: 100,
      cols: [
        { k: 'svc', l: 'Service', t: 'txt', raw: r => r.name, disp: r => r.name, cell: r => cbEsc(r.name) + (r.k === 'product' ? ' <span class="cb-pill">Product</span>' : '') },
        { k: 'sty', l: 'Staff', t: 'txt', raw: r => r.sty, disp: r => r.sty || 'not recorded', cell: r => r.sty ? cbEsc(r.sty) : '<span class="cb-muted">not recorded</span>' },
        { k: 'n', l: 'Times', t: 'num', raw: r => r.n, disp: r => String(r.n), cell: r => go(cbNum(r.n)) },
        { k: 'avg', l: 'Usually paid (AED)', t: 'num', raw: r => r.avg, disp: r => cbMoney(r.avg), cell: r => cbMoney(r.avg) },
        { k: 'tot', l: 'Paid in all (AED)', t: 'num', raw: r => r.tot, disp: r => cbMoney(r.tot), cell: r => go(cbMoney(r.tot)) },
        { k: 'last', l: 'Last done', t: 'date', raw: r => r.last, disp: r => cbDay(r.last), cell: r => cbEsc(cbDay(r.last)) }
      ],
      total: rows => ({ svc: `Total of ${cbNum(rows.length)} service${rows.length === 1 ? '' : 's'}`, n: cbNum(rows.reduce((a, r) => a + r.n, 0)), tot: go(cbMoney(rows.reduce((a, r) => a + r.tot, 0))) }) });
    CBK.T.draw();
  } else if (CBX_TABS.some(t => t[0] === CBK.tab)) {
    cbkX(p);
  } else {
    const n = cbNote(c);
    p.innerHTML = '<h4>Client note</h4>' + (n ? `<div class="cbk-cnote">${cbText(n.notes)}${n.archived ? ' <span class="cb-pill">archived note</span>' : ''}</div>` : '<div class="cbk-empty">No note on the client card.</div>');
  }
}

// The extra tabs (Kate, 3 Dec 2026): photos, reviews, consultation forms, patch tests, each only when the client has some.
const CBX_TABS = [['photos', 'Photos'], ['reviews', 'Reviews'], ['forms', 'Forms'], ['patch', 'Patch tests']];
const cbXN = k => (CBK.x && Array.isArray(CBK.x[k])) ? CBK.x[k].length : 0;
const cbStars = n => { n = Math.max(0, Math.min(5, Number(n) || 0)); return '\u2605'.repeat(n) + '\u2606'.repeat(5 - n); };
function cbkX(p) {
  const k = CBK.tab, list = (CBK.x && CBK.x[k]) || [];
  if (k === 'photos') return cbkPhotos(p, list);
  if (k === 'reviews') {
    p.innerHTML = '<h4>Reviews</h4><p class="cbk-sum">What she wrote through Phorest after a visit.</p>' + list.map(r =>
      `<div class="cbk-x"><div class="cbk-xh"><span class="cbk-star" role="img" aria-label="${Number(r.rating) || 0} out of 5">${cbStars(r.rating)}</span><b>${cbEsc(cbDay(r.date))}</b><span class="cb-muted">${cbEsc(r.salon || '')}${r.staff ? ' with ' + cbEsc(r.staff) : ''}</span></div>` +
      ((r.services || []).length ? `<div class="cbk-xs">${cbEsc(r.services.join(', '))}</div>` : '') +
      (r.text ? `<div class="cbk-xt">${cbText(r.text)}</div>` : '<div class="cbk-xs">No comment, only the stars.</div>') + '</div>').join('');
  } else if (k === 'forms') {
    p.innerHTML = '<h4>Consultation forms</h4><p class="cbk-sum">Forms she filled in, with her answers and signature. Tap one to open it.</p>' + list.map(f => {
      const ans = cbkFormAnswers(f.content);
      const rows = ans.map(a => a.h !== undefined ? `<div class="cbk-ah">${cbEsc(a.h)}</div>` : `<div class="cbk-ar"><span class="q">${cbEsc(a.q || 'Answer')}</span><span>${a.a ? cbEsc(a.a) : '<span class="cb-muted">No answer</span>'}</span></div>`).join('')
        || '<div class="cbk-xs">The answers on this form could not be read.</div>';
      const sig = typeof f.signature === 'string' && /^data:image\/(png|jpeg);base64,/.test(f.signature) ? `<img class="cbk-sig" alt="Her signature" src="${cbEsc(f.signature)}">` : '';
      return `<div class="cbk-x"><details><summary><b>${cbEsc((f.title || 'Form').trim())}</b><span class="cb-pill ${f.status === 'COMPLETED' ? 'act' : ''}">${cbEsc(String(f.status || '').toLowerCase().replace('_', ' '))}</span><span>${cbEsc(cbDay(f.date))}</span>` +
        `<span class="cb-muted">${cbEsc(f.service || '')}${f.staff ? ' with ' + cbEsc(f.staff) : ''}</span></summary>${rows}${sig}</details></div>`;
    }).join('');
  } else {
    p.innerHTML = '<h4>Patch tests</h4><p class="cbk-sum">Skin tests recorded in Phorest.</p>' + list.map(t =>
      `<div class="cbk-x"><div class="cbk-xh"><b>${cbEsc(cbDay(t.date))}</b><span class="cb-pill ${t.result === 'PASSED' ? 'act' : t.result === 'FAILED' ? 'warn' : ''}">${cbEsc(String(t.result || '').toLowerCase())}</span>` +
      `${t.expired ? '<span class="cb-pill">expired</span>' : ''}${t.archived ? '<span class="cb-pill">archived</span>' : ''}<span class="cb-muted">${cbEsc(t.salon || '')}${t.staff ? ' with ' + cbEsc(t.staff) : ''}</span></div>` +
      (t.what ? `<div class="cbk-xt">${cbText(t.what)}</div>` : '') + '</div>').join('');
  }
}
// A form's content is a tree of sections, groups and items: an item has a label and a value, a tick list (checkboxes with selected) or options.
function cbkFormAnswers(c) {
  const out = [];
  if (c && typeof c.raw === 'string') return [{ q: 'Form text', a: c.raw.slice(0, 4000) }];
  const val = n => {
    const sel = a => a.filter(o => o && (o.selected || o.checked)).map(o => String(o.label || o.value || '').trim()).filter(Boolean).join(', ');
    if (Array.isArray(n.checkboxes)) return sel(n.checkboxes);
    if (Array.isArray(n.options)) return sel(n.options);
    if (Array.isArray(n.radios)) return sel(n.radios);
    if (n.value === true) return 'Yes';
    if (n.value === false) return 'No';
    return n.value != null && typeof n.value !== 'object' ? String(n.value).trim() : '';
  };
  const walk = n => {
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (!n || typeof n !== 'object') return;
    if (n.type === 'section') { const h = n.heading && n.heading.value; if (h) out.push({ h: String(h).trim() }); }
    if (n.type && n.type !== 'section' && n.type !== 'group') {
      const q = String(n.label || (n.heading && n.heading.value) || n.text || '').replace(/\s+/g, ' ').trim(), a = val(n);
      if (q || a) out.push({ q, a });
    }
    if (n.groups) walk(n.groups);
    if (n.items) walk(n.items);
  };
  walk(c);
  return out;
}
async function cbkPhotos(p, list) {
  const seq = CBK.seq;
  p.innerHTML = `<h4>Photos</h4><p class="cbk-sum">${cbNum(list.length)} photo${list.length === 1 ? '' : 's'} kept from Phorest. Tap one to see it bigger.</p><div id="cbkPh"><p class="cbk-sum">Loading the pictures.</p></div>`;
  const need = list.map(x => x.path).filter(x => x && !CBK.urls[x]);
  if (need.length) {
    try {
      const { data, error } = await sb.storage.from('client-book-media').createSignedUrls(need, 3600);
      if (error) throw error;
      (data || []).forEach(d => { if (d.signedUrl) CBK.urls[d.path] = d.signedUrl; });
    } catch (e) { console.error(e); }
  }
  const box = document.getElementById('cbkPh');
  if (seq !== CBK.seq || CBK.tab !== 'photos' || !box) return;
  const days = [];
  list.forEach(x => { const d = x.date || ''; let g = days.find(y => y.d === d); if (!g) days.push(g = { d, items: [] }); g.items.push(x); });
  box.innerHTML = days.map(g => `<div class="cbk-gd">${cbEsc(g.d ? cbDay(g.d) : 'No date')}</div><div class="cbk-ph">` + g.items.map(x => {
    const u = x.path && CBK.urls[x.path];
    const tag = x.before === true ? 'Before' : x.before === false ? 'After' : '';
    return u ? `<button type="button" data-img="${cbEsc(u)}" data-alt="${cbEsc((tag ? tag + ' photo, ' : 'Photo, ') + (g.d ? cbDay(g.d) : ''))}"><img loading="lazy" alt="${cbEsc((tag || 'Client') + ' photo')}" src="${cbEsc(u)}">${tag ? `<span class="t">${tag}</span>` : ''}</button>`
      : '<button type="button" disabled>Picture not kept</button>';
  }).join('') + '</div>').join('');
}
function cbkLb(url, alt) {
  cbkLbClose();
  const d = document.createElement('div');
  d.id = 'cbkLb'; d.className = 'cbk-lb'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', alt || 'Photo');
  d.innerHTML = `<button type="button">Close</button><img alt="${cbEsc(alt || 'Photo')}" src="${cbEsc(url)}">`;
  d.addEventListener('click', cbkLbClose);
  document.body.appendChild(d);
  d.querySelector('button').focus();
}
function cbkLbClose() { const d = document.getElementById('cbkLb'); if (d) { d.remove(); const b = document.querySelector('#cbkDlg [data-tab="photos"]'); if (b) b.focus(); } }

function cbkClose() {
  const m = document.getElementById('cbkScrim'); if (!m || m.hidden) return;
  cbkLbClose();
  m.hidden = true; document.body.style.overflow = CBK.prevOverflow || '';
  CBK.seq++; cbOpen = ''; cbMark();
  if (document.querySelector('.sx-pop')) { const p = document.querySelector('.sx-pop'); p.remove(); }
  if (CBK.row && document.contains(CBK.row)) CBK.row.focus();
}
function cbkMove(step) {
  const rows = (cbData && cbData.rows) || [], ix = cbListIx() + step, r = rows[ix];
  if (!r) return;
  const tr = Array.from(document.querySelectorAll('#cbTbl tbody tr.cb-row')).find(x => { const b = x.querySelector('[data-cbi]'); return b && cbKey(b.dataset.cbb, b.dataset.cbi) === cbRowKey(r); });
  if (tr) { CBK.keepFocus = false; cbOpenCard(tr); }
}
function cbkClick(e) {
  const m = document.getElementById('cbkScrim');
  if (e.target === m || e.target.closest('[data-close]')) { cbkClose(); return; }
  const im = e.target.closest('[data-img]'); if (im) { cbkLb(im.dataset.img, im.dataset.alt); return; }
  const nv = e.target.closest('[data-nav]'); if (nv) { if (!nv.disabled) cbkMove(Number(nv.dataset.nav)); return; }
  const vs = e.target.closest('#cbkSort [data-vs]'); if (vs) { CBK.sort = vs.dataset.vs; cbkTab(); return; }
  const g = e.target.closest('[data-go]'); if (g) { CBK.tab = g.dataset.go; cbkTab(); const sc = document.getElementById('cbkSc'), tb = document.getElementById('cbkTabs'); if (sc && tb) sc.scrollTop = tb.offsetTop; return; }
  const t = e.target.closest('#cbkTabs [data-tab]'); if (t) { CBK.tab = t.dataset.tab; cbkTab(); }
}
document.addEventListener('keydown', e => {
  const m = document.getElementById('cbkScrim'); if (!m || m.hidden) return;
  if (document.getElementById('cbkLb')) { if (e.key === 'Escape') { e.stopPropagation(); cbkLbClose(); } else if (e.key === 'Tab') e.preventDefault(); return; }
  if (e.key === 'Escape') { if (!document.querySelector('.sx-pop')) { e.stopPropagation(); cbkClose(); } return; }
  const dlg = document.getElementById('cbkDlg');
  if (e.key === 'Tab' && dlg) {
    const f = Array.from(dlg.querySelectorAll('button,[href],input,select,[tabindex]:not([tabindex="-1"])')).filter(x => !x.disabled && x.getClientRects().length);
    if (!f.length) return;
    const a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  }
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !/INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '') && !document.querySelector('.sx-pop')) {
    const b = document.querySelector(`#cbkDlg [data-nav="${e.key === 'ArrowLeft' ? -1 : 1}"]`); if (b && !b.disabled) b.click();
  }
}, true);

// The list is the shared Sheets table (sheet-table.js): a menu on every heading (sort, filter by condition, filter by values), one labelled card per row on a phone.
// The search call hands back one page at a time (10 to 100 of 44,938), so the heading menus work on the rows on screen; the search box and Branch reach everyone.
const cbMailTxt = r => r.email ? r.email : (r.email_status === 'no email' ? 'none' : 'shared, not theirs');
const cbStatusTxt = r => r.archived ? 'Archived' : 'Active';
const cbDncTxt = r => r.dnc ? 'DNC' : 'Not DNC';
const cbMktTxt = r => r.mkt || 'Not checked';   // Said no / Said yes / Never answered / Not checked (migrations/client_book_marketing.sql)
// Phorest loyalty card points (migrations/client_book_loyalty_column.sql). The heading filter works on these bands, the same ones the server ticks; the sort is on the number.
const cbLoyBand = r => r.loy == null ? 'Not checked' : r.loy <= 0 ? '0 or less' : r.loy < 1000 ? '1 to 999' : r.loy < 5000 ? '1,000 to 4,999' : r.loy < 10000 ? '5,000 to 9,999' : r.loy < 50000 ? '10,000 to 49,999' : r.loy < 100000 ? '50,000 to 99,999' : '100,000 and over';
const cbBranchTxt = r => (r.branches || []).map(c => CB_BRANCH[c] || c).join(', ') || 'not matched';
// What the server is asked: the sort and the column filters the Sheets menus hold (cbT.sort, cbT.f). skip leaves one column's own filter out (its tick list).
function cbFilters(skip) {
  const o = {};
  if (cbT) Object.keys(cbT.f).forEach(k => {
    if (k === skip) return;
    const f = cbT.f[k];
    o[k] = { op: f.op || '', a: f.a == null ? '' : String(f.a), b: f.b == null ? '' : String(f.b), vals: f.vals ? Array.from(f.vals) : null };
  });
  return o;
}
// No sort picked: All opens newest visit first, not alphabetical (Kate, 26 Dec 2026). A letter stays by name (the server's own order).
const cbNewest = () => !(cbT && (cbT.sort || cbT.f.name));
const cbSort = () => cbT && cbT.sort ? { k: cbT.sort.k, dir: cbT.sort.dir } : cbNewest() ? { k: 'lv', dir: -1 } : null;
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
  ? `${cbNum(CB.page * CB.size + 1)} to ${cbNum(CB.page * CB.size + rows.length)} of ${cbNum(total)} client${total === 1 ? '' : 's'}${CB.legacy ? `. Sort and filters work on the ${cbNum(rows.length)} on this page.` : (cbFiltersOn() ? ', after the heading filters' : '')}${!CB.legacy && cbNewest() ? ', newest visit first' : ''}`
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
    { k: 'dnc', l: 'DNC', t: 'txt', raw: cbDncTxt, disp: cbDncTxt,
      cell: r => r.dnc == null ? '<span class="cb-muted">unknown</span>' : r.dnc ? '<span class="cb-pill warn">DNC</span>' : '<span class="cb-muted">No</span>' },
    { k: 'mkt', l: 'Phorest marketing', t: 'txt', raw: cbMktTxt, disp: cbMktTxt,
      cell: r => r.mkt == null ? '<span class="cb-muted">unknown</span>' : r.mkt === 'Said no' ? '<span class="cb-pill warn">Said no</span>' : r.mkt === 'Said yes' ? '<span class="cb-pill">Said yes</span>' : `<span class="cb-muted">${cbEsc(r.mkt)}</span>` },
    { k: 'loy', l: 'Loyalty points', t: 'txt', raw: cbLoyBand, disp: cbLoyBand,
      cell: r => r.loy == null ? '<span class="cb-muted">not checked</span>' : r.loy === 0 ? '<span class="cb-muted">0</span>' : `<b>${cbNum(r.loy)}</b>` },
    { k: 'lv', l: 'Last visit', t: 'date', raw: r => r.last_visit || '', disp: r => r.last_visit ? 'Has a visit' : 'No visit',
      cell: r => r.last_visit ? cbEsc(cbDay(r.last_visit)) : '<span class="cb-muted">none</span>' },
    { k: 'pid', l: 'Phorest ID', t: 'txt', noVals: 1, raw: r => r.id, disp: r => r.id, cell: r => `<span class="cb-id">${cbEsc(r.id)}</span>` }
  ];
}
function cbAfterDraw(T) {
  const clr = document.getElementById('cbClear'); if (clr) clr.hidden = !T.active();
  document.querySelectorAll('#cbTbl tbody tr.cb-row').forEach(tr => {
    const b = tr.querySelector('[data-cbi]');
    tr.tabIndex = 0; tr.setAttribute('role', 'button'); tr.setAttribute('aria-label', 'Open ' + (b ? b.textContent : 'client'));
  });
  cbMark();
}
function cbPaint() {
  const body = document.getElementById('cbBody'), meta = document.getElementById('cbMeta');
  if (!body || !cbData) return;
  const rows = cbData.rows || [], total = Number(cbData.total || 0);
  const to = CB.page * CB.size + rows.length;
  if (meta) meta.textContent = cbMetaTxt(total, rows);
  cbAzPaint();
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
  const cols = [['Name', 'text'], ['Phone', 'text'], ['Email', 'text'], ['Email status', 'text'], ['Branches', 'text'], ['Status', 'text'], ['DNC', 'text'], ['Phorest marketing', 'text'], ['Loyalty points', 'num'],
    ['Last visit', 'text'], ['Client note', 'text'], ['Visit notes', 'num'], ['Phorest ID', 'text']];
  const status = r => r.email_status === 'real' ? 'Real' : r.email_status === 'no email' ? 'None' : 'Shared, not theirs';
  const sheet = {
    name: 'Client Book', title: 'Client Book', subtitle: `${bn ? bn[1] : 'All branches'}${q ? ', search: ' + q : ''}${!CB.legacy && cbT && cbT.active() ? ', with the heading filters on' : ''}. ${cbNum(rows.length)} clients. Copy of Phorest taken on 21 Oct 2026.`,
    blocks: [{ cols: cols.map(c => ({ label: c[0], fmt: c[1] })), rows: rows.map(r => ({ cells: [cbName(r), r.mobile || '', r.email || '', status(r),
      (r.branches || []).map(c => CB_BRANCH[c] || c).join(', '), r.archived ? 'Archived' : 'Active', r.dnc ? 'DNC' : 'No', cbMktTxt(r), r.loy == null ? '' : Number(r.loy), r.last_visit || '', r.has_note ? 'Yes' : 'No', Number(r.visit_notes || 0), r.id] })) }]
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
  if (!cbLevelOk()) { el.innerHTML = '<div class="cb"><p class="cb-meta" style="padding:20px 0">The Client Book is for Level 2 and up.</p></div>'; return; }
  try {   // a link from another page (Stripe vs Phorest) arrives as ?view=clientbook&cbq=Name: search that name in all branches, once
    const u = new URL(location.href), n = u.searchParams.get('cbq');
    if (n) { CB.q = n.slice(0, 80); CB.branch = 'all'; CB.page = 0; u.searchParams.delete('cbq'); history.replaceState(null, '', u.pathname + (u.search || '') + u.hash); }
  } catch (e) {}
  cbkClose();
  if (cbT) cbT.clear();   // a fresh visit starts with no heading filters
  el.innerHTML = cbShell();
  cbWire();
  cbOpen = '';
  cbLoad();
}
