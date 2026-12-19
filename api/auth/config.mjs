// Public browser configuration only. Production requires an explicit switch and its own project.
const PRODUCTION_SUPABASE_URL = 'https://fimlifldsivecezbxwuo.supabase.co';
export function publicAuthConfig(env) {
    if (env.NAKGO_AUTH_ENABLED !== 'true') return {enabled:false};
    const production = env.VERCEL_ENV === 'production';
    if (production && env.NAKGO_PRODUCTION_AUTH_ENABLED !== 'true') return {enabled:false};
    const url = env.SUPABASE_URL || '', publishableKey = env.SUPABASE_PUBLISHABLE_KEY || '';
    if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) ||
        !/^sb_publishable_[A-Za-z0-9_-]{16,200}$/.test(publishableKey)) return null;
    // A copied DEV variable cannot connect a production release to DEV; previews cannot use PROD.
    if (production !== (url === PRODUCTION_SUPABASE_URL)) return null;
    // Enable linking before switching sign-in. Never introduce a new login method on production here.
    const mode = env.NAKGO_PHONE_AUTH;
    const phoneAuth = !production && url === 'https://axkotffqrsddbrazhcwj.supabase.co' &&
        ['link','sms','sms-register'].includes(mode) ? {phoneAuth:mode} : {};
    const balance = env.VERCEL_ENV==='preview' && url==='https://axkotffqrsddbrazhcwj.supabase.co' &&
        env.NAKGO_SMS_BALANCE==='dev' ? {smsBalance:true} : {};
    return {enabled:true,url,publishableKey,marketplaceEnabled:true,...phoneAuth,...balance};
}

export default function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!['GET','HEAD'].includes(req.method)) {
        res.setHeader('Allow', 'GET, HEAD');
        res.statusCode = 405;
        return res.end(JSON.stringify({error:'Method not allowed'}));
    }
    const config = publicAuthConfig(process.env);
    res.statusCode = config ? 200 : 503;
    res.end(req.method === 'HEAD' ? '' : JSON.stringify(config || {enabled:false}));
}
