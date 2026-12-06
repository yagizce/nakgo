'use strict';
/* B-2026-11-29-1: döküm ve bootstrap çıktıları (aşama nedenleri, manifest, terminal satırları) bağlantı bilgisi taşımaz.
 * Gerçekçi gizli değerler: Supabase proje referansı, havuzlayıcı ve doğrudan sunucu adı, kullanıcı (<rol>.<ref>), parola,
 * bağlantı dizesi, kök sertifika yolu, IPv4/IPv6 adres ve portu, TLS altnames ayrıntısı. Değerler uydurmadır.
 * Hiçbir uzak sisteme bağlanmaz; gerçek PostgreSQL bölümü yalnız NAKGO_PG_HOST (yerel) varken çalışır. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const S=require('../../tools/backup/safe-error.cjs');
const D=require('../../tools/backup/dump.cjs');
const B=require('../../tools/backup/bootstrap.cjs');
const {safeReason}=require('../../tools/backup/manifest.cjs');
const G=require('../../tools/backup/g19-check.cjs');
const {realPg,migratedDb,uniqueRole,dropRoles,finish}=require('./helpers.cjs');

const REF='kqzvbwxtnmlrpjhgfdsa';
const POOLER='aws-0-eu-central-1.pooler.supabase.com';
const DIRECT='db.'+REF+'.supabase.co';
const USER='nakgo_bootstrap_reader.'+REF;
const PASSWORD='Tx9#vQ2!mLp7-gizli';
const IP4='10.42.7.19',IP6='2600:1f18:2148:bc00:1d3e::7';
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'nakgo-safe-out-'));
const dir=tmp();
const CERT=path.join(dir,'sahip-prod-ca-2021.crt');
fs.writeFileSync(CERT,'-----BEGIN CERTIFICATE-----\nAA==\n-----END CERTIFICATE-----\n');
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
const CONN={host:POOLER,port:5432,user:USER,password:PASSWORD,database:'postgres',sslmode:'verify-full',sslrootcert:CERT};
const URL='postgresql://'+USER+':'+encodeURIComponent(PASSWORD)+'@'+POOLER+':5432/postgres?sslmode=verify-full';
const SECRETS=[REF,POOLER,DIRECT,USER,PASSWORD,encodeURIComponent(PASSWORD),CERT,IP4,IP6,'postgresql://',':5432'];
function assertNoLeak(text,label){
  const s=String(text);
  for(const x of SECRETS)assert.ok(!s.includes(x),`${label}: "${x}" sızdı → ${s}`);
}

/* Gerçek istemci ve libpq/pg_dump iletilerinin biçimleri (değerler uydurma). */
const RAW={
  pgdump_auth:`pg_dump: error: connection to server at "${DIRECT}" (${IP4}), port 5432 failed: FATAL:  password authentication failed for user "${USER}"`,
  pgdump_host:`pg_dump: error: could not translate host name "${DIRECT}" to address: Name or service not known`,
  tls_altname:Object.assign(Error(`Hostname/IP does not match certificate's altnames: Host: ${DIRECT}. is not in the cert's altnames: DNS:*.pooler.supabase.com`),{code:'ERR_TLS_CERT_ALTNAME_INVALID'}),
  tls_self:Object.assign(Error('self-signed certificate in certificate chain'),{code:'SELF_SIGNED_CERT_IN_CHAIN'}),
  refused4:Object.assign(Error(`connect ECONNREFUSED ${IP4}:5432`),{code:'ECONNREFUSED',address:IP4,port:5432}),
  refused6:Object.assign(Error(`connect ETIMEDOUT [${IP6}]:5432`),{code:'ETIMEDOUT'}),
  notfound:Object.assign(Error(`getaddrinfo ENOTFOUND ${POOLER}`),{code:'ENOTFOUND',hostname:POOLER}),
  tenant:Object.assign(Error(`(ENOTFOUND) tenant/user ${USER} not found`),{code:'XX000'}),
  // Sınıflandırılamayan ileti: yalnız ayıklama katmanı korur.
  unknown:Error(`beklenmedik hata: ${URL} host=${POOLER} user=${USER} password=${PASSWORD} sslrootcert=${CERT} server at ${DIRECT} (${IP4}) parola ${PASSWORD}`),
  file:Error(`ENOENT: no such file or directory, open '${CERT}'`),
};

test('safeError: bilinen türler sabit metin; tanınmayan her hata sabit genel metin; aracın kendi hataları korunur',()=>{
  for(const [k,e] of Object.entries(RAW)){const out=S.safeError(e,CONN);assertNoLeak(out,k);assert.ok(out.length>0&&out.length<=500,k);}
  assert.equal(S.safeError(RAW.pgdump_auth,CONN),'Parola doğrulaması başarısız (28P01)');
  assert.equal(S.safeError(RAW.tls_altname,CONN),'TLS certificate doğrulaması başarısız');
  assert.equal(S.safeError(RAW.refused4,CONN),'Bağlantı başarısız (ECONNREFUSED)');
  assert.equal(S.safeError(RAW.pgdump_host,CONN),'Bağlantı başarısız (sunucu adı ya da ağ)');
  // Bağlantı değerleri verilmeden de genel kalıplar (dizge, IP, Supabase adı, proje referansı, user/server at) ayıklanır.
  for(const [k,e] of Object.entries(RAW)){const out=S.redactConn(e.message||e,{});for(const x of [REF,POOLER,DIRECT,IP4,IP6,'postgresql://'])assert.ok(!out.includes(x),k+' (conn yok): '+x+' → '+out);}
  // Tanınmayan hata: ham ileti (temizlenebilir görünse de) hiç yazılmaz; sabit genel metin.
  for(const k of ['unknown','file','tenant'])assert.equal(S.safeError(RAW[k],CONN),S.GENERIC,k);
  for(const e of [Error('relation "public.loads" does not exist'),'düz metin '+PASSWORD,null,undefined,{message:URL},Object.assign(Error(URL),{code:'XX000'}),
    Object.assign(Error(URL),{code:'nakgo-x'}),Object.assign(Error(URL),{code:'NAKGO_X'}),Object.assign(Error(URL),{code:'nakgo_'}),{code:'nakgo_x',message:{toString:()=>URL}}])
    assert.equal(S.safeError(e,CONN),S.GENERIC,String(e&&e.code));
  // Aracın kendi hatası (kod nakgo_…): ileti korunur; yine de bağlantı değerleri ayıklanır.
  assert.equal(S.safeError(S.ownError('eksik: --out','nakgo_cli'),CONN),'eksik: --out');
  assert.equal(S.safeError(Object.assign(Error('oturum salt okunur yapılamadı (default_transaction_read_only=off)'),{code:'nakgo_read_only'}),CONN),'oturum salt okunur yapılamadı (default_transaction_read_only=off)');
  assertNoLeak(S.safeError(S.ownError('bağlantı kuralları: '+URL+' '+USER+' '+IP4,'nakgo_rules'),CONN),'kendi hatası');
  assert.equal(S.redactConn('komut farklı: nakgo-retention; tablo public.load_status_history',CONN),'komut farklı: nakgo-retention; tablo public.load_status_history');
  assert.equal(S.redactConn('id::date 17.4 yerel PostgreSQL gerekli',{...CONN,password:'postgres'}),'id::date 17.4 yerel PostgreSQL gerekli','parola değeri sözcük içinde büyük/küçük harf duyarsız aranmaz');
  // Supabase dışı ad ve conn bilinmeden: "server at", "for user", TLS "Host:/DNS:" ayrıntıları da çıkarılır.
  for(const [raw,gone] of [[`connection to server at "pg-primary.internal.corp" (fe80::1), port 5432 failed`,['pg-primary.internal.corp','fe80::1']],
    [`connection to server at pg-primary.internal.corp, port 6543 failed`,['pg-primary.internal.corp']],
    ['FATAL: password authentication failed for user baska_admin',['baska_admin']],
    [`Hostname/IP does not match certificate's altnames: Host: pg.internal.corp. is not in the cert's altnames: DNS:*.corp-ic.example`,['pg.internal.corp','corp-ic.example']]]){
    const out=S.redactConn(raw,{});for(const g of gone)assert.ok(!out.includes(g),g+' → '+out);
  }
  // g19 aynı sınıflandırıcıyı kullanır (tek kaynak).
  assert.equal(G.errorDetail,S.errorDetail);
});

test('validateConn: beklenmeyen sunucu adı (proje referanslı) kural metnine yazılmaz; g19 eşlemesi korunur',()=>{
  for(const host of [DIRECT,REF+'.supabase.co','db.ornek-'+REF+'.example.com']){
    const p=D.validateConn({...CONN,host});
    const m=p.find(x=>/^beklenmeyen sunucu/.test(x));assert.ok(m,host);assertNoLeak(m,host);assert.ok(!m.includes(host),m);
    assert.match(G.safeRule(m),/^beklenmeyen sunucu: \*\.pooler\.supabase\.com/);
  }
});

/* Sahte istemci: bağlanma, salt okunur yapma ya da ilk sorgu aşamasında verilen hatayı fırlatır. */
function failingClient(at,err){
  return class{
    constructor(cfg){this.cfg=cfg;}
    on(){}
    async connect(){if(at==='connect')throw err;}
    async query(q){
      if(at==='read_only'&&/^set default_transaction_read_only/.test(q))throw err;
      if(/^select current_setting\('default_transaction_read_only'\) v$/.test(q))return {rows:[{v:'on'}]};
      if(/^set /.test(q))return {rows:[]};
      throw err;
    }
    async end(){}
  };
}

test('snapshotDump: bağlanma, salt okunurluk ve beklenmeyen hata yolları bağlantı bilgisi yazmaz',async()=>{
  for(const [at,stage] of [['connect','exception'],['read_only','read_only'],['query','exception']]){
    for(const [k,e] of Object.entries(RAW)){
      const r=await D.snapshotDump({conn:CONN,scope:{full_schemas:[]},outDir:path.join(dir,'d-'+at),Client:failingClient(at,e)});
      assert.equal(r.status,'failed',at+'/'+k);assert.equal(r.stage,stage,at+'/'+k);
      assertNoLeak(JSON.stringify(r),at+'/'+k);
    }
  }
  // Kök sertifika okunamazsa (yapılandırma aşaması) yol yazılmaz.
  const certDir=path.join(dir,'sahip-sertifika-klasoru');fs.mkdirSync(certDir);
  const r=await D.snapshotDump({conn:{...CONN,sslrootcert:certDir},scope:{full_schemas:[]},outDir:path.join(dir,'d-cfg'),Client:failingClient('connect',RAW.unknown)});
  assert.equal(r.stage,'connection');assert.ok(!JSON.stringify(r).includes(certDir),JSON.stringify(r));
  // Kök sertifika okunurken izin hatası: Node iletisi dosya yolunu içerir (root dışı kullanıcıda gerçek durum).
  const read=fs.readFileSync;
  fs.readFileSync=function(f,...x){if(f===CERT)throw Object.assign(Error(`EACCES: permission denied, open '${CERT}'`),{code:'EACCES',path:CERT});return read.call(this,f,...x);};
  try{
    const d=await D.snapshotDump({conn:CONN,scope:{full_schemas:[]},outDir:path.join(dir,'d-eacces'),Client:failingClient('connect',RAW.unknown)});
    assert.equal(d.stage,'connection');assertNoLeak(JSON.stringify(d),'döküm kök sertifika');
    const h=process.env.NAKGO_PG_HOST;process.env.NAKGO_PG_HOST='localhost';
    try{const p=await B.preflight({conn:CONN,approval:'TEST-ONAY-SIZINTI',Client:failingClient('connect',RAW.unknown)});
      assert.match(p.reason,/^bağlantı kuralları: /);assertNoLeak(p.reason,'preflight kök sertifika');}
    finally{if(h===undefined)delete process.env.NAKGO_PG_HOST;else process.env.NAKGO_PG_HOST=h;}
  }finally{fs.readFileSync=read;}
});

test('bootstrap preflight: bağlanma ve salt okunurluk hataları bağlantı bilgisi yazmaz',async()=>{
  const h=process.env.NAKGO_PG_HOST;process.env.NAKGO_PG_HOST='localhost';
  try{
    for(const at of ['connect','read_only','query'])for(const [k,e] of Object.entries(RAW)){
      const p=await B.preflight({conn:CONN,approval:'TEST-ONAY-SIZINTI',Client:failingClient(at,e)});
      assert.equal(p.status,'failed',at+'/'+k);assertNoLeak(p.reason,at+'/'+k);
      assert.match(p.reason,at==='read_only'?/^salt okunurluk: /:/^bağlantı: /,at+'/'+k);
    }
    const p=await B.preflight({conn:{...CONN,host:DIRECT},approval:'TEST-ONAY-SIZINTI',Client:failingClient('connect',RAW.unknown)});
    assert.match(p.reason,/^bağlantı kuralları: beklenmeyen sunucu/);assertNoLeak(p.reason,'kural');
  }finally{if(h===undefined)delete process.env.NAKGO_PG_HOST;else process.env.NAKGO_PG_HOST=h;}
});

test('terminalLines ve manifest nedeni: ham nedenler bağlantı bilgisinden ayıklanır, veri teşhisi kalır',()=>{
  const stages={preflight:{status:'ok'},dump:{status:'failed',code:'exception',reason:RAW.unknown.message},
    restore_test:{status:'failed',code:'restore_b',reason:'komut farklı: nakgo-retention'},
    upload:{status:'failed',code:'pg_dump',reason:'tam şema dökümü başarısız: '+RAW.pgdump_auth}};
  const lines=B.terminalLines({stages},CONN);
  assert.equal(lines.length,3);for(const l of lines)assertNoLeak(l,'terminal');
  assert.ok(lines.some(l=>l==='aşama restore_test başarısız (restore_b): komut farklı: nakgo-retention'),lines.join('\n'));
  // Varsayılan: cli bağlantıyı ortamdan kurar; terminalLines(r) aynı ortam değerlerini ayıklar.
  const keep={};for(const k of ['PGHOST','PGUSER','PGPASSWORD','PGSSLROOTCERT'])keep[k]=process.env[k];
  Object.assign(process.env,{PGHOST:POOLER,PGUSER:USER,PGPASSWORD:PASSWORD,PGSSLROOTCERT:CERT});
  try{
    const raw={stages:{dump:{status:'failed',code:'x',reason:`hata ${PASSWORD} ${CERT} ${USER} ${POOLER}`}}};
    for(const l of B.terminalLines(raw))assertNoLeak(l,'terminal (ortam)');
  }finally{for(const [k,v] of Object.entries(keep)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
  // Manifest (şifresiz, kalıcı): tırnaksız sunucu adı, IP ve kullanıcı da maskelenir.
  // Manifestte bağlantı değerleri bilinmez (yalnız genel kalıplar); parola zaten üst katmanda (safeError) ayıklanmış olur.
  for(const raw of [RAW.pgdump_auth.replace(/"/g,''),RAW.refused4.message,RAW.refused6.message,RAW.notfound.message,
    `beklenmedik: ${URL} host=${POOLER} password=${PASSWORD} server at ${DIRECT} (${IP4})`,
    `could not connect to server: host ${DIRECT} for user ${USER}, port 5432 failed`])assertNoLeak(safeReason(raw),'manifest');
  assert.equal(safeReason('komut farklı: nakgo-retention'),'komut farklı: nakgo-retention');
});

test('pg_dump hata çıktısı (gerçek PostgreSQL 17): bağlantı bilgisi rapora geçmez, aşama ve teşhis korunur',async t=>{
  if(!realPg()){t.skip('PGlite: pg_dump yok');return;}
  const pgBin=process.env.NAKGO_PG_BIN;
  const tool=await D.toolMajor('pg_dump',pgBin);
  if(!tool){if(process.env.NAKGO_REQUIRE_DUMP==='1')throw Error('pg_dump gerekli ama yok');t.skip('pg_dump yok');return;}
  const BR=require('../../tools/backup/backup-role.cjs');const {seed}=require('./fixtures.cjs');const {ensureProdInventory}=require('./prod-fixture.cjs');
  const db=await migratedDb();const role=uniqueRole('nakgo_backup_safe');let primary=null;
  // Sahte pg_dump: --version gerçek araca gider (sürüm denetimi gerçek), döküm çağrısı verilen stderr ile başarısız olur.
  const bin=path.join(dir,'bin');fs.mkdirSync(bin);
  const real=n=>D.binPath(n,pgBin);
  const which=n=>require('node:child_process').execFileSync('which',[n],{encoding:'utf8'}).trim();
  fs.writeFileSync(path.join(bin,'pg_dump'),`#!/bin/sh\nif [ "$1" = "--version" ]; then exec "${pgBin?real('pg_dump'):which('pg_dump')}" --version; fi\nprintf '%s\\n' "pg_dump: error: ön satır" "$NAKGO_TEST_STDERR" >&2\nexit 1\n`,{mode:0o755});
  fs.symlinkSync(pgBin?real('pg_restore'):which('pg_restore'),path.join(bin,'pg_restore'));
  try{
    await seed(db);await ensureProdInventory(db);// B7 kapsam envanteri (38 tablo): döküm pg_dump aşamasına kadar ilerler
    const password='test-only-'+role;
    await db.exec(BR.renderLiteral({role,password}));
    const conn={host:process.env.NAKGO_PG_HOST,port:Number(process.env.NAKGO_PG_PORT||5432),user:role,password,database:db.name};
    const scope=BR.loadScope();
    for(const [k,stderr,want] of [
      ['auth',RAW.pgdump_auth,/^tam şema dökümü başarısız: Parola doğrulaması başarısız \(28P01\)$/],
      ['host',RAW.pgdump_host,/^tam şema dökümü başarısız: Bağlantı başarısız \(sunucu adı ya da ağ\)$/],
      ['bilinmeyen',`pg_dump: error: query failed: beklenmedik ${URL} server at ${DIRECT} (${IP4}) for user ${USER} parola=${password}`,/^tam şema dökümü başarısız: İşlem başarısız; ilgili kontrolün runbook adımını inceleyin$/],
    ]){
      process.env.NAKGO_TEST_STDERR=stderr;
      const out=path.join(dir,'pg-'+k);
      const r=await D.snapshotDump({conn,scope,outDir:out,pgBin:bin,allowLocal:true});
      assert.equal(r.status,'failed',k);assert.equal(r.stage,'pg_dump',k+': '+JSON.stringify(r.reasons));
      assert.equal(r.reasons.length,1);assert.match(r.reasons[0],want,k);
      assertNoLeak(r.reasons[0],k);assert.ok(!r.reasons[0].includes(password),k+': parola');
      assert.ok(!fs.existsSync(path.join(out,'source.json')),k+': başarısız dökümde kaynak kaydı yazılmaz');
    }
  }catch(e){primary=e;throw e;}
  finally{delete process.env.NAKGO_TEST_STDERR;await finish(db,primary);await dropRoles([role]);}
});

/* ---- pipeline, finalize, CLI, K6b ve B7 (run.cjs) hata yolları ---- */
const {execFileSync,spawnSync}=require('node:child_process');
const {MemoryStore}=require('../../tools/backup/store.cjs');
const Cr=require('../../tools/backup/crypto.cjs');
const P=require('../../tools/backup/pipeline.cjs');
const hasAge=()=>{try{execFileSync('age',['--version'],{stdio:'ignore'});execFileSync('age-keygen',['--version'],{stdio:'ignore'});return true;}catch{return false;}};
const needAge=t=>{if(hasAge())return false;if(process.env.NAKGO_REQUIRE_AGE==='1')throw Error('age gerekli ama yok');t.skip('age kurulu değil');return true;};
function ageRecipients(d){
  const ids=[0,1].map(i=>{const f=path.join(d,'id'+i+'.txt');execFileSync('age-keygen',['-o',f],{stdio:'ignore'});return f;});
  const f=path.join(d,'recipients.txt');
  fs.writeFileSync(f,ids.map(x=>/# public key: (age1\S+)/.exec(fs.readFileSync(x,'utf8'))[1]).join('\n')+'\n');
  return {file:f,sha:require('../../tools/backup/encrypt.cjs').recipientsSha256(f)};
}
const secretError=()=>Object.assign(Error(RAW.unknown.message),{code:'EIO'});
/** Döküm aşamasında, snapshotDump'ın yakalamadığı yerde fırlayan istemci (c.on): pipeline'ın istisna yolu. */
class ThrowOnListen{constructor(){}on(){throw secretError();}async connect(){}async query(){return {rows:[]};}async end(){}}

test('pipeline: döküm istisnası, temizlik, manifest imzası ve manifest yüklemesi hataları bağlantı bilgisi yazmaz',async()=>{
  const k1=Cr.testKeyPair();
  const base={conn:CONN,scope:{full_schemas:[]},recipientsFile:CERT,pinnedRecipientsSha256:'a'.repeat(64),k1,
    hooks:{preflight:async()=>({status:'ok'})},dumpOptions:{Client:ThrowOnListen}};
  // 1) döküm istisnası + manifest yükleme istisnası + şifresiz klasör temizlik istisnası
  const store=new MemoryStore();const put=store.put.bind(store);
  store.put=async(k,...a)=>{if(k.startsWith('manifests/'))throw secretError();return put(k,...a);};
  const workRoot=fs.mkdtempSync(path.join(dir,'w-'));
  const rm=fs.rmSync;let thrown=0;
  fs.rmSync=function(p,...a){if(String(p).startsWith(workRoot+path.sep)&&!thrown){thrown++;throw secretError();}return rm.call(this,p,...a);};
  let r;
  try{r=await P.runBackup({...base,store,runId:'sizinti-1',workRoot});}
  finally{fs.rmSync=rm;}
  assert.equal(thrown,1,'temizlik hatası denendi');
  assert.equal(r.stages.dump.status,'failed');assert.equal(r.stages.dump.code,'exception');assert.equal(r.stages.dump.reason,S.GENERIC);
  assert.equal(r.extra.manifest_upload.status,'failed');assert.equal(r.extra.manifest_upload.reason,S.GENERIC);
  assert.equal(r.extra.plaintext_cleanup.status,'failed');assert.equal(r.extra.plaintext_cleanup.reason,S.GENERIC);
  assert.equal(r.verified,false);
  assertNoLeak(JSON.stringify(r),'pipeline sonucu');
  for(const l of B.terminalLines(r,{}))assertNoLeak(l,'pipeline terminal');
  // 2) manifest imzası istisnası (anahtar okunurken)
  const k1bad={keyId:k1.keyId,get privateKey(){throw secretError();}};
  const r2=await P.runBackup({...base,k1:k1bad,store:new MemoryStore(),runId:'sizinti-2',workRoot});
  assert.equal(r2.extra.manifest_signature.status,'failed');assert.equal(r2.extra.manifest_signature.reason,S.GENERIC);
  assertNoLeak(JSON.stringify(r2),'imza');
});

test('finalize: beklenmeyen istisna sabit genel metinle döner; kod korunur',async()=>{
  const MF=require('../../tools/backup/manual-flow.cjs');
  const keep={finalize:MF.finalize,k9:MF.k9ConfigProblems};
  const resp=fs.mkdtempSync(path.join(dir,'resp-'));fs.writeFileSync(path.join(resp,'response.json'),'{}');
  MF.k9ConfigProblems=()=>[];MF.finalize=async()=>{throw Object.assign(secretError(),{code:'store_error'});};
  try{
    const r=await B.finalizeManual({outDir:fs.mkdtempSync(path.join(dir,'fin-')),responseDir:resp,config:{}});
    assert.deepEqual([r.completed,r.code,r.reason],[false,'store_error',S.GENERIC]);assertNoLeak(JSON.stringify(r),'finalize');
  }finally{MF.finalize=keep.finalize;MF.k9ConfigProblems=keep.k9;}
});

test('K6b ön kontrolü: A1 denetiminin bağlantı hataları bağlantı bilgisi yazmaz',async()=>{
  const K=require('../../tools/backup/k6b.cjs');
  for(const [k,e] of Object.entries(RAW)){
    const p=await K.k6bPreflight({conn:CONN,approval:'TEST-ONAY-K6B',Client:failingClient('connect',e),allowlist:{version:1,entries:[]}});
    assert.equal(p.status,'failed',k);assert.match(p.reason,/^A1 yetki denetimi: /,k);assertNoLeak(p.reason,k);
  }
  const p=await K.k6bPreflight({conn:{...CONN,host:DIRECT},approval:'TEST-ONAY-K6B',Client:failingClient('connect',RAW.unknown),allowlist:{version:1,entries:[]}});
  assert.match(p.reason,/^A1 yetki denetimi: bağlantı kuralları: beklenmeyen sunucu/);assertNoLeak(p.reason,'K6b kural');
});

/** CLI'lar ayrı süreçte: önceden yüklenen betik, CLI'nın bir adımında gizli değer taşıyan bir hata fırlatır. */
function runCli(script,args,{env={},throwAt,extra=''}){
  const pre=path.join(dir,'pre-'+path.basename(script)+'.cjs');
  fs.writeFileSync(pre,`'use strict';const fs=require('node:fs');const e=process.env;
const msg=()=>'beklenmedik: postgresql://'+e.PGUSER+':'+e.PGPASSWORD+'@'+e.PGHOST+':5432/postgres sslrootcert='+e.PGSSLROOTCERT+
  ' '+(e.NAKGO_DB_HOST||'')+' '+(e.NAKGO_DB_USER||'')+' '+(e.NAKGO_DB_PASSWORD||'')+' ${IP4}';
const at=${JSON.stringify(throwAt)};
${extra}
for(const n of ['mkdirSync','readFileSync']){const o=fs[n];fs[n]=function(p,...a){if(n===at.fn&&String(p).includes(at.match))throw Object.assign(Error(msg()),{code:'EACCES'});return o.call(this,p,...a);};}
`);
  const base={...process.env};delete base.CI;delete base.GITHUB_ACTIONS;
  return spawnSync(process.execPath,['-r',pre,path.join(__dirname,'../../tools/backup',script),...args],{encoding:'utf8',env:{...base,...env},timeout:60000});
}
const CLI_ENV={PGHOST:POOLER,PGPORT:'5432',PGUSER:USER,PGPASSWORD:PASSWORD,PGSSLMODE:'verify-full',PGSSLROOTCERT:CERT};

test('CLI: bootstrap, k6b ve B7 (run.cjs) durma satırları bağlantı bilgisi yazmaz; aracın kendi kullanım hataları okunur kalır',()=>{
  const out=path.join(dir,'sizinti-out');
  for(const s of ['bootstrap.cjs','k6b.cjs']){
    const r=runCli(s,['run','--out',out],{env:CLI_ENV,throwAt:{fn:'mkdirSync',match:'sizinti-out'}});
    assert.equal(r.status,1,s+': '+r.stderr);
    assert.match(r.stderr,new RegExp('^'+s.replace('.cjs','')+' durdu: '+S.GENERIC.replace(/[.;]/g,'\\$&')+'$','m'),s+': '+r.stderr);
    assertNoLeak(r.stdout+r.stderr,s);
    const u=runCli(s,[],{env:CLI_ENV,throwAt:{fn:'none',match:'x'}});
    assert.equal(u.status,1);assert.match(u.stderr,new RegExp(s.replace('.cjs','')+' durdu: kullanım: '),s+': '+u.stderr);assertNoLeak(u.stdout+u.stderr,s+' kullanım');
  }
  // finalize reddi: neden satırı (ör. yapılandırma sorunu) ekrana yazılırken ortamdaki bağlantı değerleri ayıklanır.
  const fin=runCli('bootstrap.cjs',['finalize','--out',path.join(dir,'fin-out'),'--response',path.join(dir,'yok.json')],{env:CLI_ENV,throwAt:{fn:'none',match:'x'},
    extra:`require(${JSON.stringify(path.join(__dirname,'../../tools/backup/manual-flow.cjs'))}).k9ConfigProblems=()=>[msg()];`});
  assert.equal(fin.status,1,fin.stderr);assert.match(fin.stderr,/^finalize reddedildi \(config\): yapılandırma: /m,fin.stderr);assertNoLeak(fin.stdout+fin.stderr,'finalize satırı');
  const env={NAKGO_DB_HOST:DIRECT,NAKGO_DB_USER:USER,NAKGO_DB_PASSWORD:PASSWORD,NAKGO_DB_ROOT_CERT_FILE:CERT};
  const r=runCli('run.cjs',[],{env,throwAt:{fn:'readFileSync',match:path.join('ops','backup','config.json')}});
  assert.equal(r.status,1,r.stderr);assert.match(r.stderr,/^yedek çalışması durdu: İşlem başarısız/m,r.stderr);assertNoLeak(r.stdout+r.stderr,'run.cjs');
  for(const x of [PASSWORD,USER,DIRECT,CERT])assert.ok(!(r.stdout+r.stderr).includes(x));
});

test('B7 (run.cjs runAll): A1 denetim, yasal durum ve silme günlüğü hataları özete ve manifeste bağlantı bilgisi yazmaz',async t=>{
  if(needAge(t))return;
  const R=require('../../tools/backup/run.cjs');const {StoreAnchor}=require('../../tools/backup/anchor.cjs');
  const {buildManifest,signManifest}=require('../../tools/backup/manifest.cjs');const J=require('../../tools/backup/deletion-journal.cjs');
  const d=fs.mkdtempSync(path.join(dir,'b7-'));const rec=ageRecipients(d);
  const k1=Cr.testKeyPair(),k2=Cr.testKeyPair();
  const config={version:1,recipients_sha256:rec.sha,trusted_k1:{[k1.keyId]:k1.publicKey},trusted_k2:{[k2.keyId]:k2.publicKey},
    deletion:{enabled:false,retention_days:15,min_verified_remaining:4,max_verified_age_hours:24},
    store_capabilities:{verified:false,conditional_put:'unverified',consistent_read:'unverified',evidence:null},
    k6_waiver:{enabled:false,allowed_environments:[]},expect_legal_tables:true};
  const store=new MemoryStore();const anchors=[new StoreAnchor('a',new MemoryStore())];
  let seen=null;
  const pipeline=async o=>{
    const stages={preflight:await o.hooks.preflight(),dump:{status:'skipped'},restore_test:{status:'skipped'},legal:{status:'skipped'},encryption:{status:'skipped'},upload:{status:'skipped'}};
    if(stages.preflight.status==='ok'){const l=await o.hooks.legal({query:async()=>{throw secretError();}});stages.legal={status:'failed',reason:l.detail};}
    seen=stages;
    const keys=P.objectKeys(o.runId,o.now);
    const m=signManifest(buildManifest({runId:o.runId,createdAt:o.now.toISOString(),stages,objectKey:null,encryption:null}),o.k1);
    await o.store.put(keys.manifest,Buffer.from(JSON.stringify(m)),{ifNoneMatch:true});
    return {verified:false,stages,extra:{manifest_upload:{status:'ok',key:keys.manifest}},manifest:m,keys};
  };
  const args=(runId,day,extra)=>({config,store,anchors,k1,environment:'test',runId,
    now:new Date(Date.parse('2026-06-01T00:00:00Z')+day*86400000),recipientsFile:rec.file,conn:CONN,runBackupImpl:pipeline,...extra});
  const k7=require('node:crypto').randomBytes(32);
  const all=[];
  const s1=await R.runAll({...args('s1',1,{k7,preflightImpl:async()=>{throw secretError();}})});
  assert.equal(s1.preflight.code,'audit_error');assert.equal(seen.preflight.reason,S.GENERIC);all.push(s1,seen);
  const s2=await R.runAll({...args('s2',2,{k7,preflightImpl:async()=>({decision:'ok',nonwaivable:[],waivable:[]})})});
  assert.equal(s2.backup.legal_error,S.GENERIC);all.push(s2,seen);
  const list=store.list.bind(store);store.list=async p=>{if(p===J.INTENTS)throw secretError();return list(p);};
  let s3;try{s3=await R.runAll({...args('s3',3,{k7,preflightImpl:async()=>({decision:'ok',nonwaivable:[],waivable:[]})})});}finally{store.list=list;}
  assert.ok(s3.deletion.blockers.some(b=>b.includes('('+S.GENERIC+')')),JSON.stringify(s3.deletion.blockers));all.push(s3);
  assertNoLeak(JSON.stringify(all),'B7 özeti');
  for(const o of await store.list('manifests/'))assertNoLeak(String(await store.get(o.key)),'B7 manifest '+o.key);
});

test('pipeline yükleme istisnası (gerçek PostgreSQL 17 + age): bağlantı bilgisi sonuca ve manifeste yazılmaz',async t=>{
  if(!realPg()){t.skip('PGlite: pg_dump yok');return;}
  if(needAge(t))return;
  const pgBin=process.env.NAKGO_PG_BIN;
  if(!await D.toolMajor('pg_dump',pgBin)){if(process.env.NAKGO_REQUIRE_DUMP==='1')throw Error('pg_dump gerekli ama yok');t.skip('pg_dump yok');return;}
  const BR=require('../../tools/backup/backup-role.cjs');const {seed}=require('./fixtures.cjs');const {ensureProdInventory}=require('./prod-fixture.cjs');
  const db=await migratedDb();const role=uniqueRole('nakgo_backup_up');let primary=null;
  const d=fs.mkdtempSync(path.join(dir,'up-'));
  try{
    await seed(db);await ensureProdInventory(db);// B7 kapsam envanteri (38 tablo)
    const password='test-only-'+role;await db.exec(BR.renderLiteral({role,password}));
    const conn={host:process.env.NAKGO_PG_HOST,port:Number(process.env.NAKGO_PG_PORT||5432),user:role,password,database:db.name};
    const rec=ageRecipients(d);const k1=Cr.testKeyPair();
    const store=new MemoryStore();const put=store.put.bind(store);
    store.put=async(k,...a)=>{if(k.startsWith('db/'))throw secretError();return put(k,...a);};
    const r=await P.runBackup({conn,scope:BR.loadScope(),store,recipientsFile:rec.file,pinnedRecipientsSha256:rec.sha,k1,allowLocal:true,pgBin,
      workRoot:d,runId:'sizinti-up',hooks:{preflight:async()=>({status:'ok'})}});
    assert.equal(r.stages.dump.status,'ok',JSON.stringify(r.stages));assert.equal(r.stages.upload.code,'exception');assert.equal(r.stages.upload.reason,S.GENERIC);
    assert.equal(r.verified,false);
    assertNoLeak(JSON.stringify(r),'yükleme');
    for(const o of await store.list('manifests/'))assertNoLeak(String(await store.get(o.key)),'yükleme manifest');
  }catch(e){primary=e;throw e;}
  finally{await finish(db,primary);await dropRoles([role]);}
});
