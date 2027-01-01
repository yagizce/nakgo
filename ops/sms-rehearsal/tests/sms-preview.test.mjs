import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../ops/dev/sms-preview.mjs';
const hostname='nakgo-sms-dev.yagizyedek8.workers.dev',origin='https://'+hostname;
const env={NAKGO_ENV:'dev',SUPABASE_URL:'https://axkotffqrsddbrazhcwj.supabase.co',
    SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'a'.repeat(22),
    TURNSTILE_SITE_KEY:'0x'+'s'.repeat(20),TURNSTILE_SECRET:'0x'+'k'.repeat(32)};
test('DEV config denies missing keys and wrong targets, never exposes the secret',async()=>{
    const req=new Request(origin+'/api/auth/config');
    for(const patch of [{TURNSTILE_SECRET:''},{NAKGO_ENV:'prod'},{SUPABASE_URL:'https://example.org'}])
        assert.ok(!(await worker.fetch(req,{...env,...patch})).ok);
    const config=await (await worker.fetch(req,env)).json();
    assert.equal(config.phoneRehearsal,true);
    assert.equal(config.phoneAuth,'link');
    assert.ok(!JSON.stringify(config).includes(env.TURNSTILE_SECRET));
});
test('only verified session + matching account + successful hostname/action check pass',async t=>{
    let user={id:'old'},check={success:true,hostname,action:'link_phone'};
    const calls=[];
    t.mock.method(globalThis,'fetch',async(url,init)=>{
        calls.push(url);
        if(url===env.SUPABASE_URL+'/auth/v1/user'&&!init.method)return Response.json(user);
        if(url==='https://challenges.cloudflare.com/turnstile/v0/siteverify'&&init.method==='POST')
            return Response.json(check);
        throw Error();
    });
    const run=async(headers={})=>(await worker.fetch(new Request(origin+'/api/auth/phone-check',{method:'POST',
        headers:{origin,authorization:'Bearer '+'x'.repeat(32),'x-nakgo-account':'old','x-nakgo-turnstile':'test',...headers}}),env)).status;
    assert.equal(await run({origin:'https://example.org'}),403);
    assert.equal(await run({authorization:''}),401);
    assert.equal(await run({'x-nakgo-turnstile':''}),400);
    assert.equal(calls.length,0);
    assert.equal(await run({'x-nakgo-account':'other'}),403);
    assert.equal(await run(),200);
    for(const patch of [{success:false},{hostname:'example.org'},{action:'other'}]){
        check={success:true,hostname,action:'link_phone',...patch};
        assert.equal(await run(),403);
    }
    user={id:'old',phone_confirmed_at:'already'};
    assert.equal(await run(),403);
    globalThis.fetch.mock.mockImplementation(async()=>{throw Error()});
    assert.equal(await run(),503);
});
