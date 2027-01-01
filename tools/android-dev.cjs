const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { scriptSrc, styleSrc } = require('./bundle');

const root = path.resolve(__dirname, '..');
const dev = 'https://axkotffqrsddbrazhcwj.supabase.co';
const configUrl = 'https://nakgo-193-dev.yagizyedek8.workers.dev/api/auth/config';
const deletionUrl = 'https://nakgo-account-deletion-dev.yagizyedek8.workers.dev/hesap-silme';
const outfile = path.join(root, 'www', 'index.html');

function replace(html, before, after) {
    assert.equal(html.split(before).length, 2, 'Android bundle source has changed');
    return html.replace(before, () => after);
}

// Both mobile shells share the same locked DEV client and DevLinks contract.
async function buildMobileDev() {
    const platform = process.argv[2] ?? 'android';
    assert(['android', 'ios'].includes(platform) && process.argv.length <= 3, 'Unexpected platform');
    const response = await fetch(configUrl, { redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('DEV Auth configuration unavailable');
    const { url, publishableKey, enabled, marketplaceEnabled, api } = await response.json();
    assert(url === dev && /^sb_publishable_[A-Za-z0-9_-]{16,200}$/.test(publishableKey)
        && enabled === true && marketplaceEnabled === true && api === 'v0', 'Unexpected DEV Auth configuration');
    const devConfig = { url, publishableKey, enabled, marketplaceEnabled, api };
    const sdkUrl = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/dist/umd/supabase.js';
    const responseSdk = await fetch(sdkUrl, { redirect: 'error', signal: AbortSignal.timeout(20000) });
    assert(responseSdk.ok, 'Cannot fetch Android SDK dependency');
    const sdk = Buffer.from(await responseSdk.arrayBuffer());
    const sri = 'sha384-' + require('node:crypto').createHash('sha384').update(sdk).digest('base64');

    execFileSync(process.execPath, ['tools/dev.js', 'www'], {
        cwd: root, env: { ...process.env, NAKGO_WWW: path.join(root, 'www') }, stdio: 'inherit'
    });

    let html = fs.readFileSync(outfile, 'utf8').replaceAll('\r\n', '\n');
    assert(html.includes(`script.integrity = '${sri}'`), 'Unexpected Supabase SDK checksum');
    html = replace(html, sdkUrl, '/supabase.js');
    html = html.replaceAll('https://nakgo.vercel.app/', new URL('/', configUrl).href);
    assert(!html.includes('nakgo.vercel.app'), 'Non-DEV link');
    fs.writeFileSync(path.join(root, 'www', 'supabase.js'), sdk);
    html = replace(html, "window.fetch('/api/auth/config', {cache:'no-store', signal:timeoutSignal(8000)})",
        `Promise.resolve(Response.json(${JSON.stringify(devConfig)}))`);
    html = replace(html, 'if (!configOK(config)) return endBoot();',
        `if (!configOK(config) || config.url !== ${JSON.stringify(dev)}) return endBoot();`);
    // The installed DEV build uses existing DEV password accounts. Redirect-based
    // flows require a separate native callback registration.
    html = replace(html, 'detectSessionInUrl:true', 'detectSessionInUrl:false');
    html = replace(html, "function openAuth(kind='signin') {",
        "function openAuth(kind='signin') { if(!['signin','profile','change'].includes(kind))return toast('DEV · Mevcut test hesabınla giriş yap');");
    html = replace(html, '</style>',
        '#account-google,#account-forgot,#account-register,[data-auth-open="signup"]{display:none!important}\n</style>');
    html = replace(html, '<button class="chip" id="account-delete">Hesabımı sil</button>',
        `<button class="chip" id="account-delete">Hesabımı sil</button><a class="chip" href="${deletionUrl}">Destekten silme talebi</a>`);
    html = replace(html, 'window.location.href = channel === "call" ? "tel:" + n : "https://wa.me/" + n.slice(1);',
        'await window.Capacitor.Plugins.DevLinks.openContact({channel, phone:n});');

    // Keep the active DEV schema's owner-only status RPCs without changing shared
    // application modules or falling back to a generic write for a status change.
    const columns = html.match(/const listingColumns='([^']+)'/)[1];
    const privateColumns = new Set(['owner_label', 'contact_consent', 'contact_phone']);
    const visibleColumns = columns.split(',').filter(column => !privateColumns.has(column)).join(',');
    html = replace(html, `const listingColumns='${columns}'`, `const listingColumns='${visibleColumns}'`);
    // The combined client already implements both owner RPCs. Android must
    // fail closed even when PostgREST cannot find the requested function.
    for (const rpc of ['nakgo_my_listings','nakgo_listing_set_active']) {
        assert.equal(html.split("client.rpc('" + rpc + "'").length, 2);
    }
    const fallback = "if(result.error?.code!=='PGRST202')return listingResult(result,account);";
    assert.equal(html.split(fallback).length, 3);
    html = html.replaceAll(fallback, 'return listingResult(result,account);');
    html = replace(html, "if(own&&typeof client.rpc==='function'){", "if(own){");
    html = replace(html, "includes(values.status)&&typeof client.rpc==='function'){", "includes(values.status)){");

    // Android's localhost serves files only. Reuse the same EPDK parser and
    // pricing rules without redirecting any application traffic to Production.
    const fuel = fs.readFileSync(path.join(root, 'server/fuel-price.cjs'), 'utf8')
        .replaceAll('\r\n', '\n').split('module.exports =')[0];
    html = replace(html, 'function liveFuelPrice(city) {', `
    const androidFuel = (() => {
        ${fuel}
        const handler = createHandler({fetchImpl: async (url, {headers, body}) => {
            const r = await Capacitor.Plugins.CapacitorHttp.post({
                url, headers:{...headers, Connection:'close', 'Accept-Encoding':'identity'},
                data:body, responseType:'text', disableRedirects:true,
                connectTimeout:5000, readTimeout:8000
            });
            return new Response(r.data, {status:r.status});
        }});
        let queue = Promise.resolve();
        return city => {
            const key = 'ng-epdk-v1:' + city;
            try {
                const hit = JSON.parse(localStorage.getItem(key));
                if (hit && hit.city === city && hit.price > 0 && hit.price < 1000 &&
                    /^\\d{4}-\\d{2}-\\d{2}$/.test(hit.date) && hit.at <= Date.now() && Date.now()-hit.at < TTL)
                    return Promise.resolve(Response.json(hit));
            } catch {}
            const next = queue.then(async () => {
                const r = await handler(new Request('https://localhost/api/fuel-price?city='+encodeURIComponent(city)));
                if (r.ok) {
                    const value = await r.clone().json();
                    try { localStorage.setItem(key, JSON.stringify({...value, at:Date.now()})); } catch {}
                }
                return r;
            });
            queue = next.then(()=>{},()=>{});
            return next;
        };
    })();
    function liveFuelPrice(city) {`);
    html = replace(html, 'fetch("/api/fuel-price?city=" + encodeURIComponent(city))', 'androidFuel(city)');
    if (platform === 'ios') {
        // Capacitor uses a custom scheme. A serialized opaque origin cannot be a URL base.
        html = replace(html, "new URL('/?'+address.hash.slice(1),location.origin).searchParams",
            "new URLSearchParams(address.hash.slice(1))");
        html = replace(html, "new URL('/', location.origin).href", "new URL('/', location.href).href");
        html = replace(html, '<script>', `<script>
if (!Response.json) Response.json = data => new Response(JSON.stringify(data), {
    headers: {'Content-Type': 'application/json'}
});`);
    }
    const policy = require('../vercel.json').headers[0].headers.find(h => h.key === 'Content-Security-Policy').value
        .replace(/script-src [^;]+/, () => scriptSrc(html).replace(' https://cdn.jsdelivr.net', ''))
        .replace(/style-src [^;]+/, () => styleSrc(html))
        .replace(/connect-src [^;]+/, `connect-src 'self' ${dev}`)
        .replace('; frame-ancestors \'self\'', '');
    assert(!policy.includes('*.supabase.co') && !policy.includes('unsafe-inline'));
    html = replace(html, '<head>', `<head>\n<meta http-equiv="Content-Security-Policy" content="${policy}">`);
    fs.writeFileSync(outfile, html);

    const nativeConfig = require('../capacitor.config.json');
    assert.equal(nativeConfig.server.androidScheme, 'https');
    assert(!nativeConfig.server.url && !nativeConfig.server.allowNavigation && !nativeConfig.server.cleartext);
    execFileSync(process.execPath, ['node_modules/@capacitor/cli/bin/capacitor', 'sync', platform], {
        cwd: root, stdio: 'inherit'
    });
    if (platform === 'ios') {
        const file = path.join(root, 'ios/App/App/capacitor.config.json');
        const config = JSON.parse(fs.readFileSync(file, 'utf8'));
        config.appId = 'com.nakgo.app.dev';
        config.appName = 'NakGo DEV';
        config.loggingBehavior = 'none';
        config.ios.webContentsDebuggingEnabled = false;
        fs.writeFileSync(file, JSON.stringify(config, null, 2));
    }
}

buildMobileDev().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
