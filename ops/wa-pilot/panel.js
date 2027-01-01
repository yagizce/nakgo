'use strict';
const $=s=>document.querySelector(s);
const input=$('textarea'),result=$('#result');
function add(parent,tag,text=''){
  const el=document.createElement(tag);
  el.textContent=text;
  parent.append(el);
  return el;
}
const labels=['Mesaj','Aday ilan','İnceleme','Tekrar','Elenen mesaj','Hata'];
async function refresh(){
  try{
    const data=await (await fetch('/counts')).json();
    const age=Date.now()-data.time;
    const active=data.connected&&age>=0&&age<45000;
    $('#status').textContent=(active?'Bağlı':'Güncel bağlantı yok')+(data.current?'':' · Önceki kurallar')+' · Son veri '+new Date(data.time).toLocaleString('tr-TR');
    $('#groups').replaceChildren();
    data.groups.forEach(({values,reasons},i)=>{
      const card=add($('#groups'),'article');
      add(card,'h3',i?'Nakgo':'Ege Yük Operasyon Ağı');
      const grid=add(card,'div');grid.className='grid';
      values.forEach((n,j)=>{
        const cell=add(grid,'div');
        add(cell,'small',labels[j]);
        add(cell,'strong',n);
      });
      for(const [label,n] of reasons)add(card,'p',label+' · '+n);
    });
  }catch{$('#status').textContent='Oturum sayaçları okunamadı';}
}
refresh();
setInterval(refresh,15000);
let request=0;
$('#sample').onclick=()=>{
  request++;
  result.replaceChildren();
  input.value='İzmir → Ankara\nBursa → Konya\nHepsi yarın 13.60 kapalı 20 ton\n05000000001\n05000000002\n===\nAraç bulundu';
};
$('#clear').onclick=()=>{request++;input.value='';result.replaceChildren();};
$('#run').onclick=async()=>{
  const current=++request;
  result.textContent='İnceleniyor…';
  try{
    const response=await fetch('/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:input.value})});
    if(current!==request)return;
    if(!response.ok){result.textContent='1–30 mesaj gir. Her mesaj en fazla 4096 karakter olabilir.';return;}
    const {stats:s,rows,reasons}=await response.json();
    if(current!==request)return;
    result.replaceChildren();
    input.value='';
    add(result,'p',s.messages+' mesaj · '+s.candidates+' aday · '+s.uncertain+' inceleme · '+s.similar+' tekrar · '+s.skipped+' elenen · '+s.errors+' hata');
    for(const [label,n] of Object.entries(reasons))add(result,'small',label+' · '+n);
    for(const r of rows){
      const line=add(result,'div');
      add(line,'b',r.index+'. mesaj · '+r.route);
      add(line,'small',[r.details,r.contacts+' telefon',r.repeated?'Tekrar':r.issues.join(', ')||'Aday ilan'].filter(Boolean).join(' · '));
    }
  }catch{if(current===request)result.textContent='Yerel test sunucusuna ulaşılamadı.';}
};
input.oninput=()=>{request++;result.replaceChildren();};
