import test from 'node:test';
import assert from 'node:assert/strict';
import {apiTest} from '../ops/dev/apitest.mjs';
function fixture(titles=['APITEST'],sms=100,fail=false){
    const calls=[];
    const client=apiTest({key:'mock',hash:'mock'},async(url,opts)=>{
        assert.equal(opts.redirect,'error');
        const action=url.split('/').at(-2);
        const {request}=JSON.parse(opts.body);
        calls.push(action);
        if(action==='send-sms'){
            assert.equal(request.order.sender,'APITEST');
            assert.deepEqual(request.order.message.receipents.number,['905000000000']);
            assert.equal(request.order.iys,'0');
            assert.match(request.order.message.text,/^TEST /);
            if(fail)throw Error('timeout');
        }
        return Response.json({response:{status:{code:200},balance:{sms},senders:{sender:titles},
            order:{id:'123',total:1,delivered:1,price:2,sender:'APITEST'}}});
    });
    return {client,calls};
}
test('one test recipient, report without phone or message',async()=>{
    const {client,calls}=fixture();
    const {id}=await client.start('905000000000',true);
    assert.deepEqual(await client.report(id),{status:'delivered',credits:2});
    assert.deepEqual(calls,['get-balance','get-sender','send-sms','get-report']);
});
test('requires explicit approval, a single valid number, test sender and credits',async()=>{
    for(const [f,n,a] of [[fixture(),'905000000000',false],[fixture(),'invalid',true],
        [fixture(['NAKGO']),'905000000000',true],[fixture([],1),'905000000000',true]]){
        await assert.rejects(f.client.start(n,a));
        assert.ok(!f.calls.includes('send-sms'));
    }
});
test('no repeat after unknown outcome',async()=>{
    const {client,calls}=fixture(undefined,100,true);
    await assert.rejects(client.start('905000000000',true));
    await assert.rejects(client.start('905000000000',true));
    assert.equal(calls.filter(x=>x==='send-sms').length,1);
});
