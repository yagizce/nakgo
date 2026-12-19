#!/usr/bin/env node
/** Yerel (Linux/WSL) gerçek PostgreSQL 17 test ortamı: CI'daki db-contract.yml ve db-http.yml adımlarının yereldeki karşılığı.
 *
 *   node tools/local-pg17.cjs install        PostgreSQL 17 sunucu paketi (SHA-512 + pg-symlinks denetimi, CI ile aynı)
 *   node tools/local-pg17.cjs install-http   PostgREST (sha256), node-pg + supabase-js, Miniflare
 *   node tools/local-pg17.cjs db             geçici kümede npm run test:db (NAKGO_REQUIRE_DUMP=1, NAKGO_REQUIRE_AGE=1)
 *   node tools/local-pg17.cjs http           geçici kümede HTTP, supabase-js ve Workers testleri; atlanan test başarısızlıktır
 *
 *  - Sürüm, özet ve pg-symlinks denetim betiği iş akışı dosyalarından okunur; tek kaynak CI'dır.
 *  - Paketler repo dışına (NAKGO_TEST_DEPS, varsayılan ~/.cache/nakgo-test-deps) kurulum betikleri çalıştırılmadan kurulur.
 *  - Her koşu kendi geçici kümesini açar: yalnız localhost, işletim sisteminin verdiği boş port, rastgele parola, soket
 *    klasörü 0700. Var olan kümelere (ör. 17/main) dokunulmaz. Çıkışta ve sinyalde küme kapatılır, klasörler silinir. */
'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto');
const {spawnSync,spawn}=require('node:child_process');

const ROOT=path.join(__dirname,'..');
const DEPS=path.resolve(process.env.NAKGO_TEST_DEPS||path.join(os.homedir(),'.cache','nakgo-test-deps'));
const PG_SERVER=path.join(DEPS,'nakgo-pg-server','node_modules','@embedded-postgres','linux-x64','native');
const HTTP=path.join(DEPS,'http');
const PG_BIN=process.env.NAKGO_PG_BIN||'/usr/lib/postgresql/17/bin';

// Hata fırlatılır (process.exit değil): açık küme withCluster'ın finally bloğunda kapatılır.
const fail=m=>{throw Error(m);};
const wf=name=>fs.readFileSync(path.join(ROOT,'.github','workflows',name),'utf8');
/** İş akışında tam bir eşleşme olmalı; yoksa ya da birden çoksa durulur (CI değiştiyse bu araç da gözden geçirilir). */
const one=(text,re,what)=>{const m=[...text.matchAll(re)];if(m.length!==1)fail(what+': iş akışında tek eşleşme bekleniyordu ('+m.length+')');return m[0][1];};
const run=(cmd,args,o={})=>{const r=spawnSync(cmd,args,{stdio:'inherit',...o});if(r.status!==0)fail(cmd+' '+args[0]+' başarısız');return r;};
const out=(cmd,args)=>{const r=spawnSync(cmd,args,{encoding:'utf8'});if(r.status!==0)fail(cmd+' çalışmadı');return r.stdout.trim();};
const digest=(alg,file)=>crypto.createHash(alg).update(fs.readFileSync(file)).digest('hex');

function install(){
  const y=wf('db-contract.yml');
  const spec=one(y,/npm pack [^\n]*?(@embedded-postgres\/linux-x64@\S+)/g,'paket');
  const sha=one(y,/echo "([0-9a-f]{128})  \$TGZ"/g,'SHA-512');
  const script=one(y,/node - "\$PKG" <<'JS'\n([\s\S]*?)\n\s*JS\n/g,'pg-symlinks betiği').replace(/^ {10}/gm,'');
  if(fs.existsSync(PG_SERVER)){console.log('zaten kurulu (yeniden kurmak için '+path.join(DEPS,'nakgo-pg-server')+' klasörünü silin)');return versions();}
  const tgzDir=path.join(DEPS,'pg-server-tgz');fs.mkdirSync(tgzDir,{recursive:true});
  const tgz=path.join(tgzDir,spec.slice(1).replace('/','-').replace('@','-')+'.tgz');
  if(!fs.existsSync(tgz))run('npm',['pack','--ignore-scripts','--pack-destination',tgzDir,spec]);
  if(digest('sha512',tgz)!==sha)fail('SHA-512 uyuşmuyor: '+tgz+' (dosyayı silip yeniden deneyin; yine uyuşmazsa durun)');
  console.log('SHA-512 doğrulandı: '+path.basename(tgz));
  run('npm',['install','--prefix',path.join(DEPS,'nakgo-pg-server'),'--no-save','--package-lock=false','--ignore-scripts','--no-audit','--no-fund',tgz]);
  run(process.execPath,['-',path.dirname(PG_SERVER)],{input:script,stdio:['pipe','inherit','inherit']});
  versions();
}
function versions(){
  const v=out(path.join(PG_SERVER,'bin','postgres'),['--version']);
  if(!/^postgres \(PostgreSQL\) 17\./.test(v))fail('beklenmeyen sunucu sürümü: '+v);
  console.log(v+' | '+out(path.join(PG_SERVER,'bin','initdb'),['--version']));
}

async function installHttp(){
  const y=wf('db-http.yml');
  const url=one(y,/curl -fsSL -o "\$RUNNER_TEMP\/postgrest\.tar\.xz" (https:\/\/\S+)/g,'PostgREST adresi');
  const sha=one(y,/echo "([0-9a-f]{64})  \$RUNNER_TEMP\/postgrest\.tar\.xz"/g,'PostgREST sha256');
  const pgPkgs=one(y,/--prefix "\$RUNNER_TEMP\/nakgo-pg" [^\n]*?--ignore-scripts ([^\n]+)/g,'node-pg paketleri').trim().split(/\s+/);
  const mf=one(y,/--prefix "\$RUNNER_TEMP\/nakgo-mf" [^\n]*? (miniflare@\S+)/g,'Miniflare');
  const dl=path.join(HTTP,'postgrest-dl'),bin=path.join(HTTP,'postgrest');
  fs.mkdirSync(dl,{recursive:true});fs.mkdirSync(bin,{recursive:true});
  const xz=path.join(dl,'postgrest.tar.xz');
  if(!fs.existsSync(xz)){const r=await fetch(url);if(!r.ok)fail('PostgREST indirilemedi: '+r.status);fs.writeFileSync(xz,Buffer.from(await r.arrayBuffer()));}
  if(digest('sha256',xz)!==sha)fail('PostgREST sha256 uyuşmuyor (dosyayı silip yeniden deneyin; yine uyuşmazsa durun)');
  const list=out('tar',['-tJf',xz]).split('\n');
  if(list.length!==1||list[0]!=='postgrest')fail('PostgREST arşivi beklenen tek dosyayı içermiyor');
  run('tar',['-xJf',xz,'-C',bin]);
  console.log(out(path.join(bin,'postgrest'),['--version']));
  const npmI=(dir,pkgs)=>run('npm',['install','--prefix',path.join(HTTP,dir),'--no-save','--package-lock=false','--ignore-scripts','--no-audit','--no-fund',...pkgs]);
  npmI('pg',pgPkgs);
  // CI Miniflare'i kurulum betikleriyle kurar; workerd ikili dosyası zaten isteğe bağlı platform paketinden gelir, betik gerekmez.
  npmI('mf',[mf]);
  const workerd=path.join(HTTP,'mf','node_modules','@cloudflare','workerd-linux-64','bin','workerd');
  console.log(out(workerd,['--version']));
}

const freePort=()=>new Promise((ok,no)=>{const s=net.createServer();s.on('error',no);s.listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>ok(port));});});

/** Geçici küme; fn(env) bittiğinde ya da sinyalde kapatılır ve silinir. */
async function withCluster(fn){
  if(!fs.existsSync(path.join(PG_SERVER,'bin','initdb')))fail('PostgreSQL sunucusu kurulu değil: önce "install"');
  versions();
  const work=fs.mkdtempSync(path.join(os.tmpdir(),'nakgo-local-pg17-'));
  // Unix soket yolu 107 baytı geçemez; uzun TMPDIR'de küme açılmaz. Soket klasörü bu yüzden kısa /tmp yolunda.
  const sock=fs.mkdtempSync('/tmp/nkpgs-');
  fs.chmodSync(work,0o700);fs.chmodSync(sock,0o700);
  const data=path.join(work,'data'),pw=path.join(work,'pw'),log=path.join(work,'pg.log');
  const password=crypto.randomBytes(24).toString('hex');fs.writeFileSync(pw,password,{mode:0o600});
  const ctl=path.join(PG_SERVER,'bin','pg_ctl');
  let done=false;
  const cleanup=()=>{
    if(done)return;done=true;
    if(fs.existsSync(path.join(data,'postmaster.pid')))spawnSync(ctl,['-D',data,'-m','fast','-w','-t','60','stop'],{stdio:'ignore'});
    if(fs.existsSync(path.join(data,'postmaster.pid')))console.error('local-pg17: küme durdurulamadı: '+data);
    else{fs.rmSync(work,{recursive:true,force:true});fs.rmSync(sock,{recursive:true,force:true});}
  };
  for(const [sig,code] of [['SIGINT',130],['SIGTERM',143]])process.on(sig,()=>{cleanup();process.exit(code);});
  try{
    run(path.join(PG_SERVER,'bin','initdb'),['-D',data,'-U','postgres','--pwfile='+pw,'--auth-local=trust','--auth-host=scram-sha-256','-E','UTF8','--locale=C','--no-sync'],{stdio:'ignore'});
    const port=await freePort();
    const st=spawnSync(ctl,['-D',data,'-l',log,'-w','-t','60','-o',`-c listen_addresses=localhost -p ${port} -k ${sock}`,'start'],{stdio:'ignore'});
    if(st.status!==0)fail('küme başlatılamadı: '+fs.readFileSync(log,'utf8').trim().split('\n').slice(-2).join(' | '));
    console.log(`geçici küme: localhost:${port} (çalışma sonunda silinir)`);
    const env={...process.env,NAKGO_PG_HOST:'localhost',NAKGO_PG_PORT:String(port),NAKGO_PG_PASSWORD:password};
    for(const k of ['PGHOST','PGPORT','PGUSER','PGPASSWORD','PGDATABASE','PGOPTIONS','PGSSLMODE','PGSERVICE','PGSERVICEFILE','PGPASSFILE'])delete env[k];
    return await fn(env);
  }finally{cleanup();}
}

const child=(args,env,{tap=false}={})=>new Promise(ok=>{
  const p=spawn(args[0],args.slice(1),{cwd:ROOT,env,stdio:['ignore',tap?'pipe':'inherit','inherit']});
  let text='';if(tap)p.stdout.on('data',d=>{text+=d;process.stdout.write(d);});
  p.on('close',code=>ok({code,text}));
});

async function db(){
  const nm=path.join(DEPS,'node_modules');
  if(!fs.existsSync(path.join(nm,'pg'))||!fs.existsSync(path.join(nm,'@electric-sql','pglite')))fail('test bağımlılıkları yok: docs/development.md "Yerel test bağımlılıkları"');
  const dump=out(path.join(PG_BIN,'pg_dump'),['--version']);if(!/\) 17\./.test(dump))fail('PostgreSQL 17 istemci araçları gerekli (NAKGO_PG_BIN): '+dump);
  return withCluster(async env=>(await child(['npm','run','-s','test:db'],{...env,NODE_PATH:nm,NAKGO_PG_BIN:PG_BIN,NAKGO_PG_SERVER:PG_SERVER,NAKGO_REQUIRE_DUMP:'1',NAKGO_REQUIRE_AGE:'1'})).code);
}

async function http(){
  const pgrst=path.join(HTTP,'postgrest','postgrest'),mf=path.join(HTTP,'mf','node_modules','miniflare','dist','src','index.js');
  if(!fs.existsSync(pgrst)||!fs.existsSync(mf)||!fs.existsSync(path.join(HTTP,'pg','node_modules','@supabase','supabase-js')))fail('HTTP araçları kurulu değil: önce "install-http"');
  const ls=(dir,re)=>fs.readdirSync(path.join(ROOT,dir)).filter(f=>re.test(f)).sort().map(f=>dir+'/'+f);
  const files=[...ls('tests/db',/-http\.test\.cjs$/),'tests/db/worker-role.test.cjs',...ls('tests/db',/^admin-moderate-conflict\.test\.cjs$/),...ls('tests/server',/\.test\.mjs$/)];
  return withCluster(async env=>{
    // Miniflare varsayılan olarak Request.cf için Cloudflare'e bağlanır ve .wrangler/ yazar; yerel koşu ağsız kalır.
    const r=await child([process.execPath,'--test','--test-reporter=tap','--test-concurrency=1',...files],
      {...env,NODE_PATH:path.join(HTTP,'pg','node_modules'),NAKGO_POSTGREST_BIN:pgrst,NAKGO_MINIFLARE:mf,CLOUDFLARE_CF_FETCH_ENABLED:'false'},{tap:true});
    if(r.code!==0)return r.code;
    if(!/^# skipped 0$/m.test(r.text)){console.error('local-pg17: atlanan test var (CI\'da başarısızlık sayılır)');return 1;}
    return 0;
  });
}

const cmds={install,'install-http':installHttp,db,http};
const cmd=cmds[process.argv[2]];
if(!cmd){console.error('kullanım: node tools/local-pg17.cjs '+Object.keys(cmds).join('|'));process.exit(2);}
Promise.resolve().then(()=>{
  if(path.relative(ROOT,DEPS).split(path.sep)[0]!=='..')fail('bağımlılık klasörü repo içinde olamaz: '+DEPS);
  return cmd();
}).then(code=>{process.exitCode=code||0;},e=>{console.error('local-pg17: '+e.message);process.exitCode=1;});
