"""Android WebView or isolated WebKit acceptance with synthetic HTTP responses."""
from pathlib import Path
import argparse
import base64
import json
import subprocess
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


parser = argparse.ArgumentParser()
parser.add_argument("--cdp", default="http://127.0.0.1:9222")
parser.add_argument("--adb")
parser.add_argument("--serial")
parser.add_argument("--ios-webkit", action="store_true")
parser.add_argument("--width", type=int, choices=(320, 390, 430, 768), default=390)
parser.add_argument("--live-fuel", action="store_true")
args = parser.parse_args()
if args.ios_webkit:
    if args.adb or args.serial or args.live_fuel:
        parser.error("WebKit is offline only")
elif not args.adb or not (args.serial or "").startswith("emulator-"):
    parser.error("Use a dedicated emulator")
platform = "WebKit" if args.ios_webkit else "Android"
adb = [args.adb, "-s", args.serial]
component = "com.nakgo.app.dev/com.nakgo.app.MainActivity"
project = "https://axkotffqrsddbrazhcwj.supabase.co"
user_id = "00000000-0000-4000-8000-000000000001"
user = {"id": user_id, "email": "nakgo-android@example.invalid",
        "aud": "authenticated", "role": "authenticated",
        "user_metadata": {"display_name": "Android Sentetik", "account_type": "owner"}}
profile = {"id": user_id, "display_name": "Android Sentetik", "account_type": "owner",
           "city": "", "about": "", "phone": ""}


def now(hours=0):
    return (datetime.now(timezone.utc) + timedelta(hours=hours)).isoformat()


def token_part(data):
    return base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip("=")


token = ".".join([token_part({"alg": "HS256", "typ": "JWT"}),
                  token_part({"sub": user_id, "exp": int(time.time()) + 3600,
                              "role": "authenticated"}), "synthetic"])
session = {"access_token": token, "refresh_token": "synthetic", "expires_in": 3600,
           "token_type": "bearer", "user": user}
rows = {}
calls = []
errors = []
foreign_listing = {"id": 881, "owner_id": "00000000-0000-4000-8000-000000000002",
                   "kind": "load", "status": "active", "from_city": "Ankara",
                   "to_city": "Bursa", "vehicle": "Tır", "body": "Tenteli",
                   "cargo": "İletişim test yükü", "loading_text": "Bugün",
                   "amount": 8, "items": [], "created_at": now(),
                   "updated_at": now(), "expires_at": now(6)}


def api(route):
    request = route.request
    target = urlsplit(request.url)
    endpoint = target.path
    method = request.method
    body = request.post_data_json if request.post_data else {}
    headers = {"access-control-allow-origin": "*",
               "access-control-allow-headers": "*",
               "access-control-allow-methods": "*"}
    if method == "OPTIONS":
        return route.fulfill(status=204, headers=headers)
    calls.append(endpoint)
    result = []
    if endpoint == "/auth/v1/token":
        assert body["email"] == user["email"]
        result = session
    elif endpoint == "/auth/v1/user":
        result = user
    elif endpoint == "/auth/v1/logout":
        return route.fulfill(status=204, headers=headers)
    elif endpoint == "/rest/v1/profiles":
        result = [profile]
    elif endpoint == "/rest/v1/rpc/nakgo_app_settings":
        assert method == "POST" and body == {}
        result = {"announcement": "", "maintenance": False, "fuel": None if args.live_fuel else 50}
    elif endpoint.endswith("/nakgo_admin_role"):
        result = False
    elif endpoint.endswith("/nakgo_my_listings"):
        result = list(rows.values())
    elif endpoint in ("/rest/v1/listings", "/rest/v1/rpc/nakgo_public_listings"):
        if method == "POST" and endpoint == "/rest/v1/listings":
            assert body["cargo"] == "Android sentetik ilan"
            rows[882] = {**body, "id": 882, "owner_id": user_id, "status": "active",
                         "created_at": now(), "updated_at": now(), "expires_at": now(6)}
            result = rows[882]
        else:
            result = [foreign_listing, *(row for row in rows.values() if row["status"] == "active")]
    elif endpoint.endswith("/nakgo_listing_set_active"):
        reopen = rows[882]["status"] == "closed"
        assert method == "POST" and body == {"p_id": 882, "p_active": reopen}
        rows[882]["status"] = "active" if reopen else "closed"
        result = rows[882]
    elif endpoint.endswith("/nakgo_listing_contact"):
        assert body["p_id"] == 881 and body["p_channel"] in ("call", "whatsapp")
        calls.append(body["p_channel"])
        result = "+905000000000"
    elif endpoint.endswith("/nakgo_delete_my_account"):
        assert body == {}
        result = None
    elif endpoint not in ("/rest/v1/listing_favorites", "/rest/v1/route_alerts"):
        errors.append(endpoint)
    return route.fulfill(status=200, json=result, headers=headers)


with sync_playwright() as playwright:
    if args.ios_webkit:
        web = Path(__file__).resolve().parents[1] / "ios/App/App/public"
        browser = playwright.webkit.launch()
        context = browser.new_context(viewport={"width": args.width, "height": 640 if args.width == 320 else 844},
                                      has_touch=True, is_mobile=True, service_workers="block",
                                      color_scheme="dark" if args.width == 430 else "light")
        def offline(route):
            u = urlsplit(route.request.url)
            if u.scheme == "https" and u.netloc == "localhost":
                file = (web / (u.path.lstrip("/") or "index.html")).resolve()
                if file.is_relative_to(web) and file.is_file():
                    return route.fulfill(path=file)
            return route.abort()
        context.route("**/*", offline)
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append((error.name, str(error).split("?")[0][:105])))
        page.add_init_script("""window.Capacitor = {getPlatform:()=> 'ios', isNativePlatform:()=>true,
            Plugins:{DevLinks:{openContact:async ({channel,phone})=>{
                if(phone!=='+905000000000'||!['call','whatsapp'].includes(channel)) throw Error('contact');
            }}}}""")
        page.route(project + "/**", api)
        page.goto("https://localhost/")
    else:
        subprocess.run(adb + ["shell", "am", "start", "-W", "-n", component],
                       check=True, capture_output=True)
        browser = playwright.chromium.connect_over_cdp(args.cdp, no_defaults=True)
        context = browser.contexts[0]
        page = context.pages[0]
    assert page.url.startswith("https://localhost/"), page.url
    if not args.ios_webkit:
        page.route(project + "/**", api)
    page.evaluate("""() => {
        localStorage.clear();
        localStorage.setItem('yy-onb','1');
        sessionStorage.setItem('ng-splash','1');
    }""")
    page.reload(wait_until="commit")
    assert page.evaluate("Capacitor.getPlatform()") == ("ios" if args.ios_webkit else "android")
    page.locator('nav [data-t="me"]').click()
    page.locator('[data-auth-open="signin"]').click()
    page.locator("#account-email").fill(user["email"])
    page.locator("#account-password").fill("synthetic-password")
    page.locator("#account-submit").click()
    expect(page.locator("#account-signout")).to_be_visible()
    if args.ios_webkit:
        page.wait_for_load_state("networkidle")
    page.reload(wait_until="commit")
    page.locator('nav [data-t="me"]').click()
    expect(page.locator("#account-signout")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("PASS", platform, "DEV e-posta oturumu ve yeniden açılış", flush=True)

    page.locator('nav [data-t="post"]').click()
    page.locator('[data-pm="load"]').click()
    page.locator("#f").select_option("İstanbul")
    page.locator("#t").select_option("Ankara")
    page.locator("#post-next").click()
    page.locator("#d").fill("Bugün")
    page.locator("#c").fill("Android sentetik ilan")
    page.locator("#w").fill("2")
    page.locator("#post-next").click()
    page.locator("#post-phone").fill("05000000000")
    page.locator("#go").click()
    page.wait_for_function("() => loads.some(item => item.remoteId === 882 && item.mine)")
    page.locator('nav [data-t="own"]').click()
    page.locator('[data-mc="l|882"]').click()
    expect(page.locator('[data-mc="l|882"]')).to_contain_text("Yeniden yayınla")
    assert rows[882]["status"] == "closed"
    if args.ios_webkit:
        page.wait_for_load_state("networkidle")
    page.reload(wait_until="commit")
    page.locator('nav [data-t="own"]').click()
    own = page.locator('[data-mc="l|882"]')
    expect(own).to_contain_text("Yeniden yayınla")
    assert calls.count("/rest/v1/rpc/nakgo_listing_set_active") == 1
    own.click()
    expect(own).to_contain_text("Kapat", ignore_case=True)
    assert rows[882]["status"] == "active"
    assert calls.count("/rest/v1/rpc/nakgo_listing_set_active") == 2
    print("PASS", platform, "DEV ilan açma, kapatma, yenileme ve yeniden yayınlama", flush=True)

    page.locator('nav [data-t="list"]').click()
    page.locator('[data-md="load"]').click()
    page.locator('.load[data-id="881"]').click()
    source = "EPDK fiyatı" if args.live_fuel else "Panel fiyatı"
    expect(page.locator("#sheetBody")).to_contain_text(source, timeout=35000)
    cost = page.locator("#sheetBody .kv").filter(has_text="Tahmini mazot").locator("span").last.inner_text()
    assert "₺" in cost and " L" in cost
    expect(page.locator('.load[data-id="881"] .card-km')).to_contain_text(cost)
    print("PASS", platform, "Ankara-Bursa", source, cost, flush=True)
    expect(page.locator("#call")).to_be_enabled()
    expect(page.locator("#wa")).to_be_enabled()
    for selector, channel in (("#call", "call"), ("#wa", "whatsapp")):
        page.evaluate("""() => {
            window.contactLaunch = 'pending';
            const openContact = Capacitor.Plugins.DevLinks.openContact;
            Capacitor.Plugins.DevLinks.openContact = async details => {
                try {
                    await openContact(details);
                    window.contactLaunch = details.channel;
                } catch (error) {
                    window.contactLaunch = 'failed';
                    throw error;
                }
            };
        }""")
        with page.expect_request(lambda request: request.url.endswith("/nakgo_listing_contact")
                                 and request.method == "POST"
                                 and request.post_data_json["p_channel"] == channel):
            page.locator(selector).evaluate("element => element.click()")
        # ACTION_DIAL / ACTION_VIEW may pause WebView animation frames.
        if not args.ios_webkit:
            subprocess.run(adb + ["shell", "am", "start", "-n", component],
                           check=True, capture_output=True)
        page.wait_for_function("() => window.contactLaunch !== 'pending'", polling=100)
        assert page.evaluate("window.contactLaunch") == channel
        assert page.url == "https://localhost/"
    assert calls.count("call") == calls.count("whatsapp") == 1
    print("PASS", platform, "Ara ve WhatsApp RPC", "mock" if args.ios_webkit else "native", flush=True)

    page.locator("#close").evaluate("element => element.click()")
    page.locator('nav [data-t="me"]').evaluate("element => element.click()")
    expect(page.get_by_role("link", name="Destekten silme talebi")).to_have_attribute(
        "href", "https://nakgo-account-deletion-dev.yagizyedek8.workers.dev/hesap-silme")
    page.locator("#account-delete").evaluate("element => element.click()")
    page.locator("#account-delete-word").fill("tamam")
    page.locator("#account-delete-submit").evaluate("element => element.click()")
    expect(page.locator("#account-delete-feedback")).to_contain_text("SİL")
    assert "/rest/v1/rpc/nakgo_delete_my_account" not in calls
    page.locator("#account-delete-word").fill("SİL")
    page.locator("#account-delete-submit").evaluate("element => element.click()")
    expect(page.locator('[data-auth-open="signin"]')).to_be_visible()
    assert calls.count("/rest/v1/rpc/nakgo_delete_my_account") == 1
    if args.ios_webkit:
        page.wait_for_load_state("networkidle")
    else:
        page.unroute_all(behavior="wait")
    assert not errors, errors
    assert "/rest/v1/rpc/nakgo_app_settings" in calls
    print("PASS", platform, "hesap silme onayı, tek sentetik RPC, çıkış ve destek bağlantısı", flush=True)
    if args.ios_webkit:
        browser.close()
