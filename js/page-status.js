/* Kate, 3 Nov 2026: Hide Pages & Under Construction. The labels half of it (pages.js holds the rule: TRS_STATUS, trsPageStatus, and a hidden page
   opening for Level 5 only). Two things are drawn here:
     - a small tag after the page's name in the sidebar: "Under construction" for everyone who can open it, "Hidden" for Kate, who is the only one
       who still sees a hidden page, so she can tell it is switched off for everyone else;
     - a notice at the top of the page itself, with the optional note typed on the Hide Pages & Under Construction page.
   Called from index.html: trsStatusNav() once after the sign-in has loaded the status, trsStatusBanner(view) from showView. */
(function () {
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var WORD = { construction: 'Under construction', hidden: 'Hidden' };

  window.trsStatusNav = function () {
    Array.prototype.forEach.call(document.querySelectorAll('#sidebar .nav-flag'), function (n) { n.parentNode.removeChild(n); });
    if (!window.TRS_PAGES || typeof trsPageStatus !== 'function') return;
    // Dashboard pages find their row by showView; the link-out tools (TRS_LINKS) by data-status-id.
    var all = TRS_PAGES.filter(function (p) { return !p.retired; }).map(function (p) { return { id: p.id, sel: '#sidebar .nav-sub[onclick*="showView(\'' + p.id + '\'"]' }; })
      .concat((window.TRS_LINKS || []).map(function (l) { return { id: l.id, sel: '#sidebar .nav-sub[data-status-id="' + l.id + '"]' }; }));
    all.forEach(function (p) {
      var st = trsPageStatus(p.id);
      if (!st) return;
      var nav = document.querySelector(p.sel);
      if (!nav || nav.style.display === 'none') return;
      // The name goes in its own span so it can share the first line with the star while the tag takes the second (nav-style.css). The tag's words are drawn
      // from data-label, so the row's text, and the star's name that nav-stars.js builds from it, stay just the page name.
      if (!nav.querySelector(':scope > .nav-name')) {
        var nm = document.createElement('span'), t = null, kids = Array.prototype.slice.call(nav.childNodes);
        nm.className = 'nav-name';
        kids.forEach(function (k) { if (k.nodeType === 3) { if (!t) { t = k; nav.insertBefore(nm, k); } nm.appendChild(k); } });
        if (!t) nm = null;
      }
      var tag = document.createElement('span');
      tag.className = 'nav-flag nav-flag-' + st;
      tag.setAttribute('data-label', WORD[st]);
      nav.appendChild(tag);
    });
    if (window.trsStatusMast) window.trsStatusMast();
  };

  // The same tag beside the page's name in the header, which stays on screen when the page is scrolled (Kate, 9 Nov 2026). Called from showView with the view,
  // and again once the status has loaded (trsStatusNav) for the view that is already open.
  window.trsStatusMast = function (view) {
    if (view) window.trsCurView = view;
    var el = document.getElementById('headerStatusPill');
    if (!el) return;
    var st = window.trsCurView && typeof trsPageStatus === 'function' ? trsPageStatus(window.trsCurView) : '';
    if (!st) { el.hidden = true; el.textContent = ''; el.className = 'mast-flag'; return; }
    el.className = 'mast-flag mast-flag-' + st; el.textContent = WORD[st]; el.hidden = false;
  };

  // The notice sits just before the page's own block, not inside it, so a page that redraws itself does not wipe it.
  window.trsStatusBanner = function (view) {
    Array.prototype.forEach.call(document.querySelectorAll('.pg-status'), function (n) { n.parentNode.removeChild(n); });
    if (typeof trsPageStatus !== 'function') return;
    var st = trsPageStatus(view), target = document.getElementById('view-' + view);
    if (!st || !target || !target.parentNode) return;
    target.parentNode.insertBefore(window.trsStatusNotice(view), target);
  };
  // Kate, 16 Nov 2026: "Date created / Date modified" under every page's title. One quiet line placed just before the page's block (like the notice above),
  // so a page that redraws itself does not wipe it. The dates come from js/page-dates.js; a page with none draws nothing.
  // Kate, 1 Dec 2026: every campaign page carries a floating "Directory" widget, bottom left, that stays on screen as the page scrolls and goes back to the Campaigns Directory.
  // The ids are the pages the Directory lists (js/pk-directory.js); the widget shows only to a reader who may open the Directory.
  var CAMPAIGN_PAGES = ['lostlists', 'wvperf', 'novblasts', 'decsmoothing', 'decblasts', 'decsending', 'decblowdry', 'declapsed', 'dec499', 'declost', 'decgifting', 'hairrhythm', 'decnewsletter', 'deccheatsheet', 'glowclub', 'coursesperf', 'dealsperf', 'discountsvouchers',
    'pkpamper', 'pkkeratin', 'pkschool', 'pkhaircolour', 'pkads499', 'pkdubai'];
  function dirOk(id) {
    if (CAMPAIGN_PAGES.indexOf(id) < 0 || typeof TRS_LEVEL === 'undefined' || typeof trsPageOpen !== 'function') return false;
    return !!trsPageOpen('pkdir', TRS_LEVEL, typeof TRS_EXTRA !== 'undefined' ? TRS_EXTRA : []);
  }
  // A campaign page with no row of its own in the menu (the Directory row stands for it): true when nothing in the menu opens this view.
  window.trsCampaignView = function (view) {
    return CAMPAIGN_PAGES.indexOf(view) >= 0 && !document.querySelector(`#sidebar .nav-sub[onclick*="showView('${view}'"]`);
  };
  window.trsDirWidget = function (view) {
    var w = document.getElementById('trsDirW');
    if (!dirOk(view)) { if (w) w.hidden = true; return; }
    if (!w) {
      w = document.createElement('a');
      w.id = 'trsDirW'; w.className = 'trs-dirw'; w.href = '/?view=pkdir';
      w.setAttribute('aria-label', 'Back to the Campaigns Directory');
      w.innerHTML = '<span class="trs-dirw-i" aria-hidden="true">&larr;</span><span class="trs-dirw-t">Directory</span>';
      w.addEventListener('click', function (e) { if (typeof trsPlain === 'function' && trsPlain(e) && typeof showView === 'function') { e.preventDefault(); showView('pkdir', null); } });
      document.body.appendChild(w);
    }
    w.hidden = false;
  };
  window.trsDatesLine = function (id) {
    var d = typeof trsPageDates === 'function' ? trsPageDates(id) : null;
    if (!d) return null;
    var el = document.createElement('p');
    el.className = 'pg-dates';
    el.innerHTML = '<span>Date created: <b>' + esc(d.created) + '</b></span><span>Date modified: <b>' + esc(d.modified) + '</b></span>';
    return el;
  };
  window.trsDatesBanner = function (view) {
    if (typeof window.trsDirWidget === 'function') window.trsDirWidget(view);
    Array.prototype.forEach.call(document.querySelectorAll('.pg-dates'), function (n) { n.parentNode.removeChild(n); });
    var target = document.getElementById('view-' + view), el = target && target.parentNode ? window.trsDatesLine(view) : null;
    if (!el) return;
    // Called after trsStatusBanner, so inserting just before the page's block puts it after the status notice: the notice stays first under the header.
    // Kate, 26 Dec 2026: on a computer the waiting list shows its dates under the list, so the list starts higher.
    var below = view === 'waitlist' && window.matchMedia && matchMedia('(min-width:761px)').matches;
    target.parentNode.insertBefore(el, below ? target.nextSibling : target);
  };
  // The notice itself, for a page that is not a dashboard view (the Complaints Pipeline page puts it above its own content); null when the id is live.
  window.trsStatusNotice = function (id) {
    var st = typeof trsPageStatus === 'function' ? trsPageStatus(id) : '';
    if (!st) return null;
    var info = (window.TRS_STATUS || {})[typeof trsLive === 'function' ? trsLive(id) : id] || {};
    var box = document.createElement('div');
    box.className = 'pg-status pg-status-' + st;
    box.setAttribute('role', 'note');
    // Kate, 12 Nov 2026: a Hidden page can carry a note too (account menu), shown to her alone since nobody else can open it.
    box.innerHTML = st === 'hidden'
      ? '<b>Hidden.</b> Only you can see this page. Everyone else has it removed from the menu, Team Home and search.' + (info.note ? ' ' + esc(info.note) : '')
      : '<b>Under construction.</b> This page is still being built, so the numbers or layout may change.' + (info.note ? ' ' + esc(info.note) : '');
    return box;
  };
})();
