"""Offline HTML + actual pinned SDK, synthetic Supabase and two isolated DEV origins."""
import base64
import hashlib
import json
import sys
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

base = Path(__file__).parent
sdk = Path(sys.argv[1]).read_bytes()
integrity = "sha384-" + base64.b64encode(hashlib.sha384(sdk).digest()).decode()
project = "https://axkotffqrsddbrazhcwj.supabase.co"
uid = "00000000-0000-4000-8000-000000000001"
user = dict(id=uid, email="normal@example.invalid", role="authenticated", user_metadata={})


def check(browser, surface, mismatch="", role="normal"):
    admin = surface == "admin"
    directory = base / ("admin/site-ops" if admin else "app/site")
    origin = "https://nakgo-" + ("admin-" if admin else "") + "193-dev.yagizyedek8.workers.dev"
    html = (directory/"index.html").read_text("utf8")
    assert integrity in html
    csp = next(line.split(": ",1)[1] for line in (directory/"_headers").read_text("utf8").splitlines()
               if "Content-Security-Policy:" in line)
    calls, errors = [], []
    config = dict(api="v0", surface=surface, enabled=True, marketplaceEnabled=True,
                  url=project, publishableKey="sb_publishable_"+"x"*24)
    if mismatch == "swap":
        config["surface"] = "app" if admin else "admin"
    if mismatch == "project":
        config["url"] = "https://"+"z"*20+".supabase.co"
    if mismatch == "missing":
        del config["surface"]

    def respond(route):
        req = route.request
        path = urlsplit(req.url).path
        headers = {"access-control-allow-origin":origin,"access-control-allow-headers":"*",
                   "access-control-allow-methods":"GET, POST, OPTIONS"}
        if req.url == origin+"/":
            return route.fulfill(body=html,content_type="text/html",headers={"Content-Security-Policy":csp})
        if req.url == origin+"/api/auth/config":
            return route.fulfill(json=config)
        if req.url.startswith("https://cdn.jsdelivr.net/"):
            calls.append("sdk")
            return route.fulfill(body=sdk,content_type="application/javascript",headers=headers)
        if req.url.startswith(project+"/"):
            if req.method == "OPTIONS":
                return route.fulfill(status=204,headers=headers)
            calls.append(path)
            responses = {"/auth/v1/user":user, "/rest/v1/profiles":[dict(id=uid,account_type="owner",
                         display_name="Test",city="",phone="",about="")], "/rest/v1/rpc/nakgo_admin_role":role=="admin",
                         "/rest/v1/rpc/nakgo_admin_tools":{"items":[],"total":0},
                         "/rest/v1/rpc/nakgo_app_settings":dict(maintenance=False,announcement="",fuel=50)}
            return route.fulfill(json=responses.get(path,[]),headers=headers)
        return route.abort()

    page = browser.new_page(service_workers="block")
    page.route("**/*",respond)
    page.on("pageerror",lambda e:errors.append(e.name))
    session = dict(user=user,access_token="synthetic",expires_at=4102444800,
                   expires_in=3600,refresh_token="synthetic",token_type="bearer")
    page.add_init_script("localStorage.setItem('yy-onb','1');sessionStorage.setItem('ng-splash','1');")
    if role != "guest":
        page.add_init_script("localStorage.setItem('ng-auth-axkotffqrsddbrazhcwj',"+json.dumps(json.dumps(session))+");")
    page.goto(origin+"/")
    page.wait_for_function("() => !nakgoAuth.booting()",timeout=8000)
    if mismatch:
        assert not calls and not page.evaluate("nakgoAuth.snapshot().ready")
    elif role == "guest":
        page.wait_for_function("() => nakgoAuth.snapshot().ready",timeout=8000)
        page.wait_for_load_state("networkidle")
        assert not any("nakgo_admin_" in p or p.endswith(("/profiles","/nakgo_my_listings")) for p in calls)
        if admin:
            expect(page.locator("#admin-login-form")).to_be_visible()
            assert not page.locator("#admin-open,[data-admin-section]").count()
        else:
            assert "/rest/v1/rpc/nakgo_public_listings" in calls
    elif admin and role == "admin":
        expect(page.locator('[data-admin-section="overview"]')).to_be_visible(timeout=8000)
        page.wait_for_load_state("networkidle")
        assert calls.index("/rest/v1/rpc/nakgo_admin_role") < calls.index("/rest/v1/rpc/nakgo_admin_tools")
        assert not page.locator('[data-admin-do="grant_admin"]').count()
    elif admin:
        expect(page.get_by_text("Bu hesap yönetici değil",exact=True)).to_be_visible(timeout=8000)
        assert "/rest/v1/rpc/nakgo_admin_role" in calls
        assert not page.locator("#admin-open,[data-admin-section]").count()
        assert not any("nakgo_admin_" in p and not p.endswith("_role") for p in calls)
    else:
        page.locator('nav [data-t="me"]').click(timeout=8000)
        expect(page.locator("#account-signout")).to_be_visible(timeout=8000)
        assert not any("nakgo_admin_" in p for p in calls)
        assert page.evaluate("typeof renderAdminHost === 'undefined' && !nakgoAuth.adminRole")
    assert not errors,errors
    page.close()
    print(surface,mismatch or role, "PASS",flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for surface in ("app","admin"):
        for role in ("guest","admin"):
            check(browser,surface,role=role)
        for fault in ("","swap","project","missing"):
            check(browser,surface,fault)
    browser.close()
