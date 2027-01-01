"""Ephemeral #203 + isolated SMS UI. No generated site or external requests."""
import base64
import hashlib
import json
import re
import time
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[2]
sms = Path(__file__).resolve().parent
origin = "https://localhost"
project = "https://axkotffqrsddbrazhcwj.supabase.co"
uid = "00000000-0000-4000-8000-000000000001"
phone = "+905000000001"
sdk = (root / "www/supabase.js").read_bytes()


def section(text, start, end):
    first = text.index(start)
    return text[first:text.index(end,first)]


def once(before,after):
    global html
    assert html.count(before)==1, "Unexpected #203 source"
    html = html.replace(before,after)


cloud, card = (sms/"phone.js.txt").read_text("utf8"), (sms/"form.js.txt").read_text("utf8")
html = (root/"index.html").read_text("utf8")
assert "sha384-"+base64.b64encode(hashlib.sha384(sdk).digest()).decode() in html
once("state.user = {id:user.id, email:user.email || ''};",
     section(cloud,"state.user = {id:user.id,", "\n"))
once("if (config.api === 'v0')", "const archiveDev = config.url === '"+project+"';\n"+
     section(cloud,"state.phoneRehearsal =", "async function phoneOtp(")+"if (config.api === 'v0')")
once("async function signIn(email,password)", cloud[cloud.index("async function phoneOtp("):]+
     "async function signIn(email,password)")
once("return {apiMode:currentApi,", "return {phoneOtp,apiMode:currentApi,")
once(section(html,'<div class="account-id">','<p id="account-status"'),
     section(card,'<div class="account-id">','let smsRetryAt ='))
end = "if(!['signin','signup','recover','password','profile','change'].includes(kind))"
once(section(html,"function openAuth(kind=",end),card[card.index("let smsRetryAt ="): ])


def encode(obj):
    return base64.urlsafe_b64encode(json.dumps(obj).encode()).decode().rstrip("=")


def run(browser, mode, failure=None):
    linked = mode=="link"
    user = dict(id=uid,email="test@example.invalid",role="authenticated",is_anonymous=False)
    jwt = ".".join([encode(dict(alg="HS256")),encode(dict(sub=uid,exp=int(time.time())+3600)),"test"])
    session = dict(user=user, access_token=jwt, refresh_token="synthetic", token_type="bearer",
                   expires_in=3600,expires_at=int(time.time())+3600)
    sent, checks, errors = [], [], []
    page = browser.new_page(service_workers="block",viewport=dict(width=375,height=812))
    page.set_default_timeout(5500)
    page.on("pageerror",lambda e:errors.append(e.name))
    page.add_init_script("localStorage.setItem('yy-onb','1');sessionStorage.setItem('ng-splash','1')")
    if linked:
        page.add_init_script("if(!sessionStorage.seeded){sessionStorage.seeded='1';localStorage.setItem('ng-auth-axkotffqrsddbrazhcwj',"+json.dumps(json.dumps(session))+");}")

    def respond(route):
        r = route.request
        u = urlsplit(r.url)
        headers = {"access-control-allow-origin":origin,"access-control-allow-headers":"*",
                   "access-control-allow-methods":"GET,POST,PUT,OPTIONS"}
        def answer(data,status=200):
            return route.fulfill(json=data,status=status,headers=headers)
        if r.url==origin+"/":
            return route.fulfill(body=html,content_type="text/html")
        if r.url==origin+"/api/auth/config":
            return answer(dict(enabled=True,api="v0",marketplaceEnabled=True,url=project,phoneAuth=mode,
                               publishableKey="sb_publishable_"+"x"*24))
        if r.url.startswith("https://cdn.jsdelivr.net/npm/@supabase/"):
            return route.fulfill(body=sdk,content_type="application/javascript",headers=headers)
        if not r.url.startswith(project+"/"):
            return route.abort()
        if r.method=="OPTIONS":
            return route.fulfill(status=204,headers=headers)
        if u.path=="/auth/v1/user" and r.method=="GET":
            return answer(user)
        if u.path=="/auth/v1/logout" and r.method=="POST":
            assert u.query=="scope=local"
            return route.fulfill(status=204,headers=headers)
        if u.path=="/rest/v1/profiles" and r.method=="GET":
            return answer([dict(id=uid,account_type="carrier",phone="05000000002",display_name="Test")])
        if u.path in ("/rest/v1/listings","/rest/v1/route_alerts","/rest/v1/listing_favorites") and r.method=="GET":
            return answer([])
        if u.path in ("/rest/v1/rpc/nakgo_my_listings","/rest/v1/rpc/nakgo_public_listings"):
            return answer([])
        if u.path=="/rest/v1/rpc/nakgo_app_settings":
            return answer(dict(announcement="",maintenance=False,fuel=50))
        if (u.path,r.method)==(("/auth/v1/user","PUT") if linked else ("/auth/v1/otp","POST")):
            body=r.post_data_json
            assert body["phone"]==phone
            if not linked:
                assert body["create_user"] is (mode=="sms-register") and body["channel"]=="sms"
            sent.append(True)
            if failure:
                return answer(dict(code=failure,msg="unavailable"),429 if failure=="quota" else 422)
            return answer(user if linked else {})
        if u.path=="/auth/v1/verify" and r.method=="POST":
            body=r.post_data_json
            assert body["phone"]==phone and body["type"]==("phone_change" if linked else "sms")
            checks.append(True)
            if body["token"]!="123456" or len(checks)>3:
                return answer(dict(code="otp_expired" if len(checks)>1 else "validation_failed",msg="invalid"),403)
            user.update(phone=phone[1:],phone_confirmed_at="2026-01-01T00:00:00Z")
            return answer(session)
        errors.append(u.path)
        return route.abort()

    page.route("**/*",respond)
    page.goto(origin+"/")
    page.wait_for_function("() => nakgoAuth.snapshot().ready && nakgoAuth.snapshot().checked")
    page.locator('nav [data-t="me"]').click()
    page.locator('[data-auth-open="'+("link-phone" if linked else "signin")+'"]').click()
    submit=page.locator("#account-submit")
    number=page.locator("#sms-phone")
    number.fill("0212 000 00 01")
    submit.click()
    expect(page.locator("#account-feedback")).to_contain_text("cep telefonu")
    assert not sent
    number.fill("0500 000 00 01")
    submit.click()
    if failure:
        expect(page.locator("#account-feedback")).to_contain_text("Kod gönderilemedi")
        expect(page.locator("#sms-step")).to_be_hidden()
        assert not checks
    else:
        code=page.locator("#sms-code")
        for token in ["000000","111111"]:
            code.fill(token)
            submit.click()
            expect(code).to_have_value("")
            expect(page.locator("#account-feedback")).to_contain_text("Kod doğrulanamadı")
            assert not page.evaluate("nakgoAuth.snapshot().user?.verifiedPhone")
        code.fill("123456")
        submit.click()
        page.wait_for_function("() => nakgoAuth.snapshot().user?.verifiedPhone && nakgoAuth.snapshot().profile")
        expect(page.locator("#sheet")).not_to_have_class(re.compile(r"\bopen\b"))
        assert page.evaluate("nakgoAuth.snapshot().user.id") == uid
        assert page.evaluate("nakgoAuth.snapshot().profile.phone")=="05000000002"
        assert await_reject(page,uid if linked else None)
        assert len(checks)==3
        page.wait_for_load_state("networkidle")
        page.reload()
        page.wait_for_function("() => nakgoAuth.snapshot().profile")
        assert page.evaluate("nakgoAuth.snapshot().user.id") == uid
        page.locator('nav [data-t="me"]').click()
        page.locator('#account-signout').click()
        page.wait_for_function("() => !nakgoAuth.snapshot().user && !nakgoAuth.snapshot().profile")
        page.reload()
        page.wait_for_function("() => nakgoAuth.snapshot().ready && nakgoAuth.snapshot().checked")
        assert not page.evaluate("nakgoAuth.snapshot().user || nakgoAuth.snapshot().profile")
    assert len(sent)==1 and not errors, errors
    page.close()
    print(mode,failure or "verified", "PASS", flush=True)


def await_reject(page,account):
    return page.evaluate("account => nakgoAuth.phoneOtp('+905000000001',account,'123456').then(()=>false,()=>true)",account)


with sync_playwright() as pw:
    for engine in [pw.chromium,pw.webkit]:
        browser = engine.launch()
        for mode,failure in [("sms",None),("link",None),("sms-register",None),("link","phone_exists"),("sms","quota")]:
            run(browser, mode, failure)
        browser.close()
