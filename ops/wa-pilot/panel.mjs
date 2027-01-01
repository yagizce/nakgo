import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pilot,reasons} from './pilot.mjs';

const host='127.0.0.1:47836';
const labels=new Set(Object.values(reasons));
const count=n=>Number.isSafeInteger(n)&&n>=0?n:0;
export function counters(data){
  const groups=['ege','nakgo'].map(name=>{
    const {messages,candidates,uncertain,skipped,similar,errors,reasons:why}=data[name];
    return {values:[messages,candidates,uncertain,similar,skipped,errors].map(count),
      reasons:Object.entries(why||{}).filter(([label])=>labels.has(label)).map(([k,v])=>[k,count(v)])};
  });
  return {time:Date.parse(data.time),connected:data.status==='Ege_Nakgo_active',current:data.reviewRules===2,groups};
}

// A fresh, isolated pilot per request. Never feed the active listeners.
export function preview(text){
  const samples=text.trim().split(/^\s*===\s*$/m).map(v=>v.trim()).filter(Boolean);
  if(!samples.length||samples.length>30||samples.some(t=>t.length>4096))throw Error('size');
  const rows=[];
  const place=p=>[p.city,p.district].filter(Boolean).join(' / ');
  const monitor=pilot(()=>30000,undefined,undefined,true,(item,repeated,index)=>{
    const f=item.fields;
    rows.push({index,route:place(f.from)+' → '+f.destinations.map(place).join(' → '),
      details:[f.vehicle,f.trailer,f.body,f.amount==null?null:f.amount+' ton',f.timing,f.delivery&&'Teslim '+f.delivery.toLocaleLowerCase('tr'),f.publicNote].filter(Boolean).join(' · '),
      contacts:item.contactPhones.length, repeated, issues:item.issues.map(code=>{
        if(code==='route_or_contact_review')return f.destinations.length>1?reasons.multi_stop:reasons.same_city;
        return reasons[code]||'İnceleme gerekli';
      })});
  });
  const remoteJid=monitor.open([{subject:'Ege Yük Operasyon Ağı',id:'local@g.us'}]);
  monitor.receive({type:'append',messages:samples.map((conversation,i)=>({
    key:{remoteJid,id:String(i)},messageTimestamp:29999,message:{conversation}
  }))});
  return {rows,stats:monitor.stats,reasons:monitor.diagnostics.counts};
}

export function server(){
  return createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    const send=(code,body='',type='application/json')=>{
      res.writeHead(code,{'Content-Type':type+'; charset=utf-8'});
      res.end(body);
    };
    if(req.headers.host!==host)return send(403);
    try{
      if(req.method==='GET'){
        if(req.url==='/')return send(200,await readFile(new URL('panel.html',import.meta.url)),'text/html');
        if(req.url==='/panel.js')return send(200,await readFile(new URL('panel.js',import.meta.url)),'text/javascript');
        if(req.url==='/counts')return send(200,JSON.stringify(counters(JSON.parse(await readFile(new URL('counts-v3.local.json',import.meta.url),'utf8')))));
      }
      if(req.method!=='POST'||req.url!=='/preview')return send(404);
      if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return send(403);
      let raw='';
      req.setEncoding('utf8');
      for await(const chunk of req){
        raw+=chunk;
        if(raw.length>131072)return send(413);
      }
      send(200,JSON.stringify(preview(JSON.parse(raw).text)));
    }catch{send(req.method==='POST'?400:503);}
  });
}
if(import.meta.main)server().listen(47836,'127.0.0.1',()=>console.log('http://'+host));
