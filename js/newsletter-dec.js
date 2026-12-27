// Newsletter, December 2026 (Kate, 10 Dec 2026): the December on rhythm email, sent from OneSignal in stages. A page in the Campaigns Directory (pages.js "inDirectory"), Level 3 and up.
// Who got it, in which stage, what each message did, and every button and link in the email. The figures are a SNAPSHOT typed from OneSignal on 11 Dec 2026, about 11:55 am: OneSignal
// has no feed into the database, so those figures are typed. Live on the page: the WhatsApp chats (nl-chat-count), replies to the email (nl-reply-count) and, since 17 Dec 2026, section 4b What it
// led to (nl_results(): who wrote in respond.io, booked and paid after the email, from the 1,987 addresses exported from OneSignal). Nothing is written. Counts only: no client name or email address is on this page or in this file (the repo is public).
// A figure with nothing behind it on the dashboard stays plain text. OneSignal counts clicks per message, not per link, so there is no count per button.
// Self-contained: it needs TRS_LEVEL, TRS_EXTRA, trsPageOpen, whyWall(), TRSheet (sheet-table.js), rexButtons (report-export.js), lgJump() and spy().
(function () {
  'use strict';
  var READ = 'Read in OneSignal on 11 Dec 2026, about 11:55 am';
  var MAIL = '/assets/newsletters/dec-2026-email.html';
  // WhatsApp chats the email started (Kate, 11 Dec 2026: "we have to fix this", then "Tag in respond.io"). The respond.io workflow "December 2026 newsletter - tag WhatsApp chats"
  // (published 11 Dec 2026, 12:23 pm) adds the tag nl-dec-2026 to a chat that opens with the email's message; the edge function nl-chat-count returns counts only, per button.
  // This is the one live figure on the page. Chats before the workflow went live carry no tag and are not in it.
  // First reply (Kate, 17 Dec 2026: "update ng workflow automations sa respond.io"): a second, separate respond.io workflow "December 2026 newsletter - button replies" tags the chat
  // by button group (nl-gift, nl-book, nl-stylist, nl-recommend) and sends one short first reply, in opening hours only. Built as a Draft on 17 Dec 2026 and published the same day
  // (Kate: "i-publish na natin"); the tag workflow above is untouched. REPLY_LIVE is true while it is published: set it back to false if it is stopped in respond.io.
  var REPLY_LIVE = false;   // stopped 23 Dec 2026 (Kate: "Oo, stop na ngayon"): it had no holiday check
  // Replies to the email itself (Kate, 11 Dec 2026: "who replied to the marketing email itself", then "connected naman sya sa info email, it should show up"). Replies go to
  // info@tararosesalon.com. The edge function nl-reply-count reads that inbox (Gmail, read only) and returns counts only: people who replied, and automatic replies apart. It needs a
  // one-time sign-in as info@ (scripts/get-info-gmail-read-token.py). Until that is done the tile shows RP_SNAP, a count typed by hand from the inbox, and says so.
  var RP_SNAP = { n: 0, at: '11 Dec 2026, about 1 pm' }, RP = { st: 'load', n: 0, auto: 0, why: '' };
  function rpCell() {
    if (RP.st === 'load') return ['…', 'Reading the info@ inbox.'];
    if (RP.st === 'ok') return [n0(RP.n), 'People who replied to “December, on rhythm” since 9 Dec 2026, read from the info@ inbox just now. ' + (RP.auto ? n0(RP.auto) + (RP.auto === 1 ? ' automatic reply is' : ' automatic replies are') + ' not counted. ' : '') + 'Counts only, no names.'];
    return [n0(RP_SNAP.n), 'Counted by hand from the info@ inbox on ' + RP_SNAP.at + ', not live yet. ' + (RP.st === 'off' ? 'It turns live after a one-time sign-in to info@.' : 'The live read failed just now. Reload to try again.')];
  }
  function rpPaint() { var c = rpCell(), b = document.getElementById('dnRpN'), e = document.getElementById('dnRpNote'); if (b) b.textContent = c[0]; if (e) e.textContent = c[1]; }
  function rpLoad() {
    if (RP.busy) return; RP.busy = 1;
    var c = (window.TRSAuth && TRSAuth.client && TRSAuth.client()) || window.sb;
    if (!c || !c.functions) { RP.st = 'err'; RP.busy = 0; rpPaint(); return; }
    c.functions.invoke('nl-reply-count', { body: {} }).then(function (r) {
      RP.busy = 0;
      if (r.error || !r.data) { RP.st = 'err'; rpPaint(); return; }
      if (r.data.ok !== true) { RP.st = /not set up/i.test(String(r.data.error || '')) ? 'off' : 'err'; rpPaint(); return; }
      RP.st = 'ok'; RP.n = Number(r.data.people) || 0; RP.auto = Number(r.data.auto) || 0; rpPaint();
    }, function () { RP.busy = 0; RP.st = 'err'; rpPaint(); });
  }
  var WA = { st: 'load', n: 0, by: {}, at: '', thru: '' }, WA_FROM = '9 Dec 2026';
  // Two ways a chat is found (Kate, 11 Dec 2026: "idagdag mo na rin yung API scan"): the respond.io tag, live, when her message opens a chat; and a daily read
  // of the chats after 4 pm (edge function nl-chat-scan), which also finds a chat that was already open and the days before the tag existed.
  var waDay = function (d) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || ''); return m ? Number(m[3]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1] + ' ' + m[1] : ''; };
  var waRead = function () { return WA.thru ? 'Chats read up to ' + waDay(WA.thru) + ', 4 pm; newer ones show at once only if her message opened the chat.' : 'The first full read of the chats runs today after 4 pm; until then only chats tagged since 11 Dec, 12:23 pm show.'; };
  var waKey = function (t) { return String(t || '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase().replace(/^i am /, "i'm "); };
  // The email's message can run on after the words listed here ("... with Simon. Can you tell me more?"), so a button owns every chat whose words start with its own.
  var waFor = function (r) { if (r.k !== 'wa') return 0; var k = waKey(r.ds), n = 0, a; for (a in WA.by) if (a.indexOf(k) === 0) n += WA.by[a]; return n; };
  function waCell() {
    if (WA.st === 'load') return ['…', 'Counting the chats in respond.io.'];
    if (WA.st === 'err') return ['–', 'Could not read respond.io just now. Reload to try again.'];
    return [n0(WA.n), 'Clients who sent the email’s message since ' + WA_FROM + '. ' + waRead() + ' Team tests are not counted.'];
  }
  function waPaint() {
    var c = waCell(), b = document.getElementById('dnWaN'), e = document.getElementById('dnWaNote'), t = document.getElementById('dnWaLine');
    if (b) b.textContent = c[0]; if (e) e.textContent = c[1];
    if (t) t.textContent = WA.st === 'ok' ? (WA.n ? n0(WA.n) + (WA.n === 1 ? ' chat has' : ' chats have') + ' started from the email since ' + WA_FROM + '. The Chats column shows which button. ' + waRead() : 'No chat from the email has been found yet. ' + waRead()) : (WA.st === 'err' ? 'The chat count could not be read just now.' : 'Counting the chats.');
    if (Ts.dnClk && WA.st === 'ok') { try { Ts.dnClk.draw(); } catch (e2) { /* the table redraws on the next visit */ } }
  }
  function waLoad() {
    if (WA.busy) return; WA.busy = 1;
    var c = (window.TRSAuth && TRSAuth.client && TRSAuth.client()) || window.sb;
    if (!c || !c.functions) { WA.st = 'err'; WA.busy = 0; waPaint(); return; }
    c.functions.invoke('nl-chat-count', { body: {} }).then(function (r) {
      WA.busy = 0;
      if (r.error || !r.data || r.data.error) { WA.st = 'err'; waPaint(); return; }
      WA.st = 'ok'; WA.n = Number(r.data.chats) || 0; WA.by = {}; WA.thru = r.data.read_through || '';
      (r.data.by || []).forEach(function (x) { WA.by[waKey(x.ask)] = Number(x.n) || 0; });
      waPaint();
    }, function () { WA.busy = 0; WA.st = 'err'; waPaint(); });
  }

  // What the email led to (Kate, 17 Dec 2026: "walang result ng mga bumili sa respond.io or nag interact man lang"). The seven recipient lists were exported from OneSignal on 17 Dec 2026 into the
  // private table nl_recipients (1,987 addresses, not in this repo). The database function nl_results() matches them to Phorest clients by email and returns COUNTS ONLY per message:
  // who wrote to the salon in respond.io after the email arrived, who booked a visit after it, who paid after it, and the AED. Same access rule as the campaign pages. See migrations/nl_results.sql.
  var RS = { st: 'load', d: null, why: '' };
  var RS_SENT = 1987;
  var dub = function (iso) { var t = Date.parse(iso); return t ? new Date(t).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : ''; };
  function rsRows() { return RS.d ? RS.d.rows.filter(function (x) { return x.msg !== 'all'; }) : []; }
  function rsAll() { var a = RS.d && RS.d.rows.filter(function (x) { return x.msg === 'all'; })[0]; return a || null; }
  function rsGroup(m) { var g = MSG.filter(function (x) { return x.m === m; })[0]; return g ? g.g : ''; }
  function rsBody() {
    if (RS.st === 'load') return '<div class="ad-state">Reading the salon records…</div>';
    if (RS.st !== 'ok') return '<div class="ad-state">' + esc(RS.why || 'Could not read the results just now.') + ' Reload to try again.</div>';
    var t = rsAll(), d = RS.d, k = function (l, v, n) { return '<div><small>' + l + '</small><b>' + v + '</b><em>' + n + '</em></div>'; };
    var of = function (a) { return n0(a) + ' of ' + n0(t.sent) + ' (' + pf(a, t.sent) + ')'; };
    var tiles = '<div class="dn-nums">'
      + k('Wrote in respond.io', n0(t.wrote), of(t.wrote) + '. Wrote to the salon on WhatsApp after the email arrived. Any message counts, not only a reply to the email. ' + n0(t.wrote_solo) + ' were not sent a December WhatsApp blast.')
      + k('Booked after the email', n0(t.booked), of(t.booked) + '. A visit booked after the email arrived.')
      + k('Paid after the email', n0(t.paid), 'AED ' + n0(t.rev) + ' from ' + of(t.paid) + '. A till sale since the day it was sent.')
      + k('Paid, email only', n0(t.paid_solo), 'AED ' + n0(t.rev_solo) + '. Clients who were not sent a December WhatsApp blast, so the email is the only December message that could have brought them.')
      + k('Wrote, then paid', n0(t.wrote_paid), 'Wrote in respond.io after the email and has paid since. ' + n0(t.wrote_booked) + ' wrote and booked.')
      + k('Also sent a WhatsApp blast', n0(t.also_wa), pf(t.also_wa, t.sent) + ' of the list. Their results may come from the blast, not the email.')
      + '</div>';
    var kv = function (a) { return '<div><small>' + esc(a[0]) + '</small><span>' + esc(a[1]) + '</span></div>'; };
    var how = '<div class="dn-kv">' + [
      ['Who is counted', n0(t.sent) + ' of the ' + n0(RS_SENT) + ' addresses OneSignal sent to (exported 17 Dec 2026), each matched to a Phorest client by email. ' + n0(t.matched) + ' matched. ' + (d.staff_left_out ? n0(d.staff_left_out) + ' team address is left out.' : 'No team address is left out.')],
      ['Known in respond.io', n0(t.in_rio) + ' of them have their phone in respond.io, so ' + n0(t.sent - t.in_rio) + ' could not have written there.'],
      ['Wrote', 'Her last message in respond.io is after the email was delivered. It is her latest message, so a client who wrote then and again later counts once.'],
      ['Booked and paid', 'The same rules as the blast pages: booked after the email, or a till sale with a payment since the send day, leaving out staff and gift vouchers, and leaving out a client whose only visit was booked before the email.'],
      ['After, not because', 'These count what happened after the email, not what it caused. ' + n0(t.also_wa) + ' of the list were also sent a December WhatsApp blast. The email only lines leave those out.']
    ].map(kv).join('') + '</div>';
    return tiles + how + tbl('dnRes', 'dnlExportRes', false, visRes());
  }
  function rsLine() {
    var t = rsAll(), e = document.getElementById('dnResLine'); if (!e) return;
    e.textContent = RS.st === 'ok' && t ? 'Counted ' + dub(RS.d.at) + ' (Dubai). WhatsApp read up to ' + dub(RS.d.wa_checked) + '. Bookings synced ' + dub(RS.d.bookings_synced) + '. Sales to ' + waDay(RS.d.sales_to) + '. After the email is not because of it: ' + n0(t.also_wa) + ' of ' + n0(t.sent) + ' were also sent a WhatsApp blast.'
      : (RS.st === 'load' ? 'Reading the salon records.' : 'The results could not be read just now.');
  }
  function rsCols() {
    var num = function (k, l) { return col(k, l, 'num', function (r) { return r[k]; }, function (r) { return String(r[k]); }, function (r) { return plain(r[k]); }); };
    var aed = function (k, l) { return col(k, l, 'num', function (r) { return r[k]; }, function (r) { return String(r[k]); }, function (r) { return Number(r[k]) ? 'AED ' + n0(r[k]) : '<span class="ad-zero">0</span>'; }); };
    return [col('m', 'Message', 'txt', function (r) { return '(' + r.msg + ')'; }, function (r) { return '(' + r.msg + ')'; }, function (r) { return '<b>(' + esc(r.msg) + ')</b><span class="pd-sub">' + esc(rsGroup(r.msg)) + '</span>'; }),
      num('sent', 'Emails'), num('in_rio', 'In respond.io'), num('wrote', 'Wrote in respond.io'), num('booked', 'Booked after'), num('paid', 'Paid after'), aed('rev', 'Paid, AED'),
      num('paid_solo', 'Paid, email only'), aed('rev_solo', 'Email only, AED')];
  }
  function rsTable() {
    if (RS.st !== 'ok') return;
    make('dnRes', rsRows(), rsCols(), { total: function (rs) { return { m: '<b>Total</b>', sent: n0(sum(rs, 'sent')), in_rio: n0(sum(rs, 'in_rio')), wrote: n0(sum(rs, 'wrote')), booked: n0(sum(rs, 'booked')), paid: n0(sum(rs, 'paid')), rev: 'AED ' + n0(sum(rs, 'rev')), paid_solo: n0(sum(rs, 'paid_solo')), rev_solo: 'AED ' + n0(sum(rs, 'rev_solo')) }; } });
  }
  function rsPaint() {
    var b = document.getElementById('dnResBody'); if (b) { b.innerHTML = rsBody(); rsTable(); }
    rsLine();
  }
  function rsLoad() {
    if (RS.busy) return; RS.busy = 1;
    var c = (window.TRSAuth && TRSAuth.client && TRSAuth.client()) || window.sb;
    if (!c || !c.rpc) { RS.st = 'err'; RS.busy = 0; rsPaint(); return; }
    c.rpc('nl_results').then(function (r) {
      RS.busy = 0;
      if (r.error || !r.data || !r.data.rows) { RS.st = 'err'; RS.why = r.error && /not open to your account/i.test(r.error.message || '') ? 'This part is not open to your account.' : ''; rsPaint(); return; }
      RS.st = 'ok'; RS.d = r.data; rsPaint();
    }, function () { RS.busy = 0; RS.st = 'err'; rsPaint(); });
  }

  // Stage 1 is clients who said yes in Phorest. Stage 2 never answered (consent unknown). n = emails in the group, sent = emails sent as that message.
  var SEG = [
    { g: 'Main email', what: 'Said yes to marketing. Regular, New, Lapsed and Beauty and nails clients.', stage: 1, n: 437, sent: 437, msg: '001', st: 'Sent 9 Dec 2026, 2:11 pm', c: 'ok' },
    { g: 'Booked ahead', what: 'Said yes to marketing and already have a visit booked.', stage: 1, n: 225, sent: 225, msg: '002', st: 'Sent 9 Dec 2026, 3:43 pm', c: 'ok' },
    { g: 'Beauty and nails, said yes', what: 'Said yes, but were in neither Main email nor Booked ahead.', stage: 1, n: 6, sent: 6, msg: '007', st: 'Sent 10 Dec 2026, 1:51 pm', c: 'ok' },
    { g: 'Booked ahead, never answered', what: 'Never answered Phorest marketing and have a visit booked. Wave 1 of Stage 2.', stage: 2, n: 143, sent: 143, msg: '003', st: 'Sent 10 Dec 2026, 12:07 pm', c: 'ok' },
    { g: 'New, never answered', what: 'Never answered Phorest marketing. First visit in the last 90 days. Wave 2.', stage: 2, n: 134, sent: 134, msg: '004', st: 'Sent 10 Dec 2026, 12:12 pm', c: 'ok' },
    { g: 'Regular and Beauty and nails, never answered', what: 'Never answered Phorest marketing. Regular hair clients and Beauty and nails. Wave 3.', stage: 2, n: 239, sent: 239, msg: '005', st: 'Sent 10 Dec 2026, 12:17 pm', c: 'ok' },
    { g: 'Lapsed, never answered', what: 'Never answered Phorest marketing. Furthest from a visit, the biggest group. Wave 4.', stage: 2, n: 803, sent: 803, msg: '006', st: 'Sent 10 Dec 2026, 1:05 pm', c: 'ok' },
    { g: 'Held, name match uncertain', what: 'Never answered, and the name match is uncertain or the email is shared. Not imported, no ruling yet.', stage: 2, n: 182, sent: 0, msg: '', st: 'Held', c: 'na' },
    { g: 'Typo or invalid address', what: 'Left out of the import. Fix the address in Phorest first.', stage: 0, n: 23, sent: 0, msg: '', st: 'Left out', c: 'na' }
  ];
  // What OneSignal showed per message. op = unique opens, cu = unique clicks, ct = total clicks, dl = delivered.
  var MSG = [
    { m: '001', g: 'Main email', sent: 437, dl: 384, b: 48, f: 5, op: 113, cu: 1, ct: 1, un: 4, at: '9 Dec 2026, 2:11 pm', iso: '2026-12-09' },
    { m: '002', g: 'Booked ahead', sent: 225, dl: 194, b: 26, f: 5, op: 85, cu: 0, ct: 0, un: 2, at: '9 Dec 2026, 3:43 pm', iso: '2026-12-09' },
    { m: '003', g: 'Booked ahead, never answered', sent: 143, dl: 133, b: 9, f: 1, op: 40, cu: 0, ct: 0, un: 0, at: '10 Dec 2026, 12:07 pm', iso: '2026-12-10' },
    { m: '004', g: 'New, never answered', sent: 134, dl: 122, b: 9, f: 3, op: 41, cu: 0, ct: 0, un: 1, at: '10 Dec 2026, 12:12 pm', iso: '2026-12-10' },
    { m: '005', g: 'Regular and Beauty and nails, never answered', sent: 239, dl: 221, b: 16, f: 2, op: 74, cu: 1, ct: 4, un: 0, at: '10 Dec 2026, 12:17 pm', iso: '2026-12-10' },
    { m: '006', g: 'Lapsed, never answered', sent: 803, dl: 673, b: 110, f: 20, op: 192, cu: 4, ct: 9, un: 17, at: '10 Dec 2026, 1:05 pm', iso: '2026-12-10' },
    { m: '007', g: 'Beauty and nails, said yes', sent: 6, dl: 6, b: 0, f: 0, op: 2, cu: 0, ct: 0, un: 0, at: '10 Dec 2026, 1:51 pm', iso: '2026-12-10' }
  ];
  // Every email on the list by how long ago she last visited (Client Book copy dated 21 Oct 2026, counted 9 Dec 2026).
  var LAST = [
    { l: 'Last 12 months', n: 1477, lap: 444, ah: 372, reg: 487, nw: 165, bn: 9 },
    { l: '12 to 24 months', n: 648, lap: 635, ah: 5, reg: 8, nw: 0, bn: 0 },
    { l: 'Over 24 months', n: 33, lap: 26, ah: 3, reg: 4, nw: 0, bn: 0 },
    { l: 'No visit date', n: 11, lap: 2, ah: 1, reg: 6, nw: 2, bn: 0 }
  ];
  var EMAIL = [
    ['Subject', 'December, on rhythm'], ['Sender', 'updates@tararosesalon.com'], ['Replies go to', 'info@tararosesalon.com'], ['Sent from', 'OneSignal'],
    ['Messages', 'One template, December Newsletter 2026, sent as seven messages: (001) Main, (002) Booked ahead, (003) to (006) the four Stage 2 waves, (007) Beauty and nails who said yes.'],
    ['Parts', 'A note from Tara, Gift ideas (four), Tips, New this December, Top hair, Stylists, Beauticians, Journal'],
    ['Buttons', '22 buttons (21 different) open WhatsApp on +971 58 155 9679. Each message starts “Hi, I saw your December 2026 Newsletter,” and ends with what she wants.'],
    ['Opens the site', 'Top menu, Full terms, Confidence Mapping, two Journal posts, the four salon pages and the footer links.'],
    ['Unsubscribe', 'A link in the footer, handled by OneSignal.']
  ];
  var KIND = { wa: 'WhatsApp inquiry', web: 'Website', ig: 'Stylist Instagram', soc: 'Social', ml: 'In the email', un: 'Unsubscribe' };
  var LINKS = [
    ['Hair', 'web', 'Top menu', 1, 'Hair services page'], ['Treatments', 'web', 'Top menu', 1, 'Hair treatments page'], ['Journal', 'web', 'Top menu', 1, 'Journal'], ['Locations', 'web', 'Top menu', 1, 'Locations page'],
    ['Book a visit', 'wa', 'Opening', 1, 'I’d like to book a visit.'], ['See the gift edit', 'ml', 'Opening', 1, 'Jumps to Gift ideas in the email'],
    ['WhatsApp the Team', 'wa', 'Note and closing', 2, 'I’d like to chat to the team.'],
    ['Gift Vouchers', 'wa', 'Gift ideas', 1, 'I’d like to buy a gift voucher.'], ['Blow-dry Packages', 'wa', 'Gift ideas', 1, 'I’d like to gift a blow-dry package.'],
    ['Treatment Packages', 'wa', 'Gift ideas', 1, 'I’d like to gift a treatment package.'], ['Beauty Packages', 'wa', 'Gift ideas', 1, 'I’d like to know more about the Mix and Match beauty package.'],
    ['Gift your friend', 'wa', 'Gift ideas', 1, 'I’d like to know more about the refer a friend offer.'], ['Choose her gift', 'wa', 'Gift ideas', 1, 'I’d like help choosing a gift.'],
    ['Full terms', 'web', 'Gift ideas', 1, 'The Hair Rhythm terms page'],
    ['Book your Tone Reset', 'wa', 'Hair Rhythm', 1, 'I’d like to book a Tone Reset from The Hair Rhythm.'], ['Start my consultation', 'wa', 'Keratin and smoothing', 1, 'I’d like to start a Keratin & Smoothing consultation.'],
    ['Not sure which is you?', 'web', 'Stylists', 2, 'Confidence Mapping page'],
    ['Book with Lizanie', 'wa', 'Stylists', 1, 'I’m interested to book an appointment with Lizanie.'], ['Book with Simon', 'wa', 'Stylists', 1, 'I’m interested to book an appointment with Simon.'],
    ['Book with Vicki', 'wa', 'Stylists', 1, 'I’m interested to book an appointment with Vicki.'], ['Book with Kate', 'wa', 'Stylists', 1, 'I’m interested to book an appointment with Kate.'],
    ['Book with Nikki', 'wa', 'Stylists', 1, 'I’m interested to book an appointment with Nikki.'], ['Book with Jeida', 'wa', 'Stylists', 1, 'I’m interested to book an appointment with Jeida.'],
    ['Book your favourite hairstylist', 'wa', 'Stylists', 1, 'I saw Lizanie, Simon, Vicki, Kate, Nikki and Jeida in it. Can you recommend the best one for me?'],
    ['@lizaniejacobsz_hair', 'ig', 'Stylists', 1, 'Instagram'], ['@semon.hairstyle', 'ig', 'Stylists', 1, 'Instagram'], ['@vickitaylor_hair', 'ig', 'Stylists', 1, 'Instagram'],
    ['@katesirik', 'ig', 'Stylists', 1, 'Instagram'], ['@hairbynikki.na', 'ig', 'Stylists', 1, 'Instagram'], ['@jeida11', 'ig', 'Stylists', 1, 'Instagram'],
    ['Book with Arni', 'wa', 'Beauticians', 1, 'I’m interested to book an appointment with Arni.'], ['Book with Mimi', 'wa', 'Beauticians', 1, 'I’m interested to book an appointment with Mimi.'],
    ['Book with Shine', 'wa', 'Beauticians', 1, 'I’m interested to book an appointment with Shine.'],
    ['Book your favourite beautician', 'wa', 'Beauticians', 1, 'I saw Arni, Mimi and Shine in it. Can you recommend the best one for me?'],
    ['@nailsby_rni13', 'ig', 'Beauticians', 1, 'Instagram'], ['@beauty_bymimi15', 'ig', 'Beauticians', 1, 'Instagram'], ['@beauty_by_shineshine', 'ig', 'Beauticians', 1, 'Instagram'],
    ['How to look after blonde in the UAE', 'web', 'Journal', 3, 'Journal post, picture, title and Read more'], ['Treatments: the Full Loop explained', 'web', 'Journal', 3, 'Journal post, picture, title and Read more'],
    ['Al Quoz', 'web', 'Salons', 1, 'Salon page'], ['Motor City', 'web', 'Salons', 1, 'Salon page'], ['Khalifa City A', 'web', 'Salons', 1, 'Salon page'], ['Mamsha Al Saadiyat', 'web', 'Salons', 1, 'Salon page'],
    ['Instagram, Tara Rose Salon', 'soc', 'Footer', 1, 'Instagram'], ['Facebook, Tara Rose Salon', 'soc', 'Footer', 1, 'Facebook'], ['Website', 'web', 'Footer', 1, 'Home page'], ['Unsubscribe', 'un', 'Footer', 1, 'Handled by OneSignal']
  ].map(function (a) { return { nm: a[0], kd: KIND[a[1]], k: a[1], pt: a[2], pl: a[3], ds: a[4] }; });
  var TASKS = [
    ['Rule on the 182 held', 'Kate', 'Name match uncertain or a shared email. Not imported. Import, drop, or fix in Phorest first.'],
    ['Find out why only 6 people clicked', 'Kate', '1,733 delivered, 6 clickers. OneSignal does not count per link, so count the WhatsApp chats in respond.io by their first message.'],
    ['Look at the 218 that bounced', 'Kate', 'The lapsed wave bounced 13.7%, twice the others. Decide which to fix in Phorest and which to drop.'],
    ['Check the 13 who unsubscribed', 'Kate', '4 from Main, 1 from Booked ahead, 8 from Lapsed. None reported spam. Lapsed is 1.18%, the highest rate.'],
    ['Fix 23 addresses in Phorest', 'Reception', 'A list with the likely correct address is ready. 6 of them said yes.'],
    ['Test the WhatsApp buttons', 'Kate', 'One test per button type on a phone. The chats land on the call centre number in respond.io, and the count on this page comes from a respond.io tag (nl-dec-2026) plus a daily read of the chats after 4 pm.'],
    ['First reply is stopped', 'Kate', 'The workflow “December 2026 newsletter - button replies” was stopped on 23 Dec 2026 because it had no holiday check. To use it again after 1 Jan, publish it in respond.io, test one button from each group, and set REPLY_LIVE back to true on this page.']
  ];

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var n0 = function (v) { return Math.round(Number(v) || 0).toLocaleString('en-GB'); };
  var pf = function (a, b) { return b ? (Math.round(1000 * a / b) / 10).toFixed(1) + '%' : '0.0%'; };
  var sum = function (l, k) { return l.reduce(function (a, r) { return a + (Number(r[k]) || 0); }, 0); };
  var plain = function (v) { return Number(v) ? n0(v) : '<span class="ad-zero">0</span>'; };
  var col = function (k, l, t, raw, disp, cell) { return { k: k, l: l, t: t, raw: raw, disp: disp, cell: cell }; };
  var Ts = {}, HK = 'tot', AK = 'what';

  function make(id, rows, cols, extra) {
    if (typeof TRSheet === 'undefined' || !document.getElementById(id)) return null;
    var old = Ts[id], T = TRSheet.table(Object.assign({ id: id, el: '#' + id, rows: function () { return rows; }, cols: cols, limit: 10 }, extra || {}));
    T.sort = old ? old.sort : null; if (old) T.f = old.f;
    Ts[id] = T; T.draw(); return T;
  }
  var pg = function (id, noun) { return function (T, rows) { TRSheet.pager('#' + id + 'Pg', T, rows, noun); }; };
  var tot = { sent: sum(MSG, 'sent'), dl: sum(MSG, 'dl'), b: sum(MSG, 'b'), f: sum(MSG, 'f'), op: sum(MSG, 'op'), cu: sum(MSG, 'cu'), ct: sum(MSG, 'ct'), un: sum(MSG, 'un') };

  function tables() {
    make('dnSeg', SEG, [
      col('g', 'Group', 'txt', function (r) { return r.g; }, function (r) { return r.g; }, function (r) { return '<b>' + esc(r.g) + '</b><span class="pd-sub">' + esc(r.what) + '</span>'; }),
      col('sg', 'Stage', 'txt', function (r) { return r.stage ? 'Stage ' + r.stage : 'Not in a stage'; }, function (r) { return r.stage ? 'Stage ' + r.stage : 'Not in a stage'; }, function (r) { return r.stage ? 'Stage ' + r.stage : 'Not in a stage'; }),
      col('n', 'Emails', 'num', function (r) { return r.n; }, function (r) { return String(r.n); }, function (r) { return n0(r.n); }),
      col('sent', 'Sent', 'num', function (r) { return r.sent; }, function (r) { return String(r.sent); }, function (r) { return plain(r.sent); }),
      col('msg', 'Message', 'txt', function (r) { return r.msg ? '(' + r.msg + ')' : 'None'; }, function (r) { return r.msg ? '(' + r.msg + ')' : 'None'; }, function (r) { return r.msg ? '(' + r.msg + ')' : 'None'; }),
      col('st', 'Status', 'txt', function (r) { return r.st; }, function (r) { return r.st; }, function (r) { return '<span class="ad-tag ' + (r.c === 'ok' ? 'ok' : '') + '">' + esc(r.st) + '</span>'; })],
      { total: function (rs) { return { g: '<b>Total sent</b>', sent: n0(sum(rs, 'sent')) }; } });
    make('dnLast', LAST, [
      col('l', 'Last visit', 'txt', function (r) { return r.l; }, function (r) { return r.l; }, function (r) { return '<b>' + esc(r.l) + '</b>'; }),
      col('n', 'Emails', 'num', function (r) { return r.n; }, function (r) { return String(r.n); }, function (r) { return n0(r.n); }),
      col('p', 'Share', 'num', function (r) { return r.n; }, function (r) { return pf(r.n, 2169); }, function (r) { return pf(r.n, 2169); }),
      col('lap', 'Lapsed', 'num', function (r) { return r.lap; }, function (r) { return String(r.lap); }, function (r) { return plain(r.lap); }),
      col('reg', 'Regular', 'num', function (r) { return r.reg; }, function (r) { return String(r.reg); }, function (r) { return plain(r.reg); }),
      col('ah', 'Booked ahead', 'num', function (r) { return r.ah; }, function (r) { return String(r.ah); }, function (r) { return plain(r.ah); }),
      col('nw', 'New', 'num', function (r) { return r.nw; }, function (r) { return String(r.nw); }, function (r) { return plain(r.nw); }),
      col('bn', 'Beauty and nails', 'num', function (r) { return r.bn; }, function (r) { return String(r.bn); }, function (r) { return plain(r.bn); })],
      { total: function (rs) { return { l: '<b>Total</b>', n: n0(sum(rs, 'n')), p: '100.0%', lap: n0(sum(rs, 'lap')), reg: n0(sum(rs, 'reg')), ah: n0(sum(rs, 'ah')), nw: n0(sum(rs, 'nw')), bn: n0(sum(rs, 'bn')) }; } });
    var num = function (k, l, f) { return col(k, l, 'num', function (r) { return f ? f(r) : r[k]; }, function (r) { return String(f ? f(r) : r[k]); }, function (r) { return f ? pf(f(r) * 1000, 1000) : plain(r[k]); }); };
    make('dnMsg', MSG, [
      col('m', 'Message', 'txt', function (r) { return '(' + r.m + ')'; }, function (r) { return '(' + r.m + ')'; }, function (r) { return '<b>(' + esc(r.m) + ')</b><span class="pd-sub">' + esc(r.g) + '</span>'; }),
      col('at', 'Sent', 'date', function (r) { return r.iso; }, function (r) { return r.at; }, function (r) { return esc(r.at); }),
      num('sent', 'Emails'), num('dl', 'Delivered'), num('b', 'Bounced'), num('f', 'Failed'),
      col('br', 'Bounce rate', 'num', function (r) { return r.b / r.sent; }, function (r) { return pf(r.b, r.sent); }, function (r) { return pf(r.b, r.sent); }),
      num('op', 'Opened'),
      col('or', 'Open rate', 'num', function (r) { return r.op / r.dl; }, function (r) { return pf(r.op, r.dl); }, function (r) { return pf(r.op, r.dl); }),
      num('cu', 'Clicked'), num('ct', 'Clicks'), num('un', 'Unsubscribed')],
      { total: function (rs) { var s = sum(rs, 'sent'), d = sum(rs, 'dl'), b = sum(rs, 'b'), o = sum(rs, 'op'); return { m: '<b>Total</b>', sent: n0(s), dl: n0(d), b: n0(b), f: n0(sum(rs, 'f')), br: pf(b, s), op: n0(o), or: pf(o, d), cu: n0(sum(rs, 'cu')), ct: n0(sum(rs, 'ct')), un: n0(sum(rs, 'un')) }; } });
    make('dnClk', LINKS, [
      col('nm', 'Button or link', 'txt', function (r) { return r.nm; }, function (r) { return r.nm; }, function (r) { return '<b>' + esc(r.nm) + '</b><span class="pd-sub">' + esc(r.k === 'wa' ? 'Her message: ' + r.ds : r.ds) + '</span>'; }),
      col('kd', 'Kind', 'txt', function (r) { return r.kd; }, function (r) { return r.kd; }, function (r) { return esc(r.kd); }),
      col('pt', 'Part of the email', 'txt', function (r) { return r.pt; }, function (r) { return r.pt; }, function (r) { return esc(r.pt); }),
      col('pl', 'Placed', 'num', function (r) { return r.pl; }, function (r) { return String(r.pl); }, function (r) { return String(r.pl); }),
      col('wa', 'Chats', 'num', function (r) { return waFor(r); }, function (r) { return r.k === 'wa' ? String(waFor(r)) : ''; }, function (r) { return r.k === 'wa' ? plain(waFor(r)) : ''; })],
      { after: pg('dnClk', 'buttons and links') });
  }

  // ── the cards under the page ──────────────────────────────────────────────────────────────────────────
  var HOW = {
    tot: ['Sent and delivered', 'Sent is every email OneSignal handed on. Delivered is what reached an inbox.', function () { return n0(tot.dl) + ' of ' + n0(tot.sent); }, 'The rest bounced or failed: ' + n0(tot.b) + ' bounced, ' + n0(tot.f) + ' failed.'],
    open: ['Open rate', 'Opened is people, counted once, as a share of delivered.', function () { return n0(tot.op) + ' of ' + n0(tot.dl) + ' is ' + pf(tot.op, tot.dl); }, 'Some mail apps open an email before she does, so this reads high.'],
    clk: ['Clicks', 'OneSignal counts a person once for Clicked, and every tap for Clicks.', function () { return n0(tot.cu) + ' people, ' + n0(tot.ct) + ' clicks'; }, 'OneSignal counts per message, not per button. A WhatsApp chat is what shows the button.'],
    rep: ['After she taps a button', 'The chat opens on the call centre number with her message typed. respond.io tags it nl-dec-2026 (that is what the chat count reads). Then a second workflow adds a group tag and sends one short first reply, once, inside opening hours only.',
      function () { return REPLY_LIVE ? 'Live' : 'Stopped 23 Dec'; },
      'Groups: gift (nl-gift), book or chat to the team (nl-book), a named stylist or beautician (nl-stylist), recommend me one (nl-recommend). Opening hours are 8:55 am to 8 pm, Dubai, every day. Outside them the away message already answers, so she never gets two. ' + (REPLY_LIVE ? '' : 'The reply workflow was stopped on 23 Dec 2026, before the holiday closure, so this first reply is no longer sent. The nl-dec-2026 tag still goes on. ') + 'The group tags are not added to the 1,987 who got the email, only to chats that open from a button.']
  };
  var ABOUT = {
    what: ['What it is', 'The December on rhythm newsletter, sent from OneSignal in stages: clients who said yes first, then four waves of clients who never answered.', 'Nothing on this page sends an email.'],
    data: ['Where the numbers come from', READ + '. Group counts are from the import file and the Client Book copy of 9 Dec 2026.', 'A snapshot, not a live feed. It does not update on its own.'],
    who: ['Who sees it', 'Level 3 and up. Counts only: no names or email addresses are on this page.', 'The emails behind a number are in OneSignal.']
  };

  function cards() {
    var h = document.getElementById('dnHow'), a = document.getElementById('dnAbout'); if (!h || !a) return;
    h.innerHTML = '<div class="dn-pick" role="group" aria-label="Which figure">' + Object.keys(HOW).map(function (k) { return '<button type="button" class="ad-btn" data-dnhow="' + k + '" aria-pressed="' + (k === HK) + '">' + HOW[k][0] + '</button>'; }).join('') + '</div>'
      + '<div class="ad-card dn-card"><b>' + HOW[HK][0] + '</b><p class="ad-sub">' + HOW[HK][1] + '</p><div class="dn-big">' + HOW[HK][2]() + '</div><p class="ad-sub">' + HOW[HK][3] + '</p></div>';
    a.innerHTML = '<div class="dn-pick" role="group" aria-label="About this page">' + Object.keys(ABOUT).map(function (k) { return '<button type="button" class="ad-btn" data-dnabout="' + k + '" aria-pressed="' + (k === AK) + '">' + ABOUT[k][0] + '</button>'; }).join('') + '</div>'
      + '<div class="ad-card dn-card"><b>' + ABOUT[AK][0] + '</b><p class="ad-sub">' + ABOUT[AK][1] + '</p><p class="ad-sub">' + ABOUT[AK][2] + '</p></div>';
  }

  var RAIL = [['dn-1', '1 Who gets it'], ['dn-2', '2 When she last visited'], ['dn-3', '3 The email'], ['dn-4', '4 Results'], ['dn-res', '4b What it led to'], ['dn-5', '5 What they clicked and asked about'], ['dn-6', '6 Before the next send']];
  function rail(on) {
    var shell = document.getElementById('dnShell'), side = document.getElementById('dnSide'); if (!shell || !side) return;
    shell.classList.toggle('rv-norail', !on);
    var nav = side.querySelector('.side-nav'); if (!nav) return;
    if (on && !nav.dataset.sig) {
      nav.dataset.sig = '1';
      nav.innerHTML = '<div class="side-k">On this page</div>' + RAIL.map(function (r) { return '<a href="#' + r[0] + '" onclick="lgJump(event,\'' + r[0] + '\')">' + r[1] + '</a>'; }).join('');
    }
    if (typeof spy === 'function') spy();
  }
  // The tables' heading rows stick just under the masthead (and under the "On this page" chips where they show), read from the page (the same as the Campaigns Directory).
  function offsets() {
    var side = document.getElementById('dnSide'), nav = side && side.querySelector('.side-nav');
    var chips = side && nav && nav.offsetParent && getComputedStyle(side).position === 'sticky' && getComputedStyle(nav).display === 'flex' ? side : null;
    var top = chips ? parseFloat(getComputedStyle(chips).top) || 0 : (parseInt(getComputedStyle(document.documentElement).getPropertyValue('--topbar-cond-h'), 10) || 104);
    document.documentElement.style.setProperty('--sx-top', (top + (chips ? chips.offsetHeight : 0)) + 'px');
  }

  function section(id, title, learn, watch, body) {
    return '<section class="ad-card" id="' + id + '"><h2>' + title + '</h2><p class="ad-sub"><b>What is this?</b> ' + learn + '</p><p class="ad-sub"><b>What to watch.</b> ' + watch + '</p>' + body + '</section>';
  }
  var phone = function (id) { return '<button type="button" class="ad-btn ad-phone" data-sxcm="' + id + '" aria-label="Sort and filter">Sort or filter</button>'; };
  // Visual or Table on every table section (Kate, 11 Dec 2026: "visual | table toggle buttons pls"). The visual is bars from the same rows as the table. A bar lifts, glows and
  // answers on hover or tap through the shared js/bar-hover.js (the row carries data-bh and its own sentence in data-tip), so this page draws no card of its own. Both views are drawn; the one not chosen is hidden, and the table is drawn again when it is chosen.
  var VW = { dnSeg: 'visual', dnLast: 'visual', dnMsg: 'visual', dnRes: 'visual', dnClk: 'visual' };
  var seg = function (id) { return '<div class="dn-seg" role="group" aria-label="View">' + [['visual', 'Visual'], ['table', 'Table']].map(function (m) { return '<button type="button" data-dnview="' + id + ':' + m[0] + '" aria-pressed="' + (VW[id] === m[0]) + '">' + m[1] + '</button>'; }).join('') + '</div>'; };
  var tbl = function (id, fn, pager, vis) {
    return '<div class="dn-bar">' + seg(id) + (typeof rexButtons === 'function' ? rexButtons(fn) : '') + '</div>'
      + '<div class="dn-view" id="' + id + 'V"' + (VW[id] === 'visual' ? '' : ' hidden') + '>' + vis + '</div>'
      + '<div class="dn-view" id="' + id + 'W"' + (VW[id] === 'table' ? '' : ' hidden') + '><div>' + phone(id) + '<table id="' + id + '"></table></div>' + (pager ? '<div id="' + id + 'Pg"></div>' : '') + '</div>';
  };
  function vleg(items) { return '<div class="dn-vleg">' + items.map(function (a) { return '<span><i class="' + a[0] + '"></i>' + a[1] + '</span>'; }).join('') + '</div>'; }
  function vbar(pct, segs) { return '<div class="dn-vbar" data-bh-fill style="width:' + Math.max(pct, 2).toFixed(2) + '%">' + segs.filter(function (a) { return a[0] > 0; }).map(function (a) { return '<i class="' + a[1] + '" style="flex:' + a[0] + ' 1 0"></i>'; }).join('') + '</div>'; }
  function vrow(label, sub, track, fig, sub2, tip) {
    return '<div class="dn-vrow" tabindex="0" data-bh data-bh-multi data-tip="' + esc(tip) + '"><div class="dn-vl"><b>' + label + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div><div class="dn-vt">' + track + '</div><div class="dn-vf"><b>' + fig + '</b>' + (sub2 ? '<span>' + sub2 + '</span>' : '') + '</div></div>';
  }
  function visSeg() {
    var max = Math.max.apply(null, SEG.map(function (r) { return r.n; }));
    return vleg([['v1', 'Sent'], ['v3', 'Held back'], ['v6', 'Left out']]) + [[1, 'Stage 1: said yes to marketing'], [2, 'Stage 2: never answered Phorest marketing'], [0, 'Left out of the import']].map(function (g) {
      var rs = SEG.filter(function (r) { return r.stage === g[0]; }); if (!rs.length) return '';
      return '<h3 class="dn-vh">' + g[1] + '</h3>' + rs.map(function (r) {
        var tip = r.g + ': ' + n0(r.n) + ' emails. ' + (r.sent ? n0(r.sent) + ' sent as message (' + r.msg + '). ' + r.st + '.' : r.st + '. ' + r.what);
        return vrow(esc(r.g), esc(r.sent ? r.st + ', message (' + r.msg + ')' : r.st), vbar(100 * r.n / max, [[r.sent, 'v1'], [r.n - r.sent, r.stage === 0 ? 'v6' : 'v3']]), n0(r.n), 'emails', tip);
      }).join('');
    }).join('');
  }
  function visLast() {
    var max = Math.max.apply(null, LAST.map(function (r) { return r.n; }));
    return vleg([['v1', 'Lapsed'], ['v2', 'Regular'], ['v3', 'Booked ahead'], ['v5', 'New'], ['v4', 'Beauty and nails']]) + LAST.map(function (r) {
      var tip = r.l + ': ' + n0(r.n) + ' emails, ' + pf(r.n, 2169) + ' of the list. Lapsed ' + n0(r.lap) + ', Regular ' + n0(r.reg) + ', Booked ahead ' + n0(r.ah) + ', New ' + n0(r.nw) + ', Beauty and nails ' + n0(r.bn) + '.';
      return vrow(esc(r.l), '', vbar(100 * r.n / max, [[r.lap, 'v1'], [r.reg, 'v2'], [r.ah, 'v3'], [r.nw, 'v5'], [r.bn, 'v4']]), n0(r.n), pf(r.n, 2169), tip);
    }).join('');
  }
  function visMsg() {
    var max = Math.max.apply(null, MSG.map(function (r) { return r.sent; }));
    return vleg([['v1', 'Opened'], ['v5', 'Delivered, not opened'], ['v3', 'Bounced'], ['v4', 'Failed']]) + MSG.map(function (r) {
      var tip = '(' + r.m + ') ' + r.g + ': ' + n0(r.sent) + ' sent, ' + n0(r.dl) + ' delivered, ' + n0(r.op) + ' opened (' + pf(r.op, r.dl) + ' of delivered), ' + n0(r.b) + ' bounced, ' + n0(r.f) + ' failed. ' + n0(r.cu) + ' clicked, ' + n0(r.un) + ' unsubscribed.';
      return vrow('(' + r.m + ') ' + esc(r.g), esc(r.at), vbar(100 * r.sent / max, [[r.op, 'v1'], [r.dl - r.op, 'v5'], [r.b, 'v3'], [r.f, 'v4']]), n0(r.sent), pf(r.op, r.dl) + ' opened', tip);
    }).join('');
  }
  function visRes() {
    var rows = rsRows(), max = Math.max.apply(null, rows.map(function (r) { return r.sent; }).concat([1]));
    return vleg([['v1', 'Paid after the email'], ['v5', 'Not paid yet']]) + rows.map(function (r) {
      var tip = '(' + r.msg + ') ' + rsGroup(r.msg) + ': ' + n0(r.sent) + ' emails. ' + n0(r.wrote) + ' wrote in respond.io after it, ' + n0(r.booked) + ' booked, ' + n0(r.paid) + ' paid (AED ' + n0(r.rev) + '). Email only, not sent a WhatsApp blast: ' + n0(r.paid_solo) + ' paid (AED ' + n0(r.rev_solo) + ').';
      return vrow('(' + r.msg + ') ' + esc(rsGroup(r.msg)), n0(r.wrote) + ' wrote, ' + n0(r.booked) + ' booked', vbar(100 * r.sent / max, [[r.paid, 'v1'], [r.sent - r.paid, 'v5']]), n0(r.paid) + ' paid', 'AED ' + n0(r.rev), tip);
    }).join('');
  }
  function visClk() {
    var order = [], by = {}, KC = { wa: 'v1', web: 'v5', ig: 'v2', soc: 'v4', ml: 'v3', un: 'v6' }, KO = ['wa', 'web', 'ig', 'soc', 'ml', 'un'];
    LINKS.forEach(function (r) { if (!by[r.pt]) { by[r.pt] = { n: 0, k: {} }; order.push(r.pt); } by[r.pt].n += r.pl; by[r.pt].k[r.k] = (by[r.pt].k[r.k] || 0) + r.pl; });
    var max = Math.max.apply(null, order.map(function (p) { return by[p].n; }));
    return vleg(KO.map(function (k) { return [KC[k], KIND[k]]; })) + order.map(function (p) {
      var b = by[p], tip = p + ': ' + b.n + ' placed. ' + KO.filter(function (k) { return b.k[k]; }).map(function (k) { return KIND[k] + ' ' + b.k[k]; }).join(', ') + '.';
      return vrow(esc(p), '', vbar(100 * b.n / max, KO.map(function (k) { return [b.k[k] || 0, KC[k]]; })), String(b.n), 'placed', tip);
    }).join('');
  }

  window.renderDecNewsletter = function () {
    var el = document.getElementById('decNlContent'); if (!el) return;
    var ok = typeof TRS_LEVEL !== 'undefined' && typeof trsPageOpen === 'function' && trsPageOpen('decnewsletter', TRS_LEVEL, typeof TRS_EXTRA !== 'undefined' ? TRS_EXTRA : []);
    if (!ok) { el.innerHTML = '<div class="ad-state">This page is for Level 3 and up.</div>'; rail(false); return; }
    var cell = function (l, v, n) { return '<div><small>' + l + '</small><b>' + v + '</b><em>' + n + '</em></div>'; };
    var h = '<div class="ad-top"><div><h1 class="ad-t">The December newsletter has gone to ' + n0(tot.sent) + ' people. ' + n0(tot.cu) + ' have clicked. 182 are held back.</h1>'
      + '<p class="ad-sub">' + n0(2169) + ' unique emails on the list. ' + READ + '. A snapshot, not live.</p></div></div>';
    h += whyWall([
      ['Why this page', 'The newsletter goes out in stages, to different groups. This is the one place to see who got it, who is held, and what it did.'],
      ['Why now', 'All seven messages are out: Stage 1 on 9 Dec 2026, then Stage 2 and the six Beauty and nails clients on 10 Dec. This is the second read, about a day after the last send, and opens are still coming in.'],
      ['If we do nothing', 'Nobody asks why ' + n0(tot.dl) + ' delivered emails produced ' + tot.cu + ' clickers, and the 182 held addresses never get a ruling.']]);
    h += section('dn-1', '1 Who gets it', 'The groups the list is split into, how many emails each holds, and where each one is.',
      n0(tot.sent) + ' went out in seven messages. 182 are held back, and 23 addresses are left out until they are fixed.', tbl('dnSeg', 'dnlExportGroups', false, visSeg()));
    h += section('dn-2', '2 When she last visited', 'Every email on the list, by how long ago that client last came in.',
      n0(1477) + ' visited in the last 12 months, ' + n0(648) + ' in the 12 months before that. Lapsed is the biggest group.', tbl('dnLast', 'dnlExportLast', false, visLast()));
    h += section('dn-3', '3 The email', 'What she receives, and where every button takes her.',
      'Most buttons open WhatsApp with the ask already typed, so the chat shows what she inquired on.',
      '<div class="dn-kv">' + EMAIL.map(function (r) { return '<div><small>' + esc(r[0]) + '</small><span>' + esc(r[1]) + '</span></div>'; }).join('') + '</div>'
      // The email itself, as sent (Kate, 11 Dec 2026: "wala rin yung sample ng sent email, what it looks like, and all the pressable buttons in it"). The OneSignal template, unchanged
      // but for her unsubscribe link, in a frame. It holds no script. Every button is the real one.
      + '<div class="dn-mail"><div class="dn-mailbar"><div><b>The email as sent</b><span>Scroll inside it. Every button is the real one: a WhatsApp button opens a chat with the call centre with her message typed, so only press Send when you are testing.</span></div>'
      + '<a class="ad-btn" href="' + MAIL + '" target="_blank" rel="noopener">Open full size</a></div>'
      + '<iframe class="dn-mailframe" title="December 2026 newsletter, as sent" src="' + MAIL + '" loading="lazy"></iframe></div>');
    h += section('dn-4', '4 Results', 'What each message did. A snapshot from OneSignal.',
      n0(tot.cu) + ' people clicked (' + n0(tot.ct) + ' clicks) and ' + n0(tot.op) + ' opened. Lapsed bounced 13.7%, twice the other Stage 2 waves. ' + n0(tot.un) + ' unsubscribed and none reported spam.',
      '<div class="dn-nums">' + cell('Sent', n0(tot.sent), 'Seven messages, 9 and 10 Dec 2026') + cell('Delivered', n0(tot.dl), pf(tot.dl, tot.sent) + ' of sent')
      + cell('Bounced', n0(tot.b), pf(tot.b, tot.sent) + ' of sent, ' + tot.f + ' more failed') + cell('Opened', n0(tot.op), pf(tot.op, tot.dl) + ' of delivered. Mail apps can open early.')
      + cell('Clicked', n0(tot.cu), n0(tot.ct) + ' clicks in all, ' + pf(tot.cu, tot.dl) + ' of delivered') + cell('Unsubscribed', n0(tot.un), pf(tot.un, tot.dl) + ' of delivered, 0 spam reports')
      + '<div><small>Replied to the email</small><b id="dnRpN">' + rpCell()[0] + '</b><em id="dnRpNote">' + rpCell()[1] + '</em></div>'
      + '<div><small>Started a WhatsApp chat</small><b id="dnWaN">' + waCell()[0] + '</b><em id="dnWaNote">' + waCell()[1] + '</em></div></div>' + tbl('dnMsg', 'dnlExportMsg', false, visMsg()));
    // What the email led to (Kate, 17 Dec 2026): live counts from nl_results(), matched to Phorest and respond.io. See rsBody for what each figure means.
    h += section('dn-res', '4b What it led to', 'Everyone the email was sent to, matched to the salon’s own records: who wrote to us in respond.io, who booked and who paid after it arrived.',
      '<span id="dnResLine">Reading the salon records.</span>', '<div id="dnResBody">' + rsBody() + '</div>');
    h += section('dn-5', '5 What they clicked and asked about', 'Every button and link in the email. A WhatsApp button opens a chat that already says what she wants, so the chat shows what she inquired on.',
      '21 different WhatsApp buttons, each with its own first message, so a chat that starts “I’d like to buy a gift voucher” is one inquiry on that button. OneSignal counts clicks per message, not per link, so only the chats can say which button was tapped. ' + (REPLY_LIVE ? 'Each chat gets one short first reply in opening hours.' : 'The first reply per button group was stopped on 23 Dec 2026, before the holiday closure.') + ' <span id="dnWaLine">Counting the chats.</span>',
      tbl('dnClk', 'dnlExportLinks', true, visClk()));
    h += section('dn-6', '6 Before the next send', 'One line each, with who owns it. Dates are not set yet.', 'Nothing is booked yet. The 182 held and the click question come first.',
      '<ul class="dn-tasks">' + TASKS.map(function (t) { return '<li><b>' + esc(t[0]) + '</b><span>Owner ' + esc(t[1]) + '. ' + esc(t[2]) + '</span></li>'; }).join('') + '</ul>');
    h += '<section class="dn-mid" id="dn-how"><h2>How it is worked out</h2><div id="dnHow"></div></section><section class="dn-mid" id="dn-about"><h2>About this page</h2><div id="dnAbout"></div></section>';
    el.innerHTML = h;
    cards(); tables(); rail(true); offsets(); waPaint(); waLoad(); rpPaint(); rpLoad(); rsPaint(); rsLoad();
    if (!el.dataset.bound) {
      el.dataset.bound = '1';
      el.addEventListener('click', function (e) {
        var b = e.target.closest('[data-dnview]');
        if (b) {
          var p = b.dataset.dnview.split(':'), vid = p[0], vv = document.getElementById(vid + 'V'), vw = document.getElementById(vid + 'W');
          VW[vid] = p[1]; Array.prototype.forEach.call(b.parentNode.querySelectorAll('button'), function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          if (vv) vv.hidden = p[1] !== 'visual'; if (vw) vw.hidden = p[1] !== 'table';
          if (p[1] === 'table' && Ts[vid]) { Ts[vid].draw(); if (vid === 'dnClk') waPaint(); } return;
        }
        b = e.target.closest('[data-dnhow]'); if (b) { HK = b.dataset.dnhow; cards(); return; }
        b = e.target.closest('[data-dnabout]'); if (b) { AK = b.dataset.dnabout; cards(); }
      });
    }
  };
  window.addEventListener('resize', function () { var v = document.getElementById('view-decnewsletter'); if (v && v.style.display !== 'none') offsets(); });

  // ── the spreadsheet: one workbook, a tab per table (report-export.js, page-export.js) ───────────────────
  var sheet = function (name, title, cols, rows) { return { name: name, title: title, subtitle: READ + '. A snapshot, not live.', blocks: [{ cols: cols, rows: rows.map(function (r) { return { cells: r }; }) }] }; };
  var T = function (l) { return { label: l, fmt: 'text' }; }, N = function (l) { return { label: l, fmt: 'num' }; };
  window.dnlExportMsg = function () { return { name: 'newsletter-december-2026-messages', csv: 0, sheets: [dnMsgSheet()] }; };
  window.dnlExportGroups = function () { return { name: 'newsletter-december-2026-groups', csv: 0, sheets: [dnGroupSheet()] }; };
  window.dnlExportLast = function () { return { name: 'newsletter-december-2026-last-visit', csv: 0, sheets: [dnLastSheet()] }; };
  window.dnlExportLinks = function () { return { name: 'newsletter-december-2026-buttons', csv: 0, sheets: [dnLinkSheet()] }; };
  window.dnlExportRes = function () { return { name: 'newsletter-december-2026-what-it-led-to', csv: 0, sheets: [dnResSheet()] }; };
  window.dnlExport = function () { return { name: 'newsletter-december-2026', csv: 0, sheets: [dnMsgSheet(), dnGroupSheet(), dnLastSheet(), dnLinkSheet()].concat(RS.st === 'ok' ? [dnResSheet()] : []) }; };
  function dnResSheet() { return { name: 'What it led to', title: 'Newsletter, December 2026: what it led to', subtitle: 'Counted ' + dub(RS.d.at) + ' (Dubai). After the email, not because of it. Counts only.', blocks: [{ cols: [T('Message'), T('Group'), N('Emails'), N('In respond.io'), N('Wrote in respond.io'), N('Booked after'), N('Paid after'), N('Paid, AED'), N('Paid, email only'), N('Email only, AED')],
    rows: rsRows().map(function (r) { return { cells: ['(' + r.msg + ')', rsGroup(r.msg), r.sent, r.in_rio, r.wrote, r.booked, r.paid, r.rev, r.paid_solo, r.rev_solo] }; }) }] }; }
  function dnMsgSheet() { return sheet('Messages', 'Newsletter, December 2026: what each message did', [T('Message'), T('Group'), T('Sent'), N('Emails'), N('Delivered'), N('Bounced'), N('Failed'), N('Opened'), N('Clicked'), N('Clicks'), N('Unsubscribed')],
    MSG.map(function (r) { return ['(' + r.m + ')', r.g, r.at, r.sent, r.dl, r.b, r.f, r.op, r.cu, r.ct, r.un]; })); }
  function dnGroupSheet() { return sheet('Groups', 'Newsletter, December 2026: who gets it', [T('Group'), T('Stage'), N('Emails'), N('Sent'), T('Message'), T('Status')],
    SEG.map(function (r) { return [r.g, r.stage ? 'Stage ' + r.stage : 'Not in a stage', r.n, r.sent, r.msg ? '(' + r.msg + ')' : '', r.st]; })); }
  function dnLastSheet() { return sheet('Last visit', 'Newsletter, December 2026: when she last visited', [T('Last visit'), N('Emails'), N('Lapsed'), N('Regular'), N('Booked ahead'), N('New'), N('Beauty and nails')],
    LAST.map(function (r) { return [r.l, r.n, r.lap, r.reg, r.ah, r.nw, r.bn]; })); }
  function dnLinkSheet() { return sheet('Buttons', 'Newsletter, December 2026: every button and link', [T('Button or link'), T('Kind'), T('Part of the email'), N('Placed'), T('What it asks or opens'), N('WhatsApp chats since ' + WA_FROM)],
    LINKS.map(function (r) { return [r.nm, r.kd, r.pt, r.pl, r.ds, r.k === 'wa' && WA.st === 'ok' ? waFor(r) : '']; })); }
})();
