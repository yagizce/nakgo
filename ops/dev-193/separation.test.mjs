import assert from 'node:assert/strict';
import fs from 'node:fs';
import app from './app/worker.mjs';
import admin from './admin/worker.mjs';
import client from './app/build.cjs';

const project='https://axkotffqrsddbrazhcwj.supabase.co';
const env={NAKGO_ENV:'dev',SUPABASE_URL:project,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'x'.repeat(24)};
const targets={app:'nakgo-193-dev',admin:'nakgo-admin-193-dev'};
for(const [surface,worker] of Object.entries({app,admin})){
 const folder=new URL(surface+'/',import.meta.url);
 const cfg=JSON.parse(fs.readFileSync(new URL('wrangler.json',folder)));
 const dir=surface==='app'?'./site':'./site-ops';
 assert.equal(cfg.name,targets[surface]);
 assert.deepEqual(cfg.assets,{directory:dir,binding:'ASSETS',run_worker_first:true});
 const html=fs.readFileSync(new URL(dir+'/index.html',folder),'utf8');
 assert(!/nakgo\.vercel\.app|fimlifldsivecezbxwuo|sb_(secret|publishable)_\w{15}|BEGIN PRIVATE KEY/.test(html));
 assert.equal(html.includes('admin-login-form'),surface==='admin');
 assert.equal(html.includes('nakgo_admin_'),surface==='admin');
 assert(html.includes("config.surface!=='"+surface+"'"));
 assert(html.includes("detectSessionInUrl:false"));
 for(const [name,host] of Object.entries(targets)){
  const origin='https://'+host+'.yagizyedek8.workers.dev';
  const result=await worker.fetch(new Request(origin+'/api/auth/config'),env);
  if(name!==surface){
   assert.equal(result.status,403);
   assert.equal((await worker.fetch(new Request(origin+'/'),env)).status,403);
   continue;
  }
  const config=await result.json();
  assert.equal(config.surface,surface);
  assert.equal(config.url,project);
  assert(html.includes('rel="canonical" href="'+origin+'/"'));
 }
}
const original=globalThis.fetch;
try{
 globalThis.fetch=()=>assert.fail('unexpected network');
 for(const rpc of ['nakgo_admin_role','nakgo_admin_page','nakgo_admin_moderate','nakgo_admin_tools','nakgo_privacy_queue','nakgo_archive_list']){
  await assert.rejects(client.previewFetch(project+'/rest/v1/rpc/'+rpc,{method:'POST'}),/DEV read only/);
 }
}finally{globalThis.fetch=original;}
console.log('PASS two DEV hosts, configuration, public bundle and restricted RPCs');
