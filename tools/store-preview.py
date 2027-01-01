"""Capture local mobile previews, without credentials or external traffic."""
import argparse
import base64
import json
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
uid = "00000000-0000-4000-8000-000000000001"
user = dict(id=uid, email="preview@example.invalid", role="authenticated", aud="authenticated",
            user_metadata=dict(account_type="carrier"))


def encode(value):
    return base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip("=")


def session():
    jwt = ".".join([encode(dict(alg="HS256", typ="JWT")),
                    encode(dict(sub=uid, exp=int(time.time())+3600, role="authenticated")), "preview"])
    return dict(user=user, access_token=jwt, token_type="bearer", expires_in=3600, refresh_token="preview")


def listings():
    examples = [("Ankara","Bursa","Paletli seramik",18,"Tır","Tenteli"),
                ("İzmir","Antalya","Paketli gıda",8,"Kamyon","Kapalı"),
                ("Konya","Mersin","Makine parçası",12,"Tır","Açık"),
                ("Bursa","Kocaeli","Otomotiv yedek parça",7,"Kamyon","Kapalı")]
    result = []
    for i, (a,b,c,w,v,d) in enumerate(examples):
        created = datetime.now(timezone.utc)-timedelta(minutes=18+i*44)
        result.append(dict(id=881-i, owner_id="00000000-0000-4000-8000-000000000002",
                           kind="load", status="active", from_city=a, to_city=b, cargo=c, amount=w,
                           vehicle=v, body=d, items=[], loading_text="Bugün", created_at=created.isoformat(),
                           updated_at=created.isoformat(), expires_at=(created+timedelta(hours=6)).isoformat()))
    return result


def capture(browser, name, width, height, scale):
    android = name == "Android"
    web = root / ("android/app/src/main/assets/public" if android else "ios/App/App/public")
    out = args.output / name
    out.mkdir(parents=True, exist_ok=True)
    errors = []
    responses = {"/auth/v1/token": session(), "/auth/v1/user": user, "/rest/v1/profiles": [
        dict(id=uid, display_name="Örnek", account_type="carrier", city="", about="", phone="")],
        "/rest/v1/rpc/nakgo_app_settings": dict(announcement="", maintenance=False, fuel=50),
        "/rest/v1/rpc/nakgo_admin_role": False, "/rest/v1/rpc/nakgo_my_listings": [],
        "/rest/v1/listings": listings(), "/rest/v1/rpc/nakgo_public_listings": listings(),
        "/rest/v1/listing_favorites": [], "/rest/v1/route_alerts": []}

    def local(route):
        url = urlsplit(route.request.url)
        if url.netloc == "localhost":
            file = (web / (url.path.lstrip("/") or "index.html")).resolve()
            if file.is_relative_to(web) and file.is_file():
                return route.fulfill(path=file)
        if url.netloc == "axkotffqrsddbrazhcwj.supabase.co":
            headers = {"access-control-allow-origin":"https://localhost", "access-control-allow-headers":"*",
                       "access-control-allow-methods":"GET, POST, OPTIONS"}
            if route.request.method == "OPTIONS":
                return route.fulfill(status=204, headers=headers)
            if url.path in responses:
                return route.fulfill(json=responses[url.path], headers=headers)
            errors.append(url.path)
        return route.abort()

    context = browser.new_context(viewport=dict(width=width,height=height), device_scale_factor=scale,
                                  locale="tr-TR", is_mobile=True, has_touch=True, service_workers="block")
    context.route("**/*",local)
    page = context.new_page()
    page.set_default_timeout(9500)
    page.on("pageerror",lambda error: errors.append(error.name))
    page.add_init_script("""localStorage.setItem('yy-onb','1');sessionStorage.setItem('ng-splash','1');
        window.Capacitor={isNativePlatform:()=>true};""")
    page.goto("https://localhost/")

    def shot(label):
        page.wait_for_timeout(900)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not re.search(r"@|[0-9]{10}|Sentetik|example.invalid|Örnek|Yükleniyor",page.locator("body").inner_text())
        page.screenshot(path=out/(label+".png"),animations="disabled")

    page.locator('nav [data-t="me"]').click()
    page.locator('[data-auth-open="signin"]').click()
    page.locator("#account-email").fill(user["email"])
    page.locator("#account-password").fill("synthetic-preview")
    page.locator("#account-submit").click()
    expect(page.locator("#account-signout")).to_be_visible()
    page.locator('nav [data-t="list"]').click()
    page.locator('[data-md="load"]').click()
    listing = page.locator('.load[data-id="881"]')
    expect(listing.locator(".card-km")).to_contain_text("₺")
    page.wait_for_timeout(2600)
    shot("01-ilanlar")
    page.locator('[data-md="load"]').evaluate("e=>e.scrollIntoView({block:'start'})")
    shot("02-yukler")
    listing.click()
    expect(page.locator("#sheetBody")).to_contain_text("Tahmini mazot")
    shot("03-detay")
    page.locator("#close").click()
    page.locator('nav [data-t="post"]').click()
    page.locator('[data-pm="load"]').click()
    page.locator("#f").select_option("İstanbul")
    page.locator("#t").select_option("Ankara")
    page.locator("#t").blur()
    if name == "Android":
        page.locator('[data-pm="load"]').evaluate("e=>e.scrollIntoView({block:'start'})")
    shot("04-rota")
    page.locator("#post-next").click()
    page.locator("#d").fill("Yarın sabah")
    page.locator("#c").fill("Paletli seramik")
    page.locator("#w").fill("18")
    page.locator("#w").blur()
    shot("05-yuk")
    assert not errors, errors
    context.close()
    print(name, "PASS", flush=True)


with sync_playwright() as pw:
    chrome = pw.chromium.launch()
    capture(chrome,"Android",405,720,8/3)
    chrome.close()
    safari = pw.webkit.launch()
    capture(safari,"iPhone",440,956,3)
    capture(safari,"iPad",1032,1376,2)
    safari.close()
