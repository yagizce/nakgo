let devSettings={announcement:'',maintenance:false,fuel:null};
function listingFuelPrice(){return devSettings.fuel??calc.fuel;}
function showDevNotice(){
 const main=document.getElementById('main');
 if(!main)return;
 main.querySelector('#dev-app-notice')?.remove();
 if(!['list','post','own'].includes(main.dataset.screen))return;
 const text=[devSettings.maintenance?'Bakım nedeniyle yeni ilan yayını geçici olarak durduruldu.':'',devSettings.announcement].filter(Boolean).join(' · ');
 if(text){
  const notice=document.createElement('p');
  notice.id='dev-app-notice';notice.className='demo-note';notice.setAttribute('role','status');
  notice.textContent=text;main.prepend(notice);
 }
 const button=main.querySelector('#go');
 if(button){
  if(devSettings.maintenance&&!button.disabled){button.disabled=true;button.dataset.paused='1';}
  else if(!devSettings.maintenance&&button.dataset.paused){delete button.dataset.paused;button.disabled=false;}
 }
}
function startDevSettings(api){
 let busy=false;
 async function refresh(){
  if(busy||document.hidden)return;
  busy=true;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
  try{
   const {data:s,error}=await api.rpc('nakgo_app_settings',{}).abortSignal(controller.signal);
   if(error||!s||typeof s.announcement!=='string'||typeof s.maintenance!=='boolean'||(s.fuel!==null&&!(Number.isFinite(s.fuel)&&s.fuel>0&&s.fuel<=9999)))return;
   const before=listingFuelPrice();
   devSettings=s;
   if(before!==listingFuelPrice()&&['list','own'].includes(tab)&&!document.activeElement?.matches('input,textarea,select'))render();
   showDevNotice();
  }finally{clearTimeout(timer);busy=false;}
 }
 const sync=()=>refresh().catch(()=>{});
 sync();window.setInterval(sync,60000);
 document.addEventListener('visibilitychange',sync);
 window.addEventListener('online',sync);
 window.addEventListener('focus',sync);
}
