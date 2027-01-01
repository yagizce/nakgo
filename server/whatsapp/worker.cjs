'use strict';
const {createHash,timingSafeEqual}=require('node:crypto');
const {parseListings,detected,contacts}=require('./review-parser.cjs');
const {fold}=require('./parser.cjs');
const {createStore}=require('./store.cjs');
function batchSize(env){
 const value=env.WHATSAPP_BATCH_SIZE;
 if(value===undefined)return 1;
 if(typeof value!=='string'||!/^[1-5]$/.test(value))throw Error('invalid_batch_size');
 return Number(value);
}
// Only controlled logistics phrases leave the private queue.
function logisticsNotes(text) {
 const value=fold(text);
 const labels=[
  ['Yandan yükleme',/yandan yukle/],['Üstten yükleme',/ustten yukle/],
  ['Arkadan yükleme',/arkadan yukle/],['Elden yükleme',/elden yukle/],
  ['Forklift var',/forklift var/],['Forklift yok',/forklift yok/],
  ['Randevulu teslimat',/randevulu teslimat/],['Vinç gerekli',/vinc (?:gerekli|sart)/],
  ['Branda gerekli',/(?:branda|cadir) (?:gerekli|sart)/],
  ['Tek noktada boşaltma',/tek noktada bosalt/],
  ['Palet değişimi var',/palet degisimi var/],['Palet değişimi yok',/palet degisimi yok/],
  ['Lift Master',/lift\s*master/],['Boş palet',/bos palet/],
  ['Parça yük',/\bparca\b/],['Yük üstü',/yuk\s*ustu/],
  ['İskele malzemesi',/iskele malzemesi/],['Açık veya kapalı kasa',/acik\s*[/–-]\s*kapali/],
  ['Tenteli veya açık kasa',/tenteli\s*[/–-]\s*acik/]
 ];
 return labels.filter(([,pattern])=>pattern.test(value)).map(([label])=>label).join('\n');
}

function cancelled(text,explain) {
 if (/\b(?:iptal\w*|kapatildi|kapandi|(?:arac|tir|kamyon|nakliye)\s+(?:bulundu|tutuldu|ayarlandi)|(?:yuk[u]?|is[i]?)\s+(?:verildi|alindi|bitti|gitti|kalmadi|tamam|tamamlandi))\b/.test(fold(text))) {
  explain('cancelled');
  return true;
 }
 return false;
}
function publicationCandidates(text, explain = () => {}) {
 return cancelled(text,explain)?[]:candidates(text,explain,false);
}
function reviewCandidates(text, explain = () => {}) {
 if(cancelled(text,explain))return [];
 // Web previews can collapse all lines into one. Keep city/district slashes intact.
 const blocks=text.replace(/━{3,}/gu,'\n━━━\n').replace(/📍(?=[ \t]*\p{L})/gu,'\n📍')
   .replace(/\bafyon(?=[ \t]*\/[ \t]*çay(?!\p{L}))/giu,'Afyonkarahisar')
   .replace(/((?:➡️?|→|->)[ \t]*)afyon[ \t]+çay(?=[ \t]*(?:$|\n|🚛|k[ıi]sa|13[., ]60))/giu,'$1Afyonkarahisar / Çay');
 return candidates(blocks.length<=4096?blocks:text,explain,true);
}
function candidates(text,explain,review) {
 const phones=contacts(text);
 if (!phones.length || (!review && phones.length!==1)) {
  explain(phones.length?'multiple_phones':'missing_phone');
  return [];
 }
 const normalized=fold(text);
 if (/https?:\/\/|www\.|chat\.whatsapp|kanalimiza|grubumuza|wa\.me\/|t\.me\//.test(normalized)) {
  explain('link_or_invite');
  return [];
 }
 if (/\?|\b(?:iptal\w*|yuklendi|kapatildi|bulundu|ayarlandi|alindi|verildi|kalmadi|kapandi|bitti|doldu|satilik|kiralik|vazgecildi|aranmiyor|aramayin|degil|varmi|mi|mu|yuk yok|yuk araniyor|(?:is|yuk) ariyorum)\b/.test(normalized)) {
  explain('closed_or_request');
  return [];
 }
 return parseListings(text,{review}).filter(candidate=>{
  if (detected(candidate)) return true;
  explain(candidate.issues.find(x=>['origin_missing','route_incomplete','kind_unknown','vehicle_review','contact_review'].includes(x)) || 'route_incomplete');
  return false;
 }).map(({fields,issues,confidence,fingerprint})=>{
  const {kind,from,destinations,vehicle,body,amount,cargo,timing,availableOn,contactPhone}=fields;
  const time=fold(timing).match(/^(bugun|yarin|hemen|\d{1,2}[./]\d{1,2}[./]\d{4}|\d{1,2}[:.]\d{2}\s*kadar|24\s*saat)(?:\s|$)/)?.[1];
  const safeTime=({bugun:'Bugün',yarin:'Yarın',hemen:'Hemen'})[time]||time||null;
  const multiple=phones.length>1;
  const flags=multiple?[...issues.filter(x=>x!=='contact_review'),'multiple_phones']:[...issues];
  if((!multiple&&contactPhone!==phones[0])||destinations.length!==1||from.city&&from.city===destinations[0]?.city)flags.push('route_or_contact_review');
  // V3's publishing contract still requires both provinces. Never guess one.
  if(!from.city||destinations.some(point=>!point.city))flags.push('district_only');
  const publicNote=logisticsNotes(fields.description);
  if(['Forklift','Palet değişimi'].some(label=>publicNote.includes(label+' var')&&publicNote.includes(label+' yok')))flags.push('note_conflict');
  const row={fields:{kind,from,destinations,vehicle,body,amount:issues.includes('weight_review')?null:amount,
    cargo,timing:issues.includes('timing_ambiguous')?null:safeTime,availableOn,contactPhone:multiple?null:contactPhone,publicNote},
    issues:flags,confidence:flags.length?Math.min(confidence,0.9):1,fingerprint};
  if(review){
   // In-memory options only. Never serialize a shared contact list into a draft.
   Object.defineProperty(row,'contactPhones',{value:fields.reviewPhones.slice().sort()});
   row.fields.trailer=fields.trailer;
   row.fields.delivery=fields.delivery||null;
  }
  return row;
 });
}
async function processBatch(store,limit=5){
 if(!Number.isInteger(limit)||limit<1||limit>5)throw Error('invalid_batch_size');
 let completed=0,failed=0;
 // One lease per claim: killed workers recover after expiry, no fire-and-forget work.
 for(let i=0;i<limit;i++){
  const job=await store.claim();if(!job)break;
  try{await store.complete(job.id,job.lease,publicationCandidates(job.text));completed++;}
  catch{await store.fail(job.id,job.lease);failed++;}
 }
 return {completed,failed};
}
function authorizeWorker(request,env){
 const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 if(request.method!=='POST')return reply(405,{error:'method'});
 const secret=env.WHATSAPP_WORKER_SECRET,header=request.headers.get('authorization')||'';
 if(!secret||secret.length<32)return reply(503,{error:'not_configured'});
 if(header.length>512||!timingSafeEqual(createHash('sha256').update(header).digest(),createHash('sha256').update('Bearer '+secret).digest()))return reply(401,{error:'unauthorized'});
 return null;
}
function createWorker({env=process.env,storeFactory=()=>createStore({env})}={}){return async request=>{
 const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 const denied=authorizeWorker(request,env);if(denied)return denied;
 let limit;try{limit=batchSize(env);}catch{return reply(503,{error:'invalid_batch_size'});}
 try{
  const store=storeFactory();const result=await processBatch(store,limit);
  // Cleanup is a separately authorized maintenance operation, never part of ingestion.
  return reply(200,result);
 }catch{return reply(503,{error:'retry_later'});}
};}
module.exports={publicationCandidates,reviewCandidates,processBatch,createWorker,batchSize,authorizeWorker};
