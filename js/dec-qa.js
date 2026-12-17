/* December smoothing blast: Quality assurance tab and the two enquiry sections of Results (Kate, 11 Dec 2026: "lagay mo sya as new tab sa mini side bar navi, as quality assurance. to monitor chats").
   Reads dec_qa_results and dec_qa_list (migrations/dec_chat_qa.sql, applied 11 Dec 2026). The Read new chats now button (Level 5) calls the dec-chat-qa function (deployed 11 Dec 2026). Until the reader is switched on,
   every section says what it is waiting for and "Show an example" draws four SAMPLE chats with made-up names so the layout can be reviewed. Nothing here is a ranking of people: quality is by salon, for coaching.
   Levels 3 and 5 (the database checks it). The phone number shows in the chat lists and windows, Levels 3 and 5 only (Kate, 14 Dec 2026). Shared helpers come from the page: esc, N, rsSec, rvOn, rvToggle, toast, S, render.
   It also gives the page decSheet(): a table with Google Sheets heading menus (js/sheet-table.js), drawn by decTablesInit() after every render. */
(function () {
  'use strict';
  var CHK = ['Replied within the answer window', 'Said what is included', 'Right price for her hair length', 'Offered a consultation and a time', 'Asked for the booking'];
  var SRC = { blast: 'Replied to the blast', page: 'Smoothing page', instagram: 'Instagram', call: 'Call', walkin: 'Walk-in' };
  var SALN = { SAA: 'Saadiyat', KCA: 'Khalifa City A', MC: 'Motor City', AQ: 'Al Quoz' };
  var Q = { cfg: null, list: null, err: '', loading: false, timer: null, f: 'all', how: 'all', ex: false, win: null, busy: false, runMsg: '', runErr: '' };

  function client() { return window.TRSAuth && window.TRSAuth.client ? window.TRSAuth.client() : null; }
  async function rpc(name, args) { var c = client(); if (!c) throw new Error('Not signed in'); var r = await c.rpc(name, args || {}); if (r.error) throw new Error(r.error.message); return r.data; }
  function redraw() { if (typeof window.render === 'function') window.render(true); }
  function pc(a, b) { return b ? Math.round(a * 100 / b) : 0; }
  function mm(m) { if (m == null) return 'no reply yet'; var h = Math.floor(m / 60), r = m % 60; return h ? h + ' h' + (r ? ' ' + r + ' min' : '') : m + ' min'; }
  function dstamp(ts) { try { return new Date(ts).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/ (am|pm)$/i, function (m) { return m.toLowerCase(); }); } catch (e) { return ''; } }
  function ddate(ts) { try { return new Date(ts).toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: 'short', year: 'numeric' }); } catch (e) { return ''; } }

  /* ---------- the Sheets table (same TRSheet the November Results use) ---------- */
  var TBL = {};
  // cols: [{ l, n (numeric), v(row) raw, d(row) text for the values list, h(row) html }], tot: [html per column] or null
  window.decSheet = function (id, cols, rows, tot) {
    TBL[id] = { cols: cols, rows: rows, tot: tot };
    return '<div class="nvb-rs-tw2"><table id="' + id + '"></table></div>';
  };
  window.decTablesInit = function () {
    if (!window.TRSheet) return;
    Object.keys(TBL).forEach(function (id) {
      var el = document.getElementById(id); if (!el) { delete TBL[id]; return; }
      var c = TBL[id], old = window.TRSheet.get ? window.TRSheet.get(id) : null;
      var cols = c.cols.map(function (x, i) {
        return { k: 'c' + i, l: x.l, t: x.n ? 'num' : 'txt',
          raw: function (r) { var v = x.v(r); return x.n ? (v == null || isNaN(Number(v)) ? -1e12 : Number(v)) : String(v == null ? '' : v); },
          disp: function (r) { var v = x.d ? x.d(r) : x.v(r); return String(v == null ? '' : v); },
          cell: function (r) { return x.h ? x.h(r) : esc(String(x.v(r) == null ? '' : x.v(r))); } };
      });
      var T = window.TRSheet.table({ id: id, el: '#' + id, rows: function () { return c.rows; }, cols: cols,
        total: c.tot ? function () { var o = {}; c.tot.forEach(function (h, i) { o['c' + i] = h; }); return o; } : undefined });
      if (old && old.f) { T.f = old.f; T.sort = old.sort; }
      T.draw();
    });
  };
  function exportCsv(id) {
    var c = TBL[id]; if (!c) return;
    var q = function (s) { return '"' + String(s).replace(/<[^>]+>/g, '').replace(/"/g, '""') + '"'; };
    var T = window.TRSheet && window.TRSheet.get ? window.TRSheet.get(id) : null, rows = T && T.rows ? T.rows() : c.rows;
    var txt = [c.cols.map(function (x) { return q(x.l); }).join(',')].concat(rows.map(function (r) { return c.cols.map(function (x) { return q(x.d ? x.d(r) : x.v(r)); }).join(','); })).join('\r\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv' })); a.download = 'december-smoothing-' + id + '.csv'; document.body.appendChild(a); a.click(); a.remove();
    window.toast('Saved ' + rows.length + ' rows, with the filters you set.');
  }
  window.decXb = function (id) { return xb(id); };
  function xb(id) { return '<div class="nvb-rs-xb"><button type="button" class="nvb-btn" data-qa="xlsx:' + id + '">XLSX</button><button type="button" class="nvb-btn" data-qa="csv:' + id + '">CSV</button></div>'; }

  /* ---------- the sample: four chats, made-up names, nothing real ---------- */
  var T0 = Date.UTC(2026, 11, 11, 6, 0) / 1000;
  var EX = [
    { id: -1, n: 'Layla Hassan', salon: 'SAA', src: 'blast', fr: 5, ht: 26, score: 5, q: [true, true, true, true, true], booked: true, booked_any: true, topic: 'smoothing', waiting: false, open_now: false,
      outcome: 'Booked a long keratin for 15 Dec, 3 pm', note: 'Quick, clear price, a time offered and the booking asked for. A good chat to show the team.',
      msgs: [['c', 0, 'Hi, how much is the smoothing please? I have long hair.'], ['s', 5, 'Hi Layla! For long hair the Keratin Frizz-Free is AED 1,120 after the 20% off, valid until 24 December. Would you like a consultation first so the stylist can confirm your length?'], ['c', 8, 'Yes please, do you have something Tuesday afternoon?'], ['s', 11, 'We have 3 pm at Mamsha al Saadiyat. Shall I book it for you?'], ['c', 12, 'Yes please']] },
    { id: -2, n: 'Noor Al Mansoori', salon: 'MC', src: 'blast', fr: 190, ht: 208, score: 1, q: [false, true, false, false, false], booked: false, booked_any: false, topic: 'smoothing', waiting: false, open_now: false,
      outcome: 'Not booked. Chat closed with no next step', note: 'She is an existing client, so the 20% off applies. Nobody offered a consultation or asked for a booking. Worth a follow-up today.',
      msgs: [['c', 0, 'Hello, I saw the smoothing offer. Price for long hair?'], ['s', 190, 'Hi Noor, Keratin Frizz-Free for long hair is AED 1,400.'], ['c', 208, 'Ok thanks, I will think about it']] },
    { id: -3, n: 'Maya Dsouza', salon: 'KCA', src: 'blast', fr: null, ht: null, score: null, q: null, booked: false, booked_any: false, topic: 'smoothing', waiting: true, open_now: true,
      outcome: 'Waiting for us', note: '', msgs: [['c', 0, 'Hi do you do keratin treatments? How long does it take?']] },
    { id: -4, n: 'Dana Fernandes', salon: 'AQ', src: 'blast', fr: 6, ht: 11, score: 5, q: [true, true, true, true, true], booked: true, booked_any: true, topic: 'smoothing', waiting: false, open_now: false,
      outcome: 'Booked a medium keratin for 16 Dec, 11 am', note: 'A new client was quoted the full price, offered a consultation and booked within 11 minutes.',
      msgs: [['c', 0, 'Hi, I have never been to you before. How much is Keratin Supreme Straightening for medium hair?'], ['s', 6, 'Welcome Dana! For medium hair it is AED 1,285. The stylist will confirm the length at a free consultation first. Which day suits you?'], ['c', 9, 'Wednesday morning'], ['s', 10, 'We have 11 am at Al Quoz. Shall I book it?'], ['c', 11, 'Yes']] }
    ,{ id: -6, n: 'Sara Joseph', salon: 'MC', src: 'blast', fr: 7, ht: 12, score: 4, q: [true, true, false, true, true], booked: false, booked_any: true, topic: 'blowdry', waiting: false, open_now: false,
      outcome: 'Booked a blow-dry for 18 Dec, 5 pm', note: 'Quick answer and the booking was asked for. Smoothing could have been mentioned once.',
      msgs: [['c', 0, 'Hi, do you have a blow-dry on Thursday evening? I have a party.'], ['s', 7, 'Hi Sara! We have 5 pm at Motor City. Shall I book it for you?'], ['c', 10, 'Yes please']] }
    ,{ id: -5, n: 'Rhea Santos', salon: 'KCA', src: 'blast', fr: 1, ht: 2, score: null, q: null, booked: false, booked_any: false, topic: 'stop', waiting: false, open_now: false, removal: true,
      outcome: 'Asked to be removed from the lists', note: '',
      msgs: [['c', 0, 'Hi. I have left the country. Please remove my number from your lists. Thank you'], ['s', 1, 'We will arrange to have your number removed from our contact list. Thank you for letting us know.']] }
  ].map(function (c, i) {
    c.opened_at = new Date((T0 + i * 3600) * 1000).toISOString();
    c.phone = '+971 50 000 000' + i;   // made-up sample number
    c.callback = c.id === -3; c.callback_due_at = new Date((T0 + i * 3600 + 3600) * 1000).toISOString();
    c.msgs = c.msgs.map(function (m) { return { w: m[0], ts: T0 + i * 3600 + m[1] * 60, t: m[2] }; });
    return c;
  });

  /* ---------- loading ---------- */
  async function load() {
    if (Q.loading) return;
    Q.loading = true;
    try { Q.cfg = await rpc('dec_qa_results'); Q.list = await rpc('dec_qa_list', { p_status: 'all' }); Q.err = ''; }
    catch (e) { Q.err = String(e.message || e); }
    Q.loading = false; redraw();
    if (Q.timer) clearTimeout(Q.timer);
    Q.timer = setTimeout(function () { if (document.getElementById('decQa') || document.getElementById('decRs')) load(); }, 60000);
  }
  function need() { if (!Q.cfg && !Q.loading && !Q.err) load(); }
  function rows() { return Q.ex ? EX : (Q.list || []); }
  function live() { return Q.ex || !!(Q.cfg && Q.list); }
  // The page's Results tab asks for these: who wrote back, from the chats themselves (more exact than the WhatsApp status check).
  window.decQaData = function () { need(); return Q.cfg && Q.list ? { chats: Q.list.length, read: Number(Q.cfg.contacts_read || 0), of: Number(Q.cfg.contacts_total || 0), enabled: !!Q.cfg.enabled } : null; };
  function whyWait() {
    if (Q.err) return /does not exist|Could not find|schema cache|dec_qa/i.test(Q.err) ? 'Needs migrations/dec_chat_qa.sql applied. Not applied yet.' : 'Did not load: ' + Q.err;
    if (!Q.cfg) return 'Reading…';
    if (!Q.cfg.enabled) return 'The chat reader is switched off. Nothing is read until Kate turns it on.';
    if (!Number(Q.cfg.contacts_read)) return 'The reader is on and has not read a chat yet. Press Read new chats now.';
    return '';
  }
  function noneYet() {   // the reader has read something but no chat is saved: say what is true, not that nobody wrote back
    var rd = Number((Q.cfg && Q.cfg.contacts_read) || 0), of = Number((Q.cfg && Q.cfg.contacts_total) || 0);
    if (of && rd >= of) return 'The reader has looked at all ' + N(of) + ' clients and none wrote back.';
    return 'The reader has looked at ' + N(rd) + (of ? ' of ' + N(of) : '') + ' clients and has not saved a chat yet. Press Read new chats now on the Quality assurance tab.';
  }
  function coverage() {
    if (Q.ex || !Q.cfg) return '';
    var rd = Number(Q.cfg.contacts_read || 0), of = Number(Q.cfg.contacts_total || 0), last = Q.cfg.last_run_at ? dstamp(Q.cfg.last_run_at) : 'not yet';
    return '<p class="nvb-small enq-last">Read <b>' + N(rd) + ' of ' + N(of) + '</b> clients who were sent the message. Last read ' + esc(last) + ' Dubai time. It reads by itself every 4 minutes from 10:00 to 21:59.' + (rd < of ? ' The figures below grow each time it catches up.' : '') + '</p>';
  }
  function cvm(c) { var r = rating(c); return r ? r : null; }
  function rating(c) { return c.score == null ? null : c.score >= 4 ? ['Good', 'ok'] : c.score === 3 ? ['Okay', 'warn'] : ['Needs work', 'bad']; }
  function stT(c) { return c.removal ? ['Asked to be removed', 'bad'] : c.booked ? ['Booked', 'ok'] : c.waiting ? ['Waiting for us', 'bad'] : ['Answered, not booked', 'warn']; }
  function tel(p) { var d = String(p || '').replace(/[^\d+]/g, ''); return d ? (d.charAt(0) === '+' ? d : '+' + d) : ''; }
  function telH(c) { var t = tel(c.phone); return t ? '<a class="enq-tel" href="tel:' + esc(t) + '">' + esc(t) + '</a>' : ''; }
  function status(c) { return c.removal ? 'Asked to be removed' : c.booked ? 'Booked' : c.waiting ? 'Waiting for us' : 'Answered, not booked'; }

  /* ---------- clickable figures: a window with the chats behind the number ---------- */
  function spec(title, pred) {
    return { title: 'December smoothing: ' + title, sub: Q.ex ? 'Sample chats, made-up names and numbers.' : 'Read from the chats just now. Names and phone numbers, Levels 3 and 5 only.', views: [{ id: 'chats', label: 'Chats', load: async function () {
      var list = rows().filter(pred);
      return { cols: [{ k: 'n', l: 'Client', cb: 'ph' }, { k: 'ph', l: 'Phone' }, { k: 's', l: 'Messaged from' }, { k: 'st', l: 'Status' }, { k: 'cb', l: 'Call back' }, { k: 'r', l: 'Rated' }, { k: 'fr', l: 'First reply' }, { k: 'ht', l: 'Handling time' }, { k: 'o', l: 'Outcome' }],
        rows: list.map(function (c) { var r = rating(c); return { n: c.n || '', ph: tel(c.phone), s: SALN[c.salon] || c.salon || '', st: status(c), cb: c.callback ? 'Call back now' : '', r: r ? r[0] : 'Not rated yet', fr: mm(c.fr), ht: c.ht == null ? 'Still open' : mm(c.ht), o: c.outcome || '' }; }),
        empty: 'No chat here right now.', note: 'Each row is one chat. Open it from Chats to watch.' };
    } }] };
  }
  function qn(v, title, pred) { var t = N(v); return (window.TRSD && Number(v) > 0) ? window.TRSD.num(t, spec(title, pred)) : t; }
  function cell(l, v, note) { return '<div><small>' + esc(l) + '</small><b>' + v + '</b><span class="cbl-live">' + note + '</span></div>'; }
  function wait(l, why) { return '<div class="wait"><small>' + esc(l) + '</small><b>Not readable yet</b><span class="cbl-live">' + esc(why) + '</span></div>'; }
  function bar(label, a, tot, cls, tip, v) {
    return '<div class="nvb-rs-bar nvb-hrow" tabindex="0" data-tip="' + esc(tip) + '"><span>' + esc(label) + '</span><div class="nvb-rs-track" role="img" aria-label="' + esc(tip) + '"><i class="' + cls + '" style="width:' + (tot ? Math.round(a * 1000 / tot) / 10 : 0) + '%"></i></div><span>' + v + '</span></div>';
  }
  function waitSec(title, lead) { return rsSec(title, lead, '<div class="nvb-rs-nums">' + wait('Not readable yet', whyWait() || 'No chat yet.') + '</div>'); }
  // Read new chats now (Kate, 11 Dec 2026): Level 5 only, the dec-chat-qa function checks it again. It reads up to 60 clients who were sent the message, oldest first, and rates nothing that is not yet a day quiet.
  function readBtn() {
    if (Q.ex || !Q.cfg || !Q.cfg.enabled) return '';
    var note = Q.busy ? 'Reading the chats. This can take a minute.' : Q.runErr ? Q.runErr : Q.runMsg ? Q.runMsg : 'Reads the next 60 clients who were sent the message. Press again to read more.';
    return '<div class="nvb-qa-ex"><button type="button" class="nvb-btn"' + (Q.busy ? ' disabled' : '') + ' data-qa="read">' + (Q.busy ? 'Reading…' : 'Read new chats now') + '</button><span class="nvb-small" role="status">' + esc(note) + '</span></div>';
  }
  async function readNow() {
    if (Q.busy) return;
    Q.busy = true; Q.runMsg = ''; Q.runErr = ''; redraw();
    try {
      var c = client(); if (!c) throw new Error('Not signed in');
      var r = await c.functions.invoke('dec-chat-qa', { body: { max: 60 } });
      if (r.error) {
        var why = r.error.message || 'The reader did not answer';
        try { var j = r.error.context && await r.error.context.json(); if (j && j.error) why = j.error; } catch (_) { /* keep the message */ }
        throw new Error(why);
      }
      var d = r.data || {};
      if (d.off) Q.runMsg = 'The reader is switched off.';
      else Q.runMsg = 'Looked at ' + N(d.looked || 0) + ' clients: ' + N(d.chats || 0) + ' wrote back' + (d.rated ? ', ' + N(d.rated) + ' rated' : '') + (d.errors ? ', ' + N(d.errors) + ' could not be read' + (d.error_sample ? ' (' + d.error_sample + ')' : '') : '') + '. Press again to read more.';
    } catch (e) { Q.runErr = /Level 5/i.test(String(e.message || e)) ? 'Only Level 5 can press this.' : 'Did not work: ' + (e.message || e); }
    Q.busy = false;
    await load();
  }
  function exBtn() { return '<div class="nvb-qa-ex"><button type="button" class="nvb-btn" data-qa="ex">' + (Q.ex ? 'Hide the example' : 'Show an example') + '</button><span class="nvb-small">' + (Q.ex ? 'Four sample chats with made-up names. Not real.' : 'Draws four sample chats so you can see the layout.') + '</span></div>'; }

  /* ---------- sections ---------- */
  function sec1() {
    var L = rows(), a = Q.cfg ? Number(Q.cfg.answer_mins || 15) : 15;
    if (!Q.ex && !L.length) return waitSec('1. How the chats are going', 'Are the chats good, and are we quick enough? Waiting chats are the first thing to clear.');
    var rated = L.filter(function (c) { return c.score != null; }), good = rated.filter(function (c) { return c.score >= 4; }), okay = rated.filter(function (c) { return c.score === 3; }), bad = rated.filter(function (c) { return c.score <= 2; });
    var fr = L.filter(function (c) { return c.fr != null; }).map(function (c) { return c.fr; }).sort(function (x, y) { return x - y; });
    var avg = fr.length ? Math.round(fr.reduce(function (x, y) { return x + y; }, 0) / fr.length) : null, mid = fr.length ? fr[Math.floor((fr.length - 1) / 2)] : null;
    var within = L.filter(function (c) { return c.fr != null && c.fr <= a; }), cl = L.filter(function (c) { return c.ht != null && !c.open_now; });
    var hav = cl.length ? Math.round(cl.reduce(function (x, c) { return x + c.ht; }, 0) / cl.length) : null;
    var rm = L.filter(function (c) { return c.removal; }), wt = L.filter(function (c) { return c.waiting; }), bk = L.filter(function (c) { return c.booked; }), open = L.filter(function (c) { return c.open_now; }), cbk = L.filter(function (c) { return c.callback; });
    var avgS = rated.length ? (rated.reduce(function (x, c) { return x + c.score; }, 0) / rated.length).toFixed(1) : null;
    var tiles = '<div class="nvb-rs-nums">' +
      cell('Chats', qn(L.length, 'All chats', function () { return true; }), 'who wrote back. ' + N(open.length) + ' still open') +
      cell('Rated good', qn(good.length, 'Rated good', function (c) { return c.score >= 4; }), pc(good.length, rated.length) + '% of the ' + N(rated.length) + ' rated') +
      (avgS ? cell('Average score', avgS + ' of 5', 'the five checks, averaged') : wait('Average score', 'No chat has closed and been read yet.')) +
      cell('Booked after the chat', qn(bk.length, 'Booked after the chat', function (c) { return c.booked; }), pc(bk.length, L.length) + '% of chats. A smoothing booked from today on') +
      (avg != null ? cell('Average first reply', mm(avg), 'typical chat ' + mm(mid) + '. A few slow ones pull it up') : wait('Average first reply', 'Nobody has been answered yet.')) +
      cell('Replied in ' + a + ' minutes', qn(within.length, 'Replied in ' + a + ' minutes', function (c) { return c.fr != null && c.fr <= a; }), pc(within.length, fr.length) + '% of answered chats. The limit is a placeholder until Kate sets it') +
      (hav != null ? cell('Average handling time', mm(hav), 'first message until the chat goes quiet') : wait('Average handling time', 'No chat has closed yet.')) +
      '<div' + (rm.length ? ' class="bad"' : '') + '><small>Asked to be removed</small><b>' + qn(rm.length, 'Asked to be removed', function (c) { return c.removal; }) + '</b><span class="cbl-live">' + (rm.length ? 'put them on the opt-out list before the next blast' : 'nobody has asked') + '</span></div>' +
      '<div' + (cbk.length ? ' class="bad"' : '') + '><small>Call back now</small><b>' + qn(cbk.length, 'Call back now', function (c) { return c.callback; }) + '</b><span class="cbl-live">' + (cbk.length ? 'no person answered in 1 hour' : 'nobody is overdue') + '</span></div>' +
      '<div' + (wt.length ? ' class="bad"' : '') + '><small>Waiting for us now</small><b>' + qn(wt.length, 'Waiting for us now', function (c) { return c.waiting; }) + '</b><span class="cbl-live">' + (wt.length ? 'her message is the last one in the chat' : 'nobody is waiting') + '</span></div></div>';
    var split = rvOn('q1') === 'table'
      ? '<h4 class="nvb-h4">How the rated chats split</h4>' + decSheet('qa-split', [{ l: 'Rating', v: function (r) { return r.r; } }, { l: 'Chats', n: 1, v: function (r) { return r.n; }, h: function (r) { return qn(r.n, 'Rated ' + r.r.toLowerCase(), r.f); } }, { l: 'Of rated chats', n: 1, v: function (r) { return r.p; }, h: function (r) { return r.p + '%'; }, d: function (r) { return r.p + '%'; } }],
        [['Good', good, function (c) { return c.score >= 4; }], ['Okay', okay, function (c) { return c.score === 3; }], ['Needs work', bad, function (c) { return c.score != null && c.score <= 2; }]].map(function (x) { return { r: x[0], n: x[1].length, p: pc(x[1].length, rated.length), f: x[2] }; }), null) + xb('qa-split')
      : '<h4 class="nvb-h4">How the rated chats split</h4><div class="nvb-rs-bars">' + [['Good', good, 'd'], ['Okay', okay, 'w'], ['Needs work', bad, 'x']].map(function (x) {
          return bar(x[0], x[1].length, rated.length, x[2], x[0] + ': ' + x[1].length + ' of ' + rated.length + ' rated chats (' + pc(x[1].length, rated.length) + '%).', N(x[1].length) + ' · ' + pc(x[1].length, rated.length) + '%'); }).join('') + '</div>';
    return rsSec('1. How the chats are going', 'Are the chats good, and are we quick enough? Waiting chats are the first thing to clear.', tiles + split,
      (Q.ex ? 'Example, four sample chats.' : 'Read from the chats, counts only on screen.') + ' First reply and handling time come from the message times, on the clock. Rating is Claude reading the closed chat. Good is 4 or 5 checks, okay 3, needs work 0 to 2.', rvToggle('q1'));
  }
  function sec2() {
    var rated = rows().filter(function (c) { return c.q; });
    if (!rated.length) return waitSec('2. The five checks', 'Which part of a good chat do we miss most often?');
    var rowsC = CHK.map(function (l, i) { var n = rated.filter(function (c) { return c.q[i]; }).length; return { i: i, l: l, n: n, of: rated.length, p: pc(n, rated.length) }; });
    var inner = rvOn('q2') === 'table'
      ? decSheet('qa-checks', [{ l: 'Check', v: function (r) { return r.l; } }, { l: 'Passed', n: 1, v: function (r) { return r.n; }, h: function (r) { return qn(r.n, r.l + ', passed', function (c) { return c.q && c.q[r.i]; }); } }, { l: 'Rated chats', n: 1, v: function (r) { return r.of; } }, { l: 'Passed %', n: 1, v: function (r) { return r.p; }, h: function (r) { return r.p + '%'; }, d: function (r) { return r.p + '%'; } }], rowsC, null) + xb('qa-checks')
      : '<div class="nvb-rs-bars">' + rowsC.map(function (r) { return bar(r.l, r.n, r.of, 'd', r.l + ': passed in ' + r.n + ' of ' + r.of + ' rated chats (' + r.p + '%).', qn(r.n, r.l + ', passed', function (c) { return c.q && c.q[r.i]; }) + ' · ' + r.p + '%'); }).join('') + '</div>';
    return rsSec('2. The five checks', 'Which part of a good chat do we miss most often?', inner, 'Each closed chat is checked against the same five things. The lowest bar is the one to coach.', rvToggle('q2'));
  }
  function bySalon() {
    var by = {}; rows().forEach(function (c) { var k = c.salon || '?'; (by[k] = by[k] || []).push(c); });
    return ['SAA', 'KCA', 'MC', 'AQ'].filter(function (k) { return by[k]; }).map(function (k) {
      var L = by[k], r = L.filter(function (c) { return c.score != null; }), f = L.filter(function (c) { return c.fr != null; });
      return { k: k, name: SALN[k], n: L.length, rated: r.length, sc: r.length ? r.reduce(function (x, c) { return x + c.score; }, 0) / r.length : null, fr: f.length ? Math.round(f.reduce(function (x, c) { return x + c.fr; }, 0) / f.length) : null, wait: L.filter(function (c) { return c.waiting; }).length, bk: L.filter(function (c) { return c.booked; }).length };
    });
  }
  function sec3() {
    var S3 = bySalon();
    if (!S3.length) return waitSec('3. By salon', 'Which salon can learn from which? By salon only, never by person.');
    var inner = rvOn('q3') === 'table'
      ? decSheet('qa-salon', [{ l: 'Salon', v: function (r) { return r.name; } }, { l: 'Chats', n: 1, v: function (r) { return r.n; }, h: function (r) { return qn(r.n, r.name + ', chats', function (c) { return c.salon === r.k; }); } }, { l: 'Rated', n: 1, v: function (r) { return r.rated; } }, { l: 'Average score', n: 1, v: function (r) { return r.sc; }, h: function (r) { return r.sc == null ? 'none yet' : r.sc.toFixed(1) + ' of 5'; }, d: function (r) { return r.sc == null ? '' : r.sc.toFixed(1); } }, { l: 'Average first reply', n: 1, v: function (r) { return r.fr; }, h: function (r) { return r.fr == null ? 'none yet' : mm(r.fr); }, d: function (r) { return mm(r.fr); } }, { l: 'Waiting', n: 1, v: function (r) { return r.wait; } }, { l: 'Booked', n: 1, v: function (r) { return r.bk; } }], S3, null) + xb('qa-salon')
      : '<div class="nvb-rs-bars">' + S3.map(function (r) { return bar(r.name, r.sc || 0, 5, 'd', r.name + ': ' + r.n + ' chats, ' + (r.sc == null ? 'none rated yet' : 'average ' + r.sc.toFixed(1) + ' of 5') + ', first reply ' + mm(r.fr) + '.', (r.sc == null ? 'none rated' : r.sc.toFixed(1) + ' of 5') + ' · ' + (r.fr == null ? 'no reply yet' : mm(r.fr))); }).join('') + '</div>';
    return rsSec('3. By salon', 'Which salon can learn from which? By salon only, never by person.', inner, 'The bar is the average score out of 5. A slow salon is a reason to ask why before judging the chats.', rvToggle('q3'));
  }
  var FILT = [['all', 'All'], ['cb', 'Call back'], ['waiting', 'Waiting for us'], ['nb', 'Answered, not booked'], ['bk', 'Booked'], ['rm', 'Asked to be removed']];
  function inX(c, k) { return k === 'all' || (k === 'cb' && c.callback) || (k === 'waiting' && c.waiting) || (k === 'bk' && c.booked) || (k === 'rm' && c.removal) || (k === 'nb' && !c.waiting && !c.booked && !c.removal && !c.callback); }
  function inF(c) { return inX(c, Q.f); }
  function chip(c) { var r = rating(c); return r ? '<span class="cbl-chip ' + r[1] + '">Rated ' + r[0].toLowerCase() + '</span>' : '<span class="cbl-chip">Not rated yet</span>'; }
  function rmChip(c) { return c.removal ? '<span class="cbl-chip bad">Asked to be removed</span>' : ''; }
  function cbChip(c) { return c.callback ? '<span class="cbl-chip bad">Call back now</span>' : ''; }
  function cbNote(c) { return c.callback ? '<p class="enq-note enq-cb"><b>Call back now.</b> No person has answered her last message, only the automatic reply. It was due by ' + esc(dstamp(c.callback_due_at)) + '. ' + (c.cb_told ? 'The call centre was told on WhatsApp at ' + esc(dstamp(c.cb_told)) + '.' : 'The call centre rings or messages her.') + '</p>' : ''; }
  function card(c) {
    var st = stT(c);
    var qv = c.q ? '<div class="enq-q" role="list" aria-label="Chat quality, ' + c.score + ' of 5">' + c.q.map(function (v, k) { return '<span role="listitem" class="' + (v ? 'ok' : 'no') + '">' + (v ? '✓ ' : '✕ ') + esc(CHK[k]) + '</span>'; }).join('') + '</div>' : '<p class="enq-note"><b>Not scored yet.</b> Claude reads a chat once it has been quiet for ' + (Q.cfg ? Number(Q.cfg.quiet_hours || 24) : 24) + ' hours.</p>';
    return '<article class="cbl-card enq-chat"><div class="enq-ch"><span class="enq-av" aria-hidden="true">' + esc((c.n || '?').split(' ').map(function (w) { return w[0]; }).join('')) + '</span><div class="enq-who"><b>' + esc(c.n || 'Client') + '</b></div><div class="enq-chips"><span class="cbl-chip ' + st[1] + '">' + st[0] + '</span><span class="cbl-chip">' + (c.open_now ? 'Open' : 'Closed') + '</span>' + cbChip(c) + chip(c) + rmChip(c) + '</div></div>' +
      '<div class="enq-meta"><span>' + esc(SALN[c.salon] || c.salon || '') + '</span>' + (telH(c) ? '<span>' + telH(c) + '</span>' : '') + '<span>' + esc(SRC[c.src] || c.src) + '</span>' + (c.fr != null ? '<span>First reply in ' + mm(c.fr) + '</span>' : '') + (c.ht != null && !c.open_now ? '<span>Handled in ' + mm(c.ht) + '</span>' : '') + '</div>' + cbNote(c) +
      '<p class="enq-out"><b>' + esc(c.outcome || (c.removal ? 'Asked to be removed from the lists' : c.waiting ? 'Waiting for us' : '')) + '</b></p>' + qv + '<div class="nvb-sbtns"><button type="button" class="nvb-btn" data-qa="chat:' + c.id + '">Open the chat</button></div></article>';
  }
  function sec4() {
    var all = rows();
    if (!all.length) return waitSec('4. Chats to watch', 'Which chats need us now, and which were handled well?');
    var list = all.filter(inF);
    var seg = '<div class="enq-seg" role="group" aria-label="Show chats">' + FILT.map(function (x) { var n = all.filter(function (c) { return inX(c, x[0]); }).length; return '<button type="button" data-qa="f:' + x[0] + '" aria-pressed="' + (Q.f === x[0]) + '">' + esc(x[1]) + ' <b>' + n + '</b></button>'; }).join('') + '</div>';
    var body = rvOn('q4') === 'table'
      ? decSheet('qa-chats', [{ l: 'Client', v: function (r) { return r.n; }, h: function (r) { return '<button type="button" class="dn fig" data-qa="chat:' + r.id + '">' + esc(r.n || 'Client') + '</button>'; } }, { l: 'Phone', v: function (r) { return tel(r.phone); }, h: function (r) { return telH(r); } }, { l: 'Salon', v: function (r) { return SALN[r.salon] || r.salon; } }, { l: 'Call back', v: function (r) { return r.callback ? 'Call back now' : ''; } }, { l: 'Source', v: function (r) { return SRC[r.src] || r.src; } }, { l: 'Status', v: function (r) { return status(r); } }, { l: 'Rated', v: function (r) { var x = rating(r); return x ? x[0] : 'Not rated yet'; } }, { l: 'Score', n: 1, v: function (r) { return r.score; }, h: function (r) { return r.score == null ? 'Not rated' : r.score + ' of 5'; }, d: function (r) { return r.score == null ? 'Not rated' : r.score + ' of 5'; } }, { l: 'First reply', n: 1, v: function (r) { return r.fr == null ? 99999 : r.fr; }, h: function (r) { return mm(r.fr); }, d: function (r) { return mm(r.fr); } }, { l: 'Handling time', n: 1, v: function (r) { return r.ht == null ? 99999 : r.ht; }, h: function (r) { return r.ht == null ? 'Still open' : mm(r.ht); }, d: function (r) { return r.ht == null ? 'Still open' : mm(r.ht); } }, { l: 'Outcome', v: function (r) { return r.outcome || ''; } }], list, null) + xb('qa-chats')
      : '<div class="enq-chats">' + (list.length ? list.slice(0, 10).map(card).join('') : '<p class="nvb-small">No chat in this group.</p>') + '</div>' + (list.length > 10 ? '<p class="nvb-small">Showing the newest 10 of ' + N(list.length) + '. Switch to Table to see every chat.</p>' : '');
    return rsSec('4. Chats to watch', 'Which chats need us now, and which were handled well? Open a chat to read it in a window.', seg + body,
      'Call back means her last message has had no answer from a person for 1 hour, only the automatic reply. It clears when a person replies or she books. Chat quality is read by Claude from the closed chat, for coaching, never a ranking of people. Names and phone numbers show to Levels 3 and 5.', rvToggle('q4'));
  }
  var HOW = { all: ['Every chat', 'Every client who wrote back after the message is a chat, and every chat is read once it has been quiet for 24 hours. Nothing is picked at random.', 'A chat that gets a new message is read again.'], good: ['Good', '4 or 5 of the five checks passed. The chat is one to copy.', 'Claude reads the closed chat. A person can overrule the rating.'], okay: ['Okay', '3 of the five checks passed. Fine, with one thing to tighten.', 'Look at which check was missed on the chat.'], bad: ['Needs work', '0 to 2 of the five checks passed. Usually the price or the next step is missing.', 'A coaching chat with the coordinator, not a ranking.'], first: ['First reply', 'Minutes from her first message to our first answer from a person. The typical figure is the middle chat, so a few slow chats do not hide how it normally goes.', 'An automatic reply to a button tap does not count as an answer.'], handle: ['Handling time', 'Minutes from her first message to the last message of the chat.', 'A long chat is not a bad chat. Read it with the rating.'] };
  function sec5() {
    var ks = ['all', 'good', 'okay', 'bad', 'first', 'handle'], h = HOW[Q.how] || HOW.all;
    return rsSec('5. How a chat is rated', 'What counts as good, and where does the time come from?', '<div class="enq-seg" role="group" aria-label="Pick one">' + ks.map(function (k) { return '<button type="button" data-qa="how:' + k + '" aria-pressed="' + (Q.how === k) + '">' + esc(HOW[k][0]) + '</button>'; }).join('') + '</div><div class="enq-how"><b>' + esc(h[0]) + '</b><p>' + esc(h[1]) + '</p><p class="nvb-small">' + esc(h[2]) + '</p></div>');
  }
  window.decQaHtml = function () {
    need();
    var head = '<div class="cbl-head"><div><div class="cbl-eyebrow">December blasts · Smoothing · Quality assurance</div><h2>How the chats are going</h2></div></div>';
    var chips = '<div class="nvb-rs-chips"><span class="cbl-chip">' + (Q.ex ? 'Example, sample chats' : Q.cfg ? (Q.cfg.enabled ? 'Reader on' : 'Reader off') : 'Reading…') + '</span><span class="cbl-chip">Every chat, no sample</span><span class="cbl-chip">By salon, never by person</span></div>';
    var w = (!Q.ex && !rows().length) ? '<p class="nvb-small nvb-rs-intro"><b>Waiting:</b> ' + esc(whyWait() || noneYet()) + '</p>' : '';
    return '<div class="nvb-rs" id="decQa">' + head + chips + '<p class="nvb-rs-intro"><b>Every chat is read when it closes. Nothing is picked at random.</b> Claude rates each one good, okay or needs work. It is for coaching the team, never a ranking of people. Tap a figure with a dotted underline to see the chats behind it.</p>' + coverage() + w + readBtn() + exBtn() + sec1() + sec2() + sec3() + sec4() + sec5() + '</div>';
  };

  /* ---------- the two enquiry sections, after the nine of Results (the standard allows extra sections after 9, unnumbered) ---------- */
  var TOPS = [['blowdry', 'Blow-dry'], ['colour', 'Colour'], ['price', 'Price list'], ['booking', 'Change a booking'], ['other', 'Other']];
  function isStop(c) { return !!c.removal || c.topic === 'stop'; }
  function isSm(c) { return !isStop(c) && c.topic === 'smoothing'; }
  function isOt(c) { return !isStop(c) && !!c.topic && c.topic !== 'smoothing'; }
  function isNr(c) { return !isStop(c) && !c.topic; }
  function bookedOf(c) { return isSm(c) ? !!c.booked : !!c.booked_any; }
  window.decEnquiryHtml = function () {
    need();
    var L = rows(), idw = function (id, h) { return '<div id="' + id + '">' + h + '</div>'; };
    if (!L.length) return idw('nvr-e', rsSec('Every enquiry', 'Who wrote to us, and what did they want?', '<div class="nvb-rs-nums">' + wait('Enquiries', whyWait() || noneYet()) + '</div>', 'Replies to the blast are counted from the chats. Enquiries from the smoothing page, Instagram, calls and walk-ins need a source tag in respond.io, which is not set up yet.')) +
      idw('nvr-d', rsSec('Enquiries by day', 'How many asked each day, and how many booked?', '<div class="nvb-rs-nums">' + wait('Enquiries by day', whyWait() || noneYet()) + '</div>'));
    var SM = L.filter(isSm), OT = L.filter(isOt), ST = L.filter(isStop), NR = L.filter(isNr);
    var ans = function (c) { return c.fr != null; };
    var tiles = '<div class="nvb-rs-nums nvb-rs-g3">' + cell('Wrote back', qn(L.length, 'Wrote back', function () { return true; }), 'everyone who answered the blast') +
      cell('About smoothing', qn(SM.length, 'Asked about smoothing', isSm), pc(SM.length, L.length) + '% of them') +
      cell('About something else', qn(OT.length, 'Asked about something else', isOt), pc(OT.length, L.length) + '% of them') + '</div>';
    var rest = (ST.length || NR.length) ? '<p class="nvb-small">' + (ST.length ? 'Asked to stop: ' + qn(ST.length, 'Asked to be taken off the lists', isStop) + '. They are not enquiries. ' : '') + (NR.length ? 'Topic not read yet: ' + qn(NR.length, 'Topic not read yet', isNr) + '. The reader fills it in on its next run.' : '') + '</p>' : '';
    var smSteps = [['Wrote back', SM.length, isSm], ['We answered', SM.filter(ans).length, function (c) { return isSm(c) && ans(c); }], ['Booked a smoothing', SM.filter(function (c) { return c.booked; }).length, function (c) { return isSm(c) && c.booked; }]];
    var otSteps = [['Wrote back', OT.length, isOt], ['We answered', OT.filter(ans).length, function (c) { return isOt(c) && ans(c); }], ['Booked something', OT.filter(function (c) { return c.booked_any; }).length, function (c) { return isOt(c) && c.booked_any; }]];
    var tpSteps = TOPS.map(function (t) { var f = function (c) { return !isStop(c) && c.topic === t[0]; }; return [t[1], L.filter(f).length, f]; });
    var barsOf = function (steps, tot) { return '<div class="nvb-rs-bars">' + steps.map(function (x) { return bar(x[0], x[1], tot, 'd', x[0] + ': ' + x[1] + ' of ' + tot + ' (' + pc(x[1], tot) + '%).', qn(x[1], x[0], x[2]) + ' &middot; ' + pc(x[1], tot) + '%'); }).join('') + '</div>'; };
    var table = function () {
      var rs = [];
      [['Asked about smoothing', smSteps, SM.length], ['Asked about something else', otSteps, OT.length], ['What they asked about', tpSteps, OT.length]].forEach(function (g) { g[1].forEach(function (x) { rs.push({ g: g[0], s: x[0], n: x[1], p: pc(x[1], g[2]), f: x[2] }); }); });
      return decSheet('en-fun', [{ l: 'Group', v: function (r) { return r.g; } }, { l: 'Step', v: function (r) { return r.s; } }, { l: 'Clients', n: 1, v: function (r) { return r.n; }, h: function (r) { return qn(r.n, r.g + ': ' + r.s, r.f); } }, { l: 'Of the group', n: 1, v: function (r) { return r.p; }, h: function (r) { return r.p + '%'; }, d: function (r) { return r.p + '%'; } }], rs, null) + xb('en-fun');
    };
    var body = rvOn('en') === 'table' ? tiles + rest + table() : tiles + rest +
      '<h4 class="nvb-h4">Asked about smoothing</h4>' + barsOf(smSteps, SM.length) +
      '<h4 class="nvb-h4">Asked about something else</h4>' + barsOf(otSteps, OT.length) +
      '<h4 class="nvb-h4">What they asked about</h4>' + barsOf(tpSteps, OT.length);
    var tagsNote = Q.cfg && Q.cfg.tags_set ? '' : ' Enquiries from the smoothing page, Instagram, calls and walk-ins are not in these numbers yet: they need a source tag in respond.io.';
    var day = {}; L.forEach(function (c) { var d = new Date(c.opened_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' }); (day[d] = day[d] || []).push(c); });
    var dr = Object.keys(day).sort().map(function (d) { var x = day[d], B = x.filter(function (c) { return bookedOf(c); }); return { d: d, a: x.length, sm: x.filter(isSm).length, ot: x.filter(isOt).length, r: x.filter(ans).length, b: B.length, f: x }; });
    var inD = function (r, w) { return function (c) { return r.f.indexOf(c) > -1 && (!w || w(c)); }; };
    return idw('nvr-e', rsSec('Every enquiry', 'Who wrote to us, and what did they want? Walk-ins and calls only count once someone tags them.', body, 'A chat counts once. If she mentioned smoothing at all, it goes under smoothing. The topic is read from what she wrote.' + tagsNote, rvToggle('en'))) +
      idw('nvr-d', rsSec('Enquiries by day', 'How many asked each day, and how many booked? This is what goes to Mette and Belle each morning.',
        decSheet('en-day', [{ l: 'Day her chat started', v: function (r) { return r.d; }, h: function (r) { return esc(ddate(r.d + 'T12:00:00+04:00')); } },
          { l: 'Wrote back', n: 1, v: function (r) { return r.a; }, h: function (r) { return qn(r.a, r.d + ', wrote back', inD(r)); } },
          { l: 'Smoothing', n: 1, v: function (r) { return r.sm; }, h: function (r) { return qn(r.sm, r.d + ', asked about smoothing', inD(r, isSm)); } },
          { l: 'Something else', n: 1, v: function (r) { return r.ot; }, h: function (r) { return qn(r.ot, r.d + ', asked about something else', inD(r, isOt)); } },
          { l: 'We answered', n: 1, v: function (r) { return r.r; }, h: function (r) { return qn(r.r, r.d + ', we answered', inD(r, ans)); } },
          { l: 'Booked', n: 1, v: function (r) { return r.b; }, h: function (r) { return qn(r.b, r.d + ', booked', inD(r, bookedOf)); } },
          { l: 'Booked per 100 asked', n: 1, v: function (r) { return pc(r.b, r.a); } }], dr, null) + xb('en-day'),
        'A client counts on the day she first wrote after the message. Booked is a smoothing for smoothing chats and any service for the rest, read from the daily bookings snapshot, so today\'s show tomorrow morning.'));
  };

  /* ---------- the chat window ---------- */
  async function openChat(id) {
    var c = rows().filter(function (x) { return x.id === id; })[0]; if (!c) return;
    var box = document.getElementById('modalBox'); box.innerHTML = '<p class="nvb-small">Opening the chat…</p>'; document.getElementById('modal').classList.add('on');
    try { if (!Q.ex) { var d = await rpc('dec_qa_chat', { p_id: id }); if (d) { c = Object.assign({}, c, d); } } } catch (e) { box.innerHTML = '<p class="nvb-small">The chat did not open: ' + esc(String(e.message || e)) + '</p>'; return; }
    var st = stT(c), r = rating(c);
    var bub = (c.msgs || []).map(function (x) { return '<div class="enq-b ' + (x.w === 'c' ? 'cl' : 'us') + '"><span>' + esc(x.t) + '</span><small>' + (x.w === 'c' ? 'Client' : x.auto ? 'Us, automatic' : 'Us') + ' · ' + esc(dstamp(x.ts * 1000)) + '</small></div>'; }).join('');
    var qv = c.q ? '<div class="enq-q" role="list">' + c.q.map(function (v, k) { return '<span role="listitem" class="' + (v ? 'ok' : 'no') + '">' + (v ? '✓ ' : '✕ ') + esc(CHK[k]) + '</span>'; }).join('') + '</div><p class="enq-note"><b>' + c.score + ' of 5.</b> ' + esc(c.note || '') + '</p>' : (c.removal ? '<p class="enq-note"><b>Not scored.</b> She asked to be taken off our lists. Add her to the opt-out list before the next blast.</p>' : '<p class="enq-note"><b>Not scored yet.</b> Claude reads a chat once it has been quiet for a day.</p>');
    box.innerHTML = '<div class="enq-win"><div class="enq-wh"><span class="enq-av" aria-hidden="true">' + esc((c.n || '?').split(' ').map(function (w) { return w[0]; }).join('')) + '</span><div class="enq-who"><b>' + esc(c.n || 'Client') + '</b>' + (Q.ex ? '<small>sample client</small>' : '') + '</div><button type="button" class="hrb-btn" data-a="close">Close</button></div>' +
      '<div class="enq-chips"><span class="cbl-chip ' + st[1] + '">' + st[0] + '</span><span class="cbl-chip">' + (c.open_now ? 'Open' : 'Closed') + '</span>' + cbChip(c) + chip(c) + rmChip(c) + '</div>' +
      '<div class="enq-meta"><span>' + esc(SALN[c.salon] || c.salon || '') + '</span>' + (telH(c) ? '<span>' + telH(c) + '</span>' : '') + '<span>' + esc(SRC[c.src] || c.src) + '</span>' + (c.fr != null ? '<span>First reply in ' + mm(c.fr) + '</span>' : '') + (c.ht != null && !c.open_now ? '<span>Handled in ' + mm(c.ht) + '</span>' : '') + '</div>' + cbNote(c) +
      '<p class="enq-out"><b>' + esc(c.outcome || '') + '</b></p>' + qv + '<h4 class="enq-wt">The chat</h4><div class="enq-thread">' + bub + '</div></div>';
    var b = box.querySelector('[data-a=close]'); if (b) b.focus();
  }

  /* ---------- clicks ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-qa]'); if (!b) return;
    var p = b.getAttribute('data-qa').split(':'), k = p[0], v = p.slice(1).join(':');
    if (k === 'ex') { Q.ex = !Q.ex; redraw(); }
    else if (k === 'read') { readNow(); }
    else if (k === 'f') { Q.f = v; redraw(); }
    else if (k === 'how') { Q.how = v; redraw(); }
    else if (k === 'chat') { openChat(Number(v)); }
    else if (k === 'csv') { exportCsv(v); }
    else if (k === 'xlsx') { exportCsv(v); window.toast('The page saves a CSV for now. The XLSX button is added with the page-level export.'); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { var m = document.getElementById('modal'); if (m) m.classList.remove('on'); } });
})();
