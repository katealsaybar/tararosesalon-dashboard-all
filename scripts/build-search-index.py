#!/usr/bin/env python3
"""Builds search-index.js: every word of text the dashboard can show, by page.

Kate, 8 Oct 2026: "every section, sub section that has 'conversion' in it must come
out". The universal search (search.js) could only find headings, labels and table
rows that a page had already drawn this session. This reads the text out of the
source instead, so it is findable whether or not the page has been opened:

  index.html            the static text of every page (#view-*), by section heading
  the page scripts      every sentence and label in their templates (hover tips,
                        notes, tile captions, table headings), attributed to the page
                        that draws it (see FILE_VIEWS and the rules below)
  performance/          the Staff Dashboards frame: its page and scripts
  hub/hub.js            Team Home's sections, so "where is the induction" has an answer

Run from the repo root after any change to page text, then bump the stamp on
search-index.js in index.html:

    python scripts/build-search-index.py

Nothing here is read at run time except the output. The output is data only.

Kept honest (Kate, 16 Oct 2026: "i want to prevent the same thing from happening"):
the page a line belongs to is decided here, by hand, so this file also checks itself.

    python scripts/build-search-index.py --check     exit 1 if the committed index is stale
                                                     or any guard below fails; writes nothing

  1. Every script has a home: FILE_VIEWS (a page), SPECIAL (split by function) or
     NOT_PAGES (draws no page text). A new .js file that is none of them fails the
     build, so a page can never be added without deciding where its text is searched.
  2. PAGE_ANCHORS: a line that only one page has must be indexed under that page and
     under no other. Two pages with near-identical names (Client's Last Visit and Lost
     Clients, Podium Race and Staff Quadrant) can no longer swap without a failure.
  3. Every page in the sidebar has text in the index (or is on NO_TEXT_OK, with a reason).
  4. The index records a hash of everything it was built from (src). --check recomputes it,
     so an index that is behind the pages, or behind this file, is caught before a push.
"""
import bisect
import hashlib
import html
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def at(rel):
    """Where a repo file lives. Since 12 Nov 2026 every script of the dashboard sits in js/ and every stylesheet in css/ (they used to be loose
    beside index.html), so a bare name like 'pages.js' is read from js/. A name with a folder in it ('hub/hub.js') is exactly as written."""
    if '/' not in rel and rel.endswith('.js'):
        return ROOT / 'js' / rel
    if '/' not in rel and rel.endswith('.css'):
        return ROOT / 'css' / rel
    return ROOT / rel


OUT = at('search-index.js')

# One page script, one page. A file that draws several pages is handled below.
FILE_VIEWS = {
    'qr-scans.js': 'qrscans',
    'compare.js': 'compare', 'quarterly-report.js': 'quarterreport', 'daily-performance.js': 'dailyperf', 'daily-addons.js': 'dailyperf', 'google-ads.js': 'googleads', 'meta-ads.js': 'metaads', 'marketing-spend.js': 'marketingspend', 'tool-spend.js': 'toolspend', 'website.js': 'website',
    'social.js': 'social', 'social-calendar.js': 'social', 'social-glance.js': 'social', 'social-google.js': 'social', 'social-competitors.js': 'social', 'products.js': 'products', 'product-spend.js': 'products', 'products-catalog.js': 'products', 'spend.js': 'supplierspend', 'out-of-stock.js': 'outofstock', 'orders.js': 'orders', 'supplier-spend.js': 'supplierpay', 'stock-cost.js': 'stockcost', 'org-chart.js': 'orgchart',
    'staff-weeks.js': 'staffweeks', 'stylist-levels.js': 'stafflevels', 'one2ones.js': 'one2ones', 'attrition.js': 'attrition', 'client-book.js': 'clientbook', 'employee-records.js': 'employeerecords', 'complaint-chats.js': 'complaintchats', 'complaints-detail.js': 'complaintsdetail', 'complaints.js': 'complaints', 'complaint-log.js': 'complaintlog',
    'top-clients.js': 'clients', 'segmentation.js': 'segmentation',
    # Added 14 Oct 2026: these pages had no entry here, so their text was not in the index at all.
    'over-the-years.js': 'overyears', 'client-mix.js': 'clientmix', 'retention.js': 'retention', 'service-rankings.js': 'services', 'site-traffic.js': 'sitetraffic', 'reviews.js': 'reviews',
    'lost-consults.js': 'lostlists', 'lost-waves.js': 'lostlists', 'lost-review-file.js': 'lostlists',
    'lost-clients.js': 'lostclients', 'lost-lists.js': 'lostlists', 'lost-queue.js': 'lostlists', 'pulse-narrative.js': 'dashboard',
    'branch-narrative.js': 'branchperf', 'ledger-targets.js': 'ledgerTargets',
    # Added 16 Oct 2026 by the guard: these four drew page text that was not indexed at all.
    'wv-blast.js': 'wvblast', 'wv-last.js': 'wvblast', 'wv-depth.js': 'wvblast', 'wv-lastsend.js': 'wvblast', 'wv-remind.js': 'wvblast', 'wv-messages.js': 'wvblast', 'glow-club.js': 'glowclub', 'leave-cal.js': 'leavecal', 'service-cal.js': 'servicecal', 'stripe-phorest.js': 'stripedeposits', 'daily-reports.js': 'dailyreports', 'deposit-check.js': 'depositcheck', 'landing-review.js': 'landingreview', 'recruitment.js': 'recruitment', 'nov-blasts.js': 'novblasts', 'hair-rhythm-blasts.js': 'hairrhythm', 'active-deals.js': 'dealsperf', 'courses-perf.js': 'coursesperf', 'pk-keratin.js': 'pkkeratin', 'pk-pamper.js': 'pkpamper', 'pk-dubai.js': 'pkdubai', 'pk-ads499.js': 'pkads499', 'pk-hair-colour.js': 'pkhaircolour', 'pk-directory.js': 'pkdir', 'pk-back-to-school.js': 'pkschool', 'discounts-vouchers.js': 'discountsvouchers', 'lost-blast.js': 'lostlists', 'lost-report.js': 'lostlists',
    'newsletter-dec.js': 'decnewsletter',
    'send-schedule.js': 'lostlists',   # shared by Lost Clients and Wellness Voucher Blast; the page that sends most
}
# Scripts that draw one page from several functions, handled in main().
SPECIAL = {'dashboard.js', 'branch-ledger.js', 'team-performance.js'}
# Scripts that draw no page text of their own, and why. A new script has to land in
# FILE_VIEWS, SPECIAL or here, or the build fails.
NOT_PAGES = {
    'home-boxes.js': 'the All pages box landing: page names from the menu and one line each, no figures',
    'home-previews.js': 'paths of the sample-data preview pictures for the All pages boxes, no text',
    'dec-qa.js': 'the Quality assurance tab and the enquiry sections inside the hub page Database Blasts, December: Smoothing (counts, chat ratings and, for Levels 3 and 5, client names)',
    'dec-blasts-msgs.js': 'the message wording and artwork shown in the phone on the December blast pages (Database Blasts, December: overview, Blow-dry, Lapsed 999 part 1, Lost 999 part 2, 499 Mix and Match, Gifting); typed text, no figures',
    'blast-checks.js': 'the one tick for the checklists on the December blast pages (kept in this browser only; the checklist wording is in the pages)',
    'dec-send.js': 'the Level 5 send panel inside the hub page Database Blasts, December: Smoothing (counts and switches only, no client text)',
    'dec-499-test.js': 'the Level 5 practice send card inside the hub page Database Blasts, December: 499 Mix and Match (buttons and status only, no client text)',
    'site-track.js': 'the visit counter on every page of trk-salon-os.com (writes site_page_views for Site Traffic), draws nothing',
    'page-guide.js': 'the first-time guide card on every report (shows until Got it, do not show again)',
    'phone-fold.js': 'phone-only folds on the Clients pages', 'metric-glossary.js': 'the one copy of what each metric means', 'auth.js': 'sign-in helpers', 'page-comments.js': 'the reviewers comment tool on the public campaign pages (draws only for a signed-in Level 3 or 5), not a dashboard page', 'mobile.js': 'phone layer', 'nav-collapse.js': 'sidebar behaviour',
    'nav-stars.js': 'stars beside sidebar links', 'search.js': 'the search itself',
    'search-index.js': 'the output of this file', 'voice-mic.js': 'the mic button on every search bar', 'visits.js': 'remembers what was opened',
    'ask-widget.js': 'the Ask box, one widget on every page', 'staff-links.js': 'the name hover menu',
    'staff-profiles.js': 'staff card data; people are found through the Team results',
    'stylist-cards.js': 'staff card words; people are found through the Team results',
    'ledger-export.js': 'spreadsheet export of the ledger pages', 'report-export.js': 'the XLSX and CSV buttons every report shares', 'page-export.js': 'the masthead XLSX and CSV for the whole page (TRSExport, Kate 18 Nov 2026)', 'staff-dash-export.js': 'XLSX and CSV of the Staff Dashboards frame', 'pulse-export.js': 'XLSX and CSV of the Organisation Pulse', 'marketing-export.js': 'XLSX and CSV of the six Marketing pages', 'ledger-targets-db.js': 'target data loader', 'db-lib.js': 'loads the database library for a page (Kate, 28 Dec 2026); its only words are the Try again message',
    'marketing-chart.js': 'chart drawing shared by Google Ads and Website',
    'fix-blank-rows.js': 'one-off Node repair script, not a page',
    'loading-facts.js': 'the lines on the loading screen',
    'jump-nav.js': 'the shared On this page list: lgRail, lgJump and the automatic row of chips',
    'why-wall.js': 'the shared Why wall block (whyWall, whyFoot); the sentences sit in each page file',
    'sheet-table.js': 'the shared table with Google Sheets heading menus (TRSheet); the words sit in each page file',
    'target-links.js': 'the line that opens How a Target Is Made and the Target Calculator beside every target (Level 3 and 5)',
    'scroll-edges.js': 'edge fade and swipe hint on sideways tables (phone)',
    'count-up.js': 'headline numbers count up when a section opens (not loaded since 22 Dec 2026)',
    'drill.js': 'the window that opens the list behind a figure, on every page', 'pulse-drill.js': 'what each Pulse figure opens (staff, day and branch lists, the clients through the door)',
    'pages.js': 'the list of dashboard pages: names, levels, slugs; read by the check below',
    'page-status.js': 'the Under construction / Hidden tag and notice (Hide Pages & Under Construction, Kate 3 Nov 2026)',
    'page-dates.js': 'generated Date created / Date modified for every dashboard page (scripts/stamp-page-dates.py, Kate 16 Nov 2026)',
    'page-refresh.js': 'the "This page was updated" refresh card (reads page-versions.json, Kate 19 Nov 2026)',
    'bar-hover.js': 'the shared hover lift, glow and answer card for every bar (draws no page text), Kate 20 Nov 2026',
    'standalone-refresh.js': 'the same refresh card on standalone Team Home pages (Target Calculator, Find a Stylist), Kate 20 Nov 2026',
    'account-menu.js': 'the account menu in the header for Level 6: View as, the status of the open page, Rearrange Menu, page access for a person (Kate 12 Nov 2026)',
    'nav-layout.js': 'puts the sidebar rows in the order Kate chose on Rearrange Menu (Kate 9 Nov 2026); draws nothing of its own',
    'cmp-gallery.js': 'the pop-up photo viewer on the Team Home complaint ticket (oldest first, arrows and swipe)',
    'cmp-people.js': 'the people list and picker shared by Log a Complaint and the Team Home complaint ticket (names come from the database)',
    'notifications.js': 'the bell and the one popup on every signed-in page (Notices, Kate 9 Nov 2026); text comes from the database',
    'site-presence.js': 'tells the database the site is open, for the green dots in the complaint pickers; draws nothing',
}
# A page in the sidebar that may have no text in the index, and why.
NO_TEXT_OK = {
    'wvperf': 'an iframe of the Wellness Voucher pages, searched there',
    'contentcalendar': 'an iframe of the Content Calendar in Post Approvals, found through its name and words in pages.js',
    'stylists': 'Staff Cards: the people are found through the Team results',
}
# A line only one page has: it must be indexed under that page and under no other (whole line,
# not a part of one). These are the pages whose names or subjects are close to another page's.
PAGE_ANCHORS = {
    'dashboard': ['The headline three'],
    'dailyperf': ['Each branch at a glance'],
    'compare': ['Two windows, side by side'],
    'overyears': ['All the years on one line chart'],
    'ledgerFinancials': ['Report vs dashboard'],
    'ledgerTargets': ['Benchmarks by branch'],
    'ledgerActuals': ['Total (Ex VAT)'],
    'team': ['Clients, per staff'],
    'teamquad': ['Treatment against retail'],
    'staffweeks': ['sales (bars) and clients (line)'],
    'stafflevels': ['At this level'],
    'attrition': ['How long they stayed'],
    'clients': ['Not back in 60+ days'],
    'clientmix': ['Leave out'],
    'clientbook': ['Name, phone number or email'],
    'complaints': ['The complaints'],
    'lostclients': ['Regulars (3+ visits)', 'Days away'],
    'lostlists': ['The WhatsApp waves', 'Still to contact'],
    'services': ['Where the money came from, by family'],
    'wvblast': ['Everyone on the list', 'Blast 4: the last push'],
    'products': ['Retail stock bought against retail sold'],
    'orders': ['3 By supplier', '4 Every order and invoice'],
    'googleads': ['Every campaign that ran'],
    'metaads': ['Each campaign, biggest spend first'],
    'marketingspend': ['What is and is not in these numbers', 'Invoices to download'],
    'toolspend': ['Totals by year, and what is and is not in these numbers'],
    'website': ['Where visits came from'],
    'social': ['From social to the website'],
    'orgchart': ['Tara Rose Group'],
}
# The Staff Dashboards frame is a page of its own with its own scripts.
FRAME_VIEWS = {'performance/index.html': 'staffperf'}
for p in (ROOT / 'performance').glob('*.js'):
    FRAME_VIEWS['performance/' + p.name] = 'staffperf'

# dashboard.js: Organisation Pulse unless the function is plainly another page's.
DASH_FN = [
    (re.compile(r'stylist', re.I), None),   # card names and bios: the Team results cover people
    (re.compile(r'svc|service', re.I), 'services'),
    (re.compile(r'cli(ent)?s?($|[A-Z_])|loadAndRenderClients|_renderClients', re.I), 'clients'),
    (re.compile(r'review', re.I), 'reviews'),
]
# branch-ledger.js: the page a lgHeader() call names holds everything after it.
LG_TITLES = {
    'Branch Performance': 'branchperf', 'Daily Target Sheet': 'ledgerTargets',
    'Actuals vs Targets': 'ledgerActuals', 'Financial Totals': 'ledgerFinancials',
    'Daily Stylist Target': 'ledgerStylist',
}
# team-performance.js draws two pages.
TEAM_FN = [(re.compile(r'quad', re.I), 'teamquad'), (re.compile(r'.*'), 'team')]

BLOCK = {'p', 'div', 'li', 'ul', 'ol', 'tr', 'td', 'th', 'table', 'thead', 'tbody', 'section',
         'article', 'header', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'br', 'details',
         'summary', 'button', 'label', 'option', 'select', 'form', 'nav', 'aside', 'main',
         'caption', 'figure', 'figcaption', 'dl', 'dt', 'dd'}
HEADS = {'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'summary', 'caption'}
HEAD_CLASS = re.compile(r'(^|[\s_-])(title|heading|head|hd|eyebrow|ttl|lbl-title)($|[\s_-])', re.I)
ATTRS = ('title', 'aria-label', 'placeholder', 'data-tip', 'alt', 'data-title')
VOID = {'br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'col', 'area', 'base', 'wbr'}


def clean(s):
    s = html.unescape(s)
    s = s.replace(' ', ' ').replace('\x00', ' … ')
    s = re.sub(r'\s+', ' ', s).strip()
    s = re.sub(r'\s…\s?([,.;:)!?%])', r'\1', s)      # "180 days … , so" becomes "180 days, so"
    return re.sub(r'(…\s?){2,}', '… ', s)


def trim(t):
    return re.sub(r'^[\s·,.:;\-–—|/…]+|[\s·,:;\-–—|/…]+$', '', t)


def uiish(t, plain=False):
    """Does this read like text a person would see, rather than code or a class list?
    plain: a bare string in a script, where a lone word is as likely a key or a month
    as a label, so it needs two words (or a %) to count."""
    if len(t) < 3 or len(t) > 420:
        return False
    if len(re.findall(r'[A-Za-z]', t)) < (8 if plain else 3):
        return False
    if t[0] == '[' or t.startswith('http'):
        return False
    if re.search(r"(?i)^loading|didn.t load|try again|couldn.t (load|check)|something went wrong|not available yet", t):
        return False                      # status and error lines say nothing about a page
    if re.search(r'[{};]|=>|&&|\|\||\\\\|https?://|^[#.@/]|\.(js|css|html|png|svg|json)\b', t):
        return False
    if re.search(r'\b(select|insert|update|delete)\b.*\b(from|into|set)\b', t, re.I):
        return False
    toks = t.split()
    if plain and len(toks) < 2 and '%' not in t:
        return False
    if plain and (t.isupper() or '_' in t or re.match(r'(?i)loading', t)):
        return False                      # a constant (TARA KIDD), a key or a status line
    if len(toks) == 1:
        # One word: only a plain capitalised or % label (Conversion, Retention %), nothing codey.
        return bool(re.fullmatch(r"[A-Z][a-z]{3,}[%]?|[A-Z][A-Za-z]+ ?%", t))
    codey = sum(1 for w in toks if re.search(r'[_#=]|[a-z][A-Z]|^[.#-]|\w-\w.*\w-\w|\d[a-z]+\d', w))
    if codey * 2 > len(toks):
        return False
    # A class list: lots of hyphenated lowercase words and nothing else.
    if all(re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)+', w) for w in toks):
        return False
    return True


class Markup(HTMLParser):
    """Text out of (possibly templated) HTML, with its nearest heading."""

    def __init__(self, section=''):
        super().__init__(convert_charrefs=False)
        self.out = []          # (section, text, is_heading)
        self.section = section
        self.buf = []
        self.stack = []        # (tag, is_head)
        self.skip = 0

    def flush(self):
        t = trim(clean(''.join(self.buf)))
        self.buf = []
        if not t or not uiish(t):
            return
        head = any(h for _, h in self.stack)
        if head:
            self.section = t
        self.out.append((self.section, t, head))

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ('script', 'style', 'svg', 'template'):
            self.skip += 1
        if tag in BLOCK:
            self.flush()
        for k in ATTRS:
            v = a.get(k)
            if v:
                v = trim(clean(v))
                if uiish(v):
                    self.out.append((self.section, v, False))
        if tag not in VOID:
            cls = a.get('class') or ''
            self.stack.append((tag, tag in HEADS or bool(HEAD_CLASS.search(cls))))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag in BLOCK or any(h for _, h in self.stack[-1:]):
            self.flush()
        if tag in ('script', 'style', 'svg', 'template') and self.skip:
            self.skip -= 1
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                break

    def handle_data(self, d):
        if not self.skip:
            self.buf.append(d)

    def handle_entityref(self, name):
        if not self.skip:
            self.buf.append('&' + name + ';')

    def handle_charref(self, name):
        if not self.skip:
            self.buf.append('&#' + name + ';')

    def close(self):
        self.flush()
        super().close()


def markup_texts(s, section=''):
    p = Markup(section)
    try:
        p.feed(s)
        p.close()
    except Exception:
        pass
    return p.out, p.section


# ── JS: every string and template literal ──
def js_literals(src):
    """(position, text) of each string / template literal; ${...} becomes \\x00."""
    out = []
    n = len(src)

    def esc(s, i):
        c = s[i + 1] if i + 1 < len(s) else ''
        m = {'n': ' ', 't': ' ', 'r': ' ', 'b': '', 'f': '', 'v': '', '0': '\x00'}
        if c == 'u' and re.match(r'[0-9a-fA-F]{4}', s[i + 2:i + 6]):
            return chr(int(s[i + 2:i + 6], 16)), 6
        if c == 'x' and re.match(r'[0-9a-fA-F]{2}', s[i + 2:i + 4]):
            return chr(int(s[i + 2:i + 4], 16)), 4
        if c == '\n':
            return '', 2
        return m.get(c, c), 2

    def scan(i, until_brace):
        depth = 0
        prev = ''       # last significant character
        word = ''
        while i < n:
            c = src[i]
            if c == '/' and src[i + 1:i + 2] == '/':
                j = src.find('\n', i)
                i = n if j < 0 else j
                continue
            if c == '/' and src[i + 1:i + 2] == '*':
                j = src.find('*/', i + 2)
                i = n if j < 0 else j + 2
                continue
            if c in '\'"':
                j, buf = i + 1, []
                while j < n and src[j] != c and src[j] != '\n':
                    if src[j] == '\\':
                        ch, w = esc(src, j)
                        buf.append(ch)
                        j += w
                    else:
                        buf.append(src[j])
                        j += 1
                out.append((i, ''.join(buf)))
                i, prev, word = j + 1, 'a', ''
                continue
            if c == '`':
                j, buf, start = i + 1, [], i
                while j < n and src[j] != '`':
                    if src[j] == '\\':
                        ch, w = esc(src, j)
                        buf.append(ch)
                        j += w
                    elif src[j] == '$' and src[j + 1:j + 2] == '{':
                        buf.append('\x00')
                        j = scan(j + 2, True)
                    else:
                        buf.append(src[j])
                        j += 1
                out.append((start, ''.join(buf)))
                i, prev, word = j + 1, 'a', ''
                continue
            if c == '/' and (prev in '' or prev in '(,=:[!&|?{};+-*%<>~^' or word in ('return', 'typeof', 'case', 'in', 'of')):
                j, cls = i + 1, False
                while j < n and src[j] != '\n':
                    if src[j] == '\\':
                        j += 2
                        continue
                    if src[j] == '[':
                        cls = True
                    elif src[j] == ']':
                        cls = False
                    elif src[j] == '/' and not cls:
                        break
                    j += 1
                i, prev, word = j + 1, 'a', ''
                continue
            if until_brace:
                if c == '{':
                    depth += 1
                elif c == '}':
                    if depth == 0:
                        return i + 1
                    depth -= 1
            if c.isalnum() or c in '_$':
                word = (word + c) if (word and (src[i - 1].isalnum() or src[i - 1] in '_$')) else c
                prev = 'a'
            elif not c.isspace():
                prev, word = c, ''
            i += 1
        return i

    scan(0, False)
    return out


def fn_starts(src):
    pos, names = [], []
    for m in re.finditer(r'(?m)^(?:async\s+)?function\s+([A-Za-z0-9_$]+)', src):
        pos.append(m.start())
        names.append(m.group(1))
    return pos, names


def view_names():
    names = {}
    idx = (ROOT / 'index.html').read_text(encoding='utf-8')
    # Kate, 12 Nov 2026: an indented child (class nav-sub lvl2, like the two pages under Client Complaints) is a sidebar page too.
    # Kate, 9 Nov 2026: a sidebar page is an <a class="nav-sub" href="/?view=..."> with showView in its onclick (it used to be a div).
    for m in re.finditer(r"""<a class="nav-sub(?: lvl2)?"[^>]*onclick="[^"]*?showView\('([^']+)'[^>]*>([^<]+)<""", idx):
        names.setdefault(m.group(1), clean(m.group(2)))
    # A page that is a tab inside another page (pages.js "inside") has no sidebar entry but is still a page to index and to name.
    # Kate, 1 Dec 2026: so is a campaign page that the menu no longer lists and the Campaigns Directory does (pages.js "inDirectory"), unlike "inside" it keeps its Date created line.
    for p in page_list():
        if (p.get('inside') or p.get('inDirectory')) and p['id'] not in names:
            names[p['id']] = clean(p['label'])
    return names


def source_files():
    """Everything the index is built from. Edit any of them and src_hash() changes."""
    files = {'index.html', 'hub/hub.js', 'scripts/build-search-index.py', 'pages.js', 'search/index.html', 'hub/index.html'}
    files.update(FILE_VIEWS)
    files.update(SPECIAL)
    files.update(FRAME_VIEWS)
    return sorted(files)


def src_hash():
    h = hashlib.sha256()
    for rel in source_files():
        h.update(rel.encode())
        h.update(at(rel).read_bytes().replace(bytes([13, 10]), bytes([10])))   # same on Windows and Linux
    return h.hexdigest()[:16]


def script_problems():
    out = []
    for p in sorted((ROOT / 'js').glob('*.js')):
        n = p.name
        if n not in FILE_VIEWS and n not in SPECIAL and n not in NOT_PAGES:
            out.append(f'{n} has no home: add it to FILE_VIEWS (the page it draws), SPECIAL or NOT_PAGES in scripts/build-search-index.py')
    for n in list(FILE_VIEWS) + sorted(SPECIAL):
        if not at(n).exists():
            out.append(f'{n} is named in scripts/build-search-index.py but is not in the repo')
    return out


def page_list():
    """pages.js's strict-JSON list of dashboard pages."""
    src = at('pages.js').read_text(encoding='utf-8')
    m = re.search(r'/\*PAGES\*/(\[.*?\])/\*END\*/', src, re.S)
    return json.loads(m.group(1)) if m else []


def registry_problems(names):
    """index.html's sidebar and pages.js must say the same thing: the same pages, the same names, the same groups.
    Audit 17 Oct 2026 (P1-15): those names used to be written by hand in nine places and had drifted."""
    out = []
    pages = page_list()
    if not pages:
        return ['pages.js has no readable list between /*PAGES*/ and /*END*/']
    live = {p['id']: p for p in pages if not p.get('retired')}
    ids = set()
    for p in pages:
        if p['id'] in ids:
            out.append(f'pages.js lists {p["id"]} twice')
        ids.add(p['id'])
        if p.get('retired') and p['retired'] not in live:
            out.append(f'pages.js: {p["id"]} is retired into {p["retired"]}, which is not a page')
    for pid, label in names.items():
        if pid not in live:
            out.append(f'{label} ({pid}) is in the sidebar but not in pages.js')
        elif clean(live[pid]['label']) != label:
            out.append(f'{pid} is "{label}" in the sidebar but "{live[pid]["label"]}" in pages.js')
    for pid, p in live.items():
        if pid not in names:
            out.append(f'{p["label"]} ({pid}) is in pages.js but not in the sidebar')
    # The sidebar's groups and subheads, in order, against the list's.
    idx = (ROOT / 'index.html').read_text(encoding='utf-8')
    group = sub = None
    for m in re.finditer(r'<div class="nav-title">([^<]+)<|<div class="nav-subhead">([^<]+)<|<a class="nav-sub(?: lvl2)?"[^>]*onclick="[^"]*?showView\(\'([^\']+)\'', idx):
        if m.group(1):
            group, sub = clean(m.group(1)), None
        elif m.group(2):
            sub = clean(m.group(2))
        else:
            pid = m.group(3)
            p = live.get(pid)
            if p and (p.get('group') != group or (p.get('sub') or None) != sub):
                out.append(f'{pid} sits under {group}/{sub or "-"} in the sidebar but {p.get("group")}/{p.get("sub") or "-"} in pages.js')
    # Every slug and level is a number or a name that something can open.
    # The groups come from the loader's own map in index.html (var G), so a new group needs no edit here.
    gmap = re.search(r"var G = \{(.*?)\n    \};", idx, re.S)
    groups = set(re.findall(r"^\s{6}(\w+):\s*\[", gmap.group(1), re.M)) if gmap else set()
    for p in pages:
        if p.get('lazy') and p['lazy'] not in groups:
            out.append(f'{p["id"]}: lazy group {p["lazy"]} is not one of the groups in index.html (trsLazy)')
    # No page list of its own may come back in the places that used to carry one.
    for rel, marker in (('search/index.html', 'var DASH = {'), ('hub/index.html', 'var DASH_PAGES = {'), ('search.js', 'const PAGE_WORDS = {\n    dashboard')):
        try:
            if marker in at(rel).read_text(encoding='utf-8'):
                out.append(f'{rel} has its own list of dashboard pages again: read pages.js instead')
        except FileNotFoundError:
            pass
    return out


def guard_problems(items, names, containers):
    out = script_problems() + registry_problems(names)
    by_line, count = {}, {}
    for view, sec, text, head in items:
        by_line.setdefault(text.lower(), set()).add(view)
        count[view] = count.get(view, 0) + 1
    for view, phrases in PAGE_ANCHORS.items():
        for ph in phrases:
            views = by_line.get(trim(clean(ph)).lower(), set())
            if view not in views:
                out.append(f'anchor "{ph}" should be indexed under {view}, but is under: {", ".join(sorted(views)) or "nowhere"}')
            elif len(views) > 1:
                out.append(f'anchor "{ph}" belongs only to {view}, but is also indexed under: {", ".join(sorted(views - {view}))}')
    for view, label in names.items():
        if view == 'branchperf':
            continue
        if view not in containers:
            out.append(f'{label} ({view}) is in the sidebar but index.html has no <div id="view-{view}">')
        if not count.get(view) and view not in NO_TEXT_OK:
            out.append(f'{label} ({view}) is in the sidebar but has no text in the index')
    return out


class Index:
    def __init__(self):
        self.seen = set()
        self.items = []

    def add(self, view, section, text, head=False):
        text = trim(clean(text))
        section = trim(clean(section))
        if not text:
            return
        k = (view, text.lower())
        if k in self.seen:
            return
        self.seen.add(k)
        self.items.append([view, section if section != text else '', text, 1 if head else 0])


def from_markup_text(ix, view, s, section=''):
    items, section = markup_texts(s, section)
    for sec, t, head in items:
        ix.add(view, sec, t, head)
    return section


def scan_js_file(ix, rel, pick_view, src=None):
    path = at(rel)
    if src is None:
        src = path.read_text(encoding='utf-8')
    fpos, fnames = fn_starts(src)
    cur_fn, section, cur_view = None, '', None
    for pos, text in js_literals(src):
        k = bisect.bisect_right(fpos, pos) - 1
        fn = fnames[k] if k >= 0 else ''
        if fn != cur_fn:
            cur_fn, section = fn, ''
        view = pick_view(fn, text, cur_view)
        if view is None:
            continue
        cur_view = view
        if '<' in text and '>' in text:
            section = from_markup_text(ix, view, text, section)
        else:
            t = trim(clean(text))
            if uiish(t, plain=True):
                ix.add(view, section, t)


def main():
    check = '--check' in sys.argv
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    names = view_names()
    ix = Index()

    # 1. The static pages in index.html.
    idx = (ROOT / 'index.html').read_text(encoding='utf-8')
    starts = [(m.start(), m.group(1)) for m in re.finditer(r'<div id="view-([A-Za-z0-9]+)"', idx)]
    for i, (pos, view) in enumerate(starts):
        end = starts[i + 1][0] if i + 1 < len(starts) else idx.find('<script', pos)
        chunk = re.sub(r'<!--.*?-->', '', idx[pos:end], flags=re.S)
        from_markup_text(ix, view, chunk)

    # 2. Page scripts.
    for rel, view in FILE_VIEWS.items():
        scan_js_file(ix, rel, lambda fn, t, cv, v=view: v)

    scan_js_file(ix, 'team-performance.js',
                 lambda fn, t, cv: next(v for rx, v in TEAM_FN if rx.search(fn or '')))

    def dash(fn, t, cv):
        for rx, v in DASH_FN:
            if rx.search(fn or ''):
                return v
        return 'dashboard'
    scan_js_file(ix, 'dashboard.js', dash)

    def ledger(fn, t, cv):
        m = re.fullmatch(r'(?:Ledgers\s*·\s*)?(.+)', clean(t))
        if m and m.group(1) in LG_TITLES:
            return LG_TITLES[m.group(1)]
        return cv or 'branchperf'
    scan_js_file(ix, 'branch-ledger.js', ledger)

    # 3. The Staff Dashboards frame.
    for rel, view in FRAME_VIEWS.items():
        if rel.endswith('.html'):
            page = at(rel).read_text(encoding='utf-8')
            page = re.sub(r'<!--.*?-->', '', page, flags=re.S)
            from_markup_text(ix, view, page)
        else:
            scan_js_file(ix, rel, lambda fn, t, cv, v=view: v)

    # 4. Team Home's sections (title and blurb), for "where is ...".
    kb = []
    hub = (ROOT / 'hub' / 'hub.js').read_text(encoding='utf-8')
    for blk in re.split(r'\n\s*\{\s*key:', hub)[1:]:
        g = lambda k: (re.search(k + r":\s*'((?:[^'\\]|\\.)*)'", blk) or [None, ''])[1]
        key = re.match(r"\s*'([^']+)'", blk)
        href, title, blurb, dept = g('href'), g('title'), g('blurb'), g('dept')
        if not title or href.startswith('/?view='):
            continue
        if not href and key:
            href = '/hub/kb.html?s=' + key.group(1)
        if href.startswith('http'):
            continue
        kb.append([clean(title.replace("\\'", "'")), clean(blurb.replace("\\'", "'")), dept, href, clean(g('words'))])

    # Branch Performance is part of Daily Performance (16 Oct 2026): nothing is indexed under the page that is gone.
    ix.items = [it for it in ix.items if it[0] != 'branchperf']
    for it in ix.items:
        it[0] = it[0] if it[0] in names else it[0]
    data = {'built': __import__('datetime').date.today().isoformat(), 'src': src_hash(), 'items': ix.items, 'kb': kb}
    containers = set(re.findall(r'<div id="view-([A-Za-z0-9]+)"', idx))
    problems = guard_problems(ix.items, names, containers)
    if check:
        try:
            m = re.search(r'"src":"([0-9a-f]+)"', OUT.read_text(encoding='utf-8'))
        except FileNotFoundError:
            m = None
        if not m or m.group(1) != data['src']:
            problems.append('search-index.js is behind the pages it is built from: run  python scripts/build-search-index.py  and commit it')
        if problems:
            print(f'SEARCH CHECK FAILED ({len(problems)}):')
            for pr in problems:
                print('  - ' + pr)
            sys.exit(1)
        print(f'search check ok: index current (src {data["src"]}), {len(ix.items)} lines, {len(PAGE_ANCHORS)} pages anchored')
        return
    if problems:
        print(f'NOT WRITTEN, fix these first ({len(problems)}):')
        for pr in problems:
            print('  - ' + pr)
        sys.exit(1)
    OUT.write_text('/* Built by scripts/build-search-index.py. Do not edit by hand. */\n'
                   'window.TRS_SEARCH_INDEX=' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n',
                   encoding='utf-8')
    per = {}
    for it in ix.items:
        per[it[0]] = per.get(it[0], 0) + 1
    print(f'{len(ix.items)} lines, {len(kb)} Team Home sections, {OUT.stat().st_size // 1024} KB')
    for v, c in sorted(per.items(), key=lambda x: -x[1]):
        print(f'  {v:18s} {c}')
    if args:
        q = args[0].lower()
        for v, s, t, h in ix.items:
            if q in t.lower():
                print(f'[{v}] {s[:40]!r} :: {t[:110]}')


if __name__ == '__main__':
    main()
