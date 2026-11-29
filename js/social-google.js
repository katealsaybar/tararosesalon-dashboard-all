// Social > Overview > Google profile (Kate, 29 Nov 2026). Built from docs/mockups/social-google-profile.html in the cowork repo.
// How people find each salon on Google, from Metricool's Google Business Profile numbers: how often the listing was shown (on Maps and on Search),
// what people did next (calls, directions, website), which salon, and the words they typed. Read only, nothing is written here.
//
// Where the numbers come from:
//   gbp_daily(from, to)             one row a salon a day (Maps, Search, calls, directions, website) for the masthead Period, and the same number of days
//                                   before it for the change arrows. Google reports a day late (Search lands a day after Maps), so the window ends at the
//                                   last day Search has numbers. Bahrain is its own row and never joins the UAE numbers.
//   gbp_keywords(salon, from, to)   the words people typed, by calendar month (Google gives them once a month is over, filled nightly by the
//                                   gbp-keywords-sync edge function). The Period picks the months it touches; inside the running month it shows the latest month held.
// UAE | Bahrain (the Social switch): UAE shows the four UAE salons with Bahrain as a row beside them, Bahrain shows Bahrain only.
// The Daily | Weekly pills are the page's own (socMode), so the chart follows the Overview chart.
let sgoData = null, sgoKey = '', sgoReq = 0, sgoKwSalon = null, sgoKwData = {}, sgoKwReq = 0;
const SGO_NAME = { KCA: 'Khalifa City A', SAA: 'Saadiyat', AQ: 'Al Quoz', MC: 'Motor City', BAH: 'Bahrain' };
const SGO_UAE = ['KCA', 'SAA', 'AQ', 'MC'];
const SGO_M = { maps: 2, search: 3, calls: 4, dirs: 5, web: 6 };            // column in a gbp_daily row: [salon, date, maps, search, calls, dirs, web]
const SGO_LBL = { seen: 'Seen on Google', maps: 'Seen on Google Maps', search: 'Seen on Google Search', calls: 'Calls', dirs: 'Directions asked for', web: 'Website clicks' };
const sgoCols = () => socDark()
  ? { maps: '#8F9CF7', search: '#F7A8E4', calls: '#5FD3B6', dirs: '#F0B24A', web: '#6CB6F5' }
  : { maps: '#5463D6', search: '#C9489F', calls: '#0D8F78', dirs: '#C78A1A', web: '#2F7FCF' };
const sgoN = v => Math.round(Number(v) || 0).toLocaleString('en-GB');
const sgoNum = (html, spec) => (typeof TRSD !== 'undefined' && spec) ? TRSD.num(html, spec) : html;
const sgoMain = () => (socBranch === 'BAH' ? ['BAH'] : SGO_UAE);
const sgoExtra = () => (socBranch === 'BAH' ? [] : ['BAH']);
const sgoMonth = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

function socGoogleHtml() {
  return `<section class="slv-card sgo" id="soc-google" data-bh-own style="margin-top:14px"><p class="slv-muted">Loading Google profile…</p></section>`;
}

async function socGoogleMount() {
  const el = document.getElementById('soc-google');
  if (!el || !socData) return;
  const w = socData.win, key = w.from + '|' + w.to;
  if (!sgoData || sgoKey !== key) {
    const req = ++sgoReq;
    try {
      const { data, error } = await sb.rpc('gbp_daily', { p_from: w.from, p_to: w.to });
      if (error || !data) throw error || new Error('no data');
      if (req !== sgoReq) return;
      sgoData = data; sgoKey = key;
    } catch (e) {
      console.error(e);
      if (req === sgoReq) el.innerHTML = '<p class="slv-muted">Google profile didn’t load. Refresh to try again.</p>';
      return;
    }
  }
  sgoDraw(el);
}

// Per salon: totals for the window and for the window before, and the days.
function sgoTotals(branches) {
  const D = sgoData, cur = { maps: 0, search: 0, calls: 0, dirs: 0, web: 0 }, prev = { maps: 0, search: 0, calls: 0, dirs: 0, web: 0 }, by = {};
  (D.daily || []).forEach(r => { if (!branches.includes(r[0])) return;
    Object.keys(SGO_M).forEach(k => { cur[k] += Number(r[SGO_M[k]]) || 0; });
    const d = by[r[1]] = by[r[1]] || { date: r[1], maps: 0, search: 0, calls: 0, dirs: 0, web: 0 };
    Object.keys(SGO_M).forEach(k => { d[k] += Number(r[SGO_M[k]]) || 0; }); });
  (D.prev || []).forEach(r => { if (branches.includes(r.branch)) Object.keys(SGO_M).forEach(k => { prev[k] += Number(r[k]) || 0; }); });
  cur.seen = cur.maps + cur.search; prev.seen = prev.maps + prev.search;
  return { cur, prev, by };
}
const sgoVal = (t, k) => (k === 'seen' ? t.maps + t.search : t[k]);
const sgoChg = (a, b) => (b ? 100 * (a - b) / b : null);
const sgoArrow = p => p === null ? '' : `<span class="sgo-chg ${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(1)}%</span>`;

// The window behind one figure: by day and by salon.
function sgoSpec(metric, branches, title) {
  const D = sgoData, w = socData.win, L = SGO_LBL[metric];
  const val = r => (metric === 'seen' ? (Number(r[2]) || 0) + (Number(r[3]) || 0) : Number(r[SGO_M[metric]]) || 0);
  const mine = (D.daily || []).filter(r => branches.includes(r[0]));
  return { title, sub: `${socDayY(D.from)} to ${socDayY(D.to)}`, sk: `sgo-${metric}-${branches.join('')}`, views: [
    { id: 'days', label: 'By day', load: async () => { const by = {}; mine.forEach(r => { by[r[1]] = (by[r[1]] || 0) + val(r); });
      const rows = Object.keys(by).sort().reverse().map(d => ({ d, v: by[d] }));
      return { sub: `${L} each day, ${socDayY(D.from)} to ${socDayY(D.to)}. Google reports a day late.`, cols: [{ k: 'd', l: 'Day', t: 'date' }, { k: 'v', l: L, t: 'num' }], rows, foot: { d: 'Total', v: sgoN(rows.reduce((a, r) => a + r.v, 0)) } }; } },
    { id: 'salon', label: 'By salon', load: async () => { const by = {}; mine.forEach(r => { by[r[0]] = (by[r[0]] || 0) + val(r); });
      const rows = branches.map(b => ({ s: SGO_NAME[b], v: by[b] || 0 })).sort((a, b) => b.v - a.v);
      return { sub: `${L} by salon.`, cols: [{ k: 's', l: 'Salon', t: 'text' }, { k: 'v', l: L, t: 'num' }], rows, foot: { s: 'Total', v: sgoN(rows.reduce((a, r) => a + r.v, 0)) } }; } } ] };
}

function sgoDraw(el) {
  const D = sgoData, w = socData.win, main = sgoMain(), extra = sgoExtra(), all = main.concat(extra);
  Object.values(socCharts).forEach(c => { if (c && c.__sgo) { c.destroy(); } }); delete socCharts.sgoViews; delete socCharts.sgoClicks;
  const T = sgoTotals(main), cur = T.cur, prev = T.prev, scope = socBranch === 'BAH' ? 'Bahrain' : 'all UAE salons';
  const hasData = (D.daily || []).some(r => main.includes(r[0]));
  const head = `<div class="slv-head"><div><div class="slv-eyebrow">Google Business Profile · from Metricool, updated nightly</div><h3>Google profile: how people find us</h3></div>
      <p>${hasData ? `${mkEsc(socDayY(D.from))} to ${mkEsc(socDayY(D.to))}` : mkEsc(socDayY(w.from)) + ' to ' + mkEsc(socDayY(w.to))}${typeof rexButtons === 'function' ? ' ' + rexButtons('sgoExport') : ''}</p></div>`;
  if (!hasData) { el.innerHTML = head + '<p class="slv-muted">No Google numbers for these dates. Pick a longer Period in the header.</p>'; return; }

  // What to watch, worked out from the numbers
  const per = main.map(b => { const t = sgoTotals([b]); return { b, p: sgoChg(t.cur.seen, t.prev.seen), n: t.cur.seen }; }).filter(x => x.p !== null && x.n >= 30).sort((a, b) => b.p - a.p);
  const share = cur.seen ? 100 * cur.search / cur.seen : 0, webP = sgoChg(cur.web, prev.web);
  const watch = [
    per.length > 1 ? `${SGO_NAME[per[0].b]} ${per[0].p < 0 ? 'fell the least' : 'grew the most'}, ${sgoArrow(per[0].p)} in views, and ${SGO_NAME[per[per.length - 1].b]} ${per[per.length - 1].p < 0 ? 'fell the most' : 'grew the least'}, ${sgoArrow(per[per.length - 1].p)}.` : '',
    cur.seen ? `About ${Math.round(share)}% of views come from Search, so people look for us by name or by service before they open the map.` : '',
    webP !== null && webP <= -10 ? `Website clicks fell ${Math.abs(Math.round(webP))}%, worth a look at the website button on each listing.` : '',
  ].filter(Boolean).join(' ');

  const tile = (k, note) => `<div class="w13-tile"><div class="slv-eyebrow">${SGO_LBL[k]}</div><div class="w13-val">${sgoNum(sgoN(sgoVal(cur, k)), sgoVal(cur, k) ? sgoSpec(k, main, `${SGO_LBL[k]}, ${scope}`) : null)}</div><div class="slv-note">${sgoArrow(sgoChg(sgoVal(cur, k), sgoVal(prev, k)))} ${prev.maps + prev.search ? 'against the same number of days before' : ''}</div></div>`;
  const c = sgoCols();
  const sal = b => { const t = sgoTotals([b]), o = t.cur, p = t.prev, sp = k => sgoSpec(k, [b], `${SGO_LBL[k]}, ${SGO_NAME[b]}`);
    return `<div class="sgo-fs${extra.includes(b) ? ' extra' : ''}" data-bh data-bh-multi tabindex="0" data-tip="${mkEsc(`${SGO_NAME[b]}: ${sgoN(o.maps + o.search)} views, ${sgoN(o.maps)} on Maps and ${sgoN(o.search)} on Search, ${sgoN(o.calls)} calls, ${sgoN(o.dirs)} directions, ${sgoN(o.web)} website clicks.`)}">
      <div class="sgo-nm">${mkEsc(SGO_NAME[b])}${extra.includes(b) ? '<small>not in the UAE total</small>' : ''} ${sgoArrow(sgoChg(o.maps + o.search, p.maps + p.search))}</div>
      <div class="sgo-fb" aria-hidden="true"><i data-bh-fill style="flex:${o.maps || 0.0001};background:${c.maps}"></i><i style="flex:${o.search || 0.0001};background:${c.search}"></i></div>
      <div class="sgo-fn">${sgoNum(sgoN(o.maps + o.search), sp('seen'))} seen · ${sgoNum(sgoN(o.maps), sp('maps'))} Maps · ${sgoNum(sgoN(o.search), sp('search'))} Search · ${sgoNum(sgoN(o.calls), sp('calls'))} calls · ${sgoNum(sgoN(o.dirs), sp('dirs'))} directions · ${sgoNum(sgoN(o.web), sp('web'))} website</div></div>`; };
  const order = main.slice().sort((a, b) => sgoTotals([b]).cur.seen - sgoTotals([a]).cur.seen);
  const kwSalons = all.filter(b => (D.daily || []).some(r => r[0] === b));
  if (!sgoKwSalon || !kwSalons.includes(sgoKwSalon)) sgoKwSalon = kwSalons.includes('AQ') ? 'AQ' : kwSalons[0];
  const mode = socMode();

  el.innerHTML = `${head}
    <div class="slv-learn sgo-learn"><details class="sgo-ld"${window.matchMedia && matchMedia('(max-width:760px)').matches ? '' : ' open'}><summary>What is this, and why it matters</summary><p><b>What is this?</b> How often each salon's Google listing was shown, where (Maps or Search), and what people did next: call, ask for directions, open the website.</p>
      <p><b>Why it matters.</b> This is the shop window. More views and more calls are new clients before they ever message us. Reviews and photos are what make them tap.</p></details>
      <p class="sgo-watch"><b>What to watch.</b> ${watch}</p></div>
    <div class="w13-tiles sgo-tiles">${['seen', 'calls', 'dirs', 'web'].map(k => tile(k)).join('')}</div>
    <div class="sgo-two">
      <div class="sgo-box">
        <div class="sgo-bt">Views ${mode === 'week' ? 'week by week' : 'each day'}, ${scope}</div>
        <div class="mk-chart-head">${mkModePills('soc', mode, 'socRepaint')}<span class="soc-key"><span><i style="background:${c.search}"></i>Google Search</span><span><i style="background:${c.maps}"></i>Google Maps</span></span></div>
        <div style="position:relative;height:240px"><canvas id="sgoViews"></canvas></div>
      </div>
      <div class="sgo-box">
        <div class="sgo-bt">Where views come from</div>
        <div class="sgo-donutw"><div class="sgo-donut" style="background:conic-gradient(${c.search} 0 ${share.toFixed(2)}%, ${c.maps} 0)" role="img" aria-label="${Math.round(share)}% of views from Search"><span>${sgoNum(sgoN(cur.seen), sgoSpec('seen', main, `Seen on Google, ${scope}`))}<small>views</small></span></div>
          <div class="sgo-dleg"><span><i style="background:${c.search}"></i>Google Search <b>${share.toFixed(1)}%</b> · ${sgoNum(sgoN(cur.search), sgoSpec('search', main, `Seen on Google Search, ${scope}`))}</span>
            <span><i style="background:${c.maps}"></i>Google Maps <b>${(100 - share).toFixed(1)}%</b> · ${sgoNum(sgoN(cur.maps), sgoSpec('maps', main, `Seen on Google Maps, ${scope}`))}</span></div></div>
      </div>
    </div>
    <div class="sgo-two sgo-b">
      <div class="sgo-box">
        <div class="sgo-bt">What people did next ${mode === 'week' ? 'week by week' : 'each day'}</div>
        <div class="mk-chart-head"><span class="soc-key"><span><i style="background:${c.calls}"></i>Calls</span><span><i style="background:${c.dirs}"></i>Directions</span><span><i style="background:${c.web}"></i>Website</span></span></div>
        <div style="position:relative;height:240px"><canvas id="sgoClicks"></canvas></div>
      </div>
      <div class="sgo-box">
        <div class="sgo-bt">Search words</div>
        <div class="sc-seg sgo-kwsal" role="group" aria-label="Salon">${kwSalons.map(b => `<button type="button" class="${b === sgoKwSalon ? 'on' : ''}" onclick="sgoKwPick('${b}')">${mkEsc(SGO_NAME[b])}</button>`).join('')}</div>
        <div id="sgoKwBody">${socTblHtml('sogkw', { rows: [], unit: 'search words', cols: [
          { k: 'kw', l: 'Search word', t: 'txt', raw: r => r.k, disp: r => r.k, cell: r => mkEsc(r.k) },
          { k: 'v', l: 'Impressions', t: 'num', raw: r => r.v, disp: r => (r.v ? sgoN(r.v) : '–'), cell: r => (r.v ? sgoN(r.v) : '<span class="slv-muted">–</span>') }] })}</div>
        <p class="slv-note" id="sgoKwNote"></p>
      </div>
    </div>
    <div class="sgo-box sgo-wide">
      <div class="sgo-bt">Which salon</div>
      ${order.map(sal).join('')}${extra.length ? extra.map(sal).join('') : ''}
    </div>
    <p class="slv-note">Google reports each day about a day late, so the last day with Search numbers is where this ends${D.to ? ` (${mkEsc(socDayY(D.to))})` : ''}. Bahrain has its own row and is not added to the UAE numbers. Tap any number to see the days and salons behind it.</p>
    <a class="sgo-link" href="javascript:void(0)" onclick="showView('reviews')" aria-label="Open Google Reviews"><span><span class="slv-eyebrow">What clients say</span><br><b>Google Reviews</b><br><span class="sgo-ls" id="sgoRvSum">Reviews, ratings, photos and what is waiting for a reply</span></span><span class="sgo-go">Open Google Reviews ›</span></a>`;
  // the two charts
  const cc = c, ds = (rows, list) => list.map(([k, lab]) => ({ label: lab, data: rows.map(r => r[k]), backgroundColor: cc[k], stack: 'v' }));
  const rows = mkBuckets(Object.values(T.by), D.from, D.to, mode, ['maps', 'search', 'calls', 'dirs', 'web']);
  const mk = (id, list) => { const ch = socBarChart(document.getElementById(id), rows, ds(rows, list), true); if (ch) ch.__sgo = true; return ch; };
  socCharts.sgoViews = mk('sgoViews', [['maps', 'Google Maps'], ['search', 'Google Search']]);
  socCharts.sgoClicks = mk('sgoClicks', [['calls', 'Calls'], ['dirs', 'Directions'], ['web', 'Website clicks']]);
  socTblMount();
  sgoKwLoad();
  sgoRvSummary();
}

// The Reviews line at the bottom: real counts, read from the same table Google Reviews reads (head counts only, nothing else).
async function sgoRvSummary() {
  const el = document.getElementById('sgoRvSum'); if (!el) return;
  try {
    const [a, b] = await Promise.all([
      sb.from('google_reviews').select('review_id', { count: 'exact', head: true }),
      sb.from('google_reviews').select('review_id', { count: 'exact', head: true }).eq('replied', false).in('branch', ['Al Quoz, Dubai', 'District 2, Bahrain', 'Khalifa City A, Abu Dhabi', 'Motor City, Dubai', 'Saadiyat, Abu Dhabi'])]);   // a closed salon never waits for a reply
    if (a.error || !a.count) return;
    el.innerHTML = `${sgoN(a.count)} reviews on Google${b && !b.error && b.count ? ` · <b>${sgoN(b.count)} not replied to yet</b>` : ''}`;
  } catch (e) { /* the line stays as it was */ }
}

// Search words for one salon: the months the Period touches (or the latest month held), as a Sheets table.
async function sgoKwLoad() {
  const w = socData.win, key = sgoKwSalon + '|' + w.from + '|' + w.to, note = document.getElementById('sgoKwNote');
  if (!sgoKwData[key]) {
    const req = ++sgoKwReq;
    if (note) note.textContent = 'Loading the search words…';
    try {
      const { data, error } = await sb.rpc('gbp_keywords', { p_branch: sgoKwSalon, p_from: w.from, p_to: w.to });
      if (error || !data) throw error || new Error('no data');
      sgoKwData[key] = data;
      if (req !== sgoKwReq) return;
    } catch (e) { console.error(e); if (note) note.textContent = 'The search words didn’t load.'; return; }
  }
  const d = sgoKwData[key], months = (d.months || []).map(sgoMonth);
  if (socDefs.sogkw) socDefs.sogkw.rows = (d.rows || []).map(r => ({ k: r[0], v: r[1] }));
  if (socTbls.sogkw) socTbls.sogkw.page = 0;
  socTblMount();
  const n = document.getElementById('sgoKwNote');
  if (n) n.textContent = !months.length ? 'No search words held for this salon yet.'
    : `Words people typed on Google before the listing showed, ${months.length > 1 ? months[0] + ' to ' + months[months.length - 1] : months[0]}. Google gives these a month at a time, once the month is over${d.fallback ? ', so this is the latest month held, not the Period' : ''}. A dash is Google hiding a small count.`;
}
function sgoKwPick(b) { sgoKwSalon = b; $$sgo('.sgo-kwsal button').forEach(x => x.classList.toggle('on', x.textContent === SGO_NAME[b])); sgoKwLoad(); }
const $$sgo = s => [...document.querySelectorAll('#soc-google ' + s)];

// The download: the salons, the days and the search words on screen, one sheet each.
window.sgoExport = function () {
  if (!sgoData || !socData) return null;
  const D = sgoData, all = sgoMain().concat(sgoExtra()), T = sgoTotals(sgoMain());
  const salRows = all.map(b => { const t = sgoTotals([b]), o = t.cur, p = t.prev; return { cells: [SGO_NAME[b] + (sgoExtra().includes(b) ? ' (not in the UAE total)' : ''), o.maps + o.search, o.maps, o.search, o.calls, o.dirs, o.web, sgoChg(o.maps + o.search, p.maps + p.search) === null ? null : Math.round(sgoChg(o.maps + o.search, p.maps + p.search) * 10) / 10] }; });
  const dayRows = Object.values(T.by).sort((a, b) => a.date < b.date ? -1 : 1).map(d => ({ cells: [d.date, d.maps + d.search, d.maps, d.search, d.calls, d.dirs, d.web] }));
  const sub = `${socBranch === 'BAH' ? 'Bahrain' : 'UAE Branches'} · ${D.from} to ${D.to}`;
  const num = l => ({ label: l, fmt: 'num' }), txt = l => ({ label: l, fmt: 'text' });
  const sheets = [
    { name: 'By salon', title: 'Google profile by salon', subtitle: sub, blocks: [{ cols: [txt('Salon'), num('Seen on Google'), num('Maps'), num('Search'), num('Calls'), num('Directions'), num('Website clicks'), num('Change in views, %')], rows: salRows }],
      legend: [['Change in views', 'Against the same number of days before the Period.'], ['Seen on Google', 'Maps and Search added together.']] },
    { name: 'By day', title: 'Google profile by day', subtitle: sub, blocks: [{ cols: [txt('Day'), num('Seen on Google'), num('Maps'), num('Search'), num('Calls'), num('Directions'), num('Website clicks')], rows: dayRows }], legend: [] }];
  const kw = socDefs.sogkw && socDefs.sogkw.rows || [];
  if (kw.length) sheets.push({ name: 'Search words', title: 'Search words, ' + SGO_NAME[sgoKwSalon], subtitle: 'Google gives these a month at a time', blocks: [{ cols: [txt('Search word'), num('Impressions')], rows: kw.map(r => ({ cells: [r.k, r.v] })) }], legend: [['Impressions', '0 is Google hiding a small count.']] });
  return { name: ['google-profile', socBranch === 'BAH' ? 'bahrain' : 'uae', D.from, 'to', D.to].join('-'), csv: 0, sheets };
};
