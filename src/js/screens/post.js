/**
 * İlan oluşturma ekranı
 * Klasik uygulama kapsamında yüklenir; sıra tools/project.js içinde tanımlıdır.
 */

function postValues() {
    const truck = postMode === "truck";
    return {
        from: $("#f").value, to: $("#t").value, fromD: ($("#fd")||{}).value||"", toD: ($("#td")||{}).value||"", veh: $("#v").value,
        body: $(truck ? "#bd" : "#b").value, ...(truck ? parsePostDate($('#d').value) : {date:'',time:'',dateText:$('#d').value.trim()}), note: $("#n").value.trim().slice(0,1000),
        ...(truck ? {cap: +$("#w").value} : {ton: $("#w").validity?.badInput ? NaN : $("#w").value === "" ? null : +$("#w").value, cargo: $("#c").value.trim().slice(0,120)}),
        ...($("#post-phone") ? {phone: $("#post-phone").value, contactConsent: true} : {})
    };
}

// Gerçek hesapta ilan telefonu zorunludur; ilanı bu bilgiyle yayınlamak numaranın gösterilmesine izin sayılır.
function listingContactFields() {
    if (!nakgoMarket.active()) return "";
    const s = nakgoAuth.snapshot(), suggested = s.profile && s.profile.phone ? s.profile.phone : "";
    return `<label for="post-phone">İletişim telefonu</label><input id="post-phone" type="tel" inputmode="tel" maxlength="32" required placeholder="05xx xxx xx xx" value="${esc(suggested)}"><p class="field-note">Numaran ilanda kayıtlı kullanıcılara Ara ve WhatsApp için gösterilir.</p>`;
}
// İlçe isteğe bağlıdır; liste seçili şehre göre yenilenir.
const districtField = id => `<label>İlçe (isteğe bağlı)</label><select id="${id}"></select>`;
function bindDistricts() {
    for (const [c, d] of [["f", "fd"], ["t", "td"]]) {
        const city = $("#" + c), sel = $("#" + d);
        if (!city || !sel) continue;
        const fill = () => { sel.innerHTML = '<option value="">Tüm ilçeler</option>' + (DISTRICTS[city.value] || []).map(x => `<option>${esc(x)}</option>`).join(""); };
        city.onchange = fill; fill();
    }
}

function renderPost(m) {
        if(nakgoMarket.guest()) {
            m.innerHTML='<div class="empty">İlan vermek için ücretsiz kayıt ol veya giriş yap.<br><button class="chip u-mt12" id="post-signin">Kayıt ol / Giriş yap</button></div>';
            $('#post-signin').onclick=()=>nakgoMarket.requireAccount();
            return;
        }
        postImg = "";
        const opt = a => a.map(c => `<option>${c}</option>`).join("");
        const PS = `<div class="seg"><button data-pm="load" class="${postMode === "load" ? "on" : ""}">Yük ilanı</button><button data-pm="truck" class="${postMode === "truck" ? "on" : ""}">Boş araç ilanı</button></div>`;
        const pb = () => m.querySelectorAll("[data-pm]").forEach(b => b.onclick = () => {
            capturePostDraft();
            postMode = b.dataset.pm;
            try { localStorage.setItem("ng-post-mode",postMode); } catch(e) { }
            render();
        });
        if (postMode === "truck") {
            m.innerHTML = PS + `<label>Nereden</label><select id="f">${opt2(cities, "İstanbul")}</select>${districtField("fd")}<label>Nereye</label><select id="t">${opt2(cities, "Ankara")}</select>${districtField("td")}<div class="row"><div><label>Araç tipi</label><select id="v">${opt(vehicles)}</select></div><div><label>Boş kapasite (ton)</label><input id="w" type="number" min="0" step="any" inputmode="decimal" value="10"></div></div><label>Kasa tipi</label><select id="bd">${opt(bodies)}</select><label>Müsait olduğun tarih</label><input id="d" type="text" maxlength="32" required><label>Not (isteğe bağlı)</label><textarea id="n" maxlength="1000" rows="3"></textarea>${listingContactFields()}<button class="btn" id="go">Boş aracı yayınla</button>`;
            pb();
            bindDistricts();
            const publishButton = $("#go");
            publishButton.onclick = async () => {
                if(appSettings.maintenance)return toast("Bakım sırasında ilan yayımlanamaz.");
                if (tab !== "post" || $("#go") !== publishButton) return;
                if(publishButton.disabled)return;
                if(nakgoMarket.active()) {
                    const value=postValues(), error=postError(value,true)||v1TonError($("#w").value); if(error)return toast(error);
                    publishButton.disabled=true;
                    try {await nakgoMarket.create(value,true);} catch(e){publishButton.disabled=false;toast(nakgoAuth.message(e));return;}
                } else if (!postTruck({ ...postValues(), id: "t" + Date.now(), who: myCar.displayName || myName || "Ben", rate: "Yeni" })) return;
                const cleared = clearPostDraft('truck');
                if(nakgoMarket.active() && (tab!=='post'||$('#go')!==publishButton)){toast('Boş araç ilanı yayınlandı');return;}
                F = F0(); q = ""; nearOn = false;
                mode = "truck";
                tab = "list";
                setNav();
                render();
                toast(cleared ? "Boş araç ilanı yayınlandı" : "İlan yayınlandı; eski taslak cihazdan temizlenemedi.");
            };
            initPostWizard(m);
            return;
        }
        m.innerHTML = PS + `<label>Nereden</label><select id="f">${opt2(cities, "İstanbul")}</select>${districtField("fd")}
    <label>Nereye</label><select id="t">${opt2(cities, "Ankara")}</select>${districtField("td")}
    <label>Yük cinsi</label><input id="c" maxlength="120" placeholder="Örn. Paletli gıda">
    <div class="row"><div><label for="w">Tonaj (isteğe bağlı)</label><input id="w" type="number" min="0" step="any" inputmode="decimal" placeholder="Ton"></div>
    <div><label>Araç tipi</label><select id="v">${opt(vehicles)}</select></div></div>
    <div class="row"><div><label>Kasa tipi</label><select id="b">${opt(bodies)}</select></div>
    </div>
    <label for="d">Yükleme tarihi</label><div class="load-date-field"><input id="d" type="text" maxlength="32" required><button class="chip" id="d-today" type="button">Bugün</button></div>
    <label>Not (isteğe bağlı)</label><textarea id="n" maxlength="1000" rows="3" placeholder="Yükleme saati, özel koşullar"></textarea>
    <label>Yük kalemleri (isteğe bağlı)</label><div id="its"></div><button class="chip u-mt8" id="addit" type="button">+ Kalem ekle</button><label>Fotoğraf (isteğe bağlı)</label><div class="u-flex-aic-g10"><button class="chip" id="ph" type="button">Fotoğraf ekle</button><span id="phs"></span></div>${listingContactFields()}<button class="btn" id="go">İlanı yayınla</button>`;
        pb();
        bindDistricts();
        itemsUI();
        // "Bugün" seçilince yükleme metni Bugün olur; ilan listede "Bugün yükleniyor" rozetiyle görünür.
        $("#d-today").onclick = () => { const d = $("#d"); d.value = "Bugün"; capturePostDraft(); d.focus(); };
        const publishButton = $("#go");
        publishButton.onclick = async () => {
                if(appSettings.maintenance)return toast("Bakım sırasında ilan yayımlanamaz.");
            if (tab !== "post" || $("#go") !== publishButton) return;
            const l = { ...postValues(), id: Date.now(), note: $("#n").value.trim().slice(0,1000), owner: myCar.displayName || myName || "Ben" };
            if (myCar.phone)
                l.phone = myCar.phone;
            if (postImg)
                l.img = postImg;
            const its = [...document.querySelectorAll("#its .itrow")].map(w => ({ n: w.querySelector("[data-in]").value.trim().slice(0, 40), q: +w.querySelector("[data-iq]").value, u: w.querySelector("[data-iu]").value })).filter(x => x.n).slice(0, 6);
            if (its.length)
                l.items = its;
            const error = postError(l) || (nakgoMarket.active() ? v1TonError($("#w").value) : "");
            if (error) return toast(error);
            if(publishButton.disabled)return;
            if(nakgoMarket.active()) {
                publishButton.disabled=true;
                try {await nakgoMarket.create(l);} catch(e){publishButton.disabled=false;toast(nakgoAuth.message(e));return;}
            } else {
            Object.assign(l,{ts:Date.now()});
            if (cloud) {
                l.uid = me;
                l.ts = Date.now();
                delete l.owner;
                dbw(db.doc("loads/" + l.id).set(l));
            }
            if (!cloud)
                l.mine = true;
            loads.unshift(l);
            if (!save()) return;
            }
            postImg = "";
            const cleared = clearPostDraft('load');
            if(nakgoMarket.active() && (tab!=='post'||$('#go')!==publishButton)){toast('İlan yayınlandı');return;}
            F = F0(); q = ""; nearOn = false;
            mode = "load";
            tab = "list";
            setNav();
            render();
            toast(cleared ? "İlan yayınlandı" : "İlan yayınlandı; eski taslak cihazdan temizlenemedi.");
        };
        initPostWizard(m);
}
