/* İstemci hata aktarımı: kişisel veri maskelenir, yalnız kendi sitemizden kabul edilir, DSN yoksa hiçbir şey gönderilmez. */
module.exports=({test,path,ROOT})=>{
 test('Hata aktarımı Sentry\'ye güvenli ve sessiz gider',async()=>{
  const out=[],ok=(v,m)=>out.push([!!v,m]);
  const c=require(path.join(ROOT,'server/client-error.cjs'));
  const DSN='https://0123456789abcdef0123456789abcdef@o1.ingest.de.sentry.io/4500000000000001';
  ok(c.parseDsn(DSN)?.host==='o1.ingest.de.sentry.io'&&c.parseDsn(DSN).project==='4500000000000001','DSN çözülür');
  ok(!c.parseDsn('https://key@evil.example/1')&&!c.parseDsn('')&&!c.parseDsn('http://0123456789abcdef@o1.ingest.sentry.io/1'),'Sentry dışı ya da şifresiz adres reddedilir');
  const s=c.scrub('ali@ornek.com 0532 123 45 67 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc '+'a'.repeat(40));
  ok(!/ali@|0532|eyJ|aaaa/.test(s)&&s.includes('[e-posta]')&&s.includes('[numara]'),'e-posta, telefon, belirteç ve anahtar maskelenir');
  ok(c.cleanUrl('https://nakgo.vercel.app/x?token=1#ilan=5')==='https://nakgo.vercel.app/x'&&c.cleanUrl('javascript:alert(1)')==='','adres yalnız yol olarak kalır');
  const f=c.frames('TypeError: x\n    at a (https://nakgo.vercel.app/:10:5)\n    at b (https://nakgo.vercel.app/:20:7)\nc@https://nakgo.vercel.app/:30:9');
  ok(f.length===3&&f[0].function==='c'&&f[2].function==='a'&&f[2].lineno===10,'Chrome ve Safari yığınları okunur, en eski çerçeve önce');
  const e=c.buildEvent({type:'TypeError',message:'x is undefined',stack:'at a (https://nakgo.vercel.app/:1:1)',url:'https://nakgo.vercel.app/?q=1',surface:'admin',kind:'rejection'});
  ok(e.exception.values[0].type==='TypeError'&&e.tags.surface==='admin'&&e.tags.kind==='rejection'&&e.request.url==='https://nakgo.vercel.app/'&&!('user' in e),'olay kullanıcı bilgisi olmadan kurulur');
  ok(c.buildEvent({message:''})===null&&c.buildEvent(null)===null&&c.buildEvent({message:'m',surface:'x'}).tags.surface==='web','boş ya da geçersiz girdi işlenir');
  const req=(body,{origin='https://nakgo.vercel.app',method='POST',len}={})=>new Request('https://nakgo.vercel.app/api/client-error',{method,headers:{'content-type':'application/json',...(origin?{origin}:{}),...(len?{'content-length':String(len)}:{})},...(method==='POST'?{body}:{})});
  const sent=[];const send=async(u,o)=>{sent.push([u,o]);return new Response(null,{status:200});};
  const off=c.createHandler({env:{},send}),on=c.createHandler({env:{SENTRY_DSN:DSN},send});
  const body=JSON.stringify({message:'boom',stack:'at a (https://nakgo.vercel.app/:1:1)'});
  ok((await on(req(body,{method:'GET'}))).status===405,'yalnız POST');
  ok((await on(req(body,{origin:'https://evil.example'}))).status===403&&(await on(req(body,{origin:''}))).status===403,'başka siteden ya da kaynaksız istek reddedilir');
  ok((await on(req('x'.repeat(c.MAX_BODY+1)))).status===413,'büyük gövde reddedilir');
  ok((await on(req('{bozuk'))).status===400,'bozuk JSON reddedilir');
  ok((await off(req(body))).status===204&&sent.length===0,'DSN yoksa hiçbir şey gönderilmez');
  ok((await on(req(body))).status===204&&sent.length===1,'DSN varsa bir kez gönderilir');
  const [u,o]=sent[0];
  ok(u==='https://o1.ingest.de.sentry.io/api/4500000000000001/envelope/'&&o.headers['X-Sentry-Auth'].includes('sentry_key=0123456789abcdef0123456789abcdef')&&o.body.split('\n')[1]==='{"type":"event"}','Sentry zarf biçimi ve anahtar başlıkta');
  const fail=c.createHandler({env:{SENTRY_DSN:DSN},send:async()=>{throw Error('ağ');}});
  ok((await fail(req(body))).status===204,'Sentry\'ye ulaşılamasa da kullanıcıya hata dönmez');
  return out;
 });
};
