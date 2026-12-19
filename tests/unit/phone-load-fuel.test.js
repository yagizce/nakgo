module.exports = ({test, run, fs, path, ROOT, importAuthConfig}) => {
  run('Tonaj ve tek yön mazot hesabı', (r,ok)=>{
    r("loads[0]={...loads[0],from:'İstanbul',to:'Ankara',veh:vehicles[0],body:bodies[0],cargo:'Koli',ton:null,dateText:'bugün',km:100}; calc={cons:32,fuel:50,back:true,toll:500,other:300}; F=F0()");
    ok(!r("return postError(loads[0])"),'boş tonaj geçerli');
    ok(r("return !!postError({...loads[0],cap:null},true,1)"),'araç kapasitesi zorunlu');
    ok(r("return normalizeListing(loads[0]).ton===null"),'boş değer sıfıra dönüşmez');
    ok(r("return match(loads[0],false)"),'filtresiz görünür');
    ok(r("F.tonMax='20'; return !match(loads[0],false)"),'ton aralığı bilinmeyeni dışlar');
    ok(r("return routeFuel(100)==='≈ 1.600 ₺' && !routeFuel(0)"),'tek yön, gider ve dönüş hariç');
    ok(r("return !lCard(loads[0]).includes('cargo-ton') && lCard(loads[0]).includes('Mazot ≈ 1.600 ₺')"),'kart');
  });
  test('SMS aşamaları ve hesap bağlama',async()=>{
    const vm=require('node:vm'), out=[], ok=(v,m)=>out.push([!!v,m]);
    const {publicAuthConfig}=await importAuthConfig();
    const env={NAKGO_AUTH_ENABLED:'true',SUPABASE_URL:'https://axkotffqrsddbrazhcwj.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_abcdefghijklmnopqrst'};
    ok(!publicAuthConfig(env).phoneAuth,'varsayılan kapalı');
    ok(!publicAuthConfig({...env,NAKGO_PHONE_AUTH:'sms',VERCEL_ENV:'production',NAKGO_PRODUCTION_AUTH_ENABLED:'true',SUPABASE_URL:'https://fimlifldsivecezbxwuo.supabase.co'}).phoneAuth,'canlıya açılmaz');
    for(const mode of ['link','sms','sms-register']){
      let user=mode==='link'?{id:'old'}:null, request, verify;
      const phone='+905001234567', owner=user?.id??null;
      const sdk={auth:{
        onAuthStateChange(){},async getSession(){return {data:{session:user?{user}:null}}},
        async getUser(){return {data:{user}}},
        async updateUser(args){request=args;return {}},
        async signInWithOtp(args){request=args;return {}},
        async verifyOtp(args){verify=args;if(args.token!=='123456')return {error:Error('invalid')};
          user={id:'old',phone:phone.slice(1),phone_confirmed_at:'test'};return {data:{user}}}
      },from(){return {select(){return this},eq(){return this},async maybeSingle(){return {data:{id:'old'}}}}}};
      const ctx={window:{fetch:async()=>({ok:true,json:async()=>({...publicAuthConfig({...env,NAKGO_PHONE_AUTH:mode}),marketplaceEnabled:false})}),supabase:{createClient:()=>sdk}},
        document:{createElement:()=>({}),head:{appendChild:s=>s.onload()}},tab:'list',render(){},setTimeout,clearTimeout,AbortSignal,URL,location:{origin:'https://preview.example',href:'https://preview.example/'},history:{},$:()=>null};
      vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(ROOT,'src/js/cloud.js'),'utf8')+'\nthis.auth=nakgoAuth;',ctx);
      const a=ctx.auth; await a.init();
      ok(await a.phoneOtp('+902121234567',owner).then(()=>false,()=>true),'sabit hat reddi');
      await a.phoneOtp(phone,owner);
      ok(request.phone===phone&&(owner?!request.options:request.options.shouldCreateUser===(mode==='sms-register')),'kayıt kontrolü');
      ok(await a.phoneOtp(phone,owner,'000000').then(()=>false,()=>true),'hatalı kod reddi');
      if(owner){
        user={id:'other'};
        ok(await a.phoneOtp(phone,owner,'123456').then(()=>false,()=>true),'oturum değiştiğinde bağlama engeli');
        user={id:'old'};
      }
      await a.phoneOtp(phone,owner,'123456');
      ok(verify.type===(owner?'phone_change':'sms')&&a.snapshot().user.id==='old'&&a.snapshot().user.verifiedPhone===phone,'doğrulama');
    }
    return out;
  });
};
