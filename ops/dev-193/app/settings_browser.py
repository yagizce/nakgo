from playwright.sync_api import sync_playwright,expect
from pathlib import Path
html=Path('site/index.html').read_text('utf8')
url='https://nakgo-193-dev.yagizyedek8.workers.dev/'
csp=next(l.split(': ',1)[1] for l in Path('site/_headers').read_text('utf8').splitlines() if l.strip().lower().startswith('content-security-policy:'))
with sync_playwright() as p:
 b=p.chromium.launch()
 for width in [390,1280]:
  t=b.new_page(viewport={'width':width,'height':844})
  errors=[]
  t.on('pageerror',lambda e:errors.append(str(e)))
  t.route('**/*',lambda r:r.fulfill(status=200,headers={'Content-Security-Policy':csp},body=html,content_type='text/html') if r.request.url==url else r.abort())
  t.goto(url)
  t.wait_for_timeout(1400)
  if t.locator('#ob-skip').is_visible():
   t.locator('#ob-skip').click()
   t.locator('#r-c').click()
  t.evaluate("""()=>{
    tab='list';calc.fuel=60;calc.cons=32;render();
    window.sample={announcement:'<img src=x onerror=alert(1)>',fuel:50.25,maintenance:true};
    startAppSettings(async()=>({data:sample}));
  }""")
  note=t.locator('#app-settings-notice')
  expect(note).to_contain_text('Bakım',timeout=3000)
  assert not note.locator('img').count()
  assert t.evaluate("routeFuel(100).includes('1.608') && routeCosts(100)[2][1].includes('50,25') && calc.fuel===60")
  t.evaluate("openCalc()")
  assert t.locator('#calc-fuel').input_value()=='50.25'
  assert t.evaluate("calc.fuel===60")
  t.evaluate("closeSheet()")
  t.evaluate("""()=>{const m=document.getElementById('main');tab='post';m.dataset.screen='post';m.innerHTML='<input id="draft" value="test"><button id="go">Yayınla</button>';showAppSettingsNotice();}""")
  expect(t.locator('#go')).to_be_disabled()
  t.evaluate("""()=>{sample={announcement:'',fuel:null,maintenance:false};window.dispatchEvent(new Event('focus'))}""")
  expect(t.locator('#go')).to_be_enabled()
  assert not note.count() and t.locator('#draft').input_value()=='test'
  assert t.evaluate("!routeFuel(100) && calc.fuel===60")
  assert t.evaluate("()=>{calc.own=true;return routeFuel(100).includes('1.920')}")
  assert t.evaluate("()=>{appSettings.fuel=50;calc.disc=10;return routeFuel(100).includes('1.728')}")
  assert t.evaluate("()=>{calc.own=false;return routeFuel(100).includes('1.440')}")
  assert t.evaluate("()=>{appSettings.fuel=null;liveFuel.Ankara={at:Date.now(),price:70,date:'2026-12-27'};return routeFuel(100,'Ankara').includes('2.016')}")
  assert not errors,errors
  t.get_by_role('button',name='Profil',exact=True).click()
  assert not t.get_by_text('Veri başvurularım').count()
  t.get_by_text('Güvenlik ve destek',exact=True).click()
  expect(t.get_by_role('link',name='Bize yaz')).to_have_attribute('href','mailto:destek@nakgolojistik.com')
  print(width,'OK')
 b.close()
