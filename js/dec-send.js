/* December smoothing blast: "Send from the site" panel (Kate, 11 Dec 2026). Level 5 only (the database checks it; anyone else sees one line).
   It talks to dec_send_* (migrations/dec_send.sql, dec_send_extras.sql); the dec-send-worker edge function posts to respond.io. Counts only on the page itself; a figure opens the names behind it
   (Kate, 11 Dec 2026: the same as the November card), read from dec_send_drill at that moment, Level 5 only. The list shows the phone number (Kate, 14 Dec 2026).
   Everything starts OFF: sending off, dry run on, and the reply flow not marked as checked. A live wave needs all three changed by Kate, then the typed words SEND <how many>.
   The page (hub/dec-smoothing-blast.html) calls window.decSendHtml() where the Sending card goes and window.decSendBind() is wired by this file itself. */
(function () {
  'use strict';

  /* the card's own styles, so every December blast page gets them from this one file (own .rt- prefix, no kit class reused) */
  (function () { if (document.getElementById('dsRouteCss')) return; var st = document.createElement('style'); st.id = 'dsRouteCss'; st.textContent = '.rt{display:grid;gap:10px}\n.rt h3{margin:0}\n.rt-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px 14px;padding:12px 0;border-top:1px solid var(--border)}\n.rt-who b{display:block;font-size:15px}\n.rt-who span{display:block;font-size:13px;color:var(--muted)}\n.rt-sel{width:270px}.rt-sel .ps{width:100%}.rt-sel .ps-btn{min-height:36px}.rt-seg{display:flex;width:270px;background:var(--surface2);border:1px solid var(--border);border-radius:999px;padding:3px;gap:2px}\n.rt-seg button{flex:1 1 0;font:inherit;font-size:13.5px;font-weight:600;color:var(--muted);background:transparent;border:1px solid transparent;border-radius:999px;padding:0 14px;min-height:34px;cursor:pointer;white-space:nowrap}\n.rt-seg button[aria-pressed="true"]{background:var(--surface);color:var(--text);border-color:var(--text);box-shadow:var(--shadow)}\n.rt-seg button:disabled{opacity:.45;cursor:default}\n.rt-st{grid-column:1 / -1;display:flex;gap:8px;align-items:center;flex-wrap:wrap}\n.rt-tm{grid-column:1 / -1;margin:0}\n.rt-t{min-height:34px;padding:0 14px;font-size:13px}\n.rt-sum{display:flex;gap:8px;flex-wrap:wrap;padding-top:2px}\n.rt .chip{display:inline-block;font-size:12.5px;color:var(--muted);background:var(--surface);border:1px solid var(--border);border-radius:999px;padding:3px 11px}\n.rt .chip.warn{background:var(--warn-bg);color:var(--warn);border-color:transparent}\n@media (max-width:640px){\n  .rt-row{grid-template-columns:minmax(0,1fr)}\n  .rt-sel{width:100%}.rt-sel .ps-btn{min-height:44px}.rt-seg{width:100%}\n  .rt-seg button{min-height:44px;font-size:14px;padding:0 8px;white-space:normal;line-height:1.2}\n  .rt .nvb-sbtns .nvb-btn,.rt-t{min-height:44px}\n  .rt .chip{font-size:13px}\n}'; (document.head || document.documentElement).appendChild(st); })();
  var SALONS = [['SAA', 'Saadiyat'], ['KCA', 'Khalifa City A'], ['MC', 'Motor City'], ['AQ', 'Al Quoz']];
  var BRN = { SAA: 'Saadiyat', KCA: 'Khalifa City A', MC: 'Motor City', AQ: 'Al Quoz', BAH: 'Bahrain' };   // where a sale was rung (the Paid list)
  var GROUPS = [['smoothing', 'Smoothing'], ['lapsed', 'Lapsed'], ['regular', 'Regular blow-dry'], ['single', 'One blow-dry']];
  var GLABEL = { smoothing: 'Smoothing', lapsed: 'Lapsed', regular: 'Regular blow-dry', single: 'One blow-dry', A1: 'Tier A1, blonde or balayage', A2: 'Tier A2, other colour', 'beauty-lapsed': 'Beauty, lapsed 12 to 24 months', 'beauty-90': 'Beauty, none in 90 days', 'hair-only': 'Hair, no beauty in December' };
  // The blast being worked on (dec_send_info.blast) brings its own groups, name and one-line description (migrations/dec_sender_multi_blast.sql); an older database returns none and the smoothing wording stays.
  function setGroups(info) {
    var g = info && info.groups; if (!g || !g.length) return;
    GROUPS.length = 0;
    g.forEach(function (c) { GROUPS.push([c, GLABEL[c] || String(c).replace(/[-_]+/g, ' ').replace(/^./, function (m) { return m.toUpperCase(); })]); });
  }
  // A blast page sets window.DEC_PAGE_BLAST (its dec_blast_defs id). When the sender (dec_send_config.blast_id) is pointed at another blast, the panel shows one plain line and no controls. Smoothing sets nothing, so it behaves as before.
  function foreign() { var pb = window.DEC_PAGE_BLAST, i = DS.info; return !!(pb && i && i.blast && i.blast !== pb); }
  function blastName() { return (DS.info && DS.info.blast_label) || 'December smoothing'; }
  function blastLine() { return (DS.info && DS.info.blast_line) || 'December smoothing: 20% off until 24 December'; }
  function winFrom(i) { return i.blast_from != null ? i.blast_from : i.min_from; }
  function winTo(i) { return i.blast_to != null ? i.blast_to : i.min_to; }
  var DS = { aud: null, audBusy: false, info: null, na: false, loading: false, busy: false, err: '', sal: [], grp: [], prev: null, ask: null, typed: '', test: null, note: '', timer: null, fold: {}, pace: null, paceMsg: '', paceErr: '', route: null, rtMsg: '', rtTest: {} };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function n(x) { return Number(x || 0).toLocaleString('en-GB'); }
  function client() { return window.TRSAuth && window.TRSAuth.client ? window.TRSAuth.client() : null; }
  async function rpc(name, args) { var c = client(); if (!c) throw new Error('Not signed in'); var r = await c.rpc(name, args || {}); if (r.error) throw new Error(r.error.message); return r.data; }
  function redraw() { if (typeof window.render === 'function') window.render(true); }
  function hm(min) { var h = Math.floor(min / 60), m = min % 60, ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return h + (m ? ':' + (m < 10 ? '0' : '') + m : '') + ' ' + ap; }
  function salName(c) { for (var i = 0; i < SALONS.length; i++) if (SALONS[i][0] === c) return SALONS[i][1]; return 'All salons'; }
  function grpName(c) { for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i][0] === c) return GROUPS[i][1]; return 'All groups'; }
  function listName(sel, all, nm) { return sel.length ? sel.map(nm).join(' + ') : all; }
  function waveName() { return listName(DS.sal, 'All salons', salName) + ', ' + listName(DS.grp, 'All groups', grpName).toLowerCase(); }
  function combos() { var ss = DS.sal.length ? DS.sal : [null], gg = DS.grp.length ? DS.grp : [null], o = []; ss.forEach(function (s) { gg.forEach(function (g) { o.push({ s: s, g: g }); }); }); return o; }
  async function previewMulti() {   // one preview per salon and group picked, added together
    var parts = [], tot = { total: 0, ok: 0, skip: {}, cells: [], parts: parts };
    var cs = combos();
    for (var k = 0; k < cs.length; k++) {
      var r = await rpc('dec_send_preview', { p_salon: cs[k].s, p_grp: cs[k].g });
      tot.total += Number(r.total || 0); tot.ok += Number(r.ok || 0);
      Object.keys(r.skip || {}).forEach(function (q) { tot.skip[q] = (tot.skip[q] || 0) + Number(r.skip[q]); });
      tot.cells = tot.cells.concat(r.cells || []); parts.push({ s: cs[k].s, g: cs[k].g, ok: Number(r.ok || 0) });
    }
    tot.confirm = 'SEND ' + tot.ok; return tot;
  }
  async function enqueueMulti(a, typed) {   // one queue call per salon and group picked, each with its own count to confirm
    var parts = (a.pv && a.pv.parts) || combos().map(function (c) { return { s: c.s, g: c.g, ok: 0 }; }), q = 0, waves = [];
    for (var k = 0; k < parts.length; k++) {
      var x = parts[k]; if (a.live && !x.ok) continue;
      var args = { p_salon: x.s, p_grp: x.g }; if (a.live) args.p_confirm = 'SEND ' + x.ok;
      var r = await rpc('dec_send_enqueue', args); q += Number(r.queued || 0); if (r.wave) waves.push(r.wave);
    }
    return { queued: q, wave: waves.join('; ') };
  }
  async function cancelMulti() {
    var c = 0, cs = combos();
    for (var k = 0; k < cs.length; k++) { var r = await rpc('dec_send_cancel', { p_salon: cs[k].s, p_grp: cs[k].g }); c += Number(r.cancelled || 0); }
    return { cancelled: c };
  }

  function isTyping() { var a = document.activeElement; return !!(a && (a.id === 'dsTyped' || /^dsP(cap|min|from|to)$/.test(a.id || ''))); }   // the 20 second refresh never redraws under her cursor
  async function load(quiet) {
    if (DS.loading) return;
    DS.loading = true;
    try { DS.info = await rpc('dec_send_info'); setGroups(DS.info); DS.na = false; DS.err = ''; try { DS.route = await rpc('dec_send_route_info'); } catch (e2) { DS.route = null; } }
    catch (e) { var m = String(e.message || e); if (/Level 5/i.test(m)) DS.na = true; else if (!DS.info) { DS.na = false; DS.err = m; } }
    DS.loading = false;
    var typing = isTyping();
    if (!quiet) redraw(); else if (DS.info && !typing && !drillOpen()) redraw();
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
    var typing = isTyping();
    if (!typing) redraw();
  }
  async function call(fn, args, after) {
    if (DS.busy) return; DS.busy = true; DS.err = ''; redraw();
    try { var r = typeof fn === 'function' ? await fn() : await rpc(fn, args); if (r && r.cells && r.dry_run != null) DS.info = r; else await load(true); if (after) after(r); }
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
  function dubaiStamp(ts) { try { return new Date(ts).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/ (am|pm)$/i, function (m) { return m.toLowerCase(); }); } catch (e) { return ''; } }
  // A figure that opens the clients behind it, in the shared list window (drill.js). Zero stays plain text. Names, salon, group, status and the reason only.
  function drillSpec(metric, title, reason, f) {
    f = f || {};
    return { title: blastName() + ': ' + title, sub: 'Read from the send queue just now. Names and phone numbers, Level 5 only.', views: [{ id: 'clients', label: 'Clients', load: async function () {
      var a = { p_metric: metric }; if (reason != null) a.p_reason = reason; if (f.salon) a.p_salon = f.salon; if (f.grp) a.p_grp = f.grp; if (f.day) a.p_day = f.day;
      var r = await rpc('dec_send_drill', a);
      var sn = {}, gn = {}; SALONS.forEach(function (x) { sn[x[0]] = x[1]; }); GROUPS.forEach(function (x) { gn[x[0]] = x[1]; });
      var rows = (r.rows || []).map(function (x) { var d = String(x.ph || '').replace(/[^\d+]/g, ''); return { c: x.c || '', ph: d ? (d.charAt(0) === '+' ? d : '+' + d) : '', s: sn[x.s] || x.s || '', g: gn[x.g] || x.g || '', st: x.st || '', at: x.at ? dubaiStamp(x.at) : '', e: x.e || '' }; });
      return { cols: [{ k: 'c', l: 'Client', cb: 'ph' }, { k: 'ph', l: 'Phone' }, { k: 's', l: 'Messaged from' }, { k: 'g', l: 'Group' }, { k: 'st', l: 'Status' }, { k: 'at', l: 'Sent, Dubai time' }, { k: 'e', l: 'Why' }], rows: rows,
        empty: 'Nobody is here right now.', note: r.total > rows.length ? 'Showing the first ' + n(rows.length) + ' of ' + n(r.total) + '.' : '' };
    } }] };
  }
  function nn(v, metric, title, reason) { var t = n(v); return (window.TRSD && Number(v) > 0 && DS.info && DS.info.drill) ? window.TRSD.num(t, drillSpec(metric, title, reason)) : t; }
  function drillOpen() { return !!document.querySelector('.dr-modal'); }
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
      word = 'RUNNING: ' + (nx < i.min_to ? 'next batch at ' + hm(nx) + ' Dubai' : 'last batch of the day running');
      cls = 'ok';
    }
    var last = i.last_sent ? 'Last message sent at ' + esc(dubaiTime(i.last_sent)) : '';
    // five numbers, each with its word under it (Kate, 18 Dec 2026: the run-on line "N sent · N waiting · ..." was not ADHD friendly)
    var one = function (v, w, warn) { return '<span' + (warn && Number(v) > 0 ? ' class="w"' : '') + '><b>' + n(v) + '</b>' + w + '</span>'; };
    return '<div class="ds-st ' + cls + '" role="status" aria-live="polite"><b>' + word + '</b>' + (sub ? '<span>' + sub + '</span>' : '') +
      '<div class="ds-nums">' + one(t.sent, 'sent') + one(t.queued, 'waiting') + one(t.failed, 'failed', 1) + one(t.skipped, 'skipped') + one(t.stop, 'STOP', 1) + '</div>' +
      (last ? '<span>' + last + '</span>' : '') + '</div>';
  }
  function totalGo() { var a = DS.aud; if (!a) return null; var g = 0; (a.cells || []).forEach(function (c) { g += Number(c.go || 0); }); return g; }
  function pickRow(kind, list, cur, allLabel) {   // cur is the list picked; empty means all
    var h = '<button type="button" class="ds-pk' + (cur.length ? '' : ' on') + '" data-ds="pick:' + kind + ':" aria-pressed="' + (cur.length ? 'false' : 'true') + '">' + esc(allLabel) + '</button>';
    list.forEach(function (x) { var on = cur.indexOf(x[0]) >= 0; h += '<button type="button" class="ds-pk' + (on ? ' on' : '') + '" data-ds="pick:' + kind + ':' + x[0] + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(x[1]) + '</button>'; });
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
        // one line per fact, number first and bold, zero lines left out (Kate, 18 Dec 2026: "300 sent, 48 waiting, 28 failed" in one cell was not ADHD friendly)
        if (c) { var bits = [], add = function (v, w, warn) { if (v) bits.push('<span class="ds-cl' + (warn ? ' w' : '') + '"><b>' + n(v) + '</b> ' + w + '</span>'); }; add(c.sent, 'sent'); add(c.queued, 'waiting'); add(c.failed, 'failed', 1); add(c.skipped, 'skipped'); add(c.stop, 'STOP', 1); t = bits.join(''); }
        h += '<span role="cell" data-l="' + esc(g[1]) + '">' + (t ? '<span class="ds-c">' + t + '</span>' : '<i>none</i>') + '</span>';
      });
      h += '</div>';
    });
    return h + '</div>';
  }
  // "Who would get it now" (Kate, 16 Dec 2026, ADHD friendly): one big number, the sum in four short lines, two switches that name their action, one small table.
  (function () {
    if (document.getElementById('dsAudCss')) return;
    var st = document.createElement('style'); st.id = 'dsAudCss';
    st.textContent = [
      '.nvb .ds-prog{display:grid;border:1px solid var(--border);border-radius:12px;overflow:hidden;margin:8px 0}',
      '.nvb .ds-pr{display:grid;grid-template-columns:minmax(110px,1.1fr) repeat(4,minmax(0,1fr));gap:4px 10px;padding:9px 12px;border-top:1px solid var(--border);align-items:baseline;font-size:13.5px}',
      '.nvb .ds-pr:first-child{border-top:0}.nvb .ds-ph{font-weight:600;font-size:13px;background:var(--surface)}.nvb .ds-pr i{opacity:.55;font-style:normal}',
      '.nvb .ds-prog .ds-pr{align-items:start}.nvb .ds-prog .ds-c{display:grid;gap:3px}.nvb .ds-cl{font-size:14px;line-height:1.35;color:var(--muted)}.nvb .ds-cl b{color:var(--text);font-size:15px;font-variant-numeric:tabular-nums}.nvb .ds-cl.w,.nvb .ds-cl.w b{color:var(--nv-warn,#b45309)}',
      '.nvb .ds-st .ds-nums{display:flex;flex-wrap:wrap;gap:10px 26px;margin:2px 0}.nvb .ds-st .ds-nums span{display:grid;gap:0;font-size:13px;color:var(--muted2,inherit)}.nvb .ds-st .ds-nums b{font:700 22px/1.2 Inter,system-ui,sans-serif;color:var(--text);font-variant-numeric:tabular-nums}.nvb .ds-st .ds-nums .w b{color:var(--nv-warn,#b45309)}',
      '.nvb .nvb-gs{display:flex;flex-wrap:wrap;gap:10px 28px;margin:6px 0 4px}.nvb .nvb-gs span{display:grid;font-size:13px;color:var(--muted)}.nvb .nvb-gs b{font:700 22px/1.2 Inter,system-ui,sans-serif;color:var(--text);font-variant-numeric:tabular-nums}.nvb .nvb-gs small{font-size:13px;color:var(--muted)}',
      '@media (max-width:620px){.nvb .ds-ph{display:none}.nvb .ds-pr{grid-template-columns:minmax(0,1fr)}.nvb .ds-pr [data-l]::before{content:attr(data-l);display:block;font-weight:600;margin-bottom:3px}}',
      '.nvb .ds-who{display:grid;gap:16px}',
      '.nvb .dw-big{display:grid;gap:2px}.nvb .dw-big b{font:600 40px/1.05 "Playfair Display",Georgia,serif}.nvb .dw-big span{font-size:16px;font-weight:600}',
      '.nvb .dw-sum{display:grid;border:1px solid var(--border);border-radius:12px;overflow:hidden;margin:0}',
      '.nvb .dw-sum>div{display:flex;justify-content:space-between;gap:12px;align-items:baseline;padding:11px 14px;border-top:1px solid var(--border);font-size:15px}',
      '.nvb .dw-sum>div:first-child{border-top:0}.nvb .dw-sum b{font-variant-numeric:tabular-nums}',
      '.nvb .dw-sum .dw-out b{color:var(--muted)}.nvb .dw-sum .dw-end{background:var(--surface);font-weight:700}',
      '.nvb .dw-what{font-size:14px}.nvb .dw-what summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:600}',
      '.nvb .dw-what ul{margin:0 0 4px;padding-left:20px;display:grid;gap:4px}',
      '.nvb .dw-sw{display:grid;gap:10px}',
      '.nvb .dw-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 14px;align-items:center;padding:12px 14px;border:1px solid var(--border);border-radius:12px}',
      '.nvb .dw-row strong{font-size:15px}.nvb .dw-row small{grid-column:1;font-size:13px;color:var(--muted)}',
      '.nvb .dw-row .nvb-btn{grid-column:2;grid-row:1 / span 2;white-space:nowrap}',
      '.nvb .dw-st{display:inline-block;margin-left:8px;padding:2px 10px;border-radius:999px;font-size:13px;font-weight:700;background:var(--surface2,var(--surface));border:1px solid var(--border)}',
      '.nvb .dw-st.on{background:var(--text);color:var(--bg);border-color:var(--text)}',
      '.nvb .dw-h{margin:0;font:600 15px/1.3 Inter,system-ui,sans-serif}',
      '.nvb .dw-tw{overflow-x:auto;border:1px solid var(--border);border-radius:12px}',
      '.nvb .dw-t{width:100%;border-collapse:collapse;font-size:14.5px}',
      '.nvb .dw-t th,.nvb .dw-t td{padding:11px 12px;border-top:1px solid var(--border);text-align:right;font-variant-numeric:tabular-nums;vertical-align:baseline}',
      '.nvb .dw-t th:first-child,.nvb .dw-t td:first-child{text-align:left}',
      '.nvb .dw-t thead th{border-top:0;background:var(--surface);font-size:13px;font-weight:600;line-height:1.25}',
      '.nvb .dw-t tfoot td{background:var(--surface);font-weight:700}',
      '.nvb .dw-t tbody th{white-space:nowrap;font-weight:700}',
      '@media (max-width:620px){.nvb .dw-row{grid-template-columns:minmax(0,1fr)}.nvb .dw-row .nvb-btn{grid-column:1;grid-row:auto;width:100%}.nvb .dw-t th,.nvb .dw-t td{padding:10px 8px}.nvb .dw-big b{font-size:36px}}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  })();
  function audienceHtml() {
    var a = DS.aud;
    if (!a) return '<div class="ds-wave"><p class="nvb-small">Counting…</p></div>';
    var T = { std: 0, booked: 0, base: 0, gap: 0, other: 0, go: 0 };
    (a.cells || []).forEach(function (c) { ['std', 'booked', 'base', 'gap', 'other', 'go'].forEach(function (k) { T[k] += Number(c[k] || 0); }); });
    var bk = !!a.include_booked, gp = !!a.gap_rule;
    function line(l, v, cls) { return '<div class="' + (cls || '') + '"><span>' + l + '</span><b>' + v + '</b></div>'; }
    var h = '<div class="ds-wave ds-who">';
    h += '<div class="dw-big"><b>' + n(T.go) + '</b><span>would get it now</span></div>';
    h += '<div class="dw-sum" role="group" aria-label="How the number is worked out">' + line('On the list', n(T.base)) +
      line('Checks take out', '−' + n(T.other), 'dw-out') + (gp && T.gap ? line('14-day rule takes out', '−' + n(T.gap), 'dw-out') : '') + line('Goes now', n(T.go), 'dw-end') + '</div>';
    h += '<details class="dw-what"><summary>What do the checks take out?</summary><ul><li>Clients who opted out</li><li>Clients not on WhatsApp</li><li>Messaged in the last 24 hours</li><li>No usable name</li></ul></details>';
    h += '<div class="dw-sw">' +
      '<div class="dw-row"><strong>Booked ahead clients<span class="dw-st' + (bk ? ' on' : '') + '">' + (bk ? 'In' : 'Out') + '</span></strong><small>' + n(T.booked) + ' on the list</small>' +
      btn('booked', bk ? 'Leave them out' : 'Include them', { off: DS.busy }) + '</div>' +
      '<div class="dw-row"><strong>14-day gap<span class="dw-st' + (gp ? ' on' : '') + '">' + (gp ? 'On' : 'Off') + '</span></strong><small>' + (gp ? 'Took out ' : 'Would take out ') + n(T.gap) + ' messaged lately</small>' +
      btn('gap', gp ? 'Switch off' : 'Switch on', { off: DS.busy }) + '</div></div>';
    h += '<h5 class="dw-h">By salon</h5><div class="dw-tw"><table class="dw-t"><thead><tr><th scope="col">Salon</th>';
    GROUPS.forEach(function (g) { h += '<th scope="col">' + esc(g[1]) + '</th>'; });
    h += '<th scope="col">Total</th></tr></thead><tbody>';
    SALONS.forEach(function (s) {
      var row = '', tg = 0;
      GROUPS.forEach(function (g) {
        var c = (a.cells || []).filter(function (x) { return x.s === s[0] && x.g === g[0]; })[0] || { go: 0 };
        tg += Number(c.go || 0); row += '<td>' + n(c.go) + '</td>';
      });
      h += '<tr><th scope="row">' + esc(s[1]) + '</th>' + row + '<td><b>' + n(tg) + '</b></td></tr>';
    });
    h += '</tbody><tfoot><tr><td>All salons</td>';
    GROUPS.forEach(function (g) { var go = 0; (a.cells || []).forEach(function (x) { if (x.g === g[0]) go += Number(x.go || 0); }); h += '<td>' + n(go) + '</td>'; });
    h += '<td>' + n(T.go) + '</td></tr></tfoot></table></div></div>';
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
  // ── The same shape as the November Blasts send UI (js/nov-blasts.js): a bar card "Sending from the site", a card "Send from the site" with the counts,
  //    and a window that asks before anything is queued. Screen only: every rule is still in the database (migrations/dec_send.sql).
  var RATE_AED = 0.17, RATE_USD = 0.046;
  function pctOf(x, of) { return of ? (Math.round(x * 1000 / of) / 10) + '%' : '0%'; }
  function fold(key, title, small, inner) {
    return '<details class="nvb-fold nvb-sk" data-fold="' + key + '"' + (DS.fold[key] ? ' open' : '') + '><summary><span>' + esc(title) + (small ? ' <small>' + small + '</small>' : '') + '</span></summary><div class="in">' + inner + '</div></details>';
  }
  function sndRow(l, v) { return '<div class="nvb-sr"><span>' + l + '</span><b>' + v + '</b></div>'; }
  function askOk() {
    var a = DS.ask; if (!a || DS.busy) return false;
    var typedOk = !a.need || String(DS.typed).trim().toUpperCase().replace(/\s+/g, ' ') === a.need.toUpperCase();
    if (a.kind === 'release') return typedOk;
    if (a.kind === 'live' || a.kind === 'point') return typedOk && !(a.kind === 'point' && (!window.DEC_PAGE_BLAST || !foreign() || sums().queued > 0));
    if (a.kind === 'resend') return !!a.pv && !a.err && a.pv.ok > 0 && typedOk && !((DS.info && DS.info.blocks) || []).length;
    return !!a.pv && !a.err && a.pv.ok > 0 && typedOk && !(a.live && ((DS.info && DS.info.blocks) || []).length);
  }
  function modalHtml() {
    var a = DS.ask, i = DS.info; if (!a || !i) return '';
    var head, body, foot;
    if (a.kind === 'point') {
      head = 'Point the sender at ' + a.label + '?';
      body = '<p>The sender is pointed at <b>' + esc(i.blast_label || i.blast) + '</b> now. After this, the panel on every December page works on <b>' + esc(a.label) + '</b>: its list, its template and its hours.</p>' +
        '<p class="nvb-small">This queues nothing and sends nothing. Sending stays ' + (!i.enabled ? 'off' : i.dry_run ? 'on, dry run' : 'on, live') + ', and a real send still needs its own typed SEND and number. The wave setting goes back to everyone.</p>' +
        '<label class="nvb-sl" for="dsTyped">Type <b>POINT</b> to confirm</label><input id="dsTyped" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" value="' + esc(DS.typed) + '">';
      foot = '<button type="button" class="nvb-btn pri" data-ds="askgo"' + (askOk() ? '' : ' disabled') + '>Point the sender here</button>';
    } else if (a.kind === 'live') {
      head = 'Go live?';
      body = '<p>Right now every message sent from here is a <b>dry run</b>: nothing reaches a client. Going live means the next blast you queue sends real WhatsApp messages to real clients, from ' + fromTxt(i) + '.</p>' +
        '<label class="nvb-sl" for="dsTyped">Type <b>LIVE</b> to go live</label><input id="dsTyped" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" value="' + esc(DS.typed) + '">' +
        '<p class="nvb-small">Sending also has to be switched on, and each send still asks for its own typed confirmation.</p>';
      foot = '<button type="button" class="nvb-btn pri" data-ds="askgo"' + (askOk() ? '' : ' disabled') + '>Go live</button>';
    } else if (a.kind === 'release') {
      head = 'Release wave ' + a.wave + ' to the sender?';
      body = '<p>This moves the <b>' + n(a.size) + '</b> clients of <b>wave ' + a.wave + '</b> from held back into the list the sender reads. It queues nothing and sends nothing.</p>' +
        '<p class="nvb-small">After this, <b>Send to anyone not sent yet</b> queues them, and the sender sends them inside its hours. The database only lets wave ' + a.wave + ' go once wave ' + (a.wave - 1) + ' is queued for real.</p>' +
        '<label class="nvb-sl" for="dsTyped">Type <b>' + esc(a.need) + '</b> to confirm</label><input id="dsTyped" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" value="' + esc(DS.typed) + '">';
      foot = '<button type="button" class="nvb-btn pri" data-ds="askgo"' + (askOk() ? '' : ' disabled') + '>Release wave ' + a.wave + '</button>';
    } else if (a.kind === 'resend') {
      var rp = a.pv, rsk = rp ? (rp.skip || {}) : {}, rn = rp ? rp.ok : null, rblocks = (i.blocks || []), rwait = rsk['Waiting: 24 hours have not passed yet'] || 0, rother = 0;
      Object.keys(rsk).forEach(function (k) { if (k.indexOf('Waiting') !== 0) rother += Number(rsk[k] || 0); });
      var rcodes = rp ? rp.codes || {} : {}, rcl = Object.keys(rcodes).map(function (k) { return n(rcodes[k]) + ' × ' + (k === '131049' ? 'Meta marketing limit (131049)' : k === '130472' ? 'held out of an experiment (130472)' : esc(k)); }).join(', ');
      var rlots = rn == null ? null : Math.ceil(rn / i.slot_cap), rmins = rlots == null ? null : rlots * i.slot_minutes;
      head = 'Resend failed: ' + blastName();
      body = '<div class="nvb-sbanner ' + (rblocks.length ? 'warn' : 'bad') + '">' + (rblocks.length ? 'It cannot go yet: ' + rblocks.map(esc).join('; ').toLowerCase() + '.' : 'LIVE: this sends real WhatsApp messages to real clients.') + '</div>' +
        '<div class="nvb-srows">' + sndRow('Blast', esc(blastLine())) +
        sndRow('Failed in the first send', a.err ? '<span class="nvb-err">Could not check: ' + esc(a.err) + '</span>' : rp ? n(rp.total) : 'Checking…') +
        sndRow('Ready to send again', rn == null ? '…' : '<b>' + n(rn) + '</b>' + (rcl ? '<small> · ' + rcl + '</small>' : '')) +
        sndRow('Not yet, 24 hours have not passed', rp ? n(rwait) + (rwait && rp.next_ready ? '<small> · the first is ready ' + esc(dubaiStamp(rp.next_ready)) + ' Dubai time</small>' : '') : '…') +
        sndRow('Left out', rp ? n(rother) + (rother ? '<small> · ' + Object.keys(rsk).filter(function (k) { return k.indexOf('Waiting') !== 0; }).map(function (k) { return n(rsk[k]) + ' ' + esc(k.toLowerCase()); }).join(', ') + '</small>' : '') : '…') +
        sndRow('Sending time', rmins == null ? '…' : (rn ? 'about ' + (rmins >= 120 ? (Math.round(rmins / 6) / 10) + ' hours' : rmins + ' minutes') : 'nothing to send') + '<small> · ' + n(i.slot_cap) + ' every ' + n(i.slot_minutes) + ' minutes, ' + hm(winFrom(i)) + ' to ' + hm(winTo(i)) + '</small>') +
        sndRow('From', fromTxt(i)) + '</div>' +
        '<label class="nvb-sl" for="dsTyped">Type <b>RESEND</b> to confirm</label><input id="dsTyped" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" value="' + esc(DS.typed) + '">' +
        '<p class="nvb-small">The same message, word for word, once more to a client Meta held back (131049 or 130472), 24 hours after the first try. Never a third time. A number WhatsApp cannot reach is not retried. Anyone who wrote STOP, wrote back, opted out or was messaged in the last 24 hours is left out.</p>';
      foot = '<button type="button" class="nvb-btn pri" data-ds="askgo"' + (askOk() ? '' : ' disabled') + '>Send again' + (rn == null ? '' : ' to ' + n(rn)) + '</button>';
    } else {
      var pv = a.pv, live = a.live, nq = pv ? pv.ok : null, ahead = sums().queued, blocks = (i.blocks || []);
      var lots = nq == null ? null : Math.ceil((nq + ahead) / i.slot_cap), mins = lots == null ? null : lots * i.slot_minutes, hrs = mins == null ? '…' : (mins >= 120 ? (Math.round(mins / 6) / 10) + ' hours' : mins + ' minutes');
      var dropped = '';
      if (pv) { var sk = pv.skip || {}, dk = Object.keys(sk); dropped = dk.length ? ' · dropped now: ' + dk.map(function (k) { return n(sk[k]) + ' ' + esc(k.toLowerCase()); }).join(', ') : ' · nobody dropped'; }
      head = 'Send ' + blastName();
      body = '<div class="nvb-sbanner ' + (live ? 'bad' : 'warn') + '">' + (live ? 'LIVE: this sends real WhatsApp messages to real clients.' : 'Dry run: nothing goes to any client. It only runs the queue and the pace.') + '</div>' +
        '<div class="nvb-srows">' + sndRow('Blast', esc(blastLine())) +
        sndRow('Who', esc(waveName())) +
        sndRow('Clients on the list', pv ? n(pv.total) : '…') +
        sndRow('After the re-check', a.err ? '<span class="nvb-err">Could not check: ' + esc(a.err) + '</span>' : pv ? n(pv.ok) + ' will be queued<small>' + dropped + '</small>' : 'Checking the opt-out lists and the gap…') +
        sndRow('Template', '<code>' + esc(i.tpl) + '</code>') +
        sndRow('Header image', i.has_image ? 'The header photo for this blast' : 'Not set yet') +
        sndRow('Cost, at most', nq == null ? '…' : 'AED ' + n(Math.round(nq * RATE_AED)) + '<small> · about USD ' + n(Math.round(nq * RATE_USD)) + '; an undelivered message is not charged</small>') +
        sndRow('Sending time', nq == null ? '…' : esc(hrs) + '<small> · ' + n(i.slot_cap) + ' every ' + n(i.slot_minutes) + ' minutes, ' + hm(winFrom(i)) + ' to ' + hm(winTo(i)) + (ahead ? ', after the ' + n(ahead) + ' already queued' : '') + '</small>') +
        (rtRows() && pv ? fromRowsHtml(pv.cells) : sndRow('From', fromTxt(i))) + '</div>' +
        (live && blocks.length ? '<p class="nvb-err nvb-small" role="alert">Still to do before it can go: ' + blocks.map(esc).join('; ').toLowerCase() + '.</p>' : '') +
        (live && a.need ? '<label class="nvb-sl" for="dsTyped">Type <b>' + esc(a.need) + '</b> to confirm</label><input id="dsTyped" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" value="' + esc(DS.typed) + '">' : '') +
        '<p class="nvb-small">' + (i.cross_rules ? 'Anyone on an opt-out list, written to in the last 24 hours, or whose last message failed, is dropped again at queue time and once more just before their message goes.' : 'Anyone on an opt-out list, who wrote STOP, or whose last message in this blast failed, is dropped again at queue time and once more just before their message goes. Clients on another December blast are NOT dropped.') + '</p>';
      foot = '<button type="button" class="nvb-btn pri" data-ds="askgo"' + (askOk() ? '' : ' disabled') + '>' + (live ? 'Send ' : 'Dry run ') + (nq == null ? '' : n(nq) + ' messages') + '</button>';
    }
    return '<div class="cbl"><div class="cbl-modal"><div class="cbl-bigcal cbl-card nvb-sm" role="dialog" aria-modal="true" aria-label="' + esc(head) + '"><div class="cbl-big-h"><b>' + esc(head) + '</b><button type="button" class="cbl-big-x" data-ds="askno">Close</button></div>' +
      '<div class="nvb-sbody">' + body + '</div><div class="nvb-sfoot"><button type="button" class="nvb-btn" data-ds="askno">Cancel</button>' + foot + '</div></div></div></div>';
  }

  // Blow-dry only (Kate, 16 Dec 2026): waves 2 and 3 are held back (left_out) until released here. Releasing queues and sends nothing.
  function releaseHtml() {
    var W = window.DEC_WAVES; if (window.DEC_PAGE_BLAST !== 'dec-blowdry' || !W || !W.w1) return '';
    var rows = '', next = 0, size = {}, qd = {};
    [1, 2, 3].forEach(function (k) {
      var o = W['w' + k] || {}, tot = 0; (o.all || []).forEach(function (x) { tot += Number(x || 0); });
      var parked = Number(o.parked || 0), q = Number(o.queued || 0); size[k] = tot; qd[k] = q;
      var st = parked > 0 ? 'Held back' : (tot > 0 && q >= tot * 0.9) ? 'In the sender, queued ' + n(q) + ' of ' + n(tot) : q > 0 ? 'In the sender, queued ' + n(q) + ' of ' + n(tot) : 'In the sender, not queued yet';
      if (!next && parked > 0) next = k;
      rows += sndRow('Wave ' + k + ', ' + n(tot) + ' clients', esc(st));
    });
    var body;
    if (!next) body = '<p class="nvb-small">All three waves are released.</p>';
    else {
      // Kate, 16 Dec 2026: the check counts only the salons that really have a live message (a salon left out of the send, like KCA on 16 Dec, does not hold the next wave back). Same rule as dec_blowdry_release_wave.
      var pt = size[next - 1], pq = qd[next - 1], po = W['w' + (next - 1)] || {};
      if (po.qs && po.all) { var st2 = 0, sq2 = 0; po.qs.forEach(function (x, ix) { if (Number(x || 0) > 0) { st2 += Number(po.all[ix] || 0); sq2 += Number(x || 0); } }); if (st2 > 0) { pt = st2; pq = sq2; } }
      var ok = pt > 0 && pq >= pt * 0.9;
      body = ok ? '<div class="nvb-sbtns">' + btn('relask:' + next, 'Release wave ' + next + '…', { pri: true, off: DS.busy }) + '</div>'
        : '<p class="nvb-small nvb-err" role="alert">Wave ' + (next - 1) + ' is not queued yet (' + n(pq) + ' of ' + n(pt) + '). Queue it first, then release wave ' + next + '.</p>';
    }
    return '<div class="cbl-card cbl-when nvb-send" id="dsWaves"><h3>The 3 waves</h3><p class="nvb-small">Wave 1 is what the sender carries first. Waves 2 and 3 are held back until you release them one at a time. Releasing only moves them into the list the sender reads: it queues nothing and sends nothing, and you still press <b>Send to anyone not sent yet</b>.</p>' +
      rows + body + '</div>';
  }


  /* Which number sends it (Kate, 16 Dec 2026; migrations/dec_send_branch_route.sql). One switch per salon: its clients go from the call centre number or from that salon's own number.
     A client only ever goes from HER OWN salon's number. A salon number can be switched on only after a test from that number went through for this blast (templates belong to the number). */
  function rtRows() { return (DS.route && DS.route.length) ? DS.route : null; }
  function rtOwnOn() { var r = rtRows(); return r ? r.filter(function (x) { return x.on; }) : []; }
  function fromTxt(i) {   // the "From" line everywhere: the call centre number, plus the salon numbers that are switched on
    var on = rtOwnOn(); if (!on.length) return esc(i.channel);
    return esc(i.channel) + ' and the own number of ' + on.map(function (x) { return esc(x.label); }).join(', ');
  }
  function fromRowsHtml(cells) {   // the split of a wave by number, for the confirm window
    var r = rtRows(); if (!r) return '';
    var by = {}; (cells || []).forEach(function (c) { by[c.s] = (by[c.s] || 0) + Number(c.n || 0); });
    var cc = 0, parts = [];
    r.forEach(function (x) { var k = by[x.salon] || 0; if (x.on) { if (k) parts.push(esc(x.label) + ' ' + n(k) + ' from ' + esc(x.number)); } else cc += k; });
    return sndRow('From', (cc ? 'Call centre ' + n(cc) : '') + (cc && parts.length ? ' · ' : '') + parts.join(' · ') + (parts.length ? '<small> · each client goes from her own salon’s number</small>' : ''));
  }
  function routeHtml() {
    var r = rtRows(); if (!r || foreign()) return '';
    var own = 0, cc = 0, rows = '', waitMoved = 0;
    r.forEach(function (x) {
      var on = !!x.on; if (on) own += Number(x.list_n || 0); else cc += Number(x.list_n || 0); waitMoved += Number(x.waiting_own || 0);
      var t = DS.rtTest[x.salon] || '';
      rows += '<div class="rt-row"><div class="rt-who"><b>' + esc(x.label) + '</b><span>' + n(x.list_n) + ' clients on this list' + (Number(x.waiting) ? ' · ' + n(x.waiting) + ' waiting to go' : '') + '</span></div>' +
        '<div class="rt-sel"><select data-rtsel="' + x.salon + '" aria-label="Number that sends ' + esc(x.label) + '"' + (DS.busy ? ' disabled' : '') + '>' +
        '<option value="0"' + (on ? '' : ' selected') + '>Call centre</option>' +
        '<option value="1"' + (on ? ' selected' : '') + (x.ready ? '' : ' disabled') + '>' + (x.ready ? 'Own number' : 'Own number (test it first)') + '</option></select></div>' +
        '<div class="rt-st">' + (on ? '<span class="chip good">Sends from ' + esc(x.number) + '</span>' : '<span class="chip">Sends from the call centre</span>') +
        (x.ready ? '' : '<span class="chip warn">Not tested from this number yet</span><button type="button" class="nvb-btn rt-t" data-ds="rttest:' + x.salon + '"' + ((DS.busy || !i0().test_set) ? ' disabled' : '') + '>Test from ' + esc(x.number) + '</button>') + '</div>' +
        (t ? '<p class="nvb-small rt-tm" role="status">' + esc(t) + '</p>' : '') + '</div>';
    });
    return '<div class="cbl-card cbl-when nvb-send rt" id="dsRoute"><h3>Which number sends it?</h3>' +
      '<p class="nvb-small">A salon’s clients can go from that salon’s own number. Their replies then land with that salon’s team.</p>' +
      '<div class="nvb-sbtns"><button type="button" class="nvb-btn" data-ds="rtall:0"' + (DS.busy ? ' disabled' : '') + '>All from the call centre</button><button type="button" class="nvb-btn" data-ds="rtall:1"' + (DS.busy ? ' disabled' : '') + '>Each salon from its own number</button></div>' +
      rows +
      '<div class="rt-sum"><span class="chip">Call centre sends ' + n(cc) + '</span><span class="chip' + (own ? ' good' : '') + '">Salon numbers send ' + n(own) + '</span></div>' +
      (DS.rtMsg ? '<p class="nvb-small" role="status">' + esc(DS.rtMsg) + '</p>' : '') +
      '<p class="nvb-small">The automatic button reply only runs on the call centre number. A tap on a salon number is answered by that salon’s team. Messages still waiting move with the switch; messages already sent stay as they are.</p>' +
      '<p class="nvb-small">A salon number can be switched on once a test from it has gone through for this blast. The test goes to Kate’s own number, and needs sending switched on.</p></div>';
  }
  function i0() { return DS.info || {}; }
  // A test row as the database has it, plus what WhatsApp did with it: respond.io only accepts a message, Meta can refuse it a moment later (Kate, 21 Dec 2026, error #132000 on the gifting test).
  // dec-test-status reads that for this one test row; if it cannot be reached the plain row is used.
  async function testGet(id) {
    var s = await rpc('dec_send_test_get', { p_id: id });
    if (s && s.status === 'sent' && !s.dry && s.delivery !== 'delivered' && s.delivery !== 'read' && s.delivery !== 'failed') {
      try { var r = await client().functions.invoke('dec-test-status', { body: { id: id } }); if (r && r.data && r.data.status) return r.data; } catch (e) { /* the plain row below */ }
    }
    return s;
  }
  async function rtTest(salon) {
    DS.rtTest[salon] = 'Sending the test…'; DS.busy = true; redraw();
    try {
      var id = await rpc('dec_send_route_test', { p_salon: salon });
      for (var k = 0; k < 45; k++) {
        await new Promise(function (r) { setTimeout(r, 2000); });
        var s = await testGet(id);
        if (!s) break;
        if (s.dry && s.status === 'sent') { DS.rtTest[salon] = 'Dry run: it went through the queue, nothing was posted. Go live to test for real.'; break; }
        if (s.status === 'sent' && (s.delivery === 'delivered' || s.delivery === 'read')) { DS.route = await rpc('dec_send_route_ready', { p_salon: salon, p_ready: true }); DS.rtTest[salon] = 'Delivered to Kate’s number from this salon (' + s.delivery + '), so the template is there. You can switch this salon on.'; break; }
        if (s.status === 'sent' && s.delivery === 'failed') { DS.rtTest[salon] = 'Not delivered. WhatsApp refused it: ' + (s.err_code || 'no reason given') + '. Not marked ready.'; break; }
        if (s.status === 'failed' || s.status === 'skipped') { DS.rtTest[salon] = 'It did not go: ' + (s.error || s.status) + '. The template is probably not on this number yet.'; break; }
        DS.rtTest[salon] = s.status === 'sent' ? 'Accepted by respond.io, waiting for WhatsApp to confirm…' : 'Waiting for the sender… (sending has to be on)'; redraw();
      }
      if (/^(Accepted by respond|Waiting)/.test(DS.rtTest[salon] || '')) DS.rtTest[salon] = 'Accepted by respond.io, but WhatsApp has not confirmed it reached the phone. Not marked ready. Check the phone and try again.';
    } catch (e) { DS.rtTest[salon] = 'The test did not start: ' + (e.message || e); }
    DS.busy = false; redraw();
  }

  window.decSendHtml = function () {
    if (!DS.info && !DS.na && !DS.loading && !DS.err) load();
    var open = '<div class="ds-snd" id="dsSnd">';
    if (DS.na) return open + '<div class="cbl-card cbl-when nvb-send"><h3>Send from the site</h3><p class="nvb-small">Sending from this page is for Level 5 only. Kate sends it.</p></div></div>';
    var i = DS.info;
    if (foreign()) {
      var fq = sums().queued, fdef = window.DEC_PAGE_DEF !== false, fwhy = fq > 0 ? n(fq) + ' messages are still queued for ' + (i.blast_label || i.blast) + '. Let them go or cancel them on that blast first.' : !fdef ? 'This blast is not set up in the sender yet (no template, image and hours saved for it), so the sender cannot be pointed here.' : '';
      return open + '<div class="cbl-card cbl-when nvb-send"><h3>Send from the site</h3><p class="nvb-small"><b>The sender is pointed at ' + esc(i.blast_label || i.blast) + ', not at this blast.</b> Nothing can be sent from this page until it is pointed here. Pointing it only changes which blast the panel works on: it does not queue or send anything, and sending stays as it is (' + (!i.enabled ? 'off' : i.dry_run ? 'on, dry run' : 'on, live') + ').</p>' +
        (fwhy ? '<p class="nvb-small nvb-err" role="alert">' + esc(fwhy) + '</p>' : '') +
        (DS.err ? '<p class="nvb-err nvb-small" role="alert">' + esc(DS.err) + '</p>' : '') +
        (DS.note ? '<p class="nvb-small" role="status">' + esc(DS.note) + '</p>' : '') +
        '<div class="nvb-sbtns">' + btn('pointask', 'Point the sender at this blast…', { pri: true, off: DS.busy || !!fwhy }) + '</div></div>' + modalHtml() + '</div>';
    }
    if (!i) return open + '<div class="cbl-card cbl-when nvb-send"><h3>Send from the site</h3><p class="nvb-small">' + (DS.err ? 'It did not load: ' + esc(DS.err) : 'Loading…') + '</p></div></div>';
    var live = !i.dry_run, on = i.enabled, t = sums(), some = !!(DS.sal.length || DS.grp.length);
    var g = i.gate || {}, gs = Number(g.sent || 0), gf = Number(g.failed || 0), gp = Number(g.stop || 0);
    var st = i.paused ? ['bad', 'Paused'] : !on ? ['', 'Sending is off'] : i.dry_run ? ['warn', 'On, dry run'] : ['good', 'On, live'];

    // 1. the bar: Sending from the site
    var h = open + '<div class="cbl-card nvb-sbar"><div class="nvb-sbar-top"><h3>Sending from the site</h3><span class="chip ' + st[0] + '">' + st[1] + '</span>' +
      (i.dry_run ? '<span class="chip warn">Dry run: nothing goes to any client</span>' : '<span class="chip bad">Live: real messages</span>') + '</div>' +
      statusHtml() +
      '<p class="nvb-small">' + (rtOwnOn().length ? 'From: ' : 'One number: ') + fromTxt(i) + '. About ' + n(i.slot_cap) + ' every ' + n(i.slot_minutes) + ' minutes, ' + hm(winFrom(i)) + ' to ' + hm(winTo(i)) + ' Dubai time. A failed message is never retried and nobody is written to twice inside 24 hours.</p>' +
      '<p class="nvb-small nvb-gate">The gate pauses everything if STOP replies pass ' + n(i.stop_pct) + '% or failed messages pass ' + n(i.fail_pct) + '% of what has been sent. It starts judging once ' + n(i.gate_min) + ' have gone. So far:</p>' +
      '<div class="nvb-gs"><span><b>' + n(gs) + '</b>sent</span><span><b>' + n(gf) + '</b>failed<small>' + pctOf(gf, gs) + '</small></span><span><b>' + n(gp) + '</b>STOP<small>' + pctOf(gp, gs) + '</small></span></div>' +
      (i.paused ? '<p class="nvb-err nvb-small" role="alert"><b>' + esc(i.paused_reason || 'Paused') + '.</b> Look at the STOP and failed counts before you resume.</p>' : '') +
      (DS.err && !DS.ask ? '<p class="nvb-err nvb-small" role="alert">' + esc(DS.err) + '</p>' : '') +
      '<div class="nvb-sbtns">' + btn('onoff', on ? 'Switch sending off' : 'Switch sending on', { off: DS.busy }) +
      (i.dry_run ? btn('golive', 'Go live…', { off: DS.busy }) : btn('dry', 'Back to dry run', { off: DS.busy })) +
      (i.paused ? btn('resume', 'Resume all', { pri: true, off: DS.busy }) : btn('pause', 'Pause all', { red: true, off: DS.busy })) +
      btn('run', 'Run now', { off: DS.busy }) + '</div>' +
      fold('set', 'Reply flow and chats', (i.flow_ok ? 'flow checked' : 'flow not checked') + ', ' + (i.close_after ? 'chats close after sending' : 'chats stay open'),
        '<p>The reply buttons only answer when her chat is closed, so each chat is closed right after its message goes.</p><div class="nvb-sbtns">' +
        btn('flow', i.flow_ok ? 'Reply flow: undo the tick' : 'I checked the reply flow', { off: DS.busy }) +
        btn('close', i.close_after ? 'Close each chat after sending: ON' : 'Close each chat after sending: off', { off: DS.busy }) + '</div>') +
      '</div>';

    h += releaseHtml();
    h += routeHtml();
    // 2. the card: Send from the site
    var total = t.sent + t.queued + t.failed + t.skipped, done = t.sent + t.failed + t.skipped, gone = t.sent + t.failed, deliv = 0, any = ((i.cells || []).length > 0), act = t.queued > 0;
    (i.cells || []).forEach(function (c) { deliv += Number(c.delivered || 0); });
    h += '<div class="cbl-card cbl-when nvb-send"><h3>Send from the site</h3>';
    if (!any) h += '<p class="nvb-small">Not queued yet. The template is approved in respond.io, so this blast can be sent.</p>';
    else {
      var w = i.wave || null, sk = (w && w.skip) || {}, skKeys = Object.keys(sk), skipN = 0, ag = i.again || {};
      skKeys.forEach(function (k) { skipN += Number(sk[k] || 0); });
      var sentLine = i.first_sent ? 'first message ' + esc(dubaiTime(i.first_sent)) + (i.last_sent ? ', last ' + esc(dubaiTime(i.last_sent)) : '') + ' Dubai time' : 'nothing has gone yet';
      h += '<div class="nvb-sstate"><span class="chip ' + (i.paused ? 'warn' : act ? 'good' : '') + '">' + (i.paused ? 'Paused' : act ? 'Running' : 'Finished') + '</span><span class="chip bad">Live</span>' +
        '<span class="nvb-small">' + (w ? 'Queued ' + esc(dubaiStamp(w.at)) + ' by ' + esc(w.by || '') + ', with the photo · ' : 'With the photo · ') + sentLine + '</span></div>' +
        '<div class="nvb-prog" role="img" aria-label="' + done + ' of ' + total + ' done"><i style="width:' + (total ? Math.min(100, Math.round(done * 100 / total)) : 0) + '%"></i></div>' +
        '<div class="nvb-sc"><div><b>' + nn(t.queued, 'queued', 'still queued') + '</b><span>Queued</span></div><div><b>' + nn(t.sent, 'sent_ok', 'sent') + '</b><span>Sent</span></div>' +
        '<div><b>' + nn(deliv, 'reached', 'delivered or read') + '</b><span>Delivered or read</span></div><div class="' + (t.failed ? 'bad' : '') + '"><b>' + nn(t.failed, 'failed_any', 'failed') + '</b><span>Failed' + (gone ? ' · ' + pctOf(t.failed, gone) : '') + '</span></div>' +
        '<div class="' + (t.stop ? 'bad' : '') + '"><b>' + nn(t.stop, 'stop', 'STOP') + '</b><span>STOP' + (gone ? ' · ' + pctOf(t.stop, gone) : '') + '</span></div></div>' +
        '<p class="nvb-small">Delivered and STOP come from respond.io a few minutes after each send, then again at 30 minutes, 2, 8 and 24 hours.</p>';
      if (Number(ag.n || 0)) h += '<p class="nvb-small nvb-again"><b>Sent again: ' + nn(ag.n, 'again', 'sent again') + '</b> · ' + nn(ag.delivered || 0, 'again_delivered', 'sent again, delivered or read') + ' delivered or read, ' + nn(ag.failed || 0, 'again_failed', 'sent again, failed') + ' failed, ' +
        nn(ag.queued || 0, 'again_queued', 'sent again, still to go') + ' still to go. A client Meta refused is sent once more after 24 hours, never a third time; the Failed number above no longer counts the ones sent again.</p>';
      if (skipN || t.skipped) h += '<details class="nvb-fold nvb-sk" data-fold="left"' + (DS.fold.left ? ' open' : '') + '><summary><span>Left out when it was queued <small>' + n(skipN) + '</small>' + (t.skipped ? ' · skipped since ' + nn(t.skipped, 'skipped', 'dropped just before sending') : '') + '</span></summary><div class="in">' +
        skKeys.sort(function (x, y) { return sk[y] - sk[x]; }).map(function (k) { return '<div class="nvb-lf"><span>' + esc(k) + '</span><b>' + n(sk[k]) + '</b></div>'; }).join('') +
        (w && w.later ? '<p class="nvb-small">Counted a little after this wave was queued, so it can be a few off.</p>' : '') + (w && Number(w.waves) > 1 ? '<p class="nvb-small">For the last wave queued (' + esc(w.wave) + ').</p>' : '') + '</div></details>';
      var er = i.errors || [];
      if (er.length) h += '<details class="nvb-fold nvb-sk" open><summary><span>Why some did not go</span></summary><div class="in">' + er.map(function (e) { return '<div class="nvb-lf"><span>' + esc(e.e) + '</span><b>' + nn(e.n, 'notgone', 'did not go', String(e.e)) + '</b></div>'; }).join('') + '</div></details>';
      h += fold('by', 'By salon and group', '', progressHtml());
    }
    var dc = i.dry_cells || [];
    if (dc.length) h += '<p class="nvb-small">Dry run rows in the queue: ' + n(dc.reduce(function (x, c) { return x + Number(c.n || 0); }, 0)) + ' (nothing was posted).</p>';
    var tg = totalGo();
    h += fold('aud', 'Who would get it now', tg == null ? 'counting…' : n(tg), audienceHtml());
    h += fold('some', 'Send only some (optional)', some ? esc(waveName()) : 'everyone',
      '<p>Tap more than one to send to several. Leave both on All to send to everyone left.</p><div class="ds-pks" role="group" aria-label="Salon">' + pickRow('sal', SALONS, DS.sal, 'All salons') + '</div>' +
      '<div class="ds-pks" role="group" aria-label="Group">' + pickRow('grp', GROUPS, DS.grp, 'All groups') + '</div>');
    h += '<div class="nvb-sbtns">' + btn('queue', some ? 'Send ' + waveName() + ' only…' : (any ? 'Send to anyone not sent yet…' : 'Send…'), { pri: true, off: DS.busy }) +
      (i.paused ? btn('resume', 'Resume this blast', { off: DS.busy }) : (act ? btn('pause', 'Pause this blast', { off: DS.busy }) : '')) +
      (any && !act && t.failed > 0 && i.drill ? btn('resend', 'Resend failed…', { off: DS.busy }) : '') +
      (act ? btn('cancel', 'Cancel the rest' + (some ? ' (this wave)' : ''), { off: DS.busy }) : '') +
      btn('test', 'Test to Kate’s number', { off: DS.busy || !i.test_set }) + '</div>' +
      (DS.test ? '<p class="nvb-small">' + esc(DS.test) + '</p>' : '') +
      (DS.note ? '<p class="nvb-small" role="status">' + esc(DS.note) + '</p>' : '') + '</div>';
    return h + modalHtml() + '</div>';
  };

  /* The Pace box, under "When it goes out" (Kate, 11 Dec 2026: the same box as the November page, and it saves). Level 5 only: the database checks it.
     The window is in Dubai minutes of the day. The worker's timer runs 11:00 am to 4:59 pm Dubai, so the window is picked inside those hours. */
  var EVERY = [1, 5, 10, 15, 20, 30, 45, 60], WIN_LO = 660, WIN_HI = 1020, PER_MIN = 60;
  function paceCur() { var i = DS.info; return DS.pace || { cap: i.slot_cap, mins: i.slot_minutes, from: i.min_from, to: i.min_to }; }
  function paceOk(p) { return p.cap >= 1 && p.cap <= 1000 && p.cap === Math.floor(p.cap) && p.mins >= 1 && p.mins <= 120 && p.from >= WIN_LO && p.to <= WIN_HI && p.to > p.from; }
  function paceSum(p) {
    if (!paceOk(p)) return 'Check the pace: messages from 1 to 1,000, and the window has to end after it starts.';
    var real = Math.min(p.cap, PER_MIN * p.mins);   // the sender takes PER_MIN a minute (dec_send_config.per_run: 13 until 15 Dec 2026, 60 since the sender works 6 clients at a time), so a bigger number typed here does not go faster
    var day = (Math.floor((p.to - 1) / p.mins) - Math.floor(p.from / p.mins) + 1) * real, left = sums().queued;   // the batches that touch the window, as dec_send_claim counts them
    return 'Up to <b>' + n(day) + '</b> a day. Still to send: <b>' + n(left) + '</b>' + (left > 0 && day > 0 ? ', about ' + (left <= day ? 'one day' : Math.ceil(left / day) + ' days') + ' at this pace' : ', nothing is waiting') + '.' +
      (p.cap > real ? ' The sender takes about ' + PER_MIN + ' a minute, so about ' + n(real) + ' every ' + n(p.mins) + (p.mins === 1 ? ' minute' : ' minutes') + ' is the most that goes.' : '');
  }
  function paceRead() {
    var g = function (id) { var e = document.getElementById(id); return e ? Number(e.value) : NaN; };
    return { cap: g('dsPcap'), mins: g('dsPmin'), from: g('dsPfrom'), to: g('dsPto') };
  }
  window.decSendPaceHtml = function () {
    if (foreign()) return '<div class="nvb-pace" id="dsPace"><h4 class="nvb-h4">Pace</h4><p class="nvb-small">The pace box is for the blast the sender is pointed at, and that is ' + esc(DS.info.blast_label || DS.info.blast) + ' now. It shows here once the sender is pointed at this blast.</p></div>';
    var i = DS.info; if (!i || DS.na) return '';
    var p = paceCur();
    var times = function (sel, lo, hi) { var o = '', seen = false; for (var m = lo; m <= hi; m += 30) { if (m === sel) seen = true; o += '<option value="' + m + '"' + (m === sel ? ' selected' : '') + '>' + hm(m) + '</option>'; } return (seen || isNaN(sel) ? '' : '<option value="' + sel + '" selected>' + hm(sel) + '</option>') + o; };
    var ev = EVERY.indexOf(p.mins) < 0 && !isNaN(p.mins) ? EVERY.concat([p.mins]).sort(function (a, b) { return a - b; }) : EVERY;
    var ms = ev.map(function (m) { return '<option value="' + m + '"' + (m === p.mins ? ' selected' : '') + '>' + m + (m === 1 ? ' minute' : ' minutes') + '</option>'; }).join('');
    return '<div class="nvb-pace" id="dsPace"><h4 class="nvb-h4">Pace</h4><p class="nvb-small">How many messages go out, how often and inside which hours (Dubai time, between 11:00 am and 5:00 pm). It applies to messages that have not gone yet.</p>' +
      '<div class="nvb-pg"><label>Messages<input id="dsPcap" type="number" inputmode="numeric" min="1" max="1000" step="10" value="' + (isNaN(p.cap) ? '' : p.cap) + '"></label>' +
      '<label>Every<select id="dsPmin">' + ms + '</select></label>' +
      '<label>Window starts<select id="dsPfrom">' + times(p.from, WIN_LO, WIN_HI - 30) + '</select></label>' +
      '<label>Window ends<select id="dsPto">' + times(p.to, WIN_LO + 30, WIN_HI) + '</select></label></div>' +
      '<p class="nvb-small" id="dsPsum">' + paceSum(p) + '</p>' +
      (DS.paceErr ? '<p class="nvb-err nvb-small" role="alert">' + esc(DS.paceErr) + '</p>' : '') +
      '<div class="nvb-sbtns"><button type="button" class="nvb-btn" data-ds="pace"' + (DS.busy ? ' disabled' : '') + '>Save pace</button>' +
      (DS.paceMsg ? '<span class="nvb-small" role="status">' + esc(DS.paceMsg) + '</span>' : '') + '</div></div>';
  };
  async function savePace() {
    var p = paceRead();
    if (!paceOk(p)) { DS.pace = p; DS.paceMsg = ''; DS.paceErr = 'Check the pace: messages from 1 to 1,000 (whole number), and the window has to end after it starts.'; redraw(); return; }
    if (DS.busy) return; DS.busy = true; DS.paceErr = ''; DS.paceMsg = ''; DS.pace = p; redraw();
    try {
      var r = await rpc('dec_send_config_set', { p_patch: { slot_cap: p.cap, slot_minutes: p.mins, min_from: p.from, min_to: p.to } });
      if (r && r.cells && r.dry_run != null) DS.info = r; else await load(true);
      DS.pace = null; DS.paceMsg = 'Saved: ' + n(p.cap) + ' every ' + n(p.mins) + ' minutes, ' + hm(p.from) + ' to ' + hm(p.to) + '.';
    } catch (e) { DS.paceErr = 'Not saved: ' + String(e.message || e); }
    DS.busy = false; redraw(); arm();
  }

  // ── Results tab (Kate, 11 Dec 2026): the real figures from dec_results (migrations/dec_results.sql), counts only. Levels 3 and 5; a figure opens its names only for Level 5. ──
  var DR = { res: null, days: null, daysErr: '', loading: false, err: '', timer: null };
  async function loadRes() {
    if (DR.loading) return;
    DR.loading = true;
    try { DR.res = await rpc('dec_results'); DR.err = ''; } catch (e) { DR.err = String(e.message || e); }
    try { DR.days = await rpc('dec_results_days'); DR.daysErr = ''; } catch (e) { DR.days = null; DR.daysErr = String(e.message || e); }
    DR.loading = false;
    redraw();
    if (DR.timer) clearTimeout(DR.timer);
    DR.timer = setTimeout(function () { if (document.getElementById('decRs')) loadRes(); }, 60000);   // looks again every minute while Results is on screen
  }
  function rn(v, metric, title, f) { var t = n(v); return (window.TRSD && Number(v) > 0 && DR.res && DR.res.drill && metric) ? window.TRSD.num(t, drillSpec(metric, title, null, f)) : t; }
  function pct(a, b) { return b > 0 ? (a * 100 / b) : 0; }
  // The money figures open the clients behind them (Kate, 14 Dec 2026: "Paid at the till so far, must be clickable so we could see what type of services these clients have booked").
  // dec_paid_drill (migrations/dec_paid_drill.sql, Level 5) counts exactly like the figure. Two views: the clients with what each one paid for, and the same money by type of service.
  function paidSpec(metric, title) {
    var got = null, load = async function () { return got || (got = await rpc('dec_paid_drill', { p_metric: metric })); };
    var sn = {}, gn = {}; SALONS.forEach(function (x) { sn[x[0]] = x[1]; }); GROUPS.forEach(function (x) { gn[x[0]] = x[1]; });
    return { title: 'December smoothing: ' + title, sub: 'What each client paid at the till since her message went out. Names and phone numbers, Level 5 only.', cur: 'AED', views: [
      { id: 'clients', label: 'Clients', load: async function () {
        var r = await load();
        var rows = (r.rows || []).map(function (x) { var d = String(x.ph || '').replace(/[^\d+]/g, ''); return { c: x.c || '', ph: d ? (d.charAt(0) === '+' ? d : '+' + d) : '', s: sn[x.s] || x.s || '', g: gn[x.g] || x.g || '', br: String(x.br || '').split(',').filter(Boolean).map(function (c) { return BRN[c] || c; }).join(', '), aed: Number(x.aed || 0), d: x.d || '', cats: x.cats || '', it: x.it || '' }; });
        return { cols: [{ k: 'c', l: 'Client', cb: 'ph' }, { k: 'ph', l: 'Phone' }, { k: 's', l: 'Messaged from' }, { k: 'g', l: 'Group' }, { k: 'br', l: 'Branch paid at' }, { k: 'aed', l: 'Paid', t: 'aed' }, { k: 'd', l: 'Last visit', t: 'date' }, { k: 'cats', l: 'What type of service' }, { k: 'it', l: 'Every line paid' }], rows: rows,
          empty: 'Nobody here yet.', note: r.total > rows.length ? 'Showing the first ' + n(rows.length) + ' of ' + n(r.total) + '.' : '' };
      } },
      { id: 'mix', label: 'By type of service', load: async function () {
        var r = await load();
        var rows = (r.mix || []).map(function (x) { return { cat: x.cat || '', fam: x.kind === 'product' ? 'Product' : 'Service', clients: Number(x.clients || 0), lines: Number(x.lines || 0), aed: Number(x.aed || 0) }; });
        return { cols: [{ k: 'cat', l: 'Type of service' }, { k: 'fam', l: 'Service or product' }, { k: 'clients', l: 'Clients', t: 'num' }, { k: 'lines', l: 'Lines', t: 'num' }, { k: 'aed', l: 'Paid', t: 'aed' }], rows: rows,
          empty: 'Nothing paid yet.', note: 'A client who paid for two types counts once under each, so the Clients column does not add up to the total.' };
      } }] };
  }
  // "Booked a smoothing" opens the clients behind it (Kate, 17 Dec 2026: "yung 2 dyan dapat clickable ... nakikita kung sino nag book and which branch").
  // dec_booked_drill (migrations/dec_booked_drill.sql, Level 5) counts exactly like the figure: a smoothing appointment booked after her message went out. Branch = where the appointment is.
  function bookedSpec(title, f) {
    f = f || {};
    var got = null, load = async function () { var a = {}; if (f.salon) a.p_salon = f.salon; if (f.grp) a.p_grp = f.grp; return got || (got = await rpc('dec_booked_drill', a)); };
    var sn = {}, gn = {}; SALONS.forEach(function (x) { sn[x[0]] = x[1]; }); GROUPS.forEach(function (x) { gn[x[0]] = x[1]; });
    return { title: 'December smoothing: ' + title, sub: 'Who booked a smoothing after her message went out, and at which branch. Names and phone numbers, Level 5 only.', views: [
      { id: 'clients', label: 'Clients', load: async function () {
        var r = await load();
        var rows = (r.rows || []).map(function (x) {
          var d = String(x.ph || '').replace(/[^\d+]/g, '');
          return { c: x.c || '', ph: d ? (d.charAt(0) === '+' ? d : '+' + d) : '', b: sn[x.b] || x.b || '', ap: dmy(x.d) + (x.t ? ', ' + String(x.t).slice(0, 5) : ''), sv: x.sv || '', bk: x.bk ? dubaiStamp(x.bk) : '',
            more: Number(x.n || 0) > 1 ? n(x.n) + ' booked' : '', s: sn[x.s] || x.s || '', g: gn[x.g] || x.g || '' };
        });
        return { cols: [{ k: 'c', l: 'Client', cb: 'ph' }, { k: 'ph', l: 'Phone' }, { k: 'b', l: 'Branch booked at' }, { k: 'ap', l: 'Appointment' }, { k: 'sv', l: 'Service' }, { k: 'bk', l: 'Booked on, Dubai time' }, { k: 'more', l: 'Smoothings booked' }, { k: 's', l: 'Messaged from' }, { k: 'g', l: 'Group' }], rows: rows,
          empty: 'Nobody has booked a smoothing since the message yet.', note: r.total > rows.length ? 'Showing the first ' + n(rows.length) + ' of ' + n(r.total) + '.' : '' };
      } }] };
  }
  function bn(text, count, title, f) { return (window.TRSD && Number(count) > 0 && DR.res && DR.res.drill) ? window.TRSD.num(text, bookedSpec(title, f)) : text; }
  function pn(text, count, metric, title) { return (window.TRSD && Number(count) > 0 && DR.res && DR.res.drill) ? window.TRSD.num(text, paidSpec(metric, title)) : text; }
  // Why they did not arrive (Kate, 14 Dec 2026: "make adhd friendly"). One row per reason, biggest first: the number, what it means in plain words, whether we paid, and a bar to see
  // the size at a glance. respond.io's own wording and code stay one tap away in the tooltip. A reason we do not know yet shows respond.io's words as they are.
  var WHY = [
    { re: /131049/, head: 'Meta’s marketing limit', say: 'Meta caps how many marketing messages one person gets. Hers was full, so it did not go out.', free: true },
    { re: /130472/, head: 'Held back by a Meta test', say: 'Her number is part of an experiment Meta runs, so it held our message back.', free: true },
    { re: /undeliverable|131026/i, head: 'WhatsApp could not deliver it', say: 'Her number may not be on WhatsApp, or her WhatsApp is out of date.' },
    { re: /loading|redis/i, head: 'respond.io was busy for a moment', say: 'A hiccup on their side, not a problem with her number.' }
  ];
  function whyHtml(reasons, failed) {
    var rows = (reasons || []).slice(0, 5).map(function (x) {
      var raw = String(x.reason || 'No reason given'), m = null, k;
      for (k = 0; k < WHY.length; k++) if (WHY[k].re.test(raw)) { m = WHY[k]; break; }
      return { n: Number(x.n || 0), raw: raw, m: m };
    });
    if (!rows.length) return '';
    var top = Math.max.apply(null, rows.map(function (x) { return x.n; })) || 1, free = rows.reduce(function (a, x) { return a + (x.m && x.m.free ? x.n : 0); }, 0);
    var h = '<p class="dsw-sum"><b>' + n(failed || rows.reduce(function (a, x) { return a + x.n; }, 0)) + '</b> messages did not arrive.' + (free ? ' <b>' + n(free) + '</b> of them cost us nothing.' : '') + ' Biggest reason first.</p><ul class="dsw">';
    rows.forEach(function (x) {
      var code = (x.raw.match(/\b\d{5,6}\b/) || [''])[0];
      h += '<li class="dsw-r' + (x.m && x.m.free ? ' free' : '') + '" title="respond.io says: ' + esc(x.raw) + '"><b class="dsw-n">' + n(x.n) + '</b><div class="dsw-t"><strong>' + esc(x.m ? x.m.head : x.raw) + '</strong>' +
        (x.m && x.m.free ? '<em class="dsw-tag">Not charged</em>' : '') + (x.m ? '<span>' + esc(x.m.say) + '</span>' : '') + (code && x.m ? '<small>Meta code ' + esc(code) + '</small>' : '') +
        '<i class="dsw-bar"><u style="width:' + Math.max(3, Math.round(x.n * 100 / top)) + '%"></u></i></div></li>';
    });
    return h + '</ul>';
  }
  function one(x) { return (Math.round(x * 10) / 10).toFixed(1); }
  var SMOOTH_AVG = 1000;   // about AED 1,000 a smoothing after 20% off (868 / 1,028 / 1,120 / 1,280 by length); an estimate, and the page says so
  // Results in the November standard (docs/BLAST-REPORT-STANDARD.md, Kate 11 Dec 2026: "base its format and UI on November database blasts for uniformity"): nine sections in the same order,
  // each opens with its question, Visual | Table on 1, 2, 4, 5, 6, 7, 8, a section with nothing to read yet stays in place and says what it waits for. Extra sections come AFTER the nine, unnumbered.
  function tbl(id, cols, rows, tot) {
    if (window.decSheet) return window.decSheet(id, cols, rows, tot) + (window.decXb ? window.decXb(id) : '');
    return rvTable(cols.map(function (c) { return [c.l, c.n ? 'n' : '']; }), rows.map(function (r) { return cols.map(function (c) { return c.h ? c.h(r) : esc(String(c.v(r) == null ? '' : c.v(r))); }); }));
  }
  function wait(l, why) { return '<div class="nvb-rs-nums"><div class="wait"><small>' + esc(l) + '</small><b>Not readable yet</b><span class="cbl-live">' + esc(why) + '</span></div></div>'; }
  function dmy(d) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ''); return m ? m[3] + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + ' ' + m[1] : String(d || ''); }
  function tstrip(x) { var m = /(\d\d:\d\d)$/.exec(x || ''); return m ? m[1] : x; }
  function rbar(name, e, tip) {
    var sentN = Number(e.sent || 0), d = Number(e.read || 0) + Number(e.delivered || 0), f = Number(e.failed || 0), u = Number(e.unconfirmed || 0), w = function (x) { return sentN ? Math.round(x * 1000 / sentN) / 10 : 0; };
    var t = name + ': ' + n(sentN) + ' accepted. ' + n(d) + ' delivered or read' + (sentN ? ' (' + Math.round(d * 100 / sentN) + '%)' : '') + ', ' + n(f) + ' failed, ' + n(u) + ' not confirmed yet.';
    return '<div class="nvb-rs-bar nvb-hrow" tabindex="0" data-tip="' + esc(t) + '"><span>' + esc(name) + '</span><div class="nvb-rs-track" role="img" aria-label="' + esc(t) + '"><i class="d" style="width:' + w(d) + '%"></i><i class="x" style="width:' + w(f) + '%"></i><i class="w" style="width:' + w(u) + '%"></i></div><span>' + n(sentN) + ' accepted</span></div>';
  }
  var BARLEG = '<div class="nvb-rs-leg"><span><b class="d"></b>Delivered or read</span><span><b class="x"></b>Failed</span><span><b class="w"></b>Not confirmed yet</span></div>';
  // A table cell opens its own clients: fOf(row) names the salon or the day, label(row) is the words for the window title.
  function dlvCols(first, nameOf, fOf, label) {
    var c = function (metric, title) { return function (e) { return rn(Number(e[metric === 'sent_all' ? 'sent' : metric === 'delivered_only' ? 'delivered' : metric === 'failed_dlv' ? 'failed' : metric] || 0), metric, title + ', ' + label(e), fOf(e)); }; };
    return [{ l: first, v: nameOf }, { l: 'Accepted', n: 1, v: function (e) { return Number(e.sent || 0); }, h: c('sent_all', 'Accepted') },
      { l: 'Read', n: 1, v: function (e) { return Number(e.read || 0); }, h: c('read', 'Read') },
      { l: 'Delivered only', n: 1, v: function (e) { return Number(e.delivered || 0); }, h: c('delivered_only', 'Delivered, not read yet') },
      { l: 'Not confirmed', n: 1, v: function (e) { return Number(e.unconfirmed || 0); }, h: c('unconfirmed', 'Not confirmed yet') },
      { l: 'Failed', n: 1, v: function (e) { return Number(e.failed || 0); }, h: function (e) { return '<span class="f">' + c('failed_dlv', 'Did not arrive')(e) + '</span>'; } }];
  }
  window.decResultsHtml = function () {
    if (!DR.res && !DR.loading && !DR.err) loadRes();
    if (!DR.res) return '<div class="nvb-rs" id="decRs"><div class="cbl-card nvb-rs-sec"><h3>December smoothing results</h3><p class="nvb-small">' + (DR.err ? 'Results did not load: ' + esc(DR.err) : 'Reading the numbers…') + '</p></div></div>';
    var r = DR.res, t = r.total || {}, sent = Number(t.sent || 0), read = Number(t.read || 0), dlv = Number(t.delivered || 0), reached = read + dlv, failed = Number(t.failed || 0), stop = Number(t.stop || 0), rate = Number(r.rate || 0.21);
    var booked = Number(t.booked_smooth || 0), paidAll = Number(t.paid_aed || 0), paidSm = Number(t.smooth_paid_aed || 0), unc = Number(t.unconfirmed || 0), spent = Math.max(sent - failed, 0) * rate;
    var qd = window.decQaData ? window.decQaData() : null, rep = Number(t.replied || 0), chatsN = qd && qd.read ? Number(qd.chats || 0) : 0;
    // Wrote back (Kate, 14 Dec 2026: "0? imposible"). Two readers count it: the WhatsApp status check (everyone, but only 'she wrote something since the send') and the chat reader
    // (the actual chats, but only the clients read so far). The bigger of the two is the honest floor. A 0 from a chat reader that read clients and saved none is not a count, so it shows a dash.
    var wrote = Math.max(rep, chatsN), wroteOk = !(qd && qd.read && !chatsN && !rep && !Number(t.wa_after || 0)),
      wroteNote = !wroteOk ? 'not counted yet: the chat reader has read ' + n(qd.read) + ' of ' + n(qd.of) + ' clients and saved no chat' : (qd && qd.read ? 'at least this many, ' + n(qd.read) + ' of ' + n(qd.of) + ' clients read so far' : (Number(t.wa_after || 0) ? 'a reply or text since the send' : 'read after the next WhatsApp check (last ' + esc(r.wa_check ? dubaiStamp(r.wa_check) : 'never') + ')'));
    var cell = function (l, v, note) { return '<div><small>' + esc(l) + '</small><b>' + v + '</b><span class="cbl-live">' + note + '</span></div>'; };
    var SN = {}, GN = {}; SALONS.forEach(function (x) { SN[x[0]] = x[1]; }); GROUPS.forEach(function (x) { GN[x[0]] = x[1]; });
    var days = DR.days || [], salons = r.salons || [], groups = r.groups || [], pace = r.pace || [];
    var chips = '<div class="nvb-rs-chips"><span class="cbl-chip">' + (r.first_send ? 'Sending since ' + esc(dubaiStamp(r.first_send)) : 'Nothing has been sent yet') + '</span><span class="cbl-chip">' + n(r.queued) + ' still waiting</span><span class="cbl-chip">Sales to ' + esc(String(r.sales_to || '').slice(0, 10)) + '</span><span class="cbl-chip">Bookings pulled ' + esc(String(r.bookings_pulled || '').slice(0, 10)) + '</span></div>';
    var out = '<div class="cbl-head"><div><div class="cbl-eyebrow">December blasts · Smoothing · Results</div><h2>How the December smoothing blast did</h2></div></div>' + chips +
      '<p class="nvb-rs-intro">One message per client, and a client counts once. Read live from the database every minute: it moves while delivery statuses and bookings come in. Tap a figure with a dotted underline to see the clients behind it' + (r.drill ? '.' : ' (names open for Level 5 only).') + '</p>';

    // 1. The campaign so far
    var M1 = [['Accepted by respond.io', rn(sent, 'sent_all', 'Accepted by respond.io'), 'one message per client'],
      ['Delivered or read', rn(reached, 'reached', 'Delivered or read'), one(pct(reached, sent)) + '% of accepted' + (unc ? ', ' + n(unc) + ' not confirmed yet' : '')],
      ['Did not arrive', rn(failed, 'failed_dlv', 'Did not arrive'), one(pct(failed, sent)) + '% of accepted. Mostly Meta’s marketing limit: not charged'],
      ['Wrote back', wroteOk ? rn(wrote, 'replied', 'Wrote back or texted') : '–', wroteNote],
      ['Booked a smoothing', bn(n(booked), booked, 'Booked a smoothing'), 'a smoothing booked from today on'],
      ['STOP', rn(stop, 'stop', 'Wrote STOP'), one(pct(stop, sent)) + '% of accepted. Limit ' + esc(String((r.gate || {}).stop_pct || 2)) + '%'],
      ['Paid so far', pn('AED ' + n(Math.round(paidAll)), t.paid_clients, 'paid', 'Paid so far'), n(t.paid_clients) + ' clients, everything they bought. Smoothing is AED ' + n(Math.round(paidSm)) + ' of it, from ' + n(t.smooth_paid_clients)],
      ['Spent (at most)', 'AED ' + n(Math.round(spent)), 'at AED ' + rate + ' a delivered message']];
    out += rsSec('1. The campaign so far', 'How many went out, what came back and what it cost.',
      rvOn('s1') === 'table' ? tbl('rs-s1', [{ l: 'Measure', v: function (m) { return m[0]; } }, { l: 'Count', v: function (m) { return m[1].replace(/<[^>]+>/g, ''); }, h: function (m) { return m[1]; } }, { l: 'What it is', v: function (m) { return m[2].replace(/<[^>]+>/g, ''); }, h: function (m) { return m[2]; } }], M1, null)
        : '<div class="nvb-rs-nums">' + M1.map(function (m) { return cell(m[0], m[1], m[2]); }).join('') + '</div>', '', rvToggle('s1'));

    // 2. Did the message arrive?
    var why = whyHtml(r.reasons || [], failed);
    var bar = salons.map(function (e) { return rbar(SN[e.salon] || e.salon || 'Unknown', e); }).join('');
    var dbar = days.map(function (e) { return rbar(dmy(e.d), e); }).join('');
    var inner2 = '<div class="nvb-rs-nums">' + cell('Read', rn(read, 'read', 'Read'), one(pct(read, sent)) + '% of accepted') + cell('Delivered, not read yet', rn(dlv, 'delivered_only', 'Delivered, not read yet'), one(pct(dlv, sent)) + '% arrived') + cell('Not confirmed yet', rn(unc, 'unconfirmed', 'Not confirmed yet'), 'accepted, no delivery report yet') + cell('Failed', '<span class="f">' + rn(failed, 'failed_dlv', 'Did not arrive') + '</span>', one(pct(failed, sent)) + '% of accepted, never counted as delivered') + '</div>';
    inner2 += rvOn('s2') === 'table' ? '<h4 class="nvb-h4">By salon</h4>' + tbl('rs-s2a', dlvCols('Salon', function (e) { return SN[e.salon] || e.salon || 'Unknown'; }, function (e) { return { salon: e.salon }; }, function (e) { return SN[e.salon] || e.salon || 'Unknown'; }), salons, null) + '<h4 class="nvb-h4">By day sent</h4>' + (days.length ? tbl('rs-s2b', dlvCols('Day', function (e) { return dmy(e.d); }, function (e) { return { day: e.d }; }, function (e) { return dmy(e.d); }), days, null) : '<p class="nvb-small">Day figures wait for migrations/dec_results_days.sql.</p>')
      : '<div class="nvb-rs-two"><div><h4>By salon</h4><div class="nvb-rs-bars">' + bar + '</div></div><div><h4>By day sent</h4><div class="nvb-rs-bars">' + (dbar || '<p class="nvb-small">Waiting for the day figures.</p>') + '</div></div></div>' + BARLEG;
    out += rsSec('2. Did the message arrive?', 'Whether the messages reached the phones: read, delivered, not confirmed yet, or failed.', inner2 + (why ? '<h4 class="nvb-h4">Why they did not arrive</h4>' + why : ''),
      'From respond.io’s delivery report for each message, read again every few minutes while the statuses arrive; Meta keeps updating a status for 24 hours. A client who wrote back still counts by what happened to the message.', rvToggle('s2'));

    // 3. Booked ahead: who has paid a deposit
    out += rsSec('3. Booked ahead: who has paid a deposit', 'Which of the clients who booked have already paid their deposit?', wait('Deposits', 'The deposit list is not matched to the clients who were sent this message yet. Nothing is shown rather than a guess.'));

    // 4. Money from the bookings
    var cpb = booked > 0 ? spent / booked : null, est = booked * SMOOTH_AVG;
    var M4 = [['Paid at the till so far', 'AED ' + n(Math.round(paidAll)), n(t.paid_clients) + ' clients. Everything they bought, smoothing included', pn('AED ' + n(Math.round(paidAll)), t.paid_clients, 'paid', 'Paid at the till so far')], ['Smoothing paid', 'AED ' + n(Math.round(paidSm)), n(t.smooth_paid_clients) + ' clients. Only the smoothing part of the figure on the left', pn('AED ' + n(Math.round(paidSm)), t.smooth_paid_clients, 'paid_smooth', 'Smoothing paid')],
      ['Booked, not paid yet (estimate)', 'AED ' + n(Math.round(est)), n(booked) + ' booked at about AED ' + n(SMOOTH_AVG) + ' each'], ['What it took to get a booking', cpb != null ? 'AED ' + n(Math.round(cpb)) : '–', cpb != null ? 'spent AED ' + n(Math.round(spent)) + ' over ' + n(booked) + ' bookings' : 'no booking yet'],
      ['Spent (at most)', 'AED ' + n(Math.round(spent)), 'at AED ' + rate + ' a delivered message'], ['Paid for every AED 1 spent', spent > 0 ? 'AED ' + one((paidSm + est) / spent) : '–', 'smoothing paid plus the booked estimate']];
    out += rsSec('4. Money from the bookings', 'What has been paid, what is booked, and what it cost to get it.',
      rvOn('s4') === 'table' ? tbl('rs-s4', [{ l: 'Measure', v: function (m) { return m[0]; } }, { l: 'Figure', v: function (m) { return m[1]; }, h: function (m) { return m[3] || esc(m[1]); } }, { l: 'What it is', v: function (m) { return m[2]; } }], M4, null) : '<div class="nvb-rs-nums">' + M4.map(function (m) { return cell(m[0], m[3] || m[1], m[2]); }).join('') + '</div>',
      'Paid at the till counts every service and product, smoothing included. Smoothing paid is only the smoothing part of it. Cost is an estimate: the booked value uses about AED ' + n(SMOOTH_AVG) + ' a smoothing after 20% off. Bookings are a daily snapshot, so today’s show tomorrow morning.', rvToggle('s4'));

    // 5. By group (the audience groups; one message each)
    var gfor = function (e) { return e.grp != null && e.grp !== '' && !e.salon ? { grp: e.grp } : { salon: e.salon }; }, gname = function (e) { return e.salon && !e.grp ? (SN[e.salon] || e.salon) : (GN[e.grp] || e.grp); };
    var gcols = [{ l: 'Group', v: function (e) { return GN[e.grp] || e.grp; } }, { l: 'Messaged', n: 1, v: function (e) { return Number(e.sent || 0); }, h: function (e) { return rn(Number(e.sent || 0), 'sent_all', 'Messaged, ' + gname(e), gfor(e)); } }, { l: 'Reached', n: 1, v: function (e) { return Number(e.read || 0) + Number(e.delivered || 0); }, h: function (e) { return rn(Number(e.read || 0) + Number(e.delivered || 0), 'reached', 'Reached, ' + gname(e), gfor(e)); } },
      { l: 'Did not arrive', n: 1, v: function (e) { return Number(e.failed || 0); }, h: function (e) { return rn(Number(e.failed || 0), 'failed_dlv', 'Did not arrive, ' + gname(e), gfor(e)); } }, { l: 'Booked a smoothing', n: 1, v: function (e) { return Number(e.booked_smooth || 0); }, h: function (e) { return bn(n(e.booked_smooth), e.booked_smooth, 'Booked a smoothing, ' + gname(e), gfor(e)); } }, { l: 'Paid AED', n: 1, v: function (e) { return Math.round(Number(e.smooth_paid_aed || 0)); }, h: function (e) { return n(Math.round(Number(e.smooth_paid_aed || 0))); } }];
    var gcard = function (e) { var rc = pct(Number(e.read || 0) + Number(e.delivered || 0), Number(e.sent || 0)), bk = Number(e.booked_smooth || 0), nm = GN[e.grp] || e.grp;
      return '<div class="nvb-gr nvb-hrow" tabindex="0" data-tip="' + esc(nm + ': ' + n(e.sent) + ' messaged, ' + one(rc) + ' in 100 reached, ' + n(bk) + ' booked a smoothing.') + '"><div class="nvb-glab">' + esc(nm) + '<small>' + n(e.sent) + ' messaged · ' + n(bk) + ' booked a smoothing</small></div><div class="nvb-gls"><div class="nvb-gl"><div class="nvb-gt" role="img" aria-label="' + esc(nm) + ': ' + one(rc) + ' in 100 reached"><i class="d" style="width:' + Math.min(rc, 100) + '%"></i></div><b>' + one(rc) + '</b></div></div></div>'; };
    out += rsSec('5. By group', 'Which clients answered best: smoothing, lapsed, regular blow-dry or one blow-dry?', groups.length ? (rvOn('s5') === 'table' ? tbl('rs-s5', gcols, groups, null) : '<div class="nvb-gp">' + groups.map(gcard).join('') + '</div>') : '<p class="nvb-small">Nothing has gone out yet.</p>',
      'Each client is in the first group that fits. Bars: how many in 100 messaged were reached (delivered or read).', rvToggle('s5'));

    // 6. By salon (branch)
    var scols = gcols.slice(); scols[0] = { l: 'Salon', v: function (e) { return SN[e.salon] || e.salon || 'Unknown'; } };
    out += rsSec('6. By salon', 'Which salon got the most out of it?', salons.length ? (rvOn('s6') === 'table' ? tbl('rs-s6', scols, salons, null) : '<div class="nvb-gp">' + salons.map(function (e) { return gcard(Object.assign({}, e, { grp: e.salon })).replace(esc(GN[e.salon] || e.salon), esc(SN[e.salon] || e.salon)); }).join('') + '</div>') : '<p class="nvb-small">Nothing has gone out yet.</p>',
      'Bars: how many in 100 messaged were reached (delivered or read).', rvToggle('s6'));

    // 7. By day sent
    var dcols = [{ l: 'Day sent', v: function (e) { return e.d; }, h: function (e) { return esc(dmy(e.d)); } }, { l: 'Accepted', n: 1, v: function (e) { return Number(e.sent || 0); }, h: function (e) { return rn(Number(e.sent || 0), 'sent_all', 'Accepted, ' + dmy(e.d), { day: e.d }); } }, { l: 'Reached', n: 1, v: function (e) { return Number(e.reached || 0); }, h: function (e) { return rn(Number(e.reached || 0), 'reached', 'Reached, ' + dmy(e.d), { day: e.d }); } },
      { l: 'Not confirmed', n: 1, v: function (e) { return Number(e.unconfirmed || 0); }, h: function (e) { return rn(Number(e.unconfirmed || 0), 'unconfirmed', 'Not confirmed yet, ' + dmy(e.d), { day: e.d }); } }, { l: 'Failed', n: 1, v: function (e) { return Number(e.failed || 0); }, h: function (e) { return rn(Number(e.failed || 0), 'failed_dlv', 'Did not arrive, ' + dmy(e.d), { day: e.d }); } }, { l: 'STOP', n: 1, v: function (e) { return Number(e.stop || 0); }, h: function (e) { return rn(Number(e.stop || 0), 'stop', 'Wrote STOP, ' + dmy(e.d), { day: e.d }); } }];
    out += rsSec('7. By day sent', 'Which day did it go out, and how did each day do?', days.length ? (rvOn('s7') === 'table' ? tbl('rs-s7', dcols, days, null) : '<div class="nvb-rs-bars">' + dbar + '</div>' + BARLEG) : wait('By day sent', DR.daysErr ? 'Needs migrations/dec_results_days.sql applied. Not applied yet.' : 'Nothing has gone out yet.'), '', rvToggle('s7'));

    // 8. Send times
    var mx = pace.reduce(function (a, p) { return Math.max(a, Number(p.sent || 0)); }, 0);
    out += rsSec('8. Send times', 'When did the messages go, and was the pace steady?', pace.length ? (rvOn('s8') === 'table' ? tbl('rs-s8', [{ l: 'Half hour (Dubai)', v: function (p) { return p.slot; }, h: function (p) { return esc(dmy(p.slot) + ', ' + tstrip(p.slot)); } }, { l: 'Sent', n: 1, v: function (p) { return Number(p.sent || 0); }, h: function (p) { return n(p.sent); } }, { l: 'Status known', n: 1, v: function (p) { return Number(p.checked || 0); }, h: function (p) { return n(p.checked); } }, { l: 'Failed', n: 1, v: function (p) { return Number(p.failed || 0); }, h: function (p) { return n(p.failed); } }], pace, null)
      : '<div class="nvb-rs-bars">' + pace.map(function (p) { var tip = tstrip(p.slot) + ': ' + n(p.sent) + ' sent, ' + n(p.failed) + ' failed.'; return '<div class="nvb-rs-bar nvb-hrow" tabindex="0" data-tip="' + esc(tip) + '"><span>' + esc(tstrip(p.slot)) + '</span><div class="nvb-rs-track" role="img" aria-label="' + esc(tip) + '"><i class="d" style="width:' + (mx ? Math.round(Number(p.sent || 0) * 1000 / mx) / 10 : 0) + '%"></i></div><span>' + n(p.sent) + ' sent</span></div>'; }).join('') + '</div>') : wait('Send times', 'Nothing has gone out yet.'),
      'Each bar is a half hour. Sending paces itself, so the bars should look level.', rvToggle('s8'));

    // 9. Send log
    out += rsSec('9. Send log', 'Who was sent the message, and what happened to each?', '<div class="nvb-rs-nums">' + cell('Everyone sent the message', rn(sent, 'sent_all', 'Everyone sent the message'), r.drill ? 'opens the list with names, salon, group and status' : 'names open for Level 5 only') + cell('Did not go out', rn(Number(r.not_gone || 0), 'notgone', 'Did not go out'), 'failed, skipped or cancelled before sending') + '</div>',
      'A client appears once. The list shows name, phone number and status, Level 5 only.');

    // After the nine (unnumbered, named in the note): Booked per 100 smoothing messaged, Every enquiry, Enquiries by day, The gate.
    var per = pct(booked, sent), toward = paidSm + est;
    out += rsSec('Booked per 100 smoothing messaged', 'Is the blast paying for itself? Target: AED 60,000 in bookings, about 3 booked per 100 messaged. Stretch: AED 100,000, about 5 per 100.',
      '<div class="hr-gauge"><b class="hr-rate">' + one(per) + '</b><span class="nvb-small">booked per 100 messaged</span></div><div class="hr-scale"><i style="width:' + Math.min(per / 6 * 100, 100) + '%"></i></div>' +
      '<p class="nvb-small">Towards AED 60,000: <b>AED ' + n(Math.round(toward)) + '</b> (' + one(pct(toward, 60000)) + '%), that is smoothing paid AED ' + n(Math.round(paidSm)) + ' plus ' + n(booked) + ' booked at about AED ' + n(SMOOTH_AVG) + ' each. The booked value is an estimate.</p>',
      'Extra section, after the nine. A client who already had an appointment booked when the blast went out can show here too.');
    if (window.decEnquiryHtml) out += window.decEnquiryHtml();
    var g = r.gate || {}, watched = Number(g.watched || 0);
    // The gate, ADHD friendly (Kate, 14 Dec 2026): one verdict, two figures against their limits, one line about what the gate can see. Lines under 14 words.
    var stopLim = Number(g.stop_pct || 2), failLim = Number(g.fail_pct || 5), stopP = pct(stop, sent), failP = pct(failed, sent);
    var verdict = g.paused ? chip('PAUSED', 'bad') + ' <b>Sending is paused.</b> ' + esc(g.paused_reason || '') : chip('NOT PAUSED', 'good') + ' <b>Sending has not been stopped.</b>';
    function gtile(label, val, lim) { var over = val > lim; return '<div><small>' + label + '</small><b>' + one(val) + '%</b><span class="cbl-live">Limit ' + esc(String(lim)) + '%</span><span style="justify-self:start">' + chip(over ? 'Over the limit' : 'Under the limit', over ? 'bad' : 'good') + '</span></div>'; }
    var gateState;
    if (sent >= 50 && watched === 0) {
      gateState = Number(r.queued || 0) > 0
        ? '<p class="nvb-small" style="color:var(--bad,#b3261e)"><b>The gate is not counting this send.</b> It cannot pause on STOP or failed.</p><p class="nvb-small">It restarted at job ' + n(g.gate_from) + ' of ' + n(g.last_job_id) + ', so it sees 0 of the ' + n(sent) + ' sent.</p>'
        : '<p class="nvb-small"><b>Nothing is waiting to go.</b> The gate has nothing left to stop.</p><p class="nvb-small">It counts again from the next send or resend.</p>';
    } else gateState = '<p class="nvb-small"><b>The gate is counting.</b> It has seen ' + n(watched) + ' sent so far.</p>';
    out += rsSec('The gate', 'When does sending stop on its own?',
      '<p class="gt-verdict">' + verdict + '</p><div class="nvb-rs-nums nvb-rs-g2">' + gtile('STOP replies', stopP, stopLim) + gtile('Did not arrive', failP, failLim) + '</div>' +
      '<p class="nvb-small gt-rule">Both are for the whole send. Sending pauses itself if either goes over, once 50 have gone.</p>' + gateState, '');
    out = out.replace('<div class="cbl-card nvb-rs-sec"><h3>Booked per 100 smoothing messaged', '<div class="cbl-card nvb-rs-sec" id="nvr-p"><h3>Booked per 100 smoothing messaged').replace('<div class="cbl-card nvb-rs-sec"><h3>The gate', '<div class="cbl-card nvb-rs-sec" id="nvr-t"><h3>The gate');
    return '<div class="nvb-rs" id="decRs">' + out + '</div>';
  };

  window.decSendReload = function () { DS.err = ''; DS.aud = null; DS.info = null; DS.na = false; DS.prev = null; DS.ask = null; redraw(); };   // looks again from the start

  async function doTest() {
    DS.test = 'Sending the test…'; DS.busy = true; redraw();
    try {
      var id = await rpc('dec_send_test');
      for (var k = 0; k < 45; k++) {
        await new Promise(function (r) { setTimeout(r, 2000); });
        var s = await testGet(id);
        if (!s) break;
        if (s.dry && s.status === 'sent') { DS.test = 'Dry run: the test went through the queue, nothing was posted.'; break; }
        if (s.status === 'sent' && (s.delivery === 'delivered' || s.delivery === 'read')) { DS.test = 'Delivered to Kate’s number (' + s.delivery + '). Check the phone, then close the chat in respond.io before you test the buttons.'; break; }
        if (s.status === 'sent' && s.delivery === 'failed') { DS.test = 'Not delivered. WhatsApp refused it: ' + (s.err_code || 'no reason given') + '. Nothing reached the phone.'; break; }
        if (s.status === 'failed' || s.status === 'skipped') { DS.test = 'It did not go: ' + (s.error || s.status); break; }
        DS.test = s.status === 'sent' ? 'Accepted by respond.io, waiting for WhatsApp to confirm…' : 'Waiting for the sender…';
        redraw();
      }
      if (/^(Accepted by respond|Waiting)/.test(DS.test || '')) DS.test = 'Accepted by respond.io, but WhatsApp has not confirmed it reached the phone yet. Check the phone; if nothing comes, open Kate Test 2 in respond.io.';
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
    if (p[0] === 'pace') { savePace(); return; }
    if (p[0] === 'pick') {
      var kind = p[1] === 'sal' ? 'sal' : 'grp', all = kind === 'sal' ? SALONS : GROUPS, cur = DS[kind].slice();
      if (!p[2]) cur = []; else { var ix = cur.indexOf(p[2]); if (ix >= 0) cur.splice(ix, 1); else cur.push(p[2]); if (cur.length >= all.length) cur = []; }
      DS[kind] = cur; DS.prev = null; DS.ask = null; redraw(); return;
    }
    if (p[0] === 'queue') {
      DS.note = ''; DS.err = ''; DS.typed = '';
      var ask = { kind: 'queue', live: !i.dry_run, need: '', pv: null, err: '' }; DS.ask = ask; redraw();
      previewMulti().then(function (r) { ask.pv = r; ask.need = ask.live ? r.confirm : ''; })
        .catch(function (e) { ask.err = String(e.message || e); }).then(function () { if (DS.ask === ask) redraw(); });
      return;
    }
    if (p[0] === 'resend') {
      DS.note = ''; DS.err = ''; DS.typed = '';
      var ra = { kind: 'resend', need: 'RESEND', pv: null, err: '' }; DS.ask = ra; redraw();
      rpc('dec_send_resend_preview').then(function (r) { ra.pv = r; }).catch(function (e) { ra.err = String(e.message || e); }).then(function () { if (DS.ask === ra) redraw(); });
      return;
    }
    if (p[0] === 'golive') { DS.typed = ''; DS.err = ''; DS.ask = { kind: 'live', need: 'LIVE' }; redraw(); return; }
    if (p[0] === 'pointask') { if (!foreign() || sums().queued > 0 || window.DEC_PAGE_DEF === false) return; DS.typed = ''; DS.err = ''; DS.ask = { kind: 'point', need: 'POINT', target: window.DEC_PAGE_BLAST, label: window.DEC_PAGE_LABEL || window.DEC_PAGE_BLAST }; redraw(); return; }
    if (p[0] === 'relask') { var rw = Number(p[1]); var ro = (window.DEC_WAVES || {})['w' + rw] || {}, rs = 0; (ro.all || []).forEach(function (x) { rs += Number(x || 0); }); DS.typed = ''; DS.err = ''; DS.note = ''; DS.ask = { kind: 'release', need: 'RELEASE WAVE ' + rw, wave: rw, size: rs }; redraw(); return; }
    if (p[0] === 'rt') { call('dec_send_route_set', { p_salon: p[1], p_on: p[2] === '1' }, function (r) { DS.route = r.route; var nm = ((DS.route || []).filter(function (x) { return x.salon === p[1]; })[0] || {}).label || p[1]; DS.rtMsg = nm + (p[2] === '1' ? ' now sends from its own number.' : ' now sends from the call centre.') + (r.moved ? ' ' + n(r.moved) + ' waiting messages moved with it.' : ''); DS.aud = null; DS.prev = null; }); return; }
    if (p[0] === 'rtall') { call('dec_send_route_all', { p_on: p[1] === '1' }, function (r) { DS.route = r.route; DS.rtMsg = (p[1] === '1' ? 'Every salon with a tested number now sends from its own number.' : 'Every salon now sends from the call centre.') + (r.skipped && r.skipped.length ? ' Not switched on, not tested yet: ' + r.skipped.join(', ') + '.' : '') + (r.moved ? ' ' + n(r.moved) + ' waiting messages moved.' : ''); }); return; }
    if (p[0] === 'rttest') { rtTest(p[1]); return; }
    if (p[0] === 'askno') { DS.ask = null; DS.typed = ''; redraw(); return; }
    if (p[0] === 'askgo') {
      var a = DS.ask; if (!a || !askOk()) return;
      DS.ask = null; var typed = DS.typed; DS.typed = '';
      if (a.kind === 'point') call('dec_send_set_blast', { p_blast: a.target, p_flag: 'all' }, function (r) { setGroups(DS.info); DS.sal = []; DS.grp = []; DS.aud = null; DS.prev = null; DS.note = 'The sender is now pointed at ' + a.label + '. Nothing was queued or sent.'; });
      else if (a.kind === 'release') call('dec_blowdry_release_wave', { p_wave: a.wave, p_confirm: typed }, function (r) { DS.note = 'Wave ' + a.wave + ' is released: ' + n(r.released) + ' clients are now in the sender. Nothing is queued or sent yet.'; DS.aud = null; DS.prev = null; if (typeof window.decRefresh === 'function') window.decRefresh(); loadAud(); });
      else if (a.kind === 'live') call('dec_send_config_set', { p_patch: { dry_run: false }, p_confirm: typed });
      else if (a.kind === 'resend') call('dec_send_resend', { p_confirm: typed }, function (r) { DS.note = 'Queued again: ' + n(r.queued) + ' messages. They go out inside the hours, about ' + n(i.slot_cap) + ' every ' + n(i.slot_minutes) + ' minutes.'; });
      else if (!a.live) call(function () { return enqueueMulti(a, typed); }, null, function (r) { DS.note = 'Queued as a dry run: ' + n(r.queued) + ' rows. Nothing goes to any client.'; });
      else call(function () { return enqueueMulti(a, typed); }, null, function (r) { DS.note = 'Queued: ' + n(r.queued) + ' messages (' + r.wave + '). They go out inside the hours, about ' + n(i.slot_cap) + ' every ' + n(i.slot_minutes) + ' minutes.'; });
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
    if (p[0] === 'cancel') { if (window.confirm('Cancel the messages that have not gone yet' + (DS.sal.length || DS.grp.length ? ' for this wave' : '') + '? The ones already sent stay sent.')) call(cancelMulti, null, function (r) { DS.note = n(r.cancelled) + ' waiting messages cancelled.'; }); return; }
    if (p[0] === 'test') { doTest(); return; }
    if (p[0] === 'run') { DS.busy = true; redraw(); runNow().then(function () { DS.busy = false; redraw(); }); return; }
  }
  document.addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('[data-ds]'); if (t && !t.disabled) { e.preventDefault(); act(t.getAttribute('data-ds')); } });
  function paceEdit(e) { if (e.target && /^dsP(cap|min|from|to)$/.test(e.target.id || '')) { DS.pace = paceRead(); DS.paceMsg = ''; DS.paceErr = ''; var s = document.getElementById('dsPsum'); if (s) s.innerHTML = paceSum(DS.pace); } }
  document.addEventListener('change', paceEdit);
  document.addEventListener('change', function (e) { var t = e.target; if (t && t.getAttribute && t.getAttribute('data-rtsel') && !DS.busy) act('rt:' + t.getAttribute('data-rtsel') + ':' + t.value); });
  document.addEventListener('input', function (e) {
    paceEdit(e);
    if (e.target && e.target.id === 'dsTyped') {
      DS.typed = e.target.value;
      var go = document.querySelector('#dsSnd [data-ds="askgo"]');
      if (go && DS.ask) go.disabled = !askOk();
    }
  });
  // remember which folds are open, so the 20 second refresh does not shut them; closing "Send only some" goes back to everyone
  document.addEventListener('toggle', function (e) {
    var d = e.target; if (!d || !d.getAttribute || !d.closest || !d.closest('#dsSnd')) return;
    var k = d.getAttribute('data-fold'); if (!k) return;
    DS.fold[k] = d.open;
    if (k === 'some' && !d.open && (DS.sal.length || DS.grp.length)) { DS.sal = []; DS.grp = []; DS.prev = null; redraw(); }
  }, true);
})();
