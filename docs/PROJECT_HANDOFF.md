# NakGo proje devir rehberi

**1 Ocak 2027 — #204 WhatsApp entegrasyonu, yalnız yerel.** bd53a5c ile c949ca1 birleştirildi.
DEV geçişinden önce şema geçmişini kontrol edin. Grup yayını için 20270101160000,
20270101010000 sonrasına taşındı. Eski 20261230110000 uygulanmışsa tekrar çalıştırmayın.
QR pilotu yalnız gözlem yapar. İmzalı grup mesajı, kısıtlı kuyruk işçisi ve mesaj/telefon
eşleşmeli izinle yayın akışı ayrı sınanır. DEV ve canlı yayın doğrulanmadı.

Son güncelleme: **13 Kasım 2026 — Europe/Istanbul**.
Önce [AGENTS.md](../AGENTS.md), sonra bu rehber okunur. Bu dosya mevcut ürünü,
kararları ve kabul kanıtlarını yeni ajana devreder; yeni özellik veya yetki
vermez. Bir sonraki ürün/entegrasyon işini kullanıcı ayrıca belirleyecektir.

## 1. Güncel durum ve tamamlanan kabul

### Birleşik yayın hazırlığı

Yerel yayın adayı #203 üzerine mobil hazırlıkları, ayrı web ve yönetici paketlerini,
[SMS provasını](../ops/sms-rehearsal/README.md), [gizlilik taslağını](../ops/privacy-rehearsal/README.md)
ve [kapasite testlerini](../ops/capacity/README.md) ekler. SMS girişi etkinleştirilmedi.
Ortak şema için yedinci adım `20270101010000_panel_metrics_cost.sql`.
Farklı tarih sütunları olan hedefe doğrudan uygulama. Yönetici atama kapalıdır.
Yerel testler uzak ortam kabulü veya yayın yetkisi sağlamaz.

Yerel [iOS DEV hazırlığı](ios-dev.md) WebKit ile sınandı. Mac derlemesi ve fiziksel cihaz kabulü bekliyor.
Yerel [DEV web ve panel ayrımı](../ops/dev-193/README.md) iki Worker ve sentetik oturumlarla sınandı. Uzak dağıtım yapılmadı.

#196, #197, #201 ve #202 aynı inceleme paketinde. Android, sahip işlemleri için
mevcut RPC'leri kullanır. İlanlarım v1 istemcisi v0 ile aynı alanları gösterir.
[Android imzalama](android-play.md) ve [hesap silme](../ops/account-deletion-dev/README.md)
hazırlıkları DEV içindir. Otomatik karartma, Meta, mağaza yayını ve canlı geçiş kapalı kalır.

### PR #196 veri kaynakları

[PR #196](https://github.com/yagizce/nakgo/pull/196) KVKK yönetici kuyruğunu ve
WhatsApp veri kaynağını içerir. DEV’de sentetik başvuru izolasyonu, yönetici
kararı, kaynak tekrarının engellenmesi ve izinli altı saatlik yayın sınandı.
Migration sırası ve açılış koşulları [DEV çalışma notunda](../ops/dev-193/README.md).
Meta bağlantısı, ham WhatsApp verisinin saklama kuralı ve Production yedek
provası yayından önce tamamlanacak. Hesap silme bu KVKK iş akışında kapalıdır.

Android DEV dalında [derleme ve test](mobile.md) adımları bulunuyor.
`com.nakgo.app.dev` test imzalıdır. Mağaza derlemesi kapalıdır.
Android EPDK bağlantısı emülatörde denendi. Bu sürümün fiziksel cihaz kabulü bekliyor.

### 16 Kasım 2026 güncellemesi (ilan ekranı tasarımı)

| Konu | 16 Kasım 2026 durumu |
| --- | --- |
| Canlı uygulama | Production yayını `dpl_3c2aEahQxForcF63fAKpVUZKe9Ww` ([PR #119](https://github.com/yagizce/nakgo/pull/119)), uygulama kabuğu `nakgo-v81-sort-align` |
| Renk | Turkuaz yumuşatıldı: `--brand #66ccbe`, geçiş `#49aba0 → #97d8ce` (karanlık modda `#2fae9f → #6fcfc3`). theme-color ve manifest aynı tonda. UI UX Pro Max'in teal paletleri denendi, kullanıcı bugünkü tonu seçti |
| İlan ekranı | Tasarım taslağına göre ([PR #118](https://github.com/yagizce/nakgo/pull/118)): Yükler / Boş araçlar sekmelerinde filtreye göre ilan sayısı; Filtrele, sıralama ve Yakınımda arama kutusunun altında, kaydırınca üstte kalan hap düğmeler; kart düzeni üstte rozet + "X dk önce" + km, ortada güzergâh, yük ve ton, altta araç, tarih ve kaydet; yazı tipi Geist, sayılar Geist Mono. İlan ekranındaki Demo modu notu kaldırıldı |
| Bugün yükleniyor | Sarı rozet: tarihi bugün olan, yükleme metninde "bugün" geçen ve bugün yayınlanmış (WhatsApp metni dahil) ya da metninde bugünün tarihi yazan yük ilanlarında (`loadsToday`). İlan verirken yükleme tarihi alanının yanında "Bugün" düğmesi var |
| Misafir metni | "Aramak, WhatsApp'tan iletişim kurmak ve ilan vermek için…" ([PR #116](https://github.com/yagizce/nakgo/pull/116)) |
| CSP | `script-src` içinde `'unsafe-inline'` yok; satır içi betik özetlerini `npm run bundle` `vercel.json`'a yazar, `--check` ve `tests/csp_browser.py` CI'da denetler ([PR #115](https://github.com/yagizce/nakgo/pull/115)) |
| Şifre | "Require current password when updating" açık; "Şifremi unuttum" akışı telefonda denendi, sorun yok |
| Korumalı testler | İlan araçlarının yeri, demo notu ve kart yayın zamanı kontrolleri eski ve yeni düzende geçecek şekilde güncellendi ([PR #117](https://github.com/yagizce/nakgo/pull/117)) |
| Tasarım kararı | Yalnız istenen tasarım değişiklikleri yapılır; kendiliğinden ek değişiklik yapılmaz |

Workers kararı (16 Kasım): Cloudflare Workers geçişi yapılmadı; site Vercel'de kalıyor.
[PR #39](https://github.com/yagizce/nakgo/pull/39) gerekçesiyle kapatıldı (dal inceleme için
duruyor). DEV deneme sunucusu `nakgo-app-dev` kullanıcı tarafından Cloudflare panelinden
kaldırılacak; `nakgo-website` ve yönetici paneli için Cloudflare Access olduğu gibi kalır.
Altyapı kararı (16 Kasım): Cloudflare Workers'a geçiş lansmandan ve Öne Çıkar ödemelerinden
önce, WhatsApp ilan alma işiyle birlikte yapılacak (Vercel Hobby planı ticari kullanıma izin
vermez; zamanlanmış işler Cloudflare'de daha uygun). Eski dalın üstüne değil, güncel main'den
baştan kurulur; eski `codex/nakgo-cloudflare-dev` dalı ve `docs/cloudflare-dev-acceptance.md`
yalnız başvuru içindir. Sıra, her adım ayrı PR ve onayla: (1) güncel main'i değiştirmeden
Cloudflare test adresinde çalıştırmak, (2) CSP, yönetici paneli Access kontrolü ve testleri
Cloudflare'de geçirmek, (3) WhatsApp zamanlanmış işlerini bu altyapıda kurmak, (4) doğrulama
sonrası onayla alan adını çevirmek; sorun olursa DNS ile Vercel'e dönülür. Kullanılmayan
önizleme ortam değişkenleri (22 adet, silinmiş `codex/` dalları) Vercel'den kaldırıldı. CSP `style-src` de özetle
sınırlandı ([PR #121](https://github.com/yagizce/nakgo/pull/121)); `'unsafe-inline'` kalmadı.

Açık işler (16 Kasım): WhatsApp grup ilanları [PR #76](https://github.com/yagizce/nakgo/pull/76)
(ayrı hat, Meta anahtarları ve grup izni gerekir), KVKK aydınlatma metni, Öne Çıkar
ödemeleri, mobil uygulama ve bildirimler (geliştirici hesapları önce kullanıcının adına açılacak).

### 15 Kasım 2026 güncellemesi (güvenlik denetimi ve sağlamlaştırma)

Bu bölüm aşağıdaki 13 Kasım ve daha eski kayıtlarla çelişen satırların yerine geçer.

| Konu | 15 Kasım 2026 durumu |
| --- | --- |
| Main / canlı uygulama | Production yayını `dpl_GftfZvJSboMTFngkDWHnTzLoryTh` ([PR #113](https://github.com/yagizce/nakgo/pull/113)), READY. Yayın hâlâ ayrı onayla elle başlatılır |
| Uygulama kabuğu | `nakgo-v78-current-password` |
| Migration | Production 32 kayıt, son `20261115184145_close_legacy_features`. `apply_migration` kendi zaman damgasını yazar; repodaki dosya adı sonraki PR'da Production sürümüyle eşitlenir |
| Güvenlik denetimi | `.claude/skills/security-audit` ([PR #107](https://github.com/yagizce/nakgo/pull/107)) yalnız açıkça istenince çalışır. 4 bulgu [PR #108](https://github.com/yagizce/nakgo/pull/108) ile kapandı: kişi başı en fazla 10 yayında ilan (`54000`), erişim kaydında yalnız gateway IP'si (`sb-forwarded-for`, yoksa `cf-connecting-ip`), silinen hesapların serbest metinleri ve ilçeleri de silinir, silinen belge satırının Storage dosyası `private.storage_cleanup` kuyruğuna girer (`tools/storage-cleanup.cjs`, service role ile çalışır). Ayrıca CSP başlığı, Access anahtar yenileme sınırı, bundle `</script` koruması |
| Moderasyon | Ban kalkınca bandan önceki askı geri gelir (`suspended_before_ban`) ([PR #110](https://github.com/yagizce/nakgo/pull/110)) |
| Yasal saklama | Saklamadaki ilan hesap silinince silinmez, yalnız yayından kalkar; saklama kaldırılınca bir sonraki gece temizliğinde silinir (KVKK m.5/2-ç,e; Silme Yönetmeliği m.7). Aydınlatma metni hukukçuya gösterilmelidir |
| Kaldırılmış özellikler | Mesajlaşma, taşıma işi ve taşıyıcı belgesi RPC'leri, `message_inbox` görünümü ve `carrier-documents` kullanıcı Storage politikaları kaldırıldı; bu tablolarda kullanıcı okuması kapalı ([PR #112](https://github.com/yagizce/nakgo/pull/112)). Tablolar ve veriler korunur. Aşağıdaki "Favoriler ve mesajlar" ile "Özel belgeler" anlatımları tarihseldir |
| Şifre | Tüm şifreler en az 10 karakter (Supabase ayarı da 10). Şifre değiştirme mevcut şifreyi ister; Supabase "Require current password when updating" açık, uygulama `current_password` gönderir |
| Test bakımı | Korumalı test değişikliği gerektiğinde önce eski ve yeni kodla uyumlu ayrı test PR'ı açılır ([#109](https://github.com/yagizce/nakgo/pull/109), [#111](https://github.com/yagizce/nakgo/pull/111)). Branch koruması gevşetilmez |

Açık işler (15 Kasım, 16 Kasım'da güncellendi): Storage temizlik aracı yalnız Storage'a
kişisel dosya yükleyen yeni bir özellik gelirse otomatikleştirilir (bugün depo boş);
"Şifremi unuttum" denendi; betik CSP'si özetle kapandı; çok hesapla ilan seli için ek
önlem alınmaması kararlaştırıldı (WhatsApp'tan aynı kişiden 10 ilan gelebilir).

### 13 Kasım 2026 güncellemesi

Bu bölüm aşağıdaki 10 Kasım ve 28 Ekim kayıtlarıyla çelişen satırların yerine
geçer; eski kayıtlar tarihsel kanıt olarak kalır.

| Konu | 13 Kasım 2026 durumu |
| --- | --- |
| Main / canlı uygulama | Main `4a58661` ([PR #89](https://github.com/yagizce/nakgo/pull/89)); Production yayını `dpl_FYZ3K58ywJjUYTygXqVJ8Xbpvo8Y`, READY. Main otomatik yayını hâlâ kapalı; yayın ayrı onayla elle başlatılır |
| Uygulama kabuğu | `nakgo-v65-admin-states` |
| Migration | Production son sürüm `20261112060000_recent_archive` (24 kayıt). Yeni migration öncesi ledger yeniden okunur |
| Yönetici paneli | Yalnız `admin.nakgolojistik.com` adresinde açılır; uygulamada yönetici girişi yoktur ([PR #75](https://github.com/yagizce/nakgo/pull/75), [#79](https://github.com/yagizce/nakgo/pull/79)). Beyaz/siyah panel tasarımı, açık tema ([#87](https://github.com/yagizce/nakgo/pull/87), [#88](https://github.com/yagizce/nakgo/pull/88)), hata/yükleniyor ekranları ([#89](https://github.com/yagizce/nakgo/pull/89)) |
| Yönetici yetkisi | Tek yönetici kuralı [PR #84](https://github.com/yagizce/nakgo/pull/84) ile kaldırıldı: sahip hesap yönetici atar; atanan yöneticiler de atama/kaldırma, kalıcı engel ve hesap silme yapabilir. Aşağıdaki "tek genel yönetici" anlatımları tarihseldir |
| Panel araçları | Filtre, toplu kaldırma, ilan geçmişi, istatistik ([#82](https://github.com/yagizce/nakgo/pull/82)); son 24 saat, arşiv ve saklama sayfası, yasal bekletme ([#86](https://github.com/yagizce/nakgo/pull/86)). Admin RPC'leri: `nakgo_admin_page`, `nakgo_admin_moderate`; kullanıcı kendi hesabını `nakgo_delete_my_account` ile siler |
| İlan ömrü | Yayın 6 saat ([#69](https://github.com/yagizce/nakgo/pull/69)); bitmiş ilan 8 gün sonra kişisel alanlarını kaybeder, 1 yıl sonra silinir ([#78](https://github.com/yagizce/nakgo/pull/78)). Yasal bekletmedeki kayıt silinmez |
| Zamanlanmış işler | `nakgo-retention` 00:00 UTC (03:00 TR), `nakgo-daily-stats` 21:30 UTC. 13 Kasım gece çalışması başarılı. İlk ilan silme dalgası 19 Kasım 03:00 TR |
| İletişim | Uygulama içi mesaj yok; girişli kullanıcıya Ara ve WhatsApp ([#71](https://github.com/yagizce/nakgo/pull/71)) |
| Admin erişim koruması | Cloudflare Zero Trust Free açıldı. Access uygulaması `NakGo Admin` (`admin.nakgolojistik.com`) yalnız izinli e-postalara açık; giriş e-posta kodu (One-time PIN) veya Cloudflare hesabıyla, oturum 1 ay. `NakGo Admin sertifika` uygulaması `/.well-known/acme-challenge` yolunu Bypass eder ki Vercel sertifikası yenilenebilsin. `admin` CNAME kaydı Proxied; zone SSL modu Full. Yeni yönetici atanınca e-postası `NakGo yoneticiler` ilkesine eklenmelidir. 13 Kasım: Production'da 2 aktif yönetici (sahip + 1); ikisinin de Access e-postası ilkede |
| Admin kaynak koruması | Kökteki `middleware.js` ([PR #93](https://github.com/yagizce/nakgo/pull/93)) `admin.nakgolojistik.com` isteklerinde Cloudflare Access JWT'sini (imza, ekip, `NakGo Admin` AUD etiketi, süre) doğrular; belgesiz istek 403 alır, böylece Cloudflare atlanarak Vercel'e doğrudan gelinemez. `/.well-known/acme-challenge/` açık; diğer alan adları etkilenmez. Access uygulaması yeniden oluşturulursa AUD etiketi değişir ve dosyada güncellenmelidir. Canlı kabul: sahip hesap Access koduyla panele girdi. Testi (`tests/unit/admin-access-jwt.test.js`) CI baseline'ındaki izole koşucuda da çalışsın diye `vm` ile yükler ([PR #95](https://github.com/yagizce/nakgo/pull/95)); yeni testlerde dinamik `import()` kullanılmaz, yoksa `node tests/run.js --isolated` ve dolayısıyla `nakgo/trusted-ci` kırılır |
| Node | Vercel proje ayarı ve CI Node 24; `package.json` `engines` `24.x` |
| Dallar | `nakgo/` önekli dallar için Vercel önizlemesi `nakgo/**` kuralıyla kapalı ([#77](https://github.com/yagizce/nakgo/pull/77)). `codex/nakgo-group-capacity` ve `codex/nakgo-local-ui-fixes` silindi; son commit'leri PR #44/#48 kayıtlarında durur |

Açık işler (13 Kasım): WhatsApp grup ilanları [PR #76](https://github.com/yagizce/nakgo/pull/76)
(canlı için ayrı hat ve gizli anahtarlar gerekir), KVKK aydınlatma metni ve hesap
silme bilgilendirmesi, Öne Çıkar ödemeleri (sağlayıcı kararı bekliyor).

### 10 Kasım 2026 güncellemesi

Bu bölüm aşağıdaki 28 Ekim tablosunun yerine geçen satırları verir; tablonun
geri kalanı tarihsel kabul kaydıdır.

| Konu | 10 Kasım 2026 durumu |
| --- | --- |
| Main / canlı uygulama | Main `2236d76` ([PR #59](https://github.com/yagizce/nakgo/pull/59)); Production yayını `dpl_8Q4VAJxKMuDtwncbfxsUarhCVBQE`, READY, `nakgo.vercel.app` alias'ı bu yayında |
| Uygulama kabuğu | `nakgo-v46-public-listings`; canlı sw.js HTTP 200 |
| Vercel yayını | Main için otomatik yayın `vercel.json` ile kapalı ([PR #47](https://github.com/yagizce/nakgo/pull/47)). Main'e birleşme siteyi değiştirmez; yayın ayrı onayla Vercel'de main commit'inden elle başlatılır. Yeni dallar da `deploymentEnabled` listesine `false` olarak eklenir |
| Migration | Production son sürüm `20261110010000_public_listings` (16 kayıt). DEV'e uygulanmadı; DEV şeması PR #44/#48 dalını izler |
| CI | Eski dosya kilitleyen Guard [PR #53](https://github.com/yagizce/nakgo/pull/53) ile kaldırıldı; `npm run test:guard` yok. PR'larda `verify`, `admin-regression`, `quality-gate` ve GitHub App (`nakgo-trusted-ci`) kaynaklı `nakgo/trusted-ci` çalışır. Branch protection ayarları bu oturumda okunamadı (API 403) |
| Otomatik birleşme | `auto-merge.yml` yalnız taslak olmayan, main hedefli `codex/` dallarını kontroller geçince birleştirir. `claude/` dalları kapsam dışıdır; taslaktan çıkarmak `codex/` dalında birleşme adımı sayılır |

**PR #58 — eski Android girişi:** `/api/auth/config` isteği `AbortSignal.timeout`
kullanıyordu; Chrome/WebView 103 öncesinde hata sessizce yutulup uygulama demo
modunda kalıyordu. AbortController yedeğiyle düzeltildi. Aynı korumasız satır
PR #44/#48 dallarında da var; dallar main ile güncellendiğinde düzeltme çakışmasız
gelir (yalnız `sw.js` sürümü ve #44'te `vercel.json` çakışır).

**PR #59 — misafir (girişsiz) görünüm:** Hesaplar açıkken girişsiz ziyaretçi
demo ilan görmez; gerçek açık ilanları `public.nakgo_public_listings(p_before)`
ile görür. Fonksiyon yalnız güzergâh, araç, kasa, tonaj, yük türü/kalemleri ve
yükleme zamanını döndürür; sahip kimliği/adı, not, fotoğraf ve iletişim dönmez.
`listings` tablosu ve RLS anon için kapalı kalır. Görünürlük `listings_read` ile
aynıdır; moderasyonla kaldırılan ve askıdaki hesaba ait ilanlar ayrıca gizlenir.
Ara, mesaj, taşıma talebi, favori, şikâyet/engelleme ve ilan verme giriş ekranını
açar. Hesaplar kapalıyken eski demo davranışı sürer. Ürün kararı: uygulama ilk
3-4 ay ücretsiz; kayıt olmayan ilan görür, arama/WhatsApp yönlendirmesi yapamaz.
Not ve fotoğrafın ziyaretçiye açılması ayrı karardır (notlarda telefon olabilir).

Kabul: `npm test` 656/656, E2E 407/407, yönetici ve auth browser testleri, yeni
SQL testi PGlite'ta; Production'da anon rolüyle salt okunur doğrulama (anon tablo
okuyamaz, fonksiyon yalnız izinli alanları döndürür). Kullanıcı laptopta çıkış
yaptıktan sonra canlı ilanları ve Ara'nın giriş istediğini doğruladı. Profil
sekmesinde ziyaretçiye boş örnek profil formu görünmesi bilinen küçük eksiktir.

Açık PR'lar (10 Kasım, hepsi taslak): #38→#39→#40→#41 ve #44→#48 zinciri,
CI doğrulama PR'ları #52, #54, #55, #57. Cloudflare DEV Worker `nakgo-app-dev`
PR #48 dalından yayındadır ve PR #58 düzeltmesini içermez.

### 28 Ekim 2026 kaydı

Mobil uygulama Production'da gerçek hesaplarla çalışmaktadır. Auth kapalı,
Production boş veya yönetici yalnız DEV'de gibi eski notlar güncel değildir.

| Konu | 28 Ekim 2026 durumu |
| --- | --- |
| Repo / canlı adres | `yagizce/nakgo` / https://nakgo.vercel.app/ |
| Son uygulama değişikliği | [PR #37](https://github.com/yagizce/nakgo/pull/37), uygulama commit'i `d9764131ce431710ae1cb8c3ff49a721f94a14e1` |
| Doğrulanmış Production yayını | `dpl_C9dme3Am3brNuKV1A2TEL2CYuAzg`, READY, canlı alias aynı uygulama commit'inde |
| Uygulama kabuğu | `nakgo-v44-free-text-loading`; canlı sw.js HTTP 200 |
| E-posta / Google | Production bağlantısı açık; kayıt, e-posta doğrulama ve gerçek Google girişi kabulü tamamlandı |
| Yönetici | Sunucudan korunan tek aktif genel yönetici; diğer hesaplar panel/RPC erişimi alamaz |
| Belge inceleyici | Genel yöneticiden ayrı rol; Production geçici test yetkisi geri alındı, son kontrolde 0 aktif inceleyici |
| Yükleme tarihi | Yük ilanında zorunlu serbest metin; boş/yalnız boşluk reddedilir; Not ve ekler geçişi aynı |
| Fiziksel telefon kabulü | Kullanıcı iPhone 15'te Google sonrası yönetici panelini ve yeni metinle ilan yayımlamayı doğruladı |
| Migration | Son sürüm `20261028010000_load_timing_text`; DEV ve Production'da kayıtlı |
| GitHub koruması | PR, güncel dal, GitHub Actions kaynaklı quality-gate + verify gerekli; yönetici bypass engeli açık; force push/silme kapalı |

Bu commit ve deployment **son uygulama yayınının kanıtıdır**. Yalnız belge
commit'leri de main SHA'sını değiştirebilir. Yeni oturumda uzak ref/deployment
okunmadan bu tarihli değerler güncel HEAD diye sunulmaz.

Tamamlanan gerçek hesap kabulü: profil/oturum, iki hesap arasında ilan ve
fotoğraf, favori izolasyonu/yenileme, iki yönlü mesaj ve okunma, taşıma talebi ve
yükleme onayı, özel belge yükleme/indirme/inceleme, genel yönetici sınırları.
Uygulama kabulü bitti; devir belgesi işi dışında yeni iş başlatılmayacak.

## 2. Ürün sınırları ve kaynak seçimi

| Ürün | Kaynak | Kapsam |
| --- | --- | --- |
| Mobil web/PWA | `yagizce/nakgo` | Bu rehberin konusu |
| Kurumsal site | `yagizce/nakgo-website` | Ayrı repo; site/DNS değişikliği bu görevden çıkarılamaz |
| Deneysel kurumsal kaynak | `nakgo-corporate` / Next.js | Mobil ürünün temeli değildir |

Eski yerel kopya veya `codex/nakgo-email-auth` dalı güncel main'den geride
olabilir. Önce yerel status/HEAD/origin ve uzak main/ilgili PR karşılaştırılır.
Kullanıcının değişiklikleri korunur; toplu reset, temizlik ve staging yapılmaz.

Modüler HTML/CSS/klasik JavaScript + PWA kullanılır. React/Next.js/React Native
geçişi yoktur. Tek ortak JS kapsamı nedeniyle yükleme sırası ve ad çakışmaları
önemlidir. Marka turkuaz/sarı, iki tema, en fazla 430 px tek sütun ve alt menüdür.
Logo/splash/ikonları veya ürün alanları sebepsiz değiştirilmez.

## 3. Kaynak haritası

| Yol | Sorumluluk |
| --- | --- |
| [tools/project.js](../tools/project.js) | Tek JS/CSS modül yükleme sırası |
| [src/index.template.html](../src/index.template.html), [src/js](../src/js/), [src/css](../src/css/) | Düzenlenecek kaynaklar |
| [src/js/cloud.js](../src/js/cloud.js) | Eski host adaptörü, Supabase Auth/API; market/jobs/favorites/messages oturum durumları |
| [src/js/data.js](../src/js/data.js) | Veri normalizasyonu, tarih/metin ve form kuralları |
| [src/js/screens/post.js](../src/js/screens/post.js), [src/js/ui/post-draft.js](../src/js/ui/post-draft.js) | İlan formu, adımlar ve hesaba göre taslak |
| [src/js/features/listings.js](../src/js/features/listings.js) | Kart, düzenleme, kapatma/arşiv, süre ve ilan davranışı |
| [src/js/features/offers.js](../src/js/features/offers.js) | Bildirimler, rota alarmı ve demo sohbet (İşlerim ekranı ve taşıma talebi akışı kaldırıldı) |
| [src/js/features/account.js](../src/js/features/account.js) | Hesap, özel belge başvuruları ve nakgoDocuments durumu |
| [src/js/screens/profile.js](../src/js/screens/profile.js), [src/js/screens/admin.js](../src/js/screens/admin.js) | Profil, rol görünürlüğü ve yönetici paneli |
| [src/js/screens/inbox.js](../src/js/screens/inbox.js) | Görüşme/mesaj arayüzü |
| [src/js/screens/main.js](../src/js/screens/main.js) | Ekran yönlendirme |
| [src/js/ui/dialog.js](../src/js/ui/dialog.js) | Sheet, odak, inert arka plan ve kapatma |
| [api/auth/config.mjs](../api/auth/config.mjs) | Ortama bağlı açık istemci yapılandırması |
| [supabase/migrations](../supabase/migrations/), [supabase/tests](../supabase/tests/) | Şema/RLS/RPC ve rollback SQL kontrolleri |
| [assets/brand](../assets/brand/), [tools/brand.js](../tools/brand.js) | Logo kaynakları ve ikon üretimi |
| [index.html](../index.html), public/, www/ | Üretilen uygulama/yayın/mobil kabuk çıktıları |

Kaynak değişince `npm run bundle` çalışır; index.html elle düzenlenmez.
Sadece belge değişikliğinde bundle/SW değiştirilmez. public/ ve www/ Git dışı
çıktılardır. SW yalnız kabuğu önbellekler; kişisel API/dosya ve harita istekleri
önbelleklenmez. Kabuk değişirse SW sürümü ve eski cache'den geçiş doğrulanır.

## 4. Gerçek hesap, demo ve oturum güvenliği

Demo ilan/iş/mesaj/favori/üyelik yerel `yy2` gibi kayıtlardadır. Gerçek Supabase
SDK oturumu ve hesap verileri ayrıdır. Gerçek kaydı demo deposuna taşımayın.
`account_type` ürün tercihidir; yönetici, belge onayı veya Premium yetkisi vermez.

Auth; e-posta/şifre, e-posta doğrulama, Google PKCE ve recovery içerir. Resend
SMTP kurulumu/e-posta teslimi kabul edilmiştir; credential bu rehberde tutulmaz.
Google dönüşünde URL, hesap ve uygulama sürümü birlikte kontrol edilir. Farklı
originlerin oturumları farklı olabilir; bir sekmede giriş diğerini doğrulamaz.

Production config iki etkinleştirme anahtarı ve kesin Production URL'si ister.
Preview/Development, Production Supabase URL'sini; Production, DEV URL'sini
reddeder. Bu ortam denetimini yanlış env değerini telafi etmek için kaldırmayın.
Config yanıtı açık istemci ayarıdır; secret/service-role/OAuth anahtarı içermez.

Hesap değişimi sırasında geç yanıtlar, eski polling, rol, taslak ve blob URL'leri
temizlenir/reddedilir. Gerçek ilan oluşturulunca yalnız doğrulanmış sunucu yanıtı
listeye girer. Ağ hatasında yerel hayalet ilan veya sahte başarı üretilmez.

## 5. Çalışan ürün davranışları

### İlan, serbest yükleme metni ve işler

Profil/özel iletişim, sahiplik kontrollü ilan, fotoğraf, düzenleme, kapatma ve
arşivleme bağlıdır. İlanlar public anonim veri olarak açılmaz.

**Yük ilanı yükleme tarihi:** başlangıçta boş manuel alan, mevcut sınır 32
karakter. `bugün`, `yarın sabah`, `uygun olduğunda` gibi dolu metinler kabul
edilir. Yalnız boş/whitespace yayınlanmaz. Son adıma geçiş tarih için kesilmez.
Yeni metin `loading_text` içinde aynen saklanır ve çizim sınırında kaçışlanır;
`available_on` null, otomatik gün/bitiş tarihi yoktur. Metinli yük sahibi
kapatana/arşivleyene veya moderasyon kaldırana kadar açık kalabilir. Takvim günü
bilinmeyen metni bugün/yarın filtresine uydurmayın.

Eski takvim kayıtları değiştirilmemiştir; onların mevcut takvim düzenleme akışı
korunur. Yeni metinli yükün düzenlemesi de serbest metindir. Boş araç ilanının
müsaitlik tarihi/saat doğrulaması ayrı ve geçerlidir. Otomatik tarih/date picker,
varsayılan seçim veya alan altı açıklama eklemeyin. Ücret alanlarını geri getirmeyin.

Gerçek yük akışı: başkasının aktif yüküne talep → sahip kabul/ret → bekleyen
talebi geri çekme → taşıyıcının Yükledim işlemi → yük sahibinin yükleme onayı.
Bu, ödeme veya fiziksel teslimat takibi değildir. transport_jobs yalnız iki
katılımcıya açıktır; yazma RPC üzerinden geçer, ilan özeti geçmişte korunur.
Sayaçlar gerçek hesap toplamıdır. Yeni metinli yükün snapshot'ı da metni taşır.

### Favoriler ve mesajlar

Favoriler hesap bazında kalıcıdır; feed dışında kaydedilen ilanlar ve artık
ulaşılamayan ilan yer tutucusu desteklenir. Gerçek iki hesap izolasyonu,
yenileme ve kaldırma kabulü tamamlanmıştır.

Sohbet ilan sahibi ve konuk arasındadır. Mesaj/geçmiş/okunmamış toplamı/okuma
sınırı sunucudadır. Uygun olmayan ilandan yeni sohbet açılamaz; katılımcı geçmişi
korunur. Gönderim nonce ile idempotenttir; hesaba özel session taslağı reload ve
aç/kapa sonrasında korunur. Taslak saklanamazsa gönderim başlamaz. Görünür
mesajlar okunur; geçmiş okuma kaydırması korunur. Normal görünür polling 8 sn,
hata backoff en fazla 60 sn, ağ sınırı 15 sn'dir. Değişiklikte kaynakla doğrulayın.

### Özel belgeler ve bağımsız inceleme

carrier_applications, carrier_document_files/audit ve private carrier-documents
bucket kullanılır. JPEG/PNG kaynak boyut/piksel sınırıyla JPEG'e normalize edilir;
Storage JPEG ve en fazla 1 MiB kabul eder. SRC, K yetki, ruhsat türleri vardır.
Yollar sunucuda türetilir; overwrite yoktur. Reservation/finalize, yarım yükleme,
revizyon ve satır kilitleri korunur. Görüntüleme auth download + yerel blob URL'dir.

Akış draft → submitted → approved/rejected; withdraw onayı kaldırır. Gönderilmiş
dosya değiştirilemez. Dosya yükleme tek başına rozet vermez. Public minimal rozet
sonucu yalnız sunucu onayını taşır; özel dosyaya erişim vermez.

Son Production kabulünde normal test hesabının #5/#7 başvurularına üçer sentetik
JPEG yüklendi, ayrı inceleyici oturumunda indirilip açıldı; onay ve gerekçeli ret
iki hesaba yansıdı. İkisi de owner withdraw ile geri çekildi. Geçici inceleme
üyeliği test bitince kapatıldı; gerçek kişisel belge kullanılmadı. Gönderilmiş
belgelere erişim için yeni, ayrı yetki kapsamı gerekir.

### Tek genel yönetici

Profil → Yönetici paneli; `private.admin_members` her RPC'de doğrulanır. Tek
aktif üye unique index ile korunur. Rol yalnız strict true sunucu yanıtıyla
arayüzde görünür. Google sonrası profil hazır olmadan rol sorgulama hatası
[PR #36](https://github.com/yagizce/nakgo/pull/36) ile düzeltildi; kullanıcı
telefonda panelin ilk girişte göründüğünü doğruladı.

Sayım, kullanıcı/ilan arama/sayfalama, gerekçeli faaliyet askısı ve kaldırılması,
ilan kaldırma/kapalı duruma restore ve işlem geçmişi vardır. Askı Auth ban veya
oturum iptali değildir. Geçmiş ve önceden kabul edilmiş işi tamamlama korunur;
yeni faaliyet, talep ve kabul sunucuda engellenir. Eski ilanlar otomatik kaldırılmaz.
Kendi hesabına/aktif yöneticiye askı yapılamaz. Revizyon/audit ve atomik yazmalar
korunur; istemci aktör/audit oluşturamaz. Yönetici özel sohbet veya belge dosyası
listesi yetkisi almaz. [Yönetici teknik rehberi](admin-panel.md) ilk kurulum
adımlarını da içerir; mevcut ortama migration'ları yeniden uygulamayın.

## 6. Ortam ve migration kaydı

| Ortam | Supabase project ref | Son doğrulanan durum |
| --- | --- | --- |
| DEV / nakgo-dev | `axkotffqrsddbrazhcwj` | Son iki migration ledger'da kayıtlı; eski 13 sürümün ledger geçmişi tamamlanmış değildir |
| Production / nakgo-production | `fimlifldsivecezbxwuo` | 10 Kasım: 16 kaynak sürümü; `20261110010000_public_listings` aynı transaction'da ledger'a kaydedildi |

Üç önemli son sürüm:

- `20261026030000_single_admin_access`: tek aktif genel yönetici sınırı.
- `20261027010000_storage_service_activity`: Supabase'in iç Storage tamamlamasında
  eksik kullanıcı sub durumunu, yalnız güvenilir servis rolü ve tam rezervasyon
  eşleşmesiyle ele alır; RLS/bucket veya çağıran hesabın kurallarını genişletmez.
- `20261028010000_load_timing_text`: serbest yükleme metni, uyumlu ilan okuma,
  taşıma snapshot'ı ve yönetici sayımı. DEV/Production'a uygulandı; tekrarlanmaz.

Önceki şema; profil/profil detayları, ilan/fotoğraf/saat, işler, favoriler,
mesajlar/sender index, özel belgeler, admin panel/moderasyon migration'larını
kapsar. Tam sıralı kaynak [supabase/migrations](../supabase/migrations/) içindedir.
İlk Production profiles şeması doğrulanarak baseline olarak benimsenmiştir.
DEV'de ledger eksik diye bütün geçmişi yeniden çalıştırmayın veya geçmişi
incelemeden adopted saymayın. Gerçek şema, ledger ve kaynak birlikte karşılaştırılır.

Env **adları**: NAKGO_AUTH_ENABLED, NAKGO_PRODUCTION_AUTH_ENABLED,
SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY. Değer/sırları belgeye veya loga koymayın.
Preview env her yeni branch'e taşınmış varsayılmaz. Production/DEV hesapları,
UUID'leri ve rol üyelikleri birbirine taşınmaz.

Migration yazma/uygulama, main yayını ve rol değişikliği için güncel kullanıcı
kapsamını doğrulayın. Canlı uygulamadan önce rollback provası, sonra postcheck
ve ledger kaydı gerekir. RLS kapatma/tablo silme/veri kaybeden down migration
çözüm değildir. Rollback sequence numaralarını geri almaz; kesintisiz ID beklenmez.

## 7. Doğrulama ve kanıtın sınırı

Son uygulama değişikliğinin kabulü:

- Yerel `npm test` **603/603**, tam Chromium E2E **407/407**, bağımsız browser
  **198 kontrol / 11 senaryo** başarılı.
- PGlite **45 moderasyon + 15 Storage kontrolü**, **11 rollback SQL fixture**
  başarılı. PGlite sentetik Auth/Storage motorudur; gerçek servis/eşzamanlı
  çok bağlantı testi değildir.
- DEV ve Production'da son migration rollback provası ve gerçek SQL RLS,
  favori/mesaj/taşıma snapshot kabulü başarılı; sentetik kayıtlar rollback edildi.
- Gerçek Production test hesabıyla boş/whitespace publish reddi, `yarın sabah`
  ile oluşturma, reload/kart/detayda literal metin, `uygun olduğunda` ile düzenleme
  ve yalnız sentetik #22 kapatma geçti. Önceki kullanıcı ilanları değişmedi.
- Kullanıcı son mesajında **iPhone 15'te yeni yükleme metniyle ilanı
  yayımlayabildiğini doğruladı**. Bu telefon kontrolü artık beklemiyor.

Normal komutlar (Node 18+, sabit Python/Playwright gereksinimleri):

```sh
npm run bundle
npm test
npm run test:static
npm run test:gate
npm run test:e2e
npm run test:browser
```

`tools/admin-db-check.cjs` isteğe bağlı PGlite bağımlılığıyla SQL paketlerini;
`tests/admin_panel_browser.py` yönetici browser regresyonlarını çalıştırır.
Kurulum için [geliştirme rehberi](development.md) ve
[kalite kapısı rehberi](quality-gate.md) okunur. npm start yerel statik sunucudur;
gerçek backend/Auth ortamı yerine geçmez. Port/sandbox hatasında testi değiştirip
geçirmeyin; uygun erişimle doğrulayın veya sınırlamayı açıkça kaydedin.

UI değişikliklerinde mobil genişlikler, iki tema, sheet/klavye, uzun metin,
boş/hata durumu, hesap değişimi ve reload sınanır. Belge değişikliğinde link,
kaynak doğruluğu ve yalnız beklenen dosyaların değiştiği denetlenir. Başarılı
eski CI yeni commit için kanıt değildir; yeni PR'ın gerekli kontrolleri beklenir.

## 8. GitHub teslim ve güvenlik kuralları

Main'e doğrudan yazmayın. Ayrı dal/PR ve son main tabanını kullanın; var olan
PR'ın eski base'ini incelemeden değiştirmeyin veya eski uygulama dosyalarını
main'e taşımayın. Docs-only teslimde fark yalnız Markdown olmalıdır.

Koruma: PR + güncel dal + GitHub Actions kaynaklı `quality-gate` ve `verify`;
yöneticiler de kurallara tabi. Force push ve dal silme kapalıdır. Olağan kod
işinde korumalı test/guard/workflow değiştirilerek hata gizlenmez. Gerekli test
bakımı ayrı ve insan incelemeli iştir.

Tarihsel istisnalar: PR #21'de beş korumalı fark; PR #37'de serbest metin ürün
kararı nedeniyle üç mevcut test beklentisi incelendi ve yalnız kesin sürüme
kullanıcı istisnası verildi. PR #37 `verify` ve `admin-regression` geçti;
quality-gate **61/64** kaldı. Bu sonucu tüm CI yeşil diye anlatmayın. Geçici
admin bypass istisnası merge ardından hemen kapatılıp yeni GET ile doğrulandı.
Bu izinler sonraki işe taşınmaz; koruma/guard/workflow kalıcı gevşetilmedi.

Bu rehberin eski PR #32 tabanı DEV idi. Belge tesliminde dal güncel main
kaynaklarıyla eşitlenip PR main'e yönlendirilir; yalnız AGENTS.md, README.md ve
bu rehberin farkı kalmalıdır. Uygulama/env/veritabanı/yetki değişikliği bu
belge tesliminin kapsamında değildir.

## 9. Korunacak veriler ve yeni ajan için kapanış

Gerçek kullanıcı ilanı, mesajı, işi veya özel dosyası temizlik için silinmez.
DEV'deki orijinal kabul kayıtları ve geçmiş işler korunur. Production'daki
sentetik kapalı araç, tamamlanmış yükleme onayı/iki test mesajı, geri çekilmiş
belge başvuruları ve kapalı sentetik #22 kayıtları geçmişte kalabilir. Bunları
gerçek taşıma veya aktif doğrulama olarak sunmayın. Kullanıcının kendi ilanına
ve belge taslağına dokunmayın. Private sentetik dosyaları izinsiz kalıcı silmeyin.

Ödeme/Premium entitlement, push, mesaj ekleri, Apple girişi veya gerçek telefon
numarası doğrulaması tamamlanmış kabul edilmez. Bu liste backlog yetkisi veya
sonraki adım talimatı değildir; kullanıcı kapsamını bekleyin. Bu oturumda başka
özellik/entegrasyon işi yapılmayacak.

Eski [mimari](architecture.md), [ürün](product.md),
[ilk Supabase kurulumu](supabase-setup.md) ve yönetici kurulum belgeleri demo/ilk
kurulum aşamalarına ait ifadeler de içerir. Güncel davranış için önce bu tarihli
rehber, ardından uzak main kaynakları/RPC, gerçek ortam ve son kullanıcı kararı
birlikte incelenir. Eski kurulum adımı mevcut sisteme körlemesine uygulanmaz.

Yeni sohbet için kısa başlangıç metni:

> NakGo için önce AGENTS.md ve docs/PROJECT_HANDOFF.md oku. Yerel değişiklikleri
> koruyup uzak main/PR/CI ve hedef ortamı doğrula. Production Auth açık; tek
> genel yönetici ile belge inceleyici ayrı. Yükleme tarihi yükte zorunlu serbest
> metin; Not ve ekler geçişi aynı, araç takvim doğrulaması ayrı. Kullanıcı iPhone
> kabulünü tamamladı. Girişsiz ziyaretçi açık ilan fonksiyonuyla gerçek ilanları
> görür, iletişim için hesap gerekir. Kurulu migration'ları tekrar çalıştırma;
> ledger eksikliğini yeniden çalıştırmayla çözme. Main yayını Vercel'de elle ve
> ayrı onayla yapılır. Eski bypass iznini kullanma. Yalnız yeni kullanıcı talebinin
> kapsamındaki işi yap; sır veya hesap kimliği yayımlama.
