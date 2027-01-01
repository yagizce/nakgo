'use strict';
const {Miniflare,convertV4MiniflareOptions=options=>options}=require('miniflare');
const {createHmac}=require('node:crypto');
const assert=require('node:assert/strict');
const bundle=require('./build.cjs');
const test=require('node:test');

test('local workerd handles signed group intake, rejects unscoped messages, persists before ACK',async()=>{
 const ref='axkotffqrsddbrazhcwj';
 const bindings={NAKGO_ENV:'dev',WHATSAPP_INTAKE_ENABLED:'true',META_APP_SECRET:'synthetic',
  SUPABASE_URL:'https://'+ref+'.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_synthetic',
  WHATSAPP_WORKER_JWT:'test.'+Buffer.from(JSON.stringify({role:'nakgo_wa_worker',ref,exp:Date.now()/1000+300})).toString('base64url')+'.fake',
  WHATSAPP_GROUP_IDS:'permitted',WHATSAPP_PHONE_NUMBER_ID:'local'};
 const calls=[];
 let fail=false;
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,cf:false,script:await bundle(),compatibilityDate:'2026-01-01',
  compatibilityFlags:['nodejs_compat'],bindings,outboundService:async req=>{
   assert.equal(new URL(req.url).origin,bindings.SUPABASE_URL);
   const method=req.url.split('_').at(-1),body=await req.json();
   calls.push(method);
   if(fail)return new Response(null,{status:503});
   if(method==='ingest'){
    assert.equal(body.p_messages[0].fromPhone,null);
    return Response.json(1);
   }
   if(method==='claim')return Response.json({id:1,lease:'local',text:sample});
   assert.equal(method,'finish');
   const [draft]=body.p_drafts;
   assert.deepEqual(draft.issues,[]);
   assert.equal(draft.fields.contactPhone,'+905000000001');
   assert.equal(draft.fields.destinations[0].district,'Aliağa');
   return new Response(null,{status:204});
  }}));
 const sample='Sakarya yükleme Aliağa indirme Kapalı tır\n0500 000 00 01';
 async function send(text,group_id='permitted',secret='synthetic'){
  const body=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{
   metadata:{phone_number_id:'local'},messages:[{id:'test',group_id,timestamp:'1791800000',type:'text',text:{body:text}}]
  }}]}]});
  const res=await mf.dispatchFetch('https://example.invalid/api/whatsapp/webhook',{method:'POST',body,
   headers:{'x-hub-signature-256':'sha256='+createHmac('sha256',secret).update(body).digest('hex')}});
  await res.text();
  return res.status;
 }
 try{
  assert.equal(await send(sample,'permitted','wrong'),401);
  assert.equal(await send(sample,'other'),200);
  assert.equal(await send('Ankara Bursa'),200);
  assert.equal(calls.length,0);
  assert.equal(await send(sample),200);
  for(let i=0;i<100 && calls.length<3;i++) await new Promise(resolve=>setTimeout(resolve,10));
  assert.deepEqual(calls,['ingest','claim','finish']);
  fail=true;
  assert.equal(await send(sample),503);
 }finally{await mf.dispose();}
});
