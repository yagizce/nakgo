import test from 'node:test';
import assert from 'node:assert/strict';
import {pilot,groupPilots} from './pilot.mjs';
import http from 'node:http';
import {historyTest} from './history.mjs';
import {preview,counters,server} from './panel.mjs';
import worker from '../../server/whatsapp/worker.cjs';

test('missing weight is optional, conflicting facts never count as ready',()=>{
  const rows=s=>worker.publicationCandidates('Bursa → Ankara '+s+'\n05000000001');
  for(const s of ['20 ton 30 ton','120 ton','bugün yarın','20-25 tn','2 araç','Forklift var\nForklift yok','Ankara → Bursa']){
    assert.equal(rows(s).filter(x=>!x.issues.length).length,0,s);
  }
  for(const s of ['yük yok','yük kalmadı','araç ayarlandı','satılık','yük varmı','yüklendi','Forklift var mı','www.example.org']){
    assert.deepEqual(rows(s),[],s);
  }
  for(const [s,amount] of [['13.60 TIR',null],['20 TN',20],['14.000 kg',14]]){
    const [d]=rows(s);
    assert.deepEqual([d.issues,d.fields.amount],[[],amount],s);
  }
});

test('shared district stays cityless until explicitly qualified on its own side',()=>{
  for(const [place,city,district] of [['Kemalpaşa',null,'Kemalpaşa'],['Mustafa Kemal Paşa','Bursa','Mustafakemalpaşa'],
    ['İzmir Kemalpaşa','İzmir','Kemalpaşa'],['Kemalpaşa (Artvin)','Artvin','Kemalpaşa'],['Gebze','Kocaeli','Gebze']]){
    const [d]=worker.publicationCandidates(place+' → Ankara\n05000000001');
    assert.deepEqual(d.fields.from,{city,district});
    assert.deepEqual(d.issues,city?[]:['district_only']);
  }
  const [d]=worker.publicationCandidates('İzmir → Kemalpaşa\n05000000001');
  assert.deepEqual(d.fields.destinations,[{city:null,district:'Kemalpaşa'}]);
  assert.deepEqual(d.issues,['district_only']);
});

const groups = [{subject:'EGE YÜK OPERASYON AĞI',id:'123@g.us'}];
const body = 'Sakarya yükleme Aliağa indirme Kapalı tır 0500 000 00 01';
test('panel keeps payloads private and isolates samples from counters',()=>{
  const sample=body+' gizliNot <script>deneme</script>';
  const data=preview(sample+'\n===\n'+sample+'\n===\nYük verildi');
  assert.deepEqual([data.stats.candidates,data.stats.similar,data.stats.skipped],[1,1,1]);
  assert.equal(preview(sample).stats.candidates,1);
  const group={messages:1,reasons:{[body]:1},recent:[sample]};
  assert.doesNotMatch(JSON.stringify([data,counters({ege:group,nakgo:group})]),/gizliNot|0500|90500|script/);
  assert.throws(()=>preview('x'.repeat(4097)));
});
test('panel rejects foreign origins, unsafe host headers and private files',async t=>{
  const app=server();
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(()=>app.close());
  const url='http://127.0.0.1:'+app.address().port;
  const request=(path,headers)=>new Promise((resolve,reject)=>{
    const req=http.request(url+path,{method:'POST',headers:{'content-type':'application/json',...headers}},res=>{
      res.resume();resolve(res.statusCode);
    });
    req.on('error',reject);req.end(JSON.stringify({text:body}));
  });
  const valid={host:'127.0.0.1:47836',origin:'http://127.0.0.1:47836'};
  assert.equal(await request('/preview',valid),200);
  assert.equal(await request('/preview',{...valid,origin:'https://example.invalid'}),403);
  assert.equal(await request('/preview',{...valid,host:'example.invalid'}),403);
  assert.equal(await request('/counts-v3.local.json',valid),404);
});
test('review keeps per-route contacts separate, shared numbers private and unordered',()=>{
  const a='05000000001', b='05000000002';
  const text='İzmir → Ankara '+a+'\nBursa → Konya '+b;
  const rows=worker.reviewCandidates(text);
  assert.deepEqual(rows.map(x=>x.contactPhones),[['+905000000001'],['+905000000002']]);
  const blocks=worker.reviewCandidates('İzmir → Ankara\n'+a+'\n━━━━━\nBursa → Konya\n'+b);
  assert.deepEqual(blocks.map(x=>x.contactPhones),rows.map(x=>x.contactPhones));
  assert.deepEqual(worker.publicationCandidates(text),[]);
  const [shared]=worker.reviewCandidates('İzmir → Ankara\n'+b+'\n'+a);
  assert.deepEqual(shared.contactPhones,['+905000000001','+905000000002']);
  assert.equal(shared.fields.contactPhone,null);
  assert.doesNotMatch(JSON.stringify([...rows,shared]),/500000/);
});

test('vehicle shorthand, shared tail and independent blocks',()=>{
  const rows=s=>worker.reviewCandidates(s+'\n05000000001').map(x=>x.fields);
  for(const [label,vehicle,detail] of [['kırk ayak','Kırkayak',null],['40 ayak','Kırkayak',null],
    ['13,60 açık','Tır','13,60 m'],['kısa dorse','Tır','Kısa dorse'],['1360 kg',null,null],['13.60 ton',null,null]]){
    const [f]=rows('Bursa → Konya '+label);
    assert.deepEqual([f.vehicle,f.trailer],[vehicle,detail],label);
  }
  assert.equal(rows('Afyon → Bursa frigo tır 20 ton')[0].body,'Frigorifik');
  assert.equal(rows('Gebze ➡ AFYON ÇAY KISA DORSE')[0].destinations[0].district,'Çay');
  assert.deepEqual(worker.reviewCandidates('ŞİMDİ YÜKLER BANDIRMA DAN ÇORLU 13 60 KAPALI 05000000001')[0].issues,[]);
  const shared=rows('İzmir → Ankara\nBursa → Konya\nHepsi yarın 13.60 kapalı 20 ton');
  assert.equal(shared.length,2);
  for(const f of shared) assert.deepEqual([f.timing,f.trailer,f.body,f.amount],['Yarın','13,60 m','Kapalı kasa',20]);
  const separate=rows('İzmir → Ankara\n━━━━━\nBursa → Konya\nYarın 20 ton kapalı');
  assert.deepEqual(separate.map(x=>x.amount),[null,20]);
  const explicit=rows('Gebze → Ankara 10 ton\nBursa → Konya\nTüm araçlar yarın frigo tır');
  assert.deepEqual(explicit.map(x=>[x.timing,x.body,x.amount]),[['Yarın','Frigorifik',10],['Yarın','Frigorifik',null]]);
  const conflict=worker.reviewCandidates('Bursa → Ankara 20 ton\nİzmir → Konya\nHepsi 15 ton 05000000001');
  assert.ok(conflict[0].issues.includes('weight_ambiguous'));
  assert.equal(conflict[1].fields.amount,15);
});

test('closures have their own reason even without a number, no automatic withdrawal',()=>{
  for(const text of ['Araç bulundu','Yük verildi','İŞ KAPANDI','iş tamam','tır tutuldu','Bursa Ankara yükü gitti 05000000001']){
    const reasons=[];
    assert.deepEqual(worker.reviewCandidates(text,x=>reasons.push(x)),[]);
    assert.deepEqual(reasons,['cancelled'],text);
  }
  assert.equal(worker.reviewCandidates('Bursa Ankara araç aranıyor 05000000001').length,1);
});

test('distinguish loading and delivery days without trusting an ambiguous local route',()=>{
  const row=s=>worker.reviewCandidates(s+' 05000000001')[0];
  const local=row('HEMEN YÜKLER YARIN SABAH TESLİM TUZLA HADIMKÖY TIR');
  assert.deepEqual([local.fields.from.district,local.fields.destinations[0].district],['Tuzla','Hadımköy']);
  assert.ok(local.issues.includes('route_or_contact_review'));
  const trip=row('AKSARAY ➡ İSTANBUL ESENYURT KAPALI TIR 4 TIR BUGÜN YÜKLER YARIN İNDİRİR');
  assert.deepEqual([trip.fields.timing,trip.fields.delivery],['Bugün','Yarın']);
  assert.deepEqual(trip.issues,['vehicle_count_review']);
  assert.ok(row('Bursa Ankara bugün yarın').issues.includes('timing_ambiguous'));
});

test('group repeats normalize date, units and phone order, but preserve trailer and load differences',()=>{
  const {ege,nakgo}=groupPilots(()=>40000,true);
  const chats=[...groups,{subject:'Nakgo',id:'2@g.us'}];
  const send=(p,...texts)=>{const remoteJid=p.open(chats);p.receive({type:'append',messages:texts.map((conversation,i)=>({
    key:{id:String(i),remoteJid},messageTimestamp:39000,message:{conversation}}))});};
  send(ege,'Bursa → Ankara yarın 13.60 kapalı 20 ton 05000000001','Gebze → Afyon / Çay kısa dorse\n05000000001\n05000000002');
  send(nakgo,'BURSA ➡ ANKARA YARIN YÜKLER 13,60 KAPALI 20000 kg +90 500 000 00 01',
    'Gebze ➡ Afyonkarahisar / Çay kısa dorse\n05000000002\n05000000001',
    'Bursa Ankara yarın kısa dorse kapalı 20 ton 05000000001','Bursa Ankara yarın 13.60 kapalı 21 ton 05000000001');
  assert.deepEqual([nakgo.stats.similar,nakgo.stats.candidates,nakgo.stats.errors],[2,2,0]);
});
test('21:11 Ege format: four separate review drafts, two synthetic contacts, no publication',()=>{
  const text=`🚨 ACİL YÜKLER 🚨
━━━━━━━━━━━━━━━━━━
📍 ISPARTA ➡️ BODRUM
🚛 13.60 AÇIK / KAPALI
━━━━━━━━━━━━━━━━━━
📍 GEBZE ➡️ AFYON / ÇAY
🚛 KISA DORSE / 13.60 AÇIK
⚠️ 90 CM SAC KASA
━━━━━━━━━━━━━━━━━━
📍 ÇORLU ➡️ BURSA
🚛 13.60 AÇIK / KAPALI
━━━━━━━━━━━━━━━━━━
📍 ÇORLU ➡️ SAKARYA
🚛 13.60 AÇIK / KAPALI
━━━━━━━━━━━━━━━━━━
📞 05000000001
📞 05000000002`;
  const routes=[
    ['Isparta',null,'Muğla','Bodrum'],
    ['Kocaeli','Gebze','Afyonkarahisar','Çay'],
    ['Tekirdağ','Çorlu','Bursa',null],
    ['Tekirdağ','Çorlu','Sakarya',null]
  ];
  for(const input of [text,text.replaceAll('\n',' ')]){
    const rows=worker.reviewCandidates(input);
    assert.deepEqual(rows.map(({fields:f})=>[f.from.city,f.from.district,f.destinations[0].city,f.destinations[0].district]),routes);
    assert.equal(new Set(rows.map(r=>r.fingerprint)).size,4);
    assert.ok(rows.every(r=>r.fields.destinations.length===1 && r.fields.contactPhone===null &&
      r.issues.includes('multiple_phones') && r.confidence<1));
    assert.doesNotMatch(JSON.stringify(rows),/500000/);
    assert.deepEqual(worker.publicationCandidates(input),[]);
  }
  for(const suffix of [' iptal',' https://example.invalid']) assert.deepEqual(worker.reviewCandidates(text+suffix),[]);
  const {ege:p}=groupPilots(()=>30000,true);
  const remoteJid=p.open(groups);
  p.receive({type:'append',messages:[text,text].map((conversation,i)=>({
    key:{remoteJid,id:String(i)},messageTimestamp:28000+i*1380,message:{conversation}}))});
  assert.deepEqual([p.stats.uncertain,p.stats.similar,p.stats.candidates,p.stats.errors],[4,4,0,0]);
  assert.doesNotMatch(JSON.stringify(p.diagnostics),/500000|Bodrum/);
});
test('two independent routes differ from a multi-stop journey; repeated phone is one contact',()=>{
  const pair='Bursa ➡ Ankara\nİzmir ➡ İstanbul';
  const phones='\n05000000001\n05000000002';
  const drafts=worker.reviewCandidates(pair+phones);
  assert.equal(drafts.length,2);
  assert.ok(drafts.every(d=>d.fields.contactPhone===null && d.issues.includes('multiple_phones')));
  const trip=worker.reviewCandidates('Bursa ➡ Ankara ➡ Konya'+phones);
  assert.equal(trip.length,1);
  assert.ok(trip[0].issues.includes('route_ambiguous'));
  const one=worker.reviewCandidates(pair+'\n05000000001\n+90 500 000 00 01');
  assert.equal(one.length,2);
  assert.ok(one.every(d=>d.fields.contactPhone==='+905000000001' && !d.issues.length));
});
test('history-only sample is scoped, fixed at six hours and isolated from live counts',async()=>{
  const chats=[...groups,{subject:'Nakgo',id:'2@g.us'},{subject:'Nakgo test',id:'3@g.us'}];
  const calls=[];
  const h=historyTest(chats,async (n,key,ms)=>calls.push([n,key.remoteJid,ms]),()=>30000);
  const msg=(i,t,fromMe=false)=>({key:{remoteJid:chats[i].id,id:String(t),fromMe},messageTimestamp:t,message:{conversation:body}});
  await h.start([msg(2,30000),msg(0,30001),msg(1,30002)]);
  assert.deepEqual(calls,[[50,'123@g.us',30001000],[50,'2@g.us',30002000]]);
  await h.page([msg(0,29900,true),msg(0,8401),msg(0,8401),msg(2,29000)]);
  assert.equal(calls.at(-1)[2],8401000);
  assert.equal(h.summary.ege.status,'waiting_for_page');
  await h.page([msg(0,8400),msg(1,29000),msg(1,8000)]);
  assert.equal(h.summary.ege.status,'boundary_reached');
  assert.equal(h.summary.nakgo.status,'boundary_reached');
  assert.equal(h.summary.ege.counts.messages,1);
  assert.equal(h.summary.ege.counts.candidates,1);
  assert.equal(h.summary.nakgo.counts.similar,1);
  assert.equal(calls.length,3);
  assert.doesNotMatch(JSON.stringify(h.summary),/Sakarya|0500|@g.us/);
});
test('forwarded and quoted text or captions cannot become original listings',()=>{
  let now=100;
  const p=pilot(()=>now);
  const remoteJid=p.open(groups);
  now++;
  const messages=[
    {extendedTextMessage:{text:body,contextInfo:{isForwarded:true}}},
    {imageMessage:{caption:body,contextInfo:{forwardingScore:1}}},
    {videoMessage:{caption:body,contextInfo:{quotedMessage:{conversation:body}}}},
    {extendedTextMessage:{text:body,contextInfo:{stanzaId:'reply'}}}
  ].map((message,i)=>({key:{remoteJid,id:String(i)},messageTimestamp:now,message}));
  p.receive({type:'notify',messages});
  assert.equal(p.stats.candidates,0);
  assert.equal(p.stats.skipped,4);
  p.receive({type:'notify',messages:[{key:{remoteJid,id:'original'},messageTimestamp:now,message:{conversation:body}}]});
  assert.equal(p.stats.candidates,1);
  assert.doesNotMatch(JSON.stringify(p.diagnostics),/Sakarya|0500|reply/);
});
test('Nakgo and Ege isolate deliveries and share listing deduplication',()=>{
  let now=100;
  const {ege,nakgo}=groupPilots(()=>now);
  const chats=[...groups,{subject:'Nakgo',id:'2@g.us'},{subject:'Nakgo test',id:'3@g.us'}];
  assert.throws(()=>nakgo.open([groups[0],chats[2]]));
  ege.open(chats);
  nakgo.open(chats);
  now++;
  const messages=chats.map(({id})=>({key:{remoteJid:id,id:'same'},messageTimestamp:now,message:{conversation:body}}));
  for (const m of [ege,nakgo]) m.receive({type:'notify',messages});
  assert.equal(ege.stats.messages,1);
  assert.equal(nakgo.stats.messages,1);
  assert.equal(ege.stats.candidates,1);
  assert.equal(nakgo.stats.similar,1);
  assert.throws(()=>nakgo.open([...chats,{subject:'NAKGO',id:'4@g.us'}]));
});
test('route and contact suffice; diagnostic summaries exclude message and contact data',()=>{
  let now=100;
  const p=pilot(()=>now);
  const remoteJid=p.open(groups);
  now++;
  const samples=['Sakarya Aliağa','Eskişehir Seyitgazi 📍\nKocaeli Körfez 📍',
    'İzmir çıkış Bursa varış','Bursa Ankara yarın yükler','Afyondan Hadımköye',
    'Ankara ve Bursa','Sakarya','Bursa Ankara iptal','Bursa Ankara 05000000002'];
  const messages=samples.map((s,i)=>({key:{id:String(i),remoteJid},messageTimestamp:now,
    message:{conversation:s+'\n05000000001'}}));
  p.receive({type:'notify',messages});
  assert.equal(p.stats.candidates,5);
  assert.equal(p.stats.errors,0);
  assert.deepEqual(p.diagnostics.counts,{'Güzergâh yönü belirsiz':1,'Güzergâh eksik':1,
    'İptal veya kapanan iş':1,'Birden fazla telefon':1});
  assert.doesNotMatch(JSON.stringify(p.diagnostics),/500000|Sakarya|Bursa|Ankara|@g.us/);
});
test('new, replay, missed after reconnect, own, unapproved and stale messages',()=>{
  let now = 1000;
  const p = pilot(()=>now);
  const group = p.open(groups);
  now += 60;
  function event(id,text=body,timestamp=now,remoteJid=group,fromMe=false){
    return {key:{id,remoteJid,fromMe},messageTimestamp:timestamp,message:{conversation:text}};
  }
  p.receive({type:'notify',messages:[event('1'),event('2',body,999),event('3',body,now,'other@g.us'),event('4',body,now,group,true)]});
  assert.equal(p.stats.candidates,1);
  now += 90;
  p.open(groups);
  p.receive({type:'append',messages:[event('1'),event('5',body,now-30),event('6','Sakarya Aliağa'),event('7',body.replace('01','02'))]});
  assert.deepEqual(p.stats,{messages:4, replay:1, offline:3, skipped:1, uncertain:0, candidates:2, similar:1, errors:0});
  assert.throws(()=>p.open([]));
  assert.throws(()=>p.open([...groups,...groups]));
  assert.throws(()=>p.open([{...groups[0],id:'other@g.us'}]));
});
