/**
 * Eski host bağlantısı
 * Mevcut ortak veri bağdaştırıcısı; normal PWA yayını yerel demo olarak çalışır.
 */
// ===== Bulut katmanı =====
// Ortak veritabanı: yazma yardımcıları, okunan verinin duruma çevrilmesi, olay izleme, bulut başlatma.

const dbw = p => p.then(() => true).catch(() => { toast("Kayıt eşitlenemedi. Bağlantını ve erişimini kontrol edip tekrar dene."); return false; });

function rebuild() {
    if (!cloud) return;
    const previous = [...offers, ...incoming];
    offers = [];
    incoming = [];
    allO.forEach(od => {
        const L = loads.find(x => x.id === od.loadId) || normalizeListing(od.listing) || previous.find(x => x.loadId === od.loadId) || {id:od.loadId,from:"İlan kaldırıldı",to:"Güzergâh kaydı yok",cargo:"",uid:od.ownerUid||""};
        const B = String(od.bidder);
        const o = { ...L, offer: +od.offer || 0, status: ["wait", "ok", "counter", "no"].includes(od.status) ? od.status : "wait", counter: +od.counter || 0, loadId: L.id, bidder: B, ownerUid: od.ownerUid || "", stage: Math.min(3, Math.max(0, +od.stage || 0)), ots: +od.ts || 0, doneAt: +od.doneAt || 0 };
        if (B === me)
            offers.push(o);
        else if (L.uid && L.uid === me && !blocked.includes(B))
            incoming.push(o);
    });
}

function track(t, id) {
    if (!cloud)
        return;
    const l = loads.find(x => x.id === id);
    if (!l || !l.uid || l.uid === me)
        return;
    const k = t + "_" + id;
    if (tracked.has(k))
        return;
    tracked.add(k);
    db.doc("events/" + k + "_" + me).set({ t, loadId: id, uid: me, ts: Date.now() }).catch(() => { });
}

function untrack(t, id) {
    if (!cloud)
        return;
    const k = t + "_" + id;
    tracked.delete(k);
    db.doc("events/" + k + "_" + me).delete().catch(() => { });
}

// Ortak kayıttan gelen değişiklikleri önbelleğe al; tercihleri geri gönderme.
function refreshCloudState() {
    save(false);
    soft();
}

async function initCloud() {
    try {
        if (!window.claude || !claude.use)
            return;
        const [d, u] = await Promise.all([claude.use("db"), claude.use("user")]);
        if (!d || !u)
            return;
        me = await u.id();
        if (!me)
            return;
        db = d;
        cloud = true;
        loaded = false;
        myName = String((await u.me()).name || "");
        names[me] = myName || "Ben";
        const ts = (a, b) => (b.ts || 0) - (a.ts || 0) || String(a.id).localeCompare(String(b.id), "tr", { numeric: true });
        const who = async (list) => {
            const ids = [...new Set(list.filter(Boolean))].filter(i => !names[i]);
            if (!ids.length)
                return;
            const pr = await u.profiles(ids);
            ids.forEach(i => names[i] = String((pr[i] && pr[i].name) || "") || "Kullanıcı");
            soft();
        };
        db.collection("loads").onSnapshot(sn => {
            loads = sn.docs.map(x => normalizeListing(x.data())).filter(Boolean).sort(ts);
            who(loads.map(l => l.uid));
            rebuild();
            loaded = true;
            refreshCloudState();
            deep();
        }, () => {
            loaded = true;
            soft();
        });
        db.collection("trucks").onSnapshot(sn => {
            trucks = sn.docs.map(x => normalizeListing(x.data())).filter(Boolean).sort(ts);
            who(trucks.map(t => t.uid));
            refreshCloudState();
        }, () => { });
        db.collection("offers").onSnapshot(sn => {
            allO = sn.docs.map(x => x.data());
            rebuild();
            refreshCloudState();
        }, () => { });
        let first = true;
        db.collection("carriers").onSnapshot(sn => {
            carriers = {};
            sn.docs.forEach(x => {
                const v = x.data();
                carriers[x.id] = { displayName: String(v.displayName || "").slice(0,60), city: String(v.city || "").slice(0,40), about: String(v.about || "").slice(0,200), phone: String(v.phone || "").slice(0, 20), ok: v.ok === true, lic: String(v.lic || ""), src: !!v.src, kb: !!v.kb, ruh: !!v.ruh, docs: { src: !!(v.docs && v.docs.src), kb: !!(v.docs && v.docs.kb), ruh: !!(v.docs && v.docs.ruh) } };
            });
            if (first) {
                if (carriers[me])
                    myCar = { ...carriers[me] };
                first = false;
            }
            who(Object.keys(carriers));
            refreshCloudState();
        }, () => { });
        admin = await u.isOwner();
        db.collection("events").onSnapshot(sn => {
            events = sn.docs.map(x => {
                const v = x.data();
                return { t: String(v.t || ""), loadId: +v.loadId || 0, uid: String(v.uid || ""), ts: +v.ts || 0 };
            });
            soft();
        }, () => { });
        if (admin)
            db.collection("reports").onSnapshot(sn => {
                reports = sn.docs.map(x => ({ k: x.id, ...clean(x.data()) }));
                refreshCloudState();
            }, () => { });
        db.collection("ratings").onSnapshot(sn => {
            rates = sn.docs.map(x => {
                const v = x.data();
                return { k: x.id, to: String(v.to || ""), by: String(v.by || ""), stars: Math.min(5, Math.max(1, +v.stars || 1)), text: String(v.text || ""), ts: +v.ts || 0 };
            });
            refreshCloudState();
        }, () => { });
        db.collection("approvals").onSnapshot(sn => {
            appr = {};
            sn.docs.forEach(x => {
                appr[x.id] = x.data().ok === true;
            });
            soft();
        }, () => { });
        try {
            const pd = await db.doc("premium/" + me).get();
            if (pd.exists) {
                const v = pd.data();
                prem = { until: +v.until || 0, plan: String(v.plan || "") };
            }
        }
        catch (e) { }
        const ps = await db.doc("data/users/" + me + "/prefs").get();
        if (ps.exists) {
            const v = ps.data();
            favs = Array.isArray(v.favs) ? v.favs.map(String) : [];
            if (v.calc)
                calc = { ...calc, ...v.calc };
            alerts = Array.isArray(v.alerts) ? v.alerts.slice(0, 20) : [];
            blocked = Array.isArray(v.blocked) ? v.blocked.map(String).slice(0, 200) : [];
        }
        lastP = JSON.stringify({ favs, calc, alerts, blocked });
        refreshCloudState();
    }
    catch (e) { }
}

// Supabase Auth is deliberately independent of the legacy host and demo records.
// The pinned official browser SDK owns PKCE, session refresh and sign-out.
const nakgoAuth = (() => {
    let client = null, revision = 0, started = false, retryTimer = null, retryCount = 0;
    const state = {enabled:false, ready:false, checked:false, user:null, profile:null, recovery:false, error:''};
    // Açılış kontrolü: hesap ayarı gelene kadar cihazdaki demo veri gösterilmez (ekranda anlık eski ilan görünmesin).
    // Ayar alınamazsa veya dosyadan açılan demoda bekleme biter; davranış öncekiyle aynıdır.
    let booting = typeof location !== 'undefined' && location.protocol !== 'file:';
    const endBoot = () => { if (!booting) return; booting = false; if (typeof render === 'function') render(); };
    const snapshot = () => ({...state, user:state.user ? {...state.user} : null, profile:state.profile ? {...state.profile} : null});
    // Hesaptaki tür (Yük sahibi/Taşıyıcı) cihazdaki tanıtım seçimine üstün gelir; ilan formu kendi seçilmiş türünü korur.
    const syncRole = () => {
        const type = state.profile?.account_type;
        if (!['owner','carrier'].includes(type) || typeof role === 'undefined' || role === type) return;
        role = type;
        try { localStorage.setItem('yy-role', type); if (!localStorage.getItem('ng-post-mode')) postMode = type === 'owner' ? 'load' : 'truck'; } catch {}
    };
    const changed = () => { syncRole(); if (typeof nakgoMarket !== 'undefined') nakgoMarket.sync(snapshot()); if (tab === 'me' || tab === 'own' || (typeof ADMIN_HOST !== 'undefined' && ADMIN_HOST)) render(); };
    const message = error => ({
        invalid_credentials:'E-posta veya şifre doğru değil.',
        wrong_current_password:'Mevcut şifren doğru değil.',
        email_not_confirmed:'Giriş yapmadan önce e-postandaki doğrulama bağlantısını aç.',
        over_email_send_rate_limit:'E-posta sınırına ulaşıldı. Bir süre sonra tekrar dene.',
        over_request_rate_limit:'Çok sık deneme yapıldı. Bir süre sonra tekrar dene.',
        email_address_not_authorized:'Test ortamı şu an yalnız proje ekibinin e-posta adreslerine gönderim yapabiliyor.',
        weak_password:'Daha güçlü bir şifre seç.',
        same_password:'Önceki şifrenden farklı bir şifre seç.',
        password_too_short:'Şifre en az 10 karakter olmalı.',
        conflict:'İlan başka bir yerde değişti; güncel hâli yüklendi, yeniden dene.',
        create_uncertain:'Bağlantı kesildiği için ilanın yayınlanıp yayınlanmadığı doğrulanamadı. İlanlarım\'ı yenileyip kontrol et.',
        '54000':'Aynı anda en fazla 10 yayında ilanın olabilir. Birini kapatıp tekrar dene.',
        otp_expired:'Bağlantının süresi dolmuş veya daha önce kullanılmış. Yeni bağlantı iste.',
        flow_state_not_found:'Bağlantıyı isteği başlattığın tarayıcıda aç veya yeni bağlantı iste.',
        bad_code_verifier:'Bu bağlantı tarayıcıdaki sıfırlama isteğiyle eşleşmiyor. Buradan yeni bağlantı iste ve en son gelen e-postayı kullan.'
    }[error?.code] || 'İşlem tamamlanamadı. Bağlantını kontrol edip tekrar dene.');
    const configOK = c => c?.enabled === true && /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(c.url) && /^sb_publishable_[A-Za-z0-9_-]{16,200}$/.test(c.publishableKey);
    // Chrome/WebView < 103 has no AbortSignal.timeout; without this the config request throws and sign-in stays hidden.
    const timeoutSignal = ms => {
        if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
        if (typeof AbortController === 'undefined') return undefined;
        const controller = new AbortController(); setTimeout(() => controller.abort(), ms); return controller.signal;
    };
    const requireClient = () => { if (!client || !state.ready) throw Error('Auth unavailable'); return client; };
    const redirectTo = () => new URL('/', location.origin).href;

    // ===== API sürümü (B3-d) =====
    // Tek karar noktası. 'auto': sunucu api.status_v1 ile "açık" derse v1, aksi hâlde v0. 'v0': her zaman v0.
    // /api/auth/config yanıtındaki isteğe bağlı "api":"v0" alanı 'auto'yu geçersiz kılar (acil geri dönüş).
    // Sürüm oturum başına bir kez belirlenir; hesap değişince ve sayfa yenilenince yeniden. Yönetici çağrıları v0'da kalır.
    const API_PREFERENCE = 'auto';
    let apiPreference = API_PREFERENCE, apiMode = null, apiProbe = null;
    const resetApi = () => { apiMode = null; apiProbe = null; };
    const callV1 = (fn, args) => client.schema('api').rpc(fn, args);
    const withTimeout = (work, ms) => { let t; return Promise.race([work, new Promise((_, fail) => { t = setTimeout(() => fail(Error('timeout')), ms); })]).finally(() => { if (typeof clearTimeout === 'function') clearTimeout(t); }); };
    // 'v0' biliniyorsa eşzamanlı döner (v0 yolu bugünkü zamanlamayla çalışır); sorgu sürerken Promise.
    function apiVersion() {
        if (apiPreference !== 'auto' || !client || typeof client.schema !== 'function') return 'v0';
        if (apiMode) return apiMode;
        if (!apiProbe) {
            // Şema açık değilse (son aşamaya kadar), fonksiyon yoksa, ağ hatası ya da 15 sn zaman aşımında v0.
            const probe = apiProbe = withTimeout(callV1('status_v1', {}), 15000)
                .then(r => !r.error && r.data?.data?.enabled === true ? 'v1' : 'v0', () => 'v0');
            probe.then(mode => { if (apiProbe === probe) apiMode = mode; });
        }
        return apiProbe;
    }
    // v1 hata anahtarı → bugünkü (v0) hata kodu; ekran mesajları değişmez. v1'in hiç çalışmadığı kesin hatalar v1Absent.
    const V1_CODES = {limit_reached:'54000', invalid_argument:'22023', invalid_cursor:'22023', not_found:'42501', auth_required:'42501', account_unverified:'42501',
        account_suspended:'42501', not_allowed:'42501', conflict:'conflict', internal_error:'XX000'};
    function v1Error(e) {
        const key = e?.hint === 'nakgo.api' ? String(e.message || '') : '';
        return Object.assign(Error(key || e?.message || 'API error'), {code:V1_CODES[key] || e?.code || '', apiKey:key,
            v1Absent:key === 'api_disabled' || e?.code === 'PGRST106' || e?.code === 'PGRST202'});
    }
    // v1 çağrısı: yanıtın kendisini ({data} ya da {data,page}) döner; hesap değiştiyse sonuç kullanılmaz.
    async function v1(fn, args, account = null) {
        const r = await callV1(fn, args);
        if (r.error) throw v1Error(r.error);
        if (account && (account.revision !== revision || state.user?.id !== account.id)) throw Error('Account changed');
        return r.data;
    }
    // v1 açıksa onu dener. v1'in hiç çalışmadığı kesin hatada (kapalı, şema ya da fonksiyon yok) aynı isteği bir kez v0 ile
    // yapar ve oturumun kalanında v0'da kalır. Ağ hatası/zaman aşımı v0'a devredilmez: yazma iki kez yapılmasın.
    function via(onV1, onV0) {
        const mode = apiVersion();
        if (mode === 'v0') return onV0();
        return Promise.resolve(mode).then(m => m !== 'v1' ? onV0() : onV1().catch(e => {
            if (!e?.v1Absent) throw e;
            apiProbe = null; apiMode = 'v0';
            return onV0();
        }));
    }
    const cursorOf = before => before === null ? null : String(before);
    const profileRow = (p, id) => p ? {id, ...p} : null;
    // Aynı içerik yeniden gönderilirse (ör. ağ hatası sonrası) aynı istek kimliği: sunucu ikinci ilanı açmaz.
    // uncertainKey: o içerikle yapılan bir v1 denemesinin sonucu belirsiz (yanıt alınamadı). Aynı içerik v0'a devredilmez
    // (v0'da tekrar koruması yok, ilan iki kez açılabilirdi); yalnız v1 ile aynı kimlikle yeniden denenebilir.
    let createKey = '', createId = '', uncertainKey = '';
    function requestId() {
        const c = typeof crypto !== 'undefined' ? crypto : null;
        if (c?.randomUUID) return c.randomUUID();
        const b = c?.getRandomValues ? c.getRandomValues(new Uint8Array(16)) : Uint8Array.from({length:16}, () => Math.floor(Math.random() * 256));
        b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
        const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
        return h.slice(0,8) + '-' + h.slice(8,12) + '-' + h.slice(12,16) + '-' + h.slice(16,20) + '-' + h.slice(20);
    }

    // A network failure is not a sign-out: keep the stored session and verify again later.
    const retryable = e => !!e && (e.name === 'AuthRetryableFetchError' || e.status === 0 || e.status >= 500 || e instanceof TypeError);
    function retrySync() {
        if (retryTimer || !client) return;
        const delay = [2000,5000,15000,30000,60000][Math.min(retryCount++,4)];
        retryTimer = setTimeout(() => { retryTimer = null; sync().catch(error => { state.error = message(error); changed(); }); }, delay);
    }
    function retryNow() { if (!retryTimer) return; clearTimeout(retryTimer); retryTimer = null; sync().catch(error => { state.error = message(error); changed(); }); }
    async function sync() {
        const current = ++revision;
        const {data:{session}, error:sessionError} = await client.auth.getSession();
        if (sessionError) throw sessionError;
        if (current !== revision) return;
        if (!session) { state.user=null; state.profile=null; state.recovery=false; state.checked=true; changed(); return; }
        // Never use the locally cached user as proof of a valid identity.
        const {data, error} = await client.auth.getUser();
        if (error) {
            if (current===revision) {
                if (retryable(error)) { if (state.user?.id !== session.user?.id) {state.user=null;state.profile=null;} retrySync(); }
                else {state.user=null;state.profile=null;}
            }
            throw error;
        }
        if (current !== revision) return;
        retryCount = 0; clearTimeout(retryTimer); retryTimer = null;
        const user = data.user;
        if (state.user?.id !== user.id) resetApi();
        state.user = {id:user.id, email:user.email || ''};
        state.profile = null; state.checked=true; changed();
        // Password recovery needs a verified identity, not a successful profile query.
        if (state.recovery) { state.error=''; changed(); return; }
        const welcome = document.getElementById?.('onb');
        if (welcome?.classList.contains('ob-welcome')) {
            welcome.style.display = 'none';
            try { localStorage.setItem('yy-onb', '1'); } catch (e) { }
        }
        let result = await via(async () => ({data:profileRow((await v1('profile_v1',{})).data, user.id)}),
            () => client.from('profiles').select('id,display_name,account_type,city,about,phone').eq('id',user.id).maybeSingle());
        if (result.error) throw result.error;
        if (!result.data) {
            const metadata = user.user_metadata || {};
            const profile = {id:user.id, display_name:String(metadata.display_name || metadata.full_name || '').trim().slice(0,60), account_type:['carrier','owner'].includes(metadata.account_type) ? metadata.account_type : null};
            result = await via(async () => {
                const changes = {display_name:profile.display_name, ...(profile.account_type ? {account_type:profile.account_type} : {})};
                return {data:profileRow((await v1('profile_update_v1',{p_changes:changes})).data, user.id)};
            }, async () => {
                let r = await client.from('profiles').insert(profile).select('id,display_name,account_type,city,about,phone').single();
                if (r.error?.code === '23505') r = await client.from('profiles').select('id,display_name,account_type,city,about,phone').eq('id',user.id).single();
                return r;
            });
            if (result.error) throw result.error;
        }
        if (current !== revision) return;
        state.profile = result.data;
        state.error = '';
        changed();
    }

    function loadSDK() {
        return new Promise((resolve,reject) => {
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/dist/umd/supabase.js';
            script.integrity = 'sha384-BWcjm9OdFth9TbhCxZPdm+gAOUMAzQy9nmTs12ioXdCcbVnJaPMn+fMUoQCLt60R';
            script.crossOrigin = 'anonymous'; script.referrerPolicy = 'no-referrer'; script.async = true;
            const timer = setTimeout(() => { script.remove(); reject(Error('SDK timeout')); },15000);
            script.onload = () => { clearTimeout(timer); window.supabase?.createClient ? resolve() : reject(Error('SDK unavailable')); };
            script.onerror = () => { clearTimeout(timer); script.remove(); reject(Error('SDK unavailable')); };
            document.head.appendChild(script);
        });
    }

    async function init() {
        if (started) return;
        if (typeof window === 'undefined' || !window.fetch) return endBoot();
        started = true;
        // Capture the callback before the SDK consumes its code and changes the URL.
        const address = new URL(location.href);
        const fragment=new URL('/?'+address.hash.slice(1),location.origin).searchParams;
        let recoveryReturn=address.searchParams.get('auth')==='recovery';
        try {
            const requested=Number(localStorage.getItem('ng-recovery-request'));
            if ((address.searchParams.has('code')||fragment.has('sb')||fragment.has('error')) && requested>0 && Date.now()-requested<3600000) recoveryReturn=true;
        } catch(e) { }
        const callbackError=address.searchParams.has('error') || address.searchParams.has('error_code') || fragment.has('error') || fragment.has('error_code');
        const showReturn = () => {
            tab='me'; setNav(); changed();
            const onb=$('#onb'); if(onb)onb.style.display='none';
            if(state.ready) {
                openAuth(state.recovery&&state.user?'password':'recover');
                const feedback=$('#account-feedback'); if(feedback)feedback.textContent=state.error;
            }
        };
        try {
            let response = null;
            // Slow mobile starts must not leave a signed-in user in guest mode for the whole visit.
            for (const wait of [0,1500,4000]) {
                if (wait) await new Promise(done => setTimeout(done, wait));
                try { response = await window.fetch('/api/auth/config', {cache:'no-store', signal:timeoutSignal(8000)}); }
                catch (error) { response = null; endBoot(); continue; }
                if (response.ok || response.status < 500) break;
            }
            if (!response?.ok) return endBoot();
            const config = await response.json();
            if (!configOK(config)) return endBoot();
            if (config.api === 'v0') apiPreference = 'v0';
            booting = false; state.enabled = true; state.marketplace = config.marketplaceEnabled === true; changed();
            await loadSDK();
            client = window.supabase.createClient(config.url,config.publishableKey, {auth:{
                flowType:'pkce', persistSession:true, autoRefreshToken:true, detectSessionInUrl:true,
                experimental:{appendPkceFlowIdToRedirects:true},
                storageKey:'ng-auth-'+new URL(config.url).hostname.split('.')[0]
            }});
            if(typeof startAppSettings==="function"&&typeof client.rpc==="function"&&typeof document.addEventListener==="function")startAppSettings(signal=>client.rpc('nakgo_app_settings',{}).abortSignal(signal));
            client.auth.onAuthStateChange((event) => {
                if (event === 'SIGNED_OUT') {
                    resetApi(); revision++; state.user=null; state.profile=null; state.recovery=false; state.error=''; changed();
                }
                if (event === 'PASSWORD_RECOVERY') state.recovery = true;
                // SDK callbacks must not await another SDK auth operation (lock deadlock).
                if (['SIGNED_IN','TOKEN_REFRESHED','USER_UPDATED','PASSWORD_RECOVERY'].includes(event)) setTimeout(() => {
                    sync().then(() => {
                        if (event === 'PASSWORD_RECOVERY' && state.recovery && state.user) { const onb=$('#onb'); if(onb)onb.style.display='none'; openAuth('password'); }
                    }).catch(error => { state.error=message(error); changed(); if(event==='PASSWORD_RECOVERY')showReturn(); });
                },0);
            });
            state.ready = true;
            try { window.addEventListener?.('online', retryNow); document.addEventListener?.('visibilitychange', () => { if (document.visibilityState === 'visible') retryNow(); }); } catch(e) { }
            let googleReturn=false;
            try {googleReturn=sessionStorage.getItem('ng-google-return')==='1';sessionStorage.removeItem('ng-google-return');} catch(e) { }
            if(googleReturn) {tab='me';setNav();}
            if (callbackError) {
                for (const k of ['error','error_code','error_description','code']) address.searchParams.delete(k);
                if(fragment.has('error') || fragment.has('error_code')) {
                    for(const k of ['error','error_code','error_description','code'])fragment.delete(k);
                    address.hash=fragment.toString();
                }
                history.replaceState(history.state,'',address.pathname+address.search+address.hash);
            }
            await sync();
            if(callbackError)state.error=googleReturn ? 'Google ile giriş tamamlanmadı. Yeniden deneyebilirsin.' : 'Doğrulama bağlantısı kullanılamadı. Aynı tarayıcıdan yeni bağlantı iste.';
            changed();
            if(state.recovery&&state.user)showReturn();
            else if(recoveryReturn || (callbackError&&!googleReturn)) {
                if(!state.error)state.error='Sıfırlama oturumu doğrulanamadı. En son e-postadaki bağlantıyı kullan veya buradan yeni bağlantı iste.';
                showReturn();
            } else if(callbackError) {tab='me';setNav();changed();}
        } catch(error) { endBoot(); if(state.enabled) {state.error=message(error); state.checked=!!client; changed(); if(recoveryReturn||callbackError)showReturn();} }
    }

    async function signIn(email,password) {
        const {error} = await requireClient().auth.signInWithPassword({email,password});
        if(error)throw error;
        await sync();
    }
    async function signInGoogle() {
        const auth=requireClient().auth;
        try {
            // This marker restores the account screen only; it never proves identity.
            try {sessionStorage.setItem('ng-google-return','1');} catch(e) { }
            const {error}=await auth.signInWithOAuth({provider:'google',options:{redirectTo:redirectTo()}});
            if(error)throw error;
        } catch(error) {
            try {sessionStorage.removeItem('ng-google-return');} catch(e) { }
            throw error;
        }
    }
    // Yeni şifreler en az 10 karakter (formdaki sınırın kod tarafındaki karşılığı).
    const longEnough = value => { if (typeof value !== 'string' || value.length < 10) throw Object.assign(Error('short password'),{code:'password_too_short'}); };
    async function signUp(email,password,displayName,accountType) {
        longEnough(password);
        const {data,error} = await requireClient().auth.signUp({email,password,options:{
            emailRedirectTo:redirectTo(),data:{display_name:displayName.trim().slice(0,60),account_type:accountType}
        }});
        if(error)throw error;
        if(data.session)await sync();
        return !!data.session;
    }
    async function recover(email) {
        // Navigation hint only. Only the SDK recovery event can authorize a password change.
        try {localStorage.setItem('ng-recovery-request',String(Date.now()));} catch(e) { }
        const {error} = await requireClient().auth.resetPasswordForEmail(email,{redirectTo:redirectTo()});
        if(error)throw error;
    }
    async function password(value) {
        if(!state.recovery || !state.user)throw Error('Recovery session required');
        longEnough(value);
        const {error} = await requireClient().auth.updateUser({password:value});
        if(error)throw error;
        // Keep the recovery gate until sign-out succeeds; do not leave a reset session active.
        await signOut();
    }
    // Girişli kullanıcı şifre değiştirir: önce mevcut şifre aynı hesapla doğrulanır.
    async function changePassword(current,next) {
        const email=state.user?.email;
        if(!email)throw Error('Session required');
        longEnough(next);
        const auth=requireClient().auth;
        const check=await auth.signInWithPassword({email,password:current});
        if(check.error)throw check.error.code==='invalid_credentials'?Object.assign(Error('wrong current'),{code:'wrong_current_password'}):check.error;
        // current_password: Supabase "Require current password" açıkken sunucu da doğrular.
        const {error}=await auth.updateUser({password:next,current_password:current});
        if(error)throw /current password/i.test(error.message||'')?Object.assign(Error('wrong current'),{code:'wrong_current_password'}):error;
    }
    async function signOut() {
        const {error} = await requireClient().auth.signOut({scope:'local'});
        if(error)throw error;
        revision++; state.user=null; state.profile=null; state.recovery=false; state.error=''; changed();
    }
    async function saveProfile(displayName,accountType) {
        if(!state.user)throw Error('Sign in required');
        const values={display_name:displayName.trim().slice(0,60),account_type:accountType};
        const {error} = await via(async()=>{await v1('profile_update_v1',{p_changes:values});return {error:null};},
            ()=>requireClient().from('profiles').update(values).eq('id',state.user.id));
        if(error)throw error;
        await sync();
    }
    async function saveProfileDetails(patch) {
        if(!state.user || !state.profile || state.recovery)throw Error('Profile unavailable');
        const id=state.user.id, current=revision, values={};
        for(const [key,max] of [['display_name',60],['city',40],['about',200],['phone',11]]) {
            if(!Object.prototype.hasOwnProperty.call(patch,key))continue;
            if(typeof patch[key]!=='string' || patch[key].trim().length>max)throw Error('Invalid profile');
            values[key]=patch[key].trim();
        }
        if(!Object.keys(values).length || (values.phone && !/^05[0-9]{9}$/.test(values.phone)))throw Error('Invalid profile');
        const result=await via(async()=>({data:profileRow((await v1('profile_update_v1',{p_changes:values})).data,id)}),
            ()=>requireClient().from('profiles').update(values).eq('id',id).select('id,display_name,account_type,city,about,phone').single());
        if(result.error)throw result.error;
        if(current!==revision || state.user?.id!==id)throw Error('Account changed');
        state.profile=result.data; state.error=''; changed();
    }
    const listingColumns='id,owner_id,kind,from_city,to_city,from_district,to_district,expires_at,vehicle,body,amount,cargo,note,owner_label,available_on,available_until,available_time,loading_text,items,image_data,status,created_at,updated_at,contact_consent';
    const listingFields=['from_city','to_city','from_district','to_district','vehicle','body','amount','cargo','note','available_on','available_until','available_time','loading_text','items','image_data','contact_phone','contact_consent'];
    function listingAccount() {
        if(!state.user || !state.profile || state.recovery)throw Error('Sign in required');
        return {id:state.user.id, revision};
    }
    // v1 ilan öğesi → v0 satır biçimi; ekranlar aynı alanları okur. v1 sahip kimliği vermez: yalnız kendi ilanında bilinir.
    // Liste fotoğraf taşımaz (has_photo); fotoğraf ayrıntıda listingPhoto ile alınır.
    const v0Listing=(x,owner)=>x?{id:x.id,owner_id:x.mine===true?owner:null,kind:x.kind,from_city:x.from?.city,to_city:x.to?.city,
        from_district:x.from?.district??null,to_district:x.to?.district??null,expires_at:x.expires_at,vehicle:x.vehicle,body:x.body,amount:x.amount,cargo:x.cargo,
        note:x.note??'',owner_label:x.owner_label,available_on:x.date?.on??null,available_until:x.date?.until??null,available_time:x.date?.time??'',
        loading_text:x.date?.text??null,items:x.items||[],image_data:x.photo||'',has_photo:x.has_photo===true,status:x.status,created_at:x.created_at,
        updated_at:x.updated_at,revision:Number.isSafeInteger(x.revision)?x.revision:null,contact_consent:x.contact_allowed===true}:null;
    // B10: v1 tonajı yalnız birimiyle kabul eder; uygulamadaki tonaj her zaman ton (formlar "ton" der). v0 birim almaz.
    const withUnit=x=>Object.prototype.hasOwnProperty.call(x,'amount')?{...x,amount_unit:'ton'}:x;
    const v0Alert=a=>({id:a.id,kind:a.kind,from_city:a.from,to_city:a.to,vehicle:a.vehicle,body:a.body,active:a.active,seen_at:a.seen_at,created_at:a.created_at});
    function listingResult(result,account) {
        if(result.error)throw result.error;
        if(account.revision!==revision || state.user?.id!==account.id)throw Error('Account changed');
        return result.data;
    }
    async function listingBlocks(action,id) {
        const account=listingAccount();
        const requests={list:['nakgo_list_listing_owner_blocks',{}],
            add:['nakgo_block_listing_owner',{p_listing_id:id}],remove:['nakgo_unblock_listing_owner',{p_block_id:id}]};
        const [name,args]=requests[action];
        return listingResult(await requireClient().rpc(name,args),account);
    }
    // Signed-out browsing: route and load facts only; contact stays behind an account.
    async function publicListings({before=null}={}) {
        if(before!==null&&(!Number.isSafeInteger(before)||before<1))throw Error('Invalid cursor');
        // Not account data: a sign-out racing this read is harmless; the market discards it if the mode changed.
        const result=await via(async()=>({data:(await v1('listings_v1',{p_cursor:cursorOf(before)})).data.map(x=>v0Listing(x,null))}),
            ()=>requireClient().rpc('nakgo_public_listings',{p_before:before}));
        if(result.error)throw result.error;
        if(state.user)throw Error('Account changed');
        if(!Array.isArray(result.data))throw Error('Invalid listings');
        return result.data;
    }
    async function sharedListing(id) {
        if(!Number.isSafeInteger(id)||id<1)throw Error('Invalid listing');
        const owner=state.user?.id??null, started=revision;
        const row=await withTimeout(via(async()=>{
            try { return v0Listing((await v1('listing_v1',{p_id:id})).data,owner); }
            catch(e) { if(e.apiKey==='not_found')return null; throw e; }
        }, async()=>{
            const {data,error}=await requireClient().rpc('nakgo_public_listings',{p_before:id+1});
            if(error)throw error;
            return data.find(item=>item.id===id)??null;
        }),15000);
        if(started!==revision || (state.user?.id??null)!==owner)throw Error('Account changed');
        return row?.id===id && ['load','truck'].includes(row.kind) ? row : null;
    }
    async function listListings({own=false,before=null}={}) {
        const account=listingAccount();
        if(before!==null&&(!Number.isSafeInteger(before)||before<1))throw Error('Invalid cursor');
        if(apiVersion()!=='v0')return via(async()=>{
            const result=own?await v1('my_listings_v1',{p_cursor:cursorOf(before)},account):await v1('listings_v1',{p_cursor:cursorOf(before)},account);
            return result.data.map(x=>{
                const row=v0Listing(x,account.id);
                if(!own||!row)return row;
                // Match the owner-only v0 projection without exposing extra fields.
                const {owner_label,contact_consent,...visible}=row;
                return visible;
            });
        },()=>listListings({own,before}));
        const client=requireClient();
        if(own&&typeof client.rpc==='function'){
            const result=await client.rpc('nakgo_my_listings',{p_before:before});
            if(result.error?.code!=='PGRST202')return listingResult(result,account);
        }
        let query=client.from('listings').select(listingColumns).order('id',{ascending:false}).limit(50);
        if(own)query=query.eq('owner_id',account.id);
        else query=query.eq('status','active');
        if(before!==null) {
            if(!Number.isSafeInteger(before)||before<1)throw Error('Invalid cursor');
            query=query.lt('id',before);
        }
        return listingResult(await query,account);
    }
    async function createListing(input) {
        const account=listingAccount();
        if(!['load','truck'].includes(input?.kind))throw Error('Invalid kind');
        const values={kind:input.kind,owner_label:String(state.profile.display_name||'NakGo kullanıcısı').trim().slice(0,60)};
        for(const key of listingFields)if(Object.prototype.hasOwnProperty.call(input,key))values[key]=input[key];
        // owner_label sunucuda profilden konur; v1 göndermeyi kabul etmez.
        if(values.kind==='load' && values.amount==null)delete values.amount;
        const {owner_label,...listing}=values,key=account.id+'\n'+JSON.stringify(listing);
        return via(async()=>{
            if(key!==createKey){createKey=key;createId=requestId();}
            try{
                const r=await v1('listing_create_v1',{p_request_id:createId,p_listing:withUnit(listing)},account);
                createKey=uncertainKey='';
                return v0Listing(r.data.listing,account.id);
            }catch(e){
                // Fonksiyon çalışıp iş hatası verdiyse (ör. limit_reached) aynı istek kimliğiyle daha önce ilan açılmadığı da
                // kesindir (sunucu önce kimliğe bakar, varsa o ilanı döner): belirsizlik kalkar. api_disabled ve şema/fonksiyon
                // yok yanıtları bu denemenin yazmadığını kanıtlar, önceki belirsiz denemeyi değil: belirsizlik sürer.
                if(e?.apiKey&&!e.v1Absent)uncertainKey='';
                else if(!e?.apiKey&&!e?.v1Absent)uncertainKey=key;
                throw e;
            }
        },async()=>{
            if(key===uncertainKey)throw Object.assign(Error('Create outcome unknown'),{code:'create_uncertain'});
            return listingResult(await requireClient().from('listings').insert(values).select(listingColumns).single(),account);
        });
    }
    // revision: ilanın son okunan tamsayı revision değeri (v1, B3-c2). Çakışmada güncel ilan hatayla birlikte döner (e.current).
    async function updateListing(id,input,revision=null) {
        const account=listingAccount();
        if(!Number.isSafeInteger(id)||id<1)throw Error('Invalid listing');
        const values={};
        for(const key of [...listingFields,'status'])if(Object.prototype.hasOwnProperty.call(input,key))values[key]=input[key];
        if(!Object.keys(values).length)throw Error('No editable fields');
        return via(async()=>{
            try{
                const r=values.status==='closed'&&Object.keys(values).length===1?await v1('listing_close_v1',{p_id:id},account)
                    :await v1('listing_update_v1',{p_id:id,p_revision:Number.isSafeInteger(revision)?revision:null,p_changes:withUnit(values)},account);
                return v0Listing(r.data.listing,account.id);
            }catch(e){
                if(e?.apiKey==='conflict')try{e.current=v0Listing((await v1('listing_v1',{p_id:id},account)).data,account.id);}catch(ignored){}
                throw e;
            }
        },async()=>{
            const client=requireClient();
            if(Object.keys(values).length===1&&['active','closed'].includes(values.status)&&typeof client.rpc==='function'){
                const result=await client.rpc('nakgo_listing_set_active',{p_id:id,p_active:values.status==='active'});
                if(result.error?.code!=='PGRST202')return listingResult(result,account);
            }
            return listingResult(await client.from('listings').update(values).eq('id',id).eq('owner_id',account.id).select(listingColumns).single(),account);
        });
    }
    // İlan fotoğrafı: v1 listesi yalnız has_photo taşır; ayrıntı açılınca alınır. Boş metin = fotoğraf yok.
    async function listingPhoto(id) {
        const account=listingAccount();
        if(!Number.isSafeInteger(id)||id<1)throw Error('Invalid listing');
        return via(async()=>(await v1('listing_v1',{p_id:id},account)).data?.photo||'',
            async()=>listingResult(await requireClient().from('listings').select(listingColumns).eq('id',id).maybeSingle(),account)?.image_data||'');
    }
    // channel: 'call' veya 'whatsapp'; yalnız sayım içindir, sunucu kişi bilgisi tutmaz.
    // v1: sınır aşımında {phone:null,limited:true}; v0 gibi null döner (ekran aynı uyarıyı gösterir).
    async function listingContact(id,channel){const account=listingAccount();if(!Number.isSafeInteger(id)||id<1)throw Error('Invalid listing');const counted=channel==='call'||channel==='whatsapp';
        return via(async()=>{const d=(await v1('listing_contact_v1',{p_id:id,p_channel:counted?channel:null},account)).data;return d.limited?null:d.phone;},
            async()=>listingResult(await (counted?requireClient().rpc('nakgo_listing_contact',{p_id:id,p_channel:channel}):requireClient().rpc('nakgo_listing_contact',{p_id:id})),account));}
    async function listFavorites({before=null,details=false}={}) {
        const account=listingAccount();
        if(before!==null&&(!Number.isSafeInteger(before)||before<1))throw Error('Invalid cursor');
        if(apiVersion()!=='v0')return via(async()=>details
            ?(await v1('favorites_v1',{p_cursor:cursorOf(before)},account)).data.map(f=>({listing_id:f.listing_id,listing:v0Listing(f.listing,account.id)}))
            :(await v1('favorite_ids_v1',{p_cursor:cursorOf(before)},account)).data.map(listing_id=>({listing_id})),()=>listFavorites({before,details}));
        let q=requireClient().from('listing_favorites').select(details?'listing_id,listing:listings('+listingColumns+')':'listing_id')
            .order('listing_id',{ascending:false}).limit(details?50:200);
        if(before!==null){if(!Number.isSafeInteger(before)||before<1)throw Error('Invalid cursor');q=q.lt('listing_id',before);}
        return listingResult(await q,account);
    }
    async function setFavorite(id,saved) {
        const account=listingAccount();
        if(!Number.isSafeInteger(id)||id<1||typeof saved!=='boolean')throw Error('Invalid favorite');
        return via(async()=>(saved?await v1('favorite_add_v1',{p_listing_id:id},account):await v1('favorite_remove_v1',{p_listing_id:id},account)).data,
            async()=>listingResult(await requireClient().rpc('nakgo_set_favorite',{p_listing_id:id,p_saved:saved}),account));
    }
    // Rota alarmları: yazma yalnız sunucu fonksiyonlarıyla; sınır ve tekrar kontrolü orada.
    const alertColumns='id,kind,from_city,to_city,vehicle,body,active,seen_at,created_at';
    const alertText=v=>typeof v==='string'&&v.trim()?v.trim().slice(0,60):null;
    async function listRouteAlerts() {
        const account=listingAccount();
        return via(async()=>(await v1('route_alerts_v1',{p_cursor:null},account)).data.map(v0Alert),
            async()=>listingResult(await requireClient().from('route_alerts').select(alertColumns).order('id',{ascending:false}).limit(20),account));
    }
    async function saveRouteAlert(input) {
        const account=listingAccount();
        if(!['load','truck'].includes(input?.kind)||(!alertText(input.from)&&!alertText(input.to)))throw Error('Invalid route alert');
        return via(async()=>{
            const d=(await v1('route_alert_create_v1',{p_kind:input.kind,p_from:alertText(input.from),p_to:alertText(input.to),p_vehicle:alertText(input.veh),p_body:alertText(input.body)},account)).data;
            // v0 davranışı: aynı alarm varsa "zaten kurulu" uyarısı.
            if(!d.created)throw Object.assign(Error('Route alert exists'),{code:'23505'});
            return v0Alert(d.alert);
        },async()=>listingResult(await requireClient().rpc('nakgo_save_route_alert',{p_kind:input.kind,p_from:alertText(input.from),p_to:alertText(input.to),p_vehicle:alertText(input.veh),p_body:alertText(input.body)}),account));
    }
    async function setRouteAlert(id,active) {
        const account=listingAccount();
        if(!Number.isSafeInteger(id)||id<1||typeof active!=='boolean')throw Error('Invalid route alert');
        return via(async()=>v0Alert((await v1('route_alert_update_v1',{p_id:id,p_active:active},account)).data.alert),
            async()=>listingResult(await requireClient().rpc('nakgo_set_route_alert',{p_id:id,p_active:active}),account));
    }
    async function removeRouteAlert(id) {
        const account=listingAccount();
        if(!Number.isSafeInteger(id)||id<1)throw Error('Invalid route alert');
        return via(async()=>{
            const d=(await v1('route_alert_delete_v1',{p_id:id},account)).data;
            // v0 davranışı: olmayan ya da başkasının alarmı hata.
            if(!d.removed)throw Object.assign(Error('Route alert unavailable'),{code:'42501'});
            return d;
        },async()=>listingResult(await requireClient().rpc('nakgo_remove_route_alert',{p_id:id}),account));
    }
    async function routeAlertsSeen() {
        const account=listingAccount();
        return via(async()=>(await v1('route_alerts_seen_v1',{},account)).data.updated,
            async()=>listingResult(await requireClient().rpc('nakgo_route_alerts_seen'),account));
    }
    const messageResult=async(q,account)=>listingResult(await (typeof q.abortSignal==='function'&&typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function'?q.abortSignal(AbortSignal.timeout(15000)):q),account);
    async function adminRole(){const account=listingAccount();return messageResult(requireClient().rpc('nakgo_admin_role'),account);}
    async function adminPage(section,offset=0,search='',filter='',query=null){
        if(section==='whatsapp')return messageResult(requireClient().rpc('nakgo_wa_admin',query||{}),listingAccount());
        if(section==='tools')return messageResult(requireClient().rpc('nakgo_admin_tools',{p_op:query.p_op,p_data:query.p_data}),listingAccount());
        const account=listingAccount(),args={p_section:section,p_offset:offset,p_search:search};if(filter)args.p_filter=filter;if(query&&typeof query==='object'&&Object.keys(query).length)args.p_query=query;return messageResult(requireClient().rpc('nakgo_admin_page',args),account);}
    async function adminLive(kind=''){const account=listingAccount();if(!['','load','truck'].includes(kind))throw Error('Invalid kind');return messageResult(requireClient().rpc('nakgo_admin_live',{p_kind:kind}),account);}
    // Hesap silme: sunucu kişisel bilgileri hemen siler; ardından bu cihazdaki oturum kapatılır.
    async function deleteMyAccount(){
        if(!state.user||state.recovery)throw Error('Sign in required');
        const {error}=await via(async()=>{await v1('account_delete_v1',{});return {error:null};},()=>requireClient().rpc('nakgo_delete_my_account'));
        if(error)throw error;
        try{await signOut();}catch{revision++;state.user=null;state.profile=null;state.recovery=false;state.error='';changed();}
    }
    async function adminModerate(kind,target,action,reason,expectedRevision){
        const account=listingAccount();
        if(!['user','listing'].includes(kind)||typeof target!=='string'||typeof reason!=='string'||reason.trim().length<3||reason.trim().length>500||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error('Invalid moderation');
        return messageResult(requireClient().rpc('nakgo_admin_moderate',{p_kind:kind,p_target:target,p_action:action,p_reason:reason.trim(),p_revision:expectedRevision}),account);
    }
    // Şikâyet: ilan ya da ilanın sahibi (hesap). Kimlik, bağ, tekrar ve sınır sunucuda; yanıt {report,created}.
    const REPORT_REASONS=['fake','fraud','inappropriate','wrong_info','other'];
    async function reportListing(listingId,subject,reason,note=''){
        const account=listingAccount();
        if(!Number.isSafeInteger(listingId)||listingId<1||!['listing','account'].includes(subject)||!REPORT_REASONS.includes(reason)||typeof note!=='string'||note.trim().length>200)throw Error('Invalid report');
        const text=note.trim();
        return via(async()=>(await v1('report_create_v1',{p_listing_id:listingId,p_subject:subject,p_reason:reason,p_note:text},account)).data,
            async()=>listingResult(await requireClient().rpc('nakgo_report_listing',{p_listing_id:listingId,p_subject:subject,p_reason:reason,p_note:text}),account));
    }
    async function adminReports(status='',offset=0){const account=listingAccount();if(!['','open','reviewing','resolved','rejected'].includes(status)||!Number.isSafeInteger(offset)||offset<0)throw Error('Invalid query');return messageResult(requireClient().rpc('nakgo_admin_reports',{p_status:status,p_offset:offset}),account);}
    async function adminReportSet(id,status,reason,expectedRevision){
        const account=listingAccount();
        if(!Number.isSafeInteger(id)||id<1||!['open','reviewing','resolved','rejected'].includes(status)||typeof reason!=='string'||reason.trim().length<3||reason.trim().length>500||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error('Invalid moderation');
        return messageResult(requireClient().rpc('nakgo_admin_report_set',{p_id:id,p_status:status,p_reason:reason.trim(),p_revision:expectedRevision}),account);
    }
    // Şu an bilinen API sürümü (sorgu sürüyorsa 'v0'): yalnız v1'e özgü form kontrolleri için.
    const currentApi=()=>apiPreference==='auto'&&apiMode==='v1'?'v1':'v0';
    return {apiMode:currentApi,adminRole,adminModerate,adminPage,adminLive,deleteMyAccount,changePassword,init,booting:()=>booting,snapshot,message,configOK,signIn,signInGoogle,signUp,recover,password,signOut,saveProfile,saveProfileDetails,publicListings,sharedListing,listListings,listingContact,listingPhoto,listingBlocks,createListing,updateListing,listFavorites,setFavorite,listRouteAlerts,saveRouteAlert,setRouteAlert,removeRouteAlert,routeAlertsSeen,reportListing,adminReports,adminReportSet};
})();

// Real listings are session-scoped; demo state never receives account records.
const nakgoMarket = (() => {
    let account='', guestMode=false, generation=0, writes=0, demo=null, busy=false, error='', feedBefore=null, ownBefore=null, feedMore=false, ownMore=false;
    let refreshAfterCurrent=false;
    const active=()=>!!account;
    // Signed-out visitor while accounts are available: real listings, no demo data, no contact.
    const guest=()=>guestMode;
    const locked=()=>!!account||guestMode;
    const token=()=>(account||(guestMode?'guest':''))+':'+generation;
    const requireAccount=()=>{toast('Aramak, WhatsApp\'tan iletişim kurmak ve ilan vermek için ücretsiz kayıt ol veya giriş yap.');if(typeof openAuth==='function')openAuth('signin');return false;};
    const pending=()=>{if(guestMode)return requireAccount();toast('Bu özellik gerçek hesaplar için henüz hazır değil.');return false;};
    function empty() {
        loads=[]; trucks=[]; offers=[]; incoming=[]; chats={}; favs=[]; alerts=[]; blocked=[]; reports=[]; rates=[]; cdocs={};
        myCar={lic:'',src:false,kb:false,ruh:false}; prem={until:0,plan:''};
        carriers={}; names={}; appr={}; events=[]; allO=[]; seen=new Set(); postDrafts=null; postImg='';
    }
    function sync(s) {
        const next=s.marketplace && s.user && !s.recovery ? s.user.id : '';
        const nextGuest=!next && !s.user && s.enabled===true && s.marketplace===true;
        if(next!==account || nextGuest!==guestMode) {
            generation++; busy=false; refreshAfterCurrent=false; error=''; feedBefore=ownBefore=null; feedMore=ownMore=false;
            if(!locked() && (next||nextGuest)) demo={data:JSON.parse(JSON.stringify(stateData())),incoming,carriers,names,appr,events,allO,seen};
            const startup=!account&&!guestMode;
            empty(); account=next; guestMode=nextGuest; nakgoFavorites.reset(); nakgoAlerts.reset(); nakgoAdminAccess.reset();
            if(next || nextGuest) {
                calc = {...defaultCalc};
                try {
                    const prefs = JSON.parse(localStorage.getItem('ng-route-fuel') || 'null');
                    if (prefs && fuelEstimate({...calc,cons:prefs.cons,fuel:prefs.fuel})) {
                        calc.cons = prefs.cons;
                        calc.fuel = prefs.fuel;
                        if (prefs.own === true) calc.own = true;
                        if (prefs.disc > 0 && prefs.disc < 100) calc.disc = prefs.disc;
                    }
                } catch {}
            }
            if(!next && !nextGuest && demo) {
                applyState(demo.data); ({incoming,carriers,names,appr,events,allO,seen}=demo); demo=null;
            }
            // Entering guest browsing at start-up must not close a sheet the visitor opened.
            if(!(startup&&nextGuest)){closeSheet(); $('#sheetBody').innerHTML='';}
            loaded=!next&&!nextGuest; render();
        }
        if(next && s.profile && !loaded && !busy) refresh();
        if(nextGuest && s.ready && s.checked && !loaded && !busy) refresh();
        if(next && s.profile){nakgoFavorites.ensure();nakgoAlerts.ensure();}
        if(typeof openSharedListing==='function')openSharedListing();
    }
    function mapped(r) {
        return {id:r.kind==='truck'?'t'+r.id:r.id,remoteId:r.id,_remote:true,uid:r.owner_id,mine:r.owner_id===account,
            from:r.from_city,to:r.to_city,fromD:r.from_district||'',toD:r.to_district||'',veh:r.vehicle,body:r.body,ton:r.amount == null ? null : Number(r.amount),cap:Number(r.amount),cargo:r.cargo,
            owner:r.owner_label||'NakGo üyesi',who:r.owner_label||'NakGo üyesi',date:r.available_on||'',dateEnd:r.available_until||'',time:r.available_time||'',...(r.loading_text!=null?{dateText:r.loading_text}:{}),note:r.note||'',
            items:r.items||[],img:imgOk(r.image_data)?r.image_data:'',closed:r.status!=='active'||Date.parse(r.expires_at)<=Date.now(),shut:r.status!=='active',expiresAt:Date.parse(r.expires_at),archived:r.status==='archived',
            ts:Date.parse(r.created_at),rate:'Yeni',rev:Number.isSafeInteger(r.revision)?r.revision:null,hasPhoto:r.has_photo===true||imgOk(r.image_data)};
    }
    function put(rows,replace=false) {
        const records=new Map((replace?[]:[...loads,...trucks]).map(x=>[x.remoteId,x]));
        rows.forEach(r=>records.set(r.id,mapped(r)));
        const all=[...records.values()].filter(x=>!x.archived).sort((a,b)=>b.remoteId-a.remoteId);
        loads=all.filter(x=>typeof x.id==='number'); trucks=all.filter(x=>typeof x.id==='string');
    }
    async function refresh(more=false) {
        if(!locked() || busy)return;
        const owner=token(), startedWrites=writes; busy=true; error=''; if(!more)loaded=false; render();
        try {
            if(guestMode) {
                const rows=await nakgoAuth.publicListings({before:more?feedBefore:null});
                if(owner!==token())return;
                feedMore=rows.length===50;feedBefore=rows.at(-1)?.id||null;ownMore=false;
                put(rows,!more);
                return;
            }
            const [feed,own]=await Promise.all([
                !more||feedMore?nakgoAuth.listListings({before:more?feedBefore:null}):Promise.resolve([]),
                !more||ownMore?nakgoAuth.listListings({own:true,before:more?ownBefore:null}):Promise.resolve([])
            ]);
            if(owner!==token() || startedWrites!==writes)return;
            if(!more||feedMore){feedMore=feed.length===50;feedBefore=feed.at(-1)?.id||null;}
            if(!more||ownMore){ownMore=own.length===50;ownBefore=own.at(-1)?.id||null;}
            put([...feed,...own],!more);
        } catch(e) {if(owner===token())error='İlanlar yüklenemedi. Bağlantını kontrol edip yeniden dene.';}
        finally {if(owner===token()){
            busy=false;
            if(refreshAfterCurrent){refreshAfterCurrent=false;refresh();}
            else {loaded=true;render();}
        }}
    }
    function visibilityChanged() {
        writes++; loads=[]; trucks=[]; loaded=false;
        nakgoFavorites.reset(); nakgoFavorites.ensure();
        if(busy){refreshAfterCurrent=true;render();}
        else refresh();
    }
    function payload(x,truck) {
        const dates=!truck&&'dateText' in x?{date:null,dateEnd:''}:dateFields(x.date);
        return {kind:truck?'truck':'load',from_city:x.from,to_city:x.to,from_district:x.fromD||null,to_district:x.toD||null,vehicle:x.veh,body:x.body,amount:truck?x.cap:x.ton,
            cargo:truck?'':x.cargo,note:x.note||'',available_on:dates.date,available_until:dates.dateEnd||null,available_time:x.time||'',...(!truck&&'dateText' in x?{loading_text:x.dateText}:{}),
            items:truck?[]:x.items||[],image_data:truck?'':x.img||'',
            ...('contactConsent' in x?{contact_phone:normalizeListingPhone(x.phone)||null,contact_consent:x.contactConsent===true}:{})};
    }
    async function create(x,truck=false) {
        const owner=token(), row=await nakgoAuth.createListing(payload(x,truck));
        if(owner!==token())throw Error('Account changed'); writes++; put([row]); return row;
    }
    async function update(k,id,patch) {
        const x=findIt(k,id); if(!x?._remote || !x.mine)throw Error('Own listing required');
        const owner=token(), values={};
        if('note' in patch)values.note=patch.note;
        if('cap' in patch)values.amount=patch.cap;
        if('date' in patch){const dates=dateFields(patch.date);values.available_on=dates.date;values.available_until=('dateEnd' in patch?patch.dateEnd:patch.date===x.date?x.dateEnd:dates.dateEnd)||null;}
        if('dateText' in patch){values.loading_text=patch.dateText;values.available_on=null;values.available_until=null;values.available_time='';}
        if('closed' in patch)values.status=patch.closed?'closed':'active';
        if(patch.archived)values.status='archived';
        let row;
        try{row=await nakgoAuth.updateListing(x.remoteId,values,x.rev);}
        catch(e){
            // Eşzamanlı düzenleme (v1): ilanın güncel hâli yüklenir, kullanıcı yeniden dener.
            if(e?.code==='conflict'&&e.current&&owner===token()){writes++;put([e.current]);nakgoFavorites.updateListing(e.current);render();}
            throw e;
        }
        if(owner!==token())throw Error('Account changed'); writes++; put([row]); nakgoFavorites.updateListing(row); render(); return true;
    }
    function controls() {
        if(guestMode)return '<p class="demo-note" role="status">'+(error?esc(error):'İlanları herkes görebilir. Aramak, WhatsApp\'tan iletişim kurmak ve ilan vermek için ücretsiz kayıt ol.')+'</p>'+
            '<div class="chips"><button class="chip" id="market-signin">Kayıt ol / Giriş yap</button><button class="chip" id="market-refresh" '+(busy?'disabled':'')+'>İlanları yenile</button>'+(feedMore?'<button class="chip" id="market-more" '+(busy?'disabled':'')+'>Daha fazla ilan yükle</button>':'')+'</div>';
        if(!active())return '';
        return '<p class="demo-note" role="status">'+(error?esc(error):'İlanların, fotoğrafların, kayıtlı ilanların ve rota alarmların hesabında saklanır.')+'</p>'+
            '<div class="chips"><button class="chip" id="market-refresh" '+(busy?'disabled':'')+'>İlanları yenile</button>'+((feedMore||ownMore)?'<button class="chip" id="market-more" '+(busy?'disabled':'')+'>Daha fazla ilan yükle</button>':'')+'</div>';
    }
    return {active,guest,locked,requireAccount,token,sync,refresh,visibilityChanged,create,update,pending,controls,mapped};
})();

// Private favorite membership and pages never enter the device demo store.
const nakgoFavorites = (() => {
    let ids=new Set(),rows=[],ready=false,busy=false,error='',pageReady=false,pageBusy=false,pageError='',before=null,more=false,version=0;
    const pending=new Set();
    const allowed=()=>{const s=nakgoAuth.snapshot();return nakgoMarket.active()&&s.user&&s.profile&&!s.recovery;};
    const reset=()=>{ids=new Set();rows=[];ready=busy=pageReady=pageBusy=more=false;error=pageError='';before=null;version++;pending.clear();};
    const state=()=>({ready,busy,error,pageReady,pageBusy,pageError,more,count:ids.size});
    const has=id=>ids.has(id);
    const disabled=id=>!ready||pending.has(id);
    const listings=()=>rows.filter(r=>r.listing&&ids.has(r.listing_id)).map(r=>nakgoMarket.mapped(r.listing));
    const unavailable=()=>rows.filter(r=>ids.has(r.listing_id)&&(!r.listing||!availableListing(nakgoMarket.mapped(r.listing),r.listing.kind==='truck'))).map(r=>r.listing_id);
    async function refresh() {
        if(!allowed()||busy)return;
        const account=nakgoMarket.token(),revision=version;busy=true;error='';
        render();
        try {
            let cursor=null;const found=new Set();
            for(;;) {
                const page=await nakgoAuth.listFavorites({before:cursor});
                if(account!==nakgoMarket.token()||revision!==version)return;
                page.forEach(r=>found.add(r.listing_id));
                if(page.length<200)break;
                const next=page.at(-1)?.listing_id;
                if(!Number.isSafeInteger(next)||next<1||(cursor!==null&&next>=cursor))throw Error('Invalid favorite cursor');
                cursor=next;
            }
            ids=found;ready=true;rows=[];pageReady=false;pageError='';before=null;more=false;
        } catch(e){if(account===nakgoMarket.token()&&revision===version)error='Kaydettiklerin yüklenemedi. Yeniden dene.';}
        finally {if(account===nakgoMarket.token()){busy=false;render();}}
    }
    async function refreshPage(append=false) {
        if(!allowed()||!ready||busy||pageBusy)return;
        const account=nakgoMarket.token(),revision=version;pageBusy=true;pageError='';render();
        try {
            const page=await nakgoAuth.listFavorites({before:append?before:null,details:true});
            if(account!==nakgoMarket.token()||revision!==version)return;
            const all=new Map((append?rows:[]).map(r=>[r.listing_id,r]));page.forEach(r=>all.set(r.listing_id,r));
            rows=[...all.values()];before=page.at(-1)?.listing_id||null;more=page.length===50;pageReady=true;
        } catch(e){if(account===nakgoMarket.token()&&revision===version)pageError='Kayıtlı ilanlar yüklenemedi. Yeniden dene.';}
        finally {if(account===nakgoMarket.token()){pageBusy=false;render();}}
    }
    function ensure() {
        if(!allowed())return;
        if(!ready&&!busy&&!error)refresh();
        else if(ready&&!busy&&F.fav&&tab==='list'&&!pageReady&&!pageBusy&&!pageError)refreshPage();
    }
    async function setSaved(id,saved) {
        if(!allowed()||!ready||!Number.isSafeInteger(id)||id<1||typeof saved!=='boolean')throw Error('Favorite unavailable');
        if(pending.has(id))return null;
        const account=nakgoMarket.token();pending.add(id);render();
        try {
            const result=await nakgoAuth.setFavorite(id,saved);
            if(account!==nakgoMarket.token())throw Error('Account changed');
            if(result?.listing_id!==id||result.saved!==saved)throw Error('Invalid favorite response');
            version++;if(saved)ids.add(id);else ids.delete(id);
            rows=rows.filter(r=>r.listing_id!==id);pageReady=false;pageError='';error='';return result;
        } finally {if(account===nakgoMarket.token()){pending.delete(id);render();}}
    }
    const updateListing=row=>{rows=rows.map(r=>r.listing_id===row.id?{...r,listing:row}:r);};
    function controls() {
        const problem=error||pageError;
        return (problem?'<p role="alert">'+esc(problem)+'</p>':'')+
            (!ready&&!problem?'<p role="status">Kaydettiklerin yükleniyor…</p>':'')+
            (F.fav||problem?'<div class="chips"><button class="chip" id="favorites-refresh" '+(busy||pageBusy?'disabled':'')+'>Kaydettiklerimi yenile</button></div>':'');
    }
    function bind() {
        if($('#favorites-refresh'))$('#favorites-refresh').onclick=()=>refresh();
        if($('#favorites-more'))$('#favorites-more').onclick=()=>refreshPage(true);
    }
    return {reset,state,has,disabled,listings,unavailable,refresh,refreshPage,ensure,setSaved,controls,bind,updateListing};
})();

// Hesaba bağlı rota alarmları. Eşleşme, kullanıcının zaten okuyabildiği ilanlarda cihazda yapılır;
// "görüldü" zamanı sunucuda tutulur, böylece aynı ilan başka cihazda tekrar bildirilmez.
const nakgoAlerts=(()=>{
    let rows=[],ready=false,busy=false,error='',working=false,version=0;
    const allowed=()=>{const s=nakgoAuth.snapshot();return nakgoMarket.active()&&s.user&&s.profile&&!s.recovery;};
    const reset=()=>{rows=[];ready=busy=working=false;error='';version++;};
    const state=()=>({ready,busy,error,working,count:rows.length});
    const list=()=>rows.map(r=>({...r}));
    const problem=e=>({'23505':'Bu alarm zaten kurulu.','54000':'En fazla 20 rota alarmı kurabilirsin. Önce birini kaldır.','42501':'Bu işlem için hesabının doğrulanmış ve aktif olması gerekir.'}[e?.code]||'Alarm kaydedilemedi. Bağlantını kontrol edip tekrar dene.');
    async function refresh() {
        if(!allowed()||busy)return;
        const account=nakgoMarket.token(),v=version;busy=true;error='';
        try{const data=await nakgoAuth.listRouteAlerts();if(account!==nakgoMarket.token()||v!==version)return;if(!Array.isArray(data))throw Error('Invalid alerts');rows=data;ready=true;}
        catch(e){if(account===nakgoMarket.token()&&v===version)error='Rota alarmların yüklenemedi. Yeniden dene.';}
        finally{if(account===nakgoMarket.token()&&v===version){busy=false;render();}}
    }
    const ensure=()=>{if(allowed()&&!ready&&!busy&&!error)refresh();};
    async function write(operation,done) {
        if(!allowed()||working)return false;
        const account=nakgoMarket.token();working=true;render();
        try{await operation();if(account!==nakgoMarket.token())return false;version++;busy=false;ready=false;await refresh();if(done)toast(done);return true;}
        catch(e){if(account===nakgoMarket.token())toast(problem(e));return false;}
        finally{if(account===nakgoMarket.token()){working=false;render();}}
    }
    const add=input=>write(()=>nakgoAuth.saveRouteAlert(input),'Alarm kuruldu: '+(input.from||'Her yer')+' → '+(input.to||'Her yer'));
    const toggle=(id,active)=>write(()=>nakgoAuth.setRouteAlert(id,active),active?'Alarm açıldı':'Alarm durduruldu');
    const remove=id=>write(()=>nakgoAuth.removeRouteAlert(id),'Alarm kaldırıldı');
    // Yalnız alarm kurulduktan sonra yayınlanan, açık ve başkasına ait ilanlar eşleşir.
    function matches() {
        if(!allowed()||!ready)return [];
        const out=[];
        for(const a of rows) {
            if(!a.active)continue;
            const isT=a.kind==='truck',since=Date.parse(a.created_at),seenAt=Date.parse(a.seen_at);
            for(const l of isT?trucks:loads) {
                if(l.mine||!Number.isFinite(l.ts)||!(l.ts>since)||!availableListing(l,isT))continue;
                if((a.from_city&&l.from!==a.from_city)||(a.to_city&&l.to!==a.to_city)||(a.vehicle&&l.veh!==a.vehicle)||(a.body&&l.body!==a.body))continue;
                out.push({alert:a,listing:l,fresh:l.ts>seenAt});
            }
        }
        return out;
    }
    async function markSeen() {
        if(!allowed()||!ready||!rows.some(a=>a.active))return;
        const account=nakgoMarket.token(),v=version,at=new Date().toISOString();
        try{await nakgoAuth.routeAlertsSeen();if(account===nakgoMarket.token()&&v===version){rows=rows.map(a=>a.active?{...a,seen_at:at}:a);bell();}}
        catch(e){}
    }
    return {reset,state,list,refresh,ensure,add,toggle,remove,matches,markSeen};
})();

