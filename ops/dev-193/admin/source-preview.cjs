module.exports=once=>{
 once("num(L.calls),'bugün · numarayı açanlar'","'—','DEV ölçümü yok'");
 once("num(L.whatsapp),clickDiff===null?'bugün':'Toplam tıklama dün bu saate göre '+changeText(clickDiff)","'—','DEV ölçümü yok'");
 once("'+num(clicks)+' tıklama","Tıklama ölçümü yok");
 once("+' boş araç, '+v[2]+' tıklama'","+' boş araç'");
 once("Günlük sayılar kalıcı tutulur; ilanlar temizlense de silinmez.","DEV · Mevcut kayıtlar üzerinden hesaplanır.");
 once("Ortalama yayında kalma","Ortalama ilan süresi");
 once("İlanın açılışından süresinin dolmasına, sahibinin kapatmasına ya da kaldırılmasına kadar geçen süre. Kişisel bilgileri temizlenen ilanlar da hesaba katılır.","Yayın ve bitiş zamanları arasındaki süre. Temizlenmiş ilanlar hariç.");

 // DEV v0 exposes only a subset of the original panel. Only individual report, listing and user moderation.
 once("const valid=()=>generation===adminPanelGeneration","const valid=()=>nakgoAdminAccess.isAdmin()&&generation===adminPanelGeneration");
 once("const reset=()=>{offset=0;selected=0;panel=null;checked=new Map();};","let before=[null];const reset=()=>{before=[null];offset=0;selected=0;panel=null;checked=new Map();};");
 once("async function adminPage(section,offset=0,search='',filter='',query=null){",`async function adminPage(section,offset=0,search='',filter='',query=null){
 if(section==='archive')return messageResult(requireClient().rpc('nakgo_archive_list',{p_search:search,p_before:beforeArg(query)}),listingAccount());
 if(section==='stats')return messageResult(requireClient().rpc('nakgo_admin_statistics',{p_from:query.from,p_to:query.to}),listingAccount());
 if(section==='history')throw Error('DEV read only');
 `.replace('beforeArg(query)','query.before'));
 once("async function load(){\n        const ticket=++request;",`async function load(){
 body.querySelectorAll('[data-admin-action],[data-admin-do],[data-admin-open],#admin-confirm').forEach(e=>{e.inert=true;});
 const ticket=++request;`);
 once("function confirmReport(row,status){", "function confirmReport(row,status){if(section!=='reports'||!rows.includes(row))return;");
 once("const ticket=++request;\n        if(section==='live'){",`const ticket=++request;
 if(!['overview','users','listings','archive','moderation','security','reports','health','stats','live'].includes(section)){
 frame('<section class="adm-card"><div class="adm-card-head"><h2>'+titles[section]+'</h2></div><p class="adm-empty">Bu bölümün verileri mevcut DEV sürümünde alınamıyor.</p></section>',true);return;
 }
 if(section==='live'){`);
 once("const listSection=section==='overview'?",`{
 if(section==='stats'){
  const result=await nakgoAuth.adminPage('stats',0,'','',statsQuery());
  if(!valid()||ticket!==request)return;
  if(!Array.isArray(result?.days))throw Error('Invalid statistics');
  rows=result.days;stats=overview;insights=result;more=false;panel=null;render();return;
 }
 let status=null;
 if(section==='health'||section==='overview'){
  try{status=await nakgoAuth.adminPage('health');}catch(e){if(section==='health')throw e;}
  if(!valid()||ticket!==request)return;
 }
 const data=section==='health'?[]:section==='reports'?await nakgoAuth.adminReports(filter,offset):await nakgoAuth.adminPage(section==='overview'?'listings':section,offset,section==='security'?filter:search,'',section==='archive'?{before:before[offset/20]}:null);
 if(!valid()||ticket!==request)return;
 if(!Array.isArray(data))throw Error('Invalid list');
 stats=overview;health=status;rows=data.slice(0,20);more=data.length>20;
 if(section==='archive'&&more)before[offset/20+1]=rows[19].id;
 if(selected>=rows.length)selected=0;
 history.clear();panel=null;render();return;
 }
 const listSection=section==='overview'?`);
 once("const removed=Number(s.listings_removed)||0,dayChange=",`if(section!=='overview')return '';
 return '<section class="adm-kpis" aria-label="Özet">'+tile('İlan',num(s.listings),'Sunucu özeti','brand')+tile('Bugün eklenen',num(s.listings_today),'Bugün','ok')+tile('Kullanıcı',num(s.users),'Toplam','accent')+tile('Kaldırılan / askıda',num(s.listings_removed),num(s.accounts_suspended)+' hesap askıda','bad')+'</section>';
 const removed=Number(s.listings_removed)||0,dayChange=`);
 once("if(!h)items.push(item('warn',",`if(s.documents)items.push(item('warn',num(s.documents)+' belge inceleme bekliyor'));
 if(!h)items.push(item('warn',`);
 once("const countText=section==='overview'?","const countText=rows.length+(more?'+':'')+' kayıt gösteriliyor';const unusedCount=section==='overview'?");
 once("const bulk=section==='listings'","const bulk=false&&section==='listings'");
 once("const box=section==='listings'","const box=false&&section==='listings'");
 once("const searchForm=section==='users'","const searchForm=['users','listings'].includes(section)");
 once("Ada göre ara</label>","Ara</label>");
 once("searchForm+userNote+chips()+bulk","searchForm+userNote+(['security','reports'].includes(section)?chips():'')+bulk");
 once("frame(kpis()+(section==='overview'?attentionCard():'')+(section==='archive'?retentionCard():'')+","frame(kpis()+(section==='overview'?attentionCard():'')+");
 once("day(row.purge_at))+'</span><span class=\"c-act\">","day(row.archive_until))+'</span><span class=\"c-act\">");
 once("'Temizlendi','Silinecek'","'Yayın bitişi','Arşiv sonu'");
 once("day(row.redacted_at)+'</span>","day(row.expires_at)+'</span>");
 once("loadHistory(String(row.id));",`return back+'<div class="adm-d-head"><h3>İlan #'+esc(String(row.id))+sourceLogo(row)+'</h3></div>'+grid([['Çıkış',esc(row.from_city)],['Varış',esc(row.to_city)],['Tür',row.kind==='load'?'Yük':'Boş araç'],['Kaynak',row.source==='whatsapp'?'WhatsApp':row.source==='manual'?'Uygulama':'—'],['Yayın',date(row.published_at)],['Yayın bitişi',date(row.expires_at)],['Arşiv sonu',date(row.archive_until)],['İnceleme',esc(row.review_status||'—')]]);`);
 once("function confirmAction(row,forced){",`function confirmAction(row,forced){
 if(!rows.includes(row))return;
 if(section==='reports'?!['open','reviewing','resolved','rejected'].includes(forced):forced||!['listings','users','overview'].includes(section)||row?.protected||row?.is_self)return;`);
 once('Yönetici hesabı. Engellemek veya silmek için önce yöneticiliği al.', 'Yönetici hesabı korumalıdır.');
 once('Kayıt 1 yıl bekletilir.', 'Kayıt silinmez.');
 once('Sahibi tarihini kontrol ederek yeniden yayımlayabilir.', 'Bu işlem ilanı yeniden yayımlamaz.');
 once("const id=String(row.id);loadHistory(id);","const id=String(row.id);");
 once("$('#admin-refresh').onclick=load;",`body.querySelectorAll('#admin-bulk,[data-admin-owner],[data-admin-live-open]').forEach(e=>e.remove());
 body.querySelectorAll('[data-admin-do]').forEach(e=>{if(section!=='reports'||!['open','reviewing','resolved','rejected'].includes(e.dataset.adminDo))e.remove();});
 if(!['users','listings','overview'].includes(section))body.querySelectorAll('[data-admin-action]').forEach(e=>e.remove());
 $('#admin-refresh').onclick=load;`);
};
