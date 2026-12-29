/**
 * Ekranlar ve araçlar
 * Ana çizim işlevi, ilan ve boş araç detayı, alt pencere, gezinti; yakıt hesabı, tema, paylaşma.
 */

// ===== Araçlar =====
// Yakıt hesabı, tema, paylaşma ve derin bağlantı, çevrimdışı uyarısı.


// Paylaşım preview, eski alias veya native origin yerine resmi Production'a gider.
const APPURL = "https://nakgo.vercel.app/";

function deep() {
    if (deepId && loads.some(x => x.id === deepId)) {
        const i = deepId;
        deepId = 0;
        openLoad(i);
    }
}

function sharedListingId() {
    const id = Number(/^#ilan=([1-9]\d*)$/.exec(location.hash || "")?.[1]);
    return Number.isSafeInteger(id) ? id : 0;
}
let sharedListingRequest = "";

async function openSharedListing() {
    const id = sharedListingId();
    if (!id) { sharedListingRequest = ""; return; }
    if (ADMIN_HOST) return;
    const s = nakgoAuth.snapshot();
    if (!s.ready || !s.checked || s.recovery || (s.user && !s.profile) || !nakgoMarket.locked()) return;
    const account = nakgoMarket.token(), request = `${account}/${id}`;
    if (sharedListingRequest === request) return;
    sharedListingRequest = request;
    const current = () => sharedListingRequest === request && account === nakgoMarket.token() && sharedListingId() === id;
    try {
        const row = await nakgoAuth.sharedListing(id);
        if (!current()) return;
        if (!row) return toast("Bu ilan artık yayında değil.");
        const item = nakgoMarket.mapped(row), isTruck = row.kind === "truck";
        if (!availableListing(item, isTruck)) return toast("Bu ilan artık yayında değil.");
        if (isTruck) openTruck(item.id, item);
        else openLoad(item.id, item);
    } catch (e) {
        if (current()) toast("İlan yüklenemedi. Bağlantını kontrol edip sayfayı yenile.");
    }
}

function shareLoad(l, isTruck = false) {
    track("sh", l.id);
    if (l._remote && !availableListing(l, isTruck)) return toast("Bu ilan artık yayında değil.");
    const url = APPURL + (l._remote ? "#ilan=" + l.remoteId : "#l=" + l.id);
    const text = l._remote ? (isTruck ? "NakGo boş araç ilanı" : "NakGo yük ilanı")
        : l.from + " → " + l.to + " · " + l.cargo + tonSuffix(l.ton);
    const copy = () => {
        if (navigator.clipboard)
            navigator.clipboard.writeText(text + " " + url).then(() => toast("Bağlantı kopyalandı")).catch(() => toast("Kopyalanamadı"));
        else
            toast("Paylaşım bu cihazda desteklenmiyor");
    };
    if (navigator.share)
        navigator.share({ title: "NakGo", text, url }).catch(e => {
            if (!e || e.name !== "AbortError")
                copy();
        });
    else
        copy();
}

const themeIcon = () => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${isDark() ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>' : '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>'}</svg>`;

function updTheme() {
    const b = $("#thh");
    if (b) {
        b.innerHTML = themeIcon();
        b.ariaLabel = isDark() ? "Açık temaya geç" : "Koyu temaya geç";
    }
}

function toggleTheme() {
    const r = document.documentElement, d = isDark();
    r.dataset.theme = d ? "light" : "dark";
    try {
        localStorage.setItem("yy-theme", r.dataset.theme);
    }
    catch (e) { }
    updTheme();
}

function openCalc() {
    const m = $("#sheetBody"); m.dataset.k = "";
    const num = (k,t,u) => `<div><label for="calc-${k}">${t}</label><div class="unit"><input id="calc-${k}" data-k="${k}" type="number" min="0" inputmode="decimal" value="${k==="fuel"?calculatorPrice():calc[k]??0}"><em>${u}</em></div></div>`;
    m.innerHTML = `<div class="load-detail fuel-detail"><div class="detail-top"><b>Mazot ve Gider Hesaplama</b><button class="chip detail-close" id="cx">Kapat ×</button></div><div class="fuel-result" id="res" role="status" aria-live="polite"></div><div class="detail-scroll"><section class="detail-group"><h2>Yol</h2>${num("km","Tek yön mesafe","km")}<label class="chk"><input type="checkbox" id="bk" ${calc.back?"checked":""}> Boş dönüşü de hesapla</label></section><section class="detail-group"><h2>Mazot ve tüketim</h2><div class="row">${num("fuel","Litre fiyatı","₺/L")}${num("cons","Tüketim","L/100 km")}</div>${num("disc","İndirim yüzdesi","%")}<p class="estimate-note">Litre fiyatı hesaplama varsayımıdır. Güncel pompa fiyatını kendin gir. Anlaşmalı indirimin varsa yüzdesini yaz.</p></section><details class="profile-panel"><summary>Otoyol ve diğer giderler</summary><div class="row">${num("toll","Otoyol / köprü","₺")}${num("other","Diğer giderler","₺")}</div></details><p class="estimate-note">Sonuç yaklaşık giderdir; trafik, yük ve sürüş koşullarına göre değişir. Boş dönüş seçimi mesafeyi iki katına çıkarır. İlanlarda panel fiyatı, yoksa çıkış ilinin EPDK motorin fiyatı kullanılır; litre fiyatını kendin girersen o geçerli olur (otomatik fiyata dönmek için 0 yaz). Tüketim, litre fiyatı ve indirim cihazında saklanır.</p></div></div>`;
    const out=()=>{
        const value=fuelEstimate({...calc,fuel:netFuel(calculatorPrice())});
        if(!value){$("#res").textContent="Hesaplamak için geçerli değerler gir.";return;}
        const {distance,litres,fuel,extras,total}=value;
        $("#res").innerHTML=`<span>Tahmini toplam gider</span><strong>${fmt(Math.round(total))}</strong><div class="fuel-metrics"><div><b>${f1(litres)} L</b><span>Mazot</span></div><div><b>${distance.toLocaleString("tr-TR")} km</b><span>Toplam yol</span></div></div><p>Mazot ${fmt(Math.round(fuel))}${calc.disc?` (%${calc.disc} indirimli)`:""} · Diğer giderler ${fmt(Math.round(extras))}</p>`;
    };
    const update=patch=>{
        const previous={...calc};
        Object.assign(calc,patch);
        if("fuel" in patch) calc.own=true;
        let stored=false;
        if(fuelEstimate(calc) && (calc.disc||0)>=0 && (calc.disc||0)<100) {
            if(nakgoMarket.locked()) {
                try {
                    localStorage.setItem('ng-route-fuel', JSON.stringify({cons:calc.cons,fuel:calc.fuel,own:calc.own===true,disc:calc.disc||0}));
                    stored=true;
                } catch {calc=previous;toast("Mazot ayarları kaydedilemedi.");}
            } else stored=save();
        }
        else {calc=previous;toast("Hesaplama için geçerli, sıfır veya daha büyük değerler gir.");}
        if(!stored){
            m.querySelectorAll("[data-k]").forEach(i=>i.value=i.dataset.k==="fuel"?calculatorPrice():calc[i.dataset.k]??0);
            $("#bk").checked=calc.back;
        }
        out();
    };
    m.querySelectorAll("[data-k]").forEach(i=>i.oninput=()=>update({[i.dataset.k]:+i.value}));
    $("#bk").onchange=e=>update({back:e.target.checked});
    out();syncDetailViewport();$("#cx").onclick=closeSheet;$("#sheet").classList.add("open");
}

const netUI = () => {
    const o = $("#off");
    if (o)
        o.style.display = (typeof navigator !== "undefined" && navigator.onLine === false) ? "block" : "none";
};

// ===== Ekranlar =====
// Ana çizim işlevi (render), ilan ve boş araç detayı, alt pencere, sekme gezintisi.

const soft = () => {
    if (tab !== "post")
        render();
};


const demoNotice = () => !cloud && !nakgoMarket.locked() ? `<p class="demo-note"><b>Demo modu</b> · Veriler bu cihazda tutulur. Yanıtlar ve test satın almaları simüledir; gerçek işlem yapılmaz.</p>` : "";
const screenHeading = (title, note) => `<div class="screen-heading"><h2>${title}</h2><p>${note}</p></div>`;
