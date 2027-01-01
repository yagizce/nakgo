// Local only. Exercise the signed hook and the actual SQL functions without secrets or HTTP.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {createHmac,randomBytes}=require('node:crypto');
const key=randomBytes(32), phone='905000000001', otp='123456';
const hash=(key,s,encoding)=>createHmac('sha256',key).update(s).digest(encoding);
const env={VERCEL_ENV:'preview',SUPABASE_URL:'https://axkotffqrsddbrazhcwj.supabase.co',
  IM_KEY:'mock',IM_HASH:'mock',IM_SENDER:'NAKGO',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_'+'mock',
  SMS_HASH_KEY:randomBytes(32).toString('hex'),SMS_HOOK_SECRET:'v1,whsec_'+key.toString('base64'),
  NAKGO_SMS_SEND:'dev-allowlist'};
env.SMS_DEV_PHONE_HASHES=hash(env.SMS_HASH_KEY,'phone:'+phone,'hex');
function request(id,user={phone},sms={sms_type:'sms'}){
  const body=JSON.stringify({user:{id:'offline',...user},sms:{otp,...sms}});
  const ts=String(Math.floor(Date.now()/1000));
  return new Request('https://offline.invalid',{method:'POST',body,headers:{
    'webhook-id':id,'webhook-timestamp':ts,'webhook-signature':'v1,'+hash(key,id+'.'+ts+'.'+body,'base64')}});
}
test('Reject missing, mismatched and anonymous identities before any reservation',async()=>{
  const {smsDev}=await import('../../server/sms/dev.mjs');
  let calls=0;
  const {hook}=smsDev(env,async()=>{calls++;throw Error()});
  for(const [identity,type] of [[{},'sms'],[{phone},'phone_change'],[{new_phone:phone},'sms'],
      [{phone,is_anonymous:true},'sms'],[{phone:'905000000002'},'sms']]){
    assert.equal((await hook(request('invalid',identity,{phone,sms_type:type}))).status,401);
  }
  assert.equal(calls,0);
});
test('Signed hook + PostgreSQL + simulated provider', async t=>{
  const {smsDev}=await import('../../server/sms/dev.mjs');
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec('create role anon;create role authenticated;create role service_role;create schema private');
  await db.exec(readFileSync(join(__dirname,'sms-guard.sql'),'utf8'));
  await db.exec('set role service_role');
  const age=()=>db.exec("reset role;update private.sms_dev_slots set reserved_at=reserved_at-interval '61 seconds';set role service_role");
  const rpc=env.SUPABASE_URL+'/rest/v1/rpc/nakgo_sms_';
  let attempts=0, fault='', invalid=false;
  const {hook}=smsDev(env,async(url,init)=>{
    const b=JSON.parse(init.body);
    if(init.method!=='POST'||init.redirect!=='error'||init.cache!=='no-store'||!init.signal)invalid=true;
    if(url===rpc+'reserve'||url===rpc+'accept'){
      if(init.headers.apikey!==env.SUPABASE_SERVICE_ROLE_KEY || Object.values(b).some(x=>!/^[0-9a-f]{64}$/.test(x)))invalid=true;
      if(url===rpc+'accept'&&fault==='receipt')return Response.json(false);
      const result=url===rpc+'reserve'
        ? await db.query('select public.nakgo_sms_reserve($1,$2) v',[b.p_event,b.p_phone])
        : await db.query('select public.nakgo_sms_accept($1) v',[b.p_event]);
      return Response.json(result.rows[0].v);
    }
    if(url!=='https://api.iletimerkezi.com/v1/send-sms/json'||init.headers.apikey)invalid=true;
    const order=b.request.order;
    if(order.sender!=='NAKGO'||JSON.stringify(order.message.receipents.number)!==JSON.stringify([phone])||
        !order.message.text.includes(otp))invalid=true;
    attempts++;
    if(fault==='timeout')throw new DOMException('mock','TimeoutError');
    return Response.json({response:{status:{code:200},order:{id:1}}});
  });
  async function call(id){
    const r=await hook(request(id));
    assert.match(r.headers.get('cache-control'),/no-store/);
    const body=await r.text();
    for(const secret of [otp,phone,env.SMS_HASH_KEY,env.SUPABASE_SERVICE_ROLE_KEY])assert.ok(!body.includes(secret));
    return r.status;
  }
  const results=await Promise.all(Array.from({length:10},()=>call('first')));
  assert.ok(results.includes(200)&&results.every(s=>s===200||s===429));
  assert.equal(await call('first'),200);
  assert.equal(await call('second'),429);
  assert.equal(attempts,1);
  for(fault of ['timeout','receipt']){
    await age();
    assert.equal(await call(fault),503);
    assert.equal(await call(fault),429);
    assert.equal(await call(fault+'-new'),429);
  }
  assert.equal(attempts,3);
  fault='';
  await db.exec("reset role;update private.sms_dev_slots set reserved_at=reserved_at-interval '61 minutes';set role service_role");
  assert.equal(await call('recovered'),200);
  assert.equal(attempts,4);
  assert.equal(invalid,false);
});
