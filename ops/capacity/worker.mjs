import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const {Miniflare}=createRequire(import.meta.url)('miniflare');
const bindings={NAKGO_ENV:'dev',SUPABASE_URL:'https://axkotffqrsddbrazhcwj.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'x'.repeat(24)};
for(const surface of ['app','admin']){
 const base=new URL('ops/dev-193/'+surface+'/',pathToFileURL(process.cwd()+'/'));
 const config=JSON.parse(readFileSync(new URL('wrangler.json',base)));
 const host='https://'+config.name+'.yagizyedek8.workers.dev';
 const html=readFileSync(new URL(config.assets.directory+'/index.html',base));
 assert(html.includes("config.surface!=='"+surface+"'"));
 assert.equal(html.includes('renderAdminHost'),surface==='admin');
 assert.deepEqual(config.triggers.crons,[]);
 const mf=new Miniflare({cf:false,modules:true,bindings,compatibilityDate:'2026-01-01',
  scriptPath:process.cwd()+'/ops/dev-193/'+surface+'/worker.mjs',modulesRoot:process.cwd(),
  outboundService:()=>{throw Error('No outbound requests')}});
 try{
  const read=async()=>{
   const start=performance.now();
   const response=await mf.dispatchFetch(host+'/api/auth/config');
   assert.equal(response.status,200);
   assert.equal(response.headers.get('cache-control'),'private, no-store');
   const data=await response.json();
   assert.equal(data.surface,surface);
   assert.equal(data.url,bindings.SUPABASE_URL);
   return performance.now()-start;
  };
  await read();
  const times=[],start=performance.now();
  for(let i=0;i<40;i++)times.push(...await Promise.all(Array.from({length:25},read)));
  const elapsed=performance.now()-start;
  times.sort((a,b)=>a-b);
  console.log(surface,{requests:times.length,rps:Math.round(1000000/elapsed),wallMs:[499,949,989].map(i=>Math.round(times[i])),gzipBytes:gzipSync(html).length});
  assert.equal((await mf.dispatchFetch('https://other.invalid/api/auth/config')).status,403);
 }finally{await mf.dispose()}
}
