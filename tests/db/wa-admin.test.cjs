'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {migratedDb,finish}=require('../backup/helpers.cjs');
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('WhatsApp admin: isolated counters, versioned pause, original consent and publication guards',async()=>{
 const db=await migratedDb();
 try{
  const query=async(sql,args=[])=>(await db.query(sql,args)).rows[0]?.r;
  for(const i of [1,2])await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[uid(i),i+'@test.invalid']);
  await db.exec("set session_replication_role=replica; insert into private.admin_members(user_id,active,owner) values('"+uid(1)+"',true,true); reset session_replication_role;");
  const login=async i=>{
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid(i)]);
   await db.exec('set role authenticated');
  };
  const panel=(...args)=>query('select public.nakgo_wa_admin($1,$2,$3) r',args.length?args:[null,null,null]);
  await db.exec('set role anon');
  await assert.rejects(panel(),{code:'42501'});
  await login(2);
  await assert.rejects(panel(),{code:'42501'});
  await assert.rejects(panel(1,0,true),{code:'42501'});
  await login(1);
  await assert.rejects(query('select * from private.wa_groups'),{code:'42501'});
  assert.equal((await panel()).enabled,false);
  await db.exec('reset role;update private.wa_intake_settings set enabled=true');
  const ingest=async n=>{
   const messageId='group-'+String(n).repeat(64);
   const m={messageId,text:'private example',timestamp:Math.floor(Date.now()/1000),groupKey:(n===2?'b':'a').repeat(64)};
   assert.equal(await query('select public.nakgo_wa_ingest($1) r',[JSON.stringify([m])]),1);
   const job=await query('select public.nakgo_wa_claim() r');
   const draft={fields:{kind:'load',from:{city:'Ankara'},destinations:[{city:n===2?'İzmir':'Bursa'}],
    contactPhone:'+905000000001',vehicle:'Tır',body:'Kapalı kasa',amount:20,timing:'Bugün',cargo:'Palet'},issues:[],confidence:1,fingerprint:'a'.repeat(64)};
   await query('select public.nakgo_wa_finish($1,$2,$3) r',[job.id,job.lease,JSON.stringify([draft])]);
   return messageId;
  };
  const msg1=await ingest(1),msg2=await ingest(2);
  await login(1);
  const info=await panel();
  assert.deepEqual([info.sources,info.drafts,info.published,info.groups.length],[2,2,0,2]);
  assert.doesNotMatch(JSON.stringify(info),/500000|private example|aaaaa|group-/);
  const g=info.groups[0];
  await panel(g.id,g.revision,true);
  await assert.rejects(panel(g.id,g.revision,false),{code:'PT409'});
  const allow=(msg,phone='+905000000001')=>query("select public.nakgo_wa_permission($1,$2,'synthetic test only',now()+interval '12 hours',true) r",[msg,phone]);
  assert.equal(await allow(msg1),0,'paused');
  assert.equal(await allow(msg2,'+905000000002'),0,'wrong phone');
  assert.equal(await allow(msg2),1,'other group still publishes');
  await panel(g.id,1,false);
  assert.equal((await panel()).published,1,'resume does not replay');
  assert.equal(await allow(msg1),1,'matching permission');
  assert.equal(await allow(msg1),0,'idempotent');
  assert.equal((await panel()).published,2);

  // Signed group delivery through the real parser, restricted SQL worker and permission trigger.
  const {createHmac,randomBytes}=require('node:crypto');
  const {createWebhook}=require('../../server/whatsapp/webhook.cjs');
  const {processBatch}=require('../../server/whatsapp/worker.cjs');
  const env={META_APP_SECRET:randomBytes(32).toString('hex'),WHATSAPP_GROUP_IDS:'test',WHATSAPP_PHONE_NUMBER_ID:'fixture',WHATSAPP_INTAKE_ENABLED:'true'};
  let messageId;
  const webhook=createWebhook({env,groupsOnly:true,ingest:async messages=>{
   messageId=messages[0].messageId;
   await query('select public.nakgo_wa_ingest($1) r',[JSON.stringify(messages)]);
  }});
  const store={
   claim:()=>query('select public.nakgo_wa_claim() r'),
   complete:(id,lease,rows)=>query('select public.nakgo_wa_finish($1,$2,$3) r',[id,lease,JSON.stringify(rows)]),
   fail:()=>assert.fail('worker failed')
  };
  const deliver=async(id,age=0)=>{
   await db.exec('reset role; set role nakgo_wa_worker');
   const text='BUGÜN\nİZMİR / BERGAMA YÜKLER\n➡️ ESKİŞEHİR BOŞALTIR\nBOŞ PALET\n13.60 KAPALI\n-----\nISPARTA YÜKLER\n➡️ MUĞLA / BODRUM BOŞALTIR\nKERESTE\n13.60 KAPALI\n0500 000 00 01';
   const body=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{
    metadata:{phone_number_id:'fixture'},messages:[{id,group_id:'test',timestamp:String(Math.floor(Date.now()/1000)-age),type:'text',text:{body:text}}]
   }}]}]});
   messageId=null;
   const signature=createHmac('sha256',env.META_APP_SECRET).update(body).digest('hex');
   assert.equal((await webhook(new Request('https://test.invalid/',{method:'POST',body,headers:{'x-hub-signature-256':'sha256='+signature}}))).status,200);
   assert.ok(messageId);
   return messageId;
  };
  const run=async expected=>{
   await db.exec('reset role; set role nakgo_wa_worker');
   assert.deepEqual(await processBatch(store,2),{completed:expected,failed:0});
   await login(1);
  };
  const old=await deliver('expired',21600);
  await run(1);
  assert.equal(await allow(old),0);
  const fresh=await deliver('fresh');
  await assert.rejects(allow(fresh),{code:'42501'});
  await login(2);
  await assert.rejects(allow(fresh),{code:'42501'});
  await login(1);
  assert.equal(await allow(fresh),0);
  await run(1);
  assert.equal((await panel()).published,4,'two tonnage-free routes automatically published');
  await deliver('fresh');
  await run(0);
  const duplicate=await deliver('repeat');
  await run(1);
  assert.equal(await allow(duplicate),0,'same active routes');
  assert.equal((await panel()).published,4);
  await query("select public.nakgo_wa_permission($1,$2,'synthetic test only',now(),false) r",[fresh,'+905000000001']);
  assert.equal((await panel()).published,2,'both routes withdrawn');
  await db.exec('reset role');
  assert.equal(await query("select count(*)::int r from public.listings where wa_imported and status='closed' and not contact_consent"),2);
 }finally{await finish(db,null);}
});
