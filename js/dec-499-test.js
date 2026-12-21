/* 499 Mix and Match: "Practice send" card (Kate, 17 Dec 2026). Level 5 only (the database checks it; anyone else sees one line).
   One practice message of tr_dec_mixmatch_499 to Kate's own saved test number, from one salon's own number (dec_send_test_blast, migrations/dec_499_sender.sql).
   It never goes to a client, queues nothing for a client and does not change the sender (on, off, paused, dry run, which blast it points at).
   The page (hub/dec-499-mixmatch-blast.html) calls window.dec499TestHtml() where the Sending section goes; this file wires its own buttons. */
(function () {
  'use strict';
  var BLAST = 'dec-499';
  var SALONS = [['SAA', 'Saadiyat', 'Abu Dhabi picture'], ['KCA', 'Khalifa City A', 'Abu Dhabi picture'], ['AQ', 'Al Quoz', 'Dubai picture']];
  var ST = { info: null, na: false, loading: false, err: '', busy: false, msg: {} };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function client() { return window.TRSAuth && window.TRSAuth.client ? window.TRSAuth.client() : null; }
  async function rpc(name, args) { var c = client(); if (!c) throw new Error('Not signed in'); var r = await c.rpc(name, args || {}); if (r.error) throw new Error(r.error.message); return r.data; }
  function redraw() { if (typeof window.render === 'function') window.render(true); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function label(code) { for (var i = 0; i < SALONS.length; i++) if (SALONS[i][0] === code) return SALONS[i][1]; return code; }

  async function loadInfo() {
    if (ST.loading) return;
    ST.loading = true;
    try { ST.info = await rpc('dec_send_info'); ST.na = false; ST.err = ''; }
    catch (e) { var m = String(e.message || e); if (/Level 5/i.test(m)) ST.na = true; else ST.err = m; }
    ST.loading = false; redraw();
  }

  // respond.io only accepts a message; Meta can refuse it a moment later (21 Dec 2026). dec-test-status reads what WhatsApp did with this one test row.
  async function testGet(id) {
    var s = await rpc('dec_send_test_get', { p_id: id });
    if (s && s.status === 'sent' && !s.dry && s.delivery !== 'delivered' && s.delivery !== 'read' && s.delivery !== 'failed') {
      try { var r = await client().functions.invoke('dec-test-status', { body: { id: id } }); if (r && r.data && r.data.status) return r.data; } catch (e) { /* the plain row below */ }
    }
    return s;
  }

  async function run(code) {
    if (ST.busy) return;
    ST.busy = true; ST.msg = {}; ST.msg[code] = 'Sending the practice…'; redraw();
    try {
      var id = await rpc('dec_send_test_blast', { p_salon: code, p_blast: BLAST });
      var done = false;
      for (var k = 0; k < 45 && !done; k++) {
        await sleep(2000);
        var s = await testGet(id);
        if (!s) { ST.msg[code] = 'The practice message could not be found.'; done = true; break; }
        if (s.dry && s.status === 'sent') { ST.msg[code] = 'Dry run: it went through the queue and nothing was posted.'; done = true; }
        else if (s.status === 'sent' && (s.delivery === 'delivered' || s.delivery === 'read')) { ST.msg[code] = 'Delivered to Kate’s number from ' + label(code) + ' (' + s.delivery + '). Check the phone: the text, the picture and the three buttons.'; done = true; }
        else if (s.status === 'sent' && s.delivery === 'failed') { ST.msg[code] = 'Not delivered. WhatsApp refused it: ' + (s.err_code || 'no reason given') + '. Nothing reached the phone.'; done = true; }
        else if (s.status === 'sent') { ST.msg[code] = 'Accepted by respond.io, waiting for WhatsApp to confirm…'; redraw(); }
        else if (s.status === 'failed' || s.status === 'skipped') { ST.msg[code] = 'It did not go: ' + (s.error || s.status) + '.' + (/template/i.test(String(s.error || '')) ? ' The template is probably not on this number yet.' : ''); done = true; }
        else { ST.msg[code] = 'Waiting for the sender…'; redraw(); }
      }
      if (!done && /^Accepted by respond/.test(ST.msg[code] || '')) ST.msg[code] = 'Accepted by respond.io, but WhatsApp has not confirmed it reached the phone yet. Check the phone; if nothing comes, open the test contact in respond.io.';
      else if (!done) ST.msg[code] = 'Still waiting in the queue. It goes when sending is switched on and not paused. This page does not switch it.';
    } catch (e) { ST.msg[code] = 'The practice did not start: ' + (e.message || e); }
    ST.busy = false; redraw(); loadInfo();
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-mm-test]') : null;
    if (!b || ST.busy) return;
    run(b.getAttribute('data-mm-test'));
  });

  window.dec499TestHtml = function () {
    var open = '<div class="cbl-card cbl-when nvb-send" id="mmTest"><h3>Practice send</h3>';
    if (ST.na) return open + '<p class="nvb-small">The practice send is for Level 5 only. Kate does it.</p></div>';
    if (!ST.info && !ST.loading && !ST.err) loadInfo();
    var i = ST.info, st = '', why = '';
    if (i) {
      var off = i.paused || !i.enabled;
      st = '<span class="chip' + (i.paused ? ' bad' : !i.enabled ? '' : i.dry_run ? ' warn' : ' good') + '">' + (i.paused ? 'Sending is paused' : !i.enabled ? 'Sending is off' : i.dry_run ? 'Sending is on, dry run' : 'Sending is on, live') + '</span>';
      why = off
        ? '<p class="nvb-small nvb-err" role="alert"><b>Sending is ' + (i.paused ? 'paused' : 'off') + ', so a practice message waits in the queue.</b> It goes when sending is switched on, and switching it on lets anything else that is queued go too. This page does not change it. Check the sender panel on the Lapse 999 page first.</p>'
        : i.dry_run ? '<p class="nvb-small">Dry run: a practice goes through the queue and nothing is posted.</p>'
        : '<p class="nvb-small">Sending is live. A practice goes to Kate’s number only.</p>';
    }
    var btns = SALONS.map(function (s) {
      return '<button type="button" class="nvb-btn pri" data-mm-test="' + s[0] + '"' + (ST.busy ? ' disabled' : '') + '>Practice from ' + esc(s[1]) + '</button>';
    }).join('');
    var msgs = SALONS.filter(function (s) { return ST.msg[s[0]]; }).map(function (s) {
      return '<p class="nvb-small" role="status"><b>' + esc(s[1]) + '.</b> ' + esc(ST.msg[s[0]]) + '</p>';
    }).join('');
    return open +
      '<p class="nvb-small">Sends the Mix and Match to Kate’s own test number, from one salon’s own number, to check the template and the picture. <b>It never goes to a client.</b> Saadiyat and Khalifa City A send the Abu Dhabi picture, Al Quoz sends the Dubai picture. Motor City does not honour the package, so it has no practice.</p>' +
      (st ? '<div class="nvb-chipsrow">' + st + '</div>' : '') + why +
      (ST.err ? '<p class="nvb-err nvb-small" role="alert">The sender did not load: ' + esc(ST.err) + '</p>' : '') +
      '<div class="nvb-sbtns">' + btns + '</div>' + msgs +
      '<p class="nvb-small">The reply buttons are not switched on yet, so tapping them does nothing until the two reply workflows are published.</p></div>';
  };
})();
