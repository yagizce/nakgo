    // DEV v0 • panel tools, same navigation, forms and session boundary.
    const toolSections={operations:'İşletim',privacy:'KVKK'};
    Object.assign(titles,toolSections);
    let toolData=null,focusRecord=null;
    const toolsRPC=(op,data={})=>nakgoAuth.adminPage('tools',0,'','',{p_op:op,p_data:data});
    const toolBtn=(action,title)=>'<button type="button" class="adm-btn" data-tool="'+action+'">'+title+'</button>';
    const toolCard=(title,content)=>'<section class="adm-card"><div class="adm-card-head"><h2>'+esc(title)+'</h2></div>'+content+'</section>';
    const toolNote=s=>'<p class="adm-note">'+esc(String(s))+'</p>';
    const toolList=(list,fn)=>list.length?list.map(x=>toolNote(fn(x))).join(''):toolNote('Kayıt yok.');
    const opNames={limit_1:'1 gün engel',limit_7:'7 gün engel',limit_30:'30 gün engel',limit_permanent:'Süresiz engel',limit_0:'Süreli engel kaldırıldı',save:'Panel ayarları',edit:'İlan düzenlendi',suspend:'Askıya alındı',resume:'Askı kaldırıldı'};
    function toolsView(){
        const x=toolData;
        if(!x)return;
        const opt=(key,label,list,val)=>'<label>'+label+'<select name="'+key+'">'+list.map(v=>'<option value="'+esc(v[0])+'" '+(String(val)===v[0]?'selected':'')+'>'+esc(v[1])+'</option>').join('')+'</select></label>';
        const input=(key,label,value)=>'<label>'+label+'<input type="number" name="'+key+'" min="0.01" step="0.01" value="'+esc(String(value??''))+'"></label>';
        const form=(op,fields,label)=>'<form class="adm-form" data-admin-form="'+op+'"><div class="adm-fgrid">'+fields+'</div><label>Gerekçe veya işlem referansı<textarea name="reason" required minlength="'+(op==='resolve'?10:3)+'" maxlength="300"></textarea></label><button class="adm-btn primary">'+label+'</button><p role="alert"></p></form>';
        let html='';
        if(section==='operations'){
            const mb=x.bytes/1048576;
            html=toolCard('WhatsApp · son 30 gün',toolNote('Gelen mesaj '+num(x.sources)+' · Yayınlanan ilan '+num(x.published)+' · Reddedilen '+num(x.rejected)+' · Tekrarlanan içerik '+num(x.duplicates))+toolNote('Grup performansı için kaynak grup kimliği bekleniyor.'))+
            toolCard('Şüpheli tekrarlar',toolNote('Aynı numara, güzergâh, tür ve araç. Otomatik ceza uygulanmaz.')+toolList(x.flags,f=>f.from_city+' → '+f.to_city+' · '+f.vehicle+' · #'+f.ids.join(', #')))+
            toolCard('Yoğun güzergâhlar · son 30 gün',toolList(x.routes,r=>r.from_city+' → '+r.to_city+' · '+r.total+' ilan · '+r.loads+' yük'))+
            toolCard('Kaynak kullanımı',toolNote('Supabase veritabanı · '+num(mb.toFixed(1))+' MiB · '+(mb>=450?'Kritik':mb>=400?'Yüksek':mb>=350?'Uyarı':'350 MiB altında'))+
            '<a class="adm-link" href="https://dash.cloudflare.com/830c75912ca110ba6550788bfebf26ed/workers/services/view/nakgo-193-dev/production/metrics" target="_blank" rel="noopener noreferrer">Cloudflare DEV · CPU ve istekler ↗</a>')+
            toolCard('Uygulama ayarları',toolNote('Duyuru herkese görünür. Bakım yalnız yeni ilan yayınını durdurur. Fiyat boşsa kişisel ayar kullanılır.')+toolBtn('settings','Duyuru, bakım ve mazot'))+
            toolCard('Son panel işlemleri',toolList(x.log,r=>date(r.at)+' · '+(opNames[r.operation]||r.operation)+(r.operation==='edit'?' #'+r.target:'')));
        }else if(section==='privacy'){
            html=toolCard('KVKK başvuruları',x.length?x.map((r,i)=>'<div class="adm-card-head"><span>#'+esc(String(r.id))+' · '+esc(r.kind==='deletion'?'Silme':r.kind)+' · '+esc(r.status==='open'?'Açık':'İncelemede')+' · Son gün '+day(r.due_at)+'</span>'+toolBtn('case-'+i,'İncele')+'</div>').join(''):toolNote('Açık başvuru yok.'));
        }else{
            html=toolBtn('return','‹ Geri');
            if(section==='settings')html+=toolCard('DEV uygulama ayarları',form('save',input('fuel','Mazot (₺/L)',x.fuel)+opt('maintenance','Yeni ilan girişi',[['false','Açık'],['true','Bakım']],x.maintenance)+'<label class="f-wide">Duyuru<textarea maxlength="500" name="announcement">'+esc(x.announcement)+'</textarea></label>','DEV uygulamasına uygula'));
            if(section==='listing'){
                const opts=a=>a.map(v=>[v,v]);
                html+=toolCard('İlan #'+focusRecord.id,form('edit',opt('from_city','Çıkış',opts(cities),x.from_city)+opt('to_city','Varış',opts(cities),x.to_city)+opt('vehicle','Araç',opts(vehicles),x.vehicle)+input('amount',x.kind==='truck'?'Kapasite (ton)':'Tonaj',x.amount),'Düzeltmeyi kaydet'));
            }
            if(section==='history'){
                html+=toolCard('Hesap geçmişi · '+focusRecord.display_name,toolNote(x.suspended?'Faaliyetleri askıda':x.until_at==='infinity'?'Süresiz faaliyet engeli':x.until_at?'Faaliyet engeli · '+date(x.until_at):'Etkin')+
                (focusRecord.protected||focusRecord.is_self||x.suspended?'':form('limit',opt('days','Faaliyet engeli',[['','Seç'],['1','1 gün'],['7','7 gün'],['30','30 gün'],['permanent','Süresiz'],...(x.until_at?[['0','Engeli kaldır']]:[])],''),'Uygula')))+
                toolCard('Erişilebilir son ilanlar',toolList(x.listings,r=>'#'+r.id+' · '+r.from_city+' → '+r.to_city+' · '+r.status))+
                toolCard('Hakkındaki şikâyetler',toolList(x.reports,r=>'#'+r.id+' · '+r.reason+' · '+r.status))+
                toolCard('Yaptırımlar',toolList(x.actions,r=>date(r.created_at)+' · '+(opNames[r.action]||r.action)));
            }
            if(section==='case')html+=toolCard('Başvuru #'+x.id,toolNote('Bu ekran hesap silmez.')+form('resolve',opt('status','Karar',[['reviewing','İncelemede'],['rejected','Reddet'],...(x.kind==='deletion'?[]:[['completed','Tamamlandı']])],''),'Kararı kaydet'));
        }
        frame(html,true);
    }
    function bindTools(){
        const here=section,ticket=request;
        const current=()=>valid()&&here===section&&ticket===request;
        body.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{
            if(!current())return;
            const key=b.dataset.tool;
            if(key==='return'){section=({case:'privacy',listing:'listings',history:'users',settings:'operations'})[section]||'overview';reset();load();return;}
            if(key.startsWith('case-')){focusRecord=toolData[Number(key.slice(5))];section='case';}
            else{focusRecord=rows[selected];section=key;}
            load();
        });
        const f=body.querySelector('[data-admin-form]');
        if(!f)return;
        f.onsubmit=async e=>{
            e.preventDefault();
            const submit=f.querySelector('button'),alert=f.querySelector('[role=alert]');
            if(!current()||submit.disabled)return;
            const op=f.dataset.adminForm,data=Object.fromEntries(new FormData(f));
            if(op==='limit'&&!data.days){alert.textContent='Süre seç.';return;}
            if(op==='save')data.maintenance=data.maintenance==='true';
            else data.id=String(focusRecord.id);
            if(op==='resolve')data.revision=toolData.revision;
            else data.version=toolData.version;
            if(!window.confirm(op==='save'?'Duyuru herkese görünür. '+(data.maintenance?'Yeni ilan yayını duracak.':'Bakım kapalı olacak.')+' DEV uygulamasına uygula?':submit.textContent+'?'))return;
            submit.disabled=true;
            try{
                await toolsRPC(op,data);
                if(!current())return;
                toast('Kaydedildi');
                if(op==='resolve')section='privacy';
                load();
            }catch{if(current()){alert.textContent='Kaydedilemedi. Yetkini ve alanları kontrol edip yenile.';submit.disabled=false;}}
        };
    }
    async function loadTools(ticket){
        const key=section;
        toolData=null;
        frame('<p role="status">Yükleniyor…</p>',true);
        try{
            const value=key==='case'?focusRecord:await toolsRPC(key==='operations'?'metrics':key,['listing','history'].includes(key)?{id:String(focusRecord.id)}:{});
            if(!valid()||request!==ticket||key!==section)return;
            toolData=value;toolsView();
        }catch{
            if(valid()&&request===ticket&&key===section)frame(toolBtn('return','‹ Geri')+toolNote('Kayıt alınamadı. Yetkini kontrol et.'),true);
        }
    }
