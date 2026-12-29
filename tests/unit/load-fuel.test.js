module.exports = ({run}) => {
  run('Tonaj ve tek yön mazot hesabı', (r,ok)=>{
    r("loads[0]={...loads[0],from:'İstanbul',to:'Ankara',veh:vehicles[0],body:bodies[0],cargo:'Koli',ton:null,dateText:'bugün',km:100}; calc={cons:32,fuel:50,back:true,toll:500,other:300,own:true}; F=F0()");
    ok(!r("return postError(loads[0])"),'boş tonaj geçerli');
    ok(r("return !!postError({...loads[0],cap:null},true,1)"),'araç kapasitesi zorunlu');
    ok(r("return normalizeListing(loads[0]).ton===null"),'boş değer sıfıra dönüşmez');
    ok(r("return match(loads[0],false)"),'filtresiz görünür');
    ok(r("F.tonMax='20'; return !match(loads[0],false)"),'ton aralığı bilinmeyeni dışlar');
    ok(r("return routeFuel(100)==='≈ 32 L · 1.600 ₺' && !routeFuel(0)"),'tek yön, gider ve dönüş hariç');
    ok(r("return !lCard(loads[0]).includes('cargo-ton') && lCard(loads[0]).includes('≈ 32 L · 1.600 ₺')"),'kart');
    ok(r("calc.own=false; return !routeFuel(100) && !lCard(loads[0]).includes('₺')"),'kendi fiyatını girmeden tutar yok');
    ok(r("calc.own=true; calc.disc=10; return routeFuel(100,'İstanbul')==='≈ 32 L · 1.440 ₺'"),'indirim kendi fiyatına uygulanır');
    ok(r("calc.own=false; liveFuel['İstanbul']={at:Date.now(),price:80,date:'2026-12-27'}; return routeFuel(100,'İstanbul')==='≈ 32 L · 2.304 ₺' && !routeFuel(100,'Ankara')"),'çıkış ilinin EPDK fiyatı, indirimli');
    ok(r("const t=routeCosts(100,'İstanbul')[2][1]; return t.includes('72 ₺/L') && t.includes('27.12 EPDK fiyatı') && t.includes('%10 indirimli')"),'detayda tarih ve indirim');
    ok(r("calc.own=true; return routeFuel(100,'İstanbul')==='≈ 32 L · 1.440 ₺'"),'kendi fiyatı EPDK fiyatını ezer');
  });
};
