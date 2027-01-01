import {publicAuthConfig} from '../../api/auth/config.mjs';

const host = 'nakgo-sms-dev.yagizyedek8.workers.dev';
const project = 'https://axkotffqrsddbrazhcwj.supabase.co';
const reply = (status, data={}) => Response.json(data,{status,headers:{
    'cache-control':'private, no-store','x-content-type-options':'nosniff'
}});

// Isolated rehearsal. No service role, OTP provider, or account writes.
export default {
    async fetch(req,env) {
        const {origin,pathname} = new URL(req.url);
        if(origin!=='https://'+host || env.NAKGO_ENV!=='dev' || env.SUPABASE_URL!==project ||
            env.VERCEL_ENV==='production') return reply(403);
        const config=publicAuthConfig({VERCEL_ENV:'preview',NAKGO_AUTH_ENABLED:'true',
            SUPABASE_URL:project,SUPABASE_PUBLISHABLE_KEY:env.SUPABASE_PUBLISHABLE_KEY});
        if(!config || !/^0x[\w-]{16,64}$/.test(env.TURNSTILE_SITE_KEY||'') ||
            !/^0x[\w-]{16,100}$/.test(env.TURNSTILE_SECRET||'')) return reply(503);
        if(pathname==='/api/auth/config' && req.method==='GET')
            return reply(200,{...config,phoneAuth:'link',phoneRehearsal:true,siteKey:env.TURNSTILE_SITE_KEY});
        if(pathname!=='/api/auth/phone-check')return reply(404);
        if(req.method!=='POST'||req.headers.get('origin')!==origin)return reply(403);
        const authorization=req.headers.get('authorization');
        if(!/^Bearer [\w.-]{24,4096}$/.test(authorization||''))return reply(401);
        const token=req.headers.get('x-nakgo-turnstile');
        if(!token || token.length>2048)return reply(400);
        // Reject redirects via response.ok without forwarding credentials elsewhere.
        const options={redirect:'manual',signal:AbortSignal.timeout(7000)};
        let stage='session';
        try{
            const user=await fetch(project+'/auth/v1/user',{...options,headers:{
                authorization,apikey:config.publishableKey}});
            if(!user.ok)return reply(401,{stage});
            const account=await user.json();
            if(!account.id||account.is_anonymous||account.phone_confirmed_at||
                account.id!==req.headers.get('x-nakgo-account'))return reply(403,{stage});
            stage='captcha';
            const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
                ...options,method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token})});
            if(!response.ok)return reply(503,{stage});
            const check=await response.json();
            if(check.success!==true||check.hostname!==host||check.action!=='link_phone')return reply(403,{stage});
            return reply(200,{rehearsal:true});
        }catch{return reply(503,{stage});}
    }
};
