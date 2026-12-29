import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require = createRequire(process.env.NAKGO_TEST_DEPENDENCIES || import.meta.url);
const {Miniflare} = require('miniflare');
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import {previewFetch,safe} from './build.cjs';
import worker from './worker.mjs';
const site='https://nakgo-admin-193-dev.yagizyedek8.workers.dev',project='https://axkotffqrsddbrazhcwj.supabase.co';
const bindings={NAKGO_ENV:'dev',SUPABASE_URL:project,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'x'.repeat(24)};
const cfg=JSON.parse(fs.readFileSync(new URL('wrangler.json',import.meta.url)));
assert.equal(cfg.name,'nakgo-admin-193-dev');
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
 const summary={p_section:'overview',p_offset:0,p_search:''};
 const page=args=>previewFetch(project+'/rest/v1/rpc/nakgo_admin_page',{method:'POST',body:JSON.stringify(args)});
 const send=(fn,data,auth=true)=>previewFetch(project+'/rest/v1/rpc/nakgo_admin_'+fn,{method:'POST',headers:{'content-type':'application/json',authorization:auth?'Bearer fake-test':''},body:JSON.stringify(data)});
 const base={p_reason:'test',p_revision:0},report={...base,p_id:1,p_status:'open'};
 for(const status of ['reviewing','resolved','rejected','open'])assert(await send('report_set',{...report,p_status:status}));
 for(const bad of [{p_id:0},{p_revision:-1},{p_reason:' '},{p_status:'grant_admin'},{other:true}])await assert.rejects(send('report_set',{...report,...bad}));
 await assert.rejects(send('report_set',report,false));
 const user={...base,p_kind:'user',p_target:'00000000-0000-4000-8000-000000000002'};
 for(const action of ['resume','suspend'])assert(await send('moderate',{...user,p_action:action}));
 for(const action of ['remove','restore'])assert(await send('moderate',{...base,p_kind:'listing',p_target:'7',p_action:action}));
 for(const action of ['delete','ban','grant_admin','revoke_admin','remove','hold','release'])await assert.rejects(send('moderate',{...user,p_action:action}));
 assert(await send('tools',{p_op:'metrics',p_data:{}}));
 for(const p_op of ['grant_admin','delete','limit','edit','save','resolve'])await assert.rejects(send('tools',{p_op,p_data:{}}));
 await assert.rejects(send('tools',{p_op:'metrics',p_data:{}},false));
 assert(await send('live',{p_kind:'load'}));
 await assert.rejects(send('live',{p_kind:'bad'}));
 await assert.rejects(send('live',{p_kind:'',id:1}));
 assert(await send('statistics',{p_from:'2026-11-18',p_to:'2026-11-19'}));
 await assert.rejects(send('statistics',{p_from:'2026-11-18',p_to:'bad'}));
 assert(await page(summary));
 assert(await page({...summary,p_section:'health'}));
 assert(await page({...summary,p_section:'security',p_search:'contact_limit_hour'}));
 await assert.rejects(page({...summary,p_section:'security',p_search:'unknown'}),/DEV read only/);
 const reports=args=>previewFetch(project+'/rest/v1/rpc/nakgo_admin_reports',{method:'POST',body:JSON.stringify(args)});
 assert(await reports({p_status:'open',p_offset:0}));
 await assert.rejects(reports({p_status:'other',p_offset:0}),/DEV read only/);
 await assert.rejects(reports({p_status:'open',p_offset:0,id:5}),/DEV read only/);

 for(const k of ['users','listings','audit','moderation'])assert(await page({...summary,p_section:k}));
 for(const diff of [{p_section:'unknown'},{p_query:{}},{p_offset:1},{p_search:'x'}])await assert.rejects(page({...summary,...diff}),/DEV read only/);
 for(const [method,url] of [['GET','/rest/v1/listings'],['GET','/rest/v1/profiles'],['POST','/rest/v1/rpc/nakgo_public_listings'],['POST','/auth/v1/token?grant_type=password'],['POST','/auth/v1/logout?scope=local']])
  assert(await previewFetch(project+url,{method}));
 for(const [method,url] of [['GET','https://example.invalid/rest/v1/listings'],['POST',project+'/rest/v1/listings'],['PATCH',project+'/rest/v1/profiles'],['POST',project+'/auth/v1/otp'],['POST',project+'/rest/v1/rpc/nakgo_wa_purge'],['DELETE',project+'/rest/v1/listings']])
  await assert.rejects(previewFetch(url,{method}),/DEV read only/);
}finally{global.fetch=old}
console.log('Workers + DEV moderation allowlist OK');


for(const [fn,body] of [['nakgo_admin_report_set',{}],['nakgo_wa_change',{}],['nakgo_admin_moderate',{}],['nakgo_privacy_resolve',{}],['nakgo_archive_hold',{}],['nakgo_privacy_queue',{id:1}],['nakgo_archive_list',{p_search:'',p_before:-1}]]){
 await assert.rejects(previewFetch(project+'/rest/v1/rpc/'+fn,{method:'POST',body:JSON.stringify(body)}),/DEV read only/);
}
const pageHTML=fs.readFileSync(new URL((process.env.NAKGO_PANEL_TOOLS==='dev-193'?'site-ops/':'site/')+'index.html',import.meta.url),'utf8').replaceAll('\r\n','\n');
const policy=fs.readFileSync(new URL((process.env.NAKGO_PANEL_TOOLS==='dev-193'?'site-ops/':'site/')+'_headers',import.meta.url),'utf8');
const {createHash}=await import('node:crypto');
for(const m of pageHTML.matchAll(/<(script|style)[^>]*>([\s\S]*?)<\/\1>/g)){
 if(m[2])assert(policy.includes(createHash('sha256').update(m[2]).digest('base64')));
}
