"""Check the public request path without sending email or touching an account."""
import argparse
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

site = Path(__file__).parent / "site"
origin = "https://nakgo-account-deletion-dev.yagizyedek8.workers.dev"
files = {"/hesap-silme": "hesap-silme.html", "/hesap-silme.css": "hesap-silme.css"}
parser = argparse.ArgumentParser()
parser.add_argument("--dev", action="store_true")
dev = parser.parse_args().dev
headers = dict(line.strip().split(": ", 1) for line in
               (site / "_headers").read_text("utf8").splitlines()[1:] if line.strip())
assert {f.name for f in site.iterdir()} == set(files.values()) | {"_headers"}

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for width, theme in [(320, "light"), (390, "dark"), (1280, "light")]:
        page = browser.new_page(viewport={"width": width, "height": 800},
                                color_scheme=theme, service_workers="block")
        seen, errors = set(), []

        def handle(route):
            req = route.request
            path = urlsplit(req.url).path
            if req.method != "GET" or path not in files or req.url != origin + path:
                errors.append("Unexpected request")
                return route.abort()
            seen.add(path)
            if dev:
                return route.continue_()
            route.fulfill(path=site / files[path], headers=headers)

        page.route("**/*", handle)
        page.on("pageerror", lambda error: errors.append(str(error)))
        responses = []
        page.on("response", lambda response: responses.append(response))
        page.goto(origin + "/hesap-silme", wait_until="load")
        assert page.url == origin + "/hesap-silme" and seen == set(files)
        assert len(responses) == 2
        for response in responses:
            assert response.status == 200
            path = urlsplit(response.url).path
            assert response.text().replace("\r\n", "\n") == (site / files[path]).read_text("utf8")
            for name, value in headers.items():
                assert response.header_value(name) == value, name
        assert page.locator("script,form,iframe,input").count() == 0
        text = page.locator("main").inner_text()
        for term in ("NakGo", "giriş yapman gerekmez", "destek@nakgolojistik.com",
                     "Hangi veriler silinir?", "1 yıl", "SMS kodu", "doğrular"):
            assert term in text, term
        link = page.get_by_role("link", name="E-postayla hesap silme talebi aç")
        assert link.is_visible() and link.bounding_box()["height"] >= 44
        uri = urlsplit(link.get_attribute("href"))
        assert uri.scheme == "mailto" and uri.path == "destek@nakgolojistik.com"
        assert not uri.netloc and not uri.fragment
        assert parse_qs(uri.query, keep_blank_values=True) == {"subject": ["NakGo hesap silme talebi"]}
        page.keyboard.press("Tab")
        assert link.evaluate("a => document.activeElement === a")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not page.context.cookies() and not errors, errors
        page.close()
        print("DEV" if dev else "local", width, theme, "PASS")
    browser.close()
