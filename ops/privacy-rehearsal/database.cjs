'use strict';
const assert=require('node:assert/strict');
const {createHash,randomBytes}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const {build,migrations,snapshot,assertTestRoles}=require('../../tools/db-lib.cjs');
const ids=[1,2,3].map(n=>'00000000-0000-4000-8000-00000000000'+n);
const [a,b,owner]=ids;
const list=migrations(), cut=list.findIndex(m=>m.name.startsWith('20261222100000'));
const tail=list.slice(cut);
assert.deepEqual(tail.map(m=>m.name.slice(0,14)),['20261222100000','20261222101000','20261222105603','20261222105606','20261222132330','20261231193000','20270101010000','20270101160000']);
const rows=async db=>(await db.query('select id,email,email_confirmed_at from auth.users order by id')).rows;
async function run(){
  let db=new PGlite();
  try{
    await db.exec("set timezone to 'UTC'; create role service_role nologin bypassrls");
    await build(db,{list:list.slice(0,cut)});
    for(const id of ids)await db.query('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())',[id,id+'@example.invalid']);
    await db.query('insert into private.admin_members(user_id,active,owner) values($1,true,true)',[owner]);
    const bytes=randomBytes(256);
    const digest=b=>createHash('sha256').update(b).digest('hex');
    const archive=Buffer.from(bytes);
    await assert.rejects(db.exec("insert into storage.objects(bucket_id,name) values('carrier-documents','fixture.jpg')"),{code:'42501'});
    await db.exec("insert into storage.buckets(id,name,public) values('synthetic','synthetic',false)");
    await db.query("insert into storage.objects(bucket_id,name,owner_id,metadata) values('synthetic','fixture.jpg',$1,$2)",[a,JSON.stringify({sha256:digest(bytes)})]);
    const baseline=await snapshot(db),before=await rows(db);
    let old=baseline;
    const copy=await db.dumpDataDir('none');
    await db.close();
    db=new PGlite({loadDataDir:copy});
    await db.exec("set timezone to 'UTC'");
    await assertTestRoles(db,{serviceRole:true});
    async function unchanged(){
      assert.deepEqual(await rows(db),before);
      assert.ok(JSON.stringify(await snapshot(db))===JSON.stringify(baseline),'Schema or ACL mismatch');
      const verify=async file=>{
        const {rows:objects}=await db.query("select metadata,owner_id from storage.objects where name='fixture.jpg' and bucket_id='synthetic'");
        assert.equal(objects.length,1);
        assert.equal(objects[0].owner_id,a);
        assert.equal(objects[0].metadata.sha256,digest(file));
      };
      await verify(archive);
      await assert.rejects(verify(archive.subarray(1)),{code:'ERR_ASSERTION'});
    }
    await unchanged();
    console.log('Local snapshot restored with schema, grants and accounts');
    for(const m of tail){
      if(m.name.endsWith('_panel_metrics_cost.sql')){
        for(const column of ['content_redacted_at','published_at']){
          await db.exec('begin;alter table public.listings add column '+column+' timestamptz');
          try{
            await assert.rejects(db.exec(m.sql.replace(/^begin;$/mi,'').replace(/^commit;$/mi,'')),/Review listing timestamps/);
          }finally{await db.exec('rollback')}
        }
      }
      assert.equal(m.sql.match(/^commit;\s*$/gmi)?.length,1);
      assert.match(m.sql,/^begin;\s*$/mi);
      await db.exec(m.sql.replace(/^commit;\s*$/mi,'rollback;'));
      const after=await snapshot(db);
      assert.ok(JSON.stringify(after)===JSON.stringify(old),'Rollback mismatch: '+m.name);
      await db.exec(m.sql);
      old=await snapshot(db);
      assert.deepEqual(await rows(db),before);
    }
    console.log(tail.length,'individual rollbacks and upgrades passed');
    await db.exec(`begin;set local session_replication_role=replica;`);
    await db.query(`insert into public.listings(owner_id,kind,from_city,to_city,vehicle,body,amount,cargo,owner_label,loading_text,contact_phone,contact_consent,status,expires_at,redacted_at)
      select $1,'load','Ankara','İzmir','Tır','Tenteli',10,'Fixture','Test','Bugün','+905000000000',true,'closed',now()-interval '1 day',stamp
      from (values(null::timestamptz),(now())) f(stamp)`,[a]);
    await db.exec('commit');
    const rpc=async(id,sql,params=[])=>{
      await db.exec('begin');
      try{
        await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id||'']);
        await db.exec(id?'set local role authenticated':'set local role anon');
        const v=(await db.query('select '+sql+' as v',params)).rows[0]?.v;
        await db.exec('commit');
        return v;
      }catch(e){await db.exec('rollback');throw e;}
    };
    const request="public.nakgo_privacy_request('deletion')", queue='public.nakgo_privacy_queue()',mine='public.nakgo_privacy_requests()';
    const denied=p=>assert.rejects(p,{code:'42501'});
    const own='public.nakgo_my_listings(null)';
    await denied(rpc(null,own));
    assert.deepEqual(await rpc(b,own),[]);
    const visible=await rpc(a,own);
    assert.equal(visible.length,1);
    assert.equal(visible[0].id,1);
    const metrics=await rpc(owner,"public.nakgo_admin_tools('metrics','{}')");
    assert.equal(metrics.routes.length,1);
    assert.equal(metrics.routes[0].total,1);
    for(const role of [null,a,b,owner]){
      await denied(rpc(role,queue));
      for(const table of ['data_access_grants','privacy_requests','privacy_case_events'])
        await denied(rpc(role,'(select count(*) from private.'+table+')'));
    }
    await denied(rpc(null,request));
    await assert.rejects(rpc(a,"public.nakgo_privacy_request('unknown')"),{code:'22023'});
    const item=await rpc(a,request);
    assert.equal(Date.parse(item.due_at)-Date.parse(item.created_at),30*86400000);
    assert.equal((await rpc(a,request)).id,item.id);
    assert.deepEqual(await rpc(b,mine),[]);
    const resolve=(id,rev,status)=>rpc(id,"public.nakgo_privacy_resolve($1,$2,$3,'synthetic-only')",[item.id,rev,status]);
    await denied(resolve(owner,0,'reviewing'));
    await db.query("insert into private.data_access_grants(user_id,capability) values ($1,'privacy_cases')",[owner]);
    assert.deepEqual((await rpc(owner,queue)).map(r=>r.id),[item.id]);
    await denied(resolve(b,0,'reviewing'));
    await denied(resolve(owner,0,'completed'));
    assert.equal((await resolve(owner,0,'reviewing')).status,'reviewing');
    await assert.rejects(resolve(owner,0,'rejected'),{code:'PT409'});
    assert.equal((await resolve(owner,1,'rejected')).status,'rejected');
    assert.deepEqual(await rpc(owner,queue),[]);
    const result=await rpc(a,mine);
    assert.equal(result[0].status,'rejected');
    assert.ok(!JSON.stringify(result).includes('synthetic-only'));
    assert.deepEqual(await rpc(b,mine),[]);
    assert.equal((await db.query('select status from private.privacy_case_events order by id')).rows.length,2);
    assert.deepEqual(await rows(db),before);
    console.log('Privacy isolation, duplicates, deadline, grant, audit, revision and deletion block passed');
    await db.close();
    db=new PGlite({loadDataDir:copy});
    await db.exec("set timezone to 'UTC'");
    await unchanged();
    await assertTestRoles(db,{serviceRole:true});
    console.log('Pre-upgrade snapshot reopened, synthetic object verified, truncated copy rejected');
  }finally{await db.close()}
}
run().catch(e=>{console.error(e.code,e.message.slice(0,180),e.stack.split('\n').filter(l=>l.includes('database.cjs')).join('\n'));process.exitCode=1});
