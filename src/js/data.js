/**
 * Veri kuralları
 * Tarih, mesafe ve kayıt doğrulama; metinler ham saklanır, çizim sınırında kaçışlanır.
 */
const isRecord = v => !!v && typeof v === "object" && !Array.isArray(v);
// Turkish mobile and geographic numbers; no letters, extensions or foreign prefixes.
function normalizeListingPhone(value) {
    if(typeof value!=='string'||!/^[+0-9 ()\- .]+$/.test(value)||value.length>32)return '';
    let digits=value.replace(/\D/g,'');
    if(digits.startsWith('0090'))digits=digits.slice(4);
    else if(digits.length===12&&digits.startsWith('90'))digits=digits.slice(2);
    else if(digits.length===11&&digits.startsWith('0'))digits=digits.slice(1);
    return /^[235][0-9]{9}$/.test(digits)&&!/^([0-9])\1{9}$/.test(digits)?'+90'+digits:'';
}
const localDay = (value = Date.now()) => {
    const d = new Date(value);
    return Number.isFinite(d.getTime()) ? [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-") : "";
};
const validDay = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && localDay(d+"T12:00:00") === d;
const validPostTime = value => typeof value==='string' && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value);
function parsePostDate(value) {
    if(typeof value!=='string')return {date:'',time:''};
    const text=value.trim();
    if(validDay(text))return {date:text,time:''};
    const match=/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/.exec(text);
    if(!match)return {date:'',time:''};
    const date=match[3]+'-'+match[2].padStart(2,'0')+'-'+match[1].padStart(2,'0');
    const time=match[4]===undefined?'':match[4].padStart(2,'0')+':'+match[5];
    return validDay(date)&&(!time||validPostTime(time))?{date,time}:{date:'',time:''};
}
const loadingTextOK = value => typeof value==='string' && value.trim().length>0 && value.length<=32;
const postDateText = (date=localDay(),time='') => date.split('-').reverse().join('.')+(validPostTime(time)?' '+time:'');
function dateFields(value, now = Date.now()) {
    if (validDay(value)) return {date:value, dateEnd:""};
    const d = new Date(now); d.setHours(12,0,0,0);
    if (value === "Yarın") d.setDate(d.getDate()+1);
    const days = ["Pazar","Pazartesi","Salı","Çarşamba","Perşembe","Cuma","Cumartesi"];
    if (days.includes(value)) d.setDate(d.getDate()+(days.indexOf(value)-d.getDay()+7)%7);
    const date = localDay(d);
    if (value === "Bu hafta") { d.setDate(d.getDate()+(7-d.getDay())%7); return {date,dateEnd:localDay(d)}; }
    return {date,dateEnd:""};
}
function dateOnlyLabel(x, now = Date.now()) {
    if (typeof x === 'object' && typeof x.dateText === 'string') return x.dateText;
    const d = typeof x === "string" ? x : x.date;
    if (!validDay(d)) return String(d || "Belirtilmedi");
    const end = typeof x === "object" && validDay(x.dateEnd) ? x.dateEnd : "";
    const format = v => new Date(v+"T12:00:00").toLocaleDateString("tr-TR",{day:"numeric",month:"short",year:"numeric"});
    if (end && end !== d) return format(d)+" – "+format(end);
    if (d === localDay(now)) return "Bugün";
    if (d === dateFields("Yarın",now).date) return "Yarın";
    return format(d);
}
const dateLabel = (x,now=Date.now()) => dateOnlyLabel(x,now)+(validPostTime(x?.time)?' · '+x.time:'');
const dateBucket = x => {
    const d = typeof x === "string" ? x : x.date;
    if (d === "Bugün" || d === "Yarın") return d;
    if (validDay(d)) {
        const end = typeof x === "object" && validDay(x.dateEnd) ? x.dateEnd : d, today=localDay();
        if (d <= today && end >= today) return "Bugün";
        if (d === dateFields("Yarın").date) return "Yarın";
    }
    return "İleri tarih";
};
const positiveAmount = value => Number.isFinite(+value) && +value > 0 && +value <= Number.MAX_SAFE_INTEGER;
// B10: API v1 tonajı en fazla 3 ondalıkla kabul eder (sunucu da denetler; bu kontrol onun yerine geçmez). Girilen metin ve
// gönderilecek sayı birlikte denetlenir; yuvarlama yapılmaz. Boş, sıfır ve geçersiz metin burada değil positiveAmount'ta.
const tonDecimalsOK = raw => {
    const text = String(raw ?? "").trim().replace(",", "."), n = Number(text);
    if (!text || !Number.isFinite(n)) return true;
    const decimals = s => (/\.(\d+)$/.exec(s) || ["", ""])[1].length;
    return !/e/i.test(String(n)) && decimals(text) <= 3 && decimals(String(n)) <= 3;
};
const TON_DECIMALS_TEXT = "Tonaj en fazla 3 ondalık basamak içerebilir. Örnek: 18,250 ton.";
// Yalnız v1 modunda; v0 modunda giriş davranışı değişmez.
const v1TonError = raw => typeof nakgoAuth !== "undefined" && nakgoAuth.apiMode() === "v1" && !tonDecimalsOK(raw) ? TON_DECIMALS_TEXT : "";
const postDateOK = value => ["Bugün", "Yarın", "Bu hafta"].includes(value) || validDay(value);
const ITEM_UNITS = ["ton", "kg", "palet", "koli", "adet", "m³"];
function postError(x, isTruck = false, step = 2) {
    if (!cities.includes(x.from) || !cities.includes(x.to)) return "Çıkış ve varış şehrini seç";
    if (x.from === x.to) return "Çıkış ve varış şehri farklı olmalı";
    if (step < 1) return "";
    if (isTruck ? !positiveAmount(x.cap) : x.ton != null && !positiveAmount(x.ton)) return "Geçerli, sıfırdan büyük bir tonaj gir";
    if (!isTruck && !String(x.cargo || "").trim()) return "Yük cinsini gir";
    if (!vehicles.includes(x.veh) || !bodies.includes(x.body)) return "Araç ve kasa tipini seç";
    if (step < 2) return "";
    if (!isTruck && 'dateText' in x) {
        if (!loadingTextOK(x.dateText)) return 'Yükleme tarihini yaz';
    } else if (!postDateOK(x.date) || dateFields(x.date).date < localDay()) return isTruck ? 'Güncel bir müsaitlik tarihi seç' : 'Güncel bir yükleme tarihi seç';
    if (Array.isArray(x.items) && x.items.some(i => !positiveAmount(i.q) || !ITEM_UNITS.includes(i.u))) return "Yük kalemlerine geçerli, sıfırdan büyük miktar ve birim gir";
    if ('contactConsent' in x) {
        if (!normalizeListingPhone(x.phone)) return "Geçerli bir Türkiye telefon numarası gir";
        if (x.contactConsent !== true) return "Telefon numaranın ilanda paylaşılmasına izin vermelisin";
    }
    return "";
}
function fuelEstimate(values) {
    if (["km","cons","fuel","toll","other"].some(k => !Number.isFinite(values[k]) || values[k] < 0 || values[k] > Number.MAX_SAFE_INTEGER)) return null;
    const distance=values.km*(values.back?2:1), litres=distance*values.cons/100, fuel=litres*values.fuel, extras=values.toll+values.other, total=fuel+extras;
    return [distance,litres,fuel,extras,total].every(v=>Number.isFinite(v)&&v<=Number.MAX_SAFE_INTEGER) ? {distance,litres,fuel,extras,total} : null;
}
const listingDistance = x => Number.isFinite(+x.km) && +x.km > 0 ? +x.km : dist(x.from,x.to) || 0;
let appSettings={announcement:'',maintenance:false,fuel:null};
function calculatorPrice(){return calc.own && calc.fuel > 0 ? calc.fuel : (appSettings.fuel ?? calc.fuel);}
function showAppSettingsNotice(){
 const main=document.getElementById('main');
 if(!main)return;
 main.querySelector('#app-settings-notice')?.remove();
 if(!['list','post','own'].includes(main.dataset.screen))return;
 const text=[appSettings.maintenance?'Bakım nedeniyle yeni ilan yayını geçici olarak durduruldu.':'',appSettings.announcement].filter(Boolean).join(' · ');
 if(text){
  const notice=document.createElement('p');
  notice.id='app-settings-notice';notice.className='demo-note';notice.setAttribute('role','status');
  notice.textContent=text;main.prepend(notice);
 }
 const button=main.querySelector('#go');
 if(button){
  if(appSettings.maintenance&&!button.disabled){button.disabled=true;button.dataset.paused='1';}
  else if(!appSettings.maintenance&&button.dataset.paused){delete button.dataset.paused;button.disabled=false;}
 }
}
function startAppSettings(readSettings){
 let busy=false;
 async function refresh(){
  if(busy||document.hidden)return;
  busy=true;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
  try{
   const {data:s,error}=await readSettings(controller.signal);
   if(error||!s||typeof s.announcement!=='string'||typeof s.maintenance!=='boolean'||(s.fuel!==null&&!(Number.isFinite(s.fuel)&&s.fuel>0&&s.fuel<=9999)))return;
   const before=appSettings.fuel;
   appSettings=s;
   if(before!==appSettings.fuel){
    document.querySelectorAll(".card-km[data-from]").forEach(el=>{
     el.textContent=cardDistance({from:el.dataset.from,km:+el.dataset.dist});
    });
    if(detailRoute)paintFuelDetail(detailRoute.city);
   }
   showAppSettingsNotice();
  }finally{clearTimeout(timer);busy=false;}
 }
 const sync=()=>refresh().catch(()=>{});
 sync();window.setInterval(sync,60000);
 document.addEventListener('visibilitychange',sync);
 window.addEventListener('online',sync);
 window.addEventListener('focus',sync);
}

// Kullanıcı fiyatı, ardından panel fiyatı, ikisi de yoksa çıkış ilinin EPDK fiyatı.
const liveFuel = {};
const netFuel = price => price * (1 - (calc.disc || 0) / 100);
function liveFuelPrice(city) {
    if (!city) return null;
    const hit = liveFuel[city];
    if (typeof fetch === "function" && (!hit || Date.now() - hit.at > (hit.price ? 6 * 3600000 : 600000))) {
        liveFuel[city] = {...hit, at:Date.now()};
        fetch("/api/fuel-price?city=" + encodeURIComponent(city)).then(r => r.ok ? r.json() : null).catch(() => null).then(v => {
            liveFuel[city] = {at:Date.now(), price:v && v.price > 0 ? +v.price : 0, date:v ? String(v.date || "") : ""};
            paintFuel(city);
        });
    }
    return liveFuel[city]?.price ? liveFuel[city] : null;
}
function fuelRate(city) {
    if (calc.own && calc.fuel > 0) return {price:netFuel(calc.fuel), date:""};
    if (appSettings.fuel !== null) return {price:netFuel(appSettings.fuel), date:"", panel:true};
    const live = liveFuelPrice(city);
    return live ? {price:netFuel(live.price), date:live.date} : null;
}
function routeFuel(km, city) {
    const rate = km > 0 && calc.cons > 0 ? fuelRate(city) : null;
    if (!rate) return "";
    const value = fuelEstimate({km, cons:calc.cons, fuel:rate.price, toll:0, other:0, back:false});
    return value ? "≈ " + Math.round(value.litres).toLocaleString("tr-TR") + " L · " + fmt(Math.round(value.fuel)) : "";
}
const tonSuffix = ton => ton == null ? "" : " · " + ton + " ton";
const imageDataOK = (u, max=250000) => typeof u === "string" && u.length < max && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(u);
function normalizeListing(v) {
    if (!isRecord(v) || !["number","string"].includes(typeof v.id) || !String(v.id) || typeof v.from !== "string" || typeof v.to !== "string") return null;
    const x={...v};
    for (const k of ["cargo","note","owner","who","veh","body","phone","uid","date"]) if (k in x) x[k]=String(x[k]??"");
    for (const k of ["ton","cap","km","ts","featUntil","stage"]) if(k in x && !(k==="ton" && x[k] == null)) x[k]=Number.isFinite(+x[k])?Math.max(0,+x[k]):0;
    if(Array.isArray(x.items)) x.items=x.items.filter(isRecord).slice(0,6).map(i=>({n:String(i.n||""),q:positiveAmount(i.q)?+i.q:0,u:String(i.u||"")}));
    else delete x.items;
    if (!imageDataOK(x.img,60000)) delete x.img;
    if (x.mine && !x.ts) {
        const old=Number(String(x.id).replace(/^t/,""));
        x.ts=Number.isFinite(old)&&old>1e12?old:Date.now();
    }
    if ('dateText' in x) x.dateText=String(x.dateText??'');
    if (!('dateText' in x) && (x.mine || x.uid || x.ts) && !validDay(x.date)) Object.assign(x,dateFields(x.date,x.ts||Date.now()));
    if (!validDay(x.dateEnd) || x.dateEnd < x.date) delete x.dateEnd;
    if(Array.isArray(x.featWin)) x.featWin=x.featWin.filter(w=>Array.isArray(w)&&Number.isFinite(+w[0])&&Number.isFinite(+w[1]));
    if (x.status && !["wait","ok","counter","no"].includes(x.status)) x.status="wait";
    return x;
}
