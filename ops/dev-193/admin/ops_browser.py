from playwright.sync_api import sync_playwright,expect
from pathlib import Path
url='https://nakgo-admin-193-dev.yagizyedek8.workers.dev/'
html=Path("site-ops/index.html").read_text(encoding='utf8')
assert 'openDevPanel' not in html and 'devpanel' not in html
with sync_playwright() as p:
 b=p.chromium.launch()
 for w in [390,1280]:
  t=b.new_page(viewport={'width':w,'height':844})
  errors=[]
  t.on('pageerror',lambda e:errors.append(str(e)))
  t.route('**/*',lambda r:r.fulfill(status=200,body=html,content_type='text/html') if r.request.url==url else r.abort())
  t.goto(url)
  t.wait_for_timeout(1600)
  t.evaluate("""async()=>{
   nakgoMarket.active=()=>true; nakgoMarket.token=()=>'synthetic';nakgoAdminAccess.isAdmin=()=>true;
   nakgoAuth.adminLive=async()=>({today:3,active:2});nakgoAuth.adminReports=async()=>[];nakgoAuth.adminPage=async(k)=>k==='stats'?{days:[{day:'2026-11-18',listings:3,loads:3,trucks:0,users:1}]}:k==='health'?{db_size:1000,jobs:null,security:{events_24h:1},reports:{open:1}}:k==='overview'?{users:1,listings:3}:['archive','listings'].includes(k)?['whatsapp','manual',null].map((source,i)=>({id:i+1,source,from_city:'Ankara',to_city:'Bursa',status:'active',kind:'load'})):[];

   await openAdminPanel();
  }""")
  expect(t.locator('.adm-shell')).to_be_visible()
  expect(t.locator('.adm-crumb b')).to_have_text('Genel bakış')
  expect(t.locator('.adm-attn')).to_be_visible()
  assert not t.locator('.adm-head,.adm-tabs,[data-admin-tab]').count()
  for k in ['users','listings','archive','moderation','security','reports','live','stats','health','overview']:
   t.locator('[data-admin-section="'+k+'"]').click(timeout=2500)
   expect(t.locator('[data-admin-section="'+k+'"]')).to_have_attribute('aria-pressed','true',timeout=2000)
   assert not t.locator('.adm [data-admin-do],#admin-bulk').count()
   if k in ['overview','listings']:assert t.locator('[data-admin-action]').count()>=3
   if k in ['listings','archive','overview']:
    listing_rows=t.locator('.adm-row')
    expect(listing_rows).to_have_count(3)
    expect(listing_rows.nth(0).locator('img[alt="WhatsApp"]')).to_have_count(1)
    expect(listing_rows.nth(1).locator('img')).to_have_count(0)
    expect(listing_rows.nth(2).locator('img')).to_have_count(0)
   assert not t.locator('[data-admin-section=wa]').count()
   if k in ['security','reports','health','overview','moderation']: assert 'DEV sürümünde alınamıyor' not in t.locator('.adm').inner_text()
   if k=='live':expect(t.locator('.adm-live-kpis')).to_contain_text('DEV ölçümü yok')
   if k=='stats':expect(t.locator('.adm-days')).to_contain_text('3 ilan')
   if k=='health':expect(t.locator('.adm')).to_contain_text('Veritabanı boyutu')
   if k=='overview':expect(t.locator('.adm-attn')).to_contain_text('1 açık')


   assert t.evaluate("document.documentElement.scrollWidth<=innerWidth")
  t.evaluate("""async()=>{
   window.operations=[];
   const original=nakgoAuth.adminPage;
   nakgoAuth.adminPage=async k=>k==='users'?[{id:'abc',display_name:'Test',revision:0},{id:'owner',display_name:'Owner',protected:true,revision:0}]:original(k);
   nakgoAuth.adminReports=async()=>[{id:4,status:'open',reason:'fake',subject:'listing',listing_id:1,revision:0}];
   nakgoAuth.adminReportSet=async(...args)=>operations.push(args);
   nakgoAuth.adminModerate=async(...args)=>operations.push(args);
  }""")
  for k,selector,action in [('users','[data-admin-action="0"]','suspend'),('listings','[data-admin-action="0"]','remove'),('reports','[data-admin-do="reviewing"]','reviewing')]:
   t.locator('[data-admin-section="'+k+'"]').click()
   expect(t.locator('[data-admin-section="'+k+'"]')).to_have_attribute('aria-pressed','true')
   if k=='users':
    assert not t.locator('[data-admin-action="1"]').count()
    assert not t.locator('[data-admin-do]').count()
   if k=='reports' and w<1000:t.locator('.adm-link[data-admin-open]').first.click()
   t.locator(selector).filter(visible=True).first.click(timeout=2000)
   expect(t.locator('#admin-reason')).to_be_visible(timeout=1500)
   count=t.evaluate('operations.length')
   t.locator('#admin-submit').click()
   assert t.evaluate('operations.length')==count
   t.locator('#admin-reason').fill('Test')
   t.locator('#admin-submit').click()
   assert t.evaluate('operations.length')==count+1
   assert action in t.evaluate('operations.at(-1)')
  t.set_default_timeout(2200)
  t.on("dialog",lambda dialog:dialog.accept())
  t.evaluate("""()=>{
    const orig=nakgoAuth.adminPage;
    window.opsWrites=[];
    nakgoAuth.adminPage=async(k,a,b,c,q)=>{
      if(k!=='tools')return orig(k,a,b,c,q);
      const op=q.p_op;
      if(['save','edit','limit','resolve'].includes(op)){opsWrites.push(q);return {ok:true};}
      return {metrics:{sources:3,published:1,rejected:1,duplicates:1,routes:[],flags:[],log:[],bytes:420*1048576},
       settings:{fuel:52,announcement:'<img onerror=alert(1)>',maintenance:false,version:0},
       privacy:[{id:2,kind:'deletion',revision:1,status:'open'}],
       history:{version:0,actions:[],reports:[],listings:[]},listing:{from_city:'Ankara',to_city:'Bursa',vehicle:'Tır',kind:'load',version:'v'}}[op];
    }
  }""")
  for k,button,op in [('operations','settings','save'),('privacy','case-0','resolve'),('listings','listing','edit'),('users','history','limit')]:
   t.locator('[data-admin-section="'+k+'"]').click()
   if k in ('listings','users'):
    t.locator('.adm-row[data-admin-open]').nth(1 if k=='listings' else 0).click()
   if k=='operations':expect(t.locator('.adm')).to_contain_text('420 MiB')
   t.locator('[data-tool="'+button+'"]').click()
   form=t.locator('[data-admin-form="'+op+'"]')
   expect(form).to_be_visible()
   assert not t.locator('[data-admin-do=grant_admin],.adm img[onerror]').count()
   if k=='privacy':assert not form.locator('option[value=completed]').count()
   if k=='users':form.locator('[name=days]').select_option('7')
   form.locator('[name=reason]').fill('DEV test gerekçesi')
   form.locator('button').click()
   assert t.evaluate('opsWrites.at(-1).p_op')==op
   assert t.evaluate("document.documentElement.scrollWidth<=innerWidth")
  t.locator('[data-admin-section=overview]').click()
  t.locator('#admin-theme').click()
  expect(t.locator('.adm-dark')).to_be_visible()
  assert not errors,errors
  print(w,'OK')
 b.close()
