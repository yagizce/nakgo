'use strict';
/* G19 bağlantı denetimi (tools/backup/g19-check.cjs), gerçek TLS ile: geçici PostgreSQL 17 kümesi yalnız 'localhost'ta,
 * yalnız hostssl + scram ile dinler; sunucu sertifikası testte üretilen tek kullanımlık bir kökle imzalanır (anahtarlar
 * geçici klasörde, sonunda silinir). Rol ops/backup/bootstrap-role.sql ile, Supabase postgres'ini taklit eden süper
 * kullanıcı olmayan rolle oluşturulur. Supavisor taklit edilmez: oturum modu kontrolü doğrudan bağlantıda geçer. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawnSync,execFileSync}=require('node:child_process');
const {g19Check,sessionModeProbe,errorDetail,safeRule,roleOfUser,WRONG_CA}=require('../../tools/backup/g19-check.cjs');
const {validateConn}=require('../../tools/backup/dump.cjs');
const {startCluster,adminClient}=require('../../tools/backup/pg-cluster.cjs');
const {binPath,toolMajor}=require('../../tools/backup/dump.cjs');

const root=path.join(__dirname,'../..');
const ROLE='nakgo_bootstrap_reader';

test('roleOfUser: Supavisor kullanıcı adından rol; yanlış kök sertifika dosyasında özel anahtar yok',()=>{
  assert.equal(roleOfUser('nakgo_bootstrap_reader.abcdefghijklmnop'),ROLE);
  assert.equal(roleOfUser(ROLE),ROLE);
  const pem=fs.readFileSync(WRONG_CA,'utf8');
  assert.match(pem,/^-----BEGIN CERTIFICATE-----/);assert.doesNotMatch(pem,/PRIVATE KEY/);
});


test('errorDetail: bilinen hatalar sabit metinle adlandırılır; sunucu adı, kullanıcı, parola ve bağlantı dizesi rapora sızmaz',()=>{
  const host='aws-0-eu-central-1.pooler.supabase.com',user='nakgo_bootstrap_reader.abcdefghijklmnopqrst',pw='S3cr3t-Parola-xyz';
  const url=`postgresql://${user}:${pw}@${host}:5432/postgres`;
  const E=(message,code)=>Object.assign(new Error(message),code?{code}:{});
  const cases=[
    [E(`password authentication failed for user "${user}"`,'28P01'),/Parola doğrulaması başarısız \(28P01\)/],
    [E(`role "nakgo_bootstrap_reader" is not permitted to log in`,'28000'),/giriş yapamıyor \(28000\)/],
    [E(`no pg_hba.conf entry for host "10.0.0.1", user "${user}"`,'28000'),/Yetkilendirme reddi \(28000\)/],
    [E(`(ENOTFOUND) tenant/user ${user} not found`,'XX000'),/İşlem başarısız/],
    [E(`password authentication failed for user "certificate_reader.${'abcdefghijklmnopqrst'}"`,'28P01'),/Parola doğrulaması başarısız \(28P01\)/],
    [`pg_dump: error: connection to server at "${host}" (10.0.0.1), port 5432 failed: FATAL:  sorry, too many clients already`,/Bağlantı sınırı aşıldı \(53300\)/],
    [E(`remaining connection slots are reserved for roles with the SUPERUSER attribute`,'53300'),/Bağlantı sınırı aşıldı \(53300\)/],
    [`pg_dump: error: could not open output file "/tmp/nakgo-g19-${user}/schema.dump": Permission denied`,/Yerel dosya ya da klasör yazılamadı/],
    [E(`Max client connections reached for ${user}`,'XX000'),/Supavisor bağlantı sınırı aşıldı/],
    [`pg_dump: error: connection to server at "${host}" (10.0.0.1), port 5432 failed: FATAL:  Max client connections reached`,/Supavisor bağlantı sınırı aşıldı/],
    [E(`(EDBHANDLEREXITED) connection to database closed for ${user}`,'XX000'),/Supavisor veritabanına bağlanamadı \(EDBHANDLEREXITED\)/],
    [E(`Authentication error, reason: "Wrong password" for ${user}`,'XX000'),/Supavisor kimlik doğrulama hatası/],
    [E(`self-signed certificate in certificate chain`,'SELF_SIGNED_CERT_IN_CHAIN'),/TLS certificate/],
    [`pg_dump: error: connection to server at "${host}" (10.0.0.1), port 5432 failed: SSL error: certificate verify failed`,/TLS certificate/],
    [`pg_dump: error: query failed: ERROR:  permission denied for schema private`,/Yetki reddi \(42501\)/],
    [E('Tenant or user not found','XX000'),/Supavisor: kiracı ya da kullanıcı bulunamadı/],
    [E(`sorry, too many clients already for ${user}`,'53300'),/Bağlantı sınırı aşıldı \(53300\)/],
    [E(`connect ECONNREFUSED ${host}:5432`,'ECONNREFUSED'),/Bağlantı başarısız \(ECONNREFUSED\)/],
    [E(`getaddrinfo EAI_AGAIN ${host}`,'EAI_AGAIN'),/Bağlantı başarısız \(EAI_AGAIN\)/],
    [E(`Hostname/IP does not match certificate's altnames: Host: ${host}`,'ERR_TLS_CERT_ALTNAME_INVALID'),/TLS certificate/],
    [`pg_dump: error: connection to server at "${host}" (10.0.0.1), port 5432 failed: FATAL:  password authentication failed for user "${user}"`,/Parola doğrulaması/],
    [`pg_dump: error: aborting because of server version mismatch\npg_dump: detail: server version: 18.1; pg_dump version: 17.6`,/pg_dump sürümü/],
    [`pg_dump: error: query failed: ERROR:  invalid snapshot identifier: "00000003-0000001B-1"`,/Anlık görüntü içe alınamadı/],
    [`pg_dump: error: query failed: ERROR:  permission denied for table ilan`,/Yetki reddi \(42501\)/],
    [`pg_dump: error: could not translate host name "${host}" to address`,/sunucu adı ya da ağ/],
    [E(`${url} beklenmeyen bir şey`),/İşlem başarısız; ilgili kontrolün runbook adımını inceleyin/],
  ];
  for(const [err,re] of cases){
    const d=errorDetail(err);
    assert.match(d,re,String(err&&err.message||err));
    for(const secret of [host,user,pw,url,'10.0.0.1','abcdefghijklmnopqrst','ilan','certificate_reader','/tmp/nakgo-g19-','Wrong password'])assert.ok(!d.includes(secret),`sızıntı (${secret}): ${d}`);
  }
  // D1: tablo yalnız kendi anahtarlarıyla eşleşir; özel anahtarlar genel iletiye düşer ve dönüş her zaman metindir.
  for(const code of ['constructor','__proto__','toString','hasOwnProperty','valueOf']){
    const d=errorDetail(Object.assign(new Error('x'),{code}));
    assert.equal(typeof d,'string',code);assert.match(d,/İşlem başarısız/,code);
  }
});

test('H1: kural süzgeci yalnız bilinen sabit mesajları geçirir; bugünkü bütün validateConn mesajları listede',()=>{
  const ref='abcdefghijklmnopqrst';
  // validateConn'ın üretebildiği bütün mesajlar (yerel olmayan sunucu, her kural ihlali birlikte):
  const all=new Set();
  for(const c of [null,{},{host:'db.'+ref+'.supabase.co',port:6543,sslmode:'require',sslrootcert:'/yok'},{host:'x.pooler.supabase.com',port:5433},{host:'localhost'}])
    for(const p of validateConn(c,{allowLocal:false}))all.add(p);
  assert.ok(all.size>=6,[...all].join(' | '));
  for(const p of all){
    const s=safeRule(p);
    if(/^beklenmeyen sunucu/.test(p)){assert.ok(!s.includes(ref),s);continue;}
    assert.equal(s,p,'bilinen kural mesajı aynen geçmeli (listeye eklenmeli): '+p);
  }
  // İleride değişken veri taşıyan yeni bir mesaj eklenirse genel metne düşer:
  assert.equal(safeRule('yeni kural: db.'+ref+'.supabase.co'),'bağlantı kuralı ihlali (ayrıntı rapora yazılmaz)');
});

test('H1: beklenmeyen sunucu adı (proje referansıyla) rules raporuna yazılmaz; bağlanılmadan durulur',async()=>{
  const ref='abcdefghijklmnopqrst';
  class NoConnect{constructor(){throw Error('bağlanılmamalıydı');}}
  for(const host of [`db.${ref}.supabase.co`,`aws-0-eu-central-1.pooler.supabase.com.${ref}.example`,`${ref}.supabase.co`]){
    const x=await g19Check({conn:{host,port:5432,user:'nakgo_bootstrap_reader.'+ref,password:'S3cr3t-xyz',database:'postgres',sslmode:'verify-full',sslrootcert:WRONG_CA},
      Client:NoConnect,localPg:'localhost',poolerMode:'session'});
    assert.equal(x.status,'failed');assert.deepEqual(x.checks.map(c=>c.code),['rules']);
    assert.match(x.checks[0].detail,/beklenmeyen sunucu: \*\.pooler\.supabase\.com/);
    const j=JSON.stringify(x);
    for(const secret of [host,ref,'S3cr3t-xyz','supabase.co"'])assert.ok(!j.includes(secret),`sızıntı (${secret}): ${j}`);
  }
});

const freePort=()=>new Promise((res,rej)=>{const s=net.createServer();s.on('error',rej);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>res(p));});});
const ossl=(args,cwd)=>execFileSync('openssl',args,{cwd,stdio:['ignore','pipe','pipe']});

test('G19 denetimi gerçek TLS (verify-full) ile',async t=>{
  const installDir=process.env.NAKGO_PG_SERVER,pgBin=process.env.NAKGO_PG_BIN;
  const need=[];if(!installDir)need.push('NAKGO_PG_SERVER');if(!(await toolMajor('pg_dump',pgBin)))need.push('pg_dump');
  if(spawnSync('openssl',['version']).status!==0)need.push('openssl');
  if(need.length){if(process.env.NAKGO_REQUIRE_DUMP==='1')throw Error('gerekli araç yok: '+need.join(', '));t.skip(need.join(', ')+' yok');return;}
  const certs=fs.mkdtempSync(path.join(os.tmpdir(),'nakgo-g19c-'));
  let cl=null,adm=null;
  try{
    // Tek kullanımlık kök + 'localhost' sunucu sertifikası (yalnız DNS adı; IP yok).
    fs.chmodSync(certs,0o755);
    ossl(['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout','ca.key','-out','ca.pem','-days','2','-subj','/CN=nakgo-g19-test-ca'],certs);
    const issue=san=>{
      fs.writeFileSync(path.join(certs,'ext.cnf'),`subjectAltName=${san}\n`);
      ossl(['req','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout','server.key','-out','server.csr','-subj','/CN=localhost'],certs);
      ossl(['x509','-req','-in','server.csr','-CA','ca.pem','-CAkey','ca.key','-CAcreateserial','-out','server.crt','-days','2','-extfile','ext.cnf'],certs);
      fs.chmodSync(path.join(certs,'server.key'),0o600);fs.chmodSync(path.join(certs,'server.crt'),0o644);
      if(process.getuid&&process.getuid()===0&&process.env.NAKGO_PG_RUN_AS){
        const uid=Number(execFileSync('id',['-u',process.env.NAKGO_PG_RUN_AS]).toString()),gid=Number(execFileSync('id',['-g',process.env.NAKGO_PG_RUN_AS]).toString());
        fs.chownSync(path.join(certs,'server.key'),uid,gid);
      }
    };
    issue('DNS:localhost');
    fs.writeFileSync(path.join(certs,'hba.conf'),'local all all trust\nhostssl all all 127.0.0.1/32 scram-sha-256\nhostssl all all ::1/128 scram-sha-256\n');
    fs.chmodSync(path.join(certs,'hba.conf'),0o644);
    const port=await freePort();
    cl=await startCluster({installDir,settings:{listen_addresses:'localhost',port,ssl:'on',ssl_cert_file:path.join(certs,'server.crt'),
      ssl_key_file:path.join(certs,'server.key'),hba_file:path.join(certs,'hba.conf'),password_encryption:'scram-sha-256'}});
    adm=await adminClient({...cl,port});
    // Supabase postgres'ine benzer yönetici rol, iki şema, RLS'li tablolar.
    const emul='nakgo_pgemul';
    await adm.query(`create role ${emul} login nosuperuser createrole bypassrls inherit password 'test-only-emul';
      grant pg_read_all_data to ${emul} with admin option;grant pg_signal_backend to ${emul};
      create schema private;create table public.ilan(id int primary key,ad text);create table private.not_(id int primary key,ilan int references public.ilan);
      alter table public.ilan enable row level security;alter table private.not_ enable row level security;
      create policy p on public.ilan using (false);insert into public.ilan values(1,'a');`);
    const iso=new Date(Date.now()+7*864e5).toISOString();
    const r=spawnSync(binPath('psql',pgBin),['-X','-q','--single-transaction','-v','ON_ERROR_STOP=1','-v','valid_until='+iso,'-c','set role '+emul,'-f',path.join(root,'ops/backup/bootstrap-role.sql')],
      {encoding:'utf8',env:{...process.env,PGHOST:cl.host,PGPORT:String(port),PGUSER:cl.admin,PGDATABASE:'postgres',PGPASSWORD:'',PGOPTIONS:''}});
    assert.equal(r.status,0,r.stderr);
    await adm.query(`alter role ${ROLE} password 'test-only-reader'`);
    const conn={host:'localhost',port,user:ROLE,password:'test-only-reader',database:'postgres',sslmode:'verify-full',sslrootcert:path.join(certs,'ca.pem')};
    const local=process.env.NAKGO_PG_HOST;
    // O1: gerçek testte etkili sızıntı kontrolü. Rapor JSON'unda kullanıcı/rol adı, parola, sunucu adı, IP, port, sertifika
    // yolu ve yönetici rol adı geçmemeli (değerler bu testin gerçek bağlantı ayarlarından alınır).
    const secrets=()=>[ROLE,emul,'nakgo_g19_weak','test-only','localhost','127.0.0.1','::1',String(port),certs,path.basename(certs),cl.admin];
    const assertNoLeak=(report,what)=>{const j=JSON.stringify(report);for(const sv of secrets())assert.ok(!j.includes(sv),`${what}: '${sv}' rapora sızdı: ${j}`);};
    const run=(over={},opts={})=>g19Check({conn:{...conn,...over},pgBin,allowLocal:true,localPg:local,poolerMode:'session',...opts});
    const byCode=x=>Object.fromEntries(x.checks.map(c=>[c.code,c]));

    await t.test('olumlu: bütün kontroller geçer (yanlış kök ve IP ile bağlantı reddedilir, anlık görüntü ve pg_dump verify-full ile)',async()=>{
      const x=await run();
      assert.equal(x.status,'ok',JSON.stringify(x.checks.filter(c=>!c.ok)));
      assert.deepEqual(x.checks.map(c=>c.code),['rules','tls_wrong_ca','tls_hostname','connect','role','read_only','session_mode','pooler_mode_confirmed','snapshot','tools','pg_dump','local_pg'].filter(c=>c!=='local_pg'||local));
      assert.match(byCode(x).pg_dump.detail,/şema öğesi/);
      assert.equal(byCode(x).session_mode.kind,'probe','oturum modu yoklamadır, kanıt olarak raporlanmaz');
      assert.match(byCode(x).session_mode.detail,/kesin kanıt değil/);
      assertNoLeak(x,'olumlu rapor');
      const left=fs.readdirSync(os.tmpdir()).filter(f=>f.startsWith('nakgo-g19-'));
      assert.deepEqual(left,[],'geçici şema dökümü silindi');
    });

    await t.test('kurallar: verify-full değil, kök sertifika yok ya da kullanıcı bootstrap rolü değil → bağlanmadan durur',async()=>{
      for(const [over,re] of [[{sslmode:'require'},/verify-full/],[{sslrootcert:path.join(certs,'yok.pem')},/kök sertifika/],[{user:emul,password:'test-only-emul'},/kullanıcı bootstrap rolü değil/]]){
        const x=await run(over);
        assert.equal(x.status,'failed');assert.deepEqual(x.checks.map(c=>c.code),['rules']);assert.match(x.checks[0].detail,re);assertNoLeak(x,'kurallar raporu');
      }
    });

    await t.test('yanlış kök sertifika verilirse olumlu bağlantı TLS aşamasında düşer',async()=>{
      const x=await run({sslrootcert:WRONG_CA});
      assert.equal(x.status,'failed');
      const c=byCode(x);assert.equal(c.connect.ok,false);assert.match(c.connect.detail,/certificate|self[- ]signed/i);
      assert.equal(c.role,undefined,'bağlanılamadığı için rol okunmadı');
    });

    await t.test('rol beklenenden fazla yetkiliyse (BYPASSRLS yok, yazma üyeliği, salt okunur varsayılan yok) rol kontrolü düşer',async()=>{
      await adm.query(`create role nakgo_g19_weak login password 'test-only-weak' valid until '${iso}';grant pg_write_all_data to nakgo_g19_weak`);
      const x=await run({user:'nakgo_g19_weak',password:'test-only-weak'},{expectRole:'nakgo_g19_weak'});
      const c=byCode(x);assert.equal(x.status,'failed');assert.equal(c.role.ok,false);
      for(const re of [/BYPASSRLS yok/,/üyelikler/,/yazma yetkisi/,/salt okunur varsayılan yok/,/INHERIT/])assert.match(c.role.detail,re);
      assertNoLeak(x,'fazla yetkili rol raporu');assert.doesNotMatch(c.role.detail,/pg_write_all_data/,'üyelik adları yazılmaz');
    });

    await t.test('oturum modu yoklaması geçse de panel teyidi (NAKGO_G19_POOLER_MODE=session) yoksa sonuç başarısızdır',async()=>{
      for(const poolerMode of [undefined,'transaction','']){
        const x=await run({},{poolerMode});const c=byCode(x);
        assert.equal(c.session_mode.ok,true);assert.equal(c.pooler_mode_confirmed.ok,false);assert.equal(x.status,'failed');
        assert.match(c.pooler_mode_confirmed.detail,/Session pooler/);
      }
    });

    await t.test('gerçek havuzlayıcı (pgbouncer): işlem modu yakalanır, oturum modu yoklamadan geçer; eski yoklama işlem modunda da geçerdi',async t2=>{
      if(spawnSync('pgbouncer',['--version']).status!==0){t2.skip('pgbouncer yok (CI kurulumunda yok; yerelde çalıştırılır)');return;}
      const pb=fs.mkdtempSync(path.join(os.tmpdir(),'nakgo-pgb-'));fs.chmodSync(pb,0o755);
      const asUser=process.getuid&&process.getuid()===0?process.env.NAKGO_PG_RUN_AS:null;
      const started=[];
      try{
        const ports={};
        for(const mode of ['transaction','session']){
          ports[mode]=await freePort();
          fs.writeFileSync(path.join(pb,mode+'.ini'),[`[databases]`,`postgres = host=${cl.host} port=${port} dbname=postgres user=${cl.admin}`,
            `[pgbouncer]`,`listen_addr = 127.0.0.1`,`listen_port = ${ports[mode]}`,`unix_socket_dir =`,`auth_type = trust`,`auth_file = ${path.join(pb,'users.txt')}`,
            `pool_mode = ${mode}`,`default_pool_size = 5`,`logfile = ${path.join(pb,mode+'.log')}`,`pidfile = ${path.join(pb,mode+'.pid')}`,''].join('\n'));
        }
        fs.writeFileSync(path.join(pb,'users.txt'),`"${cl.admin}" ""\n`);
        if(asUser)execFileSync('chown',['-R',asUser,pb]);
        for(const mode of ['transaction','session']){
          const ini=path.join(pb,mode+'.ini');
          const r=asUser?spawnSync('su',[asUser,'-s','/bin/sh','-c',`pgbouncer -d ${ini}`],{encoding:'utf8'}):spawnSync('pgbouncer',['-d',ini],{encoding:'utf8'});
          assert.equal(r.status,0,r.stderr);started.push(path.join(pb,mode+'.pid'));
        }
        await new Promise(r=>setTimeout(r,500));
        const {Client}=require('pg');
        const open=pport=>async()=>{const c=new Client({host:'127.0.0.1',port:pport,user:cl.admin,database:'postgres'});c.on('error',()=>{});await c.connect();return c;};
        const oldProbe=async a=>{const p1=(await a.query(`select pg_backend_pid() p,set_config('nakgo.old','x',false) s`)).rows[0].p;
          const s2=(await a.query(`select pg_backend_pid() p,current_setting('nakgo.old',true) n`)).rows[0];return p1===s2.p&&s2.n==='x';};
        const res={};
        for(const mode of ['transaction','session']){
          const a=await open(ports[mode])();
          try{res[mode]={old:await oldProbe(a),now:await sessionModeProbe(a,open(ports[mode]),{waitMs:200})};}finally{await a.end().catch(()=>{});}
        }
        assert.equal(res.transaction.old,true,'eski yoklama işlem modunda yanlışlıkla geçiyordu');
        t2.diagnostic('işlem modu: '+res.transaction.now.detail);assert.equal(res.transaction.now.ok,false,JSON.stringify(res.transaction.now));assert.match(res.transaction.now.detail,/işlem modu/);
        assert.equal(res.session.now.ok,true,JSON.stringify(res.session.now));assert.match(res.session.now.detail,/kesin kanıt değil/);
      }finally{
        for(const pf of started){try{process.kill(Number(fs.readFileSync(pf,'utf8')),'SIGTERM');}catch{}}
        await new Promise(r=>setTimeout(r,300));
        fs.rmSync(pb,{recursive:true,force:true});
      }
    });

    await t.test('hata türleri gerçek sunucuda: yanlış parola 28P01, giriş yapamayan rol 28000; parola ve sunucu adı rapora girmez',async()=>{
      const bad=await run({password:'test-only-yanlis-parola'});
      const c1=byCode(bad);assert.equal(c1.connect.ok,false);assert.match(c1.connect.detail,/Parola doğrulaması başarısız \(28P01\)/);
      await adm.query(`alter role ${ROLE} nologin`);
      try{
        const x=await run();const c2=byCode(x);
        assert.equal(c2.connect.ok,false);assert.match(c2.connect.detail,/giriş yapamıyor \(28000\)/);
        assertNoLeak(bad,'yanlış parola raporu');assertNoLeak(x,'NOLOGIN raporu');
      }finally{await adm.query(`alter role ${ROLE} login`);}
    });

    await t.test('sunucu sertifikası IP adresini de kapsıyorsa sunucu adı kontrolü bunu yakalar',async()=>{
      issue('DNS:localhost,IP:127.0.0.1,IP:::1');
      await adm.query('select pg_reload_conf()');await new Promise(r=>setTimeout(r,500));
      const x=await run();
      const c=byCode(x);assert.equal(c.tls_hostname.ok,false);assert.match(c.tls_hostname.detail,/IP ile bağlanıldı/);
      assert.equal(c.connect.ok,true);assert.equal(x.status,'failed');
      issue('DNS:localhost');await adm.query('select pg_reload_conf()');
    });
  }finally{
    if(adm)await adm.end().catch(()=>{});
    if(cl)await cl.stop().catch(()=>{});
    fs.rmSync(certs,{recursive:true,force:true});
  }
});
