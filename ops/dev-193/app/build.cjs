const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../..'),out=path.join(__dirname,'site');
const git=(...args)=>cp.execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
assert.equal(git('status','--porcelain','--','index.html','src','tools','icons','sw.js','manifest.webmanifest','vercel.json'),'');
const {build,scriptSrc,styleSrc}=require(path.join(root,'tools/bundle.js'));
let html=build();
assert.equal(html,fs.readFileSync(path.join(root,'index.html'),'utf8').replaceAll('\r\n','\n'));
function once(pattern,value){assert.equal(html.split(pattern).length,2,pattern);html=html.replace(pattern,()=>value);}
// Exclude the panel and its client calls from this public DEV artifact.
once(fs.readFileSync(path.join(root,'src/js/screens/admin.js'),'utf8').replaceAll('\r\n','\n').trim(),'');
once(html.match(/<script id="admin-boot">.*?<\/script>/)[0],'');
once(html.match(/const ADMIN_HOST = [^;]+;/)[0],'const ADMIN_HOST = false;');
once('if (ADMIN_HOST) { m.dataset.screen = "admin"; return renderAdminHost(m); }','');
once('nakgoAdminAccess.reset();','');
for(const [start,end] of [
 ['const messageResult=async(', '// Hesap silme:'],
 ['async function adminModerate(', '// Şikâyet:'],
 ['async function adminReports(', '// Şu an bilinen API sürümü']
]){
 const from=html.indexOf(start),to=html.indexOf(end,from);
 assert(from>=0&&to>from);
 once(html.slice(from,to),'');
}
once('adminRole,adminModerate,adminPage,adminLive,','');
once(',adminReports,adminReportSet','');
html=html.replaceAll('https://nakgo.vercel.app/','https://nakgo-193-dev.yagizyedek8.workers.dev/');
assert(!/nakgo\.vercel\.app|renderAdminHost|nakgoAdminAccess|nakgo_admin_|admin-login-form/.test(html));
const cols=html.match(/const listingColumns='([^']+)'/)[1];
const safe=cols.split(',').filter(k=>!['owner_label','contact_consent'].includes(k));
assert.equal(safe.length,cols.split(',').length-2);
once("const listingColumns='"+cols+"'","const listingColumns='"+safe.join(',')+"'");
// Additional UI safeguard only. RLS and RPC authorization remain server enforced.
function previewFetch(input,init={}){
 const request=new Request(input,init),u=new URL(request.url),method=request.method;
 const read=method==='GET'&&(/^\/rest\/v1\/(profiles|listings|listing_favorites|route_alerts)$/.test(u.pathname)||u.pathname==='/auth/v1/user');
 const sign=method==='POST'&&((u.pathname==='/auth/v1/token'&&['password','refresh_token'].includes(u.searchParams.get('grant_type')))||(u.pathname==='/auth/v1/logout'&&u.searchParams.get('scope')==='local'));
 const rpc=method==='POST'&&/^\/rest\/v1\/rpc\/(nakgo_public_listings|nakgo_app_settings)$/.test(u.pathname);
 if(u.origin==='https://axkotffqrsddbrazhcwj.supabase.co'&&method==='POST'&&
    ['/rest/v1/rpc/nakgo_listing_set_active','/rest/v1/rpc/nakgo_my_listings'].includes(u.pathname)&&!u.search){
  return request.clone().json().then(data=>{
   const positive=value=>Number.isSafeInteger(value)&&value>0;
   const valid=data&&typeof data==='object'&&!Array.isArray(data)&&(
    u.pathname.endsWith('/nakgo_my_listings')
     ? Object.keys(data).length===1&&(data.p_before===null||positive(data.p_before))
     : Object.keys(data).length===2&&positive(data.p_id)&&typeof data.p_active==='boolean');
   if(!valid||!/^Bearer [^ ]+$/i.test(request.headers.get('authorization')||''))throw Error('DEV owner listing request refused');
   return fetch(request,{redirect:'error'});
  });
 }
 if(u.origin!=='https://axkotffqrsddbrazhcwj.supabase.co'||!(read||sign||rpc))return Promise.reject(Error('DEV read only'));
 return fetch(request,{redirect:'error'});
}
once('client = window.supabase.createClient(config.url,config.publishableKey, {auth:{','client = window.supabase.createClient(config.url,config.publishableKey, {global:{fetch:'+previewFetch.toString()+'},auth:{');
once('detectSessionInUrl:true','detectSessionInUrl:false');
once('if (!configOK(config)) return endBoot();',
 "if (!configOK(config) || config.surface!=='app' || config.url!=='https://axkotffqrsddbrazhcwj.supabase.co' || location.origin!=='https://nakgo-193-dev.yagizyedek8.workers.dev') return endBoot();");
once("function openAuth(kind='signin') {","function openAuth(kind='signin') { if(kind!=='signin')return toast('DEV · Yalnız mevcut hesapla giriş');");
once('</style>',`#account-google,#account-forgot,#account-register,#account-delete,#listing-owner-blocks,.auth-switch-copy,.auth-divider,.auth-methods,[data-auth-open="signup"],[data-auth-open="change"],[data-auth-open="profile"]{display:none!important}
body::after{content:"DEV 193 · İlan durumu";position:fixed;right:3px;top:1px;z-index:99999;pointer-events:none;background:#153b41;color:#fff;font-size:10px;padding:1px 6px}
</style>`);
html=html.replaceAll('\r\n','\n');
const rules=JSON.parse(git('show','HEAD:vercel.json')).headers;
const lines=[];
for(const rule of rules){
 lines.push(rule.source==='/(.*)'?'/*':rule.source);
 for(let {key,value} of rule.headers){
  if(key==='Content-Security-Policy'){
   value=value.replace(/script-src [^;]+/,()=>scriptSrc(html)).replace(/style-src [^;]+/,()=>styleSrc(html)).replace('https://*.supabase.co wss://*.supabase.co','https://axkotffqrsddbrazhcwj.supabase.co');
   assert(!value.includes('*.supabase.co')&&!value.includes('unsafe-inline')&&value.includes('axkotffqrsddbrazhcwj'));
  }
  lines.push('  '+key+': '+value);
 }
}
const files=new Map([['index.html',html],['_headers',lines.join('\n')+'\n']]);
for(const name of git('ls-files','icons','sw.js','manifest.webmanifest').split('\n')){
 assert(/^(icons\/[\w.\/-]+\.(png|webp|svg)|sw\.js|manifest\.webmanifest)$/.test(name)&&!name.includes('..'));
 files.set(name,fs.readFileSync(path.join(root,name)));
}
fs.mkdirSync(out,{recursive:true});
assert(!fs.lstatSync(out).isSymbolicLink());
for(const entry of fs.readdirSync(out,{recursive:true,withFileTypes:true})){
 const rel=path.relative(out,path.join(entry.parentPath,entry.name)).replaceAll('\\','/');
 assert(!entry.isSymbolicLink()&&(entry.isDirectory()?['icons','icons/onboarding'].includes(rel):files.has(rel)));
}
for(const [name,data] of files){
 const target=path.join(out,name);
 fs.mkdirSync(path.dirname(target),{recursive:true});
 fs.writeFileSync(target,data);
}
console.log('DEV 193',files.size,'files',safe.length,'listing columns');
module.exports={previewFetch,safe};
