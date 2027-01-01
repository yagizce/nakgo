'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {Pool}=require('pg');
const {build,migrations,openDb}=require('../../tools/db-lib.cjs');
assert.equal(process.env.NAKGO_PG_HOST,'127.0.0.1');
const uid=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const html=fs.readFileSync('ops/dev-193/app/site/index.html','utf8');
assert(html.includes("config.surface!=='app'")&&!html.includes('renderAdminHost'),'Rebuild isolated app first');
const columns=html.match(/const listingColumns='([^']+)'/)[1];
assert(!/contact_phone|owner_label/.test(columns));
const queries={guest:'select * from public.nakgo_public_listings(null)',
 member:"select "+columns+" from public.listings where status='active' order by id desc limit 50",
 owner:'select public.nakgo_my_listings(null) as items',
 metrics:"select public.nakgo_admin_tools('metrics','{}') as items"};
function stats(times){
 times.sort((a,b)=>a-b);
 return [50,95,99].map(q=>+times[Math.ceil(times.length*q/100)-1].toFixed(2));
}
async function main(){
 const db=await openDb();
 let pool;
 try{
  const all=migrations(),last=all.at(-1),candidate=last.name.endsWith('_panel_metrics_cost.sql');
  await db.exec('create role service_role nologin bypassrls');
  await build(db,{list:candidate?all.slice(0,-1):all});
  await db.exec("insert into auth.users(id,email_confirmed_at,email) select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,now(),i||'@example.invalid' from generate_series(1,1001) i");
  await db.query('insert into private.admin_members(user_id,active,owner) values($1,true,true)',[uid(1001)]);
  // Bulk fixtures only. End the transaction before opening any test connection.
  await db.exec(`begin; set local session_replication_role=replica;
    insert into public.profiles(id,display_name,account_type) select id,'Fixture','owner' from auth.users;
    insert into public.listings(owner_id,kind,from_city,to_city,vehicle,body,amount,cargo,owner_label,loading_text,contact_phone,contact_consent,status,created_at,expires_at)
    select ('00000000-0000-4000-8000-'||lpad((1+i%1000)::text,12,'0'))::uuid,
    'load',case when i%3=0 then 'Bursa' else 'Ankara' end,'İzmir','Tır','Tenteli',10,'Fixture','Test','Bugün','+905000000000',true,
    case when i>49000 or i%10=0 then 'active' else 'closed' end,
    now()-interval '1 minute'*(50000-i)/2,now()+interval '6 hours'-interval '1 minute'*(50000-i)/2
    from generate_series(1,50000) i;
    commit; analyze public.listings; analyze auth.users;`);
  pool=new Pool({host:'127.0.0.1',port:Number(process.env.NAKGO_PG_PORT),password:process.env.NAKGO_PG_PASSWORD,
    user:'postgres',database:db.name,max:12,options:'-c TimeZone=UTC -c statement_timeout=20000'});
  async function request(mode,i){
   const start=performance.now(),c=await pool.connect(),received=performance.now();
   try{
    await c.query('begin');
    if(mode!=='guest')await c.query("select set_config('request.jwt.claim.sub',$1,true)",[uid(i)]);
    await c.query('set local role '+(mode==='guest'?'anon':'authenticated'));
    const r=await c.query(queries[mode]);
    const items=['owner','metrics'].includes(mode)?r.rows[0].items:r.rows;
    if(mode!=='metrics'){
     assert.equal(items.length,50);
     assert.equal(new Set(items.map(x=>x.id)).size,50);
     assert(items.every(x=>!('contact_phone' in x)&&!('owner_label' in x)));
     if(mode==='owner')assert(items.every(x=>x.owner_id===uid(i)));
     else assert(items.every(x=>Number(x.id)>49280));
     if(mode==='guest')assert(items.every(x=>!('owner_id' in x)&&!('note' in x)&&!('image_data' in x)&&x.cargo==='Yük'));
    }
    await c.query('commit');
    return {items,wait:received-start,total:performance.now()-start};
   }catch(e){await c.query('rollback');throw e}finally{c.release()}
  }
  async function metrics(label){
   await assert.rejects(request('metrics',1),{code:'42501'});
   const times=[];let result;
   for(let i=0;i<4;i++){
    const {total,items}=await request('metrics',1001);
    if(i)times.push(total);
    assert.equal(items.routes.reduce((n,r)=>n+r.total,0),50000);
    assert(items.flags.length>0);
    const {bytes,...rest}=items;
    result=rest;
   }
   console.log(label,'metrics ms',times.map(Math.round));
   return result;
  }
  const before=await metrics('before');
  if(candidate){
   const owner=(await request('owner',1)).items;
   const grants=async()=> (await db.query("select oid,proacl,proowner,prosecdef,proconfig from pg_proc where proname in ('nakgo_admin_tools','nakgo_my_listings') order by oid")).rows;
   const permissions=await grants();
   await db.exec(last.sql);
   assert.deepEqual(await grants(),permissions);
   assert.deepEqual((await request('owner',1)).items,owner);
   assert.deepEqual(await metrics('after'),before);
  }
  await Promise.all(Array.from({length:12},(_,i)=>request('guest',i+1)));
  for(const n of [500,1000])for(const mode of ['guest','member','owner','mixed']){
   const start=performance.now();
   const results=await Promise.allSettled(Array.from({length:n},async(_,i)=>{
    if(mode!=='mixed')return request(mode,i+1);
    await new Promise(resolve=>setTimeout(resolve,i*10));
    const value=await request(['guest','member','member','owner'][i%4],i+1);
    return {...value,total:performance.now()-start-i*10,service:value.total-value.wait};
   }));
   const bad=results.filter(x=>x.status==='rejected');
   if(bad.length)throw bad[0].reason;
   const values=results.map(x=>x.value);
   console.log(JSON.stringify({mode,n,rps:Math.round(n*1000/(performance.now()-start)),total:stats(values.map(x=>x.total)),
     pool:stats(values.map(x=>x.wait)),service:stats(values.map(x=>x.service??(x.total-x.wait))),bytes:Buffer.byteLength(JSON.stringify(values[0].items))}));
  }
 }finally{if(pool)await pool.end();await db.close()}
}
main().catch(e=>{console.error(e.code,e.message.slice(0,200),e.stack.split('\n').filter(l=>l.includes('bench.cjs')).join('\n'));process.exitCode=1});
