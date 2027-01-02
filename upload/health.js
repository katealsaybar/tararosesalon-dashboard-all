// ── DATA CHECK (Upload Portal) ───────────────────────────────
// Kate, 2 Jan 2027: "gawin mo yung auto check kung may araw na kulang o luma".
// The Backfill Progress grids only say whether a day has rows. This also catches a day whose rows are there but no
// longer agree with each other, which is what an old or half-read report looks like. The rules live in the database
// (public.upload_health, migrations/upload_health_check.sql); this file only words and draws the answer.
// It runs when the portal opens and on "Check again". One request, no timer.

const HC_BRANCH = { KCA: 'Khalifa City A', SAA: 'Saadiyat', MC: 'Motor City', AQ: 'Al Quoz', BAH: 'Bahrain' };
const HC_TAB = { 'Financial Totals': 'fin', 'Staff Daily': 'staffperf', 'Sales Transactions': 'salestx', 'all three reports': 'fin' };

function hcMoney(n){
  return Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// One row of the function's answer -> the sentence on the card.
function hcSentence(r){
  if (r.kind === 'none') return 'No report uploaded. If the salon was closed, there is nothing to do.';
  if (r.kind === 'missing') return `${r.report} is not uploaded.`;
  const gap = Math.abs(Number(r.have) - Number(r.expect));
  return `${r.report} says AED ${hcMoney(r.have)}, Financial Totals says AED ${hcMoney(r.expect)} (AED ${hcMoney(gap)} apart). Download both again for this day and upload.`;
}

function hcDay(iso){
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function hcOpenTab(tab){
  const btn = document.querySelector(`.tab-btn[data-tab="${tab}"]`);
  // A second press on the open tab unfolds the phone menu instead, so only press when it is not the open one.
  if (btn && !btn.classList.contains('active')) btn.click();
  document.getElementById(`tab-${tab}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function hcRun(){
  const box = document.getElementById('healthCard');
  if (!box) return;
  const count = box.querySelector('.hc-count'), list = box.querySelector('.hc-list');
  box.dataset.state = 'loading';
  count.textContent = 'Checking…';

  const { data, error } = await sb.rpc('upload_health');
  list.textContent = '';
  if (error){
    box.dataset.state = 'error';
    count.textContent = 'Could not check';
    list.append(Object.assign(document.createElement('p'), { className: 'hc-empty', textContent: error.message }));
    return;
  }
  const rows = data || [];
  box.dataset.state = rows.length ? 'warn' : 'ok';
  count.textContent = rows.length ? `${rows.length} to look at` : 'All complete';
  if (!rows.length){
    list.append(Object.assign(document.createElement('p'), { className: 'hc-empty', textContent: 'Every open day in the last 90 has its reports, and they agree.' }));
    return;
  }
  rows.forEach(r => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'hc-row';
    item.append(
      Object.assign(document.createElement('strong'), { textContent: `${HC_BRANCH[r.branch] || r.branch} · ${hcDay(r.day)}` }),
      Object.assign(document.createElement('span'), { textContent: hcSentence(r) }));
    item.addEventListener('click', () => hcOpenTab(HC_TAB[r.report] || 'fin'));
    list.append(item);
  });
}
