import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require = createRequire(process.env.NAKGO_TEST_DEPENDENCIES || import.meta.url);
const {Miniflare} = require('miniflare');
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import {previewFetch,safe} from './build.cjs';
import worker from './worker.mjs';
const site='https://nakgo-193-dev.yagizyedek8.workers.dev',project='https://axkotffqrsddbrazhcwj.supabase.co';
const bindings={NAKGO_ENV:'dev',SUPABASE_URL:project,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'x'.repeat(24)};
const cfg=JSON.parse(fs.readFileSync(new URL('wrangler.json',import.meta.url)));
assert.equal(cfg.name,'nakgo-193-dev');
assert.deepEqual(cfg.vars,{NAKGO_ENV:'dev',SUPABASE_URL:project});
assert.deepEqual(cfg.triggers.crons,[]);
assert(!cfg.routes&&!cfg.route&&!cfg.preview_urls);
const mf=new Miniflare({cf:false,modules:true,scriptPath:fileURLToPath(new URL('worker.mjs',import.meta.url)),modulesRoot:fileURLToPath(new URL('.',import.meta.url)),compatibilityDate:'2026-01-01',bindings});
try{
 const config=await mf.dispatchFetch(site+'/api/auth/config');
 assert.equal(config.status,200);assert.equal(config.headers.get('cache-control'),'private, no-store');
 const data=await config.json();assert.equal(data.url,project);assert.equal(data.api,'v0');assert(!data.phoneAuth);
 for(const [url,method,code] of [['https://example.invalid/api/auth/config','GET',403],[site+'/api/auth/config','POST',405],[site+'/api/whatsapp/webhook','GET',404],[site+'/api/auth/phone-check','POST',405]]){
  assert.equal((await mf.dispatchFetch(url,{method})).status,code);
 }
}finally{await mf.dispose()}
for(const [change,status] of [[{NAKGO_ENV:'other'},403],[{SUPABASE_URL:'https://other.invalid'},403],[{SUPABASE_PUBLISHABLE_KEY:''},503]]){
 assert.equal((await worker.fetch(new Request(site+'/api/auth/config'),{...bindings,...change})).status,status);
}
assert(!safe.includes('owner_label')&&!safe.includes('contact_consent')&&!safe.includes('contact_phone'));
const old=global.fetch;
try{
 global.fetch=async(req,opts)=>{assert.equal(opts.redirect,'error');return true};
 for(const [method,url] of [['GET','/rest/v1/listings'],['GET','/rest/v1/profiles'],['POST','/rest/v1/rpc/nakgo_public_listings'],['POST','/rest/v1/rpc/nakgo_app_settings'],['POST','/auth/v1/token?grant_type=password'],['POST','/auth/v1/logout?scope=local']])
  assert(await previewFetch(project+url,{method}));
 for(const [method,url] of [['GET','https://example.invalid/rest/v1/listings'],['POST',project+'/rest/v1/listings'],['POST',project+'/rest/v1/rpc/nakgo_admin_tools'],['GET',project+'/rest/v1/panel_preferences'],['PATCH',project+'/rest/v1/profiles'],['POST',project+'/auth/v1/otp'],['POST',project+'/rest/v1/rpc/nakgo_wa_purge'],['DELETE',project+'/rest/v1/listings']])
  await assert.rejects(previewFetch(url,{method}),/DEV read only/);
 const close=project+'/rest/v1/rpc/nakgo_listing_set_active';
 const own=project+'/rest/v1/rpc/nakgo_my_listings';
 const request={method:'POST',headers:{authorization:'Bearer example','content-type':'application/json'}};
 assert(await previewFetch(close,{...request,body:'{"p_id":123,"p_active":false}'}));
 assert(await previewFetch(close,{...request,body:'{"p_id":123,"p_active":true}'}));
 assert(await previewFetch(own,{...request,body:'{"p_before":null}'}));
 for(const body of ['{"p_id":0,"p_active":true}','{"p_id":123,"p_active":true,"owner_id":"other"}','{"p_id":"123","p_active":true}','{"p_id":123}'])
  await assert.rejects(previewFetch(close,{...request,body}),/refused/);
 await assert.rejects(previewFetch(close,{method:'POST',body:'{"p_id":123,"p_active":true}'}),/refused/);
 await assert.rejects(previewFetch(own,{...request,body:'{"p_before":null,"owner_id":"other"}'}),/refused/);
 const privacy=project+'/rest/v1/rpc/nakgo_privacy_request';
 assert(await previewFetch(privacy,{...request,body:'{"p_kind":"deletion"}'}));
 assert(await previewFetch(privacy+'s',{...request,body:'{}'}));
 await assert.rejects(previewFetch(privacy,{...request,body:'{"p_kind":"access","p_user":"other"}'}),/refused/);
 await assert.rejects(previewFetch(privacy,{...request,body:'{"p_kind":"unknown"}'}),/refused/);
 await assert.rejects(previewFetch(privacy+'s',{method:'POST',body:'{}'}),/refused/);
 await assert.rejects(previewFetch(project+'/rest/v1/rpc/nakgo_privacy_resolve',{...request,body:'{}'}),/DEV read only/);
}finally{global.fetch=old}
console.log('Workers + DEV owner listing allowlist OK');

import {createHash} from 'node:crypto';
const html=fs.readFileSync(new URL('site/index.html',import.meta.url),'utf8').replaceAll('\r\n','\n');
const headers=fs.readFileSync(new URL('site/_headers',import.meta.url),'utf8');
for(const [,content] of html.matchAll(/<(?:script|style)\b[^>]*>([\s\S]*?)<\/(?:script|style)>/gi)){
 if(content)assert(headers.includes("sha256-"+createHash('sha256').update(content).digest('base64')));
}
assert(!headers.includes("unsafe-inline"));
console.log('Browser CSP OK');
