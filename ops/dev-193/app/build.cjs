const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../..'),out=path.join(__dirname,'site');
const git=(...args)=>cp.execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
assert.equal(git('status','--porcelain','--','index.html','src','tools','icons','sw.js','manifest.webmanifest','vercel.json'),'');
const {build,scriptSrc,styleSrc}=require(path.join(root,'tools/bundle.js'));
let html=build();
assert.equal(html,fs.readFileSync(path.join(root,'index.html'),'utf8').replaceAll('\r\n','\n'));
function once(pattern,value){assert.equal(html.split(pattern).length,2,pattern);html=html.replace(pattern,()=>value);}
const cols=html.match(/const listingColumns='([^']+)'/)[1];
const safe=cols.split(',').filter(k=>!['owner_label','contact_consent'].includes(k));
assert.equal(safe.length,cols.split(',').length-2);
once("const listingColumns='"+cols+"'","const listingColumns='"+safe.join(',')+"'");
// Additional UI safeguard only. RLS and RPC authorization remain server enforced.
function previewFetch(input,init={}){
 const request=new Request(input,init),u=new URL(request.url),method=request.method;
 const read=method==='GET'&&(/^\/rest\/v1\/(profiles|listings|listing_favorites|route_alerts)$/.test(u.pathname)||u.pathname==='/auth/v1/user');
 const sign=method==='POST'&&((u.pathname==='/auth/v1/token'&&['password','refresh_token'].includes(u.searchParams.get('grant_type')))||(u.pathname==='/auth/v1/logout'&&u.searchParams.get('scope')==='local'));
 const rpc=method==='POST'&&/^\/rest\/v1\/rpc\/(nakgo_public_listings|nakgo_app_settings|nakgo_admin_role)$/.test(u.pathname);
 if(u.origin==='https://axkotffqrsddbrazhcwj.supabase.co'&&method==='POST'&&u.pathname==='/rest/v1/rpc/nakgo_listing_close'&&!u.search){
  return request.clone().json().then(data=>{
   if(!data||Object.keys(data).length!==1||!Number.isSafeInteger(data.p_id)||data.p_id<=0||
     !/^Bearer [^ ]+$/i.test(request.headers.get('authorization')||''))throw Error('DEV close request refused');
   return fetch(request,{redirect:'error'});
  });
 }
 if(u.origin!=='https://axkotffqrsddbrazhcwj.supabase.co'||!(read||sign||rpc))return Promise.reject(Error('DEV read only'));
 return fetch(request,{redirect:'error'});
}
once('client = window.supabase.createClient(config.url,config.publishableKey, {auth:{','client = window.supabase.createClient(config.url,config.publishableKey, {global:{fetch:'+previewFetch.toString()+'},auth:{');
once('detectSessionInUrl:true','detectSessionInUrl:false');
once("},async()=>listingResult(await requireClient().from('listings').update(values)", `},async()=>{
            if(values.status==='closed'&&Object.keys(values).length===1){
                const result=await requireClient().rpc('nakgo_listing_close',{p_id:id});
                return listingResult(result,account);
            }
            return listingResult(await requireClient().from('listings').update(values)`);
once(".eq('owner_id',account.id).select(listingColumns).single(),account));", ".eq('owner_id',account.id).select(listingColumns).single(),account);});");
once("function openAuth(kind='signin') {","function openAuth(kind='signin') { if(kind!=='signin')return toast('DEV · Yalnız mevcut hesapla giriş');");
once('</style>',`#account-google,#account-forgot,#account-register,#account-delete,#listing-owner-blocks,.auth-switch-copy,.auth-divider,.auth-methods,[data-auth-open="signup"],[data-auth-open="change"],[data-auth-open="profile"]{display:none!important}
body::after{content:"DEV 193 · İlan kapatma açık";position:fixed;right:3px;top:1px;z-index:99999;pointer-events:none;background:#153b41;color:#fff;font-size:10px;padding:1px 6px}
</style>`);
once('function routeFuel(km) {',fs.readFileSync(path.join(__dirname,'settings.js'),'utf8')+'\nfunction routeFuel(km) {');
once('km > 0 && calc.fuel > 0','km > 0 && listingFuelPrice() > 0');
once('cons:calc.cons, fuel:calc.fuel, toll:0','cons:calc.cons, fuel:listingFuelPrice(), toll:0');
once('esc(calc.fuel) + " ₺/L"','esc(listingFuelPrice()) + " ₺/L"');
once('client.auth.onAuthStateChange((event) => {','startDevSettings(client);client.auth.onAuthStateChange((event) => {');
once('if(storageNotice && m.insertAdjacentHTML)', 'showDevNotice();if(storageNotice && m.insertAdjacentHTML)');
assert.equal(html.split('publishButton.onclick = async () => {').length,3);html=html.replaceAll('publishButton.onclick = async () => {', "publishButton.onclick = async () => { if(devSettings.maintenance)return toast('Bakım sırasında ilan yayımlanamaz.');");
once('function openCalc() {', 'function openCalc() { let customFuel=false;');
once('value="${calc[k]}"', 'value="${k==="fuel"?listingFuelPrice():calc[k]}"');
once('const value=fuelEstimate(calc);','const value=fuelEstimate({...calc,fuel:customFuel?calc.fuel:listingFuelPrice()});');
once('Object.assign(calc,patch);','Object.assign(calc,patch);if(Object.hasOwn(patch,"fuel"))customFuel=true;');
once('i=>i.value=calc[i.dataset.k]', 'i=>i.value=i.dataset.k==="fuel"&&!customFuel?listingFuelPrice():calc[i.dataset.k]');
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
