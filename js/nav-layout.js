/* Kate, 9 Nov 2026: Rearrange Menu. Your own dashboard menu, in the order you chose (Team Home > Tools > Rearrange Menu, Level 5, saved per person in public.nav_layout).
   index.html's sidebar stays the original: this script only re-orders the rows it already has, before nav-collapse.js builds the folds from them, so the folds,
   the stars, the Under construction tags and every level rule keep working on the moved rows. A page keeps the same rules wherever it sits.

   How a layout reaches the page:
     1. A copy of your layout is kept in this browser (localStorage trsNavLayout), applied at load, before the first paint of the menu. No wait, no flash.
     2. After sign-in, enterDashboard() calls trsNavLayoutSync(): for Level 5 it asks the database for the saved layout; if that differs from the copy it updates the copy and
        reloads once (a new device gets your layout, and someone else signing in on this browser loses it). Anyone below Level 5 only ever has the copy removed.
     3. "View as" never touches it, so previewing another level cannot undo it.
   A layout is { v: 1, groups: [ { n: 'Numbers', loose: [key], subs: [ { n: 'Business', p: [key] } ] } ] }.
   Kate, 9 Nov 2026: a section of her own ("+ New section" on Rearrange Menu) is a group with c: 1. index.html has no element for it, so apply() builds one (a .nav-group with a .nav-title, which
   nav-collapse.js then folds like the rest) and only when it holds at least one page. A group without c that index.html does not have is still dropped, as before. A key is the page id from showView('id'), the data-status-id of a
   link out, or the row's own words. A page the layout does not mention stays where index.html put it, so a page added later still shows up. A page that has gone is skipped. */
(function () {
  var CACHE = 'trsNavLayout', GUARD = 'trsNavLayoutSeen';

  function txt(el) { return (el.textContent || '').replace(/\s+/g, ' ').trim(); }
  function isKid(el) { return el.classList.contains('lvl2') || el.classList.contains('lvl3') || el.classList.contains('lvl4'); }
  function keyOf(el) {
    var s = el.getAttribute('data-status-id');
    if (s) return s;
    // Kate, 9 Nov 2026: a link out is now a real <a href>, with no onclick. data-nav-key holds the key its row had when it was a div (the onclick text), so a layout saved before still finds it.
    var nk = el.getAttribute('data-nav-key');
    if (nk) return nk;
    var oc = el.getAttribute('onclick') || '', m = oc.match(/showView\('([^']+)'/);
    if (m) return m[1];
    if (oc) return 'l:' + oc.replace(/\s+/g, ' ').trim();
    return 't:' + txt(el);
  }

  // The menu as drawn in `root` (the live sidebar, or index.html parsed by the Rearrange Menu page): a tree of keys plus where each key's elements are.
  // A row with .lvl2 rows straight after it (Wellness Voucher Performance and its blasts) is one unit and moves as one.
  // Kate, 9 Nov 2026: a row in index.html can say where a NEW page should land in a menu you already saved: data-nav-sub="Backend" puts it in a sub-section called Backend of its section
  // if that sub-section exists in the saved layout (otherwise it lands straight under the section, as before). extract() reads the hints; merge() uses them.
  var HINT = {};
  function extract(root) {
    var tree = [], units = {}, heads = {}, groupEls = {};
    Array.prototype.forEach.call(root.querySelectorAll('.nav-group'), function (g) {
      var t = g.querySelector(':scope > .nav-title');
      if (!t) return;
      var gn = t.getAttribute('data-nav-orig') || txt(t), grp = { n: gn, loose: [], subs: [] }, cur = null, kids = Array.prototype.slice.call(g.children);
      groupEls[gn] = g;
      for (var i = 0; i < kids.length; i++) {
        var el = kids[i];
        if (el === t) continue;
        if (el.classList.contains('nav-subhead')) { cur = { n: el.getAttribute('data-nav-orig') || txt(el), p: [] }; grp.subs.push(cur); heads[gn + '|' + cur.n] = el; continue; }
        if (!el.classList.contains('nav-sub') || isKid(el)) continue;
        var els = [el], j = i + 1;
        while (j < kids.length && isKid(kids[j])) { els.push(kids[j]); j++; }
        i = j - 1;
        var k = keyOf(el);
        // Kate, 26 Nov 2026: the pages inside a heading (Stock & Supplier Spend) can be put in her own order. kids = [{ key, el }] in the original order; null when two of them share a key (then they stay as built).
        var kk = els.slice(1).map(function (x) { return { key: keyOf(x), el: x, name: txt(x) }; }), seen = {};
        if (kk.some(function (x) { if (seen[x.key]) return true; seen[x.key] = 1; return false; })) kk = [];
        units[k] = { els: els, label: txt(el), kids: kk };
        if (el.getAttribute('data-nav-sub')) HINT[k] = el.getAttribute('data-nav-sub');
        (cur ? cur.p : grp.loose).push(k);
      }
      tree.push(grp);
    });
    return { tree: tree, units: units, heads: heads, groupEls: groupEls };
  }

  // The original tree with a saved layout laid over it.
  function merge(def, layout) {
    if (!layout || !layout.groups) return def;
    var known = {}, used = {}, out = [], gi = {}, defNames = {};
    def.forEach(function (g) {
      defNames[g.n] = 1;
      g.loose.forEach(function (k) { known[k] = 1; });
      g.subs.forEach(function (s) { s.p.forEach(function (k) { known[k] = 1; }); });
    });
    function grp(n, custom) { if (!gi[n]) { gi[n] = { n: n, loose: [], subs: [] }; if (custom) gi[n].c = 1; out.push(gi[n]); } return gi[n]; }
    function sub(g, n) {
      for (var i = 0; i < g.subs.length; i++) if (g.subs[i].n === n) return g.subs[i];
      var s = { n: n, p: [] }; g.subs.push(s); return s;
    }
    layout.groups.forEach(function (lg) {
      if (!defNames[lg.n] && !lg.c) return;
      var g = grp(lg.n, !defNames[lg.n]);
      if (lg.l) g.l = String(lg.l).slice(0, 40);
      (lg.loose || []).forEach(function (k) { if (known[k] && !used[k]) { used[k] = 1; g.loose.push(k); } });
      (lg.subs || []).forEach(function (ls) {
        var s = sub(g, ls.n);
        if (ls.l) s.l = String(ls.l).slice(0, 40);
        (ls.p || []).forEach(function (k) { if (known[k] && !used[k]) { used[k] = 1; s.p.push(k); } });
      });
    });
    // Kate, 26 Nov 2026: g.k = { headingKey: [pageKey, ...] }, the order of the pages inside that heading. It follows the heading to the group the heading ended up in.
    layout.groups.forEach(function (lg) {
      if (!lg.k || typeof lg.k !== 'object') return;
      Object.keys(lg.k).forEach(function (pk) {
        if (!Array.isArray(lg.k[pk])) return;
        out.forEach(function (g) {
          var here = g.loose.indexOf(pk) > -1 || g.subs.some(function (s) { return s.p.indexOf(pk) > -1; });
          if (here) { g.k = g.k || {}; g.k[pk] = lg.k[pk].filter(function (x) { return typeof x === 'string'; }); }
        });
      });
    });
    def.forEach(function (dg) {
      var g = grp(dg.n);
      dg.loose.forEach(function (k) {
        if (used[k]) return;
        used[k] = 1;
        var hs = HINT[k] && g.subs.filter(function (x) { return x.n === HINT[k]; })[0];
        (hs ? hs.p : g.loose).push(k);
      });
      dg.subs.forEach(function (ds) {
        var left = ds.p.filter(function (k) { return !used[k]; });
        if (!ds.p.length) { sub(g, ds.n); return; }
        if (left.length) { var s = sub(g, ds.n); left.forEach(function (k) { used[k] = 1; s.p.push(k); }); }
      });
    });
    return out;
  }

  // The rows of one unit (the row, then the pages inside it) with the inside pages in the order g.k gives. A page the order does not mention keeps its place after the ones it does.
  function unitKids(u, order) {
    var kids = u.kids || [];
    if (!order || !order.length || !kids.length) return kids;
    var by = {}, out = [];
    kids.forEach(function (x) { by[x.key] = x; });
    order.forEach(function (key) { if (by[key]) { out.push(by[key]); delete by[key]; } });
    kids.forEach(function (x) { if (by[x.key]) out.push(x); });
    return out;
  }
  function unitEls(g, k, units) {
    var u = units[k]; if (!u) return [];
    if (!u.kids || !u.kids.length) return u.els;
    return [u.els[0]].concat(unitKids(u, g.k && g.k[k]).map(function (x) { return x.el; }));
  }

  var RETIRED_SUBS = { 'Campaigns|2025': 1, 'Campaigns|2026': 1 };
  // Put the live sidebar's rows in the order of `tree`. Everything is worked out first; the page is touched only once that has not thrown.
  function apply(aside, ext, tree) {
    var plan = [];
    tree.forEach(function (g) {
      var ge = ext.groupEls[g.n];
      if (!ge && !g.c) return;
      var seq = [], heads = [];
      g.loose.forEach(function (k) { seq.push.apply(seq, unitEls(g, k, ext.units)); });
      g.subs.forEach(function (s) {
        var h = ext.heads[g.n + '|' + s.n];
        // Kate, 1 Dec 2026: the year groups under Campaigns (2025, 2026) are gone from the menu, but a menu saved before still lists them. Their heading is not drawn;
        // a page she kept in one (Database Blasts) stays in the Campaigns section, loose under the Directory.
        if (!h && RETIRED_SUBS[g.n + '|' + s.n]) { s.p.forEach(function (k) { seq.push.apply(seq, unitEls(g, k, ext.units)); }); return; }
        if (!h) { h = document.createElement('div'); h.className = 'nav-subhead'; h.textContent = s.n; }
        seq.push(h);
        heads.push({ h: h, key: s.n, text: s.l || s.n });
        s.p.forEach(function (k) { seq.push.apply(seq, unitEls(g, k, ext.units)); });
      });
      if (!ge) {
        // A section of her own: drawn only when it holds a page (a sub-section heading on its own is not a page).
        if (!seq.some(function (el) { return !el.classList.contains('nav-subhead'); })) return;
        ge = document.createElement('div'); ge.className = 'nav-group'; ge.setAttribute('data-nav-custom', '1');
        var ti = document.createElement('div'); ti.className = 'nav-title'; ti.textContent = g.l || g.n; ge.appendChild(ti);
      }
      plan.push({ ge: ge, seq: seq, key: g.n, title: g.l || g.n, heads: heads });
    });
    var out = aside.querySelector('.nav-out');
    plan.forEach(function (p) { p.seq.forEach(function (el) { p.ge.appendChild(el); }); });
    plan.forEach(function (p) { if (out && out.parentNode) out.parentNode.insertBefore(p.ge, out); else aside.appendChild(p.ge); });
    // Kate, 12 Nov 2026: a section or sub-section can be renamed. The heading shows the label; data-nav-orig keeps the original name, which is the key the saved layout and
    // the Rearrange Menu page match on. Runs before nav-collapse.js builds the folds, so they read the new text.
    function setText(el, t) { var n = el.firstChild; if (n && n.nodeType === 3) n.nodeValue = t; else el.insertBefore(document.createTextNode(t), el.firstChild); }
    plan.forEach(function (p) {
      var ti = p.ge.querySelector(':scope > .nav-title');
      if (ti) { ti.setAttribute('data-nav-orig', p.key); setText(ti, p.title); }
      p.heads.forEach(function (x) { x.h.setAttribute('data-nav-orig', x.key); setText(x.h, x.text); });
    });
  }

  // One fixed key order, so a layout saved here and the same layout read back from the database compare equal as text.
  function canon(layout) {
    if (!layout || !layout.groups) return null;
    return JSON.stringify({ v: 1, groups: layout.groups.map(function (g) {
      var o = { n: g.n }; if (g.l) o.l = g.l;
      o.loose = (g.loose || []).slice();
      o.subs = (g.subs || []).map(function (s) { var so = { n: s.n }; if (s.l) so.l = s.l; so.p = (s.p || []).slice(); return so; });
      if (g.c) o.c = 1;
      var kk = kidsOf(g); if (kk) o.k = kk;
      return o;
    }) });
  }
  // g.k as a plain object with its keys in one order, or null when the group has none.
  function kidsOf(g) {
    if (!g.k) return null;
    var ks = Object.keys(g.k).filter(function (x) { return Array.isArray(g.k[x]) && g.k[x].length; }).sort();
    if (!ks.length) return null;
    var o = {}; ks.forEach(function (x) { o[x] = g.k[x].slice(); }); return o;
  }
  function treeToLayout(tree) { return { v: 1, groups: tree.map(function (g) { var o = { n: g.n, loose: g.loose.slice(), subs: g.subs.map(function (s) { var so = { n: s.n, p: s.p.slice() }; if (s.l) so.l = s.l; return so; }) }; if (g.l) o.l = g.l; if (g.c) o.c = 1; var kk = kidsOf(g); if (kk) o.k = kk; return o; }) }; }

  window.trsNav = { extract: extract, merge: merge, apply: apply, canon: canon, treeToLayout: treeToLayout, unitKids: unitKids, CACHE: CACHE };

  // 1. At load, from this browser's copy.
  var aside = document.querySelector('aside.sidebar');
  if (aside) {
    try {
      var raw = localStorage.getItem(CACHE);
      if (raw) { var ext = extract(aside); apply(aside, ext, merge(ext.tree, JSON.parse(raw))); }
    } catch (e) { /* a bad copy leaves the original menu */ }
  }

  // 2. After sign-in. opts: { level: the person's real level, viewAs: true while previewing another level }. Returns true when it is reloading the page.
  window.trsNavLayoutSync = async function (client, opts) {
    try {
      opts = opts || {};
      if (opts.viewAs) return false;
      var copy = null, db = null;
      try { copy = localStorage.getItem(CACHE); } catch (e) {}
      if (opts.level >= 5) {
        var r = await client.rpc('nav_layout_get');
        if (r.error) return false;
        db = canon(r.data);
      }
      if (db === copy) return false;
      try { if (db) localStorage.setItem(CACHE, db); else localStorage.removeItem(CACHE); } catch (e) { return false; }
      var sig = db || 'none', seen = null;
      try { seen = sessionStorage.getItem(GUARD); } catch (e) {}
      if (seen === sig) return false;
      try { sessionStorage.setItem(GUARD, sig); } catch (e) { return false; }
      location.reload();
      return true;
    } catch (e) { return false; }
  };
  window.trsNavLayoutForget = function () { try { localStorage.removeItem(CACHE); sessionStorage.removeItem(GUARD); } catch (e) {} };
})();
