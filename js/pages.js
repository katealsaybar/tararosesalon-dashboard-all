/* Kate, 28 Oct 2026: LEVEL NUMBERS. People now see 1 Stylists & Beauticians, 2 Reception & Call Centre, 3 Leadership, 4 Executives & Marketing,
   5 Accounts & Admin, 6 Kate. The numbers in this file, in every other script and in the database are still the OLD ones (1 staff, 2 leadership,
   3 executives, 4 accounts, 5 Kate): only text shown to a person uses the new ones (KB.lvNo / KB.lvName in hub/hub.js). Read every lv, min and
   TRS_LEVEL here as the old number. */
/* THE LIST OF DASHBOARD PAGES. One place that says what each page is called, where it sits, who may open it and which address it
   uses. Everything that used to carry its own copy reads this instead: the section label in the masthead, showView's level and
   scope rules, the address slugs, the filter lists, the dashboard search's page words, the /search/ door and Team Home's starred
   pages. scripts/build-search-index.py --check fails if index.html's sidebar and this list disagree.
   Audit 17 Oct 2026 (P1-15): the same names were written by hand in nine places and had drifted (Wellness Voucher Blast was
   missing from /search/ and Team Home, the retired Branch Performance was still offered, "Staff's 13 Week" had two names).

   One entry per page:
     id        what showView() and every ?view= calls it
     label     the sidebar name, which is also what search shows
     section   the masthead's small heading, when it is not the label
     group     the sidebar group; sub is the subhead inside Numbers
     slug      the address when it is not the id (?view=last-visit is the page whose id is lostclients)
     min       the lowest dashboard level that may open it (default 1); the page and its data refuse the rest too
     lv        Kate, 21 Oct 2026: the levels besides 3 and 5 that may open it, e.g. [2] for coordinators, [4] for accounts, [] for
               executives only. Level 5 opens every page; Level 3 opens every page whose min is 3 or less. A page with no lv falls back to min.
               Levels are no longer cumulative for 2 and 4: Level 4 does not inherit Level 3's pages.
               Kate, 22 Oct 2026: Level 1 (the team) is on the same footing: it opens only the pages whose lv lists 1, which today are
               Staff Cards (Kate, 22 Oct 2026: Org Chart is Level 2 and up, so not Level 1). Nobody holds Level 1 in dashboard_users, so this is what View as Level 1 shows and what a
               first Level 1 login would get, rather than the twenty pages the old min rule opened. A person's own extras
               (dashboard_users.extra_pages) open more pages for that person only. This decides what is drawn; the data itself is
               still protected by row-level security.
     inside    Kate, 22 Oct 2026: the page lives inside another page (Wellness Voucher (3rd blast) is inside Wellness Voucher Performance: the last entry of
               its On this page rail, no sidebar entry of its own), so Team Home and the Reports Hub do not list it as a second report
     scope     a Bahrain-scoped sign-in may open it
     filtered  reads the masthead's Branch and Period;  ledger  takes the Branch but fixes the period to the ledger month
     free      needs nothing from the Pulse's load, so a direct link opens it at once (index.html enterDashboard)
     perfkey   needs nothing from the Pulse's load but the sign-in's Staff Benchmarks key, so a direct link opens it once that arrives
     nopulse   draws from its own loaders and takes nothing from the Pulse's computed state: a first load onto it does not run the Pulse, and a Branch or Period change redraws it alone (dashboard.js NOPULSE_VIEWS)
     lazy      the script group that holds its code (trsLazy in index.html)
     ic        Team Home's icon name for it
     words     what people type that is not in the name
     retired   the page it was folded into; its old links and stars still land there
   Keep the list between the markers strict JSON: the check reads it. */
window.TRS_PAGES = /*PAGES*/[
  {"id": "dashboard", "label": "Organisation Pulse", "group": "Numbers", "sub": "Business", "scope": 1, "filtered": 1, "words": "home overview kpi sales revenue takings pulse summary", "lv": [2]},
  {"id": "quarterreport", "label": "Quarterly Report", "group": "Numbers", "sub": "Business", "min": 3, "nopulse": 1, "lazy": "qr", "words": "quarter quarterly business report q1 q2 q3 q4 three months target last year net take services treatments retail clients rebooking average bill tara emma board review", "lv": []},
  {"id": "compare", "lazy": "cmp", "label": "Comparison", "group": "Numbers", "sub": "Business", "words": "compare comparison versus vs side by side", "lv": []},
  {"id": "dailyperf", "label": "Daily Performance", "group": "Numbers", "sub": "Business", "filtered": 1, "lazy": "dp", "words": "daily day by day per branch graph chart radar heatmap weekday strengths weaknesses sales net take total net take clients utilisation rebooking target", "lv": [2]},
  {"id": "servicecal", "label": "Service Calendar", "group": "Numbers", "sub": "Business", "min": 2, "filtered": 1, "nopulse": 1, "lazy": "svc", "ic": "campaigns", "words": "service calendar phorest calendar day week list stylists appointments bookings who did what paid in the chair booked client name colour cut treatments nails beauty look back at a day", "lv": [2, 4]},
  {"id": "overyears", "label": "Over the Years", "group": "Numbers", "sub": "Business", "filtered": 1, "lazy": "oty", "words": "years history annual year by year seasons month by month growth", "lv": [2]},
  {"id": "ledgerFinancials", "nopulse": 1, "label": "Financial Totals", "group": "Numbers", "sub": "Business", "scope": 1, "filtered": 1, "ledger": 1, "lazy": "lgx", "words": "financial totals ledger cash card payments", "lv": [4]},
  {"id": "team", "lazy": "tp", "nopulse": 1, "label": "Podium Race", "group": "Numbers", "sub": "Team Performance", "scope": 1, "filtered": 1, "ic": "access", "words": "podium race ranking leaderboard top performer", "lv": [2]},
  {"id": "teamquad", "lazy": "tp", "nopulse": 1, "label": "Staff Quadrant", "group": "Numbers", "sub": "Team Performance", "filtered": 1, "ic": "access", "words": "staff quadrant treatment retail rebook rebooking takings", "lv": []},
  {"id": "staffperf", "perfkey": 1, "label": "Staff Dashboards", "group": "Numbers", "sub": "Team Performance", "ic": "access", "words": "benchmarks money five kpi promotion rebooking retention conversion request rate column fill colour client numbers new client requests reputation treatment retail", "lv": []},
  {"id": "staffweeks", "lazy": "wk", "perfkey": 1, "label": "Staff’s 13 Week", "group": "Numbers", "sub": "Team Performance", "ic": "access", "words": "staff quarterly performance quarter q1 q2 q3 q4 13 week thirteen weekly report emma rebooking retention conversion request rate column fill colour client numbers new client requests reputation treatment retail", "lv": []},
  {"id": "stafflevels", "lazy": "lv", "perfkey": 1, "label": "Stylist’s Benchmarks", "group": "Numbers", "sub": "Team Performance", "ic": "access", "words": "levels promotion grade stylist benchmarks rebooking retention conversion request rate column fill colour client numbers new client requests reputation treatment retail", "lv": []},
  {"id": "one2ones", "lazy": "o2", "nopulse": 1, "perfkey": 1, "label": "1-to-1s & Goals", "group": "Numbers", "sub": "Team Performance", "min": 3, "ic": "access", "words": "1-to-1 one to one 1on1 goals goal setting meeting staff review appraisal signed draft hr-10 hr-09 prep leader emma", "lv": []},
  {"id": "attrition", "lazy": "at", "label": "Staff Attrition", "group": "Numbers", "sub": "Team Performance", "min": 3, "ic": "access", "words": "attrition turnover leavers left resigned resignation staff retention tenure how long stayed stylists beauticians churn", "lv": []},
  {"id": "employeerecords", "lazy": "er", "label": "Employee Records", "group": "People", "ic": "people", "min": 5, "nopulse": 1, "words": "employee records staff records zenoti move migration phorest employees department position phone email gender show online services schedule go live checks job code", "lv": []},
  {"id": "clients", "label": "Top Clients", "group": "Numbers", "sub": "Clients", "lazy": "cl", "words": "top clients customers", "lv": []},
  {"id": "clientmix", "label": "Client Mix", "group": "Numbers", "sub": "Clients", "filtered": 1, "nopulse": 1, "lazy": "cl", "words": "client mix colour units new returning mix of clients", "lv": []},
  {"id": "retention", "label": "Retention", "group": "Numbers", "sub": "Clients", "filtered": 1, "nopulse": 1, "lazy": "rt", "min": 3, "words": "retention retain return came back repeat loyalty rebooking new clients known clients stylist beautician hair beauty resigned", "lv": []},
  {"id": "clientbook", "label": "Client Book", "group": "Numbers", "sub": "Clients", "lazy": "cb", "nopulse": 1, "min": 5, "words": "client book clients phone number email contact details notes client notes visit notes appointment history allergies formulas search directory records", "lv": []},
  {"id": "segmentation", "label": "Segmentation", "group": "Numbers", "sub": "Clients", "lazy": "seg", "nopulse": 1, "min": 2, "slug": "segmentation", "words": "segmentation segments segment builder client base overview new active lapsed lost no visit on file can be messaged blast list audience who to message toggle switches parameters last visit spend service family branch standard rules dnc opt out whatsapp counts", "lv": [2]},
  {"id": "complaints", "label": "Client Complaints", "group": "Numbers", "sub": "Clients", "lazy": "cp", "nopulse": 1, "filtered": 1, "min": 2, "slug": "client-complaints", "words": "client complaints complaint unhappy not happy redo free redo refund resolved resolution dissatisfied feedback problems per branch notes phorest", "lv": [2]},
  {"id": "complaintchats", "label": "Chat complaints review", "group": "Numbers", "sub": "Clients", "lazy": "cp", "nopulse": 1, "min": 2, "slug": "chat-complaints-review", "words": "chat complaints review whatsapp instagram facebook respond.io messages candidates confirm not a complaint already in dashboard unsure coach emma traceback found chats", "lv": [2]},
  {"id": "complaintsdetail", "label": "Detailed complaints", "group": "Numbers", "sub": "Clients", "lazy": "cp", "nopulse": 1, "filtered": 1, "min": 2, "slug": "detailed-complaints", "words": "detailed complaints table every column stylist service charged outcome how it ended google review found in xlsx csv spreadsheet export report", "lv": [2]},
  {"id": "complaintlog", "label": "Log a Client Complaint", "group": "Tools", "lazy": "cp", "nopulse": 1, "filtered": 1, "min": 2, "words": "log a complaint complaint submission submit report new complaint follow up resolve resolved open track tracking unhappy client whatsapp", "lv": [2]},
  {"id": "lostclients", "label": "Client’s Last Visit", "group": "Numbers", "sub": "Clients", "min": 2, "slug": "last-visit", "filtered": 1, "nopulse": 1, "lazy": "cl", "ic": "lost-clients", "words": "last visit lapsed clients not back come back haven't been back win back", "lv": [2]},
  {"id": "lostlists", "inDirectory": 1, "label": "Lost Client Blasts, October 2026", "group": "Campaigns", "sub": "2026", "min": 2, "slug": "lost-clients", "lazy": "cl", "ic": "lost-clients", "words": "lost clients outreach lists whatsapp groups waves campaign templates to message", "lv": [2, 4]},
  {"id": "wvblast", "label": "Wellness Voucher Message and Email Blasts", "group": "Campaigns", "inside": "wvperf", "min": 3, "lazy": "cl", "words": "voucher blast blasts whatsapp email wave send message vouchers clients 3rd 4th last push performance per blast", "lv": [2, 4]},
  {"id": "reviews", "label": "Google Reviews", "group": "Numbers", "sub": "Clients", "filtered": 1, "nopulse": 1, "lazy": "rv", "words": "google reviews ratings stars", "lv": [2]},
  {"id": "services", "label": "Service Rankings", "group": "Numbers", "sub": "Sales & Stock", "filtered": 1, "nopulse": 1, "lazy": "cl", "words": "service rankings treatments top services", "lv": []},
  {"id": "products", "lazy": "pr", "label": "Products", "group": "Numbers", "sub": "Sales & Stock", "filtered": 1, "words": "products stock orders retail professional spend all products supplier suppliers order by supplier contact phorest min max catalogue", "lv": [4]},
  {"id": "supplierspend", "lazy": "sp", "filtered": 1, "nopulse": 1, "label": "Weekly Product Plan", "group": "Numbers", "sub": "Sales & Stock", "min": 4, "slug": "weekly-product-plan", "words": "weekly product plan stock and supplier spend min max minimum maximum priority usage units average weekly price list prices upload sku skus category hair retail professional reorder", "lv": [4]},
  {"id": "outofstock", "lazy": "oos", "filtered": 1, "nopulse": 1, "label": "Out of Stock", "group": "Numbers", "sub": "Sales & Stock", "min": 2, "slug": "out-of-stock", "words": "out of stock order this week monday order short run out shelf on order min max cover weeks priority a reorder what to order aed supplier dbd eideal stock list salons", "lv": [2, 4]},
  {"id": "supplierpay", "lazy": "ss", "filtered": 1, "nopulse": 1, "label": "Supplier Spend", "group": "Numbers", "sub": "Sales & Stock", "min": 4, "slug": "supplier-spend", "words": "supplier suppliers spend paid invoiced received accounts balance sheet phorest brands mapping dbd madi eideal alterna abc bellami matis vivandi", "lv": [4]},
  {"id": "orders", "lazy": "od", "filtered": 1, "nopulse": 1, "extras": 1, "label": "Orders and Receipts", "group": "Numbers", "sub": "Sales & Stock", "min": 5, "slug": "orders-and-receipts", "words": "orders receipts invoices statements quotations suppliers supplier emails info mailbox tax invoice discount discounts items products quantity total delivery out of stock falconpack dbd madi carrefour eurocoffee bs pro neu", "lv": []},
  {"id": "stockcost", "lazy": "skc", "filtered": 1, "nopulse": 1, "label": "Stock Cost", "group": "Numbers", "sub": "Sales & Stock", "min": 2, "slug": "stock-cost", "words": "stock cost spend percent percentage of income max to spend cap 10 balance over under budget hair retail professional beauty consumables p&l accounts supplier orders arrived phorest month by month donut chart visual table stock and supplier spend", "lv": [2, 4]},
  {"id": "ledgerTargets", "nopulse": 1, "label": "Daily Target Sheet", "group": "Numbers", "sub": "Targets", "section": "Ledgers · Daily Target Sheet", "filtered": 1, "ledger": 1, "lazy": "lgx", "ic": "today", "words": "daily target sheet ledger", "lv": [2]},
  {"id": "ledgerStylist", "nopulse": 1, "label": "Daily Stylist Target", "group": "Numbers", "sub": "Targets", "section": "Ledgers · Daily Stylist Target", "filtered": 1, "ledger": 1, "lazy": "lgx", "ic": "today", "words": "stylist target daily ledger", "lv": [2]},
  {"id": "ledgerActuals", "nopulse": 1, "label": "Actuals vs Targets", "group": "Numbers", "sub": "Targets", "section": "Ledgers · Actuals vs Targets", "filtered": 1, "ledger": 1, "lazy": "lgx", "ic": "today", "words": "actuals targets pacing ledger", "lv": [2]},
  {"id": "googleads", "lazy": "mk", "label": "Google Ads", "group": "Content", "min": 3, "free": 1, "ic": "marketing", "words": "ads adwords campaigns clicks spend cost per click paid search", "lv": []},
  {"id": "metaads", "lazy": "mk", "label": "Meta Ads", "group": "Content", "min": 3, "free": 1, "ic": "marketing", "words": "meta ads facebook ads instagram ads paid social campaigns clicks spend cost per click results leads", "lv": []},
  {"id": "marketingspend", "lazy": "mk", "label": "Marketing Spend", "group": "Content", "min": 3, "filtered": 1, "nopulse": 1, "ic": "marketing", "words": "marketing spend ad spend paid media budget cac cost per new client acquisition ltgp lifetime gross profit gross margin cogs ltv lifetime value google ads meta ads facebook instagram agency monthly", "lv": []},
  {"id": "toolspend", "lazy": "mk", "label": "Tool Spend", "group": "Content", "min": 3, "filtered": 1, "nopulse": 1, "ic": "marketing", "words": "tool spend software costs subscriptions ghl gohighlevel highlevel crm respond.io respond whatsapp balance top up topup phorest booking system zenoti invoices overdue renewal wallet", "lv": []},
  {"id": "website", "lazy": "mk", "label": "Website & Search", "group": "Content", "min": 3, "free": 1, "ic": "dashboards", "words": "website traffic visitors seo search console sessions analytics google", "lv": []},
  {"id": "social", "lazy": "mk", "label": "Social", "group": "Content", "min": 3, "free": 1, "filtered": 1, "nopulse": 1, "ic": "marketing", "words": "instagram tiktok youtube facebook followers reach views posts reels metricool", "lv": []},
  {"id": "wvperf", "inDirectory": 1, "label": "Wellness Voucher Performance", "group": "Campaigns", "sub": "2026", "min": 2, "ic": "campaigns", "words": "voucher performance redemptions credit collected campaign target", "lv": [2, 4]},
  {"id": "contentcalendar", "label": "Content Calendar", "group": "Tools", "min": 3, "ic": "marketing", "words": "content calendar posts instagram facebook tiktok reels videos calendar what we posted best time post how it did plan next month one action owner date xlsx csv", "lv": []},
  {"id": "landingreview", "label": "Landing Page Review", "group": "Tools", "min": 3, "lazy": "lpr", "ic": "campaigns", "words": "landing page review landing pages comments comment pin pins draft check tara emma keratin smoothing extensions blonde standard hair rhythm junior campaign feedback", "lv": []},
  {"id": "recruitment", "label": "Recruitment", "group": "Tools", "min": 5, "extras": 1, "lazy": "rct", "ic": "people", "words": "recruitment pipeline board kanban stuck waiting steps applicants applications applying hiring interview interviews shortlist stylist candidates cv instagram triage booking zoom emma not now screening", "lv": []},
  {"id": "novblasts", "inDirectory": 1, "label": "Database Blasts, November 2026", "group": "Campaigns", "sub": "2026", "min": 3, "lazy": "nvb", "ic": "campaigns", "words": "november blasts database whatsapp messages smoothing beauty hair junior reminder newly due decisions send monday emma review clients", "lv": []},
  {"id": "hairrhythm", "inDirectory": 1, "label": "The Hair Rhythm (Junior Campaign)", "group": "Campaigns", "sub": "2026", "min": 3, "lazy": "hrb", "ic": "campaigns", "words": "hair rhythm blast 1 junior campaign whatsapp messages always on all year colour day 28 56 84 smoothing blow-dry treatments facials nails review approve comments emma before sending", "lv": []},
  {"id": "decsmoothing", "inDirectory": 1, "label": "Database Blasts, December: Smoothing", "group": "Campaigns", "sub": "2026", "min": 3, "free": 1, "ic": "campaigns", "words": "december smoothing blast whatsapp 20% off 868 24 december template buttons tell me more book my consultation terms replies respond.io call centre emma mette keratin", "lv": []},
  {"id": "decblasts", "inDirectory": 1, "label": "Database Blasts, December", "group": "Campaigns", "sub": "2026", "min": 3, "free": 1, "ic": "campaigns", "words": "december blasts results revenue earned spent clients paid return cost salon smoothing blow-dry lapsed lost 499 gifting group report", "lv": []},
  {"id": "decsending", "inDirectory": 1, "label": "Database Blasts, December: Sending and delivery", "group": "Campaigns", "sub": "2026", "min": 3, "free": 1, "ic": "campaigns", "words": "december blasts sending delivery sender queue week calendar forecast failed did not arrive whatsapp bill cost who gets what", "lv": []},
  {"id": "decblowdry", "inDirectory": 1, "label": "Database Blasts, December: Blow-dry package", "group": "Campaigns", "sub": "2026", "min": 3, "free": 1, "ic": "campaigns", "words": "december blow-dry package 2500 unlimited blow-dries three months whatsapp yes terms results", "lv": []},
  {"id": "declapsed", "inDirectory": 1, "label": "Database Blasts, December: Lapse 999", "group": "Campaigns", "sub": "2026", "min": 3, "free": 1, "ic": "campaigns", "words": "december lapsed 999 colour part 1 tier a1 a2 whatsapp results", "lv": []},
  {"id": "dec499", "inDirectory": 1, "label": "Database Blasts, December: 499 Mix and Match", "group": "Campaigns", "sub": "2026", "min": 3, "free": 1, "ic": "campaigns", "words": "december 499 mix and match beauty package abu dhabi dubai whatsapp results", "lv": []},
  {"id": "declost", "inDirectory": 1, "label": "Database Blasts, December: Lost 999", "group": "Campaigns", "sub": "2026", "min": 3, "free": 1, "ic": "campaigns", "words": "december lost 999 colour part 2 tier b whatsapp results", "lv": []},
  {"id": "decgifting", "inDirectory": 1, "label": "Database Blasts, December: Gifting", "group": "Campaigns", "sub": "2026", "min": 3, "free": 1, "ic": "campaigns", "words": "december gifting gift ideas voucher friend referral 6 month list whatsapp results", "lv": []},
  {"id": "deccheatsheet", "inDirectory": 1, "label": "December Offers Cheat Sheet (Call Centre and Reception)", "group": "Campaigns", "sub": "2026", "min": 2, "free": 1, "ic": "campaigns", "words": "december offers cheat sheet call centre reception team quick finder blow-dry 2500 999 highlights balayage mix and match 499 gifting gift voucher ready replies how to reply links 15 24 december", "lv": []},
  {"id": "decnewsletter", "inDirectory": 1, "label": "Newsletter, December 2026", "group": "Campaigns", "sub": "2026", "min": 3, "nopulse": 1, "lazy": "dnl", "ic": "campaigns", "words": "newsletter december 2026 email onesignal stage 1 stage 2 waves bounced opened clicked unsubscribed whatsapp buttons held consent list sent", "lv": []},
  {"id": "stripedeposits", "label": "Stripe vs Phorest", "group": "Tools", "min": 3, "filtered": 1, "nopulse": 1, "lazy": "spv", "ic": "campaigns", "words": "stripe phorest deposits payments paid not checked out wrong branch reconcile reconciliation balance accounts belle finance check client deposit link"},
  {"id": "sitetraffic", "label": "Site Traffic", "group": "Tools", "min": 5, "filtered": 1, "nopulse": 1, "lazy": "st", "ic": "dashboards", "words": "site traffic visits visitors page views duration time per visit how long team clients campaign pages website analytics who uses the dashboard top pages phone computer instagram whatsapp quick leavers", "lv": []},
  {"id": "dailyreports", "label": "Daily reports", "group": "Tools", "min": 5, "filtered": 1, "nopulse": 1, "lazy": "drp", "ic": "dashboards", "words": "daily reports phorest sync cloud sync run now button staff daily financial totals sales transactions utilisation tracker rebooked ledger check held second look squares board github schedule", "lv": []},
  {"id": "targetcalc", "label": "Target Calculator", "group": "Tools", "min": 3, "free": 1, "ic": "campaigns", "words": "target calculator targets month plan low full team days worked planned days adjustment percent net take service treatment retail clients utilisation level four executives marketing mette november december october person by person by branch", "lv": []},
  {"id": "findstylist", "label": "Find a Stylist", "group": "Tools", "min": 1, "free": 1, "ic": "people", "words": "find a stylist client to staff matching match stylist who does balayage blonde colour cut extensions keratin treatment quiet chatty personality vibe checklist belle book booking recommend names to offer her", "lv": [1, 2, 4]},
  {"id": "giftsell", "label": "Sell a gift", "group": "Tools", "min": 1, "free": 1, "ic": "campaigns", "words": "sell a gift gift maker tool gift voucher blow-dry package treatment package gift a friend giftcard card christmas december 24 reference number TRG code receiver giver whatsapp front desk call centre", "lv": [1, 2, 4]},
  {"id": "gifttracker", "label": "Gift tracker", "group": "Tools", "min": 1, "free": 1, "ic": "campaigns", "words": "gift tracker gifts sold sent redeemed to send expire code TRG giver receiver voucher mix and match blow-dry package treatment gift a friend december christmas mark as sent redeemed", "lv": [1, 2, 4]},
  {"id": "waitlist", "label": "Holiday waiting list", "group": "Tools", "min": 1, "free": 1, "ic": "campaigns", "words": "holiday waiting list waitlist january bookings closed salons call centre call back requests clients phone book to call called booked no answer form gravity christmas new year", "lv": [1, 2, 4]},
  {"id": "deccheat", "label": "December cheat sheet", "group": "Tools", "min": 1, "free": 1, "ic": "campaigns", "words": "december offers cheat sheet call centre reception team cheat sheet offers december smoothing blow-dry 499 mix and match gifting lapsed 999 gift voucher what to say", "lv": [1, 2, 4]},
  {"id": "phorestprices", "label": "Phorest Service Prices", "group": "Tools", "min": 1, "free": 1, "ic": "people", "words": "phorest service prices price list services every service base price junior stylist senior style director level prices cheat sheet google sheet belle", "lv": [1, 2, 4]},
  {"id": "leagues", "label": "League standings", "group": "Tools", "min": 2, "free": 1, "ic": "people", "words": "league standings stylist league junior league beautician league ranking month to date services treatments retail rebooking pdf png leaderboard who is top", "lv": [2, 4]},
  {"id": "qrmaker", "label": "QR Code Maker", "group": "Tools", "min": 3, "free": 1, "ic": "campaigns", "words": "qr code maker qr codes barcode scan scanner link website url logo tara rose salons tararosesalon.com poster flyer print menu card download png svg", "lv": []},
  {"id": "qrscans", "label": "QR Scans", "group": "Tools", "min": 3, "filtered": 1, "nopulse": 1, "lazy": "qrs", "ic": "campaigns", "words": "qr scans scan counts short codes stylist cards how many scanned clicks test mode that was me count from go.trk-salon-os.com", "lv": []},
  {"id": "leavecal", "label": "Leave & Holiday Calendar", "group": "Tools", "sub": "HR", "min": 4, "filtered": 1, "nopulse": 1, "lazy": "lvc", "ic": "people", "words": "leave holiday calendar vacation annual leave sick leave absence absent emergency leave public holidays blocked days day offs usual days off planner planned approved waiting bayzat jumera hr department stylists assistants front desk beauticians salon coordinators accounts call centre leadership", "lv": [4]},
  {"id": "depositcheck", "label": "Deposit Checking", "group": "Tools", "min": 3, "filtered": 1, "nopulse": 1, "lazy": "dpc", "ic": "campaigns", "words": "deposit checking open deposits not deducted taken off redeemed double charge paid twice client deposit balance front desk contact details belle"},
  {"id": "glowclub", "inDirectory": 1, "label": "Glow Club Performance", "group": "Campaigns", "sub": "2025", "min": 3, "lazy": "gc", "ic": "campaigns", "words": "glow club membership silver gold platinum members renewals perks used monthly performance campaign circle", "lv": [2, 4]},
  {"id": "dealsperf", "inDirectory": 1, "label": "Active Deals Performance", "group": "Campaigns", "sub": "2026", "min": 2, "filtered": 1, "nopulse": 1, "lazy": "ad", "ic": "campaigns", "words": "active deals brochure offers packages blonding balayage brunette sunkissed 599 999 350 450 300 sold per branch performance campaign discounts promo", "lv": [2, 4]},
  {"id": "coursesperf", "inDirectory": 1, "label": "Courses Performance", "group": "Campaigns", "sub": "2026", "min": 2, "filtered": 1, "nopulse": 1, "lazy": "crf", "ic": "campaigns", "words": "courses performance prepaid course packs sessions used bought facial of choice infrared fibre clinix blowdry package massage eyebrows hollywood buy 5 and get 1 glow club membership phorest courses list client courses used of bought sold per branch campaign", "lv": [2, 4]},
  {"id": "pkkeratin", "label": "Keratin Packages Performance", "group": "Campaigns", "sub": "Packages", "inside": "pkdir", "min": 2, "filtered": 1, "nopulse": 1, "lazy": "pkkr", "ic": "campaigns", "words": "keratin packages archived frizz free smooth defrizz supreme straight straighten smoothing 1treatment keratin phorest category performance sold per branch campaign", "lv": [2, 4]},
  {"id": "pkpamper", "label": "Pamper Packages Performance 2025", "group": "Campaigns", "sub": "Packages", "inside": "pkdir", "min": 2, "filtered": 1, "nopulse": 1, "lazy": "pkpp", "ic": "campaigns", "words": "pamper packages 2025 archived polish and pamper recharge ritual gentle escape peaceful pause maintenance makeover revive rejuvenate woman retreat time-saver boss babe blowdry mindful moment facebook slides performance sold per branch campaign", "lv": [2, 4]},
  {"id": "pkdubai", "label": "Dubai Daily Deals Performance", "group": "Campaigns", "sub": "Packages", "inside": "pkdir", "min": 2, "filtered": 1, "nopulse": 1, "lazy": "pkdd", "ic": "campaigns", "words": "dubai daily deals partner app august 2026 slides tone reset blowdry bundles keratin smoothening colour packages treatment and blowdry mix and match new clients 3 visit offer al quoz motor city dubai deals performance sold per branch campaign", "lv": [2, 4]},
  {"id": "pkads499", "label": "ADS 499 Packages Performance", "group": "Campaigns", "sub": "Packages", "inside": "pkdir", "min": 2, "filtered": 1, "nopulse": 1, "lazy": "pka4", "ic": "campaigns", "words": "ads 499 packages archived aed 499 meta ads beauty skin hydrafacial blow dry hands and feet eyes lvl brow lamination gel pedi ads package phorest category performance sold per branch campaign", "lv": [2, 4]},
  {"id": "pkhaircolour", "label": "Hair Colour Packages Performance", "group": "Campaigns", "sub": "Packages", "inside": "pkdir", "min": 2, "filtered": 1, "nopulse": 1, "lazy": "pkhc", "ic": "campaigns", "words": "hair colour packages archived bleached roots global bleached hot cocoa kiss balayage 1hair color phorest category performance sold per branch campaign", "lv": [2, 4]},
  {"id": "pkschool", "label": "Back to School Offer Performance", "group": "Campaigns", "sub": "Packages", "inside": "pkdir", "min": 2, "filtered": 1, "nopulse": 1, "lazy": "pkbs", "ic": "campaigns", "words": "back to school offer package archived aed 399 august 2021 long blowdry rest and relax massage pedicure manicure phorest packages performance sold per branch campaign", "lv": [2, 4]},
  {"id": "pkdir", "label": "Campaigns Directory", "group": "Campaigns", "min": 2, "nopulse": 1, "lazy": "pkdir", "ic": "campaigns", "words": "campaigns directory table of contents all campaigns list blasts packages courses offers glow club lost client voucher keratin pamper hair colour back to school ads 499 dubai daily deals active deals discounts launched oldest sales a to z", "lv": [2, 4]},
  {"id": "discountsvouchers", "inDirectory": 1, "label": "Discounts and Vouchers", "group": "Campaigns", "sub": "2026", "min": 2, "filtered": 1, "nopulse": 1, "lazy": "dv", "ic": "campaigns", "words": "discounts vouchers phorest archived balance expired outstanding liability gift voucher promo code percent partner corporate staff discount complaint goodwill 100% off issued branch offered per salon offers affiliate schools airlines inactive", "lv": [2, 4]},
  {"id": "stylists", "lazy": "sc", "label": "Staff Cards", "group": "People", "free": 1, "ic": "access", "words": "cards photos instagram profiles", "lv": [1, 2, 4]},
  {"id": "orgchart", "lazy": "oc", "label": "Org Chart", "group": "People", "free": 1, "ic": "people", "words": "org chart structure hierarchy", "lv": [2, 4]},
  {"id": "branchperf", "label": "Branch Performance", "retired": "dailyperf", "scope": 1, "filtered": 1, "words": "branch staff table figures services retail"}
]/*END*/;
(function () {
  var by = {};
  TRS_PAGES.forEach(function (p) { by[p.id] = p; });
  window.trsPage = function (id) { return by[id] || null; };
  // The page an id really opens: a retired page opens the one it was folded into.
  window.trsLive = function (id) { var p = by[id]; return p && p.retired ? p.retired : id; };
  // Kate, 21 Oct 2026: who may open a page. Level 5 (Kate) opens all of them and Level 3 (executives and marketing) every page whose min is 3
  // or less. Level 2 (coordinators) and Level 4 (accounts) open only the pages whose lv lists them, plus any page named in their own extras.
  // Kate, 22 Oct 2026: Level 1 opens only the pages whose lv lists 1 (Staff Cards, Org Chart). With no level at all (not signed in yet) the old
  // rule stands (min), so nothing is hidden before the sign-in has answered.
  // Kate, 28 Oct 2026: the Page Access page (Team Home, Level 5) saves ticks per page and level in public.page_access; page_access_get() hands them to every
  // signed-in person, trsAccessLoad() puts them in TRS_ACCESS ({ pageId: { "2": true, "4": false } }) and they win over the defaults below. No tick saved
  // for a page and level means the default from lv/min, which is what the boxes show checked from the start. Level 5 is never changed by it.
  window.TRS_ACCESS = window.TRS_ACCESS || {};
  // Kate, 3 Nov 2026: Hide Pages & Under Construction (Team Home > Tools, Level 5). TRS_STATUS holds { pageId: { status: 'hidden' | 'construction', note } } from
  // page_status_get(); a page with no entry is live. A hidden page opens for Level 5 only (trsPageOpen), an under-construction page opens as before but is labelled
  // (page-status.js). It loads with the access ticks, so every place that already calls trsAccessLoad (the dashboard, Team Home, search) follows it.
  window.TRS_STATUS = window.TRS_STATUS || {};
  window.trsPageStatus = function (id) { var s = window.TRS_STATUS[window.trsLive(id)]; return s ? s.status : ''; };
  // Kate, 4 Nov 2026: Tools that are not dashboard pages (the menu links out to a Team Home page) can be switched on the same Hide Pages & Under Construction page.
  // Each has an id of its own for page_status, the menu row carries data-status-id, and a Team Home card names it as statusId. Today: the Complaints Pipeline.
  window.TRS_LINKS = [{ id: 'complaintspipeline', label: 'Complaints Pipeline', group: 'Tools', href: '/hub/complaint?view=board' }];
  // A hidden tool opens for Level 5 only, like a hidden page.
  window.trsToolOpen = function (id, level) { return !((!level || level < 5) && window.trsPageStatus(id) === 'hidden'); };
  // Kate, 10 Nov 2026: "tagal na tlga mag load". The two calls went one after the other (about 140 ms each on every open); they are independent, so they go out together.
  window.trsAccessLoad = async function (client) {
    var ask = function (name, set) {
      return Promise.resolve(client.rpc(name)).then(function (r) { set((!r.error && r.data && typeof r.data === 'object') ? r.data : {}); }, function () { set({}); });
    };
    await Promise.all([
      ask('page_access_get', function (v) { window.TRS_ACCESS = v; }),
      ask('page_status_get', function (v) { window.TRS_STATUS = v; })
    ]);
  };
  // The built-in rule, with no saved ticks and no extras: what the Page Access page shows as checked from the start.
  window.trsPageDefault = function (id, level) {
    var p = by[window.trsLive(id)];
    if (!p) return true;
    if (level >= 5) return true;
    if (level === 1) return !!(p.lv && p.lv.indexOf(1) >= 0);
    if (level === 3) return (p.min || 1) <= 3;
    if (p.lv) return p.lv.indexOf(level) >= 0;
    return (p.min || 1) <= level;
  };
  // Kate, 19 Nov 2026: Bahrain has its own Level 1 to 5 ticks on the Page Access page. A Bahrain-scoped sign-in (TRS_SCOPE in the dashboard, KB.access.scope in
  // Team Home) reads them under 'bh:<page>' (and 'bh:fd:<page>' for Reception & Call Centre); with none saved, a page is open when it carries scope in this
  // file and the UAE rule opens it at that level, which is what a Bahrain sign-in could open before this.
  window.trsBahScoped = function () {
    try { if (typeof TRS_SCOPE !== 'undefined' && TRS_SCOPE) return true; } catch (e) {}
    return !!(window.KB && KB.access && KB.access.scope);
  };
  window.trsPageOpen = function (id, level, extras) {
    var p = by[window.trsLive(id)];
    if (!p) return true;
    var bah = window.trsBahScoped();
    // Kate, 3 Nov 2026: a hidden page opens for Level 5 (Kate) only, whatever else says; this includes View as, which acts as the level it previews.
    if ((!level || level < 5) && window.trsPageStatus(p.id) === 'hidden') return false;
    if (!level) return (p.min || 1) <= 1 && (!bah || !!p.scope);
    if (level >= 5) return true;
    // Kate, 9 Nov 2026: a page marked "extras": 1 (Recruitment) opens from a person's own extras at any level, so Coach Emma (Level 3) gets it without the rest of Level 3.
    // Kate, 12 Nov 2026: "give specific page access to someone regardless of his/her level" (account menu, Level 5): a page in a person's own extras opens at any level below 5.
    if (extras && extras.indexOf(p.id) >= 0) return true;
    // Kate, 28 Oct 2026: staff are one level inside (1) but the Page Access page keeps separate ticks for Reception & Call Centre (shown as Level 2),
    // saved under 'fd:<page>'; TRS_STAFF_FD says this person is one of them (set at sign-in by hub.js and index.html).
    var ov = window.TRS_ACCESS && window.TRS_ACCESS[(bah ? 'bh:' : '') + (level === 1 && window.TRS_STAFF_FD ? 'fd:' : '') + p.id];
    if (ov && ov[level] !== undefined && ov[level] !== null) return !!ov[level];
    if (bah && !p.scope) return false;
    return window.trsPageDefault(p.id, level);
  };
  // The page a person lands on when none is asked for (or the one asked for is not theirs): the Pulse for executives, the
  // Daily Target Sheet for coordinators, Financial Totals for accounts, Staff Cards for the team.
  window.trsHomePage = function (level) {
    return level === 1 ? 'stylists' : level === 2 ? 'ledgerTargets' : level === 4 ? 'ledgerFinancials' : 'dashboard';
  };
  window.trsPageLabel = function (id) { var p = by[window.trsLive(id)]; return p ? p.label : id; };
  window.trsPageMin = function (id) { var p = by[id]; return (p && p.min) || 1; };
  window.trsSlugOf = function (id) { var p = by[id]; return (p && p.slug) || id; };
  // An address's ?view= back to the page id: a slug, or a retired page's old name.
  window.trsViewOfSlug = function (v) {
    for (var i = 0; i < TRS_PAGES.length; i++) if (TRS_PAGES[i].slug === v) return TRS_PAGES[i].id;
    return window.trsLive(v);
  };
  // id -> title for every page a person can star or search for (the retired one shows the title of the page it became).
  window.trsPageTitles = function () { var m = {}; TRS_PAGES.forEach(function (p) { m[p.id] = window.trsPageLabel(p.id); }); return m; };
  // Kate, 16 Nov 2026: Date created and Date modified on every dashboard, report and KB article, written like 03 May 2026. Months are spelt here, not by
  // Intl, because en-GB prints September as "Sept" in some browsers. A day ("2026-05-03", or a timestamp, read in Dubai time) in, the words out.
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  window.trsDateLabel = function (v) {
    if (!v) return '';
    var s = String(v), m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) {
      var d = new Date(s);
      if (isNaN(d.getTime())) return '';
      m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(new Date(d.getTime() + 4 * 3600000).toISOString().slice(0, 10));
    }
    return m[3] + ' ' + MON[+m[2] - 1] + ' ' + m[1];
  };
  // { created, modified } (already in words) for a dashboard page or report, or null when no dates are stored for it (js/page-dates.js, generated).
  window.trsPageDates = function (id) {
    var d = window.TRS_PAGE_DATES && window.TRS_PAGE_DATES[window.trsLive(id)];
    return d ? { created: window.trsDateLabel(d[0]), modified: window.trsDateLabel(d[1]) } : null;
  };
})();
