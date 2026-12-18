/* Hair Rhythm Blasts, "Blast 1" (Kate, 30 Nov 2026), a dashboard page in Tools (?view=hairrhythm): the junior campaign's nine always-on WhatsApp messages, laid out like the
   November 2026 Blasts page (js/nov-blasts.js) and drawn from its markup and css (nov-blasts.css, campaign-blasts.css, plus css/hair-rhythm-blasts.css for the few parts that are
   its own). The mockup it follows is docs/mockups/hair-rhythm-blasts.html in the cowork repo.
   Phase 1: the messages exactly as the client reads them, Coach Emma's Approve and comments, and Kate's Before sending list. Reads and writes only through hr_blast_*
   (migrations/hair_rhythm_blasts.sql), which check the level again (old Levels 3 and 5 edit, a person opened for Campaign Blasts reads). All the words and the 20 Nov 2026 counts live
   in the database (hr_blast_items), none here. The counts are a stored snapshot laid over by the live recount.
   Phase 2 (Kate, 10 Dec 2026): the send switch on Weekly send, hr_send_* (migrations/hair_rhythm_send.sql) and the edge function hr-send-worker. Off and dry run by default; until that
   migration is applied hr_send_info fails, SND stays null and the page reads Sending is off, as before. Needs only sb (the Supabase client), TRS_LEVEL, TRS_EXTRA and whyWall. */
(function () {
  function main() { return document.getElementById('hrBlastsContent'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function N(n) { return Number(n || 0).toLocaleString('en-GB'); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  var BR = { SAA: 'Saadiyat', KCA: 'Khalifa City A', MC: 'Motor City', AQ: 'Al Quoz' };
  function fat(iso) { try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)); } catch (e) { return iso; } }
  var CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
  var ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';
  var MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var PILL_KEY = 'hrb-pills-v1', pills = { cal: true, bl: true };
  try { var ps0 = JSON.parse(localStorage.getItem(PILL_KEY) || '{}'); if (ps0.cal === false) pills.cal = false; if (ps0.bl === false) pills.bl = false; } catch (e) {}
  function savePills() { try { localStorage.setItem(PILL_KEY, JSON.stringify(pills)); } catch (e) {} }

  var D = null, tab = 'messages', view = 'blasts', cur = '', cal = { y: 2026, m: 11 }, sim = {}, fl = {}, flowScroll = '', opened = {}, more = '', draft = {}, errMsg = '', sideOpen = false, bound = false, firstOpen = true, wantBlast = '', wantTab = '', hold = 0, C = null, hasCounts = false, counting = false, countNote = '';
  var TABS = ['messages', 'weekly', 'staff', 'before'];
  async function rpc(name, args) { var r = await sb.rpc(name, args || {}); if (r.error) throw new Error(r.error.message); return r.data; }
  function canEdit() { return !D || D.editor !== false; }
  function notFound() { var el = main(); if (el) el.innerHTML = '<p class="slv-muted">This page isn’t open to your account yet. Ask Kate to open it for you.</p>'; }
  function syncUrl() { try { if (typeof trSyncUrl === 'function' && typeof CURRENT_VIEW !== 'undefined' && CURRENT_VIEW === 'hairrhythm') trSyncUrl(null); } catch (e) { /* fine without it */ } }
  window.hrbUrlParts = function () {
    var p = [];
    if (tab && tab !== 'messages') p.push('tab=' + encodeURIComponent(tab));
    var first = D && msgs()[0], b = D ? cur : wantBlast;
    if (view === 'results') p.push('blast=RESULTS'); else if (b && (!first || b !== first.id)) p.push('blast=' + encodeURIComponent(b));
    if (tab === 'weekly') { var fw = wkWeeks().filter(function (x) { return !x.skip; })[0], ws0 = wkSel || wantWeek; if (ws0 && (!fw || ws0 !== fw.wk)) p.push('week=' + encodeURIComponent(ws0)); if (plan === 'two') p.push('plan=two'); }
    return p;
  };

  /* ---------- the data ---------- */
  function item(id) { return D.items.filter(function (i) { return i.id === id; })[0]; }
  function msgs() { return D ? D.items.filter(function (i) { return i.id !== 'meta' && i.id !== 'pre' && i.id !== 'staff'; }) : []; }
  function staff() { var s = D && item('staff'); return (s && s.data) || null; }
  function meta() { var m = item('meta'); return (m && m.data) || {}; }
  function pre() { var p = item('pre'); return (p && p.data) || {}; }
  function tp(id) { return item(id) || msgs()[0]; }
  function rcls(k) { return k === 'ok' || k === 'changes' ? k : ''; }
  function lab(k) { return k === 'ok' ? 'Approved' : k === 'changes' ? 'Needs changes' : 'Waiting for review'; }
  function total() { return msgs().reduce(function (a, i) { return a + (i.data.n || 0); }, 0); }
  function groups() { return meta().groups || []; }
  function grpName(g) { var r = groups().filter(function (x) { return x[0] === g; })[0]; return r ? r[1] : g; }
  function approved() { return msgs().filter(function (i) { return i.review === 'ok'; }).length; }
  function isDone(id) { return (D.checks || []).some(function (c) { return c.id === id; }); }
  function tasks() { return pre().tasks || []; }
  function openTasks() { return tasks().filter(function (t) { return !isDone(t.id); }); }
  function msgText(i) { return String(i.data.txt || '').replace(/\{1\}/g, 'Layla').replace(/\. /g, '.\n\n'); }
  function tclock(add, suffix) { var tot = 11 * 60 + 30 + (add || 0), h = Math.floor(tot / 60) % 24, m = tot % 60; return ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + (suffix ? ' ' + (h >= 12 ? 'pm' : 'am') : ''); }

  /* ---------- the clients behind a number (Kate, 2 Dec 2026: every figure with a value opens its rows, same as Database Blasts) ----------
     hr_blast_clients (migrations/hair_rhythm_recount.sql) lists them from the live recount, names, salon, last visit and spend only, never a phone number. args: {} everyone who gets a message,
     { p_blast } one message, { p_reason } one Left out reason (or 'all' for every left-out client, 'due' for everyone due), as the Left out rows carry them in meta.excl [label, n, key]. */
  function whyName(k) { var r = (meta().excl || []).filter(function (x) { return x[2] === k; })[0]; return r ? r[0] : k; }
  function drillSpec(title, args) {
    return {
      title: title, cur: 'AED', sub: 'Who is in this count right now, from our sales records.'+ ' Phone numbers and emails show to Level 5 only.',
      views: [{ id: 'clients', label: 'Clients', load: async function () {
        var r = await rpc('hr_blast_clients', args || {});
        var names = {}; msgs().forEach(function (b) { names[b.id] = b.data.short || b.data.title; });
        var why = args && (args.p_reason === 'all' || args.p_reason === 'due');
        var rows = (r.rows || []).map(function (x) { return { c: x.c, b: BR[x.b] || x.b, bc: x.b, k: names[x.k] || '', w: x.r ? whyName(x.r) : 'Gets a message', lv: x.lv, s: x.s }; });
        var cols = [{ k: 'c', l: 'Client', cb: 'ph' }, { k: 'b', l: 'Salon' }];
        if (!(args && (args.p_blast || args.p_reason))) cols.push({ k: 'k', l: 'Message' });   // a left-out client has no message
        if (why) cols.push({ k: 'w', l: 'What happens' });
        cols.push({ k: 'lv', l: 'Last visit', t: 'date' }, { k: 's', l: 'Spent this year', t: 'aed' });
        return { cols: cols, client: { k: 'c', b: 'bc' }, rows: rows, empty: 'Nobody is in this group right now.', note: r.total > rows.length ? 'Showing the first ' + N(rows.length) + ' of ' + N(r.total) + '.' : '' };
      } }]
    };
  }
  function num(n, title, args) { var t = N(n); return (typeof TRSD !== 'undefined' && n > 0 && canEdit()) ? TRSD.num(t, drillSpec(title, args)) : t; }

  /* ---------- small parts ---------- */
  function pillBtn(key, title, sub, open, on) {
    return '<button type="button" class="nvb-pill' + (open ? ' open' : '') + (on ? ' on' : '') + '" data-hrb="pill:' + key + '" aria-expanded="' + (open ? 'true' : 'false') + '" title="' + (open ? 'Hide ' : 'Show ') + esc(title) + '"><span class="pt">' + esc(title) + '</span>' + (sub ? '<span class="ps' + (/^\d/.test(sub) ? ' num' : '') + '">' + esc(sub) + '</span>' : '') + CHEV + '</button>';
  }
  function rsSec(title, lead, inner, note) { var nm = /^(\d)\. /.exec(title); return '<div class="cbl-card nvb-rs-sec"' + (nm ? ' id="nvr-' + nm[1] + '"' : '') + '><h3>' + esc(title) + '</h3>' + (lead ? '<p class="nvb-rs-lead">' + esc(lead) + '</p>' : '') + inner + (note ? '<p class="nvb-small nvb-rs-note">' + note + '</p>' : '') + '</div>'; }
  function fold(id, head, small, inner) { return '<details class="nvb-fold" data-fold="' + id + '"' + (opened[id] ? ' open' : '') + '><summary><span>' + head + (small ? ' <small>' + small + '</small>' : '') + '</span></summary><div class="in">' + inner + '</div></details>'; }

  /* ---------- the page head ---------- */
  function headHtml() {
    var m = meta(), t = total();
    /* Kate, 4 Dec 2026: the Why wall (Why this page, Why now, If we do nothing) shows on the Messages tab only; Weekly send, Before sending and Staff notification start with their own work. */
    return '<header class="nvb-head"><div class="eyebrow">Tools · 2026</div><h1>The Hair Rhythm (Junior Campaign)</h1>' +
      '<div class="nvb-chipsrow"><span class="chip warn">Draft, nothing sent</span><span class="chip">First send 7 Dec 2026, ends by 15 Feb 2027</span><span class="chip">UAE salons</span></div>' +
      (tab === 'messages' && typeof whyWall === 'function' ? whyWall([
        ['Why this page', 'This is Blast 1, the Hair Rhythm: nine messages that go out every Monday from 7 Dec 2026 and end by 15 Feb 2027, so it has no single send day. This is where they are checked, approved, sent and read.'],
        ['Why now', 'The nine messages are approved in Meta and ' + N(t) + ' clients were due on ' + esc(m.counted || 'the last count') + '. Nothing goes out until sending is switched on.'],
        ['If we do nothing', 'Colour clients drift past day 28 with no reminder, and the junior team stays quiet between her visits.']],
        'Read the nine messages, then switch sending on from the main number.') : '') +
      (errMsg ? '<p class="nvb-err">' + esc(errMsg) + '</p>' : '') +
      '<p class="nvb-small nvb-lines"><b>' + num(t, 'Everyone who gets a message', {}) + '</b> messages in ' + msgs().length + ' messages, one per client, first send proposed ' + esc(m.first_send || 'to be set') + '. At most <b>AED ' + N(Math.round(t * (m.rate || 0.21))) + '</b>: a message that is not delivered is not charged.</p>' +
      '<div class="nvb-small nvb-counted hr-refresh"><span>Clients counted ' + esc(m.counted || '') + (C && C.at ? ' at ' + esc(ftime(C.at)) : '') + ', Dubai time, from our sales records.' + (hasCounts ? '' : ' A live count comes with sending.') + '</span>' +
      (hasCounts && canEdit() ? '<button type="button" class="hr-refbtn" data-hrb="recount"' + (counting ? ' disabled aria-busy="true"' : '') + '>' + (counting ? 'Counting, about a minute' : 'Refresh counts') + '</button>' : '') +
      (countNote ? '<span class="hr-refnote" role="status">' + esc(countNote) + '</span>' : '') + '</div></header>';
  }
  function nextHtml() {
    var unrev = msgs().filter(function (i) { return i.review === 'none'; }).length, ot = openTasks()[0], h;
    if (unrev > 0) h = { t: 'Read ' + (unrev === 1 ? 'the last message' : 'the ' + unrev + ' messages') + ' and approve ' + (unrev === 1 ? 'it' : 'each one') + '.', o: 'Coach Emma', by: '', btn: 'Open the messages', go: 'messages' };
    else if (ot) h = { t: ot.t + '.', o: ot.owner, by: ot.due, btn: 'Open the list', go: 'before' };
    else h = { t: 'Everything on the list is done.', o: 'Kate', by: '', btn: 'Open the messages', go: 'messages' };
    return '<div class="nvb-card nvb-next"><div><span class="eyebrow">Next action</span><h2>' + esc(h.t) + '</h2><div class="meta"><span>Owner <b>' + esc(h.o) + '</b></span>' + (h.by ? '<span>By <b>' + esc(h.by) + '</b></span>' : '') + '</div></div><div class="go"><button type="button" class="nvb-btn pri" data-hrb="goto:' + esc(h.go) + '">' + esc(h.btn) + '</button></div></div>';
  }
  function railHtml(chips) {
    var res = view === 'results' && tab === 'messages';
    return '<aside class="lg-side' + (chips ? ' nvb-chips' : '') + '"><nav class="side-nav" data-tabs="1" id="hrbRail" aria-label="On this page"><div class="side-k">On this page</div>' +
      '<a href="?view=hairrhythm&blast=RESULTS" data-hrb="view:results" class="' + (res ? 'on' : '') + '">Results</a>' + (res ? '<div class="side-sub" id="hrbSubs"></div>' : '') +
      '<a href="?view=hairrhythm" data-hrb="view:blasts" class="' + (res || tab === 'staff' || tab === 'weekly' ? '' : 'on') + '">Blast pages</a>' + (res || tab === 'staff' || tab === 'weekly' ? '' : '<div class="side-sub" id="hrbSubs"></div>') +
      '<a href="?view=hairrhythm&tab=weekly" data-hrb="tab:weekly" class="' + (tab === 'weekly' ? 'on' : '') + '">Weekly send</a>' + (tab === 'weekly' ? '<div class="side-sub" id="hrbSubs"></div>' : '') +
      (staff() ? '<a href="?view=hairrhythm&tab=staff" data-hrb="tab:staff" class="' + (tab === 'staff' ? 'on' : '') + '">Staff notification</a>' : '') + '</nav></aside>';
  }
  function tabsHtml() {
    /* Staff notification is not a top tab (Kate, 4 Dec 2026): it is the pill in the left column and the link in On this page. */
    var t = [['messages', 'Messages', 'Everyone', 0], ['weekly', 'Weekly send', 'Every Monday', 0], ['before', 'Before sending', 'Kate', openTasks().length]];
    return '<div class="nvb-tabs" role="tablist">' + t.map(function (x) {
      return '<button type="button" role="tab" class="' + (tab === x[0] ? 'on' : '') + '" data-hrb="tab:' + x[0] + '" aria-selected="' + (tab === x[0]) + '"><b>' + x[1] + '</b><span>' + x[2] + '</span>' + (x[3] ? '<i class="dot" aria-label="' + x[3] + ' open">' + x[3] + '</i>' : '') + '</button>';
    }).join('') + '</div>';
  }

  /* ---------- left column: the calendar, Blast 1, Results ---------- */
  function calCard() {
    var y = cal.y, mo = cal.m, off = (new Date(y, mo, 1).getDay() + 6) % 7, n = new Date(y, mo + 1, 0).getDate(), fs = meta().first_iso || '2026-12-07', h = '<div class="cbl-cal cbl-card"><div class="cbl-cal-h"><button type="button" data-hrb="cal:prev" aria-label="Previous month">‹</button><b>' + MN[mo] + ' ' + y + '</b><button type="button" data-hrb="cal:next" aria-label="Next month">›</button></div><div class="cbl-cal-g">';
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach(function (d) { h += '<span class="dn' + (d === 'Mon' ? ' m' : '') + '">' + d.slice(0, 2) + '</span>'; });
    for (var i = 0; i < off; i++) h += '<span></span>';
    var today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
    for (var d = 1; d <= n; d++) {
      var iso = y + '-' + String(mo + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0'), first = iso === fs;
      h += '<button type="button" class="cbl-d' + (first ? ' has' : '') + (iso === today ? ' today' : '') + (first && view === 'blasts' ? ' sel' : '') + '" ' + (first ? 'data-hrb="msg:' + esc((msgs()[0] || {}).id) + '" aria-label="' + d + ' ' + MN[mo] + ' ' + y + ', first send, planned"' : 'tabindex="-1" disabled') + '>' + d + (first ? '<i><b class="plan"></b></i>' : '') + '</button>';
    }
    return h + '</div><div class="cbl-leg"><span><b class="plan"></b>Planned</span></div><p class="cbl-hint">Pick a day with a dot to open its blast. Blast 1 runs all year, so only the first send is marked.</p></div>';
  }
  function sideColHtml() {
    var ms = msgs(), rev = ms.filter(function (i) { return i.review === 'ok' || i.review === 'changes'; }).length, o = pills.bl, oc = pills.cal;
    var calP = '<div class="nvb-pwrap">' + pillBtn('cal', 'Calendar', MN[cal.m] + ' ' + cal.y, oc, false) + (oc ? calCard() : '') + '</div>';
    var list = '<div class="cbl-tabs cbl-card">' + (o ? '<p class="cbl-hint nvb-mh"><b>' + num(total(), 'Everyone who gets a message', {}) + ' clients listed.</b> AED 0 spent so far.<br><b>' + rev + ' of ' + ms.length + '</b> reviewed</p><p class="cbl-hint"><a href="?view=hairrhythm&blast=RESULTS" data-hrb="view:results">Open the whole picture</a></p>' : '') + '<div>' + ms.map(function (i) {
      var d = i.data;
      return '<div class="cbl-tab' + (cur === i.id && view === 'blasts' ? ' on' : '') + '"><a href="?view=hairrhythm&blast=' + esc(i.id) + '" data-hrb="msg:' + esc(i.id) + '" style="padding-left:12px"><span>' + esc(d.short) + '</span><small>' + num(d.n, d.short || d.title, { p_blast: i.id }) + ' clients, ' + esc(String(d.whens || '').toLowerCase()) + '</small></a><span class="cbl-dot ' + rcls(i.review) + '" title="' + lab(i.review) + '"></span></div>';
    }).join('') + '</div>' + (o ? '<p class="cbl-hint">One message per client. A client sits in one group only, the first she fits. Colour clients get up to three messages, 28, 56 and 84 days after colour day, and only while she has not booked since.</p>' : '') + '</div>';
    var bl = '<div class="nvb-pwrap">' + pillBtn('bl', 'Blast 1', N(total()) + ' clients listed', o, view === 'blasts' && !o) + (o ? list : '') + '</div>';
    var rs = '<div class="nvb-pwrap"><button type="button" class="nvb-pill go' + (view === 'results' ? ' on' : '') + '" data-hrb="view:results" title="Open the results of Blast 1"><span class="pt">Results</span><span class="ps num">0% sent</span>' + ARROW + '</button></div>';
    var st = staff() ? '<div class="nvb-pwrap"><button type="button" class="nvb-pill go' + (tab === 'staff' ? ' on' : '') + '" data-hrb="tab:staff" title="The two WhatsApp messages the team gets about this campaign"><span class="pt">Staff notification</span><span class="ps">2 messages</span>' + ARROW + '</button></div>' : '';
    return '<aside class="cbl-side' + (sideOpen ? ' open' : '') + '" id="hrbSide"><button type="button" class="cbl-side-toggle" data-hrb="side" aria-expanded="' + (sideOpen ? 'true' : 'false') + '"><span>Calendar and messages</span><span>+</span></button><div class="cbl-side-body">' + calP + bl + rs + st + '</div></aside>';
  }

  /* ---------- one message page ---------- */
  /* The buttons and what follows a tap (Kate, 1 Dec 2026): every button on the blast is tappable. A tap answers its own topic (colour, treatment, blow-dry, smoothing or Help me out),
     then offers one WhatsApp list with six rows, and each row answers on its own (a link, or a hand-over to her salon or the call centre). Same tap-through as the November blasts.
     The words, links and which button leads where live in the database (hr_blast_items meta.menu), none here. Nothing is built in respond.io yet. */
  function say(t) { return String(t || '').replace(/\{\{?1\}?\}/g, 'Layla').replace(/\. /g, '.\n\n').replace(/: /g, ':\n'); }
  function linkify(s) { return esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>'); }
  function repBub(t, min) { return '<div class="cbl-bub cbl-rep"><div class="cbl-body">' + linkify(say(t)) + '</div><div class="cbl-time">' + tclock(min, true) + '</div></div>'; }
  function menuRow(k) { var r = (meta().menu || {}).rows || []; return r.filter(function (x) { return x.k === k; })[0]; }
  function listHtml(M, min, first) {
    return repBub(first && M.intro1 ? M.intro1 : M.intro, min) + '<div class="hr-list"><div class="hr-list-h"><span aria-hidden="true">☰</span>' + esc(M.open || 'Choose') + '</div>' +
      (M.rows || []).map(function (r) { return '<button type="button" class="hr-row" data-hrb="frow:' + esc(r.k) + '">' + esc(r.l) + '</button>'; }).join('') + '</div>';
  }
  function flowHtml(i) {
    var M = meta().menu, st = fl[i.id] || {}, q = i.data.qr || [], h = '';
    h += q.map(function (x) { return st.tap == null ? '<button type="button" class="cbl-fb" data-hrb="ftap:' + esc(x) + '">' + esc(x) + '</button>' : '<div class="cbl-fb ' + (st.tap === x ? 'tapped' : 'dim') + '">' + esc(x) + '</div>'; }).join('');
    if (st.tap == null || !M) return h;
    h += '<div class="cbl-out">' + esc(st.tap) + '<span>' + tclock(3, true) + '</span></div>';
    var seq = [M.map && M.map[st.tap]].concat(st.picks || []), call = false;
    for (var s = 0; s < seq.length && !call; s++) {
      var r = menuRow(seq[s]); if (!r) continue;
      if (s > 0) h += '<div class="cbl-out">' + esc(r.l) + '<span>' + tclock(3 + s * 2, true) + '</span></div>';
      h += repBub(r.t, 4 + s * 2);
      if (r.call) { h += '<div class="cbl-notify">' + esc(r.call) + ' notified in respond.io</div>'; call = true; }
    }
    if (!call) h += listHtml(M, 5 + seq.length * 2, seq.length === 1 && !menuRow(seq[0]));   // the Plans button goes straight to the menu, with its own opening question
    return h + '<button type="button" class="cbl-restart" data-hrb="freset">Start again</button>';
  }
  function phoneHtml(i) {
    var d = i.data, btns = flowHtml(i);
    var s = sim[i.id] ? '<div class="cbl-after"><b>She types her own words</b><span>for example</span></div><div class="cbl-out">Yes please, what times do you have this week?<span>' + tclock(5, true) + '</span></div><div class="cbl-notify">Call centre notified in respond.io</div><p class="nvb-small nvb-simnote">She wrote instead of tapping, so it goes to the call centre, who answer in the salon’s own warm words.</p>' : '';
    return '<div class="cbl-lane"><div class="cbl-phone-wrap"><div class="cbl-phone"><div class="cbl-screen">' +
      '<div class="cbl-status"><span>' + tclock(2) + '</span><span class="ic">5G <span class="cbl-batt"></span></span></div>' +
      '<div class="cbl-chat-head"><span class="cbl-back">‹</span><span class="cbl-av"></span><span class="cbl-who">Tara Rose Salons UAE<small>Business account</small></span><span class="cbl-dots">⋮</span></div>' +
      '<div class="cbl-thread" data-key="' + esc(i.id) + '"><span class="cbl-day">Today</span><div class="cbl-bub">' + (d.img ? '<img class="cbl-hdr" src="' + esc(d.img) + '" alt="' + esc(d.photo || 'Header photo') + '">' : '') +
      '<div class="cbl-body">' + esc(msgText(i)) + '</div><div class="cbl-ftr">' + esc(meta().foot || '') + '</div><div class="cbl-time">' + tclock(0, true) + '</div></div>' + btns + s + '</div>' +
      '<div class="cbl-compose"><span class="cbl-input">Message</span><span class="cbl-mic"></span></div></div></div></div></div>';
  }
  function leftHtml() {
    var ex = meta().excl || [], out = ex.reduce(function (a, x) { return a + x[1]; }, 0);
    return '<div class="nvb-left"><span class="nvb-lefth"><b>Left out: ' + num(out, 'Everyone left out, and why', { p_reason: 'all' }) + '</b> of the ' + num(meta().due, 'Everyone due, in or out', { p_reason: 'due' }) + ' due, across all nine messages</span>' +
      ex.map(function (x) { return '<div class="nvb-lf"><span>' + esc(x[0]) + '</span><b>' + (x[2] ? num(x[1], x[0], { p_reason: x[2] }) : N(x[1])) + '</b></div>'; }).join('') +
      '<span class="nvb-small">Counted ' + esc(meta().counted || '') + ', Dubai time.</span></div>';
  }
  function tplHtml(i) {
    var d = i.data, m = meta();
    return '<div class="nvb-tplbox nvb-tplnb"><small>Template in respond.io</small><div class="nvb-tp"><code>' + esc(d.tpl || ('tr_hair_rhythm_' + i.id)) + '</code><span class="nvb-tps ' + (d.tpl_st ? 'submitted' : 'approved') + '">' + esc(d.tpl_st || 'Approved by Meta') + '</span></div>' +
      '<p class="nvb-small">' + esc(m.tpl_note || '') + '</p></div>' +
      '<div class="nvb-kvs"><div><small>Category and language</small><span>Marketing, English (UK)</span></div><div><small>Variables</small><span>{{1}} first name</span></div><div><small>Header image</small><span>Yes, the photo shown above</span></div><div><small>Footer</small><span>' + esc(m.foot || '') + '</span></div><div><small>Buttons</small><span>' + esc((d.qr || []).join(', ')) + '</span></div></div>';
  }
  function flowSteps(i) {
    var d = i.data, m = meta(), btn = m.btn || [], M = m.menu || {}, rows = M.rows || [], steps = [['Template goes out', 'The message and these buttons: ' + (d.qr || []).join(', ') + '.', '']];
    (d.qr || []).forEach(function (q) { var b = btn.filter(function (x) { return x[0] === q; })[0]; steps.push(['She taps ' + q, '', b ? b[1] : '']); });
    if (rows.length) steps.push(['Then she sees the menu', 'One WhatsApp list with ' + rows.length + ' rows. She can open as many as she likes, and each one answers on its own.', rows.map(function (r) { return r.l; }).join(' · ')]);
    steps.push(['She types a message instead', 'It goes to the call centre team.', '']);
    steps.push(['She types STOP', 'She is marked as opted out and left out of every later send.', '']);
    var ol = '<ol class="nvb-flowsteps">' + steps.map(function (s) { return '<li><b>' + esc(s[0]) + '</b>' + (s[1] ? '<span>' + esc(s[1]) + '</span>' : '') + (s[2] ? '<div class="nvb-say">' + esc(s[2]) + '</div>' : '') + '</li>'; }).join('') + '</ol>';
    if (!rows.length) return ol;
    return ol + '<h4 class="nvb-h4 hr-mh">The menu, row by row</h4><div class="hr-menu">' + rows.map(function (r) {
      return '<div class="hr-mrow"><b>' + esc(r.l) + '</b><span>' + esc(r.call ? 'Hands over to ' + String(r.call).toLowerCase() + '.' : 'Sends the link, then the menu again.') + '</span><div class="hr-say">' + linkify(String(r.t).replace(/\{\{?1\}?\}/g, 'Layla')) + '</div></div>';
    }).join('') + '</div><p class="nvb-small">Try it on the phone above: tap a button, then a row.</p>';
  }
  function sendCard() {
    if (!SND) return '<div class="cbl-card nvb-sbar"><div class="nvb-sbar-top"><h3>Sending from the site</h3><span class="chip">Sending is off</span></div>' +
      '<p class="nvb-small">Sending is not set up yet. For now the messages are read, approved and checked here, and nothing goes out. ' + esc(meta().send_note || '') + '</p></div>';
    var st = sndState(), g = SND.gate || {}, d = g.sent || 0, f = g.failed || 0, so = g.stop || 0;
    return '<div class="cbl-card nvb-sbar"><div class="nvb-sbar-top"><h3>Sending from the site</h3><span class="chip ' + st[0] + '">' + esc(st[1]) + '</span></div>' +
      '<p class="nvb-small">Messages are not sent one by one. Every Monday everyone due goes out together, from <a href="?view=hairrhythm&tab=weekly" data-hrb="tab:weekly">Weekly send</a>. The switch is there, in part 3.</p>' +
      '<p class="nvb-small nvb-gate">The gate pauses everything if STOP replies pass ' + SND.stop_pct + '% or failed messages pass ' + SND.fail_pct + '% of what has been sent. It starts judging once ' + SND.gate_min + ' have gone. So far:</p>' +
      '<div class="nvb-gs"><span><b>' + N(d) + '</b>sent</span><span><b>' + N(f) + '</b>failed<small>' + pctOf(f, d) + '</small></span><span><b>' + N(so) + '</b>STOP<small>' + pctOf(so, d) + '</small></span></div></div>';
  }
  function reviewHtml(i) {
    var rv = i.review || 'none', cm = i.comments || [], ed = canEdit();
    var thread = cm.length ? cm.map(function (c) { return '<div class="cbl-cm"><div class="cbl-cm-h"><b>' + esc(c.by) + '</b><span>' + esc(fat(c.at)) + (c.mine ? ' <button type="button" class="nvb-link" data-hrb="cdel:' + c.id + '">Delete</button>' : '') + '</span></div><p>' + esc(c.body) + '</p></div>'; }).join('') : '<p class="cbl-none">No comments yet. Say what you noticed.</p>';
    return '<div class="cbl-card cbl-rev" id="hrbReview"><div class="cbl-rev-top"><h3>Review and comments</h3>' + (ed ? '<div class="cbl-seg" role="group" aria-label="Review"><button type="button" data-hrb="rev:ok" class="ok' + (rv === 'ok' ? ' on' : '') + '">Approve</button><button type="button" data-hrb="rev:changes" class="changes' + (rv === 'changes' ? ' on' : '') + '">Needs changes</button></div>' : '') + '</div>' +
      (rv !== 'none' ? '<div class="cbl-by">' + (rv === 'ok' ? 'Approved' : 'Marked needs changes') + ' by ' + esc(i.review_by || '') + (i.review_at ? ', ' + esc(fat(i.review_at)) : '') + '.' + (ed ? ' Tap the same button again to undo.' : '') + '</div>' : '') +
      '<div class="cbl-thr">' + thread + '</div>' +
      (ed ? '<label class="cbl-q" for="hrbCmt">What did you notice? Would this make you reply? What would you change, and why?</label><textarea id="hrbCmt" maxlength="2000" placeholder="Write what you noticed"></textarea><div class="cbl-row"><button type="button" class="cbl-pill" data-hrb="post">Post comment</button><span class="cbl-chip">Posting as ' + esc((D && D.me) || '') + '</span></div>' : '') + '</div>';
  }
  function messageMain(i) {
    var d = i.data, ms = msgs(), idx = ms.indexOf(i), pv = ms[idx - 1], nx = ms[idx + 1], rv = i.review || 'none', m = meta();
    var pos = '<div class="cbl-pos"><a href="#" data-hrb="msg:' + esc((pv || i).id) + '"' + (pv ? '' : ' class="off"') + '>‹ Previous</a><span>Message ' + (idx + 1) + ' of ' + ms.length + '</span><a href="#" data-hrb="msg:' + esc((nx || i).id) + '"' + (nx ? '' : ' class="off"') + '>Next ›</a></div>' +
      '<div class="cbl-head"><div><div class="cbl-eyebrow">Blast 1 · ' + esc(grpName(d.g)) + '. ' + esc(d.when) + '</div><h2>' + esc(d.title) + '</h2></div><span class="cbl-chip ' + rcls(rv) + '">' + lab(rv) + '</span></div>';
    var s1 = rsSec('1. Who gets it', 'Which clients are in this message, and how many?', '<div class="nvb-bigno">' + num(d.n, d.title, { p_blast: i.id }) + '</div><p class="nvb-small">Not sent yet.</p>' + leftHtml() +
      '<p>' + esc(d.who) + '</p><p><b>No repeats.</b> A client is placed once, in the first group she fits. Left out: anyone with an appointment booked ahead or a visit since, anyone who had a marketing message in the last 7 days or a call centre reply in the last 3 days, anyone in the blonde or extensions campaigns, Wellness Voucher holders, and every opt-out. UAE salons only, Bahrain comes later.</p>');
    var s2 = rsSec('2. The message', 'What does she read on her phone, and what happens when she taps? Tap the buttons on the phone to follow it.', '<div class="cbl-phones nvb-onephone">' + phoneHtml(i) + '</div>' +
      '<div class="nvb-after nvb-afterrow"><span class="nvb-small nvb-noterms">' + esc(d.price) + '</span><button type="button" class="nvb-btn' + (sim[i.id] ? ' pri' : '') + '" data-hrb="sim:' + esc(i.id) + '" aria-pressed="' + (sim[i.id] ? 'true' : 'false') + '">If she replies</button></div>');
    var s3 = rsSec('3. Template in respond.io', 'What exactly is in the template?', tplHtml(i));
    var s4 = rsSec('4. If she replies', 'What happens in WhatsApp when she taps or types?', flowSteps(i));
    var tr = menuRow('terms'), terms = String(d.price || '').indexOf('No price') === 0 ? '<p class="nvb-small nvb-noterms">No terms: no offer in this message.</p>' : '<p class="nvb-small nvb-noterms">No terms picture is attached to this message. Prices are set by her hair length, and packages cannot be booked in December or on public holidays.</p>';
    if (tr) terms += '<p class="nvb-small nvb-noterms">The Terms and conditions row in the menu sends the Hair Rhythm terms page: ' + linkify((String(tr.t).match(/https?:\/\/\S+/) || [''])[0]) + '</p>';
    var s5 = rsSec('5. Terms and conditions', 'What are the terms that go with this message?', terms);
    var s6 = rsSec('6. Sending', 'Is sending on, how far did it get, and what can be sent again?', sendCard());
    var s7 = rsSec('7. When it goes out', 'When does it go out, and how?', '<div class="nvb-kvs"><div><small>Who is due it</small><span>' + esc(d.when) + '</span></div><div><small>First send</small><span>' + esc(m.first_send || 'to be set') + ', 11:30 am (proposed)</span></div><div><small>Who sends</small><span>' + esc(m.sender || 'The call centre, from the main number (to confirm)') + '</span></div></div>' +
      '<div class="nvb-pace"><h4 class="nvb-h4">Pace</h4><p class="nvb-small">About 100 every 30 minutes, 11:30 am to 4:00 pm Dubai time, up to 1,000 a day. It is set when sending is built.</p></div>');
    var facts = '<div class="nvb-facts"><div><b>Cost, at most</b>AED ' + N(Math.round((d.n || 0) * (m.rate || 0.21))) + '</div><div><b>Target</b>3 booked per 100 messaged</div><div><b>Floor</b>1.8 booked per 100 messaged</div><div><b>Valid until</b>No end date, runs all year</div></div>';
    var know = '<div class="nvb-rules"><div><b>She writes STOP.</b> Honour it at once. Do not reply with an offer.</div><div><b>Never resend inside 24 hours.</b> A message Meta held back is not charged and is not to be sent again.</div><div><b>Packages cannot be booked in December or on public holidays.</b> If she asks, say so kindly and offer January.</div></div>';
    return pos + s1 + s2 + s3 + s4 + s5 + s6 + s7 + reviewHtml(i) + '<div class="nvb-stack">' + fold('facts', 'Cost, target and test', '', facts) + fold('know', 'For the call centre: three things to know', '', know) + '</div>';
  }

  /* ---------- Results (nothing has been sent, so every figure is 0 and says so) ---------- */
  function resultsMain() {
    var cell = function (l, v, n) { return '<div><small>' + esc(l) + '</small><b>' + v + '</b><span class="cbl-live">' + n + '</span></div>'; };
    var out = '<div class="cbl-head"><div><div class="cbl-eyebrow">Blast 1 · Results</div><h2>How Blast 1, the Hair Rhythm, did</h2></div></div>' +
      '<div class="nvb-rs-chips"><span class="cbl-chip">Nothing has been sent yet</span><span class="cbl-chip">Counts from ' + esc(meta().counted || '') + '</span></div>' +
      '<p class="nvb-rs-intro">One message per client, and a client counts once, by her latest message. This page reads 0 until the first send, and fills in as delivery statuses and bookings come in.</p>';
    out += rsSec('1. The campaign so far', 'How many went out, what came back and what it cost.', '<div class="nvb-rs-nums">' + cell('Accepted by respond.io', '0', 'nothing sent') + cell('Delivered or read', '0', 'nothing to read yet') + cell('Wrote back', '0', 'nothing to read yet') + cell('Booked or came in', '0', 'nothing to read yet') + cell('STOP', '0', 'Limit 2%') + cell('Spent (estimate)', 'AED 0', 'at AED ' + (meta().rate || 0.21) + ' a delivered message') + '</div>');
    out += rsSec('2. Booked per 100 messaged', 'Is the campaign paying for itself? The target is 3 booked per 100 messaged, the floor is 1.8.', '<div class="hr-gauge"><b class="hr-rate">0</b><span class="nvb-small">booked per 100 messaged</span></div><div class="hr-scale"><i style="width:0"></i><span class="mk" style="left:36%">Floor 1.8</span><span class="mk" style="left:60%">Target 3</span></div>');
    out += rsSec('3. By message', 'Which of the nine messages gets her to book?', '<p class="nvb-small">The bars appear here after the first send.</p>');
    out += rsSec('4. The gate', 'When does sending stop on its own?', '<p class="nvb-small">STOP replies <b>0%</b>, undelivered <b>0%</b>. Hold the next send if STOP goes above 2% or failed above 5%. Smoothing is held back first: it is the group most likely to opt out.</p>');
    return '<div class="nvb-rs">' + out + '</div>';
  }


  /* ---------- Staff notification (Kate, 2 Dec 2026) ----------
     The two WhatsApp messages the team gets about this campaign, from the Staff campaign sender (Team Home, Level 5): a heads-up before launch and an update on the day.
     Both templates are the ones already in Meta (staff_cmp_templates), filled for the Hair Rhythm. The words, who gets them and what is still open live in the database
     (hr_blast_items id 'staff'), none here. Nothing on this tab sends anything. */
  function bold(t) { return esc(t).replace(/\*([^*\n]+)\*/g, '<b>$1</b>'); }
  function staffPhone(m, S) {
    return '<div class="cbl-lane"><div class="cbl-phone-wrap"><div class="cbl-phone"><div class="cbl-screen">' +
      '<div class="cbl-status"><span>' + tclock(0) + '</span><span class="ic">5G <span class="cbl-batt"></span></span></div>' +
      '<div class="cbl-chat-head"><span class="cbl-back">‹</span><span class="cbl-av"></span><span class="cbl-who">Tara Rose Salons<small>Business account</small></span><span class="cbl-dots">⋮</span></div>' +
      '<div class="cbl-thread"><span class="cbl-day">Today</span><div class="cbl-bub">' + (S.img ? '<img class="cbl-hdr" src="' + esc(S.img) + '" alt="' + esc(S.photo || 'Header photo') + '">' : '<div class="hr-memo" role="img" aria-label="The memo, as an image">' + esc(S.memo || 'The memo, as an image') + '</div>') +
      '<div class="cbl-body">' + bold(m.txt).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>') + '</div><div class="cbl-ftr">' + esc(m.foot || '') + '</div><div class="cbl-time">' + tclock(0, true) + '</div></div></div>' +
      '<div class="cbl-compose"><span class="cbl-input">Message</span><span class="cbl-mic"></span></div></div></div></div></div>';
  }
  function staffHtml() {
    var S = staff(), ms = S.msgs || [], who = S.who || [], open = S.open || [];
    var phones = ms.map(function (m) {
      return '<div class="hr-staffcol"><h3 class="hr-stitle">' + esc(m.title) + '</h3><p class="nvb-small">' + esc(m.when || '') + '</p>' + staffPhone(m, S) +
        '<div class="nvb-tplbox nvb-tplnb"><small>Template in respond.io</small><div class="nvb-tp"><code>' + esc(m.tpl) + '</code><span class="nvb-tps approved">' + esc(m.st || 'Approved by Meta') + '</span></div></div></div>';
    }).join('');
    return '<div class="nvb-pane hr-staff"><h2>' + esc(S.title || 'Staff notification') + '</h2><p class="lead">' + esc(S.lead || '') + '</p>' +
      rsSec('Who gets it', 'Which team members are told, and by whom?', '<ul class="hr-bul">' + who.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>') +
      rsSec('What they read', 'The two messages, as they arrive on a phone. The memo above the words is the image uploaded at each send.', '<div class="hr-staffgrid">' + phones + '</div>') +
      rsSec('What goes into the blanks', '', '<div class="nvb-kvs">' + (S.vars || []).map(function (v) { return '<div><small>' + esc(v[0]) + '</small><span>' + linkify(v[1]) + '</span></div>'; }).join('') + '</div>') +
      rsSec('Sending', 'Is it on, and from where?', '<div class="nvb-sbar-top"><span class="chip">' + esc(S.state || 'Sending is off') + '</span></div><p class="nvb-small">' + esc(S.sender || '') + '</p>' +
        (open.length ? '<h4 class="nvb-h4 hr-mh">Still open before a real send</h4><ul class="hr-bul">' + open.map(function (o) { return '<li>' + linkify(o) + '</li>'; }).join('') + '</ul>' : '')) + '</div>';
  }

  /* ---------- Weekly send (Kate, 4 Dec 2026): who is due each Monday, from hr_blast_weekly_get (migrations/hair_rhythm_weekly.sql) ----------
     The first Monday is the real recount; later Mondays are a projection from visits up to the day it was counted. Counts only here; a number opens its names through
     hr_blast_weekly_clients (never a phone number). Nothing on this tab sends anything. Counted by hr_blast_weekly_refresh(), run by hand (service role). */
  var W = null, wkLoad = false, wkSel = '', plan = 'one', wantWeek = '', wantPlan = '';
  var WSTEP = { s1: 'Colour, day 28', s2: 'Colour, day 56', s3: 'Colour, day 84', one: 'First message', fu: 'Weekly follow-up' };
  function wkD(iso, short) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || ''); if (!m) return iso || ''; return (+m[3]) + ' ' + MN[+m[2] - 1] + (short ? '' : ' ' + m[1]); }
  function wkTot(w) { return (w.s1 || 0) + (w.s2 || 0) + (w.s3 || 0) + (w.one || 0) + (w.fu || 0); }
  function wkWeeks() { return (W && W.weeks) || []; }
  function wkCur() { var ws = wkWeeks(); return ws.filter(function (w) { return w.wk === wkSel; })[0] || ws.filter(function (w) { return !w.skip; })[0] || ws[0]; }
  async function loadWeekly() {
    if (wkLoad) return; wkLoad = true;
    try { W = await rpc('hr_blast_weekly_get'); } catch (e) { console.error(e); W = { err: e.message || 'Could not read the weekly counts.', weeks: [] }; }
    wkLoad = false; if (tab === 'weekly') render(true);
  }
  function wkNum(n, title, wk, step, reason) {
    var t = N(n); if (!(typeof TRSD !== 'undefined' && n > 0 && canEdit())) return t;
    return TRSD.num(t, {
      title: title, cur: 'AED', sub: 'Who is in this count, from our sales records.'+ ' Phone numbers and emails show to Level 5 only.',
      views: [{ id: 'clients', label: 'Clients', load: async function () {
        var r = await rpc('hr_blast_weekly_clients', { p_wk: wk, p_step: step || 'tot', p_reason: reason || null });
        var rows = (r.rows || []).map(function (x) { return { c: x.c, b: BR[x.b] || x.b, bc: x.b, k: WSTEP[x.k] || '', w: x.r ? whyName(x.r) : 'Gets a message', lv: x.lv, s: x.s }; });
        var cols = [{ k: 'c', l: 'Client', cb: 'ph' }, { k: 'b', l: 'Salon' }];
        if (reason) cols.push({ k: 'w', l: 'What happens' }); else cols.push({ k: 'k', l: 'Message' });
        cols.push({ k: 'lv', l: 'Last visit', t: 'date' }, { k: 's', l: 'Spent this year', t: 'aed' });
        return { cols: cols, client: { k: 'c', b: 'bc' }, rows: rows, empty: 'Nobody is in this group.', note: r.total > rows.length ? 'Showing the first ' + N(rows.length) + ' of ' + N(r.total) + '.' : '' };
      } }]
    });
  }
  function wkPlanLine(n) {
    var per = function (m) { var b = Math.ceil(m / 100); return (b === 1 ? '1 batch' : b + ' batches') + ' of up to 100, the last one at ' + tclock((b - 1) * 30, true); };
    if (plan === 'two') { var a = Math.ceil(n / 2), b2 = n - a; return 'Day 1: ' + N(a) + ' messages, ' + per(a) + '. Day 2: ' + N(b2) + ' messages, ' + per(b2) + '.'; }
    return N(n) + ' messages in one day, ' + per(n) + '.';
  }
  /* Weekly send, calmer (Kate, 4 Dec 2026: "visually exhausting"): the picked Monday comes first as a short list, the Mondays are a row of chips (date and total only), and the
     11-week grid sits behind Compare all weeks. Messages and rules are one section. Nothing here changes a count, a call or a permission, and nothing here sends. */
  var WLIST = [['s1', 'Colour, day 28', 'the Tone Reset'], ['s2', 'Colour, day 56', 'treatment, blow-dry'], ['s3', 'Colour, day 84', 'the Unlimited Blow-dry'], ['one', 'First message', 'everyone else, the other six'], ['fu', 'Weekly follow-ups', 'the 3 extra messages']];
  var WNUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  function weeklyHtml() {
    if (!W) { loadWeekly(); return '<div class="nvb-pane wk"><h2>Weekly send</h2><p class="slv-muted">Loading…</p></div>'; }
    if (W.err || !wkWeeks().length) return '<div class="nvb-pane wk"><h2>Weekly send</h2><p class="nvb-small">' + (W.err ? 'The weekly counts could not be read: ' + esc(W.err) : 'The weekly counts have not been made yet. Ask Kate to count them.') + '</p></div>';
    var ws = wkWeeks(), w = wkCur(), n = wkTot(w), first = ws.filter(function (x) { return !x.skip; })[0], real = !!first && w.wk === first.wk, rate = meta().rate || 0.21;
    var date = wkD(w.wk);
    /* Kate, 4 Dec 2026: one chip per Monday, date and that week's total only; a skipped Monday is muted but can still be picked */
    var chips = '<div class="wk-weeks wk-chips" role="group" aria-label="Pick a Monday">' + ws.map(function (x) {
      var on = x.wk === w.wk;
      return '<button type="button" data-hrb="week:' + esc(x.wk) + '" class="' + (on ? 'on' : '') + (x.skip ? ' skip' : '') + '" aria-pressed="' + on + '"><b>' + esc(wkD(x.wk, true)) + '</b><span>' + (x.skip ? 'Skipped' : N(wkTot(x))) + '</span></button>';
    }).join('') + '</div>';
    var status = '<p class="wk-chip"><span class="cbl-chip' + (real ? '' : ' warn') + '">' + (real ? 'Counted ' + esc(wkD(W.asof)) : 'Projected from visits up to ' + esc(wkD(W.asof))) + '</span></p>';
    var why = w.why || {}, whyRows = Object.keys(why).sort(function (a, b) { return why[b] - why[a]; });
    var leftSub = whyRows.length ? whyRows.map(function (k) { return esc(whyName(k)) + ' ' + wkNum(why[k], whyName(k) + ', ' + date, w.wk, '', k); }).join(', ') : 'booked, STOP, other';
    var list = w.skip
      ? '<p class="nvb-small wk-none"><b>No send on ' + esc(date) + '.</b> ' + esc(w.skip) + '. See the rules in part 2.</p>'
      : '<ul class="wk-list" aria-label="Messages on ' + esc(date) + '">' + WLIST.map(function (c) {
        return '<li><span class="l"><b>' + esc(c[1]) + '</b><small>' + esc(c[2]) + '</small></span><span class="v">' + wkNum(w[c[0]] || 0, c[1] + ', ' + date, w.wk, c[0]) + '</span></li>';
      }).join('') + '<li class="tot"><span class="l"><b>Everyone who goes out</b><small>At most AED ' + N(Math.round(n * rate)) + ': a message that is not delivered is not charged.</small></span><span class="v">' + wkNum(n, 'Everyone who goes out, week of ' + date, w.wk, 'tot') + '</span></li>' +
        '<li class="left"><span class="l"><b>Left out</b><small>' + leftSub + '</small></span><span class="v">' + wkNum(w.left || 0, 'Left out, ' + date, w.wk, '', 'all') + '</span></li></ul>';
    /* Kate, 4 Dec 2026: the full grid, kept for comparing weeks, behind a fold that remembers if it was opened. Step numbers are plain, only Everyone who goes out is bold. */
    var cols = [['s1', 'Colour, day 28', 'the Tone Reset'], ['s2', 'Colour, day 56', 'treatment, blow-dry'], ['s3', 'Colour, day 84', 'the Unlimited Blow-dry'], ['one', 'First message, everyone else', 'the other six'], ['fu', 'Weekly follow-ups', 'the 3 extra messages'], ['tot', 'Everyone who goes out', 'all of the above'], ['left', 'Left out', 'booked, STOP, other']];
    var val = function (k, x) { return k === 'tot' ? wkTot(x) : x[k] || 0; };
    var thead = '<thead><tr><th scope="col">Step</th>' + ws.map(function (x) { var on = x.wk === w.wk; return '<th scope="col" class="' + (on ? 'sel' : '') + '"><button type="button" class="wk-h" data-hrb="week:' + esc(x.wk) + '" aria-pressed="' + on + '">' + esc(wkD(x.wk, true)) + '</button>' + (x.skip ? '<small class="wk-skip">Skipped</small>' : '') + '</th>'; }).join('') + '</tr></thead>';
    var tbody = '<tbody>' + cols.map(function (c) {
      return '<tr class="' + (c[0] === 'tot' ? 'tot' : c[0] === 'left' ? 'left' : '') + '"><th scope="row"><b>' + esc(c[1]) + '</b><small>' + esc(c[2]) + '</small></th>' + ws.map(function (x) {
        var on = x.wk === w.wk, v = val(c[0], x), cell;
        if (x.skip) cell = '<span class="wk-na">–</span>';
        else if (c[0] === 'left') cell = wkNum(v, 'Left out, ' + wkD(x.wk), x.wk, '', 'all');
        else cell = wkNum(v, c[1] + ', ' + wkD(x.wk), x.wk, c[0] === 'tot' ? 'tot' : c[0]);
        return '<td class="' + (on ? 'sel' : '') + '" data-hrb="week:' + esc(x.wk) + '" data-label="' + esc(wkD(x.wk, true)) + '">' + cell + '</td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody>';
    var grid = '<div class="wk-tw"><table class="wk-t">' + thead + tbody + '</table></div>';
    var s1 = rsSec('1. Who gets it', 'Pick a Monday, then tap a number to see who.', status + chips + list + fold('wkgrid', 'Compare all weeks', plural(ws.length, 'Monday', 'Mondays'), grid),
      w.skip ? '' : real ? 'The first Monday is the real count. Later Mondays assume nobody books and nobody visits who has not already.' : 'A projection: a colour visit that has not happened yet is not in it, and a booking not made yet does not leave it. It is counted again on the day.');
    /* Kate, 4 Dec 2026: Who gets what = the old The messages and The rules in one. The three colour steps are rows, the other messages are one row. */
    var ms = msgs(), colour = ['s1', 's2', 's3'], others = ms.filter(function (i) { return colour.indexOf(i.id) < 0; });
    var mrow = function (i) { var d = i.data || {}; return '<tr><th scope="row"><b>' + esc(d.short || d.title || i.id) + '</b></th><td data-label="When">' + esc(d.whens || '') + '</td></tr>'; };
    var ladder = '<div class="wk-tw"><table class="wk-t wk-g"><thead><tr><th scope="col">Message</th><th scope="col">When</th></tr></thead><tbody>' + ms.filter(function (i) { return colour.indexOf(i.id) >= 0; }).map(mrow).join('') +
      (others.length ? '<tr><th scope="row"><b>' + esc((WNUM[others.length] || String(others.length)).replace(/^./, function (c) { return c.toUpperCase(); })) + ' other ' + (others.length === 1 ? 'message' : 'messages') + '</b><small class="wk-sub">' + esc(others.map(function (i) { return (i.data || {}).short || i.id; }).join(', ')) + '</small></th><td data-label="When">First Monday</td></tr>' : '') + '</tbody></table></div>';
    var rules = '<div class="nvb-rules"><div><b>Colour clients: three messages at most, 28 days apart.</b> After the third, with no booking, she moves to Blast 2. <b>Junior regulars:</b> one, then Blast 2. <b>Everyone else:</b> one, then 3 more, one a week, then quiet. <b>She books at any step: it stops.</b></div><div><b>A skipped Monday pushes everyone due to the next one.</b> Nobody is in to answer replies. The follow-up weeks count Mondays that send.</div><div><b>Six months with no visit.</b> She moves to Lost Clients.</div><div><b>One campaign at a time.</b> If she is in Blonde or Extensions, she is left out here.</div><div><b>Never twice in 7 days.</b> A marketing message in the last 7 days, or a call centre reply in the last 3, leaves her out for the week.</div></div>';
    /* Kate, 4 Dec 2026: the rules and the five steps are folds. Open on a wide screen, closed on a phone, where the page was ~5,700px tall; once she opens or closes one it stays that way. */
    var phone = !!(window.matchMedia && window.matchMedia('(max-width:760px)').matches);
    if (opened.wkrules === undefined) opened.wkrules = !phone;
    if (opened.wksteps === undefined) opened.wksteps = !phone;
    var s2 = rsSec('2. Who gets what', 'Which message does she get, and what leaves her out?', ladder + fold('wkrules', 'The rules', '5 rules', rules), 'Open <a href="?view=hairrhythm" data-hrb="tab:messages">Messages</a> to read each one as she sees it.');
    /* Kate, 4 Dec 2026: the grey Send card is gone. One status line says whether sending is on and links to the list. Kate, 10 Dec 2026: the switch itself sits under that line (Level 5). */
    var open = openTasks().length;
    var status3 = '<p class="wk-status" role="status"><b>' + esc(sndState()[1]) + '</b> · <a href="?view=hairrhythm&tab=before" data-hrb="tab:before">' + open + ' open in Before sending</a></p>' + sendSwitchHtml();
    var planHtml = w.skip ? '<p class="wk-planline"><b>No send this Monday.</b></p>'
      : '<div class="wk-weeks" role="group" aria-label="One day or two"><button type="button" data-hrb="plan:one" class="' + (plan === 'one' ? 'on' : '') + '" aria-pressed="' + (plan === 'one') + '">All in one day</button><button type="button" data-hrb="plan:two" class="' + (plan === 'two' ? 'on' : '') + '" aria-pressed="' + (plan === 'two') + '">Split over two days</button></div><p class="wk-planline"><b>' + esc(wkPlanLine(n)) + '</b></p><p class="nvb-small">11:30 am to 4:00 pm Dubai time, 100 every 30 minutes.</p>';
    var steps = '<ol class="nvb-flowsteps"><li><b>Count again</b><span>Finds who is due today and who has booked since.</span></li><li><b>Check who is left out</b><span>Open the Left out number in part 1 to see who.</span></li><li><b>Kate and Coach Emma say OK</b><span>Read the list once. Nothing goes out without an OK.</span></li><li><b>Send</b><span>Saved with its date, so day 56 knows day 28 went.</span></li><li><b>Read the results on Friday</b><span>Booked per 100 messaged. Target 3, floor 1.8.</span></li></ol>';
    var s3 = rsSec('3. Sending', 'How does a Monday go out?', status3 + planHtml + weekSendHtml(w, n) + (w.skip ? '' : fold('wksteps', 'Every Monday, the same five steps', '', steps)));
    return '<div class="nvb-pane wk"><h2 class="wk-sr">Weekly send</h2><p class="lead">Who is due each Monday, and what goes out.</p>' + s1 + s2 + s3 + '</div>';
  }

  /* ---------- Send from the site (Kate, 10 Dec 2026: "where do I toggle sending on") ----------
     The twin of the November sender (js/nov-blasts.js, Send from the site), for a Monday instead of a blast. Everything that decides who is sent to, and whether a live send is
     allowed at all (switched on, dry run off, counted today, Before sending all done, every message approved, the typed words), is in the database (migrations/hair_rhythm_send.sql);
     this is the switch, the pop-ups and the counts. Everyone on the page reads the state; only Level 5 (SND.can) gets the controls, and the database refuses anyone else. */
  var SND = null, sndM = null, sndTyped = '', sndPhone = '', sndMsg = '', sndPrev = null, sndErr = '', sndBusy = false, sndTest = null, sndTimer = null, sndCounting = false;
  function canSend() { return !!SND && SND.can === true; }
  function fmtClock(min) { var h = Math.floor(min / 60) % 24, m = min % 60; return ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + ' ' + (h >= 12 ? 'pm' : 'am'); }
  function pctOf(a, n) { return n ? (Math.round(a * 1000 / n) / 10) + '%' : '0%'; }
  function sndState() { return !SND ? ['', 'Sending is off'] : SND.paused ? ['bad', 'Sending is paused'] : !SND.enabled ? ['', 'Sending is off'] : SND.dry_run ? ['warn', 'Sending is on, dry run'] : ['good', 'Sending is on, live']; }
  function sndWeek(wk) { return SND && SND.weeks ? (SND.weeks[wk] || null) : null; }
  function activeRun(x) { return !!x && (x.state === 'running' || x.state === 'paused') && !!x.counts && x.counts.queued > 0; }
  function kick() { try { var r = sb.functions.invoke('hr-send-worker', { body: {} }); if (r && r.then) r.then(function () {}, function () {}); } catch (e) { /* the schedule picks it up */ } }
  async function loadSend() { try { SND = await rpc('hr_send_info'); } catch (e) { SND = null; } }   // fails until the migration is applied: the page then reads Sending is off
  function seg(label, opts) {   // the page's own one-row switch (.wk-weeks), as One day or two
    return '<div class="hr-sw"><small>' + esc(label) + '</small><div class="wk-weeks" role="group" aria-label="' + esc(label) + '">' + opts.map(function (o) {
      return '<button type="button" data-hrb="snd:' + o[0] + '" class="' + (o[2] ? 'on' : '') + '" aria-pressed="' + (o[2] ? 'true' : 'false') + '"' + (sndBusy ? ' disabled' : '') + '>' + esc(o[1]) + '</button>';
    }).join('') + '</div></div>';
  }
  function sendSwitchHtml() {
    if (!SND) return '<p class="nvb-small">Sending is not set up yet, so there is no switch here.</p>';
    if (!canSend()) return '<p class="nvb-small">Only Kate can switch sending on.</p>';
    var g = SND.gate || {}, d = g.sent || 0, f = g.failed || 0, so = g.stop || 0;
    return '<div class="hr-send">' +
      '<div class="hr-sws">' + seg('Sending', [['off', 'Off', !SND.enabled], ['on', 'On', !!SND.enabled]]) + seg('Mode', [['dry', 'Dry run', !!SND.dry_run], ['golive', 'Live', !SND.dry_run]]) + '</div>' +
      '<p class="nvb-small">' + (SND.dry_run ? 'Dry run: nothing goes to any client. It only runs the queue and the pace.' : '<b class="nvb-err">Live: a send from here reaches real clients.</b>') + ' From ' + esc(SND.channel) + ', ' + SND.slot_cap + ' every ' + SND.slot_minutes + ' minutes, ' + esc(fmtClock(SND.min_from)) + ' to ' + esc(fmtClock(SND.min_to)) + ' Dubai time.</p>' +
      (SND.paused ? '<p class="nvb-err nvb-small" role="alert"><b>' + esc(SND.paused_reason || 'Paused') + '.</b> Look at the STOP and failed counts before you resume.</p>' : '') +
      (sndErr && !sndM ? '<p class="nvb-err nvb-small" role="alert">' + esc(sndErr) + '</p>' : '') +
      fold('wkmore', 'More controls', 'pause, run now, the gate',
        '<p class="nvb-small nvb-gate">The gate pauses everything if STOP replies pass ' + SND.stop_pct + '% or failed messages pass ' + SND.fail_pct + '% of what has been sent. It starts judging once ' + SND.gate_min + ' have gone. So far:</p>' +
        '<div class="nvb-gs"><span><b>' + N(d) + '</b>sent</span><span><b>' + N(f) + '</b>failed<small>' + pctOf(f, d) + '</small></span><span><b>' + N(so) + '</b>STOP<small>' + pctOf(so, d) + '</small></span></div>' +
        '<div class="nvb-sbtns">' + (SND.paused ? '<button type="button" class="nvb-btn pri" data-hrb="snd:resume">Resume</button>' : '<button type="button" class="nvb-btn" data-hrb="snd:pause">Pause all</button>') +
        '<button type="button" class="nvb-btn" data-hrb="snd:run">Run now</button></div>') + '</div>';
  }
  function sndNum(n, title, wk, kind) {
    var t = N(n); if (!(typeof TRSD !== 'undefined' && n > 0 && canEdit())) return t;
    return TRSD.num(t, {
      title: title, sub: 'The messages in this count.' + ' Phone numbers and emails show to Level 5 only.',
      views: [{ id: 'clients', label: 'Clients', load: async function () {
        var r = await rpc('hr_send_clients', { p_wk: wk, p_kind: kind }), names = {}; msgs().forEach(function (b) { names[b.id] = b.data.short || b.data.title; });
        var rows = (r.rows || []).map(function (x) { return { c: x.c, b: BR[x.b] || x.b, bc: x.b, g: names[x.g] || x.g, w: x.w, y: x.y || '', at: x.at ? fat(x.at) : '' }; });
        return { client: { k: 'c', b: 'bc' }, cols: [{ k: 'c', l: 'Client', cb: 'ph' }, { k: 'b', l: 'Salon' }, { k: 'g', l: 'Message' }, { k: 'w', l: 'What happened' }, { k: 'y', l: 'Why' }, { k: 'at', l: 'Sent' }], rows: rows,
          empty: 'Nobody is in this count.', note: r.total > rows.length ? 'Showing the first ' + N(rows.length) + ' of ' + N(r.total) + '.' : '' };
      } }]
    });
  }
  /* the picked Monday: count again, send, test, and how far it got */
  function weekSendHtml(w, n) {
    if (!canSend() || !w || w.skip) return '';
    var x = sndWeek(w.wk), c = x && x.counts || {}, act = activeRun(x), day = wkD(w.wk, true), today = SND.today, fresh = SND.counted === today;
    var h = '<div class="hr-wsend"><h4 class="nvb-h4">Send ' + esc(day) + '</h4>';
    if (x) {
      var total = x.queued_n || 0, done = (c.sent || 0) + (c.failed || 0) + (c.skipped || 0) + (c.cancelled || 0);
      h += '<div class="nvb-sstate"><span class="chip ' + (x.state === 'running' ? 'good' : x.state === 'paused' ? 'warn' : '') + '">' + esc({ running: act ? 'Running' : 'Finished', paused: 'Paused', cancelled: 'Cancelled' }[x.state] || x.state) + '</span><span class="chip ' + (x.dry ? 'warn' : 'bad') + '">' + (x.dry ? 'Dry run' : 'Live') + '</span>' +
        '<span class="nvb-small">Queued ' + esc(fat(x.at)) + ' by ' + esc(x.by || '') + (x.plan === 'two' ? ', over two days' : '') + '</span></div>' +
        '<div class="nvb-prog" role="img" aria-label="' + done + ' of ' + total + ' done"><i style="width:' + (total ? Math.min(100, Math.round(done * 100 / total)) : 0) + '%"></i></div>' +
        '<div class="nvb-sc"><div><b>' + sndNum(c.queued || 0, 'Still waiting, ' + day, w.wk, 'queued') + '</b><span>Waiting</span></div><div><b>' + sndNum(c.sent || 0, 'Sent, ' + day, w.wk, 'sent') + '</b><span>Sent</span></div>' +
        '<div><b>' + (x.dry ? '–' : sndNum(c.delivered || 0, 'Delivered or read, ' + day, w.wk, 'delivered')) + '</b><span>Delivered or read</span></div><div class="' + (c.failed ? 'bad' : '') + '"><b>' + sndNum(c.failed || 0, 'Failed, ' + day, w.wk, 'failed') + '</b><span>Failed</span></div>' +
        '<div class="' + (c.stop ? 'bad' : '') + '"><b>' + (x.dry ? '–' : sndNum(c.stop || 0, 'Wrote STOP, ' + day, w.wk, 'stop')) + '</b><span>STOP</span></div></div>' +
        (x.dry ? '<p class="nvb-small">A dry run: the messages went through the queue and the pace, but nothing was posted, so delivered and STOP stay empty.</p>' : '');
    } else h += '<p class="nvb-small">' + (fresh ? 'Counted today. ' : 'Count again first: the list was last counted ' + esc(wkD(SND.counted)) + '. ') + 'Nothing is queued for this Monday.</p>';
    h += '<div class="nvb-sbtns"><button type="button" class="nvb-btn" data-hrb="snd:count"' + (sndCounting || act ? ' disabled' : '') + (sndCounting ? ' aria-busy="true"' : '') + '>' + (sndCounting ? 'Counting, about a minute' : 'Count again') + '</button>' +
      (act ? '<button type="button" class="nvb-btn" data-hrb="snd:cancel:' + esc(w.wk) + '">Cancel what has not gone</button>' : '<button type="button" class="nvb-btn pri" data-hrb="snd:open:' + esc(w.wk) + '"' + (n > 0 ? '' : ' disabled') + '>' + (SND.dry_run ? 'Dry run ' : 'Send ') + esc(day) + '…</button>') +
      '<button type="button" class="nvb-btn" data-hrb="snd:test">Test one number…</button></div></div>';
    return h;
  }
  function sndRow(l, v) { return '<div class="nvb-sr"><span>' + l + '</span><b>' + v + '</b></div>'; }
  function sndOk() {
    if (!sndM || !SND) return false;
    if (sndM.kind === 'live') return sndTyped.trim().toUpperCase() === 'LIVE' && !sndBusy;
    if (sndM.kind === 'test') return sndPhone.replace(/\D/g, '').length >= 9 && !(sndTest && sndTest.busy);
    var pv = sndPrev, live = !SND.dry_run;
    return !!pv && !pv.err && pv.ok > 0 && !sndBusy && (!live || (!(pv.blocks || []).length && sndTyped.trim().replace(/\s+/g, ' ').toUpperCase() === pv.confirm));
  }
  function sndModalHtml() {
    if (!sndM || !SND) return '';
    var m = sndM, head, body, foot;
    if (m.kind === 'live') {
      head = 'Go live?';
      body = '<p>Right now every send from here is a <b>dry run</b>: nothing reaches a client. Going live means the next Monday you send goes out as real WhatsApp messages to real clients, from ' + esc(SND.channel) + '.</p>' +
        '<label class="nvb-sl" for="hrbSndTyped">Type <b>LIVE</b> to confirm</label><input id="hrbSndTyped" type="text" autocomplete="off" autocapitalize="characters">' +
        (sndErr ? '<p class="nvb-err nvb-small" role="alert">' + esc(sndErr) + '</p>' : '');
      foot = '<button type="button" class="nvb-btn pri" id="hrbSndGo" data-hrb="snd:golive2"' + (sndOk() ? '' : ' disabled') + '>Go live</button>';
    } else if (m.kind === 'test') {
      var r = sndTest && sndTest.r;
      head = 'Test one number';
      body = '<p>Sends <b>one</b> message, the real template, to the number you type, from ' + esc(SND.channel) + '. ' + (SND.dry_run ? 'Dry run is on, so nothing is sent: it only goes through the queue.' : '<b>Dry run is off: this really sends.</b>') + '</p>' +
        '<label class="nvb-sl" for="hrbSndMsg">Message</label><select id="hrbSndMsg">' + msgs().map(function (i) { return '<option value="' + esc(i.id) + '"' + (i.id === sndMsg ? ' selected' : '') + '>' + esc(i.data.short || i.data.title || i.id) + '</option>'; }).join('') + '</select>' +
        '<label class="nvb-sl" for="hrbSndPhone">Number, with country code</label><input id="hrbSndPhone" type="tel" inputmode="tel" placeholder="+971 50 000 0000" autocomplete="off">' +
        (sndTest ? '<p class="nvb-small nvb-tres" role="status">' + (sndTest.err ? '<span class="nvb-err">' + esc(sndTest.err) + '</span>' : sndTest.busy ? 'Queued, waiting for the sender…' : r ? 'Status: <b>' + esc(r.status) + '</b>' + (r.dry ? ' (dry run, nothing was posted)' : '') + (r.delivery ? ', ' + esc(r.delivery) : '') + (r.error ? '. ' + esc(r.error) : '') : '') + '</p>' : '');
      foot = '<button type="button" class="nvb-btn pri" id="hrbSndGo" data-hrb="snd:dotest"' + (sndOk() ? '' : ' disabled') + '>Send the test</button>';
    } else {
      var pv = sndPrev, live = !SND.dry_run, good = pv && !pv.err, n = good ? pv.ok : null, rate = meta().rate || 0.21, blocks = good ? (pv.blocks || []) : [], dropped = '';
      if (good) { var dk = Object.keys(pv.skip || {}); dropped = dk.length ? ' · dropped now: ' + dk.map(function (k) { return pv.skip[k] + ' ' + esc(k.toLowerCase()); }).join(', ') : ' · nobody dropped'; }
      head = (live ? 'Send ' : 'Dry run ') + esc(wkD(m.wk));
      body = '<div class="nvb-sbanner ' + (live ? 'bad' : 'warn') + '">' + (live ? 'LIVE: this sends real WhatsApp messages to real clients.' : 'Dry run: nothing goes to any client. It only runs the queue and the pace.') + '</div>' +
        '<div class="nvb-srows">' + sndRow('Monday', esc(wkD(m.wk))) +
        sndRow('After the re-check', pv ? (pv.err ? '<span class="nvb-err">Could not check: ' + esc(pv.err) + '</span>' : N(pv.ok) + ' of ' + N(pv.total) + ' will be queued<small>' + dropped + '</small>') : 'Checking appointments from today and the opt-out lists…') +
        sndRow('One day or two', plan === 'two' ? 'Split over two days<small> · the second half waits until the next day, ' + esc(fmtClock(SND.min_from)) + '</small>' : 'All in one day') +
        sndRow('Cost, at most', n == null ? '…' : 'AED ' + N(Math.round(n * rate)) + '<small> · an undelivered message is not charged</small>') +
        sndRow('Pace', SND.slot_cap + ' every ' + SND.slot_minutes + ' minutes<small> · ' + esc(fmtClock(SND.min_from)) + ' to ' + esc(fmtClock(SND.min_to)) + ' Dubai time</small>') +
        sndRow('From', esc(SND.channel)) + '</div>' +
        (live && blocks.length ? '<div class="hr-blocks" role="alert"><b>Not ready for a live send</b><ul>' + blocks.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul></div>' : '') +
        (live && good && !blocks.length ? '<label class="nvb-sl" for="hrbSndTyped">Type <b>' + esc(pv.confirm) + '</b> to confirm</label><input id="hrbSndTyped" type="text" autocomplete="off" autocapitalize="characters">' : '') +
        '<p class="nvb-small">Anyone with an appointment booked from today on, on an opt-out list, written to in the last 24 hours, or whose last message failed, is dropped again now and once more just before her message goes.</p>' +
        (sndErr ? '<p class="nvb-err nvb-small" role="alert">' + esc(sndErr) + '</p>' : '');
      foot = '<button type="button" class="nvb-btn pri" id="hrbSndGo" data-hrb="snd:go"' + (sndOk() ? '' : ' disabled') + '>' + (live ? 'Send ' : 'Dry run ') + (n == null ? '' : N(n) + ' messages') + '</button>';
    }
    return '<div class="cbl"><div class="cbl-modal" data-hrb="sndx"><div class="cbl-bigcal cbl-card nvb-sm" role="dialog" aria-modal="true" aria-label="' + esc(head) + '"><div class="cbl-big-h"><b>' + head + '</b><button type="button" class="cbl-big-x" data-hrb="sndx">Close</button></div>' +
      '<div class="nvb-sbody">' + body + '</div><div class="nvb-sfoot"><button type="button" class="nvb-btn" data-hrb="sndx">Cancel</button>' + foot + '</div></div></div></div>';
  }
  function sndBindInputs() {
    var ti = document.getElementById('hrbSndTyped'), pi = document.getElementById('hrbSndPhone'), mi = document.getElementById('hrbSndMsg');
    function gate() { var bt = document.getElementById('hrbSndGo'); if (bt) bt.disabled = !sndOk(); }
    if (ti) { ti.value = sndTyped; ti.oninput = function () { sndTyped = ti.value; gate(); }; }
    if (pi) { pi.value = sndPhone; pi.oninput = function () { sndPhone = pi.value; gate(); }; }
    if (mi) mi.onchange = function () { sndMsg = mi.value; };
  }
  // a call that changes the sending state: draw busy, run it, take the new state from the answer (or read it again), draw
  async function sndCall(fn, args, after) {
    sndErr = ''; sndBusy = true; render(true);
    try { var r = await rpc(fn, args); if (r && r.weeks && r.dry_run != null) SND = r; else await loadSend(); if (after) after(r); }
    catch (e) { console.error(e); sndErr = e.message || 'That did not work, try again'; }
    sndBusy = false; render(true);
  }
  function sndAfterQueue() { kick(); setTimeout(function () { loadSend().then(function () { if (main() && main().offsetParent !== null && !sndM) render(true); }); }, 4000); }
  async function sndCount() {   // step 1 of every Monday. About a minute; the connection can drop before the answer, although the database finishes, so ask until the count is today's
    if (sndCounting) return; sndCounting = true; sndErr = ''; render(true);
    try {
      try { SND = await rpc('hr_send_count'); }
      catch (e) {
        if (/still queued|Level 5/i.test(e.message || '')) throw e;
        console.error(e);
        for (var i = 0; i < 40; i++) { await wait(6000); await loadSend(); if (SND && SND.counted === SND.today) break; }
        if (!(SND && SND.counted === SND.today)) throw new Error('The count did not finish. Press Count again in a minute');
      }
      W = null; await loadWeekly();
    } catch (e2) { console.error(e2); sndErr = e2.message || 'The count did not finish'; }
    sndCounting = false; render(true);
  }
  async function sndDoTest() {
    var id = sndMsg || (msgs()[0] || {}).id; if (!id) return;
    sndTest = { busy: true }; render(true);
    try {
      var jid = await rpc('hr_send_test', { p_msg: id, p_phone: sndPhone, p_first: null });
      kick();
      for (var i = 0; i < 8; i++) {
        await wait(3000);
        if (!sndM || sndM.kind !== 'test') return;
        var r = await rpc('hr_send_test_get', { p_id: jid });
        sndTest = { id: jid, r: r }; render(true);
        if (r && r.status !== 'queued' && r.status !== 'sending') return;
        kick();
      }
    } catch (e) { console.error(e); sndTest = { err: e.message || 'The test did not go' }; }
    render(true);
  }
  function sndAct(v) {
    if (!canSend()) return;
    var a = v.split(':'), w = a[0], id = a.slice(1).join(':');
    if (w === 'on') { if (SND.enabled) return; if (!SND.dry_run && !confirm('Switch sending on? Live mode is on, so the next Monday you send reaches real clients.')) return; sndCall('hr_send_config_set', { p_patch: { enabled: true } }); }
    else if (w === 'off') { if (SND.enabled) sndCall('hr_send_config_set', { p_patch: { enabled: false } }); }
    else if (w === 'dry') { if (!SND.dry_run) sndCall('hr_send_config_set', { p_patch: { dry_run: true } }); }
    else if (w === 'golive') { if (!SND.dry_run) return; sndM = { kind: 'live' }; sndTyped = ''; sndErr = ''; render(true); }
    else if (w === 'golive2') { if (!sndOk()) return; var lt = sndTyped; sndM = null; sndTyped = ''; sndCall('hr_send_config_set', { p_patch: { dry_run: false }, p_confirm: lt }); }
    else if (w === 'pause') { sndCall('hr_send_pause'); }
    else if (w === 'resume') { if (confirm('Resume sending? The gate starts counting again from now, so look at the STOP and failed counts first.')) sndCall('hr_send_resume'); }
    else if (w === 'run') { kick(); setTimeout(function () { loadSend().then(function () { if (main() && !sndM) render(true); }); }, 2500); }
    else if (w === 'count') { sndCount(); }
    else if (w === 'cancel') { if (confirm('Cancel the messages for this Monday that have not gone yet? The ones already sent stay sent.')) sndCall('hr_send_cancel', { p_wk: id }); }
    else if (w === 'test') { sndM = { kind: 'test' }; if (!sndMsg) sndMsg = (msgs()[0] || {}).id || ''; sndTest = null; sndErr = ''; render(true); }
    else if (w === 'dotest') { if (sndOk()) sndDoTest(); }
    else if (w === 'open') {
      sndM = { kind: 'send', wk: id }; sndTyped = ''; sndPrev = null; sndErr = ''; render(true);
      rpc('hr_send_preview', { p_wk: id }).then(function (r) { if (sndM && sndM.wk === id) { sndPrev = r; render(true); } }).catch(function (e) { console.error(e); if (sndM && sndM.wk === id) { sndPrev = { err: e.message || 'try again' }; render(true); } });
    }
    else if (w === 'go') {
      if (!sndOk()) return;
      var wk = sndM.wk, typ = sndTyped; sndM = null; sndTyped = '';
      sndCall('hr_send_enqueue', { p_wk: wk, p_plan: plan, p_confirm: typ }, sndAfterQueue);
    }
  }
  // the counts move while a Monday goes out: read them again every 15 seconds while one is queued, this page is open and no pop-up is up
  function sndStartPoll() {
    if (sndTimer) return;
    sndTimer = setInterval(function () {
      if (!SND || sndM || sndBusy || sndCounting || !main() || main().offsetParent === null || document.visibilityState !== 'visible') return;
      if (Object.keys(SND.weeks || {}).some(function (k) { return activeRun(SND.weeks[k]); })) loadSend().then(function () { if (!sndM) render(true); });
    }, 15000);
  }

  /* ---------- Before sending ---------- */
  function beforeHtml() {
    var p = pre(), ts = tasks(), open = ts.filter(function (t) { return !isDone(t.id); }), dn = ts.filter(function (t) { return isDone(t.id); }), rules = p.rules || [], ed = canEdit();
    var row = function (t) {   // same row as Database Blasts (css/nov-blasts.css .nvb-row > .top): a state circle, the task with Owner and By on one quiet line, two small buttons
      var done = isDone(t.id), mo = more === t.id, st = done ? 'done' : (t.state || 'open');
      return '<div class="nvb-row' + (done ? ' isdone' : '') + '"><div class="top">' + (ed ? '<button type="button" class="nvb-tick" role="checkbox" aria-checked="' + done + '" aria-label="' + esc(t.t) + '" data-hrb="done:' + esc(t.id) + '">' : '') + '<span class="nvb-state ' + esc(st) + '" aria-hidden="true"></span>' + (ed ? '</button>' : '') + '<div><div class="t">' + esc(t.t) + '</div><div class="m">Owner <b>' + esc(t.owner) + '</b> · By <b>' + esc(t.due) + '</b>' + (st === 'wait' && t.wait ? ' · <span class="w">' + esc(t.wait) + '</span>' : '') + (st === 'later' ? ' · Not due yet' : '') + '</div></div>' +
        '<div class="acts"><button type="button" data-hrb="more:' + esc(t.id) + '" aria-expanded="' + (mo ? 'true' : 'false') + '">' + (mo ? 'Hide detail' : 'Detail') + '</button>' + (ed ? '<button type="button" data-hrb="done:' + esc(t.id) + '">' + (done ? 'Undo' : 'Mark done') + '</button>' : '') + '</div></div>' +
        (mo ? '<div class="more"><p>' + esc(t.d) + '</p></div>' : '') + '</div>';
    };
    return '<div class="nvb-pane"><h2>' + esc(p.title || 'Before sending') + '</h2><p class="lead">Kate’s list before the first message goes out. ' + plural(open.length, 'thing', 'things') + ' still to do.</p>' +
      '<div class="nvb-list">' + open.map(row).join('') + dn.map(row).join('') + '</div>' +
      (rules.length ? '<div class="nvb-stack">' + fold('rules', 'Already settled', plural(rules.length, 'rule', 'rules') + ', nothing to do', '<div class="nvb-rules">' + rules.map(function (r) { return '<div><b>' + esc(r[0]) + '.</b> ' + esc(r[1]) + '</div>'; }).join('') + '</div>') + '</div>' : '') + '</div>';
  }

  /* ---------- render ---------- */
  function render(keep) {
    var el = main(); if (!el || !D) return;
    var y = window.scrollY, sdEl = document.getElementById('hrbSide'), sideY = sdEl ? sdEl.scrollTop : 0, prev = el.querySelector('#hrbMain'), ph = prev ? prev.offsetHeight : 0;
    var thY = {}; [].forEach.call(el.querySelectorAll('.cbl-thread[data-key]'), function (t) { thY[t.getAttribute('data-key')] = t.scrollTop; });
    var onRes = view === 'results' && tab === 'messages', wideNav = tab === 'messages' && !onRes, body;
    if (tab === 'before') body = beforeHtml();
    else if (tab === 'weekly') body = weeklyHtml();
    else if (tab === 'staff' && staff()) body = staffHtml();
    else if (onRes) body = '<div class="cbl"><div class="lg-shell nvb-lgs">' + railHtml(false) + '<div class="cbl-main" id="hrbMain">' + resultsMain() + '</div></div></div>';
    else body = '<div class="cbl"><div class="cbl-shell">' + sideColHtml() + '<div class="cbl-main" id="hrbMain">' + messageMain(tp(cur)) + '</div></div></div>';
    /* Kate, 4 Dec 2026: no pinned On this page row on Weekly send. It repeated the tabs, floated over the page and only had three links; Results and Staff notification are on the Messages tab. */
    el.innerHTML = '<div class="nvb hrb">' + headHtml() + (onRes ? '' : nextHtml() + (wideNav || tab === 'weekly' ? '' : railHtml(true)) + tabsHtml()) + (wideNav ? '<div class="lg-shell nvb-lgs">' + railHtml(false) + '<div class="nvb-lgm">' + body + '</div></div>' : body) + sndModalHtml() + '</div>';
    var nm = el.querySelector('#hrbMain');
    if (nm && tab === 'messages' && !onRes) { hold = Math.max(hold, ph); nm.style.minHeight = hold + 'px'; hold = Math.max(hold, nm.scrollHeight); } else hold = 0;   // the page does not shrink and grow as she moves between messages
    buildRail(); sndBindInputs();
    var cta = document.getElementById('hrbCmt'); if (cta) { cta.value = draft[cur] || ''; cta.oninput = function () { draft[cur] = cta.value; }; }
    [].forEach.call(el.querySelectorAll('.cbl-thread[data-key]'), function (t) { t.scrollTop = thY[t.getAttribute('data-key')] || 0; });
    if (flowScroll) {   // after a tap, bring her latest choice to the top of the phone so the answer shows beneath it
      var ft = el.querySelector('.cbl-thread[data-key="' + flowScroll + '"]');
      if (ft) { var outs = ft.querySelectorAll('.cbl-out'), last = outs[outs.length - 1]; if (last) ft.scrollTop += last.getBoundingClientRect().top - ft.getBoundingClientRect().top - 10; }
      flowScroll = '';
    }
    var sd2 = document.getElementById('hrbSide'); if (sd2 && sideY) sd2.scrollTop = sideY;
    if (keep) window.scrollTo({ top: y, behavior: 'instant' });   // the dashboard sets smooth scrolling, which would glide the page
  }
  function buildRail() {
    var box = document.getElementById('hrbSubs'), c = main(); if (!box || !c) return;
    var secs = [].slice.call(c.querySelectorAll('.nvb-rs-sec[id^="nvr-"]'));
    box.innerHTML = secs.map(function (x) { var h = x.querySelector('h3'); return '<a href="#' + x.id + '" data-s="' + x.id + '">' + esc(h ? h.textContent : '') + '</a>'; }).join('');
    railSpy();
  }
  function railSpy() {
    var links = [].slice.call(document.querySelectorAll('#hrbSubs a')); if (!links.length) return;
    var c = links[0].dataset.s;
    links.forEach(function (a) { var el = document.getElementById(a.dataset.s); if (el && el.getBoundingClientRect().top <= 170) c = a.dataset.s; });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) c = links[links.length - 1].dataset.s;
    links.forEach(function (a) { a.classList.toggle('on', a.dataset.s === c); });
  }
  window.addEventListener('scroll', function () { if (main() && main().offsetParent !== null) railSpy(); }, { passive: true });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('#hrbSubs a[data-s]'); if (!a) return;
    e.preventDefault(); var el = document.getElementById(a.dataset.s); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  function toTop() { window.scrollTo({ top: 0, behavior: 'instant' }); }
  /* The counts (Kate, 4 Dec 2026: "naka static lang yung numbers"): the numbers stored with the messages are a snapshot. hr_blast_counts (migrations/hair_rhythm_counts.sql) gives the latest
     recount, and Refresh counts (hr_blast_recount, Levels 3 and 5) makes a new one. They are laid over the stored numbers. Before that migration is applied the call fails, the stored
     numbers stay and no Refresh button shows. */
  function fday(iso) { try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)); } catch (e) { return iso; } }
  function ftime(iso) { try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)); } catch (e) { return ''; } }
  function applyCounts() {
    if (!C || !C.at || !D) return;
    msgs().forEach(function (i) { i.data.n = (C.members && C.members[i.id]) || 0; });
    var m = item('meta'); if (!m || !m.data) return;
    m.data.due = C.due; m.data.counted = fday(C.at);
    (m.data.excl || []).forEach(function (x) { if (x[2]) x[1] = (C.leftout && C.leftout[x[2]]) || 0; });
  }
  async function reload() {
    D = await rpc('hr_blast_get');
    try { C = await rpc('hr_blast_counts'); hasCounts = true; applyCounts(); } catch (e) { C = null; hasCounts = false; }
    await loadSend();
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function recount() {
    if (counting || !canEdit()) return;
    var before = total(), was = C && C.at; counting = true; countNote = ''; errMsg = ''; render(true);
    try {
      try { C = await rpc('hr_blast_recount'); }
      catch (e) {   // the recount takes about a minute and the connection can drop before it answers, although the database goes on and finishes: ask for the result until it is there (4 minutes at most)
        console.error(e); C = null;
        for (var n = 0; n < 40 && !(C && C.at && C.at !== was); n++) { await wait(6000); try { C = await rpc('hr_blast_counts'); } catch (e2) { C = null; } }
        if (!(C && C.at && C.at !== was)) throw new Error('no answer yet, press Refresh counts again in a minute');
      }
      hasCounts = true; D = await rpc('hr_blast_get'); applyCounts();
      var now = total(); countNote = now === before ? 'Counted again: still ' + N(now) + ' messages.' : 'Counted again: ' + N(now) + ' messages now, it was ' + N(before) + '.';
    } catch (e) { console.error(e); errMsg = 'The recount did not finish: ' + (e.message || 'try again'); try { C = await rpc('hr_blast_counts'); applyCounts(); } catch (e3) { /* keep what is on screen */ } }
    counting = false; render(true);
  }
  async function act(fn) {
    errMsg = '';
    try { await fn(); await reload(); } catch (e) { console.error(e); errMsg = 'That did not save: ' + (e.message || 'try again'); }
    render(true);
  }
  function bind() {
    var el = main(); if (!el || bound) return; bound = true;
    el.addEventListener('toggle', function (e) { var t = e.target; if (t && t.getAttribute && t.getAttribute('data-fold')) opened[t.getAttribute('data-fold')] = t.open; }, true);
    el.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('[data-dn]')) { if (e.target.closest('a')) e.preventDefault(); return; }   // a figure opens its own rows (drill.js), not the link it sits in
      var t = e.target.closest && e.target.closest('[data-hrb]'); if (!t || t.disabled || !D) return;
      if (t.tagName === 'A') e.preventDefault();
      var a = t.getAttribute('data-hrb').split(':'), k = a[0], v = a.slice(1).join(':');
      if (k === 'view') { var was = view; view = v === 'results' ? 'results' : 'blasts'; tab = 'messages'; render(); if (was !== view) toTop(); syncUrl(); }
      else if (k === 'tab') { tab = v; render(); toTop(); syncUrl(); }
      else if (k === 'week') { wkSel = v; render(true); syncUrl(); }
      else if (k === 'plan') { plan = v === 'two' ? 'two' : 'one'; render(true); syncUrl(); }
      else if (k === 'goto') { tab = v; if (v === 'messages') view = 'blasts'; render(); toTop(); syncUrl(); }
      else if (k === 'msg') { var same = tab === 'messages' && view === 'blasts'; cur = v; tab = 'messages'; view = 'blasts'; pills.bl = true; sideOpen = false; render(same); if (!same) toTop(); syncUrl(); }   // stays exactly where she is when she is already on a message
      else if (k === 'pill') { if (!(v in pills)) return; pills[v] = !pills[v]; savePills(); render(true); }
      else if (k === 'cal') { cal.m += v === 'next' ? 1 : -1; if (cal.m > 11) { cal.m = 0; cal.y++; } if (cal.m < 0) { cal.m = 11; cal.y--; } render(true); }
      else if (k === 'side') { sideOpen = !sideOpen; render(true); }
      else if (k === 'sim') { sim[v] = !sim[v]; render(true); }
      else if (k === 'ftap') { fl[cur] = { tap: v, picks: [] }; flowScroll = cur; render(true); }
      else if (k === 'frow') { var f0 = fl[cur]; if (!f0) return; f0.picks.push(v); flowScroll = cur; render(true); }
      else if (k === 'freset') { delete fl[cur]; render(true); }
      else if (k === 'rev') { var b = item(cur); if (!b || !canEdit()) return; act(function () { return rpc('hr_blast_review', { p_id: b.id, p_review: b.review === v ? 'none' : v }); }); }
      else if (k === 'post') { var ta = document.getElementById('hrbCmt'), body = ta ? ta.value : '', bid = cur; if (!String(body).trim()) { errMsg = 'Write a comment first'; render(true); return; } draft[bid] = ''; act(function () { return rpc('hr_blast_comment', { p_id: bid, p_body: body }); }); }
      else if (k === 'cdel') { act(function () { return rpc('hr_blast_comment_delete', { p_comment_id: +v }); }); }
      else if (k === 'more') { more = more === v ? '' : v; render(true); }
      else if (k === 'recount') { recount(); }
      else if (k === 'snd') { sndAct(v); }
      else if (k === 'sndx') { if (t.tagName === 'BUTTON' || e.target === t) { sndM = null; sndTyped = ''; sndErr = ''; sndTest = null; render(true); } }   // the backdrop itself or a Close button, never a click inside the pop-up
      else if (k === 'done') { if (!canEdit()) return; var was2 = isDone(v); act(function () { return rpc('hr_blast_check', { p_id: v, p_done: !was2 }); }); }
    });
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sndM && main() && main().offsetParent !== null) { sndM = null; sndTyped = ''; sndErr = ''; sndTest = null; render(true); } });
  document.addEventListener('visibilitychange', function () {   // come back to the tab and see what others chose
    if (document.visibilityState !== 'visible' || sndM || !D || !main() || main().offsetParent === null) return;
    reload().then(function () { render(true); }).catch(function () { /* keep what is on screen */ });
  });

  // Called by showView each time the page opens: read what the database says now, then draw.
  window.renderHairRhythm = async function () {
    var el = main(); if (!el) return;
    if (typeof TRS_LEVEL === 'undefined' || (TRS_LEVEL !== 3 && TRS_LEVEL !== 5) && !(typeof TRS_EXTRA !== 'undefined' && TRS_EXTRA.indexOf('campaignblasts') >= 0)) { notFound(); return; }
    if (firstOpen) { firstOpen = false; try { var q = new URLSearchParams(location.search); wantBlast = q.get('blast') || ''; wantTab = q.get('tab') || ''; wantWeek = q.get('week') || ''; if (q.get('plan') === 'two') plan = 'two'; } catch (e) { wantBlast = ''; wantTab = ''; wantWeek = ''; } }
    if (wantWeek) { wkSel = wantWeek; wantWeek = ''; }
    errMsg = '';
    if (!D) el.innerHTML = '<div class="nvb hrb"><header class="nvb-head"><h1>The Hair Rhythm (Junior Campaign)</h1></header><p class="slv-muted">Loading…</p></div>';
    try { await reload(); } catch (e) { console.error(e); notFound(); return; }
    if (wantBlast) { if (wantBlast === 'RESULTS') view = 'results'; else if (item(wantBlast) && wantBlast !== 'meta' && wantBlast !== 'pre' && wantBlast !== 'staff') { cur = wantBlast; view = 'blasts'; } wantBlast = ''; }
    if (wantTab) { if (TABS.indexOf(wantTab) >= 0) tab = wantTab; wantTab = ''; }
    if (!cur || !item(cur) || cur === 'meta' || cur === 'pre' || cur === 'staff') cur = (msgs()[0] || {}).id || '';
    bind(); render(); syncUrl(); sndStartPoll();
  };
})();
