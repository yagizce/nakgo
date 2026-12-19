"""Offline checks. No Supabase or provider traffic."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=os.getenv('NAKGO_BROWSER_CHANNEL') or None)
    page = browser.new_page(viewport={'width':360,'height':780},service_workers='block')
    page.set_default_timeout(4000)
    html = (Path(__file__).resolve().parents[1]/'index.html').read_text(encoding='utf8')
    page.route('**/*', lambda route: route.fulfill(content_type='text/html',body=html)
               if route.request.url in ('http://localhost/','http://admin.localhost/') else route.abort())
    page.add_init_script("sessionStorage.setItem('ng-splash','1');localStorage.setItem('yy-onb','1')")
    page.goto('http://localhost/')
    page.evaluate("""() => {
        nakgoAuth.snapshot=()=>({enabled:true,ready:true,smsOnly:true});
        nakgoAuth.phoneOtp=async()=>{};
        openAuth('signin');
    }""")
    page.fill('#sms-phone','0500 123 45 67')
    page.click('#account-submit')
    page.click('#sms-edit')
    expect(page.locator('#account-submit')).to_be_disabled()
    expect(page.locator('#account-submit')).to_contain_text('Yeniden gönder')
    page.reload()
    page.evaluate("""() => {
        nakgoAuth.snapshot=()=>({enabled:true,ready:true,phoneAuth:'link',user:{id:'old'},phoneRehearsal:true,siteKey:'sample'});
        window.turnstile={render:(el,options)=>{window.challenge=options.callback;return 'mock'}};
        nakgoAuth.phoneOtp=async(number,id,code,challenge)=>{
            if(challenge!=='sample'||id!=='old'||code!==undefined)throw Error();
            return {rehearsal:true};
        };
        openAuth('link-phone');
    }""")
    page.fill('#sms-phone','0500 123 45 67')
    expect(page.locator('#account-submit')).to_be_disabled()
    page.wait_for_function('typeof window.challenge==="function"')
    page.evaluate("window.challenge('sample')")
    page.click('#account-submit')
    expect(page.locator('#account-feedback')).to_contain_text('telefon bağlanmadı')
    expect(page.locator('#sms-step')).to_be_hidden()
    page.goto('http://admin.localhost/')
    page.evaluate("""async () => {
        nakgoMarket.active=()=>true;
        nakgoAdminAccess.checked=()=>true;
        nakgoAdminAccess.isAdmin=()=>true;
        nakgoAuth.snapshot=()=>({enabled:true,ready:true,smsBalance:true});
        nakgoAuth.smsBalance=async()=>({capacity:5000,remaining:1000});
        nakgoAuth.adminPage=async(section)=>section==='overview'?{}:[];
        await openAdminPanel();
    }""")
    expect(page.locator('.adm-pill.warn').first).to_contain_text('Düşük')
    page.evaluate('nakgoAuth.smsBalance=async()=>({capacity:5000,remaining:500})')
    page.click('#admin-refresh')
    expect(page.locator('.adm-pill.bad').first).to_contain_text('Kritik')
    browser.close()
    print('SMS resend and DEV admin thresholds OK')
