const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const operations=process.env.NAKGO_PANEL_TOOLS==='dev-193';
const root=path.resolve(__dirname,'../../..'),out=path.join(__dirname,operations?'site-ops':'site');
const git=(...args)=>cp.execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
assert.equal(git('hash-object','src/css/features.css'),'3fb20fb88a13ccd4b4aec847c2638ba73d83cb6f');
assert.equal(git('diff','HEAD','--','src/css',':(exclude)src/css/features.css','tools','src/html','icons','sw.js'),'');
const {build,scriptSrc,styleSrc}=require(path.join(root,'tools/bundle.js'));
let html=build();
assert.equal(html,fs.readFileSync(path.join(root,'index.html'),'utf8').replaceAll('\r\n','\n'));
function once(pattern,value){assert.equal(html.split(pattern).length,2,pattern);html=html.replace(pattern,()=>value);}
require("./source-preview.cjs")(once);
once('href="https://nakgo.vercel.app/"','href="https://nakgo-admin-193-dev.yagizyedek8.workers.dev/"');
once('const APPURL = "https://nakgo.vercel.app/";','const APPURL = "https://nakgo-193-dev.yagizyedek8.workers.dev/";');
once('if(/^admin\\./.test(location.hostname))',"if(location.hostname==='nakgo-admin-193-dev.yagizyedek8.workers.dev')");
assert(!html.includes('nakgo.vercel.app'));
if(operations)require("./ops-adapter.cjs")(once);
const cols=html.match(/const listingColumns='([^']+)'/)[1];
const safe=cols.split(',').filter(k=>!['owner_label','contact_consent'].includes(k));
assert.equal(safe.length,cols.split(',').length-2);
once("const listingColumns='"+cols+"'","const listingColumns='"+safe.join(',')+"'");
// Additional UI safeguard only. RLS and RPC authorization remain server enforced.
function previewFetch(input,init={}){
 const request=new Request(input,init),u=new URL(request.url),method=request.method;
 const read=method==='GET'&&(/^\/rest\/v1\/(profiles|listings|listing_favorites|route_alerts)$/.test(u.pathname)||u.pathname==='/auth/v1/user');
 const sign=method==='POST'&&((u.pathname==='/auth/v1/token'&&['password','refresh_token'].includes(u.searchParams.get('grant_type')))||(u.pathname==='/auth/v1/logout'&&u.searchParams.get('scope')==='local'));
 const rpc=method==='POST'&&/^\/rest\/v1\/rpc\/(nakgo_public_listings|nakgo_admin_role)$/.test(u.pathname);
 if(u.origin==='https://axkotffqrsddbrazhcwj.supabase.co'&&method==='POST'&&/^\/rest\/v1\/rpc\/nakgo_(admin_tools|admin_page|admin_live|admin_statistics|archive_list|admin_reports|admin_report_set|admin_moderate)$/.test(u.pathname)&&!u.search){
  return request.clone().json().then(a=>{
   const n=Object.keys(a||{}).length,offset=Number.isInteger(a?.p_offset)&&a.p_offset>=0&&a.p_offset<=100000&&a.p_offset%20===0;
   const search=typeof a?.p_search==='string'&&a.p_search.length<=60;
   const decision=typeof a?.p_reason==='string'&&a.p_reason.trim().length>=3&&a.p_reason.length<=500&&Number.isSafeInteger(a.p_revision)&&a.p_revision>=0&&
     /^Bearer [^ ]+$/i.test(request.headers.get('authorization')||'')&&request.headers.get('content-type')?.split(';')[0]==='application/json';
   const allowed=a&&typeof a==='object'&&!Array.isArray(a)&&(
    u.pathname.endsWith('/nakgo_admin_tools')&&n===2&&/^Bearer [^ ]+$/i.test(request.headers.get('authorization')||'')&&
     request.headers.get('content-type')?.split(';')[0]==='application/json'&&
     ['overview','users','history','limit','listing','edit','privacy','resolve','metrics','settings','save','sources'].includes(a.p_op)&&
     a.p_data&&typeof a.p_data==='object'&&!Array.isArray(a.p_data)&&JSON.stringify(a.p_data).length<=3000&&
     (!['limit','edit','save','resolve'].includes(a.p_op)||typeof a.p_data.reason==='string'&&a.p_data.reason.trim().length>=3)||
    u.pathname.endsWith('/nakgo_admin_live')&&n===1&&['','load','truck'].includes(a.p_kind)||
    u.pathname.endsWith('/nakgo_admin_statistics')&&n===2&&[a.p_from,a.p_to].every(v=>typeof v==='string'&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v))||
    u.pathname.endsWith('/nakgo_admin_page')&&n===3&&offset&&search&&(
      ['overview','health'].includes(a.p_section)&&a.p_offset===0&&!a.p_search||
      ['users','listings'].includes(a.p_section)||a.p_section==='security'&&['','contact_limit_hour','contact_limit_day'].includes(a.p_search)||
      ['moderation','audit'].includes(a.p_section)&&!a.p_search)||
    decision&&u.pathname.endsWith('/nakgo_admin_report_set')&&n===4&&Number.isSafeInteger(a.p_id)&&a.p_id>0&&['open','reviewing','resolved','rejected'].includes(a.p_status)||
    decision&&u.pathname.endsWith('/nakgo_admin_moderate')&&n===5&&typeof a.p_target==='string'&&(
     a.p_kind==='user'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(a.p_target)&&['suspend','resume'].includes(a.p_action)||
     a.p_kind==='listing'&&/^[1-9][0-9]*$/.test(a.p_target)&&Number.isSafeInteger(Number(a.p_target))&&['remove','restore'].includes(a.p_action))||
    u.pathname.endsWith('/nakgo_admin_reports')&&n===2&&offset&&['','open','reviewing','resolved','rejected'].includes(a.p_status)||
    u.pathname.endsWith('/nakgo_archive_list')&&n===2&&search&&(a.p_before===null||Number.isSafeInteger(a.p_before)&&a.p_before>0));
   if(!allowed)throw Error('DEV read only');
   return fetch(request,{redirect:'error'});
  });
 }
 if(u.origin!=='https://axkotffqrsddbrazhcwj.supabase.co'||!(read||sign||rpc))return Promise.reject(Error('DEV read only'));
 return fetch(request,{redirect:'error'});
}
const adapter=operations?previewFetch.toString():previewFetch.toString().replace('admin_tools|','');
once('client = window.supabase.createClient(config.url,config.publishableKey, {auth:{','client = window.supabase.createClient(config.url,config.publishableKey, {global:{fetch:'+adapter+'},auth:{');
once('detectSessionInUrl:true','detectSessionInUrl:false');
once('if (!configOK(config)) return endBoot();',
 "if (!configOK(config) || config.surface!=='admin' || config.url!=='https://axkotffqrsddbrazhcwj.supabase.co' || location.origin!=='https://nakgo-admin-193-dev.yagizyedek8.workers.dev') return endBoot();");
once(html.match(/const ADMIN_HOST = [^;]+;/)[0],"const ADMIN_HOST = location.hostname==='nakgo-admin-193-dev.yagizyedek8.workers.dev';");
once('</style>', '#admin-signin,.adm-login-or{display:none!important}</style>');
once("function openAuth(kind='signin') {","function openAuth(kind='signin') { if(kind!=='signin')return toast('DEV · Yalnız mevcut hesapla giriş');");
once('</style>',`#account-google,#account-forgot,#account-register,#account-delete,#listing-owner-blocks,.auth-switch-copy,.auth-divider,.auth-methods,[data-auth-open="signup"],[data-auth-open="change"],[data-auth-open="profile"]{display:none!important}
body::after{content:"DEV 193 · Yönetim";position:fixed;right:3px;top:1px;z-index:99999;pointer-events:none;background:#153b41;color:#fff;font-size:10px;padding:1px 6px}
</style>`);
html=html.replaceAll('\r\n','\n');
const rules=JSON.parse(fs.readFileSync(path.join(root,'vercel.json'),'utf8')).headers;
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
files.set('icons/whatsapp-source.svg',fs.readFileSync(path.join(root,'icons/whatsapp-source.svg')));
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
