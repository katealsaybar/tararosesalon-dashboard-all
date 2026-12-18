/* The shared Why wall (audit ALD Batch 3, X1, Kate 23 Oct 2026). One block at the top of a page: up to three lines (why this page, why now, if we do
   nothing), then one "This week" line with the one thing to do. Marketing Spend drew its own first; this is the same look for every other page, so a
   page gives its sentences and nothing else.

     whyWall([['Why this page', '...'], ['Why now', '...'], ['If we do nothing', '...']], 'One action, who, by when.')
     whyFoot()   the access sentence that used to open the page, reworded, for the foot

   Printed prompt only: nothing here is saved. The caller escapes anything that came from data; the sentences written in code are plain text. */
function whyWallEsc(s) {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function whyWall(items, thisWeek) {
  const list = (items || []).filter(it => it && it[1]);
  // The 'This week.' line is no longer drawn on any page (Kate, 20 Nov 2026, third time: "unnecessary"). The second argument is kept so the pages that still pass it keep working.
  if (!list.length) return '';
  const cells = list.map((it, i) =>
    `<div class="why-wall-i"><div class="why-wall-n">0${i + 1}</div><div class="why-wall-t">${whyWallEsc(it[0])}</div><div class="why-wall-b">${whyWallEsc(it[1])}</div></div>`).join('');
  // Folded by default (Kate, 18 Dec 2026: "naka hide by default tapos i collapse na lang as needed", every page). The section stays the same hook for the page
  // guide and the On this page nav; the three lines sit inside a closed <details> and open with one tap on the row.
  const hint = list.slice(1).map(it => whyWallEsc(it[0])).join(' &middot; ');
  return `<section class="why-wall" aria-label="Why this page">`
    + `<details class="why-wall-d"><summary><span class="why-wall-k">${whyWallEsc(list[0][0])}</span>`
    + (hint ? `<span class="why-wall-h">${hint}</span>` : '') + `</summary>`
    + (cells ? `<div class="why-wall-g" style="--wn:${list.length}">${cells}</div>` : '')
    + `</details></section>`;
}

// Printing and saving a page as PDF would drop the folded lines: open every Why wall while printing, then put them back as they were.
(function () {
  if (typeof window === 'undefined' || window.__whyWallPrint) return;
  window.__whyWallPrint = true;
  let was = [];
  window.addEventListener('beforeprint', () => {
    was = Array.prototype.filter.call(document.querySelectorAll('details.why-wall-d'), d => !d.open);
    was.forEach(d => { d.open = true; });
  });
  window.addEventListener('afterprint', () => { was.forEach(d => { d.open = false; }); was = []; });
})();

// The sentence that used to open Podium Race, Quadrant, 13 Week and Benchmarks ("Dashboard sign-ins are for coordinators...").
function whyFoot() {
  return `<p class="why-foot">Stylists see their own numbers in My Numbers.</p>`;
}
