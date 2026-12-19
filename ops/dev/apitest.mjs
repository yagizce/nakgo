// Local acceptance only. Never route Supabase OTPs to APITEST.
export function apiTest({key,hash},send=fetch){
    let attempted=false;
    async function call(action,fields={}){
        const res=await send('https://api.iletimerkezi.com/v1/'+action+'/json',{
            method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
            headers:{'content-type':'application/json'},
            body:JSON.stringify({request:{authentication:{key,hash},...fields}})
        });
        const {response}=await res.json();
        const code=String(response?.status?.code);
        if(!res.ok||code!=='200')throw Error(/^\d{3}$/.test(code)?code:'api');
        return response;
    }
    async function balance(){
        const value=(await call('get-balance')).balance?.sms;
        if(!/^\d{1,9}$/.test(String(value)))throw Error('balance');
        return Number(value);
    }
    async function start(number,approved){
        if(attempted||approved!==true||!/^905\d{9}$/.test(number))throw Error('blocked');
        attempted=true;
        const before=await balance();
        if(before<2)throw Error('insufficient');
        const titles=(await call('get-sender')).senders?.sender??[];
        if(!Array.isArray(titles)||titles.some(t=>t!=='APITEST'))throw Error('sender');
        const order={sender:'APITEST',iys:'0',message:{
            text:'TEST NakGo DEV API kontrolu',receipents:{number:[number]}}};
        const id=String((await call('send-sms',{order})).order?.id);
        if(!/^[1-9]\d*$/.test(id))throw Error('unknown');
        return {before,id};
    }
    async function report(id){
        if(!/^[1-9]\d*$/.test(id))throw Error('id');
        const {order}=await call('get-report',{order:{id:String(id),page:'1',rowCount:'1'}});
        if(String(order?.id)!==String(id)||order.sender!=='APITEST'||Number(order.total)!==1)throw Error('report');
        return {status:Number(order.delivered)===1?'delivered':Number(order.undelivered)===1?'undelivered':'pending',
            credits:/^\d{1,6}$/.test(String(order.price))?Number(order.price):null};
    }
    return {balance,start,report};
}
