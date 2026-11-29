'use strict';
/* Güvenli hata metni (B-2026-11-29-1). Ham hata iletisi sunucu adı, proje referansı, kullanıcı, parola, bağlantı dizesi,
 * IP/port ya da TLS ayrıntısı taşıyabilir; rapora, manifeste ya da paylaşılabilir terminal çıktısına ham hâliyle yazılmaz.
 *   errorDetail(e)        bilinen hata türleri için SABİT metin (ham ileti yalnız sınıflandırmak için okunur).
 *   redactConn(text,conn) bağlantı değerlerini (verilen conn'daki host/kullanıcı/parola/kök sertifika yolu ve bunların
 *                         parçaları) ve genel bağlantı kalıplarını (bağlantı dizesi, IP, Supabase sunucu adı, "server at",
 *                         "user", TLS altnames) metinden çıkarır; veri teşhisi (tablo, komut adı) korunur.
 *   safeError(e,conn)     bilinen türse sabit metin; aracın kendi ürettiği, dış veri taşımayan hatalar (kod "nakgo_" ile
 *                         başlar) kısa iletiyle (yine redactConn'dan geçerek); TANINMAYAN her hata için sabit genel metin.
 *                         Ham ileti, kalıplarla temizlenebilse bile yazılmaz: bilinmeyen biçimde sızıntı olabilir.
 * redactConn yalnız ek savunma katmanıdır (terminal satırları, manifest nedeni); güvenliğin dayanağı sabit metinlerdir. */

const tlsCode=/^(ERR_TLS|UNABLE_TO|SELF_SIGNED|DEPTH_ZERO|CERT_|ERR_SSL)/;
// Yalnız TLS'e özgü ifadeler: yalın "certificate" kelimesi aranmaz (ör. kullanıcı adında geçebilir).
const tlsMessage=/self[- ]signed certificate|unable to (get|verify) (local issuer|the first) certificate|certificate (verify failed|has expired|is not yet valid|signature failure)|altnames|Hostname\/IP does not match|server certificate for .* does not match host name|SSL error|SSL SYSCALL error/i;

const SQLSTATE={
  '28P01':'Parola doğrulaması başarısız (28P01)',
  '3D000':'Veritabanı bulunamadı (3D000): PGDATABASE postgres olmalı',
  '53300':'Bağlantı sınırı aşıldı (53300): rolün (en fazla 3) ya da sunucunun sınırı; açık oturumları kapatın',
  '42501':'Yetki reddi (42501): rol yetkileri betikle oluşturulandan farklı',
  '25006':'Salt okunur işlemde yazma denendi (25006)',
  '57014':'Sorgu zaman aşımı (57014)',
  '55P03':'Kilit zaman aşımı (55P03)',
  '08P01':'Protokol hatası (08P01): havuzlayıcı ya da port yanlış olabilir',
};
const NET=new Set(['ECONNREFUSED','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','ECONNRESET','EHOSTUNREACH','ENETUNREACH']);
const GENERIC='İşlem başarısız; ilgili kontrolün runbook adımını inceleyin';

function errorDetail(error){
  const code=String(error?.code||'');
  const message=String(error?.message||error||'');
  // Sıra önemli: önce kimlik/yetkilendirme (kod ya da kesin ifade), sonra Supavisor ve bağlantı sınırı, sonra TLS, en son
  // genel ağ ifadeleri. Böylece ör. kullanıcı adında "certificate" geçen bir parola hatası TLS sanılmaz, pg_dump'ın
  // "connection to server … failed: … too many clients" iletisi ağ hatası sanılmaz.
  if(code==='28000'||/not permitted to log in|no pg_hba\.conf entry/i.test(message)){
    if(/not permitted to log in/i.test(message))return 'Rol giriş yapamıyor (28000): NOLOGIN ya da kaldırılmış';
    return 'Yetkilendirme reddi (28000)';
  }
  if(code==='28P01'||/password authentication failed/i.test(message))return SQLSTATE['28P01'];
  if(/tenant or user not found/i.test(message))return 'Supavisor: kiracı ya da kullanıcı bulunamadı (PGUSER <rol>.<proje-ref> biçiminde ve rol oluşturulmuş olmalı)';
  if(/max client connections reached|MaxClientsInSessionMode/i.test(message))return 'Supavisor bağlantı sınırı aşıldı: açık oturumları kapatın';
  if(/EDBHANDLEREXITED/.test(message))return 'Supavisor veritabanına bağlanamadı (EDBHANDLEREXITED)';
  if(/authentication error,? reason/i.test(message))return 'Supavisor kimlik doğrulama hatası (parola ya da kullanıcı)';
  if(code==='53300'||/too many clients already|remaining connection slots|too many connections/i.test(message))return SQLSTATE['53300'];
  if(tlsCode.test(code)||tlsMessage.test(message))return 'TLS certificate doğrulaması başarısız';
  if(Object.hasOwn(SQLSTATE,code))return SQLSTATE[code];
  if(NET.has(code))return `Bağlantı başarısız (${code})`;
  if(/server version mismatch|aborting because of server version/i.test(message))return 'pg_dump sürümü sunucuyla uyumsuz';
  if(/invalid snapshot identifier|could not import the requested snapshot/i.test(message))return 'Anlık görüntü içe alınamadı';
  // Yerel dosya hatası (işletim sistemi "Permission denied", büyük P) ile veritabanı yetki reddi ("permission denied for …") ayrı.
  if(/could not (open|create|write to|close) (output )?(file|directory)|: Permission denied\b/.test(message))return 'Yerel dosya ya da klasör yazılamadı (geçici klasör izni)';
  if(/permission denied for /i.test(message))return SQLSTATE['42501'];
  if(/could not translate host name|could not connect to server|connection to server .* failed/i.test(message))return 'Bağlantı başarısız (sunucu adı ya da ağ)';
  return GENERIC;
}

const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
/** conn'dan çıkarılacak değerler: tam değerler ve kullanıcı/sunucu adının noktayla ayrılmış parçaları (rol, proje ref).
 * Kısa parçalar (<4) ve yaygın sunucu adı parçaları atlanır; yoksa sıradan sözcükler bozulur. */
const COMMON=new Set(['supabase','pooler','postgres','localhost','com','co','net','aws','www']);
const LOCAL=h=>h.startsWith('/')||['localhost','127.0.0.1','::1'].includes(h);
function connValues(conn){
  const v=new Set();
  if(!conn||typeof conn!=='object')return [];
  const host=typeof conn.host==='string'&&!LOCAL(conn.host)?conn.host:'';
  for(const x of [conn.password,host,conn.user,conn.sslrootcert])if(typeof x==='string'&&x.length>=3)v.add(x);
  for(const x of [host,conn.user])if(typeof x==='string')for(const p of x.split(/[.@]/))if(p.length>=4&&!COMMON.has(p.toLowerCase()))v.add(p);
  return [...v].sort((a,b)=>b.length-a.length);
}
const HIDDEN='<gizli>';
function redactConn(text,conn){
  let s=String(text??'');
  for(const x of connValues(conn))s=s.replace(new RegExp(esc(x),'g'),HIDDEN);
  return s
    .replace(/postgres(?:ql)?:\/\/\S+/gi,'<bağlantı>')
    .replace(/\b(?:host|hostaddr|user|password|port|sslrootcert)=\S+/gi,m=>m.split('=')[0]+'='+HIDDEN)
    .replace(/\b[\w.-]*supabase\.(?:co|com|net|in)\b/gi,'<sunucu>')
    .replace(/\b[a-z0-9]{20}\b/g,'<ref>')                                          // Supabase proje referansı biçimi
    // IPv6 (köşeli parantezli ve portlu biçim dahil): rakam içeren, "::" ya da en az üç ":" taşıyan onaltılık dizi.
    .replace(/\[?[0-9a-f]*(?::[0-9a-f]*){2,}\]?(?::\d+)?/gi,m=>/\d/.test(m)&&(m.includes('::')||m.split(':').length>3)?'<ip>':m)
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g,'<ip>')
    .replace(/\bserver at "?[^",\s)]+"?(?:\s*\([^)]*\))?(?:,\s*port\s+\d+)?/gi,'server at <sunucu>')
    .replace(/\b(for user|user|role)\s+"[^"]*"/gi,'$1 "'+HIDDEN+'"')
    .replace(/\bfor user\s+\S+/gi,'for user '+HIDDEN)
    .replace(/\b(Host|DNS|IP)\s*:\s*[^\s,.]+(?:\.[^\s,]+)*/g,'$1: '+HIDDEN)
    .replace(/\bport\s+\d{2,5}\s+failed/gi,'port <port> failed');
}
/** Aracın kendi hatası: kod "nakgo_" ile başlar ve iletisi yalnız sabit metin ya da denetlenmiş değer taşır. */
const OWN=/^nakgo_[a-z0-9_]+$/;
const ownError=(message,code)=>Object.assign(Error(message),{code});
function safeError(error,conn){
  const d=errorDetail(error);
  if(d!==GENERIC)return d;
  if(error&&typeof error==='object'&&OWN.test(String(error.code||''))&&typeof error.message==='string')
    return redactConn(error.message.trim().split('\n').slice(-3).join(' | '),conn).slice(0,500)||GENERIC;
  return GENERIC;
}
/** Süreç ortamındaki bağlantı değerleri (bootstrap/k6b cli bağlantıyı buradan kurar). */
const envConn=(e=process.env)=>({host:e.PGHOST,user:e.PGUSER,password:e.PGPASSWORD,sslrootcert:e.PGSSLROOTCERT});

module.exports={errorDetail,redactConn,safeError,ownError,envConn,tlsCode,tlsMessage,SQLSTATE,NET,GENERIC};
