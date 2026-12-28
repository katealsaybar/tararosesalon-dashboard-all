/* THE DATABASE LIBRARY, LOADED SO A PAGE CANNOT STICK ON LOADING (Kate, 28 Dec 2026: "ok pls", after the holiday waiting list stuck on a phone)
   Each page used to fetch supabase-js from another company's server under an address that had to be downloaded again even inside the dashboard. When that
   download failed, the page said Loading for good. Put this file where that script tag was, before auth.js:
     <script src="/js/db-lib.js?v=1396c9cc"></script>
   1. Inside the dashboard: the very copy the dashboard has just loaded, so the browser already holds it.
   2. Opened by itself: our own copy (vendor/supabase), from the same place the page came from.
   3. If the first one fails, the other place is tried. If both fail, the page says so and offers Try again.
   document.write is on purpose: it keeps the order, so everything after this tag can use window.supabase at once, as before.
   To move to a newer version: add the file to vendor/supabase, change V here, and change the 2.118.0 addresses in index.html and the other pages with it. */
(function () {
  if (window.supabase && window.supabase.createClient) return;
  var V = '2.118.0', OWN = '/vendor/supabase/supabase-js-' + V + '.js', CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@' + V, first = OWN, second = CDN;
  try {
    var up = window.parent !== window && window.parent.supabase && window.parent.document.querySelector('script[src*="supabase-js"]');
    if (up) { first = up.src; second = OWN; }
  } catch (e) { /* a frame on someone else's page: load our own copy */ }
  window.__trsLib = {
    need: function () { return !(window.supabase && window.supabase.createClient); },
    fail: function () {
      var d = document.createElement('div');
      d.setAttribute('role', 'alert');
      d.style.cssText = 'position:fixed;z-index:2147483000;left:12px;right:12px;top:16px;max-width:420px;margin:0 auto;padding:18px;border-radius:12px;border:1px solid #B3261E;background:#fff;color:#1A1A1A;font:16px/1.5 Inter,system-ui,sans-serif;text-align:center;visibility:visible;box-shadow:0 10px 28px -8px rgba(0,0,0,.4)';
      d.innerHTML = 'This page did not load. Check your connection and try again.<br><button type="button" style="min-height:44px;margin-top:10px;padding:0 20px;border:0;border-radius:999px;background:#2D2E37;color:#fff;font:600 15px Inter,system-ui,sans-serif;cursor:pointer">Try again</button>';
      d.querySelector('button').onclick = function () { location.reload(); };
      document.documentElement.appendChild(d);
    }
  };
  var tag = function (src) { return '<script src="' + src + '"><\/script>'; };
  window.__trsLib.second = tag(second);
  document.write(tag(first) +
    '<script>if(__trsLib.need())document.write(__trsLib.second)<\/script>' +
    '<script>if(__trsLib.need())__trsLib.fail()<\/script>');
})();
