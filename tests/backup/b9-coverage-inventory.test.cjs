/** Kapsam envanteri (bootstrap) ve B7 sayım fonksiyonunun kapsamı: Production'da 24.11.2026'da salt okunur gözlenen Auth/Storage/Vault tabloları
 * (tests/backup/prod-fixture.cjs PROD_AUX_TABLES) ile ops/backup/scope.json coverage_inventory birebir aynı olmalı ve
 * denetim eksik, fazla, yinelenen, sınıflandırılmamış ya da geçersiz satırda durmalı. Son test dışındakiler veritabanı
 * istemez; sonuncusu sayım fonksiyonunu Production envanterli yerel kaynakta sınar (pg_dump gerekmez). Gerçek
 * PostgreSQL'deki uçtan uca döküm senaryoları b8-bootstrap.test.cjs'tedir. */
'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const SE=require('../../tools/backup/scope-export.cjs');
const BR=require('../../tools/backup/backup-role.cjs');
const {PROD_AUX_TABLES,LIFECYCLE_DDL}=require('./prod-fixture.cjs');

const LS='storage.bucket_lifecycle_states',LA='storage.lifecycle_abandoned_artifacts';
const scope=BR.loadScope();
const PROD=()=>PROD_AUX_TABLES.map(([t])=>t);
const clone=o=>JSON.parse(JSON.stringify(o));

test('kapsam envanteri = Production envanteri (38); her tablo sınıflandırılmış; iki yaşam döngüsü tablosu pending korumada ve B7 sayımında',()=>{
  assert.equal(PROD_AUX_TABLES.length,38);
  const bySchema=PROD().reduce((m,t)=>{const k=t.split('.')[0];m[k]=(m[k]||0)+1;return m;},{});
  assert.deepEqual(bySchema,{auth:27,storage:10,vault:1},'şema bazında: auth 27, storage 10, vault 1');
  // İki yaşam döngüsü tablosu taklitte Supabase Storage kaynağındaki birincil anahtar ve sütunlarla kurulur.
  assert.deepEqual(Object.keys(LIFECYCLE_DDL).sort(),[LS,LA].sort());
  assert.match(LIFECYCLE_DDL[LS],/bucket_id text primary key references storage\.buckets\(id\) on delete cascade/);
  assert.match(LIFECYCLE_DDL[LA],/primary key\(bucket_id,key\)/);
  assert.deepEqual([...scope.coverage_inventory.tables].sort(),PROD().sort());
  assert.equal(new Set(scope.coverage_inventory.tables).size,38,'yineleme yok');
  const known=SE.classified(scope);
  for(const t of scope.coverage_inventory.tables)assert.ok(known.has(t),t);
  for(const t of [LS,LA]){
    assert.ok(scope.excluded.guard_stop_if_rows_pending.includes(t),t);
    assert.ok(SE.guardList(scope).includes(t),t+' bootstrap sayımında');
    assert.ok(SE.coreGuardList(scope).includes(t),t+' B7 sayım fonksiyonu listesinde (20261201000000)');
    // Başka hiçbir sınıfta değil (tek sınıf).
    const classes=[scope.tables.map(x=>x.name),scope.excluded.transient,scope.excluded.known_loss,scope.excluded.guard_stop_if_rows,
      scope.excluded.managed||[],scope.guard_exact_zero,(scope.meta||[]).map(m=>m.name)];
    assert.equal(classes.filter(c=>c.includes(t)).length,0,t+' tek sınıfta');
  }
  // Sınıflandırma denetimi Production listesinde temiz.
  assert.deepEqual(PROD().filter(t=>!known.has(t)),[]);
});

test('envanter denetimi: Production kümesi geçer; sıra önemsiz',()=>{
  assert.deepEqual(SE.inventoryProblems(scope,PROD()),[]);
  assert.deepEqual(SE.inventoryProblems(scope,[...PROD()].reverse()),[]);
});

test('eksik tablo: her biri ayrı ayrı adlandırılır, sessiz geçilmez',()=>{
  for(const t of [LS,LA,'auth.users','auth.saml_providers','vault.secrets','storage.objects']){
    const r=SE.inventoryProblems(scope,PROD().filter(x=>x!==t));
    assert.deepEqual(r,['envanterdeki tablo veritabanında yok: '+t],t);
  }
  const r=SE.inventoryProblems(scope,PROD().filter(x=>x!==LS&&x!==LA));
  assert.deepEqual(r.sort(),['envanterdeki tablo veritabanında yok: '+LA,'envanterdeki tablo veritabanında yok: '+LS].sort());
  assert.equal(SE.inventoryProblems(scope,[]).length,38,'boş veritabanı: 38 eksik');
});

test('fazla tablo: sınıflandırılmış olsa bile Production envanterinde yoksa durur (Supabase yeni tablo eklediğinde)',()=>{
  for(const t of ['storage.prefixes','storage.iceberg_tables','auth.yeni_ozellik','storage.yeni_ozellik','vault.baska']){
    assert.deepEqual(SE.inventoryProblems(scope,[...PROD(),t]),['envanterde olmayan tablo: '+t],t);
  }
  // Eksik ve fazla birlikte: ikisi de adlandırılır (yer değiştirme sayı aynı kalsa da yakalanır).
  const r=SE.inventoryProblems(scope,[...PROD().filter(x=>x!==LA),'storage.yeni_ozellik']);
  assert.deepEqual(r.sort(),['envanterde olmayan tablo: storage.yeni_ozellik','envanterdeki tablo veritabanında yok: '+LA].sort());
});

test('yapılandırma hatası: envanter yok, boş, yinelenen, sınıflandırılmamış ya da geçersiz satır → dur',()=>{
  const w=f=>{const s=clone(scope);f(s);return SE.inventoryProblems(s,PROD());};
  for(const [label,f] of [['alan yok',s=>{delete s.coverage_inventory;}],['tables yok',s=>{delete s.coverage_inventory.tables;}],
    ['boş liste',s=>{s.coverage_inventory.tables=[];}],['liste değil',s=>{s.coverage_inventory.tables='auth.users';}]])
    assert.deepEqual(w(f),['kapsam envanteri tanımlı değil (ops/backup/scope.json coverage_inventory)'],label);
  assert.ok(w(s=>{s.coverage_inventory.tables.push(LS);}).includes('envanterde yinelenen tablo: '+LS));
  // Sınıflandırılmamış satır: kapsam sınıfından çıkarılırsa envanter de reddeder (iki liste birlikte değişmeli).
  assert.ok(w(s=>{s.excluded.guard_stop_if_rows_pending=s.excluded.guard_stop_if_rows_pending.filter(t=>t!==LA);})
    .includes('envanterde sınıflandırılmamış tablo: '+LA));
  for(const bad of ['public.listings','storage','Storage.objects','storage.objects;drop','',42,null])
    assert.ok(w(s=>{s.coverage_inventory.tables=[...s.coverage_inventory.tables,bad];}).includes('envanter satırı geçersiz: '+String(bad)),String(bad));
});

test('sınıflandırma denetimi (her iki kip) gevşemedi: bilinmeyen tablo yine sınıflandırılmamış',async()=>{
  const fake=list=>({query:async(sql,params)=>({rows:list.filter(q=>params[0].includes(q.split('.')[0])).map(q=>({q}))})});
  let r=await SE.unclassifiedTables(fake(PROD()),scope);
  assert.deepEqual({total:r.total,unclassified:r.unclassified},{total:38,unclassified:[]});
  assert.deepEqual([...r.present].sort(),PROD().sort());
  r=await SE.unclassifiedTables(fake([...PROD(),'storage.yeni_ozellik','auth.yeni_ozellik']),scope);
  assert.deepEqual(r.unclassified.sort(),['auth.yeni_ozellik','storage.yeni_ozellik']);
  // İki yaşam döngüsü tablosu sınıflandırılmadan önceki kapsam: Production'da 2 sınıflandırılmamış tablo (ölçülen engel).
  const old=clone(scope);old.excluded.guard_stop_if_rows_pending=old.excluded.guard_stop_if_rows_pending.filter(t=>t!==LS&&t!==LA);
  r=await SE.unclassifiedTables(fake(PROD()),old);
  assert.deepEqual(r.unclassified.sort(),[LS,LA].sort());
});

/* --- Veritabanı: B7 sayım fonksiyonu Production envanterli kaynakta (pg_dump gerekmez) --- */
test('B7 sayım fonksiyonu: Production envanterinde (38) her kapsam dışı tabloyu sayar, "sayılamadı" kalmaz; satır görünürse kesin sayı; yedek rolü tablolara doğrudan erişemez',async t=>{
  const {migratedDb,realPg,uniqueRole,dropRoles,finish}=require('./helpers.cjs');
  const {SUPABASE_EMULATION,ensureProdInventory}=require('./prod-fixture.cjs');
  const db=await migratedDb();const role=uniqueRole('nakgo_backup_b9inv');let primary=null;
  try{
    // Bütün migration'lar (20261201000000 dahil) + Supabase taklidi + Production'daki 38 tablo.
    await db.exec('drop extension if exists pg_cron cascade');// sunucuda gerçek pg_cron varsa: taklit kullanılır
    await db.exec(SUPABASE_EMULATION);
    await ensureProdInventory(db);
    const cov=await SE.unclassifiedTables(db,scope);
    assert.deepEqual(cov.unclassified,[],'sınıflandırılmamış tablo yok');
    assert.equal(cov.total,38);
    assert.deepEqual(SE.inventoryProblems(scope,cov.present),[],'envanter birebir (eksik/fazla yok)');
    const fn=async()=>(await db.query(`select private.nakgo_backup_guard_counts() g`)).rows[0].g;
    // dump.cjs → guards ile aynı kural: veritabanında olan her liste tablosu fonksiyonda sayılmış olmalı.
    const present=[];
    for(const x of SE.guardList(scope))if(await SE.relExists(db,x))present.push(x);
    const pendingPresent=scope.excluded.guard_stop_if_rows_pending.filter(x=>present.includes(x)).sort();
    assert.deepEqual(pendingPresent,['auth.instances',LS,'storage.buckets_analytics','storage.buckets_vectors',LA,'storage.vector_indexes'].sort(),
      'Production envanterindeki bekleyen tablolar');
    let g=await fn();
    assert.deepEqual(present.filter(x=>!(SE.guardKey(x) in g)),[],'sayılamayan tablo kalmadı');
    for(const x of pendingPresent)assert.equal(g[x],0,x);
    assert.deepEqual(g,await SE.directGuardCounts(db,scope),'fonksiyon = doğrudan sayım (bootstrap)');
    assert.ok(!('storage.prefixes' in g)&&!('storage.iceberg_tables' in g),'veritabanında olmayan tablo için anahtar yok');
    // Satırlar Storage kaynağındaki gerçek yollarla aynı biçimde; sayılar kesin, içerik dönmez.
    await db.exec(`insert into ${LS}(bucket_id,generation,next_run_at) values('carrier-documents',gen_random_uuid(),now());
      insert into ${LA}(bucket_id,key,name,version) select 'carrier-documents','k'||x,'belge-'||x||'.pdf',null from generate_series(1,3) x;
      insert into auth.instances(id) values(gen_random_uuid())`);
    try{
      g=await fn();
      assert.equal(g[LS],1);assert.equal(g[LA],3);assert.equal(g['auth.instances'],1);
      assert.ok(Object.values(g).every(v=>Number.isInteger(v)),'yalnız sayı');
      const stop=[...scope.excluded.guard_stop_if_rows,...scope.excluded.guard_stop_if_rows_pending].filter(q=>g[q]).sort();
      assert.deepEqual(stop,['auth.instances',LS,LA].sort(),'guards: satır içeren kapsam dışı tablolar dökümü durdurur');
      assert.deepEqual(g,await SE.directGuardCounts(db,scope));
    }finally{await db.exec(`delete from ${LS};delete from ${LA};delete from auth.instances`);}
    // Yönetim verisi: cron.job komutunun ham metni çıktıya girmez; yalnız normalize metnin SHA-256'sı. SQL (fonksiyon ve
    // bootstrap sorgusu) ile JS (repo komutuyla eşleştirme) normalizasyonu aynı girdilerde aynı özeti verir.
    const CMDS=['select private.retention_run()','  select   private.retention_run()  ','select\t1;\n\r\fselect\v2',
      "select net.http_post('https://x.example/h',headers:=jsonb_build_object('Authorization','Bearer GIZLI-TOKEN-7f3a'))",
      "select 'password=GIZLI-PAROLA-91' -- çok baytlı: ğüşıöç €",'x','\u00a0select 1\u00a0'];
    await db.query(`insert into cron.job(jobname,schedule,command) select 'j'||i,'* * * * *',c from unnest($1::text[]) with ordinality u(c,i)`,[CMDS]);
    try{
      const fnRows=(await db.query(`select j::text j from private.nakgo_backup_cron_job() j`)).rows.map(r=>r.j);
      const dirRows=(await db.query(`select j::text j from ${SE.directFrom('cron.job')}`)).rows.map(r=>r.j);
      assert.deepEqual(fnRows,dirRows,'fonksiyon = bootstrap sorgusu (bayt bayt)');
      const parsed=fnRows.map(x=>JSON.parse(x));
      for(const [i,c] of CMDS.entries()){
        const r=parsed.find(x=>x.jobname==='j'+(i+1));
        assert.deepEqual(Object.keys(r).sort(),['active','command_sha256','database','jobname','schedule','username']);
        assert.equal(r.command_sha256,SE.commandSha256(c),'özet eşit: '+JSON.stringify(c));
      }
      assert.equal(parsed[0].command_sha256,parsed[1].command_sha256,'yalnız boşluk farkı aynı özet');
      assert.notEqual(parsed.find(x=>x.jobname==='j7').command_sha256,SE.commandSha256('select 1'),'NBSP boşluk sayılmaz (iki tarafta da)');
      const all=fnRows.join('\n');
      for(const x of ['GIZLI-TOKEN-7f3a','GIZLI-PAROLA-91','Bearer','password=','x.example','retention_run','select'])assert.ok(!all.includes(x),'ham komut yok: '+x);
    }finally{await db.exec(`delete from cron.job where jobname like 'j%'`);}
    if(!realPg()){t.diagnostic('PGlite: yedek rolü alt testi yalnız gerçek PostgreSQL\'de');return;}
    // Yedek rolü: fonksiyonu çağırabilir, sayılan tabloları doğrudan okuyamaz (yetki genişlemedi).
    const base=await fn();
    await db.exec(BR.renderLiteral({role,password:'test-only-'+role}));
    assert.deepEqual(await BR.verifyRole((s,a)=>db.query(s,a),{role}),[]);
    for(const x of pendingPresent)
      assert.equal((await db.query(`select has_table_privilege($1,$2::regclass,'SELECT') p`,[role,x])).rows[0].p,false,x+' doğrudan okunamaz');
    await db.exec('begin');
    try{
      await db.exec(`set local role ${role}`);
      const viaRole=(await db.query(`select private.nakgo_backup_guard_counts() g`)).rows[0].g;
      assert.deepEqual(viaRole,base,'yedek rolüyle aynı sayılar');
      await assert.rejects(db.query(`select count(*) from ${LS}`),/permission denied/);
    }finally{await db.exec('rollback');}
    await db.exec(BR.dropLiteral(role));
  }catch(e){primary=e;throw e;}
  finally{await finish(db,primary);await dropRoles([role]);}
});
