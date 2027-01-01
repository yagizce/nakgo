import {createHmac,timingSafeEqual} from 'node:crypto';

const DEV='https://axkotffqrsddbrazhcwj.supabase.co';
const reply=(status,data={})=>Response.json(data,{status,headers:{'cache-control':'private, no-store'}});
const failure=(status=400)=>reply(status,{error:{http_code:status,message:'SMS isteği tamamlanamadı.'}});
const mac=(secret,value)=>createHmac('sha256',secret).update(value).digest();
const tr=value=>typeof value==='string' && /^\+?905\d{9}$/.test(value)?value.replace(/^\+/,''):'';

async function verify(req,secret){
    const id=req.headers.get('webhook-id'), ts=req.headers.get('webhook-timestamp');
    const signatures=req.headers.get('webhook-signature')||'';
    if(!/^[\w-]{1,128}$/.test(id||'')||!/^\d{10}$/.test(ts||'')||
        Math.abs(Date.now()/1000-Number(ts))>300||signatures.length>1024||
        Number(req.headers.get('content-length'))>32768)throw Error();
    const match=/^v1,whsec_([a-zA-Z0-9+/]+={0,2})$/.exec(secret||'');
    const key=Buffer.from(match?.[1]||'','base64');
    if(key.length<24)throw Error();
    const chunks=[];let length=0;
    for await(const chunk of req.body){
        length+=chunk.length;
        if(length>32768)throw Error();
        chunks.push(chunk);
    }
    const raw=Buffer.concat(chunks);
    const expected=mac(key,Buffer.concat([Buffer.from(id+'.'+ts+'.'),raw]));
    if(!signatures.split(' ').some(s=>{
        if(!/^v1,[a-zA-Z0-9+/]{43}=$/.test(s))return false;
        return timingSafeEqual(expected,Buffer.from(s.slice(3),'base64'));
    }))throw Error();
    const {user,sms}=JSON.parse(raw.toString('utf8'));
    // Older hook payloads can contain both a current and a pending phone.
    // Never guess which number should receive a login code.
    const current=tr(user?.phone), pending=tr(user?.new_phone);
    const target=sms?.phone || (sms?.sms_type==='phone_change' ? pending :
        sms?.sms_type==='sms' ? current : current && pending && current!==pending ? '' : pending || current);
    const phone=tr(target);
    if(!phone || user?.is_anonymous || (phone!==current && phone!==pending) ||
        (sms?.sms_type==='phone_change' && phone!==pending) ||
        (sms?.sms_type==='sms' && phone!==current))throw Error();
    if(!phone || !user?.id || typeof sms?.otp!=='string'||!/^\d{6}$/.test(sms.otp)||
        (sms.sms_type && !['sms','phone_change'].includes(sms.sms_type)))throw Error();
    return {phone,otp:sms.otp,id};
}

export function smsDev(env,send){
    if(typeof send!=='function')throw Error('Offline transport required');
    const enabled=env.VERCEL_ENV==='preview' && env.SUPABASE_URL===DEV &&
        env.IM_KEY && env.IM_HASH && env.IM_SENDER==='NAKGO';
    async function post(url,body,headers,signal){
        const response=await send(url,{method:'POST',redirect:'error',cache:'no-store',signal,
            headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});
        if(!response.ok)throw Error();
        return response.json();
    }
    async function provider(action,fields,signal){
        const {response}=await post('https://api.iletimerkezi.com/v1/'+action+'/json',
            {request:{authentication:{key:env.IM_KEY,hash:env.IM_HASH},...fields}},{},signal);
        if(String(response?.status?.code)!=='200')throw Error();
        return response;
    }
    async function hook(req){
        if(req.method!=='POST'||!enabled||env.NAKGO_SMS_SEND!=='dev-allowlist'||
            !env.SUPABASE_SERVICE_ROLE_KEY?.startsWith('sb_secret_')||!env.SMS_HASH_KEY||env.SMS_HASH_KEY.length<32)return failure(403);
        const signal=AbortSignal.timeout(4200);
        let payload;
        try{payload=await verify(req,env.SMS_HOOK_SECRET);}catch{return failure(401);}
        const {phone,id,otp}=payload;
        const hash=value=>mac(env.SMS_HASH_KEY,value).toString('hex');
        const p_phone=hash('phone:'+phone), p_event=hash('event:'+id);
        if(!(env.SMS_DEV_PHONE_HASHES||'').split(',').includes(p_phone))return failure(403);
        const rpc=(name,body)=>post(DEV+'/rest/v1/rpc/nakgo_sms_'+name,body,
            {apikey:env.SUPABASE_SERVICE_ROLE_KEY},signal);
        try{
            const verdict=await rpc('reserve',{p_event,p_phone});
            if(verdict==='duplicate')return reply(200);
            if(verdict!=='reserved')return failure(429);
            const response=await provider('send-sms',{order:{sender:env.IM_SENDER,iys:'0',
                message:{text:'NakGo giris kodunuz: '+otp+'. Bu kodu kimseyle paylasmayin.',receipents:{number:[phone]}}}},signal);
            if(!/^[1-9]\d*$/.test(String(response.order?.id))||await rpc('accept',{p_event})!==true)throw Error();
            return reply(200);
        }catch{return failure(503);}
    }
    async function balance(req){
        if(!enabled||env.NAKGO_SMS_BALANCE!=='dev'||req.method!=='GET'||
            !env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_'))return reply(404);
        const authorization=req.headers.get('authorization');
        if(!/^Bearer [\w.-]{24,4096}$/.test(authorization||''))return reply(401);
        const signal=AbortSignal.timeout(4000);
        try{
            const allowed=await post(DEV+'/rest/v1/rpc/nakgo_admin_role',{},
                {apikey:env.SUPABASE_PUBLISHABLE_KEY,authorization},signal);
            if(allowed!==true)return reply(403);
        }catch{return reply(403);}
        try{
            const value=(await provider('get-balance',{},signal)).balance?.sms;
            if(!['number','string'].includes(typeof value)||!/^\d{1,10}$/.test(String(value)))throw Error();
            return reply(200,{remaining:Number(value),capacity:5000});
        }catch{return reply(503);}
    }
    return {hook,balance};
}
