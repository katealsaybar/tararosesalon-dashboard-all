"""League standings renderer (Kate, 21 Dec 2026).

Replaces the Browserless calls (Make PDF / Make PNG) of the n8n run "League PDFs to dashboard".
Reads the HTML of the three leagues from public.league_render_queue, draws a PDF and a PNG of each with Chrome and uploads them to
the private Storage bucket league-files, folder latest/, overwriting the last run (same names as before: stylists|juniors|beauticians .pdf|.png).

Settings are the ones the old n8n nodes used:
  PDF: A4, landscape, print backgrounds, page size from the CSS, wait until the network is idle.
  PNG: viewport 1123 x 794 at 2x, wait until the network is idle.

Needs two environment variables (GitHub secrets in the Action): SUPABASE_URL and SUPABASE_SERVICE_KEY.
Never prints the HTML (staff names and numbers) or the key. A league that fails to draw stops the run with an error, and nothing of
that league is uploaded (its old files stay), so a half-new pair is not left behind.
"""
import os
import sys
import json
import urllib.request
import urllib.error

from playwright.sync_api import sync_playwright

URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
KEY = os.environ.get("SUPABASE_SERVICE_KEY", "")
BUCKET = "league-files"
LEAGUES = ("stylists", "juniors", "beauticians")


def call(method, path, body=None, headers=None):
    h = {"apikey": KEY, "Authorization": "Bearer " + KEY}
    h.update(headers or {})
    req = urllib.request.Request(URL + path, data=body, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def upload(name, data, mime):
    status, body = call(
        "POST",
        "/storage/v1/object/%s/latest/%s" % (BUCKET, name),
        data,
        {"Content-Type": mime, "x-upsert": "true"},
    )
    if status not in (200, 201):
        raise RuntimeError("upload %s failed: HTTP %s %s" % (name, status, body[:200].decode("utf-8", "replace")))
    print("uploaded", name, len(data), "bytes")


def main():
    if not URL or not KEY:
        sys.exit("SUPABASE_URL and SUPABASE_SERVICE_KEY must be set")

    status, body = call("GET", "/rest/v1/league_render_queue?select=key,synced,html")
    if status != 200:
        sys.exit("could not read league_render_queue: HTTP %s" % status)
    rows = {r["key"]: r for r in json.loads(body)}
    todo = [k for k in LEAGUES if k in rows]
    if not todo:
        sys.exit("league_render_queue is empty")
    print("leagues to draw:", ", ".join(todo))

    failed = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for key in todo:
            row = rows[key]
            try:
                ctx = browser.new_context(viewport={"width": 1123, "height": 794}, device_scale_factor=2)
                page = ctx.new_page()
                page.set_content(row["html"], wait_until="networkidle", timeout=60000)
                page.evaluate("document.fonts.ready")
                pdf = page.pdf(format="A4", landscape=True, print_background=True, prefer_css_page_size=True)
                png = page.screenshot(type="png")
                ctx.close()
                if len(pdf) < 10000 or len(png) < 10000:  # the real files are 200 KB and more; a blank page is far smaller
                    raise RuntimeError("file too small (pdf %d, png %d), not uploading" % (len(pdf), len(png)))
                upload(key + ".pdf", pdf, "application/pdf")
                upload(key + ".png", png, "image/png")
            except Exception as e:  # keep going so one bad league does not block the others
                print("FAILED", key, "-", e)
                failed.append(key)
        browser.close()

    if failed:
        sys.exit("failed: " + ", ".join(failed))
    print("done")


if __name__ == "__main__":
    main()
