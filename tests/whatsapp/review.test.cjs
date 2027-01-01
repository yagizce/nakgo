'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{createHmac}=require('node:crypto');
const {parseListings}=require('../../server/whatsapp/review-parser.cjs');
const {createWebhook}=require('../../server/whatsapp/webhook.cjs');
const {processBatch,createWorker}=require('../../server/whatsapp/worker.cjs');
const {createStore}=require('../../server/whatsapp/store.cjs');
test('requested examples preserve uncertainty and multiple stops',()=>{
 const a=parseListings('MARAŞ ANTEP AÇIK TIR SINIRSIZ PROFİL MALZEMESİ HEMEN YÜKLER')[0];assert.equal(a.fields.kind,'load');assert.equal(a.fields.from.city,'Kahramanmaraş');assert.equal(a.fields.destinations[0].city,'Gaziantep');assert.equal(a.fields.body,'Açık kasa');assert.equal(a.fields.weightMax,null);
 const b=parseListings('TUZLA YÜKLEME ERZURUM+VAN KAPALI TIR 0-15 TON')[0];assert.deepEqual(b.fields.from,{city:'İstanbul',district:'Tuzla'});assert.equal(b.fields.destinations.length,2);assert.equal(b.fields.weightMin,0);assert.equal(b.fields.weightMax,15);assert.equal(b.fields.amount,null);
 const c=parseListings('DERİNCE YÜKLEME MALATYA 3 YER TIR 0-22 TON ARAÇ 2011 VE ÜSTÜ MODEL OLMALI')[0];assert.equal(c.fields.from.district,'Derince');assert.equal(c.fields.vehicleCount,null);assert.match(c.fields.conditions,/2011/);
 const d=parseListings('GAZİPAŞA KAPALI TIR\nKORKUTELİ+SERİK KAPALI TIR\nDENİZLİ KAPALI TIR');assert.equal(d.length,3);assert.ok(d.every(x=>x.fields.kind==='load'));assert.equal(d[0].fields.from.city,null);assert.ok(d[0].issues.includes('route_incomplete'));
});
test('shared footer; sender independent duplicate fingerprint; XSS kept private',()=>{
 const a=parseListings('🚚 İzmir Ankara 20 ton sac bugün yük var\nBursa Konya 10 ton demir yarın yük var\nÖrnek Lojistik\n0500 000 00 01');assert.equal(a.length,2);assert.ok(a.every(x=>x.fields.contactPhone==='+905000000001'&&x.fields.company==='Örnek Lojistik'));
 assert.equal(a[0].fingerprint,parseListings('İzmir Ankara 20 ton sac bugün yük var\n0500 000 00 02')[0].fingerprint);
 assert.equal(parseListings('<script>İzmir Ankara</script> boş araç')[0].fields.from.city,null);
 assert.equal(parseListings('İzmir Ankara boş araç')[0].fields.kind,'truck');
});
test('durable webhook acknowledges only committed enqueue and does not expose storage failure',async()=>{
 const payload={object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{messages:[{id:'test-id',from:'905000000001',timestamp:'1791800000',type:'text',text:{body:'İzmir Ankara yük var'}}]}}]}]};
 const raw=JSON.stringify(payload),secret='synthetic',signature='sha256='+createHmac('sha256',secret).update(raw).digest('hex');
 const request=()=>new Request('https://example.invalid',{method:'POST',body:raw,headers:{'x-hub-signature-256':signature}});
 let writes=0;const handler=createWebhook({env:{META_APP_SECRET:secret},ingest:async messages=>{writes++;assert.equal(messages.length,1);}});assert.equal((await handler(request())).status,200);assert.equal(writes,1);
 const failure=createWebhook({env:{META_APP_SECRET:secret},ingest:async()=>{throw Error('private secret');}});const response=await failure(request());assert.equal(response.status,503);assert.doesNotMatch(await response.text(),/private/);
 const invalid=new Request('https://example.invalid',{method:'POST',body:raw});assert.equal((await handler(invalid)).status,401);assert.equal(writes,1);
});
test('worker fails safely; lease completion and retry use only IDs',async()=>{
 let count=0,failed=0;const store={claim:async()=>++count===1?{id:1,lease:'lease',text:'İzmir Ankara yük var'}:null,complete:async()=>{throw Error('database timeout');},fail:async(id,lease)=>{assert.equal(id,1);assert.equal(lease,'lease');failed++;}};assert.deepEqual(await processBatch(store),{completed:0,failed:1});assert.equal(failed,1);
 const h=createWorker({env:{WHATSAPP_WORKER_SECRET:'a'.repeat(32)},storeFactory:()=>{throw Error('not reachable');}});assert.equal((await h(new Request('https://example.invalid',{method:'POST'}))).status,401);
 assert.equal((await h(new Request('https://example.invalid',{method:'POST',headers:{authorization:'Bearer '+'a'.repeat(32)}}))).status,503);
});
test('server environment isolation and no database secrets needed for fixtures',()=>{
 assert.throws(()=>createStore({env:{}}));assert.throws(()=>createStore({env:{SUPABASE_URL:'https://fimlifldsivecezbxwuo.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test',VERCEL_ENV:'preview'}}));
});
test('group post formats: arrows, stacked pins, districts, FRİGO, DORSE; message phone only',()=>{
 const multi=parseListings('KONYA ➡️ ANTALYA DEPOM\nFRİGO TIR\n\nİZMİR ➡️ DENİZLİ\nFRİGO TIR\n\nGEBZE ➡️ ÇANAKKALE\nFRİGO TIR / dönüş verilir\n\nCBN - Ahmet -0500 000 00 01');
 assert.equal(multi.length,3);assert.ok(multi.every(x=>x.fields.kind==='load'&&x.fields.vehicle==='Tır'&&x.fields.body==='Frigorifik'&&x.fields.contactPhone==='+905000000001'));
 assert.deepEqual(multi[2].fields.from,{city:'Kocaeli',district:'Gebze'});
 const pins=parseListings('ESKİŞEHİR SEYİTGAZİ 📍\nKOCAELİ KÖRFEZ 📍\n\n14 TIR\nAÇIK KAPALI KISA DORSE FARK ETMEZ\n750+KDV\n0500 000 00 02');
 assert.equal(pins.length,1);assert.deepEqual(pins[0].fields.from,{city:'Eskişehir',district:'Seyitgazi'});assert.deepEqual(pins[0].fields.destinations,[{city:'Kocaeli',district:'Körfez'}]);
 assert.equal(pins[0].fields.vehicle,'Tır');assert.equal(pins[0].fields.body,null);
 // Ambiguous or common-word district names never become stops on their own.
 assert.deepEqual(parseListings('Pazar günü araç lazım İzmir Ankara kamyon 0500 000 00 04')[0].fields.from,{city:'İzmir',district:null});
 assert.equal(parseListings('İzmir Ankara kamyon')[0].fields.contactPhone,null);
});
test('real group layouts: headers, shared lines, trade vehicle names, message phones only',()=>{
 const samples=require('./group-samples.cjs');let rows=0;
 for(const sample of samples){
  const got=parseListings(sample.text);
  assert.equal(got.length,sample.expect.length,sample.text.slice(0,40));
  got.forEach((candidate,i)=>{const f=candidate.fields,[fromCity,fromDistrict,toCity,toDistrict,vehicle]=sample.expect[i];
   assert.deepEqual([f.from.city,f.from.district,f.destinations[0]?.city??null,f.destinations[0]?.district??null,f.vehicle],[fromCity,fromDistrict,toCity,toDistrict,vehicle],sample.text.slice(0,40)+' #'+i);
   assert.equal(f.contactPhone,sample.phones[0]??null);
   if(sample.phones.length!==1)assert.ok(candidate.issues.includes('contact_review'));
   if(sample.timing)assert.match(f.timing||'',new RegExp('^'+sample.timing[i],'iu'));
   if(sample.notes)assert.match(f.publicNote,sample.notes[i]);
   assert.doesNotMatch(f.publicNote,/\d{3}[ .]?\d{3}[ .]?\d{2}[ .]?\d{2}|navlun|kdv/i);
   rows++;});
 }
 assert.equal(rows,89);
 // A footer notice applies to every listing of the post, not only the last one.
 const uzun=parseListings(samples[9].text);
 assert.ok(uzun.length>5&&uzun.every(c=>/WhatsApp ÜZERİNDEN GELEN ARAMALARA CEVAP VEREMİYORUZ$/.test(c.fields.publicNote)));
 assert.match(uzun.at(-1).fields.publicNote,/^KIRŞEHİR TIR AÇIK SEHPALI CAM 6x16 BRANDA\n/);
 // Weekday "PERŞEMBE" is not the Ordu district; phone digits never read as a 13.60 trailer.
 assert.equal(parseListings('❗ BUGÜN (PERŞEMBE) YÜKLER ❗\nKONYA ➡️ ANTALYA\nKAMYON')[0].fields.from.city,'Konya');
 assert.equal(parseListings('İzmir Ankara yük var 0500 000 13 60')[0].fields.vehicle,null);
});
test('loads require phone and route, vehicle is optional',async()=>{
 const {detected}=require('../../server/whatsapp/review-parser.cjs');
 const kept=text=>parseListings(text).filter(detected).length;
 assert.equal(kept('AFYONDAN HADIMKÖYE\nTIR\n0500 000 00 27'),1);
 assert.equal(kept('AFYONDAN HADIMKÖYE\nTIR'),0,'no phone');
 assert.equal(kept('AFYONDAN HADIMKÖYE\n0500 000 00 27'),1,'no vehicle');
 assert.equal(kept('HADIMKÖY TIR\n0500 000 00 27'),0,'no route');
 assert.equal(kept('Günaydın arkadaşlar hayırlı işler'),0,'chat message');
 assert.equal(kept('ÇORLU ----- BİLİNMEYENKÖY 1360 KAPALI\n0500 000 00 02'),0,'unknown destination');
 const saved=[];let n=0;
 const store={claim:async()=>++n===1?{id:1,lease:'l',text:'KONYA ➡️ ANTALYA\nTIR\n0500 000 00 27\n\nİZMİR ➡️ BİLİNMEYENKÖY\nTIR'}:n===2?{id:2,lease:'l',text:'Selam'}:null,complete:async(id,lease,drafts)=>saved.push(drafts),fail:async()=>assert.fail('must not fail')};
 assert.deepEqual(await processBatch(store,5),{completed:2,failed:0});
 assert.deepEqual(saved.map(d=>d.length),[1,0]);
 assert.equal(saved[0][0].fields.destinations[0].city,'Antalya');
});
test('authenticated worker processes queue without invoking retention',async()=>{
 const secret='s'.repeat(32);
 let attempted=false;
 const handler=createWorker({env:{WHATSAPP_WORKER_SECRET:secret},storeFactory:()=>({
  claim:async()=>null,purge:async()=>{attempted=true;}
 })});
 const r=await handler(new Request('https://example.invalid',{method:'POST',headers:{authorization:'Bearer '+secret}}));
 assert.equal(r.status,200);
 assert.equal(attempted,false);
});

test('signed intake accepts only the configured number and groups, deduplicating retries',async()=>{
 const env={META_APP_SECRET:'synthetic-test',WHATSAPP_INTAKE_ENABLED:'true',
  WHATSAPP_GROUP_IDS:'a,b',WHATSAPP_PHONE_NUMBER_ID:'local'};
 const saved=[];
 const handler=createWebhook({env,groupsOnly:true,ingest:async batch=>saved.push(...batch)});
 async function submit(phone_number_id){
  const messages=['a','a','b','c',undefined].map(group_id=>({
   group_id,id:'shared',from:'905000000001',type:'text',timestamp:'1791800000',text:{body:'Sakarya yükleme Aliağa indirme 05000000001'}
  }));
  for(const context of [{forwarded:true},{frequently_forwarded:true},{id:'quoted'}]){
   messages.push({...messages[0],id:'extra-'+messages.length,context});
  }
  const body=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[
   {field:'messages',value:{metadata:{phone_number_id},messages}}
  ]}]});
  const signature=createHmac('sha256',env.META_APP_SECRET).update(body).digest('hex');
  return handler(new Request('https://example.invalid',{method:'POST',body,headers:{'x-hub-signature-256':'sha256='+signature}}));
 }
 assert.equal((await submit('other')).status,200);
 assert.equal(saved.length,0);
 assert.equal((await submit('local')).status,200);
 assert.equal(saved.length,2);
 assert.notEqual(saved[0].messageId,saved[1].messageId);
 assert.match(saved[0].groupKey,/^[a-f0-9]{64}$/);
 assert.notEqual(saved[0].groupKey,saved[1].groupKey);
 assert.match(saved[0].messageId,/^group-[a-f0-9]{64}$/);
 env.WHATSAPP_INTAKE_ENABLED='false';
 assert.equal((await submit('local')).status,503);
});

test('shared footer, district pairs, missing details, ambiguous contacts and channel ads',()=>{
 const {publicationCandidates}=require('../../server/whatsapp/worker.cjs');
 const text='BUGÜN\nİZMİR / BERGAMA YÜKLER\n➡️ ESKİŞEHİR BOŞALTIR\nBOŞ PALET\n13.60 KAPALI\n-----\nISPARTA YÜKLER\n➡️ MUĞLA / BODRUM BOŞALTIR\nKERESTE\n13.60 KAPALI';
 const full=text+'\n0500 000 00 01';
 const rows=publicationCandidates(full);
 assert.equal(rows.length,2);
 assert.equal(rows[0].fields.from.district,'Bergama');
 assert.equal(rows[1].fields.destinations[0].district,'Bodrum');
 assert.ok(rows.every(d=>!d.issues.length&&d.fields.contactPhone==='+905000000001'&&!d.fields.description));
 assert.deepEqual(publicationCandidates(text),[]);
 assert.deepEqual(publicationCandidates(full+'\n0500 000 00 02'),[]);
 assert.deepEqual(publicationCandidates(full+'\nhttps://example.invalid'),[]);
 for(const closed of ['Yük gitti','Tır tutuldu','Yük tamamlandı','İş tamam']){
  assert.deepEqual(publicationCandidates(full+'\n'+closed),[],closed);
 }
 assert.ok(publicationCandidates(full.slice(6)).every(d=>!d.issues.length && d.fields.timing===null));
});

test('scoped worker uses only queue RPCs and handles empty responses',async()=>{
 const env={WHATSAPP_INTAKE_ENABLED:'true',SUPABASE_URL:'https://axkotffqrsddbrazhcwj.supabase.co',
  SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic'};
 const token=role=>'test.'+Buffer.from(JSON.stringify({role,ref:'axkotffqrsddbrazhcwj',exp:Date.now()/1000+60})).toString('base64url')+'.test';
 assert.throws(()=>createStore({env:{...env,WHATSAPP_WORKER_JWT:token('service_role')}}));
 env.WHATSAPP_WORKER_JWT=token('nakgo_wa_worker');
 const store=createStore({env,fetchImpl:async(url,options)=>{
  assert.equal(options.headers.Authorization,'Bearer '+env.WHATSAPP_WORKER_JWT);
  assert.equal(options.redirect,'manual');
  assert.ok(url.endsWith('/nakgo_wa_finish'));
  return new Response(null,{status:204});
 }});
 assert.equal(await store.complete(1,'lease',[]),null);
 assert.equal(store.purge,undefined);
});

test('Ege formats: route and one written phone suffice, no fabricated defaults',()=>{
 const {publicationCandidates}=require('../../server/whatsapp/worker.cjs');
 const phone='\n0500 000 00 01';
 for(const [text,from,to,district] of [
  ['Sakarya yükleme Aliağa indirme Kapalı tır','Sakarya','İzmir','Aliağa'],
  ['Ankara Bursa','Ankara','Bursa',null],
  ['ESKİŞEHİR / ÇORLU 10 TEKER AÇIK','Eskişehir','Tekirdağ','Çorlu'],
  ['ANKARA ~ KÖYCEĞİZ AÇIK TIR','Ankara','Muğla','Köyceğiz'],
  ['BURSA / YENİŞEHİR → İZMİR / KEMAL PAŞA','Bursa','İzmir','Kemalpaşa'],
  ['BOLU ~ İST SULTANGAZİ AÇIK TIR','Bolu','İstanbul','Sultangazi']
 ]){
  const [row]=publicationCandidates(text+phone);
  assert.deepEqual(row.issues,[]);
  assert.deepEqual([row.fields.from.city,row.fields.destinations[0].city,row.fields.destinations[0].district],[from,to,district]);
  assert.equal(row.fields.timing,null);
  assert.equal(row.fields.contactPhone,'+905000000001');
  assert.deepEqual(publicationCandidates(text),[]);
 }
 const [bare]=publicationCandidates('Ankara → Bursa'+phone);
 for(const field of ['vehicle','body','amount','cargo','timing'])assert.equal(bare.fields[field],null);
 const [note]=publicationCandidates('Ankara → Bursa\nÇadır şart\nÖrnek Nakliyat\n15000 TL'+phone);
 assert.equal(note.fields.publicNote,'Branda gerekli');
 for(const text of ['Ankara Bursa iptal','Ankara Bursa yük var mı','Ankara Bursa araç bulundu','Ankara Bursa yük arıyorum']){
  assert.deepEqual(publicationCandidates(text+phone),[]);
 }
});
