/* ============================================================
   TARA ROSE SALONS: Team Home, shared script (Kate, 1 Oct 2026)
   hub.js: sign-in check, header (search + account menu), theme.

   Who sees what (Kate, 1 Oct 2026): kb_access() in Supabase
   (migrations/kb_access_levels.sql) returns this person's level (1 staff, 2
   leadership, 3 executives and marketing, 4 accounts and admin, 5 owner) and the
   section keys they may open. The kb_pages policy applies the same rule in the
   database, so this file only draws what it is told. The page text is in kb_pages,
   so this file holds no content at all: the repo is public.
   Needs supabase-js and ../auth.js loaded first.
   ============================================================ */
(function () {
  var c = TRSAuth.client();
  var KB = window.KB = { client: c, role: null, name: null, email: null };

  // The sections. The keys match kb_sections in Supabase, which decides who opens what;
  // `live` is for sections that link out rather than holding pages (a section with
  // pages in kb_pages is live on its own).
  // Kate, 6 Oct 2026: grouped by what you came to do, not by department. One front door:
  // the Numbers, Targets, Campaigns, Content and People rows that point into the dashboard are
  // shortcuts (`via: 'dashboards'`), shown to whoever may open the dashboard and is at
  // `min` level or above. They hold no data; the dashboard and the database still
  // decide what each person can read.
  KB.GROUPS = ['The Tara Rose Way', 'Me', 'Learn', 'Numbers', 'Clients', 'Targets', 'Campaigns', 'Content', 'People', 'Tools', 'Admin'];
  KB.SECTIONS = [
    // Kate, 5 Oct 2026: Tara's Full Loop handover site (kb_sections min_level 3).
    // 6 Oct 2026: its own group again, at the top, Level 3 and up.
    { key: 'full-loop', dept: 'The Tara Rose Way', title: 'Service Playbooks', href: '/hub/full-loop', live: true, rule: 'var(--accent-mint)',
      blurb: 'Blonde, brunette, cut, treatments, beauty and home care, with the Low, Mid and High decoder, the Menu Builder and the Handover Tracker.' },

    { key: 'hr-forms', dept: 'Me', title: 'HR Forms & Waivers', href: '/hub/forms', live: true, rule: 'var(--accent-butter)',
      blurb: 'Leave, probation and return-to-work forms; client waivers and consultation forms.' },

    { key: 'hair-sop', dept: 'Learn', title: 'Hair SOPs', rule: 'var(--accent-lavender)',
      blurb: 'Every foundation cut, step by step, plus the backwash, the 8-Step Hair Plan, the client journey and stylist standards.' },
    { key: 'hair-induction', dept: 'Learn', title: 'Hair Induction & Onboarding', rule: 'var(--accent-butter)',
      blurb: 'The induction programme for stylists and hair assistants.' },
    { key: 'beauty-sop', dept: 'Learn', title: 'Beauty SOPs', rule: 'var(--accent-mint)',
      blurb: 'Every beauty treatment, step by step: hands and feet, facials, face and body, plus hygiene and room set-up.' },
    { key: 'beauty-induction', dept: 'Learn', title: 'Beauty Induction & Onboarding', rule: 'var(--accent-butter)',
      blurb: 'The induction programme for the beauty team.' },
    { key: 'front-desk', dept: 'Learn', title: 'Front Desk & Policies', rule: 'var(--accent-coral)',
      blurb: 'The front desk manual, booking and deposit policy, cancellations.' },
    { key: 'front-desk-induction', dept: 'Learn', title: 'Front Desk Induction & Onboarding', rule: 'var(--accent-butter)',
      blurb: 'The induction programme for reception.' },
    // Kate, 5 Oct 2026: the Call Centre Team. Level 2 and up for now; no staff list maps
    // anyone to 'Call Centre' yet, so no Level 1 sees it.
    { key: 'call-centre', dept: 'Learn', title: 'Call Centre Scripts & Policies', rule: 'var(--accent-lavender)',
      blurb: 'Call and WhatsApp scripts, booking follow-ups and lead handling.' },
    { key: 'call-centre-induction', dept: 'Learn', title: 'Call Centre Induction & Onboarding', rule: 'var(--accent-butter)',
      blurb: 'The induction programme for the call centre team.' },

    { key: 'today-targets', via: 'dashboards', min: 1, ic: 'today', dept: 'Targets', title: 'Daily Target Sheet', href: '/?view=ledgerTargets', rule: 'var(--accent-coral)',
      blurb: 'Each branch against today’s target.' },
    { key: 'today-stylist', via: 'dashboards', min: 1, ic: 'today', dept: 'Targets', title: 'Daily Stylist Target', href: '/?view=ledgerStylist', rule: 'var(--accent-coral)',
      blurb: 'Each stylist against today’s aim.' },
    { key: 'today-actuals', via: 'dashboards', min: 1, ic: 'today', dept: 'Targets', title: 'Actuals vs Targets', href: '/?view=ledgerActuals', rule: 'var(--accent-coral)',
      blurb: 'The month so far, against target.' },
    // Kate, 22 Oct 2026: the target method, for Level 3 and Level 5 only. The numbers behind both pages are served by target_calc_data() (migrations/target_calc.sql), not by the page code.
    { key: 'targets-calc', via: 'dashboards', min: 3, only: [3, 5], ic: 'today', dept: 'Tools', title: 'Plan Stylist Targets', href: '/targets/', rule: 'var(--accent-coral)',
      words: 'targets target calculator plan planner monthly month november stylist person number season seasonal normal day days bottom-up adjust break-even net take floor aim service treatment retail clients average bill joiner',
      // Kate, 30 Oct 2026 (adult-learning audit ALAD-5): rows in the Tools door are named by the job, and the old name stays in the line so it can still be found.
      blurb: 'Work out each stylist’s plan for the month from her own sales and the season. This is the Target Calculator.' },
    { key: 'targets-how', via: 'dashboards', min: 3, only: [3, 5], ic: 'today', dept: 'Targets', title: 'How a Target Is Made', href: '/targets/how/', rule: 'var(--accent-coral)',
      words: 'targets target training explain explainer why my number season number seasonal normal day busy quiet months multiplier steps quiz teach back stylist coordinators method how calculated',
      blurb: 'Step by step, so you can show any stylist why her number is her number.' },

    { key: 'dashboards', dept: 'Numbers', title: 'Business', href: '/?view=dashboard', live: true, rule: 'var(--accent-lavender)',
      blurb: 'Organisation Pulse, daily performance, comparison, over the years and financial totals.' },
    { key: 'numbers-team', via: 'dashboards', min: 1, ic: 'access', dept: 'Numbers', title: 'Team Performance', href: '/?view=team', rule: 'var(--accent-lavender)',
      blurb: 'Podium race, staff quadrant, staff dashboards, 13 week report and stylist’s benchmarks.' },
    { key: 'numbers-clients', via: 'dashboards', min: 1, ic: 'lost-clients', dept: 'Numbers', title: 'Clients', href: '/?view=clients', rule: 'var(--accent-lavender)',
      blurb: 'Top clients, client mix, last visit and Google reviews.' },
    { key: 'numbers-sales', via: 'dashboards', min: 1, ic: 'dashboards', dept: 'Numbers', title: 'Sales & Stock', href: '/?view=services', rule: 'var(--accent-lavender)',
      blurb: 'Service rankings and products.' },
    // Kate, 28 Oct 2026: Belle's Stylist - Client matching sheet, one page that links to it (kb_sections 'client-matching',
    // migrations/kb_client_matching.sql). Front Desk (Level 1), Levels 2, 3 and 5; Level 4 skips it. The sheet link lives in kb_pages, not here: this repo is public.
    // Kate, 28 Oct 2026: the 2026 price list (Hair and Beauty, from the client-ready PDFs) as Team Home pages so new staff and
    // anyone who books can search it (kb_sections 'price-list', migrations/kb_price_list.sql). Level 1 Front Desk and Call Centre ('Reception'), and Levels 2 and up; Hair and Beauty Level 1 do not see it.
    // The pages hold the prices and live in kb_pages, not in this public repo.
    { key: 'price-list', dept: 'Clients', title: 'Price List', rule: 'var(--accent-butter)',
      blurb: 'Hair prices by stylist level and hair length, treatments, extensions and every beauty service.' },
    { key: 'client-matching', dept: 'Clients', title: 'Client to Staff Matching', href: '/hub/find-stylist', live: true, rule: 'var(--accent-lavender)',
      words: 'stylist matching match client staff find who does balayage blonde colour cut extensions keratin treatment quiet chatty personality style vibe checklist tick grid belle book booking recommend',
      blurb: 'Three questions and it gives you the names to offer her. The full checklist of who does what is inside.' },
    // Kate, 28 Oct 2026: Belle's Client Marketing Opt-Out List, one page that links to it (kb_sections 'marketing-optout', migrations/kb_marketing_optout.sql).
    // Front Desk and Call Centre ('Reception') Level 1, Levels 2, 3 and 5; Level 4 skips it. The sheet link lives in kb_pages, not here: this repo is public.
    { key: 'marketing-optout', dept: 'Clients', title: 'Marketing Opt-Out List', rule: 'var(--accent-lavender)',
      blurb: 'Clients who have opted out of marketing messages. Check it before any blast or offer.' },
    // Kate, 22 Oct 2026: the client complaints have their own box, Clients ("dapat nasa clients, may sariling box"). Shortcuts to the dashboard's Client
    // Complaints and Log a Client Complaint pages (Levels 2 and up, by those pages' own entries in pages.js); the pages and the database decide who may read or log.
    { key: 'clients-complaints', via: 'dashboards', min: 2, ic: 'pg-alert', dept: 'Clients', title: 'Client Complaints', href: '/?view=complaints', rule: 'var(--accent-lavender)',
      blurb: 'Complaints by branch, year, kind and how each was resolved.' },
    { key: 'log-complaint', via: 'dashboards', min: 2, ic: 'suggestions', dept: 'Tools', title: 'Log a Client Complaint', href: '/?view=complaintlog', rule: 'var(--accent-lavender)',
      blurb: 'Write down a client complaint, follow it up and mark it resolved, so it is not left in WhatsApp.' },
    // Kate, 31 Oct 2026: the complaints that are with you, that you logged or that you are copied on. Leadership and the salon coordinators also get the Pipeline
    // board from there (the page decides who sees that tab; the database decides who may read).
    { key: 'my-complaints', via: 'dashboards', min: 2, ic: 'pg-alert', dept: 'Clients', title: 'My Complaints', href: '/hub/complaint', rule: 'var(--accent-lavender)',
      blurb: 'The complaints waiting for you, and the pipeline of every complaint by stage for leadership and coordinators.' },
    // Kate, 30 Oct 2026: the Pipeline also has its own door in Tools. Same rule as Log a Client Complaint (Levels 2 and up); the page and the database decide who is
    // leadership or a branch coordinator and tell anyone else so.
    { key: 'complaints-pipeline', statusId: 'complaintspipeline', via: 'dashboards', min: 2, ic: 'pg-alert', dept: 'Tools', title: 'Follow Up Complaints', href: '/hub/complaint?view=board', rule: 'var(--accent-lavender)',
      words: 'complaints pipeline board stage priority inbox follow up chase resolved coordinator leadership',
      blurb: 'For leadership and the salon coordinators: see where every complaint has got to, by stage and priority. Yours are in My Complaints, under Clients.' },
    // Kate, 21 Oct 2026: accounts (Level 4) no longer see the Business row, so these two are their way in (`only` = the levels that see the row).
    { key: 'numbers-financials', via: 'dashboards', only: [4], ic: 'dashboards', dept: 'Numbers', title: 'Financial Totals', href: '/?view=ledgerFinancials', rule: 'var(--accent-lavender)',
      blurb: 'Takings by branch: cash, card and other payments.' },
    { key: 'numbers-products', via: 'dashboards', only: [4], ic: 'dashboards', dept: 'Numbers', title: 'Products', href: '/?view=products', rule: 'var(--accent-lavender)',
      blurb: 'Stock orders, retail and professional product spend.' },

    // Kate, 5 Oct 2026: Tara's marketing workspace from her Full Loop handover, as she built it.
    { key: 'marketing', dept: 'Content', title: 'Marketing Workspace', href: '/hub/marketing', live: true, rule: 'var(--accent-coral)',
      blurb: 'Today’s tasks, the campaign calendar and platform checks.' },
    // Kate, 14 Oct 2026: the 2022 ROSES magazine issues, in a private Storage bucket (kb_magazines.sql), Level 2 and up.
    { key: 'magazines', dept: 'Content', title: 'ROSES Magazine', href: '/hub/magazines', live: true, rule: 'var(--accent-coral)',
      blurb: 'Our ROSES magazine, 2021 to 2023, to read or download.' },
    // Kate, 15 Dec 2026: "ndi accessible sa tools ng call centre or front desk". Gift tracker is the December gifting page (Add gift, to save a new one, is a button inside it; Sell a gift as a page of its own was removed 21 Dec 2026) (also in the dashboard under Tools > Operations > December 2026);
    // this card is its door for Level 1 Front Desk and Call Centre ('Reception') and database levels 2 and up (migrations/gift_team_home_doors.sql). The pages check the database themselves.
    { key: 'gift-tracker', dept: 'Campaigns', title: 'Gift tracker', href: '/hub/gift-tracker', live: true, rule: 'var(--accent-coral)',
      words: 'gift tracker gifting gift voucher december sent redeemed used code receiver giver',
      blurb: 'Every gift sold: sent, redeemed or still waiting. Add a new gift here.' },
    // Kate, 26 Dec 2026: the holiday waiting list and Client Book, so Team Home's search finds them for Reception and Call Centre
    // (migrations/waitlist_clientbook_team_home_doors.sql). `view` stops the automatic Tools card below from adding the waiting list twice.
    { key: 'holiday-waitlist', view: 'waitlist', dept: 'Tools', ic: 'campaigns', title: 'Holiday waiting list', href: '/hub/holiday-waitlist', live: true, rule: 'var(--accent-coral)',
      words: 'holiday waiting list waitlist january bookings closed salons call back',
      blurb: 'Who asked to book while we are closed, and who still needs a call.' },
    // Client Book holds every branch, so not for a one-branch sign-in (noScope).
    { key: 'client-book', view: 'clientbook', noScope: true, dept: 'Tools', ic: 'people', title: 'Client Book', href: '/hub/client-book', live: true, rule: 'var(--accent-lavender)',
      words: 'client book clients phone number email notes history search phorest',
      blurb: 'Look up a client: phone, email, notes and visits. View only.' },
    // Kate, 14 Dec 2026: the December offers cheat sheet for the call centre and reception, one internal page in the private bucket team-sheets (migrations/dec_cheat_sheet.sql).
    // Level 1 Front Desk and Call Centre ('Reception'), and database levels 2 and up.
    { key: 'dec-cheat-sheet', dept: 'Campaigns', title: 'December Offers Cheat Sheet', href: '/hub/dec-cheat-sheet', live: true, rule: 'var(--accent-coral)',
      words: 'december offers cheat sheet call centre reception blow-dry 999 mix and match 499 gifting gift voucher ready replies how to reply',
      blurb: 'Which offer she is answering, and what to say. For the call centre and reception, 15 to 24 December.' },
    // Kate, 3 Dec 2026: the Stylist, Junior and Beautician league pages as PDF and PNG, made by an n8n workflow into the private bucket league-files (migrations/league_files.sql).
    { key: 'leagues', dept: 'Numbers', title: 'League standings', href: '/hub/leagues', live: true, rule: 'var(--accent-lavender)',
      blurb: 'The Stylist, Junior and Beautician leagues, month to date, as a PDF or a picture.' },
    // Kate, 12 Nov 2026: the Content Calendar page (a dashboard page, ?view=contentcalendar, Level 3 and up: it shows the calendar from the Post Approvals app in a frame, so the sidebar stays).
    { key: 'content-calendar', via: 'dashboards', min: 3, ic: 'marketing', dept: 'Tools', title: 'Content Calendar', href: '/?view=contentcalendar', rule: 'var(--accent-coral)',
      blurb: 'Every post we made on a calendar, how it did, and the plan for next month.' },
    // Kate, 6 Oct 2026: named as in the dashboard sidebar (Marketing & Campaigns).
    { key: 'content-ads', via: 'dashboards', min: 3, ic: 'marketing', dept: 'Content', title: 'Google Ads', href: '/?view=googleads', rule: 'var(--accent-coral)',
      blurb: 'Spend, clicks and leads from Google Ads.' },
    // Kate, 2 Nov 2026: its own page for Meta, after Google Ads.
    { key: 'content-meta', via: 'dashboards', min: 3, ic: 'marketing', dept: 'Content', title: 'Meta Ads', href: '/?view=metaads', rule: 'var(--accent-coral)',
      blurb: 'Spend, clicks and results from Facebook and Instagram ads.' },
    // Kate, 23 Oct 2026: Google and Meta spend by month and what it comes to per new client.
    { key: 'content-spend', via: 'dashboards', min: 3, ic: 'marketing', dept: 'Content', title: 'Marketing Spend', href: '/?view=marketingspend', rule: 'var(--accent-coral)',
      blurb: 'Google and Meta spend each month, and the cost of a new client.' },
    // Kate, 23 Oct 2026: what GoHighLevel, respond.io and Phorest cost, one report each.
    { key: 'content-tools', via: 'dashboards', min: 3, ic: 'marketing', dept: 'Content', title: 'Tool Spend', href: '/?view=toolspend', rule: 'var(--accent-coral)',
      blurb: 'What GoHighLevel, respond.io and Phorest cost, one report each.' },
    { key: 'content-web', via: 'dashboards', min: 3, ic: 'dashboards', dept: 'Content', title: 'Website & Search', href: '/?view=website', rule: 'var(--accent-coral)',
      blurb: 'Website visits and how people find us on Google.' },
    // Kate, 18 Oct 2026: the blasts and the voucher's results have their own group, Campaigns, in the sidebar and here.
    { key: 'campaigns-lost', via: 'dashboards', min: 2, ic: 'lost-clients', dept: 'Campaigns', title: 'Lost Client Blasts, October 2026', href: '/?view=lostlists', rule: 'var(--accent-coral)',
      blurb: 'The WhatsApp blast to clients who have not been in for 6 months: lists, sending, replies and results.' },
    { key: 'campaigns', dept: 'Campaigns', title: 'Wellness Voucher Performance', href: '/?view=wvperf', live: true, rule: 'var(--accent-coral)',
      blurb: 'Redemptions, credit collected and the campaign target.' },
    { key: 'campaigns-glowclub', via: 'dashboards', min: 2, ic: 'campaigns', dept: 'Campaigns', title: 'Glow Club Performance', href: '/?view=glowclub', rule: 'var(--accent-coral)',
      blurb: 'The monthly membership: sign-ups, renewals, AED collected and the perks used.' },
    { key: 'campaigns-dealsperf', via: 'dashboards', min: 2, ic: 'campaigns', dept: 'Campaigns', title: 'Active Deals Performance', href: '/?view=dealsperf', rule: 'var(--accent-coral)',
      blurb: 'The deals on the active deals brochure: how many were bought at the till, by branch and offer.' },
    { key: 'campaigns-discountsvouchers', via: 'dashboards', min: 2, ic: 'campaigns', dept: 'Campaigns', title: 'Discounts and Vouchers', href: '/?view=discountsvouchers', rule: 'var(--accent-coral)',
      blurb: 'Every discount and voucher in Phorest, archived too: what is live, what has expired and the balance still on the books.' },

    { key: 'people-orgchart', via: 'dashboards', min: 1, ic: 'people', dept: 'People', title: 'Org Chart', href: '/?view=orgchart', rule: 'var(--accent-mint)',
      blurb: 'Who is who, and who reports to whom.' },
    { key: 'people-cards', via: 'dashboards', min: 1, ic: 'access', dept: 'People', title: 'Staff Cards', href: '/?view=stylists', rule: 'var(--accent-mint)',
      blurb: 'Every stylist and therapist, with photo and level.' },
    // Kate, 14 Oct 2026: one link per stylist and beautician to her card on the promo page, by branch and
    // department, for the call centre (kb_sections 'card-links', migrations/kb_card_links.sql).
    { key: 'card-links', dept: 'People', title: 'Staff Card Links', href: '/hub/card-links', live: true, rule: 'var(--accent-mint)',
      blurb: 'A link for every stylist and beautician’s card, by branch, ready to paste into WhatsApp.' },
    // Kate, 3 Oct 2026: who can sign in, for Level 3 and up (kb_sections.min_level 3), view only.
    // Kate, 29 Oct 2026: tell the team about a campaign on WhatsApp before it launches (Level 5 only,
    // kb_sections 'staff-campaign', migrations/staff_campaign_send.sql).
    { key: 'staff-campaign', dept: 'Tools', title: 'Staff Campaign Messages', href: '/hub/staff-campaign', live: true, rule: 'var(--accent-butter)',
      blurb: 'Tell the team about a campaign on WhatsApp before it launches.' },
    // Kate, 9 Nov 2026: open each draft landing page and pin comments on it (a dashboard page, ?view=landingreview; Executives & Marketing and Kate, the same people as page-comments.js).
    { key: 'landing-review', via: 'dashboards', min: 3, ic: 'marketing', dept: 'Tools', title: 'Landing Page Review', href: '/?view=landingreview', rule: 'var(--accent-butter)',
      blurb: 'Open each draft landing page, drop a comment on the exact spot, and see what has been said on every page.' },
    // Kate, 9 Nov 2026: applicant triage for Kate and Coach Emma only (a dashboard page, ?view=recruitment; Level 5 or dashboard_users.extra_pages 'recruitment'; migrations/recruitment.sql).
    { key: 'recruitment', via: 'dashboards', min: 5, ic: 'people', dept: 'Tools', title: 'Recruitment', href: '/?view=recruitment', rule: 'var(--accent-mint)',
      blurb: 'Every applicant from the recruitment and info inboxes: who is worth a look, who is waiting for an answer, and who to say no to.' },
    // Kate, 17 Nov 2026: the Leave & Holiday Calendar (key leavecal, /hub/leavecal) has no Team Home card: it is in the dashboard menu, Tools > HR (index.html).
    // The Service Calendar (key servicecal, /hub/servicecal) is open to Level 2 and up as people see the numbers (Reception & Call Centre, Leadership, Executives, Accounts, Kate), and Reception and Call Centre
    // are not on the dashboard list, so it keeps a Team Home card as their door; the dashboard menu has it too, Tools > HR. Access is the kb_sections row 'servicecal' (migrations/service_calendar.sql).
    { key: 'servicecal', dept: 'Tools', title: 'Service Calendar', href: '/hub/servicecal', live: true, rule: 'var(--accent-lavender)',
      words: 'calendar appointments schedule day week stylist time phorest services performed chair booked bookings who did what when',
      blurb: 'Every service at each salon by stylist and time, like the Phorest calendar, for any day.' },
    { key: 'access', dept: 'People', title: 'Staff Roster & Access', href: '/hub/roster', live: true, rule: 'var(--accent-mint)',
      blurb: 'Everyone who can sign in: their level, team and when they were last in.' },
    // Kate, 28 Oct 2026: which dashboard pages each level opens, as tick boxes (Level 5 only; saved in public.page_access, defaults from pages.js).
    { key: 'page-access', via: 'dashboards', only: [5], dept: 'People', title: 'Page Access', href: '/hub/pageaccess', live: true, rule: 'var(--accent-mint)',
      blurb: 'Tick the reports each level can open: Team, Leadership, Executives and Accounts.' },

    // Kate, 3 Nov 2026: hide a dashboard page from everyone but Kate, or label it Under construction (Level 5 only; saved in public.page_status, migrations/page_status.sql).
    { key: 'page-status', via: 'dashboards', only: [5], dept: 'Tools', title: 'Hide Pages & Under Construction', href: '/hub/pagestatus', live: true, rule: 'var(--accent-butter)',
      blurb: 'Switch a page off for everyone but you, or label it Under construction while you build it.' },
    // Kate, 9 Nov 2026: write a notice for the bell on every page, and switch the automatic ones on or off (Level 5 only; saved in public.site_notices, migrations/site_notices.sql).
    { key: 'notices', via: 'dashboards', only: [5], dept: 'Tools', title: 'Notices', href: '/hub/notices', live: true, rule: 'var(--accent-butter)',
      blurb: 'Write a notice for the bell on every page, pick who sees it, and switch the automatic ones on or off.' },
    // Kate, 9 Nov 2026: move pages between the sections and sub-sections of your own dashboard menu (Level 5; saved per person in public.nav_layout, migrations/nav_layout.sql).
    { key: 'menu-mover', via: 'dashboards', only: [5], dept: 'Tools', title: 'Rearrange Menu', href: '/hub/menumover', live: true, rule: 'var(--accent-lavender)',
      blurb: 'Move pages between the sections and sub-sections of the dashboard menu. Only your menu changes.' },

    { key: 'uploads', dept: 'Tools', title: 'Upload Portal', href: '/upload/', live: true, rule: 'var(--accent-mint)',
      blurb: 'The files and sheets that feed the dashboard: ledgers, Phorest reports, targets and products.' },
    // Kate, 30 Oct 2026: "separate dapat yung upload portal from payslip portal, may whatsapp na sya". Payslips is its own entry (the Payslips tab of the
    // portal, /upload/payslips), right beside Staff Payroll WhatsApp because the two go out together. A shortcut like Plan Stylist Targets: whoever may open the
    // dashboard at Level 4 (Accounts & Admin) and up, the same people as the Upload Portal; the portal itself decides what each person can change.
    // Kate, 30 Oct 2026: "i think team roster should be moved to tools". The Upload Portal's Team Roster tab (who is employed or resigned, /upload/team-roster) is its
    // own entry in Tools, Level 5 only like the tab itself; the portal no longer lists it in its left menu.
    { key: 'team-roster', via: 'dashboards', min: 5, only: [5], ic: 'access', dept: 'Tools', title: 'Team Roster', href: '/upload/team-roster', rule: 'var(--accent-mint)',
      blurb: 'Who is employed and who has resigned. It fades their card on Staff Cards.' },
    { key: 'payslips', via: 'dashboards', min: 4, dept: 'Tools', title: 'Payslips', href: '/upload/payslips', rule: 'var(--accent-mint)',
      blurb: 'Upload each month’s payslips, email them to staff, and see the WhatsApp that goes with each email.' },
    // Kate, 29 Oct 2026: payroll messages to staff on WhatsApp (Level 5 only, kb_sections 'staff-wa', migrations/staff_wa.sql).
    { key: 'staff-wa', dept: 'Tools', title: 'Staff Payroll WhatsApp', href: '/hub/staff-messages', live: true, rule: 'var(--accent-mint)',
      blurb: 'Payslip and payroll messages to the team, from the Backup WhatsApp number.' },
    // Kate, 9 Nov 2026: two Tools pages that had a sidebar row and no row here.
    { key: 'stripe-deposits', via: 'dashboards', min: 3, ic: 'campaigns', dept: 'Tools', title: 'Stripe vs Phorest', href: '/?view=stripedeposits', rule: 'var(--accent-mint)',
      blurb: 'Deposits paid on Stripe checked against Phorest: which are paid, which were not checked out, and which landed on the wrong branch.' },
    { key: 'deposit-check', via: 'dashboards', min: 3, ic: 'campaigns', dept: 'Tools', title: 'Deposit Checking', href: '/?view=depositcheck', rule: 'var(--accent-mint)',
      blurb: 'Deposits clients paid that have not been taken off a bill yet, so the front desk can check them before a client pays twice.' },
    // Kate, 17 Nov 2026: the cloud sync of the Phorest reports and its Run buttons (daily-reports.js; the owner only).
    { key: 'daily-reports', via: 'dashboards', min: 5, ic: 'dashboards', dept: 'Tools', title: 'Daily reports', href: '/?view=dailyreports', rule: 'var(--accent-mint)',
      blurb: 'The daily Phorest numbers fetched, checked and saved in the cloud five times a day, with buttons to sync now and a plain list of anything that needs a second look.' },
    { key: 'nov-blasts', via: 'dashboards', min: 3, ic: 'campaigns', dept: 'Tools', title: 'Database Blasts, November 2026', href: '/?view=novblasts', rule: 'var(--accent-butter)',
      blurb: 'How the November database blasts did: sent, delivered, replies and bookings.' },
    // Kate, 11 Dec 2026: "add to newsletter sa hub". The December newsletter page (js/newsletter-dec.js), Level 3 and up like the page itself.
    { key: 'dec-newsletter', via: 'dashboards', min: 3, ic: 'campaigns', dept: 'Tools', title: 'Newsletter, December 2026', href: '/?view=decnewsletter', rule: 'var(--accent-butter)',
      blurb: 'The December newsletter: who got it, what it looks like, and how it did.' }
  ];
  // Kate, 9 Nov 2026: "dapat automatic nalabas dito yung new pages". Any page in pages.js's Tools group that has no row above gets one here by itself,
  // named as in the sidebar, so a new Tools page shows on the Tools door the day it is added. Who sees it still follows that page's own rule (KB.opens).
  (function () {
    if (!window.TRS_PAGES) return;
    var have = {};
    KB.SECTIONS.forEach(function (x) { var m = /[?&]view=([A-Za-z0-9_-]+)/.exec(x.href || ''); if (m) have[m[1]] = 1; if (x.view) have[x.view] = 1; });
    window.TRS_PAGES.forEach(function (p) {
      if (p.group !== 'Tools' || p.retired || have[p.id]) return;
      KB.SECTIONS.push({ key: 'auto-' + p.id, via: 'dashboards', min: p.min || 1, ic: p.ic || 'dashboards', dept: 'Tools', title: p.label, href: '/?view=' + p.id,
        rule: 'var(--accent-lavender)', blurb: 'Opens the ' + p.label + ' page.' });
    });
  })();
  // A shortcut row shows when its `via` section is open to this person and they are at
  // its `min` level; every other row when kb_access() opened its own key.
  KB.opens = function (s) {
    if (s.only && s.only.indexOf(KB.level) < 0) return false;
    if (s.noScope && KB.level < 5 && KB.access && KB.access.scope) return false;
    // Kate, 18 Nov 2026: the Service Calendar showed twice on Tools (the HR row from the dashboard menu and this card under More). The card is only the door for people who are
    // not on the dashboard list (Reception and Call Centre), so anyone who gets the HR row does not get this one.
    if (s.key === 'servicecal' && KB.allowed.indexOf('dashboards') >= 0 && typeof trsPageOpen === 'function' && trsPageOpen('servicecal', KB.level, KB.extra)) return false;
    // Kate, 4 Nov 2026: a card for a tool that Hide Pages & Under Construction can switch off (statusId, pages.js trsToolOpen).
    if (s.statusId && typeof trsToolOpen === 'function' && !trsToolOpen(s.statusId, KB.level)) return false;
    // Kate, 22 Oct 2026: Level 1 opens Wellness Voucher Performance; it is its own page (KB.ready points the row at it), not a dashboard view.
    if (s.key === 'campaigns' && KB.level === 1) return KB.allowed.indexOf('campaigns') >= 0;
    // Kate, 21 Oct 2026: a row that opens a dashboard page (/?view=...) follows that page's own list in pages.js (lv, and this
    // person's extras), via or not, so Team Home offers a coordinator the Daily Target Sheet and not the Pulse.
    var pv = /[?&]view=([A-Za-z0-9_-]+)/.exec(s.href || '');
    var pageOk = !(pv && typeof trsPageOpen === 'function') || trsPageOpen(pv[1], KB.level, KB.extra);
    if (s.via) {
      if (KB.allowed.indexOf(s.via) < 0) return false;
      if (pv && typeof trsPageOpen === 'function') return pageOk;
      return KB.level >= (s.min || 1);
    }
    return KB.allowed.indexOf(s.key) >= 0 && pageOk;
  };
  KB.LEVELS = { 1: 'Team', 2: 'Leadership', 3: 'Executives & Marketing', 4: 'Accounts & Admin', 5: 'Backend' };
  // Kate, 28 Oct 2026: the level numbers people SEE moved up: 1 Stylists & Beauticians, 2 Reception & Call Centre, 3 Leadership,
  // 4 Executives & Marketing, 5 Accounts & Admin, 6 Kate. Inside the database and the code the old numbers stay (1 staff, 2 leadership,
  // 3 executives, 4 accounts, 5 Kate), so only text meant for a person goes through these two. Level 1 splits by department.
  KB.lvNo = function (n, dept) { n = +n; if (n === 1) return (dept === 'Front Desk' || dept === 'Call Centre') ? 2 : 1; return (n >= 2 && n <= 5) ? n + 1 : n; };
  KB.lvName = function (n, dept) { if (+n === 1) return (dept === 'Front Desk' || dept === 'Call Centre') ? 'Reception & Call Centre' : 'Stylists & Beauticians'; return KB.LEVELS[n] || ''; };
  // The "View as" choices, and the key they live under (this browser only).
  KB.VIEW_AS = [
    { v: '5', label: 'Level 6 · Backend (you)' },
    { v: '4', label: 'Level 5 · Accounts & Admin' },
    { v: '3', label: 'Level 4 · Executives & Marketing' },
    { v: '2', label: 'Level 3 · Leadership' },
    { v: '1|Front Desk', label: 'Level 2 · Reception, Front Desk' },
    { v: '1|Call Centre', label: 'Level 2 · Call Centre' },
    { v: '1|Hair', label: 'Level 1 · Stylists, Hair' },
    { v: '1|Beauty', label: 'Level 1 · Beauticians, Beauty' }
  ];
  KB.readViewAs = function () {
    try {
      var v = JSON.parse(localStorage.getItem('trs-viewas') || 'null');
      if (v && v.level >= 1 && v.level <= 4) return v;
    } catch (e) {}
    return null;
  };
  KB.setViewAs = function (v) {
    var parts = String(v || '5').split('|'), lv = +parts[0];
    try {
      if (lv >= 1 && lv <= 4) localStorage.setItem('trs-viewas', JSON.stringify({ level: lv, dept: parts[1] || null }));
      else localStorage.removeItem('trs-viewas');
    } catch (e) {}
    location.reload();
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  KB.esc = esc;

  // Kate, 5 Oct 2026: line icons (24px grid, drawn in the text colour on a tint of the
  // section's colour), in place of the 3D Canva illustrations, which read as AI-made.
  // A section without one keeps its initials. Moved here 6 Oct 2026 so every page can
  // show its section's icon beside the title (KB.titleIcon).
  var CAP = '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/><path d="M22 9v5"/>';
  var ICONS = KB.ICONS = {
    'my-numbers': '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    suggestions: '<path d="M6 4h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4V6a2 2 0 0 1 2-2z"/>',
    dashboards: '<path d="M4 20h16"/><path d="M7 16v-5"/><path d="M12 16V6"/><path d="M17 16v-8"/>',
    campaigns: '<path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M16.5 9a4.5 4.5 0 0 1 0 6"/><path d="M19 6.5a8 8 0 0 1 0 11"/>',
    access: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18.5 14.5a6.5 6.5 0 0 1 3 5.5"/>',
    'lost-clients': '<circle cx="10" cy="8" r="4"/><path d="M3 20a7 7 0 0 1 14 0"/><path d="M17 11h5"/>',
    'hair-sop': '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9"/><path d="M14.5 14.5 20 20"/><path d="M8.1 8.1 12 12"/>',
    'beauty-sop': '<rect x="7" y="10" width="10" height="11" rx="2"/><path d="M9 10V7h6v3"/><path d="M10.5 7V3h3v4"/>',
    'front-desk': '<path d="M3 18h18"/><path d="M5 18a7 7 0 0 1 14 0"/><path d="M12 11V8"/><path d="M10 8h4"/>',
    'call-centre': '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="13" width="4" height="6" rx="1.5"/><rect x="17" y="13" width="4" height="6" rx="1.5"/><path d="M19 19a3 3 0 0 1-3 3h-3"/>',
    marketing: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M8 3v4"/><path d="M16 3v4"/>',
    'full-loop': '<path d="M2 5h6a4 4 0 0 1 4 4v11a3 3 0 0 0-3-3H2z"/><path d="M22 5h-6a4 4 0 0 0-4 4v11a3 3 0 0 1 3-3h7z"/>',
    'hr-forms': '<path d="M9 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2"/><rect x="9" y="2.5" width="6" height="3" rx="1"/><path d="M9 12h6"/><path d="M9 16h4"/>',
    'price-list': '<path d="M20 12.5 12.5 20a2 2 0 0 1-2.8 0l-6.2-6.2a2 2 0 0 1 0-2.8L11 3.5H20z"/><circle cx="15.5" cy="8.5" r="1.3"/>',
    leagues: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4v1a3 3 0 0 0 3 3"/><path d="M16 6h4v1a3 3 0 0 1-3 3"/><path d="M12 13v4"/><path d="M8.5 20h7"/>',
    magazines: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/><path d="M10 8h5"/>',
    // Kate, 30 Oct 2026: the two WhatsApp senders had no icon (they showed the initials SC and SP): a chat bubble with lines for the campaign message,
    // a chat bubble with a sent tick for the payroll message.
    'staff-campaign': '<path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M8 9h8"/><path d="M8 12.5h5"/>',
    'staff-wa': '<path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="m8.5 10.5 2.2 2.2 4.8-4.8"/>',
    // Kate, 30 Oct 2026: a sheet with a folded corner and pay lines, for Payslips.
    payslips: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h6"/><path d="M9 17h4"/>',
    uploads: '<path d="M12 15V4"/><path d="M7.5 8.5 12 4l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
    today: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    approvals: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    people: '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>',
    // Kate, 28 Oct 2026: two people joined by a line, for Client to Staff Matching.
    'client-matching': '<circle cx="7" cy="8" r="3"/><circle cx="17" cy="8" r="3"/><path d="M10 8h4"/><path d="M2 20a5 5 0 0 1 10 0"/><path d="M12 20a5 5 0 0 1 10 0"/>',
    // Kate, 28 Oct 2026: a circle with a line through it, for the Marketing Opt-Out List.
    'marketing-optout': '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
    // Kate, 28 Oct 2026: a tick-list sheet, for Page Access (it showed the initials PA).
    'page-access': '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="m8 8.2 1.4 1.4L12 7"/><path d="M14.5 8.5H17"/><path d="m8 14.2 1.4 1.4L12 13"/><path d="M14.5 14.5H17"/>',
    // Kate, 3 Nov 2026: an eye with a line through it, for Hide Pages & Under Construction.
    'page-status': '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/><path d="M4 4l16 16"/>',
    // Kate, 9 Nov 2026: a bell, for Notices.
    notices: '<path d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9"/><path d="M10 19a2 2 0 0 0 4 0"/>',
    // Kate, 26 Nov 2026: a calendar with a clock hand, for Service Calendar (it showed the initials SC).
    servicecal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M12 13v3l2 1.5"/>',
    // Kate, 26 Nov 2026: a calendar with a tick, for the Leave & Holiday Calendar (a tool with no Team Home card, so the shortcuts on /search/ need an icon of its own).
    leavecal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="m9.5 15.5 1.8 1.8 3.4-3.6"/>',
    // Kate, 9 Nov 2026: a short list with an arrow, for Rearrange Menu.
    'menu-mover': '<path d="M4 6h9M4 12h6M4 18h9"/><path d="M18 7v10"/><path d="m15.5 14.5 2.5 2.5 2.5-2.5"/>',
    'hair-induction': CAP, 'beauty-induction': CAP, 'front-desk-induction': CAP, 'call-centre-induction': CAP,
    // Kate, 6 Oct 2026: one icon per kind of page, for the page lists inside a section
    // (KB.pageIcon picks one from the title and chapter).
    'pg-nail': '<path d="M8 21v-9a4 4 0 0 1 8 0v9"/><path d="M10 12.5a2 2 0 0 1 4 0V15h-4z"/>',
    'pg-eye': '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>',
    'pg-drop': '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    'pg-face': '<circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01"/><path d="M9 15c1.5 1.2 4.5 1.2 6 0"/>',
    'pg-wave': '<path d="M3 15c3-3 6-3 9 0s6 3 9 0"/><path d="M3 9c3-3 6-3 9 0s6 3 9 0"/>',
    'pg-comb': '<path d="M4 7h16v4H4z"/><path d="M6 11v6M9 11v6M12 11v6M15 11v6M18 11v6"/>',
    'pg-shield': '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="m9 12 2 2 4-4"/>',
    'pg-alert': '<circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16h.01"/>',
    'pg-waiver': '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    'pg-check': '<path d="M10 6h10M10 12h10M10 18h10"/><path d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/>',
    'pg-phone': '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
    'pg-card': '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/><path d="M7 15h3"/>',
    'pg-box': '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5"/><path d="M12 13v8"/>',
    'pg-clock': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    'pg-person': '<circle cx="12" cy="8" r="3.5"/><path d="M5 21a7 7 0 0 1 14 0"/>',
    'pg-badge': '<circle cx="12" cy="9" r="6"/><path d="M8.5 14 7 21l5-3 5 3-1.5-7"/>',
    'pg-flag': '<path d="M5 21V4"/><path d="M5 4h12l-2 4 2 4H5"/>'
  };
  ICONS['pg-scissors'] = ICONS['hair-sop']; ICONS['pg-cap'] = CAP; ICONS['pg-chat'] = ICONS.suggestions;
  ICONS['pg-trend'] = ICONS['my-numbers']; ICONS['pg-book'] = ICONS['full-loop']; ICONS['pg-cal'] = ICONS.marketing;
  ICONS['pg-doc'] = ICONS['hr-forms'];
  ICONS['card-links'] = ICONS['pg-card'];
  // First match on "title | chapter" wins, so the specific kinds come first. Checked
  // against all 234 pages on 6 Oct 2026: every page gets one; the section's icon is the
  // fallback for a page that matches nothing.
  var PAGE_ICONS = [
    ['waiver', /waiver|consent/], ['alert', /complain|redo|guarantee|cancel/],
    ['shield', /steril|cleaning|hygiene|maintenance|municipality/], ['cap', /theory|trade test/],
    ['flag', /mission|history|about tara|why this|success principles/], ['badge', /your role/],
    ['nail', /manicure|pedicure|nail|acrygel|\bgel\b|hands|feet|polish/], ['eye', /lash|brow|lvl|tint|threading|eye/],
    ['drop', /wax/], ['face', /facial|hydra|led therapy|microcurrent|skin/], ['wave', /massage|body|relax/],
    ['scissors', /\bcut|bob\b|layer|graduation|length|pixie|inversion/],
    ['comb', /backwash|blow-dry|blast|scalp|keratin|colour|balayage|hair treatment|smoothing|curly/],
    ['cap', /skill|development|training|level|programme|pathway|induction|onboarding|assistant/], ['check', /checklist/],
    ['phone', /call|whatsapp|enquir|message|follow.up|reminder|introducing/],
    ['cal', /booking|appointment|confirmation|waiting list|rebook/], ['clock', /opening|closing|through the day|logbook/],
    ['doc', /visa|salary|holiday|leave|staff services/],
    ['card', /payment|till|cash|invoice|bank|exchange|deposit|discount|quot|loyalty|refer/],
    ['book', /services guide|menu|welcome book|important information|reference|structure|shape|condition/],
    ['box', /stock|order|product|brands|retail|home care|water filter|asset|trolley|setup|packages/],
    ['chat', /consult|fact.find|question|plan|script|recommend|advis|agreement/],
    ['trend', /sell|sales|clientele|your brand|measuring|success|goal|revenue|on demand|knowledge/],
    ['person', /welcom|client|journey|finishing|experience/], ['badge', /standard|conduct|dress|role/]
  ];
  KB.pageIcon = function (p, sectionKey, rule) {
    var s = ((p.title || '') + ' | ' + (p.group_name || '')).toLowerCase();
    for (var i = 0; i < PAGE_ICONS.length; i++) if (PAGE_ICONS[i][1].test(s)) return KB.icon('pg-' + PAGE_ICONS[i][0], rule);
    return KB.icon(sectionKey, rule);
  };
  var ICON_RULE = { suggestions: 'var(--accent-butter)', 'my-numbers': 'var(--accent-mint)' };
  KB.icon = function (key, rule) {
    if (!ICONS[key]) return '';
    if (!rule) { var sec = KB.SECTIONS.filter(function (x) { return x.key === key; })[0]; rule = (sec && sec.rule) || ICON_RULE[key] || 'var(--accent-mint)'; }
    return '<span class="kb-ic kb-ic-line" style="--c:' + rule + '" aria-hidden="true"><svg viewBox="0 0 24 24">' + ICONS[key] + '</svg></span>';
  };
  // Kate, 6 Oct 2026: for pages whose headings someone else's app draws (Marketing,
  // Service Playbooks): every <h1> that appears gets the icon, on each redraw too.
  KB.iconTitles = function (key, rule) {
    var ic = KB.icon(key, rule);
    if (!ic) return;
    function tag() {
      document.querySelectorAll('h1').forEach(function (h) {
        if (h.firstElementChild && h.firstElementChild.classList.contains('kb-ic')) return;
        var span = document.createElement('span');
        while (h.firstChild) span.appendChild(h.firstChild);
        h.innerHTML = ic; h.appendChild(span); h.classList.add('kb-has-ic');
      });
    }
    tag();
    new MutationObserver(tag).observe(document.body, { childList: true, subtree: true });
  };
  // A page title with its section's icon in front: <h2 class="kb-page-title kb-has-ic">.
  KB.titleIcon = function (key, html, cls) {
    var ic = KB.icon(key);
    return '<h2 class="' + (cls || 'kb-page-title') + (ic ? ' kb-has-ic' : '') + '">' + ic + (ic ? '<span>' + html + '</span>' : html) + '</h2>';
  };


  // Kate, 3 Oct 2026: a <select> drawn as the dashboard's soft pill menu (spfDD in
  // index.html), so a dropdown looks the same wherever it is on the site. The select
  // stays, hidden, and keeps the value and its 'change' event; sel._ddPaint() redraws
  // the label after the value is set in code.
  KB.pillDD = function (sel) {
    var wrap = document.createElement('span');
    wrap.className = 'kb-dd';
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    var btn = document.createElement('button'), menu = document.createElement('div');
    btn.type = 'button'; btn.className = 'kb-dd-btn';
    btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', sel.getAttribute('aria-label') || '');
    menu.className = 'kb-dd-menu'; menu.setAttribute('role', 'listbox');
    wrap.appendChild(btn); wrap.appendChild(menu);
    function close() { wrap.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
    function paint() {
      var cur = sel.options[sel.selectedIndex];
      btn.innerHTML = '<span>' + esc(cur ? cur.text : '') + '</span><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 3.5 5 7l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      wrap.classList.toggle('on', !!sel.value);
      menu.innerHTML = [].map.call(sel.options, function (o) {
        var on = o.value === sel.value;
        return '<button type="button" role="option" data-v="' + esc(o.value) + '" aria-selected="' + on + '"' + (on ? ' class="on"' : '') + '>' + esc(o.text) + '</button>';
      }).join('');
    }
    menu.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      close(); btn.focus();
      if (sel.value !== b.dataset.v) { sel.value = b.dataset.v; paint(); sel.dispatchEvent(new Event('change')); }
    });
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = !wrap.classList.contains('open');
      document.querySelectorAll('.kb-dd.open').forEach(function (w) { w.classList.remove('open'); });
      wrap.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
      if (!open) return;
      // Hangs from the left edge; flips to the right edge if it would run off the screen.
      menu.style.left = ''; menu.style.right = '';
      if (menu.getBoundingClientRect().right > innerWidth - 8) { menu.style.left = 'auto'; menu.style.right = '0'; }
      (menu.querySelector('.on') || menu.firstChild).focus();
    });
    wrap.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { close(); btn.focus(); return; }
      if (!wrap.classList.contains('open') || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      e.preventDefault();
      var bs = [].slice.call(menu.children), i = bs.indexOf(document.activeElement);
      bs[e.key === 'ArrowDown' ? Math.min(i + 1, bs.length - 1) : Math.max(i - 1, 0)].focus();
    });
    document.addEventListener('click', function (e) { if (!wrap.contains(e.target)) close(); });
    sel._ddPaint = paint;
    paint();
    return wrap;
  };

  // ── List / Grid layout (Kate, 9 Nov 2026): the toggle Google Drive has, on the front door's pages (Team Home, Knowledge Base, Tools).
  // One choice for all of them, kept in this browser (trs-hub-view); until she picks, a door's rows are a list and Team Home's squares a grid.
  // Keys as in Drive: V flips between the two; Alt+V, then L is list and Alt+V, then G is grid. Not while typing in a box.
  // The page draws KB.view.html() where it wants the button and calls KB.view.init(default) before its first paint; CSS does the rest
  // from body[data-kb-view] (hub.css).
  KB.view = (function () {
    var KEY = 'trs-hub-view', def = 'grid', armed = 0, wired = false;
    function get() {
      var v = null;
      try { v = localStorage.getItem(KEY); } catch (e) {}
      return v === 'list' || v === 'grid' ? v : def;
    }
    function set(v, save) {
      document.body.setAttribute('data-kb-view', v);
      if (save) { try { localStorage.setItem(KEY, v); } catch (e) {} }
      [].forEach.call(document.querySelectorAll('.kb-vt button[data-v]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === v)); });
    }
    var CHECK = '<svg class="kb-vt-ck" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
    var LIST = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/></svg>';
    var GRID = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/></svg>';
    function html() {
      var v = get();
      return '<span class="kb-vt" role="group" aria-label="Layout">' +
        '<button type="button" data-v="list" aria-pressed="' + (v === 'list') + '" aria-label="List layout" title="List layout (V, or Alt+V then L)">' + CHECK + LIST + '</button>' +
        '<button type="button" data-v="grid" aria-pressed="' + (v === 'grid') + '" aria-label="Grid layout" title="Grid layout (V, or Alt+V then G)">' + CHECK + GRID + '</button></span>';
    }
    function init(d) {
      def = d === 'list' ? 'list' : 'grid';
      set(get(), false);
      if (wired) return;
      wired = true;
      document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('.kb-vt button[data-v]');
        if (b) set(b.dataset.v, true);
      });
      document.addEventListener('keydown', function (e) {
        if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey) return;
        var t = e.target, tag = t && t.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
        if (e.altKey && e.code === 'KeyV') { e.preventDefault(); armed = Date.now(); return; }   // e.code: Option+V on a Mac types another letter
        if (armed && Date.now() - armed < 2000) {
          var k = (e.key || '').toLowerCase();
          if (k === 'alt' || k === 'shift') return;           // still releasing Alt
          armed = 0;
          if (k === 'l' || k === 'g') { e.preventDefault(); set(k === 'l' ? 'list' : 'grid', true); }
          return;
        }
        if (!e.altKey && !e.shiftKey && (e.key || '').toLowerCase() === 'v') set(get() === 'list' ? 'grid' : 'list', true);
      });
    }
    return { get: get, set: set, html: html, init: init };
  })();

  // ── Theme: the dashboard's own setting (trs-theme), so the two always match.
  function theme() {
    var t = document.documentElement.getAttribute('data-theme');
    if (t) return t;
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  // Kate, 23 Oct 2026: the light/dark shortcut sits beside the account button, one tap, not two taps into the menu. It shows what a tap will switch to.
  var THEME_ICON = {
    dark: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    light: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'
  };
  function paintThemeQuick() {
    var q = document.getElementById('kbThemeQuick'); if (!q) return;
    var now = theme(), to = now === 'dark' ? 'light' : 'dark';
    q.innerHTML = THEME_ICON[now];   // sun while it is dark (tap for light), moon while it is light (tap for dark)
    q.setAttribute('aria-label', 'Switch to ' + to + ' mode'); q.title = 'Switch to ' + to + ' mode';
  }
  KB.toggleTheme = function () {
    var next = theme() === 'dark' ? 'light' : 'dark';
    (window.trsThemeSwap || function (f) { f(); })(function () { document.documentElement.setAttribute('data-theme', next); });
    try { localStorage.setItem('trs-theme', next); } catch (e) {}
    var b = document.getElementById('kbThemeBtn');
    if (b) b.textContent = next === 'dark' ? 'Light mode' : 'Dark mode';
    paintThemeQuick();
  };

  // ── Sign-in check. No session, or not on either list: the dashboard's sign-in
  // card, which sends people back here afterwards (?next=).
  KB.ready = (async function () {
    var back = '/?next=' + encodeURIComponent(location.pathname + location.search);
    var s = (await c.auth.getSession()).data.session;
    if (!s) { location.replace(back); return new Promise(function () {}); }
    var r = await c.rpc('kb_access');
    if (r.error || !r.data) { location.replace(back); return new Promise(function () {}); }
    KB.access = r.data;
    // who is on the site now (29 Oct 2026): the green dot in the complaint pickers; every Team Home page loads it from here
    try { var ps = document.createElement('script'); ps.src = '/js/site-presence.js?v=b7e5ccac'; document.head.appendChild(ps); } catch (e) { /* the dots just stay grey */ }
    KB.level = r.data.level;
    KB.allowed = r.data.sections || [];
    KB.myLink = r.data.my_link || null;
    KB.isStaff = KB.level === 1;
    // Kate, 2 Oct 2026: "View as". Level 5 can preview Team Home (and the dashboard
    // sidebar, which reads the same key) as another level. kb_access_as() answers
    // for Level 5 only; this changes what is drawn, never what Kate can open.
    KB.realLevel = KB.level;
    KB.viewAs = null;
    if (KB.realLevel === 5) {
      var va = KB.readViewAs();
      if (va) {
        var p = await c.rpc('kb_access_as', { p_level: va.level, p_dept: va.dept || null });
        if (!p.error && p.data) {
          KB.viewAs = va;
          KB.level = p.data.level;
          KB.allowed = p.data.sections || [];
          KB.isStaff = KB.level === 1;
          KB.myLink = p.data.my_link || null;   // Level 1 Hair: Kate Siryk's, as the sample stylist
          KB.access = Object.assign({}, KB.access, { dept: p.data.dept, scope: null });
        }
      }
    }
    // Kate, 21 Oct 2026: pages opened for one person alone (dashboard_users.extra_pages); only Level 2 and 4 can have any.
    KB.extra = [];
    if (KB.viewAs) KB.extra = KB.viewAs.extra || [];
    else if (KB.level >= 2 && KB.level <= 4) {   // Kate, 12 Nov 2026: any dashboard level, not just 2 and 4 (account menu, page access for one person)
      var dm = await c.rpc('dashboard_me');
      KB.extra = (!dm.error && dm.data && dm.data[0] && dm.data[0].extra_pages) || [];
    }
    // Kate, 28 Oct 2026: Reception & Call Centre (shown as Level 2) have their own ticks on the Page Access page (pages.js trsPageOpen).
    window.TRS_STAFF_FD = KB.level === 1 && !!KB.access && (KB.access.dept === 'Front Desk' || KB.access.dept === 'Call Centre');
    // Kate, 28 Oct 2026: the ticks saved on the Page Access page, so every row below follows them (pages.js trsAccessLoad).
    if (typeof trsAccessLoad === 'function') await trsAccessLoad(c);
    // Kate, 5 Oct 2026: a Level 1 preview also hides the leadership-only pages inside an
    // open section (audience 'manager', like the trade test). The database already hides
    // them from real staff, but Kate is Level 5, so without this the preview showed them.
    KB.hidden = [];
    if (KB.viewAs && KB.level < 2) {
      var m = await c.from('kb_pages').select('slug').eq('audience', 'manager');
      KB.hidden = (m.data || []).map(function (x) { return x.slug; });
    }
    KB.shows = function (slug) { return KB.hidden.indexOf(slug) < 0; };
    // Level 1 is not on the dashboard, so its Wellness Voucher Performance row goes to the report's own page, which needs no sign-in (totals only).
    if (KB.level === 1) KB.SECTIONS.forEach(function (x) { if (x.key === 'campaigns') x.href = '/wellness-voucher-approvals/performance/'; });
    KB.email = s.user && s.user.email;
    var n = await c.rpc('kb_me');
    KB.name = (!n.error && n.data) || '';
    drawHeader();
    // Kate, 22 Oct 2026: a page with no Team Home header (the search page, Marketing) says who is being viewed too. The pill is fixed to the
    // screen, so it can go on the body; a page that does not load hub.css (Service Playbooks) would show it unstyled, so it gets none.
    if (KB.viewAs && !document.querySelector('.kb-viewas-bar') && document.querySelector('link[href*="hub.css"]')) {
      var vb = document.createElement('div');
      vb.className = 'kb-viewas-bar';
      vb.innerHTML = '<span>Viewing as <b>Level ' + KB.lvNo(KB.level, KB.viewAs.dept) + ' · ' + esc(KB.lvName(KB.level, KB.viewAs.dept)) +
        (KB.viewAs.dept ? ', ' + esc(KB.viewAs.dept) : '') + '</b></span><button type="button">Back to my view</button>';
      vb.querySelector('button').onclick = function () { KB.setViewAs('5'); };
      document.body.appendChild(vb);
    }
    document.body.classList.remove('kb-wait');
    return KB;
  })();

  // Favourites (Kate, 1 Oct 2026): one row per star in kb_favourites. A section card is
  // its key ('beauty-sop'); a single page inside a section is 'p:' + its slug, so every
  // page can be starred too and all of them show at the top of Team Home.
  KB.favs = null;
  KB.loadFavs = async function () {
    if (KB.favs) return KB.favs;
    KB.favs = {};
    var f = await c.from('kb_favourites').select('section');
    (f.data || []).forEach(function (x) { KB.favs[x.section] = true; });
    return KB.favs;
  };
  // Flips the star straight away, saves, and puts it back if the save fails.
  KB.toggleFav = async function (k, repaint) {
    var was = !!KB.favs[k];
    if (was) delete KB.favs[k]; else KB.favs[k] = true;
    repaint();
    var res = was ? await c.from('kb_favourites').delete().eq('section', k)
                  : await c.from('kb_favourites').insert({ section: k });
    if (res.error) { if (was) KB.favs[k] = true; else delete KB.favs[k]; repaint(); }
  };
  KB.starBtn = function (k, title) {
    var on = !!(KB.favs && KB.favs[k]);
    return '<button type="button" class="kb-star' + (on ? ' on' : '') + '" data-k="' + esc(k) + '" aria-pressed="' + on + '"' +
      ' aria-label="' + (on ? 'Remove ' : 'Add ') + esc(title) + (on ? ' from' : ' to') + ' favourites" title="' + (on ? 'In your favourites' : 'Add to favourites') + '">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z"/></svg></button>';
  };

  // Kate, 12 Nov 2026: Level 6's shortcuts (this page's status, Rearrange menu, page access for a person) in the account menu of every page that draws it. The script, its
  // stylesheet and the page list load only for her (the page list too when the page does not have it), so nobody else downloads them.
  KB.loadAcct = function () {
    if (KB._acct) return KB._acct;
    var needPages = typeof TRS_PAGES === 'undefined';
    function js(src) { return new Promise(function (ok) { var sc = document.createElement('script'); sc.src = src; sc.onload = ok; sc.onerror = ok; document.head.appendChild(sc); }); }
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/css/account-menu.css?v=47fdee74'; document.head.appendChild(css);
    KB._acct = (needPages ? js('/js/pages.js?v=2ed15654') : Promise.resolve())
      .then(function () { return js('/js/account-menu.js?v=701fb982'); })
      .then(function () { if (needPages && typeof trsAccessLoad === 'function') return trsAccessLoad(c); });
    return KB._acct;
  };

  KB.signOut = async function () {
    await c.auth.signOut();
    try { localStorage.removeItem('trsRole'); } catch (e) {}
    location.replace('/');
  };

  // Kate, 29 Oct 2026: the big title is the way back to Team Home, underlined on hover, so no page
  // needs a second small "Team Home" link under it. On Team Home itself it is just the title.
  function titleHtml(t) {
    if (t !== 'Team Home' || /^\/hub\/?(index\.html)?$/.test(location.pathname)) return esc(t);
    return '<a href="/hub/">' + esc(t) + '</a>';
  }

  // ── Header: brand, title, search, account.
  function drawHeader() {
    var h = document.getElementById('kbHead');
    if (!h) return;
    var first = (KB.name || '').split(/[\s(]/)[0];
    var initials = (KB.name || KB.email || '?').split(/\s+/).map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase();
    h.innerHTML =
      '<a class="kb-brand" href="/hub/" aria-label="Team Home">' +
        '<img class="kb-logo-light" src="/assets/mast-ink.png" alt="Tara Rose">' +
        '<img class="kb-logo-dark" src="/assets/mast-paper.png" alt="Tara Rose">' +
        '<span>Salons</span></a>' +
      '<div class="kb-titles"><span class="kb-eyebrow">' + esc(h.dataset.eyebrow || 'Knowledge Base') + '</span><div class="kb-titlerow"><h1>' + titleHtml(h.dataset.title || 'Team Home') + '</h1>' +
        // Kate, 8 Oct 2026: the second front door, the plain search page. On the title's line on a
        // desktop (the right side has no room), under it on a phone.
        '<a class="kb-searchpage" href="/search/">Search page &rarr;</a></div></div>' +
      '<div class="kb-head-r"><div class="kb-search-wrap"><div class="kb-search">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' +
        '<input type="search" id="kbSearch" placeholder="Find a treatment, policy or how-to" autocomplete="off" aria-label="Find a treatment, policy or how-to"></div>' +
        '<div class="kb-results" id="kbResults" role="listbox"></div></div>' +
      '<div class="kb-account">' +
        '<button type="button" class="kb-themequick" id="kbThemeQuick"></button>' +
        '<button class="kb-account-btn" id="kbAccountBtn" aria-haspopup="true" aria-expanded="false">' +
          '<span class="kb-avatar">' + esc(initials) + '</span><span class="kb-name">' + esc(first || 'Account') + '</span>' +
          '<svg class="kb-caret" width="10" height="7" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        '</button>' +
        '<div class="kb-menu hide" id="kbMenu">' +
          '<div class="kb-menu-who"><b>' + esc(KB.name || 'Signed in') + '</b><span>' + esc(KB.email || '') + '</span>' +
            // Kate, 2 Oct 2026: the level line is Level 5's alone; nobody else sees a level.
            (KB.realLevel === 5 ? '<em class="kb-menu-lvl">Level ' + KB.lvNo(5) + ' · ' + esc(KB.LEVELS[5]) + '</em>' : '') + '</div>' +
          // Kate, 2 Oct 2026: our own list, not the browser's select box (it looked out of place).
          (KB.realLevel === 5 ? (function () {
            var cur = KB.viewAs ? KB.viewAs.level + (KB.viewAs.dept ? '|' + KB.viewAs.dept : '') : '5';
            var curLabel = (KB.VIEW_AS.find(function (o) { return o.v === cur; }) || KB.VIEW_AS[0]).label;
            return '<div class="kb-menu-viewas"><button type="button" class="kb-va-toggle" id="kbViewAsBtn" aria-expanded="false" aria-controls="kbViewAsList">' +
              '<span class="kb-va-k">View as</span><span class="kb-va-cur">' + esc(curLabel.replace(' (you)', '')) + '</span>' +
              '<svg width="10" height="7" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
              '<div class="kb-va-list hide" id="kbViewAsList" role="listbox" aria-label="View as">' +
              KB.VIEW_AS.map(function (o) {
                return '<button type="button" role="option" data-v="' + esc(o.v) + '" aria-selected="' + (o.v === cur) + '"' +
                  (o.v === cur ? ' class="on"' : '') + '>' + esc(o.label) + '</button>';
              }).join('') + '</div></div>';
          })() : '') +
          (KB.realLevel === 5 ? '<div id="kbMenuX"></div>' : '') +
          // Kate, 22 Oct 2026: the Reports Hub, one box per report, for everyone who is signed in.
          '<a href="/reports/">Reports</a>' +
          (KB.allowed.indexOf('dashboards') >= 0 ? '<a href="/dashboard/">Open the dashboard</a>' : '') +
          (KB.myLink ? '<a href="' + esc(KB.myLink) + '">My numbers &amp; payslip</a>' : '') +

          '<button id="kbThemeBtn" type="button">' + (theme() === 'dark' ? 'Light mode' : 'Dark mode') + '</button>' +
          '<button id="kbSignOut" type="button">Sign out</button>' +
        '</div></div></div>';

    var btn = document.getElementById('kbAccountBtn'), menu = document.getElementById('kbMenu');
    btn.onclick = function (e) {
      e.stopPropagation();
      var open = menu.classList.toggle('hide') === false;
      btn.setAttribute('aria-expanded', open);
    };
    document.addEventListener('click', function (e) {
      if (!menu.contains(e.target)) { menu.classList.add('hide'); btn.setAttribute('aria-expanded', 'false'); }
    });
    var vaBtn = document.getElementById('kbViewAsBtn'), vaList = document.getElementById('kbViewAsList');
    if (vaBtn) {
      vaBtn.onclick = function () {
        var open = vaList.classList.toggle('hide') === false;
        vaBtn.setAttribute('aria-expanded', open);
      };
      vaList.onclick = function (e) {
        var b = e.target.closest('button[data-v]');
        if (b && !b.classList.contains('on')) KB.setViewAs(b.dataset.v);
      };
    }
    if (KB.realLevel === 5) {
      KB.loadAcct().then(function () {
        var x = document.getElementById('kbMenuX');
        if (x && window.trsAcctExtras) trsAcctExtras.mount(x, { sb: c, close: function () { menu.classList.add('hide'); btn.setAttribute('aria-expanded', 'false'); } });
      });
    }
    if (KB.viewAs) {
      var bar = document.createElement('div');
      bar.className = 'kb-viewas-bar';
      bar.innerHTML = '<span>Viewing as <b>Level ' + KB.lvNo(KB.level, KB.viewAs.dept) + ' · ' + esc(KB.lvName(KB.level, KB.viewAs.dept)) +
        (KB.viewAs.dept ? ', ' + esc(KB.viewAs.dept) : '') + '</b></span><button type="button">Back to my view</button>';
      bar.querySelector('button').onclick = function () { KB.setViewAs('5'); };
      h.insertAdjacentElement('afterend', bar);
    }
    document.getElementById('kbThemeBtn').onclick = KB.toggleTheme;
    document.getElementById('kbThemeQuick').onclick = KB.toggleTheme;
    paintThemeQuick();
    document.getElementById('kbSignOut').onclick = KB.signOut;
    // Kate, 23 Oct 2026: pages pin their own bars under this header (top: var(--kbh)). It was measured once, before the header was drawn, so a bar could sit a few pixels low and
    // let the page show through. Now the exact height, kept current when the header changes size (fonts, a phone turning, the search opening).
    var setKbh = function () { document.documentElement.style.setProperty('--kbh', h.getBoundingClientRect().height + 'px'); };
    setKbh();
    if (window.ResizeObserver) new ResizeObserver(setKbh).observe(h);
    wireSearch();
  }

  // ── Search: kb_search() runs as the signed-in person, so it only ever returns
  // pages they are allowed to read.
  function highlight(text, q) {
    var out = esc(text);
    q.trim().split(/\s+/).filter(function (w) { return w.length > 1; }).forEach(function (w) {
      out = out.replace(new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>');
    });
    return out;
  }
  function wireSearch() {
    var input = document.getElementById('kbSearch'), box = document.getElementById('kbResults');
    // Voice, 18 Oct 2026: the shared mic (voice-mic.js), loaded once, added to this bar.
    if (window.TRSMic) TRSMic.add(input);
    else { var vm = document.createElement('script'); vm.src = '/js/voice-mic.js?v=62fac83a'; vm.onload = function () { if (window.TRSMic) TRSMic.add(input); }; document.head.appendChild(vm); }
    var timer = null, items = [], active = -1, seq = 0, fixedFrom = '', shownQ = '';
    // Spelling and title weight (audit 18 Oct 2026, P7-06). kb_search matches the letters typed, so "complants", "balyage" and "depsoit" found
    // nothing, and a page whose body mentions the words could outrank four pages titled with them. Both are answered here, with no change to
    // the database function: when a search finds nothing, each word that is in no page title is read as the nearest title word within one
    // slip (two for a long word, a swapped pair counts as one) and the search runs again, saying so; and the results are re-ordered so the
    // pages with the most of the words IN THE TITLE come first, the database's own order kept inside each group.
    var vocab = null;
    async function loadVocab() {
      if (vocab) return vocab;
      var set = {};
      try {
        var v = await c.from('kb_pages').select('title');
        (v.data || []).forEach(function (p) { String(p.title || '').toLowerCase().split(/[^a-z0-9]+/).forEach(function (w) { if (w.length >= 4) set[w] = 1; }); });
      } catch (e) { /* no vocabulary: the search simply is not corrected */ }
      vocab = Object.keys(set);
      return vocab;
    }
    function dist(a, b) {   // edit distance with a swapped pair counted as one slip
      var m = a.length, n = b.length, d = [], i, j;
      for (i = 0; i <= m; i++) { d[i] = [i]; }
      for (j = 1; j <= n; j++) d[0][j] = j;
      for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) {
        var cost = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
      return d[m][n];
    }
    async function spell(q) {
      var voc = await loadVocab(), changed = false;
      var out = q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(function (w) {
        if (w.length < 4 || voc.indexOf(w) >= 0) return w;
        var best = null, bd = 9, max = w.length >= 7 ? 2 : 1;
        voc.forEach(function (t) { if (Math.abs(t.length - w.length) > max) return; var x = dist(w, t); if (x <= max && x < bd) { bd = x; best = t; } });
        if (best) { changed = true; return best; }
        return w;
      });
      return changed ? out.join(' ') : '';
    }
    function byTitle(list, q) {
      var ws = q.toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 3; });
      if (!ws.length) return list;
      var score = function (it) { var t = String(it.title || '').toLowerCase(); return ws.filter(function (w) { return t.indexOf(w) >= 0; }).length; };
      return list.map(function (it, i) { return { it: it, i: i, s: score(it) }; })
        .sort(function (a, b) { return (b.s - a.s) || (a.i - b.i); }).map(function (x) { return x.it; });
    }
    // Kate, 13 Nov 2026: this bar now answers like the Search page's. Team Home's own cards (Beauty SOPs, Price List, Hair SOPs...) come first,
    // by the Search page's rule (every typed word starts a word of the card's name, blurb or keywords), then the pages from kb_search. Before this
    // only pages were searched, so typing "beauty sop" never offered the Beauty SOPs card itself.
    function words(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-z0-9%]+/g) || []; }
    function cardHits(raw) {
      var q = words(raw).filter(function (w) { return w.length >= 2; });
      if (!q.length) return [];
      var out = [];
      KB.SECTIONS.filter(KB.opens).forEach(function (s) {
        var tw = words(s.title), bw = words((s.blurb || '') + ' ' + (s.words || ''));
        var inTitle = q.every(function (t) { return tw.some(function (w) { return w.indexOf(t) === 0; }); });
        var inAll = q.every(function (t) { return tw.concat(bw).some(function (w) { return w.indexOf(t) === 0; }); });
        var sc = inTitle ? (tw.join(' ').indexOf(q.join(' ')) === 0 ? 3 : 2) : (inAll ? 1 : 0);
        if (sc) out.push({ card: true, s: sc, title: s.title, group_name: s.dept, snippet: s.blurb || '', href: s.href || '/hub/kb.html?s=' + s.key });
      });
      return out.sort(function (a, b) { return b.s - a.s; }).slice(0, 4);
    }
    function hrefOf(it) { return it.card ? it.href : '/hub/kb.html?p=' + encodeURIComponent(it.slug); }
    function close() { box.classList.remove('open'); box.innerHTML = ''; active = -1; }
    function paint(q) {
      if (!items.length) { box.innerHTML = '<div class="kb-empty">Nothing matches “' + esc(q) + '”.</div>'; box.classList.add('open'); return; }
      box.innerHTML = (fixedFrom ? '<div class="kb-empty" style="padding:8px 14px">Showing results for “' + esc(q) + '” (you typed “' + esc(fixedFrom) + '”).</div>' : '') + items.map(function (it, i) {
        return '<a class="kb-result' + (i === active ? ' active' : '') + '" role="option" href="' + esc(hrefOf(it)) + '">' +
          '<div class="kb-result-group">' + esc(it.group_name || '') + '</div>' +
          '<div class="kb-result-title">' + highlight(it.title, q) + '</div>' +
          (it.snippet ? '<div class="kb-result-snip">' + (it.card ? '' : '…') + highlight(it.snippet, q) + (it.card ? '' : '…') + '</div>' : '') + '</a>';
      }).join('');
      box.classList.add('open');
    }
    input.addEventListener('input', function () {
      clearTimeout(timer);
      var q = input.value.trim();
      if (q.length < 2) { close(); return; }
      // the cards answer at once, the pages a moment later
      var early = cardHits(q);
      if (early.length) { items = early; fixedFrom = ''; active = -1; shownQ = q; paint(q); }
      timer = setTimeout(async function () {
        var mine = ++seq;
        var r = await c.rpc('kb_search', { q: q });
        if (mine !== seq) return;            // a newer search has gone out
        items = r.error ? [] : (r.data || []);
        var shown = q;
        fixedFrom = '';
        if (!items.length && !r.error && q.length >= 4) {
          var alt = await spell(q);
          if (mine !== seq) return;
          if (alt && alt !== q.toLowerCase()) {
            var r2 = await c.rpc('kb_search', { q: alt });
            if (mine !== seq) return;
            if (!r2.error && (r2.data || []).length) { items = r2.data; shown = alt; fixedFrom = q; }
          }
        }
        items = byTitle(items, shown);
        if (KB.viewAs) items = items.filter(function (it) { return KB.allowed.indexOf(it.section) >= 0 && KB.shows(it.slug); });
        items = cardHits(shown).concat(items);
        active = -1; shownQ = shown; paint(shown);
      }, 220);
    });
    input.addEventListener('keydown', function (e) {
      if (!box.classList.contains('open')) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, items.length - 1); paint(shownQ || input.value.trim()); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); paint(shownQ || input.value.trim()); }
      else if (e.key === 'Enter' && items[Math.max(active, 0)]) { e.preventDefault(); location.href = hrefOf(items[Math.max(active, 0)]); }
      else if (e.key === 'Escape') { close(); input.blur(); }
    });
    document.addEventListener('click', function (e) { if (!box.contains(e.target) && e.target !== input) close(); });
    // Kate, 8 Oct 2026: /search/, the plain search page, hands a staff member's question
    // over as /hub/?q=..., so the bar opens with it already searched.
    var pre = '';
    try { pre = (new URLSearchParams(location.search).get('q') || '').trim().slice(0, 200); } catch (e) {}
    if (pre) {
      input.value = pre;
      input.dispatchEvent(new Event('input'));
      try { var u = new URL(location.href); u.searchParams.delete('q'); history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (e) {}
    }
  }
})();

// Kate, 15 Oct 2026: the dashboard's round TOP button on every Team Home page. Shows once
// you are a screen down, bottom right, and scrolls smoothly to the top. Its own style is
// injected here so it works on every page that loads this file, with or without hub.css.
(function () {
  if (window.top !== window.self) return;   // not inside a frame
  try {
    var st = document.createElement('style');
    st.textContent =
      '.kb-top{position:fixed;right:22px;bottom:22px;z-index:95;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;' +
      'width:58px;height:58px;border-radius:50%;border:1px solid var(--border);background:var(--surface);color:var(--muted);' +
      'font:inherit;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.18);opacity:0;pointer-events:none;transform:translateY(10px);' +
      'transition:opacity 220ms ease,transform 220ms ease,color 150ms,border-color 150ms}' +
      '.kb-top.on{opacity:1;pointer-events:auto;transform:none}' +
      '.kb-top-k{font-size:10.5px;font-weight:700;letter-spacing:.16em;margin-right:-.16em;line-height:1}' +
      '.kb-top-a{font-size:19px;line-height:1}' +
      '@media(hover:hover){.kb-top:hover{color:var(--text);border-color:var(--text)}}' +
      '@media(max-width:720px){.kb-top{right:14px;bottom:14px;width:52px;height:52px}}' +
      '@media print{.kb-top{display:none!important}}';
    document.head.appendChild(st);
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'kb-top'; b.setAttribute('aria-label', 'Back to top');
    b.innerHTML = '<span class="kb-top-k">TOP</span><span class="kb-top-a" aria-hidden="true">↑</span>';
    b.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
    document.body.appendChild(b);
    var show = function () { b.classList.toggle('on', window.scrollY > window.innerHeight * 0.9); };
    window.addEventListener('scroll', show, { passive: true });
    show();
  } catch (e) {}
})();
