/* December smoothing blast: "Send from the site" panel (Kate, 11 Dec 2026). Level 5 only (the database checks it; anyone else sees one line).
   It talks to dec_send_* (migrations/dec_send.sql); the dec-send-worker edge function posts to respond.io. Counts only: no client name, phone or id is ever on this page.
   Everything starts OFF: sending off, dry run on, and the reply flow not marked as checked. A live wave needs all three changed by Kate, then the typed words SEND <how many>.
   The page (hub/dec-smoothing-blast.html) calls window.decSendHtml() where the Sending card goes and window.decSendBind() is wired by this file itself. */
(function () {
  'use strict';
  var SALONS = [['SAA', 'Saadiyat'], ['KCA', 'Khalifa City A'], ['MC', 'Motor City'], ['AQ', 'Al Quoz']];
  var GROUPS = [['smoothing', 'Smoothing'], ['lapsed', 'Lapsed'], ['regular', 'Regular blow-dry'], ['single', 'One blow-dry']];
  var DS = { aud: null, audBusy: false, info: null, na: false, loading: false, busy: false, err: '', sal: null, grp: null, prev: null, ask: null, typed: '', test: null, note: '', timer: null, some: false, more: false };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function n(x) { return Number(x || 0).toLocaleString('en-GB'); }
  function client() { return window.TRSAuth && window.TRSAuth.client ? window.TRSAuth.client() : null; }
  async function rpc(name, args) { var c = client(); if (!c) throw new Error('Not signed in'); var r = await c.rpc(name, args || {}); if (r.error) throw new Error(r.error.message); return r.data; }
  function redraw() { if (typeof window.render === 'function') window.render(true); }
  function hm(min) { var h = Math.floor(min / 60), m = min % 60, ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return h + (m ? ':' + (m < 10 ? '0' : '') + m : '') + ' ' + ap; }
  function salName(c) { for (var i = 0; i < SALONS.length; i++) if (SALONS[i][0] === c) return SALONS[i][1]; return 'All salons'; }
  function grpName(c) { for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i][0] === c) return GROUPS[i][1]; return 'All groups'; }
  function waveName() { return salName(DS.sal) + (DS.sal ? '' : '') + ', ' + grpName(DS.grp).toLowerCase(); }

  async function load(quiet) {
    if (DS.loading) return;
    DS.loading = true;
    try { DS.info = await rpc('dec_send_info'); DS.na = false; DS.err = ''; }
    catch (e) { var m = String(e.message || e); if (/Level 5/i.test(m)) DS.na = true; else if (!DS.info) { DS.na = false; DS.err = m; } }
    DS.loading = false;
    var typing = document.activeElement && document.activeElement.id === 'dsTyped';
    if (!quiet) redraw(); else if (DS.info && !typing) redraw();
    arm();
    if (DS.info && !DS.na && !DS.aud) loadAud();
  }
  function arm() {   // look again every 20 seconds while the card is on the page (the status banner stays true)
    if (DS.timer) clearTimeout(DS.timer);
    if (DS.info && !DS.na) DS.timer = setTimeout(function () { if (document.getElementById('dsSnd')) load(true); else arm(); }, 20000);
  }
  async function loadAud() {
    if (DS.audBusy) return; DS.audBusy = true;
    try { DS.aud = await rpc('dec_send_audience'); } catch (e) { if (!DS.aud) DS.err = String(e.message || e); }
    DS.audBusy = false;
    var typing = document.activeElement && document.activeElement.id === 'dsTyped';
    if (!typing) redraw();
  }
  async function call(fn, args, after) {
    if (DS.busy) return; DS.busy = true; DS.err = ''; redraw();
    try { var r = await rpc(fn, args); if (r && r.cells && r.dry_run != null) DS.info = r; else await load(true); if (after) after(r); }
    catch (e) { DS.err = String(e.message || e); }
    DS.busy = false; redraw(); arm();
  }

  function chip(label, cls) { return '<span class="chip' + (cls ? ' ' + cls : '') + '">' + esc(label) + '</span>'; }
  function btn(act, label, extra) { return '<button type="button" class="nvb-btn' + ((extra && extra.pri) ? ' pri' : '') + ((extra && extra.red) ? ' ds-red' : '') + '" data-ds="' + act + '"' + ((extra && extra.off) ? ' disabled' : '') + '>' + esc(label) + '</button>'; }

  // The big status line at the top of the card, in plain words. Read only: it works from what dec_send_info already returns.
  function sums() {
    var t = { sent: 0, queued: 0, failed: 0, skipped: 0, stop: 0 };
    ((DS.info && DS.info.cells) || []).forEach(function (c) { t.sent += Number(c.sent || 0); t.queued += Number(c.queued || 0); t.failed += Number(c.failed || 0); t.skipped += Number(c.skipped || 0); t.stop += Number(c.stop || 0); });
    return t;
  }
  function dubaiTime(ts) { try { return new Date(ts).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dubai', hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase(); } catch (e) { return ''; } }
  function statusHtml() {
    var i = DS.info, t = sums(), dm = Number(i.dubai_min || 0), sm = Number(i.slot_minutes || 30), word, cls = '', sub = '';
    var dry = ((i.dry_cells || []).reduce(function (a, c) { return a + Number(c.n || 0); }, 0));
    if (i.paused) { word = 'PAUSED'; cls = 'bad'; sub = i.paused_reason ? esc(i.paused_reason) : 'Nothing goes until you resume.'; }
    else if (i.dry_run) { word = 'DRY RUN: nothing goes to any client'; cls = 'warn'; sub = dry ? n(dry) + ' dry rows in the queue.' : ''; }
    else if (!i.enabled) { word = 'SENDING IS OFF'; cls = 'warn'; sub = t.queued ? n(t.queued) + ' waiting, they go when sending is switched on.' : ''; }
    else if (!t.queued) { word = 'NOT SENDING: nothing queued'; }
    else if (dm < i.min_from) { word = 'OUTSIDE HOURS: starts ' + hm(i.min_from); cls = 'warn'; sub = n(t.queued) + ' waiting.'; }
    else if (dm >= i.min_to) { word = 'OUTSIDE HOURS: starts tomorrow ' + hm(i.min_from); cls = 'warn'; sub = n(t.queued) + ' waiting.'; }
    else {
      var nx = Math.floor(dm / sm) * sm + sm;
      word = 'RUNNING: ' + n(t.sent) + ' sent, ' + n(t.queued) + ' waiting, ' + (nx < i.min_to ? 'next batch at ' + hm(nx) + ' Dubai' : 'last batch of the day running');
      cls = 'ok';
    }
    var last = i.last_sent ? ' · last message sent at ' + esc(dubaiTime(i.last_sent)) : '';
    return '<div class="ds-st ' + cls + '" role="status" aria-live="polite"><b>' + word + '</b>' + (sub ? '<span>' + sub + '</span>' : '') +
      '<span>' + n(t.sent) + ' sent · ' + n(t.queued) + ' waiting · ' + n(t.failed) + ' failed · ' + n(t.skipped) + ' skipped · ' + n(t.stop) + ' STOP' + last + '</span></div>';
  }
  function totalGo() { var a = DS.aud; if (!a) return null; var g = 0; (a.cells || []).forEach(function (c) { g += Number(c.go || 0); }); return g; }
  function pickRow(kind, list, cur, allLabel) {
    var h = '<button type="button" class="ds-pk' + (cur ? '' : ' on') + '" data-ds="pick:' + kind + ':" aria-pressed="' + (cur ? 'false' : 'true') + '">' + esc(allLabel) + '</button>';
    list.forEach(function (x) { h += '<button type="button" class="ds-pk' + (cur === x[0] ? ' on' : '') + '" data-ds="pick:' + kind + ':' + x[0] + '" aria-pressed="' + (cur === x[0] ? 'true' : 'false') + '">' + esc(x[1]) + '</button>'; });
    return h;
  }
  function cellOf(s, g) { var cs = (DS.info && DS.info.cells) || []; for (var i = 0; i < cs.length; i++) if (cs[i].s === s && cs[i].g === g) return cs[i]; return null; }
  function progressHtml() {
    var any = ((DS.info && DS.info.cells) || []).length > 0;
    if (!any) return '<p class="nvb-small">Nothing has been queued for real yet.</p>';
    var h = '<div class="ds-prog" role="table" aria-label="Sent so far by salon and group"><div class="ds-pr ds-ph" role="row"><span role="columnheader">Salon</span>';
    GROUPS.forEach(function (g) { h += '<span role="columnheader">' + esc(g[1]) + '</span>'; });
    h += '</div>';
    SALONS.forEach(function (s) {
      h += '<div class="ds-pr" role="row"><span role="rowheader"><b>' + esc(s[1]) + '</b></span>';
      GROUPS.forEach(function (g) {
        var c = cellOf(s[0], g[0]), t = '';
        if (c) { var bits = []; if (c.sent) bits.push(n(c.sent) + ' sent'); if (c.queued) bits.push(n(c.queued) + ' waiting'); if (c.failed) bits.push(n(c.failed) + ' failed'); if (c.skipped) bits.push(n(c.skipped) + ' skipped'); if (c.stop) bits.push(n(c.stop) + ' STOP'); t = bits.join(', '); }
        h += '<span role="cell" data-l="' + esc(g[1]) + '">' + (t ? esc(t) : '<i>none</i>') + '</span>';
      });
      h += '</div>';
    });
    return h + '</div>';
  }
  function audienceHtml() {
    var i = DS.info, a = DS.aud;
    if (!a) return '<div class="ds-wave"><h4>Who goes</h4><p class="nvb-small">Counting the audience…</p></div>';
    var T = { std: 0, booked: 0, base: 0, gap: 0, other: 0, go: 0 };
    (a.cells || []).forEach(function (c) { ['std', 'booked', 'base', 'gap', 'other', 'go'].forEach(function (k) { T[k] += Number(c[k] || 0); }); });
    var bk = !!a.include_booked, gp = !!a.gap_rule;
    var h = '<div class="ds-wave"><h4>Who goes</h4><div class="ds-aud-big"><b>' + n(T.go) + '</b> clients would get it if a wave of everyone were queued now.</div>' +
      '<p class="nvb-small">The saved list has ' + n(T.std + T.booked) + ' (' + n(T.std) + ' plus ' + n(T.booked) + ' with a booking from the day it was built). Booked ahead are <b>' + (bk ? 'in' : 'out') + '</b>. ' +
      'The 14-day gap rule is <b>' + (gp ? 'on' : 'off') + '</b>: it ' + (gp ? 'removes ' : 'would remove ') + '<b>' + n(T.gap) + '</b> who were messaged in the last 14 days. ' +
      'The last checks (opted out, not on WhatsApp, messaged in the last 24 hours, no usable name) remove <b>' + n(T.other) + '</b>.</p>' +
      '<div class="nvb-sbtns">' + btn('booked', bk ? 'Booked ahead: IN (' + n(T.booked) + '). Tap to leave out' : 'Booked ahead: OUT. Tap to include ' + n(T.booked), { off: DS.busy }) +
      btn('gap', gp ? '14-day gap rule: ON. Tap to switch off' : '14-day gap rule: OFF. Tap to switch on', { off: DS.busy }) + '</div>';
    h += '<div class="ds-prog ds-aud" role="table" aria-label="Who goes, by salon and group"><div class="ds-pr ds-ph" role="row"><span>Salon</span>';
    GROUPS.forEach(function (g) { h += '<span>' + esc(g[1]) + '</span>'; });
    h += '<span>Total</span></div>';
    function cellTxt(go, gap) { return n(go) + (gap ? ' <small>(gap ' + n(gap) + ')</small>' : ''); }
    SALONS.forEach(function (s) {
      var row = '', tg = 0, tgap = 0;
      GROUPS.forEach(function (g) {
        var c = (a.cells || []).filter(function (x) { return x.s === s[0] && x.g === g[0]; })[0] || { go: 0, gap: 0 };
        tg += Number(c.go || 0); tgap += Number(c.gap || 0);
        row += '<span data-l="' + esc(g[1]) + '">' + cellTxt(c.go, c.gap) + '</span>';
      });
      h += '<div class="ds-pr" role="row"><span><b>' + esc(s[1]) + '</b></span>' + row + '<span data-l="Total"><b>' + cellTxt(tg, tgap) + '</b></span></div>';
    });
    var frow = '';
    GROUPS.forEach(function (g) {
      var go = 0, gap = 0; (a.cells || []).forEach(function (x) { if (x.g === g[0]) { go += Number(x.go || 0); gap += Number(x.gap || 0); } });
      frow += '<span data-l="' + esc(g[1]) + '">' + cellTxt(go, gap) + '</span>';
    });
    h += '<div class="ds-pr ds-pt" role="row"><span><b>All salons</b></span>' + frow + '<span data-l="Total"><b>' + cellTxt(T.go, T.gap) + '</b></span></div></div>';
    h += '<p class="nvb-small">Each cell is who goes now. "gap" is how many of that cell the 14-day rule ' + (gp ? 'removed' : 'would remove') + '.</p></div>';
    return h;
  }
  function previewHtml() {
    var p = DS.prev; if (!p) return '';
    var h = '<div class="ds-prev"><h4>Dry run: ' + esc(salName(p.salon)) + ', ' + esc(grpName(p.grp).toLowerCase()) + '</h4><p><b>' + n(p.ok) + '</b> would get the message now, <b>' + n(p.total - p.ok) + '</b> would be left out by the last checks. Nothing was queued.</p>';
    h += '<div class="ds-prog" role="table"><div class="ds-pr ds-ph" role="row"><span>Salon</span>';
    GROUPS.forEach(function (g) { h += '<span>' + esc(g[1]) + '</span>'; });
    h += '</div>';
    SALONS.forEach(function (s) {
      var row = '', has = false;
      GROUPS.forEach(function (g) {
        var c = (p.cells || []).filter(function (x) { return x.s === s[0] && x.g === g[0]; })[0];
        if (c) has = true;
        row += '<span data-l="' + esc(g[1]) + '">' + (c ? n(c.n) + (c.out ? ' <small>(' + n(c.out) + ' out)</small>' : '') : '<i>none</i>') + '</span>';
      });
      if (has) h += '<div class="ds-pr" role="row"><span><b>' + esc(s[1]) + '</b></span>' + row + '</div>';
    });
    h += '</div>';
    var sk = p.skip || {}, keys = Object.keys(sk);
    if (keys.length) h += '<p class="nvb-small">Left out by the last checks: ' + keys.map(function (k) { return esc(k) + ' ' + n(sk[k]); }).join(', ') + '.</p>';
    return h + '</div>';
  }
  function askHtml() {
    var a = DS.ask; if (!a) return '';
    return '<div class="ds-ask"><p>' + a.text + '</p><label class="nvb-small" for="dsTyped">Type <b>' + esc(a.need) + '</b> to confirm</label>' +
      '<div class="nvb-sbtns"><input id="dsTyped" class="ds-in" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" value="' + esc(DS.typed) + '" placeholder="' + esc(a.need) + '">' +
      btn('askgo', a.go, { pri: true, off: !(String(DS.typed).trim().toUpperCase() === a.need.toUpperCase()) }) + btn('askno', 'Cancel') + '</div></div>';
  }

  window.decSendHtml = function () {
    if (!DS.info && !DS.na && !DS.loading && !DS.err) load();
    var h = '<div class="cbl-card cbl-when nvb-send ds-snd" id="dsSnd"><h3>Send from the site</h3>';
    if (DS.na) return h + '<p class="nvb-small">Sending from this page is for Level 5 only. Kate sends it.</p></div>';
    var i = DS.info;
    if (!i) return h + '<p class="nvb-small">' + (DS.err ? 'It did not load: ' + esc(DS.err) : 'Loading…') + '</p></div>';
    var live = !i.dry_run, on = i.enabled;
    h = '<div class="cbl-card cbl-when nvb-send ds-snd" id="dsSnd"><h3>Send from the site</h3>' + statusHtml();
    h += '<p class="nvb-small">About ' + n(i.slot_cap) + ' every ' + n(i.slot_minutes) + ' minutes, ' + hm(i.min_from) + ' to ' + hm(i.min_to) + ' Dubai. A failed message is never retried and nobody gets two.</p>';

    h += audienceHtml();
    var tg = totalGo(), some = !!(DS.sal || DS.grp);
    var label = live ? (some ? 'Send ' + waveName() + ' only…' : 'Send to everyone' + (tg != null ? ' (' + n(tg) + ')' : '') + '…') : (some ? 'Queue this wave as a dry run' : 'Queue everyone as a dry run');
    h += '<div class="ds-wave"><h4>Send</h4>' +
      '<div class="nvb-sbtns">' + btn('queue', label, { pri: true, off: DS.busy || (live && (i.blocks || []).length > 0) }) + '</div>' +
      (live && (i.blocks || []).length ? '<p class="nvb-small ds-warn">Still to do before it can go: ' + (i.blocks || []).map(esc).join('; ').toLowerCase() + '.</p>' : '') +
      '<div class="nvb-sbtns">' + btn('prev', 'Dry run: who would get it', { off: DS.busy }) + btn('some', DS.some ? 'Send everyone instead' : 'Send only some (optional)') + '</div>';
    if (DS.some) h += '<div class="ds-pks" role="group" aria-label="Salon">' + pickRow('sal', SALONS, DS.sal, 'All salons') + '</div>' +
      '<div class="ds-pks" role="group" aria-label="Group">' + pickRow('grp', GROUPS, DS.grp, 'All groups') + '</div>';
    h += '</div>';
    h += previewHtml();
    if (DS.ask) h += askHtml();

    var g = i.gate || {}, gs = Number(g.sent || 0), gf = Number(g.failed || 0), gp = Number(g.stop || 0);
    h += '<div class="ds-wave"><h4>Controls</h4><div class="nvb-sbtns">' +
      (i.paused ? btn('resume', 'Resume', { pri: true, off: DS.busy }) : btn('pause', 'Pause all', { red: true, off: DS.busy })) +
      btn('cancel', 'Cancel what is waiting' + (some ? ' (this wave)' : ''), { off: DS.busy }) + '</div>' +
      '<div class="nvb-sbtns">' +
      btn('onoff', on ? 'Switch sending off' : 'Switch sending on', { off: DS.busy }) +
      (live ? btn('dry', 'Back to dry run', { off: DS.busy }) : btn('golive', 'Go live…', { off: DS.busy })) +
      btn('flow', i.flow_ok ? 'Reply flow: undo the tick' : 'I checked the reply flow', { off: DS.busy }) +
      btn('close', i.close_after ? 'Close each chat after sending: ON' : 'Close each chat after sending: off', { off: DS.busy }) + '</div>' +
      '<p class="nvb-small">The gate pauses everything if STOP replies pass ' + n(i.stop_pct) + '% or failures pass ' + n(i.fail_pct) + '% (judged once ' + n(i.gate_min) + ' have gone). So far ' + n(gs) + ' sent, ' + n(gf) + ' failed' + (gs ? ' (' + (gf * 100 / gs).toFixed(1) + '%)' : '') + ', ' + n(gp) + ' STOP' + (gs ? ' (' + (gp * 100 / gs).toFixed(1) + '%)' : '') + '.</p>' +
      '<div class="nvb-sbtns">' + btn('more', DS.more ? 'Hide more' : 'More') + '</div>';
    if (DS.more) h += '<div class="nvb-sbtns">' + btn('run', 'Run now', { off: DS.busy }) + btn('test', 'Test to Kate’s number', { off: DS.busy || !i.test_set }) + '</div>' +
      '<p class="nvb-small">Run now only asks the sender to look at the queue; a message still waits for sending on, live, not paused, the hours and room in the 30 minutes. A test goes to Kate’s saved number only' + (i.test_set ? '' : ' (none saved)') + '.</p>' + (DS.test ? '<p class="nvb-small">' + esc(DS.test) + '</p>' : '');
    h += '</div>';

    h += '<div class="ds-wave"><h4>Where it is</h4>' + progressHtml();
    var er = i.errors || [];
    if (er.length) h += '<p class="nvb-small">Why some did not go: ' + er.map(function (e) { return esc(e.e) + ' ' + n(e.n); }).join('; ') + '.</p>';
    h += '</div>';
    if (DS.err) h += '<p class="nvb-small ds-warn" role="alert">' + esc(DS.err) + '</p>';
    if (DS.note) h += '<p class="nvb-small" role="status">' + esc(DS.note) + '</p>';
    return h + '</div>';
  };

  window.decSendReload = function () { DS.err = ''; DS.aud = null; DS.info = null; DS.na = false; DS.prev = null; DS.ask = null; redraw(); };   // looks again from the start

  async function doTest() {
    DS.test = 'Sending the test…'; DS.busy = true; redraw();
    try {
      var id = await rpc('dec_send_test');
      for (var k = 0; k < 20; k++) {
        await new Promise(function (r) { setTimeout(r, 2000); });
        var s = await rpc('dec_send_test_get', { p_id: id });
        if (!s) break;
        if (s.dry && s.status === 'sent') { DS.test = 'Dry run: the test went through the queue, nothing was posted.'; break; }
        if (s.status === 'sent') { DS.test = 'Sent to Kate’s number' + (s.delivery ? ' (' + s.delivery + ')' : '') + '. Check the phone, then close the chat in respond.io before you test the buttons.'; if (s.delivery) break; }
        else if (s.status === 'failed' || s.status === 'skipped') { DS.test = 'It did not go: ' + (s.error || s.status); break; }
        else DS.test = 'Waiting for the sender…';
        redraw();
      }
    } catch (e) { DS.test = 'The test did not start: ' + (e.message || e); }
    DS.busy = false; redraw();
  }
  async function runNow() {
    DS.note = ''; DS.err = '';
    try {
      var c = client(); var r = await c.functions.invoke('dec-send-worker', { body: {} });
      if (r.error) throw new Error(r.error.message || 'The sender did not answer');
      var d = r.data || {}; DS.note = 'The sender looked: ' + n(d.claimed) + ' taken, ' + n(d.sent) + ' sent, ' + n(d.failed) + ' failed, ' + n(d.skipped) + ' skipped.';
    } catch (e) { DS.err = 'Run now did not work: ' + (e.message || e); }
    await load(true);
  }

  function act(v) {
    var i = DS.info; if (!i) return;
    var p = v.split(':');
    if (p[0] === 'pick') { if (p[1] === 'sal') DS.sal = p[2] || null; else DS.grp = p[2] || null; DS.prev = null; DS.ask = null; redraw(); return; }
    if (p[0] === 'some') { DS.some = !DS.some; if (!DS.some) { DS.sal = null; DS.grp = null; } DS.prev = null; DS.ask = null; redraw(); return; }
    if (p[0] === 'more') { DS.more = !DS.more; redraw(); return; }
    if (p[0] === 'prev') { DS.busy = true; DS.err = ''; redraw(); rpc('dec_send_preview', { p_salon: DS.sal, p_grp: DS.grp }).then(function (r) { DS.prev = r; }).catch(function (e) { DS.err = String(e.message || e); }).then(function () { DS.busy = false; redraw(); }); return; }
    if (p[0] === 'queue') {
      DS.note = ''; DS.err = '';
      if (i.dry_run) { call('dec_send_enqueue', { p_salon: DS.sal, p_grp: DS.grp }, function (r) { DS.note = 'Queued as a dry run: ' + n(r.queued) + ' rows. Nothing goes to any client.'; }); return; }
      DS.busy = true; redraw();
      rpc('dec_send_preview', { p_salon: DS.sal, p_grp: DS.grp }).then(function (r) {
        DS.prev = r; DS.typed = '';
        DS.ask = { kind: 'queue', need: r.confirm, go: 'Send ' + n(r.ok), text: 'This queues <b>' + n(r.ok) + '</b> real WhatsApp messages (' + esc(waveName()) + '). They go out about ' + n(i.slot_cap) + ' every ' + n(i.slot_minutes) + ' minutes, ' + hm(i.min_from) + ' to ' + hm(i.min_to) + '. You can pause or cancel what is waiting at any time; what has gone cannot be taken back.' };
      }).catch(function (e) { DS.err = String(e.message || e); }).then(function () { DS.busy = false; redraw(); });
      return;
    }
    if (p[0] === 'golive') { DS.typed = ''; DS.ask = { kind: 'live', need: 'LIVE', go: 'Go live', text: 'Going live turns the dry run off. Nothing goes to any client until sending is also on and a wave is queued.' }; redraw(); return; }
    if (p[0] === 'askno') { DS.ask = null; DS.typed = ''; redraw(); return; }
    if (p[0] === 'askgo') {
      var a = DS.ask; if (!a || String(DS.typed).trim().toUpperCase() !== a.need.toUpperCase()) return;
      DS.ask = null; var typed = DS.typed; DS.typed = '';
      if (a.kind === 'live') call('dec_send_config_set', { p_patch: { dry_run: false }, p_confirm: typed });
      else call('dec_send_enqueue', { p_salon: DS.sal, p_grp: DS.grp, p_confirm: typed }, function (r) { DS.note = 'Queued: ' + n(r.queued) + ' messages (' + r.wave + '). They go out inside the hours, about ' + n(i.slot_cap) + ' every ' + n(i.slot_minutes) + ' minutes.'; DS.prev = null; });
      return;
    }
    if (p[0] === 'dry') { call('dec_send_config_set', { p_patch: { dry_run: true } }); return; }
    if (p[0] === 'onoff') { call('dec_send_config_set', { p_patch: { enabled: !i.enabled } }); return; }
    if (p[0] === 'flow') { call('dec_send_config_set', { p_patch: { flow_ok: !i.flow_ok } }); return; }
    if (p[0] === 'close') { call('dec_send_config_set', { p_patch: { close_after: !i.close_after } }); return; }
    if (p[0] === 'booked') { call('dec_send_config_set', { p_patch: { include_booked: !i.include_booked } }, function () { DS.prev = null; DS.aud = null; loadAud(); }); return; }
    if (p[0] === 'gap') { call('dec_send_config_set', { p_patch: { gap_rule: !i.gap_rule } }, function () { DS.prev = null; DS.aud = null; loadAud(); }); return; }
    if (p[0] === 'pause') { call('dec_send_pause'); return; }
    if (p[0] === 'resume') { if (window.confirm('Resume sending? The gate starts counting again from now, so look at the STOP and failed counts first.')) call('dec_send_resume'); return; }
    if (p[0] === 'cancel') { if (window.confirm('Cancel the messages that have not gone yet' + (DS.sal || DS.grp ? ' for this wave' : '') + '? The ones already sent stay sent.')) call('dec_send_cancel', { p_salon: DS.sal, p_grp: DS.grp }, function (r) { DS.note = n(r.cancelled) + ' waiting messages cancelled.'; }); return; }
    if (p[0] === 'test') { doTest(); return; }
    if (p[0] === 'run') { DS.busy = true; redraw(); runNow().then(function () { DS.busy = false; redraw(); }); return; }
  }
  document.addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('[data-ds]'); if (t && !t.disabled) { e.preventDefault(); act(t.getAttribute('data-ds')); } });
  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'dsTyped') {
      DS.typed = e.target.value;
      var go = document.querySelector('[data-ds="askgo"]');
      if (go && DS.ask) go.disabled = String(DS.typed).trim().toUpperCase() !== DS.ask.need.toUpperCase();
    }
  });
})();
