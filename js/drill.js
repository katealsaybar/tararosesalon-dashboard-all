// A figure that opens the list behind it (Kate, 27 Oct 2026: "every line that has figures should be clickable, same thing sa Lost Client Blasts").
// Same behaviour as the Lost Client Blasts report (lost-report.js lrNum / lrDrillOpen): a figure with a dotted underline and the title "See who", a
// window over the page with the list, Esc or the Close button to leave, focus back on the figure. Lost Client Blasts keeps its own copy; this one is for
// every other page, so the page only says WHAT a figure is and the list is built here.
//
//   TRSD.num(html, spec)   the figure as clickable HTML (or the plain html when spec is null: a figure with nothing behind it stays plain)
//   TRSD.open(spec)        opens the window straight away
//
// spec = { title, sub?, cur?, views: [{ id, label, load: async () => result }] }
//   result = { cols: [{ k, l, t }], rows: [{ ...cells, _cls? }], foot?: { ...cells }, sub?, note? }
//   col type t: 'text' (default), 'num', 'aed' (spec.cur prefix), 'aed2' (2 decimals, no prefix), 'date' (ISO to 17 Oct 2026), 'pct', 'html' (already safe html)
// Every window has Save as xlsx and Save as csv (Kate, 27 Oct 2026: "sa lahat"): the view on screen, its total row last, built with the same spreadsheet writer as the Lost
// Client Blasts log (ledger-export.js, loaded the first time a button is pressed).
// The window shows one view at a time (tabs when there are two or more), loads it when first picked and keeps it.
(function () {
  'use strict';
  if (window.TRSD) return;
  const REG = new Map(), MREG = new Map();   // REG: figures on the page; MREG: figures inside the list that is open, forgotten when it closes
  const lookup = id => REG.get(id) || MREG.get(id);
  let seq = 0, box = null, from = null, spec = null, cache = null, cur = 0;
  // A list can also be drawn as the Excel sheet it stands for (Kate, 27 Nov 2026: "make order form kamukha ng sa excel sheet", "pwede rin i toggle if original brand colors or excel view"): a view that brings
  // xl: true and a result with res.xl(rows, tab) -> { html, tab } gets a Dashboard view | Excel view switch. The choice is remembered. The cells still carry data-ek / data-ec, so typing in them saves through res.onEdit as before.
  let xlMode = 'xl'; try { if (localStorage.getItem('trsd.xlmode') === 'dash') xlMode = 'dash'; } catch (e) {}
  // Each open list has its own address (Kate, 27 Oct 2026: "specific url slug per reports"): ?r=clients-by-staff, or a list opened from inside another one,
  // ?r=net-take.clients-handled-april-miraflor. Back goes up one list and then closes; a link or a reload reopens it once the page has drawn its figures.
  let under = [];   // windows underneath a client window: it opens on top of the list instead of replacing it (Kate, 27 Oct 2026), so the list keeps its place and filters
  let stash = [];   // a list that another list replaced (not a window on top): its rows, filters, sort, page and tab, so Back brings it back as it was (Kate, 26 Nov 2026: the filter was lost after opening a number and going Back)
  let chain = [], pushed = 0, origin = null, ignorePop = 0;   // ignorePop: the one popstate our own Close causes, which must not close whatever opens next
  // Kate, 18 Dec 2026: a page that is a frame in the dashboard cannot write the dashboard's address, so each change of the open list (its address slug chain, empty when closed)
  // is announced as an event on the page's window; the December blast pages pass it up so the address names the pop-up too.
  const announce = () => { try { window.dispatchEvent(new CustomEvent('trsd-url', { detail: chain.map(x => slug(x.sk || x.title)).join('.') })); } catch (e) {} };
  const rUrl = list => { const u = new URL(location.href); if (list && list.length) u.searchParams.set('r', list.map(x => slug(x.sk || x.title)).join('.')); else u.searchParams.delete('r'); return u.pathname + u.search + u.hash; };

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${+m[3]} ${MON[+m[2] - 1]} ${m[1]}` : esc(iso); };
  const n0 = v => Math.round(+v || 0).toLocaleString('en-GB');
  const FMT = {
    num: v => v == null || v === '' ? '' : (Math.round(+v * 100) / 100).toLocaleString('en-GB'),
    aed: (v, c) => v == null || v === '' ? '' : (c || 'AED') + ' ' + n0(v),
    aed2: v => v == null || v === '' || !isFinite(v) ? '' : (+v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),   // an amount with its 2 decimals, no AED prefix (the column heading says AED); a number, so it sorts, filters and adds up in the Total row
    date: v => { const f = day(v), m = /^(\d+ \w+) \d{4}$/.exec(f); return m ? `<span class="dt-l">${f}</span><span class="dt-s">${m[1]}</span>` : f; },   // the year is left off on a phone, where the window says it
    pct: v => v == null || v === '' || !isFinite(v) ? '–' : (Math.round(+v * 10) / 10) + '%',
    yn: v => v == null || v === '' ? '' : (+v ? 'Yes' : 'No'),
  };
  const cbOk = () => typeof TRS_LEVEL === 'undefined' || TRS_LEVEL >= 5;   // a page with no level of its own (a hub page) shows the link; the Client Book refuses anyone under Level 5
  const cbQuery = (row, col) => {
    const raw = typeof col.cb === 'string' && row[col.cb] != null ? String(row[col.cb]).replace(/<[^>]*>/g, ' ') : '';
    const m = /\+?\d[\d\s]{7,}\d/.exec(raw);
    return (m && m[0].replace(/\D/g, '').length >= 9 ? m[0].replace(/\s+/g, '') : String(row[col.k]).trim()).slice(0, 80);
  };
  function cell(col, row, foot) {
    const v = row[col.k];
    if (col.t === 'html') return v == null ? '' : v;
    // A column the reader can type in (col.edit, and row._ek = the row's key): an input, saved by the list's own res.onEdit (Out of Stock: the amount to order). Sorting, filtering and the total row still use the number.
    if (col.edit && !foot && row._ek != null && !(col.edit === 'text' && row._ro)) {   // row._ro: a code box row that is only read (a code DBD's list already has)
      const lab = esc(col.l) + ', ' + esc(row.p || ''), tip = row._tip ? ` title="${esc(row._tip)}"` : '';
      if (col.check) return `<input type="checkbox" class="dr-ck" data-ek="${esc(row._ek)}" data-ec="${esc(col.k)}"${+v ? ' checked' : ''} aria-label="${lab}">`;
      // col.edit = 'text': a box for a short code (the DBD code on the Out of Stock order form), with row._opts = [{ v: the code, l: what it is }] as the list of suggestions it can pick from
      if (col.edit === 'text') {
        const dl = row._opts && row._opts.length ? 'dl' + (++seq) : '';
        return `<input type="text" inputmode="numeric" maxlength="8" autocomplete="off" class="dr-ed dr-tx${row._need ? ' need' : ''}" data-ek="${esc(row._ek)}" data-ec="${esc(col.k)}" value="${v == null ? '' : esc(v)}" placeholder="${esc(col.ph || '')}" aria-label="${lab}"${tip}${dl ? ` list="${dl}"` : ''}>` +
          (dl ? `<datalist id="${dl}">${row._opts.map(o => `<option value="${esc(o.v)}" label="${esc(o.l)}"></option>`).join('')}</datalist>` : '');
      }
      return `<input type="number" min="0" step="1" inputmode="numeric" class="dr-ed${row._oe ? ' on' : ''}" data-ek="${esc(row._ek)}" data-ec="${esc(col.k)}" value="${v == null ? '' : esc(v)}" aria-label="${lab}"${tip}>`;
    }
    const f = FMT[col.t];
    const txt = f ? f(v, spec && spec.cur) : esc(v).replace(/ ([A-Za-z])(?=,|$)/g, '&nbsp;$1');
    // A client's name opens her Client Book in a window of its own, so the list stays where it is (Kate, 17 Dec 2026: "name must be clickable and show her client book", "client book pops up in another window").
    // A column opts in with cb: true, or cb: 'ph' to also say which column holds her phone: the number finds exactly her, the name alone can find two women who share it.
    // Level 5 only, like the Client Book itself; the book checks the level again on its own side. The saved xlsx and csv keep the plain name.
    if (col.cb && !foot && v != null && String(v).trim() !== '' && cbOk()) {
      return `<a class="dr-cb" href="/?view=clientbook&amp;cbq=${encodeURIComponent(cbQuery(row, col))}" target="trsClientBook" rel="noopener" title="Open ${esc(v)} in the Client Book (new window)">${txt}</a>`;
    }
    // A row can send one of its figures to another website: row._ext = { column key: url } (the stars on a Reputation row open that review on Google, to read the replies). The ↗ says it is a link.
    const ext = row._ext && row._ext[col.k];
    if (ext && v != null && v !== '' && !foot) return `<a class="dr-ext" href="${esc(ext)}" target="_blank" rel="noopener" title="Open this review on Google">${txt}<span class="dr-ar" aria-hidden="true">&#8599;</span></a>`;
    // A row can make one of its figures clickable too: row._dn = { column key: the spec it opens } (the Clients count on a staff row).
    return (row._dn && row._dn[col.k] && v != null && v !== '') ? num(txt, row._dn[col.k]) : txt;
  }

  // The figure. Zero and empty stay plain, as on Lost Client Blasts.
  function num(html, sp) {
    if (!sp) return html;
    const id = 'd' + (++seq);
    const m = box ? MREG : REG;
    if (m.size > 60000) m.clear();
    m.set(id, sp);
    return `<span class="dn" role="button" tabindex="0" data-dn="${id}" title="${esc(sp.tip || 'See who')}">${html}</span>`;
  }

  // For an element that is not a span (an SVG square): just the id, to put on it as data-dn with class dn-cell.
  function reg(sp) { const id = 'd' + (++seq), m = box ? MREG : REG; if (m.size > 60000) m.clear(); m.set(id, sp); return id; }

  function hide() {
    if (box) box.remove();
    box = null; spec = null; cache = null;
    document.body.classList.remove('dr-open');
  }
  function close() {
    const n = pushed, f = origin || from;
    under.forEach(w => { if (w.box) w.box.remove(); }); under = []; stash = [];
    hide(); MREG.clear(); chain = []; pushed = 0; origin = null; from = null;
    if (f && document.contains(f)) f.focus();
    try {
      if (n > 0) { const tok = ignorePop = Date.now(); history.go(-n); setTimeout(() => { if (ignorePop === tok) ignorePop = 0; }, 800); }   // back to the address the page had before the list opened
      else if (new URL(location.href).searchParams.has('r')) history.replaceState(history.state, '', rUrl([]));
    } catch (e) {}
    announce();
  }

  function paint(res, view) {
    const sub = box.querySelector('.dr-sub'), body = box.querySelector('.dr-body');
    box.querySelectorAll('[data-ds]').forEach(b => { b.disabled = !(res.rows && res.rows.length); });
    note('');
    sub.innerHTML = res.sub != null ? res.sub : (spec.sub || '');
    if (!res.rows || !res.rows.length) { body.innerHTML = `<p class="dr-empty">${esc(res.empty || 'Nothing to show.')}</p>${res.note ? `<p class="dr-note">${res.note}</p>` : ''}`; return; }
    drawTable(res);
  }

  // ── Filtering and sorting on every column, the way Google Sheets does it (Kate, 27 Oct 2026: "apply google sheets filtering logic for every pop up's header,
  // headers should be sticky"). Each header has a filter button: sort, filter by condition (contains, greater than, between, a date range) and filter by values
  // (a checklist with search). The state is kept per view; the figures, the saved file and the total row follow what is on screen.
  let fst = [], pop = null;
  // Rows per page (Kate, 2 Nov 2026: "default 10 rows shown lang, may choice na lang 20 / 50 / 100"). A list of 10 or fewer has no pager. The choice is
  // remembered for the next window; Save as xlsx and csv still carry every row of the filtered view, not just the page on screen.
  const PG_SIZES = [10, 20, 50, 100];
  let pgSize = 10;
  try { const v = +localStorage.getItem('trsd.pgsize'); if (PG_SIZES.indexOf(v) >= 0) pgSize = v; } catch (e) {}
  const NUMT = c => c.t === 'num' || c.t === 'aed' || c.t === 'aed2' || c.t === 'pct';
  const rawOf = (c, r) => { const v = r[c.k]; if (c.t === 'html') return plain(v); if (NUMT(c)) return v === '' || v == null || !isFinite(v) ? null : +v; if (c.t === 'date') return v || ''; return v == null ? '' : String(v); };
  const dispOf = (c, r) => { const v = r[c.k]; if (c.t === 'html') return plain(v); const f = FMT[c.t]; return f ? plain(f(v, spec && spec.cur)) : (v == null ? '' : plain(v)); };
  const isMuted = r => String(r._cls || '').indexOf('dr-muted') >= 0;
  function passes(c, r, f) {
    if (!f) return true;
    if (f.vals && !f.vals.has(dispOf(c, r))) return false;
    if (f.op) {
      const v = rawOf(c, r);
      if (NUMT(c)) {
        if (v == null) return false;
        const a = f.a, b = f.b;
        return f.op === 'eq' ? v === a : f.op === 'gt' ? v > a : f.op === 'ge' ? v >= a : f.op === 'lt' ? v < a : f.op === 'le' ? v <= a : f.op === 'bt' ? (v >= Math.min(a, b) && v <= Math.max(a, b)) : true;
      }
      if (c.t === 'date') { const d = String(v || '').slice(0, 10); return f.op === 'eq' ? d === f.a : f.op === 'af' ? d >= f.a : f.op === 'bf' ? d <= f.a : f.op === 'bt' ? (d >= f.a && d <= f.b) : true; }
      const t = String(v).toLowerCase(), q = String(f.a || '').toLowerCase();
      return f.op === 'ct' ? t.indexOf(q) >= 0 : f.op === 'nc' ? t.indexOf(q) < 0 : f.op === 'eq' ? t === q : f.op === 'sw' ? t.indexOf(q) === 0 : true;
    }
    return true;
  }
  function cmpBy(c, a, b) {
    const x = rawOf(c, a), y = rawOf(c, b);
    if (NUMT(c)) return (x == null ? -Infinity : x) - (y == null ? -Infinity : y) || 0;
    return String(x).localeCompare(String(y), undefined, { numeric: true });
  }
  // The rows, total row and counts for what is on screen.
  function viewOf(res) {
    const st = fst[cur] || {}, f = st.f || {}, filtered = Object.keys(f).length > 0;
    let rows = filtered ? res.rows.filter(r => res.cols.every(c => passes(c, r, f[c.k]))) : res.rows.slice();
    if (st.sort) {
      const c = res.cols.find(x => x.k === st.sort.k);
      if (c) { const keep = rows.filter(r => !isMuted(r)), tail = rows.filter(isMuted); keep.sort((a, b) => cmpBy(c, a, b) * st.sort.dir); rows = keep.concat(tail); }   // the grey "not matched" lines stay last
    }
    let foot = res.foot;
    if (filtered && res.foot) {
      foot = {};
      res.cols.forEach(c => { foot[c.k] = c.sum ? rows.reduce((a, r) => a + c.sum(r), 0) : (NUMT(c) && !/avg|average|rate|%|per |requested/i.test(c.l)) ? rows.reduce((a, r) => a + (+r[c.k] || 0), 0) : ''; });
      const fc = res.cols.find(c => !NUMT(c) && c.t !== 'date') || res.cols[0];
      foot[fc.k] = 'Filtered: ' + rows.length.toLocaleString('en-GB') + ' of ' + res.rows.length.toLocaleString('en-GB') + ' rows';
    }
    return { rows, foot, filtered, active: filtered || !!st.sort, total: res.rows.length };
  }
  function drawXl(res) {
    const body = box.querySelector('.dr-body'), st = fst[cur] || (fst[cur] = { f: {}, sort: null });
    const xs = body.querySelector('.ox-xs'), top = xs ? xs.scrollTop : 0, left = xs ? xs.scrollLeft : 0, tab0 = st.xt;
    const out = res.xl(res.rows, st.xt); st.xt = out.tab;
    body.innerHTML = out.html;
    const xs2 = body.querySelector('.ox-xs'); if (xs2 && st.xt === tab0) { xs2.scrollTop = top; xs2.scrollLeft = left; }
    const fb = box.querySelector('.dr-fbar'); if (fb) fb.hidden = true;
  }
  function drawTable(res) {
    if (res.xl && xlMode === 'xl') { drawXl(res); return; }
    const body = box.querySelector('.dr-body'), st = fst[cur] || (fst[cur] = { f: {}, sort: null }), cols = res.cols, vw = viewOf(res);
    const top = body.scrollTop, left = body.scrollLeft;
    const pages = Math.max(1, Math.ceil(vw.rows.length / pgSize));
    st.pg = Math.min(Math.max(0, st.pg || 0), pages - 1);
    const from0 = st.pg * pgSize, shownRows = vw.rows.length > PG_SIZES[0] ? vw.rows.slice(from0, from0 + pgSize) : vw.rows;
    const cls0 = c => c.al === 'l' ? 'nw' : NUMT(c) ? 'r' : c.t === 'date' ? 'nw' : /^branch$/i.test(c.l) ? 'br' : '';
    const cls = c => (cls0(c) + (c.cx ? ' ' + c.cx : '')).trim();   // cx: extra class for one column (nw = never wraps, dr-nm = a name column that keeps a readable width)
      // al: 'l' keeps a number column on the left (Reputation stars)
    const head = cols.map(c => {
      const sorted = st.sort && st.sort.k === c.k, on = sorted || !!st.f[c.k];
      return `<th class="${cls(c)}"><span class="dr-th"><span class="dr-tl">${esc(c.l)}${sorted ? (st.sort.dir > 0 ? ' ↑' : ' ↓') : ''}</span><button type="button" class="dr-fb${on ? ' on' : ''}" data-fc="${esc(c.k)}" aria-label="Filter ${esc(c.l)}" aria-haspopup="true"><svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M1 2h10L7 6.5V10L5 9V6.5z" fill="currentColor"/></svg></button></span></th>`;
    }).join('');
    // a figure that is 0 is faded in the rows, ONLY in a window that asks for it with spec.fadeZero (Out of Stock; Kate, 26 Nov 2026: "i-confine mo sa Out of Stock lang yung fade"); the total row is never faded
    const zero = (c, r) => NUMT(c) && r[c.k] !== '' && r[c.k] != null && +r[c.k] === 0;
    const line = (r, tag, fade) => `<tr class="${r._cls || ''}">${cols.map(c => `<${tag} class="${cls(c)}${fade && zero(c, r) ? (cls(c) ? ' ' : '') + 'dr-z' : ''}">${cell(c, r)}</${tag}>`).join('')}</tr>`;
    const rowsHtml = vw.rows.length ? shownRows.map(r => line(r, 'td', spec && spec.fadeZero)).join('') : `<tr><td colspan="${cols.length}" class="dr-empty">No rows match these filters.</td></tr>`;
    body.innerHTML = `<div class="dr-scroll"><table class="dr-tbl"><thead><tr>${head}</tr></thead><tbody>${rowsHtml}</tbody>${vw.foot ? `<tfoot>${line(vw.foot, 'td')}</tfoot>` : ''}</table></div>${vw.rows.length > PG_SIZES[0] ? `<div class="dr-pg"><span class="dr-pgn">${(from0 + 1).toLocaleString('en-GB')} to ${Math.min(from0 + pgSize, vw.rows.length).toLocaleString('en-GB')} of ${vw.rows.length.toLocaleString('en-GB')}</span><span class="dr-pgs" role="group" aria-label="Rows per page">Rows ${PG_SIZES.map(n => `<button type="button" data-pgs="${n}" aria-pressed="${n === pgSize}">${n}</button>`).join('')}</span><button type="button" data-pgn="-1"${st.pg === 0 ? ' disabled' : ''}>‹ Previous</button><button type="button" data-pgn="1"${st.pg >= pages - 1 ? ' disabled' : ''}>Next ›</button></div>` : ''}${res.note ? `<p class="dr-note">${res.note}</p>` : ''}`;
    body.scrollTop = top; body.scrollLeft = left;
    const fb = box.querySelector('.dr-fbar');
    if (fb) { fb.hidden = !vw.active; fb.querySelector('.dr-fcount').textContent = vw.filtered ? 'Showing ' + vw.rows.length.toLocaleString('en-GB') + ' of ' + vw.total.toLocaleString('en-GB') + ' rows' : 'Sorted'; }
  }
  // ── Phone and email beside a client's name (Kate, 27 Oct 2026): "client contact deets should be here, as separate columns". A list says which column holds the
  // client (res.client = { k: column key, b: key of the branch code on the row, optional }); at Level 5 (the Client Book rule: phones and emails never reach a lower
  // level) the contacts are fetched once, two columns are added after the name and the table is drawn again. Lower levels see no extra columns and no request is made.
  const mailHtml = e => String(e || '').split(' / ').filter(Boolean).map(x => `<a href="mailto:${esc(x)}" class="dr-em" style="color:inherit">${esc(x)}</a>`).join('<br>');
  const telHtml = m => String(m || '').split(' / ').filter(Boolean).map(x => `<a href="tel:${esc(x)}" style="color:inherit;white-space:nowrap">${esc(x)}</a>`).join('<br>');
  async function withContacts(res, i) {
    if (res._ct || !res.client || !res.rows || !res.rows.length) return;
    if (typeof TRS_LEVEL === 'undefined' || TRS_LEVEL < 5 || typeof sb === 'undefined') return;
    res._ct = 1;
    // Which Phorest client is she? A visit row says the day (res.client.d = the date column), a list of clients says the period (res.client.from / .to): the server picks
    // her own Phorest id from the sales on that day or in that period (phorest_visit_clients), so a name that several women share still gets the right number.
    const ck = res.client.k, bk = res.client.b, dk = res.client.d, ik = res.client.i, cf = res.client.from || '', ct = res.client.to || '';
    const dOf = r => dk ? String(r[dk] == null ? '' : r[dk]).slice(0, 10) : cf;
    const keyOf = r => String(r[ck] == null ? '' : r[ck]).toLowerCase().replace(/\s+/g, ' ').trim() + '|' + (bk ? (r[bk] || '') : '') + '|' + dOf(r) + '|' + (ik ? (r[ik] || '') : '');
    const idx = new Map(), items = [];
    res.rows.forEach(r => { const k = keyOf(r); if (k.charAt(0) !== '|' && !idx.has(k)) { idx.set(k, items.length); items.push([String(r[ck]), bk ? (r[bk] || '') : '', dOf(r), dk ? dOf(r) : ct, ik ? (r[ik] || '') : '']); } });
    if (!items.length) return;
    try {
      const { data, error } = await sb.rpc('drill_client_contacts', { p_items: items });
      if (error) throw error;
      const m = new Map(); (data || []).forEach(x => m.set(x.i, x));
      // A name that several Phorest clients carry, with nothing to say which is hers, shows how many instead of guessing (a common name used to list every number).
      res.rows.forEach(r => { const x = m.get(idx.get(keyOf(r))); if (!x) return; if (x.a) { r.ph = `<span class="dr-shared" title="Several Phorest clients carry this name and nothing says which is hers, so no number is shown">${esc(x.n)} clients share this name</span>`; r.em = ''; } else { r.ph = telHtml(x.m); r.em = mailHtml(x.e); } });
      const at = res.cols.findIndex(c => c.k === ck) + 1;
      res.cols.splice(at, 0, { k: 'ph', l: 'Phone', t: 'html' }, { k: 'em', l: 'Email', t: 'html' });
      if (box && cache && cache[i] === res && cur === i) drawTable(res);
    } catch (e) { console.warn('contacts', e && e.message); }   // not Level 5, or not available: the list stays as it was
  }
  function closePop() { if (pop) { pop.remove(); pop = null; } }
  function openPop(btn, key) {
    const was = pop && pop.dataset.k === key; closePop(); if (was) return;
    const res = cache && cache[cur], c = res && res.cols.find(x => x.k === key); if (!c) return;
    const st = fst[cur] || (fst[cur] = { f: {}, sort: null }), cur0 = st.f[key] || {};
    const map = new Map();
    res.rows.forEach(r => { const d = dispOf(c, r), x = map.get(d) || { d, n: 0, raw: rawOf(c, r) }; x.n++; map.set(d, x); });
    const list = [...map.values()].sort(NUMT(c) ? (a, b) => (a.raw == null ? -Infinity : a.raw) - (b.raw == null ? -Infinity : b.raw) : c.t === 'date' ? (a, b) => String(b.raw).localeCompare(String(a.raw)) : (a, b) => a.d.localeCompare(b.d, undefined, { numeric: true }));
    const sel = new Set(cur0.vals ? [...cur0.vals] : list.map(x => x.d));
    const ops = NUMT(c) ? [['', 'No condition'], ['eq', 'Is equal to'], ['gt', 'Greater than'], ['ge', 'Greater than or equal to'], ['lt', 'Less than'], ['le', 'Less than or equal to'], ['bt', 'Is between']]
      : c.t === 'date' ? [['', 'No condition'], ['eq', 'Is on'], ['af', 'Is on or after'], ['bf', 'Is on or before'], ['bt', 'Is between']]
      : [['', 'No condition'], ['ct', 'Contains'], ['nc', 'Does not contain'], ['eq', 'Is exactly'], ['sw', 'Starts with']];
    const it = c.t === 'date' ? 'date' : 'text', up = NUMT(c) ? 'smallest to largest' : c.t === 'date' ? 'oldest to newest' : 'A to Z', dn = NUMT(c) ? 'largest to smallest' : c.t === 'date' ? 'newest to oldest' : 'Z to A';
    pop = document.createElement('div'); pop.className = 'dr-pop'; pop.dataset.k = key; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Filter ' + c.l);
    pop.innerHTML = `<div class="dr-pop-sort"><button type="button" data-ps="1">Sort ${up}</button><button type="button" data-ps="-1">Sort ${dn}</button></div>
      <div class="dr-pop-l">Filter by condition</div>
      <select class="dr-pop-op">${ops.map(([v, l]) => `<option value="${v}"${(cur0.op || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <div class="dr-pop-in"><input class="dr-pop-a" type="${it}" value="${esc(cur0.a == null ? '' : cur0.a)}"><input class="dr-pop-b" type="${it}" value="${esc(cur0.b == null ? '' : cur0.b)}"></div>
      <div class="dr-pop-l">Filter by values</div>
      <input class="dr-pop-q" type="search" placeholder="Search" aria-label="Search values">
      <div class="dr-pop-sel"><button type="button" data-pa="1">Select all</button><span>·</span><button type="button" data-pa="0">Clear</button></div>
      <div class="dr-pop-list"></div>
      <div class="dr-pop-act"><button type="button" data-pr>Reset</button><span></span><button type="button" data-pc>Cancel</button><button type="button" class="ok" data-pk>OK</button></div>`;
    box.appendChild(pop);
    const opEl = pop.querySelector('.dr-pop-op'), aEl = pop.querySelector('.dr-pop-a'), bEl = pop.querySelector('.dr-pop-b'), qEl = pop.querySelector('.dr-pop-q'), listEl = pop.querySelector('.dr-pop-list');
    const showIn = () => { aEl.hidden = !opEl.value; bEl.hidden = opEl.value !== 'bt'; };
    const drawList = () => {
      const q = qEl.value.trim().toLowerCase(), shown = list.filter(x => !q || x.d.toLowerCase().indexOf(q) >= 0);
      listEl.innerHTML = shown.slice(0, 400).map(x => `<label class="dr-pop-v"><input type="checkbox" data-v="${esc(x.d)}"${sel.has(x.d) ? ' checked' : ''}><span>${esc(x.d === '' ? '(blank)' : x.d)}</span><em>${x.n}</em></label>`).join('') + (shown.length > 400 ? `<p class="dr-pop-more">${shown.length - 400} more: search to narrow them down.</p>` : '') + (shown.length ? '' : '<p class="dr-pop-more">Nothing matches.</p>');
    };
    showIn(); drawList();
    // where it sits: under the button, kept on screen (the whole width on a phone)
    const rc = btn.getBoundingClientRect(), W = Math.min(300, window.innerWidth - 16), phone = window.innerWidth <= 760;
    pop.style.width = W + 'px'; pop.style.left = (phone ? 8 : Math.max(8, Math.min(rc.right - W, window.innerWidth - W - 8))) + 'px';
    pop.style.top = Math.min(rc.bottom + 4, Math.max(8, window.innerHeight - 220)) + 'px'; pop.style.maxHeight = Math.max(240, window.innerHeight - parseInt(pop.style.top, 10) - 12) + 'px';
    opEl.addEventListener('change', showIn);
    qEl.addEventListener('input', drawList);
    pop.addEventListener('change', e => { const cb = e.target.closest && e.target.closest('input[data-v]'); if (cb) { if (cb.checked) sel.add(cb.dataset.v); else sel.delete(cb.dataset.v); } });
    pop.addEventListener('click', e => {
      const t = e.target; st.pg = 0;   // a new filter or sort starts again at the first page
      const ps = t.closest('[data-ps]'); if (ps) { st.sort = { k: key, dir: +ps.dataset.ps }; closePop(); drawTable(res); return; }
      const pa = t.closest('[data-pa]'); if (pa) { const q = qEl.value.trim().toLowerCase(); list.forEach(x => { if (!q || x.d.toLowerCase().indexOf(q) >= 0) { if (pa.dataset.pa === '1') sel.add(x.d); else sel.delete(x.d); } }); drawList(); return; }
      if (t.closest('[data-pr]')) { delete st.f[key]; if (st.sort && st.sort.k === key) st.sort = null; closePop(); drawTable(res); return; }
      if (t.closest('[data-pc]')) { closePop(); return; }
      if (t.closest('[data-pk]')) {
        const op = opEl.value, a = aEl.value.trim(), b = bEl.value.trim(); let cond = null;
        if (op) {
          if (NUMT(c)) { const na = parseFloat(a.replace(/,/g, '')), nb = parseFloat(b.replace(/,/g, '')); if (isFinite(na) && (op !== 'bt' || isFinite(nb))) cond = { op, a: na, b: nb }; }
          else if (c.t === 'date') { if (a && (op !== 'bt' || b)) cond = { op, a, b }; }
          else if (a) cond = { op, a };
        }
        const vals = sel.size === list.length ? null : new Set(sel);   // everything ticked is no filter at all
        if (!cond && !vals) delete st.f[key]; else st.f[key] = Object.assign({}, cond || {}, { vals });
        closePop(); drawTable(res);
      }
    });
    qEl.focus();
  }


  const slug = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const FILEFMT = { aed: 'aed', aed2: 'aed2', num: 'num', pct: 'pct' };
  function plain(h) { return String(h == null ? '' : h).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim(); }
  function note(t) { const el = box && box.querySelector('.dr-saved'); if (el) el.textContent = t; }
  async function save(kind) {
    const res = cache && cache[cur], sp = spec;
    if (!res || !res.rows || !res.rows.length) return;
    note('Getting the file ready…');
    try {
      if (typeof lgxBuild !== 'function') await window.trsLazy('lgx');
    } catch (e) { console.error(e); note('The file could not be made. Try again.'); return; }
    if (typeof lgxBuild !== 'function') { note('The file could not be made. Try again.'); return; }
    const cols = res.cols;
    const val = (c, r) => { const v = r[c.k]; if (c.t === 'yn') return v == null || v === '' ? '' : (+v ? 'Yes' : 'No'); if (c.t === 'date') return v ? day(v) : ''; if (c.t === 'html') return plain(v); if (FILEFMT[c.t]) return v === '' || v == null || !isFinite(v) ? null : +v; return v == null ? '' : String(v); };
    const vw = viewOf(res);   // what is on screen: the filtered and sorted rows, and the total row that goes with them
    const rows = vw.rows.map(r => ({ cells: cols.map(c => val(c, r)) }));
    if (vw.foot) rows.push({ total: true, cells: cols.map(c => val(c, vw.foot)) });
    const view = sp.views[cur];
    const built = lgxBuild({ sheets: [{ name: view.label || 'List', title: sp.title, subtitle: plain(res.sub != null ? res.sub : sp.sub) + (vw.filtered ? ` Filtered: ${vw.rows.length} of ${vw.total} rows.` : ''), blocks: [{ note: plain(res.note), cols: cols.map(c => ({ label: c.l, fmt: FILEFMT[c.t] || 'text' })), rows }] }] });
    const name = [slug(sp.title), sp.views.length > 1 ? slug(view.label) : '', new Date().toISOString().slice(0, 10)].filter(Boolean).join('-');
    if (kind === 'xlsx') lgxSave(lgxXlsxBlob(built), name + '.xlsx');
    else lgxSave(new Blob(['﻿' + lgxCsv(built[0])], { type: 'text/csv;charset=utf-8' }), name + '.csv');
    note(`Saved ${vw.rows.length.toLocaleString('en-GB')} rows as ${kind.toUpperCase()}`);
  }

  async function pick(i) {
    if (!box) return;
    cur = i; closePop();
    const sp = spec, v = sp.views[i];
    box.querySelectorAll('.dr-tabs:not(.dr-vm) button').forEach((b, j) => b.setAttribute('aria-pressed', j === i ? 'true' : 'false'));
    const sub = box.querySelector('.dr-sub'), body = box.querySelector('.dr-body');
    if (cache[i]) { paint(cache[i], v); return; }
    sub.textContent = 'Loading…'; body.innerHTML = '';
    box.querySelectorAll('[data-ds]').forEach(b => { b.disabled = true; }); note('');
    let res;
    try {
      // one frame first, so "Loading…" is on screen before a long sum runs
      await new Promise(r => setTimeout(r, 30));
      res = await v.load();
    } catch (e) {
      console.error(e);
      if (box && spec === sp) { sub.textContent = 'The list did not load. Close this and try again.'; body.innerHTML = e && e.message && /Level|Sign in|login/i.test(e.message) ? `<p class="dr-empty">${esc(e.message)}</p>` : ''; }
      return;
    }
    if (!box || spec !== sp) return;   // closed, or another one opened, while it loaded
    cache[i] = res;
    if (cur === i) paint(res, v);
    withContacts(res, i);
  }

  function open(sp, el, replay) {
    const nested = !!box;
    if (nested && sp.panel) { closePop(); under.push({ box, spec, cache, cur, fst }); box = null; }   // a window on top: the list underneath stays as it is
    else if (nested) { const bd = box.querySelector('.dr-body'); stash[chain.length - 1] = { cache, cur, fst, sx: bd ? bd.scrollLeft : 0, sy: bd ? bd.scrollTop : 0 }; hide(); }
    else { chain = []; pushed = 0; under = []; stash = []; origin = el || document.activeElement; }
    chain.push(sp);
    try {
      if (replay && !nested) history.replaceState(history.state, '', rUrl(chain));   // the address already carries it
      else { history.pushState({ dr: chain.length }, '', rUrl(chain)); pushed++; }
    } catch (e) {}
    announce();
    show(sp);
  }
  function show(sp, keep) {
    spec = sp; cache = keep ? keep.cache : []; cur = keep ? keep.cur : 0; fst = keep ? keep.fst : []; pop = null;
    box = document.createElement('div');
    box.className = 'dr-modal' + (sp.panel ? ' dr-win' : ''); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', sp.title);
    // Window buttons (Out of Stock, the supplier order). Grouped when the spec gives each action a grp: a small label over each group, one thickness, one filled main button (Kate, 27 Nov 2026: "magulo tingnan yung buttons").
    const grouped = (sp.actions || []).some(a => a.grp);
    // a.locked = a reason: the button is shown but cannot be pressed, and the reason is its tooltip (Kate, 27 Nov 2026: "barred from clicking email to supplier")
    const btnOf = (a, i) => `<button type="button" class="dr-act${a.alt ? ' dr-alt' : ''}${a.main ? ' dr-main' : ''}" data-da="${i}"${a.locked ? ` disabled aria-disabled="true" title="${esc(a.locked)}"` : ''}>${esc(a.label)}</button>`;
    const actBtn = (sp.actions || []).map(btnOf).join('');
    const gnames = []; (sp.actions || []).forEach(a => { if (gnames.indexOf(a.grp) < 0) gnames.push(a.grp); });
    const acts = grouped ? `<div class="dr-acts" role="group" aria-label="Order steps">${gnames.map(g => `<div class="dr-ag"><span class="dr-agl">${esc(g || '')}</span><div class="dr-agb">${(sp.actions || []).map((a, i) => a.grp === g ? btnOf(a, i) : '').join('')}</div></div>`).join('')}<span class="dr-saved" role="status"></span></div>` : '';
    const tabs = sp.views.length > 1 ? `<div class="dr-tabs" role="group" aria-label="View">${sp.views.map((v, i) => `<button type="button" data-dv="${i}" aria-pressed="${i === 0}">${esc(v.label)}</button>`).join('')}</div>` : '<div></div>';
    box.innerHTML = `<div class="dr-box"><div class="dr-hd"><div>${chain.length > 1 ? `<button type="button" class="dr-back" data-db title="Back to the list you came from">‹ Back to ${esc(chain[chain.length - 2].title)}</button>` : ''}<h3>${sp.titleSwitch ? `<select class="dr-ts" data-ts aria-label="${esc(sp.titleSwitch.label || 'Change')}">${sp.titleSwitch.options.map(o => `<option value="${esc(o.value)}"${o.value === sp.titleSwitch.value ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>${esc(sp.titleSwitch.suffix || '')}` : esc(sp.title)}</h3><p class="dr-sub">Loading…</p></div><div class="dr-hx">${sp.panel ? `<a class="dr-nt" href="${esc(location.origin + rUrl(chain))}" target="_blank" rel="noopener" title="Open this window on its own page">Open in new tab</a>` : ''}<button type="button" class="dr-x" data-dx>Close</button></div></div><div class="dr-bar">${tabs}<div class="dr-fbar" hidden><span class="dr-fcount"></span><button type="button" class="dr-fclear" data-fclear>Clear filters</button></div>${sp.views.some(v => v.xl) ? `<div class="dr-tabs dr-vm" role="group" aria-label="How the list looks"><button type="button" data-vm="dash" aria-pressed="${xlMode === 'dash'}">Dashboard view</button><button type="button" data-vm="xl" aria-pressed="${xlMode === 'xl'}">Excel view</button></div>` : ''}<div class="dr-save">${grouped ? '' : '<span class="dr-saved" role="status"></span>'}${grouped ? '' : actBtn}<button type="button" data-ds="xlsx" disabled>Save as xlsx</button><button type="button" data-ds="csv" disabled>Save as csv</button></div></div>${acts}<div class="dr-body"></div></div>`;
    // The note under the table, the page bar and the empty line stay in view when the table is scrolled sideways (Kate, 26 Nov 2026: the note was cut off on the left)
    { const bd0 = box.querySelector('.dr-body'); if (bd0) bd0.addEventListener('scroll', () => { bd0.style.setProperty('--sx', bd0.scrollLeft + 'px'); }, { passive: true }); }
    let efk = null;   // the input the reader is in, so the table can give the focus back after it is drawn again
    box.addEventListener('focusin', e => { const i = e.target.closest && e.target.closest('[data-ek]'); efk = i ? i.dataset.ek + '' + i.dataset.ec : null; });
    box.addEventListener('change', e => {
      // The window's title can be a dropdown (Out of Stock: DBD order, EIDEAL order, ... for the same salons): the window is swapped in place for the one picked (Kate, 27 Nov 2026).
      const ts = e.target.closest && e.target.closest('[data-ts]');
      if (ts) { const sw = spec && spec.titleSwitch, ns = sw && sw.pick ? sw.pick(ts.value) : null; if (ns) swapTop(ns); else if (sw) ts.value = sw.value; return; }
      const ei = e.target.closest && e.target.closest('[data-ek]');
      if (ei) {
        const res = cache && cache[cur], row = res && res.rows.find(r => String(r._ek) === ei.dataset.ek);
        if (!res || !res.onEdit || !row) return;
        const sp0 = spec;
        Promise.resolve().then(() => res.onEdit(row, ei.dataset.ec, ei.type === 'checkbox' ? (ei.checked ? '1' : '0') : ei.value)).then(() => note(''), x => { console.error(x); note(x && x.say ? x.say : 'Not saved. Try again.'); }).then(() => setTimeout(() => {
          if (!box || spec !== sp0 || cache[cur] !== res) return;
          drawTable(res);
          if (efk) { const [k, c] = efk.split(''), t = Array.from(box.querySelectorAll('[data-ek]')).find(x => x.dataset.ek === k && x.dataset.ec === c); if (t) { t.focus(); try { t.select(); } catch (z) {} } }
        }, 60));
        return;
      }
    });
    box.addEventListener('scroll', e => { if (pop && !pop.contains(e.target)) closePop(); }, true);
    box.addEventListener('click', e => {
      const fbn = e.target.closest('[data-fc]'); if (fbn) { openPop(fbn, fbn.dataset.fc); return; }
      if (pop && !e.target.closest('.dr-pop')) closePop();
      // Rows per page is four buttons, not a dropdown: a dropdown's list is drawn by the browser and was cut off by the bottom of the window (Kate, 18 Dec 2026: "rows fix", lower right of the pop-up).
      const pz = e.target.closest('[data-pgs]');
      if (pz) { pgSize = +pz.dataset.pgs; try { localStorage.setItem('trsd.pgsize', String(pgSize)); } catch (x) {} const sx = fst[cur] || (fst[cur] = { f: {}, sort: null }); sx.pg = 0; if (cache && cache[cur]) { drawTable(cache[cur]); const bd = box.querySelector('.dr-body'); if (bd) bd.scrollTop = 0; } return; }
      const pn = e.target.closest('[data-pgn]');
      if (pn && !pn.disabled && cache && cache[cur]) { const sx = fst[cur] || (fst[cur] = { f: {}, sort: null }); sx.pg = (sx.pg || 0) + +pn.dataset.pgn; drawTable(cache[cur]); const bd = box.querySelector('.dr-body'); if (bd) bd.scrollTop = 0; return; }
      if (e.target.closest('[data-fclear]')) { fst[cur] = { f: {}, sort: null }; if (cache && cache[cur]) drawTable(cache[cur]); return; }
      if (e.target === box || e.target.closest('[data-dx]')) { if (spec && spec.panel && under.length) { goBack(); return; } close(); return; }   // a window closes itself, back to the list under it
      if (e.target.closest('[data-db]')) { goBack(); return; }   // Kate, 27 Oct 2026: a way back up when a list was opened from another list
      const sb = e.target.closest('.dr-sub'); if (sb) { sb.classList.toggle('open'); return; }   // phone: the note is two lines until tapped
      const t = e.target.closest('[data-dv]'); if (t) { pick(+t.dataset.dv); return; }
      const vmb = e.target.closest('[data-vm]');
      if (vmb) {
        xlMode = vmb.dataset.vm === 'dash' ? 'dash' : 'xl'; try { localStorage.setItem('trsd.xlmode', xlMode); } catch (x) {}
        box.querySelectorAll('[data-vm]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vm === xlMode)));
        if (cache && cache[cur] && cache[cur].rows && cache[cur].rows.length) { closePop(); drawTable(cache[cur]); const bd = box.querySelector('.dr-body'); if (bd) bd.scrollTop = 0; }
        return;
      }
      const xt = e.target.closest('[data-xt]');
      if (xt) { const stx = fst[cur] || (fst[cur] = { f: {}, sort: null }); stx.xt = xt.dataset.xt; if (cache && cache[cur]) drawTable(cache[cur]); return; }
      const ac = e.target.closest('[data-da]');   // a button the window brings itself (Out of Stock: Email to DBD); what it returns is shown beside the buttons
      if (ac && spec && spec.actions) {
        const a = spec.actions[+ac.dataset.da];
        if (a && !ac.disabled) {
          // one press runs it once: the button says it is working and cannot be pressed again until it is done (a slow action was pressed twice and ran twice)
          const lab = ac.textContent; ac.disabled = true; ac.textContent = 'Working…'; note('Working, this can take a few seconds.');
          const back = () => { if (ac.isConnected) { ac.disabled = false; ac.textContent = lab; } };
          const vid = spec.views && spec.views[cur] ? spec.views[cur].id : undefined;   // an action is told which tab is open (Out of Stock: Confirm order is for the open salon only)
          Promise.resolve().then(() => a.run(vid)).then(m => { back(); note(m || ''); }, x => { console.error(x); back(); note('That did not work. Try again.'); });
        }
        return;
      }
      const d = e.target.closest('[data-ds]'); if (d && !d.disabled) save(d.dataset.ds);
    });
    document.body.appendChild(box); document.body.classList.add('dr-open');
    const b = box.querySelector('[data-dx]'); if (b) b.focus();
    pick(cur).then(() => { if (keep && box) { const bd = box.querySelector('.dr-body'); if (bd) { bd.scrollLeft = keep.sx || 0; bd.scrollTop = keep.sy || 0; } } });
  }
  function swapTop(ns) {
    if (!box || !chain.length) return;
    box.remove(); chain[chain.length - 1] = ns;
    try { history.replaceState(history.state, '', rUrl(chain)); } catch (e) {}
    announce();
    show(ns);
  }
  function stepUp() {
    const gone = chain.pop();
    if (gone && gone.panel && under.length) {   // a window on top of a list: take it away and the list is as it was
      if (box) box.remove();
      const w = under.pop(); box = w.box; spec = w.spec; cache = w.cache; cur = w.cur; fst = w.fst; pop = null;
      document.body.classList.add('dr-open');
    } else { hide(); const k = stash[chain.length - 1]; stash.length = chain.length - 1; show(chain[chain.length - 1], k); }
    announce();
  }
  function goBack() {
    if (chain.length < 2) return;
    if (pushed > 0) { history.back(); return; }   // the popstate handler below does the rest
    stepUp();
  }
  window.addEventListener('popstate', () => {
    if (ignorePop) { ignorePop = 0; return; }
    if (!box) return;
    if (pushed > 0) pushed--;
    if (chain.length > 1) stepUp();
    else { under.forEach(w => { if (w.box) w.box.remove(); }); under = []; stash = []; hide(); chain = []; pushed = 0; if (origin && document.contains(origin)) origin.focus(); origin = null; announce(); }
  });
  // A link with ?r=... : open that list as soon as the page has drawn the figure that holds it (and, for a list inside a list, the one inside).
  (function restore() {
    let want; try { want = (new URL(location.href).searchParams.get('r') || '').split('.').filter(Boolean); } catch (e) { return; }
    if (!want.length) return;
    let i = 0, tries = 0;
    const timer = setInterval(() => {
      if (++tries > 70 || (box && chain.length !== i)) { clearInterval(timer); return; }   // gave up, or the person opened something else
      let hit = null; [REG, MREG].forEach(m => m.forEach(sp => { if (!hit && slug(sp.sk || sp.title) === want[i]) hit = sp; }));
      if (!hit) return;
      if (i === 0) { try { history.replaceState(history.state, '', rUrl([])); } catch (e) {} }   // the page's own address first, so Back closes the list instead of leaving the page
      open(hit, null); i++;
      if (i >= want.length) clearInterval(timer);
    }, 700);
  })();

  document.addEventListener('click', e => {
    const tg = (e.composedPath && e.composedPath()[0]) || e.target;   // a figure drawn inside a shadow root is the event's real target, the document only sees the host
    const n = tg.closest && tg.closest('[data-dn]');
    if (!n) return;
    e.stopPropagation(); e.preventDefault();
    const sp = lookup(n.dataset.dn);
    if (sp) open(sp, n);
  }, true);
  // A client name (a.dr-cb) opens the Client Book in a separate window, the same one each time. A held Ctrl, Cmd or Shift, or a blocked pop-up, falls back to a normal new tab.
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a.dr-cb');
    if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const w = Math.min(1180, screen.availWidth || 1180), h = Math.min(860, screen.availHeight || 860);
    const win = window.open(a.href, 'trsClientBook', `popup=yes,width=${w},height=${h},left=${Math.max(0, ((screen.availWidth || w) - w) / 2)},top=${Math.max(0, ((screen.availHeight || h) - h) / 2)}`);
    if (!win) window.open(a.href, '_blank'); else try { win.focus(); } catch (x) {}
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && box) { if (pop) { closePop(); return; } if (spec && spec.panel && under.length) { goBack(); return; } close(); return; }
    const tg = (e.composedPath && e.composedPath()[0]) || e.target;
    const n = tg.closest && tg.closest('[data-dn]');
    if (n && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); const sp = lookup(n.dataset.dn); if (sp) open(sp, n); }
  });

  window.TRSD = { num, reg, open, close, esc, fmt: { n0, day } };

  // A page shown inside the dashboard as a frame as tall as itself (the hub pages, ?embed=1, like December smoothing) never scrolls: the dashboard does.
  // A fixed window then centres on the whole frame, far above or below what is on screen (Kate, 11 Dec 2026: "pop up window too high, should be level
  // lang kung saan ko binuksan"). Here every window (.dr-modal lists, .cbl-modal confirm dialogs) is kept inside the part of the frame that shows, and
  // follows the dashboard's scroll. Outside a frame this does nothing.
  (function () {
    let P, fe;
    try { fe = window.frameElement; P = window.parent; if (!fe || P === window || !P.document) return; } catch (e) { return; }
    const SEL = '.dr-modal, .cbl-modal';
    let raf = 0;
    function place() {
      raf = 0;
      const ms = document.querySelectorAll(SEL); if (!ms.length) return;
      let T = 0, B = window.innerHeight;
      try {
        const bar = parseFloat(P.getComputedStyle(P.document.documentElement).getPropertyValue('--topbar-cond-h')) || parseFloat(P.getComputedStyle(P.document.body).getPropertyValue('--topbar-cond-h')) || 0;
        const r = fe.getBoundingClientRect();
        T = Math.max(0, bar - r.top); B = Math.min(window.innerHeight, P.innerHeight - r.top);
      } catch (e) { return; }
      if (B - T < 200) return;   // the frame is not on screen: leave the windows alone
      const H = B - T, phone = window.innerWidth <= 760;
      ms.forEach(m => {
        m.style.top = T + 'px'; m.style.bottom = 'auto'; m.style.height = H + 'px';
        if (m.classList.contains('cbl-modal')) m.style.paddingTop = '16px';
        const bx = m.querySelector('.dr-box'); if (bx) bx.style.maxHeight = Math.max(240, phone ? H * 0.92 : H - 32) + 'px';
      });
    }
    const soon = () => { if (!raf) raf = requestAnimationFrame(place); };
    new MutationObserver(ms => { if (document.querySelector(SEL)) { place(); } }).observe(document.body, { childList: true, subtree: true });
    try { P.addEventListener('scroll', soon, { passive: true }); P.addEventListener('resize', soon); } catch (e) {}
    addEventListener('resize', soon);
  })();
})();
