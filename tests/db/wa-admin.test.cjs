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
  await assert.rejects(panel(g.id,g.revision,false),{code:'40001'});
  const allow=(msg,phone='+905000000001')=>query("select public.nakgo_wa_permission($1,$2,'synthetic test only',now()+interval '12 hours',true) r",[msg,phone]);
  assert.equal(await allow(msg1),0,'paused');
  assert.equal(await allow(msg2,'+905000000002'),0,'wrong phone');
  assert.equal(await allow(msg2),1,'other group still publishes');
  await panel(g.id,1,false);
  assert.equal((await panel()).published,1,'resume does not replay');
  assert.equal(await allow(msg1),1,'matching permission');
  assert.equal(await allow(msg1),0,'idempotent');
  assert.equal((await panel()).published,2);
 }finally{await finish(db,null);}
});
