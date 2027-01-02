/* ============================================================
   TARA ROSE LADIES SALON — sales-transactions-pdf.js
   Phorest "Sales Transactions" report -> one row per (branch,
   date, staff) in the staff_financial_totals table. The per-staff
   treasury view Financial Totals can't give (that report has a
   Staff *filter*, not a breakdown) — see
   "phorest data export/sales transactions/README.md" and its
   Python twin parse_staff_financial_totals.py, which this mirrors
   line for line except where noted.

   Load this AFTER financial-totals-pdf.js — reuses its ftRowText
   text-join helper (generic, no report-specific assumptions) but
   NOT ftExtractRows: that one assumes a normal-axis content stream,
   which Financial Totals has and this report does not (see
   STX_ROW_TOL's note below). Also reuses, from phorest-staff.js,
   spGuardBranchMismatch, spGuardReportKind, spToISODate,
   spRecordClosedDay, spLoadClosedDays, spGetBackfillDays,
   spRenderBackfillStrips, spIsoDate, spRenderTodayStrip,
   spProgBeginBatch/EndBatch. Also reuses sb, BRANCHES, BRANCH_KEYS
   from upload.js.

   COLUMN-BY-POSITION, NOT COLUMN-BY-COUNT: the Python parser skips
   the Id/Time/AM-PM block by slicing off a fixed number of tokens
   (tokens[4:]), which assumes pdfplumber's word-splitter always
   hands back exactly 3 tokens for that block. pdf.js's text items
   don't reliably line up with pdfplumber's whitespace-split words,
   so here every token is classified by its own x-position against
   the report's column boundaries instead — robust to a library
   merging "01/09/2025 08:15 AM" into one item or three, as long as
   it doesn't merge across a column boundary (which would fuse two
   different cells, and no report seen so far does that).
   ============================================================ */

const STX_TABLE = 'staff_financial_totals';
// One row per sale LINE (client, item, staff, amounts) rather than per
// staff-day — Kate, 10 Sep 2026: "bakit walang client names" / "wala rin
// yung services". Pushed alongside STX_TABLE from the same parse, not
// instead of it: Financial/Progress reconciliation reads the staff-day
// summary, a client/service Browse reads this.
const STX_LINES_TABLE = 'sales_transaction_lines';

// Column left edges, in PDF points — read off the header row by pdfplumber,
// which always reports true visual x0 regardless of the page's own /Rotate.
const STX_COL_STAFF = 164;
const STX_COL_ITEM = 246;
const STX_COL_CLIENT = 388;

// Confirmed live 10 Sep 2026: unlike Financial Totals (see the note at the top
// of financial-totals-pdf.js), this report's pages carry the same swapped-axis
// /Rotate quirk phorest-pdf.js already works around for Staff Performance —
// pdf.js's raw item.transform is in the page's unrotated content-stream space,
// so a text item's visual ROW position increases along transform[4] and its
// visual COLUMN position (what STX_COL_* compares against) increases along
// transform[5]. Grouping by rounded transform[4] and sorting each group by
// transform[5] reconstructs the same left-to-right, top-to-bottom order
// pdfplumber's rotation-aware extract_words() gives the Python parser.
const STX_ROW_TOL = 2;
// A money value and a payment fragment that pdf.js returned as one text item.
const STX_FUSED_TOTAL_PAY = /^(-?[\d,]*\d\.\d{2})\s+([A-Z]+\(-?[\d,]*\d\.\d{2}\).*)$/;

async function stxExtractRows(file){
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const items = [];
  for (let p = 1; p <= pdf.numPages; p++){
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    content.items.forEach(it => {
      const text = (it.str || '').trim();
      if (!text) return;
      // Row key offset by page so a sort walks page 1 fully before page 2.
      const row = it.transform[4] + p * 10000, x = it.transform[5];
      // A long split payment leaves no gap after the Total column, and pdf.js then hands both over as one item
      // ("420.00 A(200.00),CC(220.00)", Saadiyat 12 Dec 2026, sale 69080). Left joined, the Total is not read as
      // money and the whole line is dropped, so take the two apart here.
      const fused = text.match(STX_FUSED_TOTAL_PAY);
      if (fused) items.push({ row, x, text: fused[1] }, { row, x: x + 0.1, text: fused[2] });
      else items.push({ row, x, text });
    });
  }
  const sorted = items.slice().sort((a, b) => (a.row - b.row) || (a.x - b.x));
  const rows = [];
  let current = null;
  sorted.forEach(it => {
    if (!current || Math.abs(current.row - it.row) > STX_ROW_TOL){
      current = { row: it.row, tokens: [] };
      rows.push(current);
    }
    current.tokens.push(it);
  });
  rows.forEach(r => r.tokens.sort((a, b) => a.x - b.x));
  return stxMergeWrappedRows(rows.map(r => r.tokens));
}

// A long Staff name, Item description AND/OR Payment Type can each be too
// wide for their own cell and wrap onto a second physical line at once —
// confirmed live 10 Sep 2026 on Motor City 9 Sep, sale 29916: "Clarissa" /
// "Extension Removal ONLY- Per" / "S(1631.00),CC" on the real row, then
// "Destacamento" / "HR" / "(1631.00)" on their own row ~half a row-height
// below (full staff name "Clarissa Destacamento", item "…Per HR", payment
// "S(1631.00),CC(1631.00)"). That wrapped row has no Id of its own, so it's
// indistinguishable from a genuinely new row only by the ABSENCE of one:
// fold any row that doesn't start with an Id (plain or bullet-marked), a
// "Total", or a "Page" marker into the row above it, then re-sort the
// combined tokens by x so each wrapped fragment lands back in its own
// column next to its first line, in original left-to-right order (Array.
// sort is stable) when two tokens tie on x. stxSplitTail and the x-band
// staff/item classification below then read the merged row exactly as if
// it had never wrapped.
function stxLooksLikeRowStart(tokens){
  if (!tokens.length) return false;
  const first = tokens[0].text;
  if (STX_ID_TOKEN.test(first)) return true;
  if (first.length <= 2 && tokens[1] && STX_ID_TOKEN.test(tokens[1].text)) return true; // bullet + id
  return /^(Total|Page)\b/i.test(first);
}

function stxMergeWrappedRows(rows){
  const out = [];
  rows.forEach(tokens => {
    if (out.length && !stxLooksLikeRowStart(tokens)){
      out[out.length - 1] = out[out.length - 1].concat(tokens).sort((a, b) => a.x - b.x);
      return;
    }
    out.push(tokens);
  });
  return out;
}

const STX_MONEY = /^-?[\d,]*\d\.\d{2}$/;
const STX_ID_TOKEN = /^\d{4,7}$/;
// Amount can be negative — a refund prints as e.g. "C(-98.00)". Confirmed
// live 10 Sep 2026 (al-quoz 8 Sep, sale 39657): missing the leading "-?"
// here silently zeroed every refund's fragment, failing structural check #2.
const STX_PAY_FRAGMENT = /^([A-Z]+)\((-?[\d,]*\d\.\d{2})\)$/;
const STX_DATE_RANGE = /(\d{2}\/\d{2}\/\d{2})\s*-\s*(\d{2}\/\d{2}\/\d{2})/;

const STX_UNASSIGNED = 'BUSINESS (unassigned)';
// Decoded by summing every fragment of a code across a whole day and matching
// it exactly against that same branch-day's Financial Totals payment split —
// see README's "How the payment-type codes were decoded" table. An
// unrecognised code stays under its own raw letters in payment_types (no
// dedicated pay_* column), since Financial Totals has already shown payment
// types vary by branch.
const STX_KNOWN_CODES = { C: 'cash', CC: 'card', A: 'account', V: 'voucher', S: 'stripe', T: 'tabby_link' };

function stxNum(s){ const n = parseFloat(String(s).replace(/,/g, '')); return isNaN(n) ? 0 : n; }
function stxRound2(n){ return Math.round((n + Number.EPSILON) * 100) / 100; }

// ── ROW SPLITTING ────────────────────────────────────────────
// Pops the trailing payment-type token(s) (and a lone "*" for change given
// back) off a row's tail, then the four money columns (discount, net, vat,
// total), left to right. Whatever's left in front is the Staff/Item/Client
// text block, classified by x-position in the caller.

function stxSplitTail(tokens){
  const rest = tokens.slice();
  const paymentTokens = [];
  while (rest.length && !STX_MONEY.test(rest[rest.length - 1].text)){
    paymentTokens.unshift(rest.pop());
  }
  if (rest.length < 4 || !rest.slice(-4).every(t => STX_MONEY.test(t.text))) return null;
  const money = rest.splice(-4, 4);
  const [discount, net, vat, total] = money.map(t => stxNum(t.text));
  // The trailing "*" (change given back) is its own word in the Python
  // parser's pdfplumber tokens, filtered out by an exact '*' match. pdf.js
  // instead fuses it onto the payment text as one item — "C(144.00) *" — so
  // an exact-match filter never catches it and the trailing "*" breaks the
  // fragment regex's closing ")$'". Strip every "*" from the joined text
  // instead of filtering whole tokens; a payment fragment never legitimately
  // contains one.
  const paymentRaw = paymentTokens.map(t => t.text).join(' ').replace(/\*/g, '').trim();
  return { textTokens: rest, discount, net, vat, total, paymentRaw };
}

// Returns null when this isn't a primary transaction line (a wrapped Client
// continuation, a header, the closing Total line).
function stxParseTransactionRow(tokens){
  if (!tokens.length) return null;
  let idx = 0;
  // A course/package redemption line prints a small bullet glyph just left
  // of the Id column, its own separate item (confirmed live 10 Sep 2026,
  // Saadiyat 8 Sep sale 65342 — a "Facial of Choice (buy 3 and get…" line).
  // Skip one such marker rather than failing the whole row: losing it would
  // silently drop that sale's Payment Type along with it, since only that
  // line carries it.
  if (!STX_ID_TOKEN.test(tokens[0].text) && tokens.length > 1 &&
      tokens[0].text.length <= 2 && STX_ID_TOKEN.test(tokens[1].text)){
    idx = 1;
  }
  if (!STX_ID_TOKEN.test(tokens[idx].text)) return null;
  const tail = stxSplitTail(tokens.slice(idx + 1));
  if (!tail) return null;

  const staffParts = [], itemParts = [], clientParts = [];
  tail.textTokens.forEach(t => {
    if (t.x >= STX_COL_STAFF && t.x < STX_COL_ITEM) staffParts.push(t.text);
    else if (t.x >= STX_COL_ITEM && t.x < STX_COL_CLIENT) itemParts.push(t.text);
    else if (t.x >= STX_COL_CLIENT) clientParts.push(t.text);
    // Id/Time/AM-PM block (x < STX_COL_STAFF) is read here but dropped.
  });

  return {
    saleId: tokens[idx].text,
    staff: staffParts.join(' ').trim(),
    item: itemParts.join(' ').trim(),
    client: clientParts.join(' ').trim(),
    discount: tail.discount, net: tail.net, vat: tail.vat, total: tail.total,
    paymentRaw: tail.paymentRaw,
  };
}

// 'C(242.50),A(5.00)' -> [['C',242.50],['A',5.00]]. Unparseable text (there
// shouldn't be any) is dropped rather than guessed at.
function stxParsePaymentFragments(raw){
  if (!raw) return [];
  const out = [];
  raw.replace(/\s+/g, '').split(',').forEach(frag => {
    const m = frag.match(STX_PAY_FRAGMENT);
    if (m) out.push([m[1], stxNum(m[2])]);
  });
  return out;
}

// ── PARSE ─────────────────────────────────────────────────────
// Takes rows already extracted by ftExtractRows (see financial-totals-pdf.js
// — generic pdf.js text-item grouping, nothing report-specific in it).

function stxParseRows(rows, branchCode){
  const lines = rows.map(ftRowText);
  if (!/Sales\s+Transactions/i.test(lines.slice(0, 3).join(' '))){
    throw new Error('This does not look like a Sales Transactions report (title not found). Skipped, nothing saved.');
  }

  const salonLine = lines.find(l => /salon/i.test(l));
  spGuardBranchMismatch(salonLine, branchCode);

  const dateText = lines.find(l => STX_DATE_RANGE.test(l));
  if (!dateText) throw new Error('Could not find the date line (expected "DD/MM/YY - DD/MM/YY").');
  const dm = dateText.match(STX_DATE_RANGE);
  const dateFrom = spToISODate(dm[1]), dateTo = spToISODate(dm[2]);
  if (dateFrom !== dateTo){
    throw new Error(`This report covers ${dateFrom} to ${dateTo} — expected a single day. Skipped, nothing saved.`);
  }

  const transactions = [];
  let grandTotal = null;
  rows.forEach(tokens => {
    const text = ftRowText(tokens);
    if (/^Page \d+$/i.test(text)) return;
    // The report closes with a Cashbook / Payment Types / Total Banked
    // summary footer (confirmed live 10 Sep 2026, Saadiyat 9 Sep) that
    // repeats the word "Total" several times over ("Total Banked …") — only
    // the FIRST "Total" row, immediately after the last transaction line, is
    // the one this table's own checks compare against.
    if (grandTotal === null && /^Total\b/i.test(text) && !(tokens[0] && STX_ID_TOKEN.test(tokens[0].text))){
      const tail = stxSplitTail(tokens.slice(1));
      if (tail) grandTotal = { discount: tail.discount, net: tail.net, vat: tail.vat, total: tail.total };
      return;
    }
    const row = stxParseTransactionRow(tokens);
    if (row) transactions.push(row);
  });

  if (grandTotal === null) throw new Error('Could not find the closing Total row.');

  // Every line of a multi-item sale repeats the Id but only the first line
  // carries the Payment Type — propagate it to the rest of that sale's lines.
  const paymentBySale = {};
  transactions.forEach(r => { if (r.paymentRaw) paymentBySale[r.saleId] = r.paymentRaw; });
  transactions.forEach(r => { r.paymentRaw = paymentBySale[r.saleId] || r.paymentRaw; });

  // Structural check #1: every line item, business rows included, sums to
  // the report's own closing Total row.
  const fails = [];
  const lineSum = { discount: 0, net: 0, vat: 0, total: 0 };
  transactions.forEach(r => {
    lineSum.discount += r.discount; lineSum.net += r.net; lineSum.vat += r.vat; lineSum.total += r.total;
  });
  const tol = 0.02 * Math.max(1, transactions.length);
  ['discount', 'net', 'vat', 'total'].forEach(key => {
    if (Math.abs(lineSum[key] - grandTotal[key]) > tol){
      fails.push(`line items sum to ${key}=${lineSum[key].toFixed(2)} but the report's own Total row says ${grandTotal[key].toFixed(2)}`);
    }
  });

  // Structural check #2: each sale's payment fragments should sum to that
  // sale's own line total(s) — confirms the split is trustworthy before it
  // gets apportioned across staff.
  // One exception: a sale settled wholly by voucher can print as a discount with a 0.00 total (Saadiyat 12 Dec 2026,
  // sale 69068: V(150.00),V(100.00) against a 250.00 discount). It passes only when every fragment is a voucher and
  // together they equal the sale's discount.
  const saleTotals = {}, saleDiscounts = {};
  transactions.forEach(r => {
    saleTotals[r.saleId] = (saleTotals[r.saleId] || 0) + r.total;
    saleDiscounts[r.saleId] = (saleDiscounts[r.saleId] || 0) + r.discount;
  });
  Object.keys(paymentBySale).forEach(saleId => {
    const frags = stxParsePaymentFragments(paymentBySale[saleId]);
    const fragSum = frags.reduce((s, [, amt]) => s + amt, 0);
    const voucherAsDiscount = Math.abs(saleTotals[saleId] || 0) <= 0.02 && frags.length > 0 &&
      frags.every(([code]) => code === 'V') && Math.abs(fragSum - (saleDiscounts[saleId] || 0)) <= 0.02;
    if (!voucherAsDiscount && Math.abs(fragSum - (saleTotals[saleId] || 0)) > 0.02){
      fails.push(`sale ${saleId}: payment fragments sum to ${fragSum.toFixed(2)} but its items total ${(saleTotals[saleId] || 0).toFixed(2)}`);
    }
  });

  // Per-staff aggregation. Rows with no real stylist attached — till
  // deposits, voucher sales, account movements, but also the occasional
  // ordinary sale rung up without a staff assignment — all land under one
  // BUSINESS (unassigned) row rather than being dropped; see README.
  const perStaff = {};
  transactions.forEach(r => {
    const rawStaff = r.staff || '';
    const staff = (!rawStaff || /^BUSINESS\b/i.test(rawStaff)) ? STX_UNASSIGNED : rawStaff;
    if (!perStaff[staff]){
      perStaff[staff] = { saleIds: new Set(), lineCount: 0, net: 0, vat: 0, total: 0, paymentTypes: {} };
    }
    const s = perStaff[staff];
    s.saleIds.add(r.saleId);
    s.lineCount++;
    s.net += r.net; s.vat += r.vat; s.total += r.total;

    // Apportion this sale's payment fragments pro-rata by this line's share
    // of the sale's total (a sale can be worked by several staff and/or paid
    // across several tender types at once).
    const saleTotal = saleTotals[r.saleId] || 0;
    if (saleTotal > 0){
      const share = r.total / saleTotal;
      stxParsePaymentFragments(paymentBySale[r.saleId] || '').forEach(([code, amt]) => {
        s.paymentTypes[code] = (s.paymentTypes[code] || 0) + amt * share;
      });
    }
  });

  const checksPassed = fails.length === 0;

  // Line-item detail (client, item, sale) for sales_transaction_lines — kept
  // alongside the per-staff summary above rather than instead of it, since
  // Financial/Progress reconciliation reads the summary and a per-client
  // Browse reads this. Same BUSINESS→unassigned staff mapping as the summary
  // so the two tables' employee_name values line up for cross-reference.
  const linesOut = transactions.map(r => {
    const rawStaff = r.staff || '';
    const staff = (!rawStaff || /^BUSINESS\b/i.test(rawStaff)) ? STX_UNASSIGNED : rawStaff;
    return {
      branch: branchCode, date: dateFrom, sale_id: r.saleId, employee_name: staff,
      client_name: r.client || null, item: r.item || null,
      discount: r.discount, net: r.net, vat: r.vat, total: r.total,
      payment_raw: paymentBySale[r.saleId] || r.paymentRaw || null,
      checks_passed: checksPassed,
    };
  });

  const rowsOut = Object.keys(perStaff).map(staff => {
    const s = perStaff[staff];
    const paymentTypes = {};
    Object.keys(s.paymentTypes).forEach(code => { paymentTypes[code] = stxRound2(s.paymentTypes[code]); });
    const row = {
      branch: branchCode, date: dateFrom, employee_name: staff,
      sale_count: s.saleIds.size, line_count: s.lineCount,
      net: stxRound2(s.net), vat: stxRound2(s.vat), total: stxRound2(s.total),
      payment_types: paymentTypes,
      checks_passed: checksPassed,
    };
    Object.keys(STX_KNOWN_CODES).forEach(code => { row[`pay_${STX_KNOWN_CODES[code]}`] = paymentTypes[code] || 0; });
    return row;
  }).sort((a, b) => a.employee_name.localeCompare(b.employee_name));

  const namedStaffTotal = stxRound2(rowsOut.filter(r => r.employee_name !== STX_UNASSIGNED).reduce((s, r) => s + r.total, 0));
  const staffTotalSum = stxRound2(rowsOut.reduce((s, r) => s + r.total, 0));

  return { branch: branchCode, date: dateFrom, fails, rows: rowsOut, lines: linesOut, grandTotal, staffTotalSum, namedStaffTotal };
}

// ── UPLOAD PORTAL TAB ─────────────────────────────────────────

let stxPdfQueue = [];

const STX_BACKFILL_START = '2025-01-01';       // mirrors FT_BACKFILL_START
const STX_BRANCH_START = { MRY: '2021-07-01', BAH: '2026-08-09' }; // Marasy's own range, mirrors SP_BRANCHES
const STX_BRANCH_END = { FRT: '2026-05-22', MRY: '2022-12-24' };  // Fratelli closed, Marasy's data ends; same dates the other feeds use
const STX_PAGE_SIZE = 1000;

// Phorest's own exported filenames don't match our branch labels 1:1, same
// overrides the other PDF uploaders keep.
const STX_PDF_FILENAME_SLUGS = { SAA: 'saadiyat', KCA: 'khalifa-city', MC: 'motor-city', AQ: 'al-quoz' };

function stxBranchFromFilename(filename){
  const lower = String(filename).toLowerCase();
  return BRANCH_KEYS.find(code => {
    const slug = STX_PDF_FILENAME_SLUGS[code] || BRANCHES[code].name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return lower.startsWith(slug + '-');
  }) || null;
}

function stxDateFromFilename(filename){
  const m = String(filename).match(/(\d{4}-\d{2}-\d{2})\.pdf$/i);
  return m ? m[1] : null;
}

function stxQueuePdfFiles(fileList){
  stxPdfQueue = stxPdfQueue.concat(Array.from(fileList));
  const el = document.getElementById('stxPdfQueueCount');
  if (el) el.textContent = stxPdfQueue.length ? `${stxPdfQueue.length} file(s) queued` : 'No files queued';
}

function stxPdfRowHtml(filename, ok, msg){
  return `<div class="sp-pdf-row"><span class="fn">${filename}</span><span class="status ${ok ? 'ok' : 'bad'}">${msg}</span></div>`;
}

async function handleStxPdfBatch(){
  const btn = document.getElementById('stxPdfParseBtn');
  const resultsEl = document.getElementById('stxPdfResults');
  if (!stxPdfQueue.length){ resultsEl.innerHTML = stxPdfRowHtml('—', false, 'No files queued.'); return; }

  btn.disabled = true;
  const files = stxPdfQueue.slice();
  stxPdfQueue = [];
  document.getElementById('stxPdfQueueCount').textContent = 'No files queued';
  document.getElementById('stxPdfInput').value = '';

  const statuses = files.map(f => ({ name: f.name, ok: true, msg: 'Parsing…' }));
  const render = () => { resultsEl.innerHTML = statuses.map(s => stxPdfRowHtml(s.name, s.ok, s.msg)).join(''); };
  render();

  for (let idx = 0; idx < files.length; idx++){
    const file = files[idx];
    try {
      spGuardReportKind('salestx', { filename: file.name });
      const branch = stxBranchFromFilename(file.name);
      if (!branch) throw new Error("Could not match filename to a branch — expected it to start with the branch name (e.g. 'motor-city-').");
      const filenameDate = stxDateFromFilename(file.name);

      const rows = await stxExtractRows(file);
      spGuardReportKind('salestx', { text: rows.map(ftRowText).join(' ') });
      const parsed = stxParseRows(rows, branch);
      if (filenameDate && filenameDate !== parsed.date){
        throw new Error(`Filename says ${filenameDate} but the report content says ${parsed.date} — skipped, please check this file.`);
      }

      // Both structural checks decide whether this is written at all. A
      // failure is a bad parse rather than an unusual day, so nothing is
      // saved and the file stays in the list to be looked at.
      if (parsed.fails.length) throw new Error(`The report does not add up as parsed, so nothing was saved: ${parsed.fails.join('; ')}.`);

      const rowsToSave = parsed.rows.map(r => ({ ...r, source_file: file.name }));

      // Delete-then-insert like Staff Daily, not upsert like Financial Totals:
      // this is one row PER STAFF MEMBER, so a re-parse can add or drop staff
      // between runs and an upsert would leave stale rows behind.
      await sb.from(STX_TABLE).delete().eq('branch', branch).eq('date', parsed.date);
      if (rowsToSave.length){
        const { error } = await sb.from(STX_TABLE).insert(rowsToSave);
        if (error) throw error;
      }

      const linesToSave = parsed.lines.map(r => ({ ...r, source_file: file.name }));
      await sb.from(STX_LINES_TABLE).delete().eq('branch', branch).eq('date', parsed.date);
      if (linesToSave.length){
        const { error } = await sb.from(STX_LINES_TABLE).insert(linesToSave);
        if (error) throw error;
      }

      // A day with no transactions at all writes zero rows (unlike Financial
      // Totals, which always writes one row even when everything on it is
      // zero) — so a closed day needs recording explicitly, or it reads as
      // "missing" rather than "closed" on the backfill grid.
      const closed = rowsToSave.length === 0;
      if (closed) await spRecordClosedDay(branch, parsed.date, 'sales transactions');

      statuses[idx] = { name: file.name, ok: true, msg: closed
        ? `Saved — ${BRANCHES[branch].name}, ${parsed.date}, closed (no trading)`
        : `Saved — ${BRANCHES[branch].name}, ${parsed.date}, ${rowsToSave.length} staff, named-staff total ${parsed.namedStaffTotal.toLocaleString('en-AE', { minimumFractionDigits: 2 })}` };
    } catch(e){
      statuses[idx] = { name: file.name, ok: false, msg: e.message || String(e) };
    }
    render();
  }

  btn.disabled = false;
  await refreshStxProgress();
}

function initStxPdfDrop(){
  const drop = document.getElementById('stxPdfDrop');
  if (!drop || drop.dataset.wired) return;
  drop.dataset.wired = '1';
  ['dragover', 'dragenter'].forEach(evt => drop.addEventListener(evt, e => { e.preventDefault(); drop.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach(evt => drop.addEventListener(evt, e => { e.preventDefault(); drop.classList.remove('dragover'); }));
  drop.addEventListener('drop', e => {
    const files = Array.from(e.dataTransfer.files || []).filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (files.length) stxQueuePdfFiles(files);
  });
}

// ── PROGRESS ──────────────────────────────────────────────────
// No is_total-style shortcut here (staff_financial_totals has no aggregate
// row, unlike phorest_staff_daily) — every employee row for the window gets
// paged through to build the (branch, date) coverage set. Same scale Staff
// Daily already handles fine, just without that one filter.

async function refreshStxProgress(){
  const host = document.getElementById('stxProgressGrid');
  if (!host) return;
  host.innerHTML = '<div style="font-size:14px;color:var(--muted2);padding:8px 0">Loading…</div>';

  const { count, error: countErr } = await sb.from(STX_TABLE).select('id', { count: 'exact', head: true });
  if (countErr){ host.innerHTML = `<div style="font-size:14px;color:var(--bad)">Failed to load progress: ${countErr.message}</div>`; return; }
  const pages = [];
  for (let offset = 0; offset < (count || 0); offset += STX_PAGE_SIZE){
    pages.push(sb.from(STX_TABLE).select('branch,date,checks_passed')
      .order('id', { ascending: true }).range(offset, offset + STX_PAGE_SIZE - 1));
  }
  const results = await Promise.all(pages);
  const failed = results.find(r => r.error);
  if (failed){ host.innerHTML = `<div style="font-size:14px;color:var(--bad)">Failed to load progress: ${failed.error.message}</div>`; return; }
  const all = results.flatMap(r => r.data || []);

  const covered = new Set(all.filter(r => r.checks_passed !== false).map(r => `${r.branch}|${r.date}`));

  await spLoadClosedDays();

  spProgBeginBatch();
  let html = '';
  for (const code of BRANCH_KEYS){
    const days = spGetBackfillDays(STX_BRANCH_START[code] || STX_BACKFILL_START, STX_BRANCH_END[code]);
    html += spRenderBackfillStrips(BRANCHES[code].name, days, covered, d => `${code}|${spIsoDate(d)}`);
  }
  host.innerHTML = html;
  spProgEndBatch('stxProgressGrid');

  const suspectDays = new Set(all.filter(r => r.checks_passed === false).map(r => `${r.branch}|${r.date}`));
  const warn = document.getElementById('stxChecksWarn');
  if (warn){
    const list = Array.from(suspectDays);
    warn.innerHTML = list.length
      ? `<strong>${list.length} day${list.length === 1 ? '' : 's'} stored with failing checks.</strong> ` +
        'These are parse problems rather than odd days, so re-upload them: ' +
        list.slice(0, 12).join(', ') + (list.length > 12 ? ', …' : '')
      : '';
    warn.style.display = list.length ? 'block' : 'none';
  }

  spRenderTodayStrip('stxTodayStrip', 'tabPipSalestx', 'salestx', BRANCH_KEYS.map(code => ({
    label: BRANCHES[code].name,
    in: covered.has(`${code}|${spIsoDate(new Date())}`),
    ended: !!(STX_BRANCH_END[code] && spIsoDate(new Date()) > STX_BRANCH_END[code]),
  })));

  if (typeof updStamp === 'function') updStamp('salestx');
}

// ── BROWSE / FILTER ──────────────────────────────────────────
// Mirrors Staff Daily's Browse (phorest-staff.js) — same shape of data, one
// row per branch/date/employee — trimmed to the columns this table actually
// has and without the Excel-style per-column value filter, which Staff Daily
// needed for its ~20 columns more than this one's 14 does. spCompare and
// spEsc are generic (no report-specific assumptions) so reused as-is.

function stxSetDefaultFilterDates(force){
  const fromEl = document.getElementById('stxfFrom');
  const toEl   = document.getElementById('stxfTo');
  if (!fromEl || !toEl) return;
  if (force || !fromEl.value) fromEl.value = spMonthStartIso();
  if (force || !toEl.value)   toEl.value   = spIsoDate(new Date());
}

function stxPopulateFilterBranch(){
  const sel = document.getElementById('stxfBranch');
  if (!sel || sel.dataset.populated) return;
  BRANCH_KEYS.forEach(code => {
    const opt = document.createElement('option');
    opt.value = code; opt.textContent = BRANCHES[code].name;
    sel.appendChild(opt);
  });
  sel.dataset.populated = '1';
}

function resetStxFilter(){
  trResetChips('salestx','stxf');
  document.getElementById('stxfBranch').value = '';
  document.getElementById('stxfStylist').value = '';
  stxSetDefaultFilterDates(true);
  stxLastData = [];
  document.getElementById('stxTableHost').innerHTML =
    '<div style="padding:16px;font-size:14px;color:var(--muted2)">Pick a filter and click Apply — showing everything by default can be slow once the backfill fills up.</div>';
  document.getElementById('stxResultCount').textContent = '';
}

const STX_COLS = [
  ['Branch','branch'],['Date','date'],['Employee','employee_name'],
  ['Sales','sale_count'],['Lines','line_count'],
  ['Net','net'],['VAT','vat'],['Total','total'],
  ['Cash','pay_cash'],['Card','pay_card'],['Account','pay_account'],
  ['Voucher','pay_voucher'],['Stripe','pay_stripe'],['Tabby','pay_tabby_link'],
];
const STX_ROW_LIMIT = 25000;
const STX_RENDER_CAP = 2000;
let stxShowAllRows = false;

function stxRenderAllRows(){
  stxShowAllRows = true;
  stxRenderTable();
}

// Sale/line counts are whole numbers — every other numeric column here is
// money (AED) and keeps 2 decimals.
const STX_COUNT_FIELDS = new Set(['sale_count','line_count']);
function stxFmt(v, key){
  if (typeof v !== 'number') return v ?? '';
  const d = key && STX_COUNT_FIELDS.has(key) ? 0 : 2;
  return TR_NUM_FMT[d].format(v);
}

let stxLastData   = [];
let stxSortCol    = 'date';
let stxSortDir    = 'desc';
let stxHiddenCols = new Set(JSON.parse(localStorage.getItem('stxHiddenCols') || '[]'));
let stxCapWarning = false;
let stxSummaryMode = localStorage.getItem('stxSummaryMode') === '1';

const STX_SUM_FIELDS = [
  'sale_count','line_count','net','vat','total',
  'pay_cash','pay_card','pay_account','pay_voucher','pay_stripe','pay_tabby_link',
];

function stxAggregateByEmployee(rows){
  // Branch column hidden → fold an employee's rows together across branches
  // too, same reasoning as Staff Daily's spAggregateByEmployee.
  const groupByBranch = !stxHiddenCols.has('branch');
  const groups = new Map();
  for (const row of rows){
    const key = groupByBranch ? (row.branch + '|' + row.employee_name) : row.employee_name;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const out = [];
  for (const rs of groups.values()){
    const agg = { branch: groupByBranch ? rs[0].branch : 'ALL', employee_name: rs[0].employee_name };
    for (const f of STX_SUM_FIELDS) agg[f] = 0;
    for (const r of rs) for (const f of STX_SUM_FIELDS) agg[f] += (typeof r[f] === 'number' ? r[f] : 0);
    const dates = rs.map(r => r.date).filter(Boolean).sort();
    agg.date = !dates.length ? '' : dates[0] === dates[dates.length-1] ? dates[0] : `${dates[0]} → ${dates[dates.length-1]}`;
    out.push(agg);
  }
  return out;
}

function stxGrandTotal(rows){
  const t = { branch: '', date: '', employee_name: 'TOTAL' };
  for (const f of STX_SUM_FIELDS) t[f] = 0;
  for (const r of rows) for (const f of STX_SUM_FIELDS) t[f] += (typeof r[f] === 'number' ? r[f] : 0);
  return t;
}

function stxToggleSummaryMode(){
  stxSummaryMode = !stxSummaryMode;
  localStorage.setItem('stxSummaryMode', stxSummaryMode ? '1' : '0');
  stxSyncSummaryToggleUI();
  stxRenderTable();
}

function stxSyncSummaryToggleUI(){
  const track = document.getElementById('stxSummaryTrack');
  const lbl = document.getElementById('stxSummaryLbl');
  if (!track) return;
  track.classList.toggle('on', stxSummaryMode);
  lbl.textContent = stxSummaryMode ? 'Summary' : 'Daily';
}

function stxSortBy(key){
  if (stxSortCol === key) stxSortDir = stxSortDir === 'asc' ? 'desc' : 'asc';
  else { stxSortCol = key; stxSortDir = 'asc'; }
  stxRenderTable();
}

function stxToggleCol(key, checked){
  if (checked) stxHiddenCols.delete(key); else stxHiddenCols.add(key);
  localStorage.setItem('stxHiddenCols', JSON.stringify([...stxHiddenCols]));
  stxRenderTable();
}

function stxShowAllCols(){
  stxHiddenCols.clear();
  localStorage.setItem('stxHiddenCols', JSON.stringify([]));
  stxBuildColPicker();
  stxRenderTable();
}

function stxBuildColPicker(){
  const panel = document.getElementById('stxColPicker');
  if (!panel) return;
  panel.innerHTML = STX_COLS.map(c =>
    `<label><input type="checkbox" ${stxHiddenCols.has(c[1])?'':'checked'} onchange="stxToggleCol('${c[1]}', this.checked)">${c[0]}</label>`
  ).join('') + '<div class="sp-col-picker-actions"><button class="btn-outline" style="flex:1;padding:6px" onclick="stxShowAllCols()">Show all</button></div>';
}

function stxToggleColPicker(e){
  e.stopPropagation();
  const panel = document.getElementById('stxColPicker');
  if (!panel) return;
  const opening = panel.style.display !== 'block';
  if (opening){ stxBuildColPicker(); panel.style.display = 'block'; }
  else panel.style.display = 'none';
}

document.addEventListener('click', (e) => {
  const panel = document.getElementById('stxColPicker');
  const btn   = document.getElementById('stxColPickerBtn');
  if (panel && panel.style.display === 'block' && !panel.contains(e.target) && e.target !== btn) {
    panel.style.display = 'none';
  }
});

function stxRenderTable(){
  const host = document.getElementById('stxTableHost');
  if (!stxLastData.length){
    host.innerHTML = '<div style="padding:16px;font-size:14px;color:var(--muted2)">No matching rows.</div>';
    document.getElementById('stxResultCount').textContent = '';
    return;
  }

  const displayRows = stxSummaryMode ? stxAggregateByEmployee(stxLastData) : stxLastData;

  const capped = !stxSummaryMode && !stxShowAllRows && displayRows.length > STX_RENDER_CAP;
  const renderRows = capped ? displayRows.slice(0, STX_RENDER_CAP) : displayRows;

  const countEl = document.getElementById('stxResultCount');
  if (stxCapWarning){
    countEl.textContent = `Showing first ${STX_ROW_LIMIT} rows — narrow your filters for more precision`;
  } else if (capped){
    countEl.innerHTML = `${displayRows.length} rows, showing the newest ${STX_RENDER_CAP} ` +
      `<button class="btn-outline" style="padding:3px 9px;font-size:12.5px;margin-left:4px" onclick="stxRenderAllRows()">Show all</button>`;
  } else {
    countEl.textContent = `${displayRows.length} row${displayRows.length === 1 ? '' : 's'}${stxSummaryMode ? ' (summarized per employee)' : ''}`;
  }

  const visibleCols = STX_COLS.filter(c => !stxHiddenCols.has(c[1]));

  // Same branch-block grouping as Staff Daily, canonical BRANCH_KEYS order.
  const groups = new Map();
  for (const row of renderRows){
    if (!groups.has(row.branch)) groups.set(row.branch, []);
    groups.get(row.branch).push(row);
  }
  const orderedKeys = [...groups.keys()].sort((a,b) => {
    const ia = BRANCH_KEYS.indexOf(a), ib = BRANCH_KEYS.indexOf(b);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });

  let html = '<table class="sp-table"><thead><tr>' + visibleCols.map(c => {
    const active = c[1] === stxSortCol;
    const arrow = active ? (stxSortDir === 'asc' ? ' ▲' : ' ▼') : '';
    return `<th class="sp-th-sort${active?' active':''}"><span class="sp-th-inner">` +
      `<span class="sp-th-label" onclick="stxSortBy('${c[1]}')">${c[0]}${arrow}</span>` +
      `</span></th>`;
  }).join('') + '</tr></thead><tbody>';

  const grandTotal = stxGrandTotal(displayRows);
  html += '<tr class="is-total">' + visibleCols.map(c => `<td>${stxFmt(grandTotal[c[1]], c[1])}</td>`).join('') + '</tr>';

  orderedKeys.forEach((key, gi) => {
    const rows = groups.get(key).slice().sort((a,b) => spCompare(a[stxSortCol], b[stxSortCol], stxSortDir));
    for (const row of rows){
      html += '<tr>' + visibleCols.map(c => `<td>${stxFmt(row[c[1]], c[1])}</td>`).join('') + '</tr>';
    }
    if (gi < orderedKeys.length - 1){
      html += `<tr class="sp-group-spacer"><td colspan="${visibleCols.length}"></td></tr>`;
    }
  });
  html += '</tbody></table>';
  host.innerHTML = html;
}

const STX_FILTER_PAGE_SIZE = 1000;

async function runStxFilter(){
  const branch  = document.getElementById('stxfBranch').value;
  const stylist = document.getElementById('stxfStylist').value.trim();
  const from    = document.getElementById('stxfFrom').value;
  const to      = document.getElementById('stxfTo').value;

  const host = document.getElementById('stxTableHost');
  host.innerHTML = '<div style="padding:16px;font-size:14px;color:var(--muted2)">Loading…</div>';

  const buildQuery = () => {
    let q = sb.from(STX_TABLE).select('*').order('date',{ascending:false}).order('branch').order('employee_name');
    if (branch)  q = q.eq('branch', branch);
    if (from)    q = q.gte('date', from);
    if (to)      q = q.lte('date', to);
    if (stylist) q = q.ilike('employee_name', `%${stylist}%`);
    return q;
  };

  const buildCountQuery = () => {
    let q = sb.from(STX_TABLE).select('id', { count:'exact', head:true });
    if (branch)  q = q.eq('branch', branch);
    if (from)    q = q.gte('date', from);
    if (to)      q = q.lte('date', to);
    if (stylist) q = q.ilike('employee_name', `%${stylist}%`);
    return q;
  };

  const { count, error: countErr } = await buildCountQuery();
  if (countErr){ host.innerHTML = `<div style="padding:16px;font-size:14px;color:var(--bad)">Query failed: ${countErr.message}</div>`; return; }

  const wanted = Math.min(count || 0, STX_ROW_LIMIT);
  const pages = [];
  for (let offset = 0; offset < wanted; offset += STX_FILTER_PAGE_SIZE){
    pages.push(buildQuery().range(offset, Math.min(offset + STX_FILTER_PAGE_SIZE, wanted) - 1));
  }
  const results = await Promise.all(pages);
  const failed = results.find(r => r.error);
  if (failed){ host.innerHTML = `<div style="padding:16px;font-size:14px;color:var(--bad)">Query failed: ${failed.error.message}</div>`; return; }
  const all = results.flatMap(r => r.data || []);

  stxCapWarning = all.length >= STX_ROW_LIMIT;
  stxLastData = all.slice(0, STX_ROW_LIMIT).map(row => ({...row, employee_name: canonicalStaffName(row.employee_name)}));
  stxShowAllRows = false;
  stxRenderTable();
}

// ── CLIENTS / LINE ITEMS ─────────────────────────────────────
// One row per sale line (client, item, staff, amounts) from
// sales_transaction_lines — see the comment above STX_LINES_TABLE. Its own
// segment rather than folded into Browse above: Browse's grain is one row
// per staff per day, this is one row per sale, and mixing the two in one
// table would mean either two different row shapes or losing the staff-day
// totals view Financial reconciliation actually reads.

function stxlSetDefaultFilterDates(force){
  const fromEl = document.getElementById('stxlfFrom');
  const toEl   = document.getElementById('stxlfTo');
  if (!fromEl || !toEl) return;
  if (force || !fromEl.value) fromEl.value = spMonthStartIso();
  if (force || !toEl.value)   toEl.value   = spIsoDate(new Date());
}

function stxlPopulateFilterBranch(){
  const sel = document.getElementById('stxlfBranch');
  if (!sel || sel.dataset.populated) return;
  BRANCH_KEYS.forEach(code => {
    const opt = document.createElement('option');
    opt.value = code; opt.textContent = BRANCHES[code].name;
    sel.appendChild(opt);
  });
  sel.dataset.populated = '1';
}

function resetStxLinesFilter(){
  trResetChips('salestx','stxlf');
  document.getElementById('stxlfBranch').value = '';
  document.getElementById('stxlfClient').value = '';
  document.getElementById('stxlfEmployee').value = '';
  document.getElementById('stxlfItem').value = '';
  stxlSetDefaultFilterDates(true);
  stxlLastData = [];
  document.getElementById('stxlTableHost').innerHTML =
    '<div style="padding:16px;font-size:14px;color:var(--muted2)">Pick a filter and click Apply — showing everything by default can be slow once the backfill fills up.</div>';
  document.getElementById('stxlResultCount').textContent = '';
}

const STXL_COLS = [
  ['Branch','branch'],['Date','date'],['Employee','employee_name'],
  ['Client','client_name'],['Item','item'],
  ['Discount','discount'],['Net','net'],['VAT','vat'],['Total','total'],
  ['Payment','payment_raw'],
];
const STXL_ROW_LIMIT = 25000;
const STXL_RENDER_CAP = 2000;
const STXL_SUM_FIELDS = ['discount','net','vat','total'];
let stxlLastData    = [];
let stxlSortCol      = 'date';
let stxlSortDir      = 'desc';
let stxlCapWarning   = false;
let stxlShowAllRows  = false;
let stxlRan = false;

function stxlRenderAllRows(){
  stxlShowAllRows = true;
  stxlRenderTable();
}

function stxlFmt(v, key){
  if (typeof v !== 'number') return v ?? '';
  return TR_NUM_FMT[STXL_SUM_FIELDS.includes(key) ? 2 : 0].format(v);
}

function stxlGrandTotal(rows){
  const t = { branch: '', date: '', employee_name: 'TOTAL', client_name: '', item: '', payment_raw: '' };
  for (const f of STXL_SUM_FIELDS) t[f] = 0;
  for (const r of rows) for (const f of STXL_SUM_FIELDS) t[f] += (typeof r[f] === 'number' ? r[f] : 0);
  return t;
}

function stxlSortBy(key){
  if (stxlSortCol === key) stxlSortDir = stxlSortDir === 'asc' ? 'desc' : 'asc';
  else { stxlSortCol = key; stxlSortDir = 'asc'; }
  stxlRenderTable();
}

function stxlRenderTable(){
  const host = document.getElementById('stxlTableHost');
  if (!stxlLastData.length){
    host.innerHTML = '<div style="padding:16px;font-size:14px;color:var(--muted2)">No matching rows.</div>';
    document.getElementById('stxlResultCount').textContent = '';
    return;
  }

  const capped = !stxlShowAllRows && stxlLastData.length > STXL_RENDER_CAP;
  const renderRows = capped ? stxlLastData.slice(0, STXL_RENDER_CAP) : stxlLastData;

  const countEl = document.getElementById('stxlResultCount');
  if (stxlCapWarning){
    countEl.textContent = `Showing first ${STXL_ROW_LIMIT} rows — narrow your filters for more precision`;
  } else if (capped){
    countEl.innerHTML = `${stxlLastData.length} rows, showing the newest ${STXL_RENDER_CAP} ` +
      `<button class="btn-outline" style="padding:3px 9px;font-size:12.5px;margin-left:4px" onclick="stxlRenderAllRows()">Show all</button>`;
  } else {
    countEl.textContent = `${stxlLastData.length} row${stxlLastData.length === 1 ? '' : 's'}`;
  }

  let html = '<table class="sp-table"><thead><tr>' + STXL_COLS.map(c => {
    const active = c[1] === stxlSortCol;
    const arrow = active ? (stxlSortDir === 'asc' ? ' ▲' : ' ▼') : '';
    return `<th class="sp-th-sort${active?' active':''}"><span class="sp-th-inner">` +
      `<span class="sp-th-label" onclick="stxlSortBy('${c[1]}')">${c[0]}${arrow}</span>` +
      `</span></th>`;
  }).join('') + '</tr></thead><tbody>';

  const grandTotal = stxlGrandTotal(stxlLastData);
  html += '<tr class="is-total">' + STXL_COLS.map(c => `<td>${stxlFmt(grandTotal[c[1]], c[1])}</td>`).join('') + '</tr>';

  const sorted = renderRows.slice().sort((a,b) => spCompare(a[stxlSortCol], b[stxlSortCol], stxlSortDir));
  for (const row of sorted){
    html += '<tr>' + STXL_COLS.map(c => `<td>${stxlFmt(row[c[1]], c[1])}</td>`).join('') + '</tr>';
  }
  html += '</tbody></table>';
  host.innerHTML = html;
}

const STXL_PAGE_SIZE = 1000;

async function runStxLinesFilter(){
  const branch   = document.getElementById('stxlfBranch').value;
  const client   = document.getElementById('stxlfClient').value.trim();
  const employee = document.getElementById('stxlfEmployee').value.trim();
  const item     = document.getElementById('stxlfItem').value.trim();
  const from     = document.getElementById('stxlfFrom').value;
  const to       = document.getElementById('stxlfTo').value;

  const host = document.getElementById('stxlTableHost');
  host.innerHTML = '<div style="padding:16px;font-size:14px;color:var(--muted2)">Loading…</div>';

  const applyFilters = (q) => {
    if (branch)   q = q.eq('branch', branch);
    if (from)     q = q.gte('date', from);
    if (to)       q = q.lte('date', to);
    if (client)   q = q.ilike('client_name', `%${client}%`);
    if (employee) q = q.ilike('employee_name', `%${employee}%`);
    if (item)     q = q.ilike('item', `%${item}%`);
    return q;
  };

  const buildQuery = () => applyFilters(sb.from(STX_LINES_TABLE).select('*')
    .order('date',{ascending:false}).order('branch').order('sale_id'));
  const buildCountQuery = () => applyFilters(sb.from(STX_LINES_TABLE).select('id', { count:'exact', head:true }));

  const { count, error: countErr } = await buildCountQuery();
  if (countErr){ host.innerHTML = `<div style="padding:16px;font-size:14px;color:var(--bad)">Query failed: ${countErr.message}</div>`; return; }

  const wanted = Math.min(count || 0, STXL_ROW_LIMIT);
  const pages = [];
  for (let offset = 0; offset < wanted; offset += STXL_PAGE_SIZE){
    pages.push(buildQuery().range(offset, Math.min(offset + STXL_PAGE_SIZE, wanted) - 1));
  }
  const results = await Promise.all(pages);
  const failed = results.find(r => r.error);
  if (failed){ host.innerHTML = `<div style="padding:16px;font-size:14px;color:var(--bad)">Query failed: ${failed.error.message}</div>`; return; }
  const all = results.flatMap(r => r.data || []);

  stxlCapWarning = all.length >= STXL_ROW_LIMIT;
  stxlLastData = all.slice(0, STXL_ROW_LIMIT).map(row => ({...row, employee_name: canonicalStaffName(row.employee_name)}));
  stxlShowAllRows = false;
  stxlRenderTable();
}

// Clients runs when its segment is opened, not on tab load — mirrors
// trRunBrowseOnce (upload.js), scoped here rather than added to that shared
// dispatcher since this tab has one more data segment than the others.
function stxlRunOnce(){
  if (stxlRan) return;
  stxlRan = true;
  Promise.resolve(runStxLinesFilter()).finally(measureStickyChrome);
}

function initSalesTxTab(){
  initStxPdfDrop();
  refreshStxProgress();
  stxPopulateFilterBranch();
  stxSetDefaultFilterDates(false);
  stxSyncSummaryToggleUI();
  stxlPopulateFilterBranch();
  stxlSetDefaultFilterDates(false);
  // Browse/Clients run when opened, not on tab load — see trRunBrowseOnce / stxlRunOnce.
}
