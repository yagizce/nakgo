import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';
import {smsDev} from '../server/sms/dev.mjs';
const key=randomBytes(32), phone='905001234567', user={id:'sample',phone},sms={otp:'123456'};
const env={SUPABASE_URL:'https://axkotffqrsddbrazhcwj.supabase.co',VERCEL_ENV:'preview',
    IM_KEY:'mock',IM_HASH:'mock',IM_SENDER:'NAKGO',SMS_HASH_KEY:randomBytes(32).toString('hex'),
    SUPABASE_SERVICE_ROLE_KEY:'sb_secret_'+'mock',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'mock',
    NAKGO_SMS_SEND:'dev-allowlist',NAKGO_SMS_BALANCE:'dev',SMS_HOOK_SECRET:'v1,whsec_'+key.toString('base64')};
env.SMS_DEV_PHONE_HASHES=createHmac('sha256',env.SMS_HASH_KEY).update('phone:'+phone).digest('hex');
function request(data={user,sms},age=0,tamper=false){
    const body=JSON.stringify(data),ts=Math.floor(Date.now()/1000)-age;
    const sig=createHmac('sha256',key).update('event.'+ts+'.'+body).digest('base64');
    return new Request('https://example.invalid',{method:'POST',body:body+(tamper?' ':''),
        headers:{'webhook-id':'event','webhook-timestamp':String(ts),'webhook-signature':'v1,'+sig}});
}
function fixture(options={}){
    const calls=[];
    const service=smsDev({...env,...options.env},async(url,init)=>{
        const body=JSON.parse(init.body);
        calls.push({url,body});
        if(url.endsWith('_reserve'))return Response.json(options.reserve??'reserved');
        if(url.endsWith('_accept'))return Response.json(true);
        if(url.endsWith('_role'))return Response.json(options.admin??false);
        if(options.fail)throw Error('private upstream error');
        return Response.json({response:{status:{code:options.code??200},order:{id:'1'},balance:{sms:options.amount??500}}});
    });
    return {...service,calls};
}
test('no outgoing calls without DEV config, valid signature, destination and code',async()=>{
    for(const patch of [{VERCEL_ENV:'production'},{SUPABASE_URL:'https://example.invalid'},{NAKGO_SMS_SEND:''},{SMS_DEV_PHONE_HASHES:''}]){
        const f=fixture({env:patch});assert.equal((await f.hook(request())).status,403);assert.equal(f.calls.length,0);
    }
    const f=fixture();
    for(const req of [request(undefined,301),request(undefined,0,true),request({user,sms:{otp:'0'}}),
        request({user:{...user,new_phone:'905000000001'},sms}),request({user,sms:{...sms,phone:'905000000002'}})]){
        assert.equal((await f.hook(req)).status,401);
    }
    assert.equal(f.calls.length,0);
});
test('signed OTP and initial binding use a single intended recipient',async()=>{
    for(const data of [{user,sms},{user:{id:'old',phone:'',new_phone:'+'+phone},sms},
        {user:{id:'old',phone:'905000000002',new_phone:phone},sms:{...sms,phone}}]){
        const f=fixture();assert.equal((await f.hook(request(data))).status,200);
        assert.equal(f.calls.length,3);
        const [reserve,send,accept]=f.calls;
        assert.match(reserve.body.p_phone,/^[a-f0-9]{64}$/);
        assert.deepEqual(Object.keys(reserve.body),['p_event','p_phone']);
        assert.equal(accept.body.p_event,reserve.body.p_event);
        assert.equal(send.url,'https://api.iletimerkezi.com/v1/send-sms/json');
        assert.deepEqual(send.body.request.order.message.receipents.number,[phone]);
        assert.equal(send.body.request.order.iys,'0');
    }
});
test('duplicates, quota and provider failures never retry automatically',async()=>{
    for(const [opts,status,count] of [[{reserve:'duplicate'},200,1],[{reserve:'blocked'},429,1],[{fail:true},503,2],[{code:452},503,2]]){
        const f=fixture(opts),res=await f.hook(request());assert.equal(res.status,status);assert.equal(f.calls.length,count);
        assert.doesNotMatch(await res.text(),/private|123456|90500/);
    }
});
test('balance requires strict admin success, rejects invalid values, exposes only count',async()=>{
    const req=new Request('https://example.invalid',{headers:{authorization:'Bearer '+randomBytes(32).toString('hex')}});
    for(const admin of [false,'true',null]){
        const f=fixture({admin});assert.equal((await f.balance(req)).status,403);assert.equal(f.calls.length,1);
    }
    assert.equal((await fixture().balance(new Request(req.url))).status,401);
    assert.equal((await fixture({admin:true,amount:-1}).balance(req)).status,503);
    const f=fixture({admin:true,amount:'0'}),res=await f.balance(req);
    assert.deepEqual(await res.json(),{remaining:0,capacity:5000});
    assert.equal(f.calls[1].url,'https://api.iletimerkezi.com/v1/get-balance/json');
});
