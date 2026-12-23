/* All pages: the box landing (/?view=home). Kate, 22 Dec 2026: "instead na ganito agad ang bungad we need multiple boxes that show ano yung pwedeng i view per sub section".
   The boxes are built from the side menu as it stands for this person, so every level, Bahrain, hidden-page and Rearrange Menu rule applies with no second list here.
   Previews come from js/home-previews.js (sample data only, the pictures are public). */
(function () {
  var DESC = {"complaintchats": "Complaints found in client chats, for review.", "complaintsdetail": "Every complaint in one detailed table.", "dashboard": "Targets hit this month, net take and the one thing to fix.", "quarterreport": "The Pulse’s seven numbers for one quarter.", "compare": "Branches and periods side by side.", "dailyperf": "How each day went, branch by branch.", "servicecal": "Services booked and done, day by day.", "overyears": "This year against the years before.", "ledgerFinancials": "Money totals from the branch ledgers.", "team": "Who is leading the team this period.", "teamquad": "Where each staff member sits, at a glance.", "staffperf": "One person’s own numbers.", "staffweeks": "Each person’s last 13 weeks.", "stafflevels": "What each level is expected to reach.", "one2ones": "Meeting notes and goals per person.", "attrition": "Who joined and who left.", "clients": "The clients who spend the most.", "clientmix": "What kind of clients are coming in.", "retention": "Who comes back, and who does not.", "clientbook": "Look up one client and their history.", "segmentation": "Clients sorted into groups.", "complaints": "Complaints, chat review and the detailed table.", "last-visit": "When each client was last in.", "reviews": "Reviews and ratings per branch.", "services": "Which services sell the most.", "products": "Retail products sold.", "supplierspend": "What to order this week.", "out-of-stock": "Items that have run out.", "supplier-spend": "What is paid to each supplier.", "orders-and-receipts": "Orders placed and receipts received.", "stockcost": "What the stock costs.", "ledgerTargets": "The branch target for each day.", "ledgerStylist": "The daily target per stylist.", "ledgerActuals": "What came in against what was planned.", "pkdir": "Every campaign, with a link to its page.", "googleads": "Ad results from Google.", "metaads": "Ad results from Facebook and Instagram.", "marketingspend": "Where the marketing money goes.", "toolspend": "Software subscriptions we pay for.", "website": "Website visits and search.", "social": "Posts, reach and the content calendar.", "stylists": "A card for each staff member.", "orgchart": "Who reports to whom.", "employeerecords": "Staff details on file.", "dailyreports": "The Phorest reports sync and its Run buttons.", "findstylist": "Match a client with the right staff.", "waitlist": "Clients waiting for a holiday slot.", "gifttracker": "Add a gift and follow it until it is used.", "deccheat": "The December offers on one page.", "leagues": "Stylist, Junior and Beautician leagues.", "phorestprices": "Every active service and its price.", "/hub/menumover": "Put your own menu in your order.", "landingreview": "Open a draft landing page and comment on it.", "recruitment": "Applicants and where each one is.", "stripedeposits": "Stripe accounts checked against Phorest.", "depositcheck": "Deposits not yet taken off a bill.", "complaintlog": "Record a new complaint.", "/hub/complaint?view=board": "Every complaint and its stage.", "targetcalc": "Work out a target.", "qrmaker": "Make a QR code with a short link.", "qrscans": "How many times each code was scanned.", "/upload/": "Upload report files.", "/hub/staff-campaign": "WhatsApp messages to the team about a campaign.", "/upload/payslips": "Upload and send payslips.", "/hub/staff-messages": "Payroll messages to staff.", "/upload/team-roster": "Who is on the team.", "/hub/pagestatus": "Hide a page or mark it under construction.", "/hub/notices": "Write a notice for the bell.", "leavecal": "Who is off, and when.", "sitetraffic": "Who is using the site."};
  var SUB = {
    'Business': ['#c3a8ff', 'How the salons are doing: targets, money taken, and how this compares with before.'],
    'Team Performance': ['#9ff5e4', 'How each stylist and beautician is doing, their goals, and who has joined or left.'],
    'Clients': ['#ffc2cc', 'Who our clients are, who comes back, and what they say about us.'],
    'Sales & Stock': ['#f2efb0', 'What sells, what to order, and what we pay suppliers.'],
    'Targets': ['#a9dcff', 'The daily targets, and what came in against them.'],
    'Campaigns': ['#ffb38a', 'Every campaign we have sent or run.'],
    'Content': ['#e3b5f5', 'Ads, website and social media, and what we spend on them.'],
    'People': ['#b7e8b0', 'Who is in the team, who reports to whom, and their records.'],
    'Operations': ['#8fe3d0', 'Day to day tools for the salons and reception.'],
    'Tools': ['#d3cfe0', 'Forms, checks, uploads and messages used behind the scenes.']
  };
  var KEY = 'trsHomeFolds', folds = {};
  try { folds = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function label(el) { var nm = el.querySelector(':scope > .nav-name'); var c = (nm || el).cloneNode(true); c.querySelectorAll('*').forEach(function (n) { n.remove(); }); return c.textContent.replace(/\s+/g, ' ').trim(); }
  function off(el) { return el.hidden || el.style.display === 'none'; }
  function viewOf(el) { var m = /showView\('([^']+)'/.exec(el.getAttribute('onclick') || ''); return m ? m[1] : ''; }

  // [{ name, subs: [{ name, items: [el] }] }] from the sidebar, leaving out whatever it hides from this person.
  function menu() {
    var out = [];
    document.querySelectorAll('#sidebar .nav-group').forEach(function (g) {
      var t = g.querySelector(':scope > .nav-title');
      if (!t || off(g)) return;
      var name = label(t), loose = { name: '', items: [] }, subs = [loose], cur = loose;
      Array.prototype.forEach.call(g.children, function (el) {
        if (el.classList.contains('hbx-all')) return;
        if (el.classList.contains('nav-subhead')) { cur = { name: label(el), head: el, items: [] }; subs.push(cur); return; }
        if (el.tagName === 'A' && el.classList.contains('nav-sub') && !off(el)) cur.items.push(el);
      });
      subs = subs.filter(function (s) { return s.items.length; });
      if (subs.length) out.push({ name: name, el: g, title: t, subs: subs });
    });
    return out;
  }

  // The preview and the sentence are looked up by the page's address name, then by the link.
  function keys(el) {
    var v = viewOf(el), href = el.getAttribute('href') || '';
    var k = [];
    if (v) { k.push(v); if (typeof trsSlugOf === 'function') k.push(trsSlugOf(v)); }
    k.push(href);
    return k;
  }
  function pick(map, ks) { for (var i = 0; i < ks.length; i++) if (map && map[ks[i]]) return map[ks[i]]; return ''; }

  function box(el, i) {
    var ks = keys(el), img = pick(window.TRS_PREVIEWS, ks) || (/complaint(chats|sdetail)/.test(ks.join(' ')) ? pick(window.TRS_PREVIEWS, ['complaints']) : ''), d = pick(DESC, ks);
    return '<a class="hbx-box" data-i="' + i + '" href="' + esc(el.getAttribute('href') || '#') + '">' +
      '<span class="hbx-thumb">' + (img ? '<img alt="" width="640" height="280" loading="lazy" decoding="async" src="' + img + '">' : '') + '</span>' +
      '<span class="hbx-go" aria-hidden="true">&#8599;</span><span class="hbx-body"><b>' + esc(label(el)) + '</b>' + (d ? '<span>' + esc(d) + '</span>' : '') + '</span></a>';
  }

  var rows = [];
  function draw() {
    var root = document.getElementById('view-home');
    if (!root) return;
    rows = [];
    var html = '<h1 class="hbx-h1">What would you like to see?</h1><p class="hbx-lede">Pick a page. Each box says what you can view inside.</p>' +
      '<div class="hbx-tools"><button type="button" data-hbx="open">Expand all</button><button type="button" data-hbx="close">Collapse all</button></div>';
    menu().forEach(function (g) {
      var named = g.subs.some(function (s) { return s.name; });
      html += '<details class="hbx-g" data-k="g:' + esc(g.name) + '"' + (folds['g:' + g.name] ? '' : ' open') + '><summary><h2>' + esc(g.name) + '</h2></summary><div class="hbx-gbody">';
      g.subs.forEach(function (s) {
        var name = s.name || (named ? 'More ' + g.name.toLowerCase() : '');
        var meta = SUB[s.name] || SUB[g.name] || ['#c3a8ff', ''];
        var grid = '<div class="hbx-row"><div class="hbx-nav" hidden><button type="button" data-step="-1" aria-label="Previous pages">&#8249;</button><span class="hbx-count" aria-live="polite"></span><button type="button" data-step="1" aria-label="Next pages">&#8250;</button></div>' +
          '<div class="hbx-grid">' + s.items.map(function (el) { rows.push(el); return box(el, rows.length - 1); }).join('') + '</div></div>';
        if (!name) { html += '<div class="hbx-s" style="--c:' + meta[0] + '"><p class="hbx-desc">' + esc(meta[1]) + '</p>' + grid + '</div>'; return; }
        var k = 's:' + g.name + '/' + name;
        html += '<details class="hbx-s" style="--c:' + meta[0] + '" data-k="' + esc(k) + '"' + (folds[k] ? '' : ' open') + '><summary><h3>' + esc(name) + ' <small>' + s.items.length + (s.items.length > 1 ? ' pages' : ' page') + '</small></h3></summary>' +
          (meta[1] ? '<p class="hbx-desc">' + esc(meta[1]) + '</p>' : '') + grid + '</details>';
      });
      html += '</div></details>';
    });
    root.innerHTML = html;
    root.querySelectorAll('.hbx-grid').forEach(function (grid) {
      grid.addEventListener('scroll', function () { count(grid); }, { passive: true });
      // Also fires when a folded section opens or the screen turns.
      if (window.ResizeObserver) new ResizeObserver(function () { count(grid); }).observe(grid); else count(grid);
    });
    root.querySelectorAll('details').forEach(function (d) {
      d.addEventListener('toggle', function () { if (d.open) delete folds[d.dataset.k]; else folds[d.dataset.k] = 1; try { localStorage.setItem(KEY, JSON.stringify(folds)); } catch (e) {} });
    });
  }

  // "1 of 7" (or "1–4 of 7") for the boxes in view; the arrows hide when they all fit.
  function count(grid) {
    var nav = grid.parentNode.querySelector('.hbx-nav'), n = grid.children.length;
    if (!grid.clientWidth || !n) return;
    var max = grid.scrollWidth - grid.clientWidth;
    nav.hidden = max <= 4;
    if (nav.hidden) return;
    var box = grid.getBoundingClientRect(), first = 0, last = 0;
    Array.prototype.forEach.call(grid.children, function (c, i) {
      var r = c.getBoundingClientRect(), mid = r.left + r.width / 2;
      if (mid >= box.left && mid <= box.right) { if (!first) first = i + 1; last = i + 1; }
    });
    nav.querySelector('.hbx-count').textContent = (last > first ? first + '–' + last : first) + ' of ' + n;
    nav.querySelector('[data-step="-1"]').disabled = grid.scrollLeft <= 4;
    nav.querySelector('[data-step="1"]').disabled = grid.scrollLeft >= max - 4;
  }

  // A box does exactly what its menu row does. Ctrl, Cmd, Shift and middle click stay with the browser.
  document.addEventListener('click', function (e) {
    var step = e.target.closest('#view-home [data-step]');
    if (step) {
      var grid = step.closest('.hbx-row').querySelector('.hbx-grid'), card = grid.firstElementChild.offsetWidth + (parseFloat(getComputedStyle(grid).columnGap) || 0);
      grid.scrollBy({ left: +step.dataset.step * card * Math.max(1, Math.floor(grid.clientWidth / card)), behavior: window.matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
      return;
    }
    var all = e.target.closest('[data-hbx]');
    if (all) {
      var open = all.dataset.hbx === 'open';
      document.querySelectorAll('#view-home details').forEach(function (d) { d.open = open || d.classList.contains('hbx-g'); });
      return;
    }
    var a = e.target.closest('#view-home .hbx-box');
    if (!a || !window.trsPlain(e)) return;
    var el = rows[+a.dataset.i];
    if (!el) return;
    e.preventDefault();
    el.click();
  });

  // Show the landing and bring one section (or sub section) to the top.
  function go(key) {
    showView('home', null);
    var d = Array.prototype.filter.call(document.querySelectorAll('#view-home details'), function (x) { return x.dataset.k === key; })[0];
    if (!d) return;
    var g = d.closest('.hbx-g');
    if (g) g.open = true;
    d.open = true;
    if (!window.matchMedia('(min-width:900px)').matches && typeof toggleNav === 'function') toggleNav(false);
    d.querySelector('summary').scrollIntoView();
  }

  // The menu shows sections and sub sections; pressing one opens its boxes.
  function wireMenu() {
    var aside = document.getElementById('sidebar');
    if (!aside || aside.dataset.hbx) return;
    aside.dataset.hbx = '1';
    menu().forEach(function (g) {
      var named = g.subs.filter(function (s) { return s.name; });
      if (!named.length) { g.title.classList.add('hbx-direct'); return; }
      var loose = g.subs.some(function (s) { return !s.name; });
      if (loose) {
        var a = document.createElement('div');
        a.className = 'nav-subhead hbx-all';
        a.setAttribute('role', 'button');
        a.setAttribute('tabindex', '0');
        a.textContent = 'More ' + g.name.toLowerCase();
        g.title.after(a);
      }
    });
    function press(e) {
      if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
      // Only a real press. nav-collapse.js calls title.click() to unfold the section holding the page just opened; taking that as a press sent the person straight back here.
      if (e.type === 'click' && !e.isTrusted) return;
      var head = e.target.closest('.nav-subhead'), title = e.target.closest('.nav-title.hbx-direct');
      var t = head || title;
      if (!t) return;
      var group = label(t.closest('.nav-group').querySelector(':scope > .nav-title'));
      e.preventDefault();
      e.stopPropagation();
      var name = head ? (head.classList.contains('hbx-all') ? 'More ' + group.toLowerCase() : label(head)) : '';
      go(head ? 's:' + group + '/' + name : 'g:' + group);
    }
    aside.addEventListener('click', press, true);
    aside.addEventListener('keydown', press, true);
  }

  window.trsHome = { draw: function () { wireMenu(); draw(); }, wireMenu: wireMenu };
})();
