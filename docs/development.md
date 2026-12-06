# Geliştirme ve test

Yeni JS/CSS dosyasını `tools/project.js` sırasına ekleyin. Betikler ortak kapsamı paylaşır: üst düzey isimler çakışmamalı; başlangıç olayları `src/js/app.js` içindedir. Lint birleşik sözdizimini, isim çakışmalarını ve kaynak başlıklarını denetler. `npm run map -- --write` yerel docs/CODEMAP.md üretir.

`tests/run.js` sahte DOM ile davranışı ve yayın çıktısını denetler. Yeni testler tests/unit/ altında *.test.js olur. Yerleşim ve klavye gerçek tarayıcıda doğrulanmalıdır.

Tarayıcı testi için Python 3, `python -m pip install -r tests/requirements.txt` ve `python -m playwright install chromium` gerekir. Kurulu Chrome için NAKGO_BROWSER_CHANNEL=chrome kullanılabilir. NAKGO_E2E_URL testin yerel sunucu yerine önizlemeyi açmasını sağlar; korunan Vercel önizlemesi geçerli paylaşım bağlantısı gerektirir. Testler demo verisi oluşturur, gerçek ödeme veya taşıma yapmaz.

Tekrarlanan harita yakınlaştırma/şehir seçimi testlerinde döşemeler test verisiyle karşılanır; kamusal harita sunucusuna otomatik tarama yapılmaz. Gerçek sağlayıcı ve kaynak görünürlüğü önizlemede ayrıca kontrol edilir. Fiziksel iki parmak hareketi, dokunmatik kaydırma ve telefon klavyesi gerçek cihazda da denenmelidir.

Çalışan komutlar README'dedir. Kontrollerde 360/390/430 px ve masaüstünde iki tema, uzun metin/fiyat, boş sonuç ve görsel klavye alanı incelenmelidir. Fiziksel cihaz klavyesi ayrıca doğrulanmalıdır.

Uygulama her görünüm alanında en fazla 430 px genişliğinde, tek sütunlu telefon düzenini korur. Detay penceresi de aynı genişliği kullanır. Ana menü alttadır. İlan araçları ve form adımları `--nav-height` üzerinden menünün üstüne yerleşir; ana içerik bu alanlar için kaydırma payı bırakır. Yük/araç iletişimi ve sohbet alanları detayın kaydırılan içeriğinden ayrıdır. Tarayıcı matrisi bu işlemlerin kaydırmada görünür kaldığını, karşılaştırmayla çakışmadığını ve geniş ekranda telefon düzeninin korunduğunu denetler.

Özgün logo `assets/brand/logo.png` içinde değiştirilmeden saklanır (6.12.2026: yol ve konumlu N). Beyaz zemini çıkarılmış sürüm `assets/brand/logo-transparent.png`, koyu zeminler için N'si açık renkli sürüm `assets/brand/logo-transparent-light.png` içindedir (ikisi de özgün görüntüden iki renk ayrıştırılarak üretildi; kenar yumuşatması alfa kanalında korunur). `assets/brand/layout.json` işaretin kare çerçevesini ve sloganı belirler. `npm run logo` yerleşik Node modülleriyle 8 bit RGB/RGBA, interlace kapalı PNG'yi boyutlandırır: uygulama simgeleri beyaz zeminlidir (maskable simgede logo güvenli merkez alanında kalır), `icons/brand-logo.png` açık yüzeyler, `icons/brand-logo-light.png` üst çubuk, açılış ve karşılama gibi koyu yüzeyler içindir; temaya göre değişen yerlerde ikisi `logo-on-light`/`logo-on-dark` sınıflarıyla birlikte konur. `npm run bundle` sloganı aynı kaynaktan iki yere yerleştirir. Marka değişikliğinde önce logo, sonra bundle komutunu çalıştırın. Servis çalışanı görselleri çevrimdışı kullanım için saklar.

Vercel statik yayın kullanır. Kaynaklar/araçlar/belgeler .vercelignore ile dışlanır; index.html, manifest, SW ve icons/ yayınlanır. PR ve otomatik birleşme koşulları [kalite kapısı belgesindedir](quality-gate.md).

GitHub Actions `checks.yml`, her PR ve main güncellemesinde bundle/lint/birim testlerini, Chromium akışlarını ve mobil web çıktısını doğrular. İş akışı yalnızca okuma izni kullanır, deploy yapmaz ve uygulama sırlarına ihtiyaç duymaz. Action sürümleri commit SHA ile, Playwright test sürümü tests/requirements.txt içinde sabittir. Test kurulumu [Playwright’ın CI belgesini](https://playwright.dev/python/docs/ci-intro) izler.

`tests/reliability.py` gerçek formdan güvenli metin, depo dolması, bozuk kayıt, belge fotoğrafı, tarih, filtre, iletişim durumu ve iki temada kontrast senaryolarını kapsar; ana E2E komutu tarafından çağrılır. `tests/forms.py` taslak geçişleri, gecikmeli fotoğraf, geçersiz miktar/seçimler, favori/iş kaydı ve mazot hesabında hata sonrası tutarlılığı denetler. Geçici rapor ve ekran görüntüleri tests/shots altında tutulur.

Bundle satır sonlarını LF olarak sabitler; aynı kaynaklar Windows ve Linux’ta aynı index.html üretir. Yerel HTTP sunucusu tools/serve.js içindedir, dış ağa açılmaz; PORT ortam değişkeni ile port değiştirilebilir.

## SQL fixture kabulü — 26 Ekim 2026

`tools/admin-db-check.cjs`, 45 moderasyon kontrolünün ardından `supabase/tests/`
altındaki tüm SQL gruplarını migration'ların tamamı üzerinde çalıştırır. On grup
profil/iletişim, ilan/fotoğraf/saat, işler, favoriler, mesajlar, özel belgeler ve
tek yönetici moderasyonunu kapsar. Her gruptan sonra kullanıcı/ürün/Storage
kayıt toplamları ve aktif yönetici sayısı aynı kalmalıdır; PostgreSQL sequence
numaralarının rollback ile geri alınmadığı hesaba katılır.

Fixture kurulum yazmaları sentetik bir aktör kimliği kullanır. Moderasyon
korumaları kapatılmaz; eski güvenlik assertion'ları korunur. Yerel Storage
şeması yalnız gerçek servisin gereken sütun/izin sınırını taklit eder. Bu
PGlite testi fiziksel dosya servisi veya çok bağlantılı eşzamanlılık kanıtı değildir.

On SQL grubu, gerçek DEV şemasında da tek tek BEGIN/ROLLBACK sınırlarıyla
çalıştırıldı. Test öncesi/sonrası toplamlar aynı, mevcut tek yönetici korunmuştu.
Yeni rol, migration veya ürün davranışı bu test bakımıyla devreye alınmaz.
