/**
 * İlan detayları
 * Klasik uygulama kapsamında yüklenir; sıra tools/project.js içinde tanımlıdır.
 */

function syncDetailViewport() {
    roadMapDispose();
    if (typeof window === "undefined" || !window || !window.visualViewport)
        return;
    const v = window.visualViewport, sheet = $("#sheet");
    sheet.style.setProperty("--detail-height", Math.floor(v.height * .92) + "px");
    sheet.style.setProperty("--keyboard-inset", Math.max(0, window.innerHeight - v.height - v.offsetTop) + "px");
    const app = $("#app");
    app.dataset.keyboard = window.innerHeight - v.height - v.offsetTop > 120 ? "true" : "false";
}

// API v1 listesi fotoğraf taşımaz (yalnız has_photo); fotoğraf ayrıntı açılınca alınır. Yüklenene kadar yer tutucu;
// boş yanıtta yer tutucu kalkar, hata, ağ kesintisi ya da 15 sn zaman aşımında "Yeniden dene" gösterilir.
let detailPhotoFor = null;
const detailPhotoHTML = l => imgOk(l.img) ? `<img class="ph" src="${l.img}" alt="Yük fotoğrafı">`
    : l.hasPhoto && l._remote && nakgoMarket.active() ? '<div class="ph ph-wait" id="detail-photo" role="status">Fotoğraf yükleniyor…</div>' : "";
function loadDetailPhoto(l) {
    detailPhotoFor = null;
    if (imgOk(l.img) || !l.hasPhoto || !l._remote || !nakgoMarket.active() || !$("#detail-photo")) return;
    const id = l.remoteId, owner = nakgoMarket.token();
    detailPhotoFor = id;
    // Başka ilan açıldıysa, oturum değiştiyse ya da yer tutucu yoksa sonuç ekrana yazılmaz.
    const slot = () => detailPhotoFor === id && owner === nakgoMarket.token() ? $("#detail-photo") : null;
    let timer;
    const late = new Promise((_, fail) => { timer = setTimeout(() => fail(Error("timeout")), 15000); });
    Promise.race([nakgoAuth.listingPhoto(id), late]).then(photo => {
        const s = slot();
        if (imgOk(photo)) { l.img = photo; if (s) s.outerHTML = `<img class="ph" src="${photo}" alt="Yük fotoğrafı">`; }
        else { l.hasPhoto = false; if (s && s.remove) s.remove(); }
    }, () => {
        const s = slot();
        if (!s) return;
        s.innerHTML = 'Fotoğraf yüklenemedi. <button class="chip" type="button" id="detail-photo-retry">Yeniden dene</button>';
        const retry = $("#detail-photo-retry");
        if (retry) retry.onclick = () => { s.textContent = "Fotoğraf yükleniyor…"; loadDetailPhoto(l); };
    }).finally(() => { if (typeof clearTimeout === "function") clearTimeout(timer); });
}

function openLoad(id, shared = null) {
    roadMapDispose(true);
    const l = shared || findIt("l",id);
    if (!l)
        return toast("İlan bulunamadı");
    track("v", id);
    const km = listingDistance(l);
    const unavailable = !availableListing(l);
    $("#sheetBody").innerHTML = `<div class="load-detail">
      <div class="detail-top"><span>Yük ilanı <span class="detail-id">#${esc(l.id)}</span></span><button class="chip detail-close" id="close" aria-label="İlan detayını kapat">Kapat <span aria-hidden="true">×</span></button></div>
      <div class="detail-scroll" tabindex="0" aria-label="İlan bilgileri">
        <section class="detail-summary">${routeTitle(l)}<div class="summary-tags"><span class="tag">Yükleme: ${esc(dateLabel(l))}</span>${isF(l) ? `<span class="tag ft">Öne çıkan${isDemoFeature(l) ? ' · Örnek' : ''}</span>` : ""}</div></section>
        ${!cloud && !nakgoMarket.locked() ? '<p class="demo-note"><b>Demo modu</b> · Bu ekrandaki örnek ilanlar ve talepler deneme amaçlıdır.</p>' : ""}
        ${detailPhotoHTML(l)}
        <section class="detail-group"><h2>Yük bilgileri</h2>${kv([["Yük türü", esc(l.cargo)], ["Tonaj", l.ton == null ? "Belirtilmedi" : esc(l.ton) + " ton"], ...(Array.isArray(l.items) && l.items.length ? [["Kalemler", itemsTxt(l)]] : []), ["Yükleme tarihi", esc(dateLabel(l))], ...(postedAt(l,true) ? [["İlan yayın zamanı", esc(postedAt(l,true))]] : [])])}${l.note ? `<p class="detail-note">${esc(l.note)}</p>` : ""}</section>
        <section class="detail-group"><h2>Taşıma bilgileri</h2>${kv([["Araç / kasa", esc(l.veh + " · " + (l.body || "Belirtilmedi"))], ...routeCosts(km, l.from)])}<p class="estimate-note">Taşıma koşullarını yük sahibiyle telefonda veya WhatsApp'ta görüşebilirsin.</p></section>
        <section class="detail-group detail-route"><h2>Güzergâh</h2>${routeMapHTML(l.from, l.to)}</section>
        <section class="detail-group"><h2>Yük sahibi</h2><div class="owner-summary"><span class="owner-avatar" aria-hidden="true">${esc(String(l.owner || (l.uid ? nm(l.uid) : "Yük sahibi")).charAt(0))}</span><div><b>${esc(l.owner || (l.uid ? nm(l.uid) : "Bireysel"))}</b></div></div><div class="detail-actions"><button class="chip" id="pf">Profili gör</button></div></section>
        <div class="detail-actions"><button class="chip" id="sh">Paylaş</button><button class="chip" id="rp">Şikayet et</button>${canBlockListingOwner(l) ? '<button class="chip" id="bk2">Engelle</button>' : ""}</div>
      </div>
      ${contactDockHTML(unavailable,l.mine)}
    </div>`;
    $("#sheetBody").scrollTop = 0;
    syncDetailViewport();
    $("#sheet").classList.add("open");
    roadMapBind($("#sheetBody"),()=>openLoad(id, shared));
    loadDetailPhoto(l);
    $("#close").onclick = closeSheet;
    $("#sh").onclick = () => shareLoad(l);
    $("#call").onclick = () => {
        if (!contactAllowed(l,false,true)) return;
        track("c", l.id);
        callTo(phoneOf(l));
    };
    $("#pf").onclick = () => openProfile({ uid: l.uid, name: l.owner || (l.uid ? nm(l.uid) : "Yük sahibi"), listingId: l.remoteId });
    bindPhoneContact(l, false);
    $("#rp").onclick = () => openReport("l", l.id, l.remoteId);
    if ($("#bk2"))
        $("#bk2").onclick = event => blockListingOwner(l, event.currentTarget);
    if ($("#mg")) $("#mg").onclick = () => {
        if(l._remote)return;
        if (!contactAllowed(l)) return;
        openChat("o" + l.id + "_" + me, l.owner || (l.uid ? nm(l.uid) : "Yük sahibi"), () => true, () => contactAllowed(l));
    };
}

const kv = rows => rows.map(([a, b]) => `<div class="kv"><span>${a}</span><span>${b}</span></div>`).join("");
// EPDK fiyatı detay açıldıktan sonra gelirse mazot satırları yeniden çizmeden eklenir.
let detailRoute = null;
function paintFuelDetail(city) {
    const rows = [...document.querySelectorAll("#sheetBody .kv")], label = row => row.firstElementChild.textContent;
    const distance = rows.find(row => label(row) === "Tahmini mesafe");
    if (detailRoute?.city === city && distance) {
        rows.filter(row => ["Tahmini mazot", "Tek yön hesabı"].includes(label(row))).forEach(row => row.remove());
        distance.insertAdjacentHTML("afterend", kv(routeCosts(detailRoute.km, city).slice(1)));
    }
}
function routeCosts(km, city) {
    detailRoute = {km, city};
    const rows = [["Tahmini mesafe", km ? "≈ " + km + " km" : "Belirtilmedi"]];
    const cost = routeFuel(km, city);
    if (cost) {
        const rate = fuelRate(city);
        const source = rate.panel ? " · Panel fiyatı" : rate.date ? " · " + rate.date.slice(8, 10) + "." + rate.date.slice(5, 7) + " EPDK fiyatı" : "";
        rows.push(["Tahmini mazot", cost], ["Tek yön hesabı", esc(calc.cons + " L/100 km · " + rate.price.toLocaleString("tr-TR", {maximumFractionDigits:2}) + " ₺/L" + source + (calc.disc ? " · %" + calc.disc + " indirimli" : ""))]);
    }
    return rows;
}
function openTruck(id, shared = null) {
    roadMapDispose(true);
    const t = shared || findIt("t",id);
    if (!t) return toast("İlan bulunamadı");
    const unavailable = !availableListing(t,true);
    $("#sheetBody").innerHTML = `<div class="load-detail"><div class="detail-top"><span>Boş araç ilanı</span><button class="chip detail-close" id="close">Kapat ×</button></div><div class="detail-scroll"><section class="detail-summary">${routeTitle(t)}<div class="summary-tags u-mt14"><span class="tag">${esc(t.cap)} ton boş kapasite</span><span class="tag">${esc(dateLabel(t))}</span></div></section>${demoNotice()}<section class="detail-group"><h2>Araç ve taşıyıcı</h2><div class="u-mt10">${kv([["Taşıyıcı", esc(t.who || nm(t.uid))], ["Araç", esc(t.veh + " · " + t.body)], ["Boş kapasite", esc(t.cap) + " ton"], ["Müsait", esc(dateLabel(t))], ...routeCosts(listingDistance(t), t.from), ...(postedAt(t,true) ? [["İlan yayın zamanı", esc(postedAt(t,true))]] : [])])}</div>${t.note ? `<p class="detail-note">${esc(t.note)}</p>` : ""}</section><section class="detail-group detail-route"><h2>Güzergâh</h2>${routeMapHTML(t.from,t.to)}</section><div class="chips u-mt14"><button class="chip" id="pf">Profili gör</button>${t._remote ? '<button class="chip" id="sh">Paylaş</button>' : ""}<button class="chip" id="rp">Şikayet et</button>${canBlockListingOwner(t) ? '<button class="chip" id="bk2">Engelle</button>' : ""}</div></div>${contactDockHTML(unavailable,t.mine)}</div>`;
    syncDetailViewport();
    $("#sheet").classList.add("open");
    roadMapBind($("#sheetBody"),()=>openTruck(id, shared));
    $("#close").onclick = closeSheet;
    if ($("#mg")) $("#mg").onclick = () => { if(t._remote)return; if(contactAllowed(t,true)) openChat("t" + id, t.who || nm(t.uid),null,()=>contactAllowed(t,true)); };
    $("#call").onclick = () => { if(contactAllowed(t,true,true)) callTo(phoneOf(t)); };
    $("#pf").onclick = () => openProfile({ uid: t.uid, name: t.who || nm(t.uid), listingId: t.remoteId });
    if (t._remote && $("#sh")) $("#sh").onclick = () => shareLoad(t, true);
    bindPhoneContact(t, true);
    $("#rp").onclick = () => openReport("t", t.id, t.remoteId);
    if ($("#bk2"))
        $("#bk2").onclick = event => blockListingOwner(t, event.currentTarget);
}

// Gerçek ilanlarda numara yalnız sunucudaki izinli iletişim fonksiyonundan alınır.
function bindPhoneContact(item, isTruck) {
    if (nakgoMarket.guest() && $("#wa")) { $("#call").onclick = $("#wa").onclick = () => nakgoMarket.requireAccount(); return; }
    if (!nakgoMarket.active() || !item._remote || !$("#wa")) return;
    const go = async channel => {
        if (!availableListing(item, isTruck)) return toast("İlanın süresi doldu");
        const account = nakgoMarket.token();
        try {
            const raw = await nakgoAuth.listingContact(item.remoteId, channel);
            if (account !== nakgoMarket.token()) return;
            // Sunucu, hesap başına telefon görüntüleme sınırı aşılınca numara yerine boş (null) döner.
            if (raw === null) return toast("Telefon görüntüleme sınırına ulaştın. Biraz sonra tekrar dene.");
            const n = normalizeListingPhone(raw);
            if (!n) return toast("Bu ilanda paylaşılan bir telefon numarası yok.");
            if (!isTruck) track("c", item.id);
            window.location.href = channel === "call" ? "tel:" + n : "https://wa.me/" + n.slice(1);
        } catch (e) { toast("İlan veya iletişim izni artık geçerli değil"); }
    };
    $("#call").onclick = () => go("call");
    $("#wa").onclick = () => go("whatsapp");
}

function contactDockHTML(unavailable=false,mine=false) {
    const phoneDock=(off,note)=>'<div class="contact-dock dual-contact phone-contact">'+(note?'<p class="contact-unavailable" role="status">'+note+'</p>':'')+'<button class="btn contact-call" id="call" '+off+'><span>'+uiIcon("phone")+' Ara</span></button><button class="btn wa-btn" id="wa" '+off+'><span><img class="wa-glyph" src="icons/whatsapp-glyph-white.svg" alt="" width="20" height="20"> WhatsApp</span></button></div>';
    if(nakgoMarket.guest())return phoneDock(unavailable?'disabled':'',unavailable?'Bu ilan kapalı veya süresi dolmuş.':'Aramak veya WhatsApp\'tan yazmak için ücretsiz kayıt ol ya da giriş yap.');
    // Nakliyede en yaygın dolandırıcılık kapora/ön ödeme istemek; iletişimden hemen önce hatırlatılır.
    if(nakgoMarket.active())return phoneDock(unavailable||mine?'disabled':'',unavailable?'Bu ilan kapalı veya süresi dolmuş.':mine?'':'<b>Güvenliğin için:</b> Yük teslim edilmeden kapora, ön ödeme veya teminat parası gönderme.');
    const badge=isPrem()?"":'<b class="pm">Premium</b>';
    return `<div class="contact-dock dual-contact">${unavailable?'<p class="contact-unavailable" role="status">Bu ilan kapalı veya süresi dolmuş. Yeni görüşme başlatılamaz.</p>':""}<button class="btn contact-call" id="call" ${unavailable?"disabled":""}><span>${uiIcon("phone")} Ara</span>${badge}</button><button class="btn alt" id="mg" ${unavailable?"disabled":""}><span>${uiIcon("message")} Mesaj gönder</span>${badge}</button></div>`;
}
