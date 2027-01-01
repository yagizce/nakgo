"""Local preview only. Reject all network requests outside the three fixtures."""
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
origin = "https://localhost/"
notice = origin + "privacy-rehearsal/gizlilik.html"
site = root / "account-deletion-dev/site"
css = site / "hesap-silme.css"
deletion = origin + "account-deletion-dev/site/hesap-silme.html"
files = {notice: root / "privacy-rehearsal/gizlilik.html", deletion: site / "hesap-silme.html",
         origin + "account-deletion-dev/site/hesap-silme.css": css, origin + "hesap-silme.css": css}
headers = dict(line.strip().split(": ", 1) for line in
               (site / "_headers").read_text("utf8").splitlines()[1:] if line.strip())
assert "frame-ancestors 'none'" in headers["Content-Security-Policy"]
with sync_playwright() as pw:
    for engine in (pw.chromium, pw.webkit):
        browser = engine.launch()
        for width in (320, 390, 1280):
            for theme in ("light", "dark"):
                page = browser.new_page(viewport=dict(width=width,height=780),color_scheme=theme,service_workers="block")
                errors = []
                def handler(route):
                    req = route.request
                    if req.url not in files or req.method != "GET":
                        errors.append("unexpected request")
                        return route.abort()
                    route.fulfill(path=files[req.url], headers=headers)
                page.route("**/*",handler)
                page.on("pageerror",lambda _:errors.append("script error"))
                page.goto(notice)
                for url in (notice,deletion):
                    assert page.url == url
                    assert page.locator("html").get_attribute("lang") == "tr"
                    assert page.locator("h1").count() == 1
                    assert not page.locator("input,form,iframe,script,img").count()
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth && !!document.styleSheets[0].cssRules.length")
                    assert page.evaluate("!localStorage.length && !sessionStorage.length")
                    assert not page.context.cookies() and not errors, errors
                    mail = page.locator('a[href^="mailto:"]')
                    assert mail.get_attribute("href").startswith("mailto:destek@nakgolojistik.com?subject=")
                    assert mail.bounding_box()["height"] >= 44
                    if url == notice:
                        text = page.locator("main").inner_text()
                        for term in ("Yayıma kapalı","Veri sorumlusu","hukuki sebepler","yurt dışına aktarım","madde 11","30 gün","6 saat"):
                            assert term in text
                        page.get_by_role("link",name="Hesap silme talebi").click()
                page.close()
                print(engine.name,width,theme,"PASS")
        browser.close()
