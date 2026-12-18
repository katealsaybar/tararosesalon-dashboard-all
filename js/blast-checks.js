/* Blast checklists: one tick, the same on every December blast page (Kate, 18 Dec 2026:
   "make it uniform kung papaano ni ttick yan, across all blasts").
   The circle and the Mark done / Undo pill do the same thing. A tick is kept in THIS browser only
   (localStorage, in try/catch: the page still works with storage blocked, the tick then lasts until reload).
   Nothing is sent to the database and nobody else sees it. A task is remembered by a short code of its
   wording, so when a line is reworded its old tick no longer applies. Display only.
   Used by: hub/dec-smoothing-blast.html, dec-blowdry, dec-499-mixmatch, dec-gifting, dec-lapsed-part1,
   dec-lost-part2. The November and Hair Rhythm lists (js/nov-blasts.js, js/hair-rhythm-blasts.js) keep their
   ticks in the database and only borrow the same circle (css .nvb-tick). */
(function () {
  var KEY = 'trsBlastTicks:v1', cache = null;
  function read() {
    try { var o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  function all() { if (!cache) cache = read(); return cache; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* fine without storage */ } }
  window.addEventListener('storage', function (e) { if (e.key === KEY) cache = read(); });   // another tab ticked one
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function idOf(text) { var h = 5381, s = String(text); for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return 't' + (h >>> 0).toString(36); }
  /* dflt: how the task starts before anyone ticks it (a page may open with some already done) */
  function isDone(blast, id, dflt) { var b = all()[blast], v = b ? b[id] : undefined; return v === undefined ? !!dflt : !!v; }
  function toggle(blast, id, dflt) {
    var o = all(), b = o[blast] = o[blast] || {}, now = !isDone(blast, id, dflt);
    if (now === !!dflt) delete b[id]; else b[id] = now ? 1 : 0;
    save(); return now;
  }
  /* o: {blast, id, text, dflt?, state?, meta? (html), acts? (html, buttons before Mark done), more? (html under the row)}
     data-a="done:<id>" is what each page's click handler listens for. */
  function rowHtml(o) {
    var d = isDone(o.blast, o.id, o.dflt), st = d ? 'done' : (o.state || 'open'), i = esc(o.id);
    return '<div class="nvb-row' + (d ? ' isdone' : '') + '"><div class="top">' +
      '<button type="button" class="nvb-tick" role="checkbox" aria-checked="' + d + '" aria-label="' + esc(o.text) + '" data-a="done:' + i + '"><span class="nvb-state ' + esc(st) + '" aria-hidden="true"></span></button>' +
      '<div><div class="t">' + esc(o.text) + '</div>' + (o.meta ? '<div class="m">' + o.meta + '</div>' : '') + '</div>' +
      '<div class="acts">' + (o.acts || '') + '<button type="button" data-a="done:' + i + '">' + (d ? 'Undo' : 'Mark done') + '</button></div></div>' + (o.more || '') + '</div>';
  }
  /* after the page has drawn again, the circle gets the keyboard focus back */
  function refocus(id) { var b = document.querySelector('.nvb-tick[data-a="done:' + id + '"]'); if (b) b.focus({ preventScroll: true }); }
  window.blastChecks = { id: idOf, isDone: isDone, toggle: toggle, rowHtml: rowHtml, refocus: refocus };
})();
