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

## Veritabanı sözleşmesi ve gerçek PostgreSQL — B1

`npm run test:db` şunları çalıştırır:

- `admin-db-check`;
- şema kayma kontrolü (`schema-check`);
- API sözleşmesi v0 (`api-contract`);
- kasıtlı bozma testi (`contract-mutations`).

Varsayılan motor PGlite'tır (`NODE_PATH` ile `@electric-sql/pglite`). `NAKGO_PG_HOST` (soket klasörü veya localhost), `NAKGO_PG_PORT` ve gerekirse `NAKGO_PG_PASSWORD` verilirse aynı testler gerçek PostgreSQL sunucusunda koşar. Bunun için `pg` modülü `NODE_PATH`'te bulunmalıdır. Her çalışma için geçici bir veritabanı açılır ve sonunda silinir. Uzak host reddedilir.

CI'da `db-contract.yml` iki motoru da PostgreSQL 17 ile çalıştırır. Ayrıntılar [API sözleşmesi](api/contract-v0.md) ve [migration güvenliği](migration-safety.md) belgelerindedir.

## Yerel test bağımlılıkları (Linux / WSL)

Uygulama bağımlılıksızdır: kök `package.json` ve `package-lock.json` bilerek boştur ve test paketi eklenmez. Veritabanı ve
yedek testlerinin paketleri (PGlite ve node-pg) kilitli ayrı bir manifestle, **repo dışındaki** bir klasöre, kurulum
betikleri çalıştırılmadan kurulur ve `NODE_PATH` ile verilir. CI de aynı deseni kullanır.

| Paket | Sürüm | Kaynak |
|---|---|---|
| `@electric-sql/pglite` | 0.3.14 (bağımlılığı yok) | `tests/db/isolated-deps/package-lock.json` (sürüm ve `integrity`) |
| `pg` (node-pg) | 8.23.1 | Aynı lockfile; alt bağımlılık ağacı `ops/backup/ci/package-lock.json` ile birebir aynıdır |

Node 24.x gerekir (`package.json → engines`).

Kurulum (bir kez; lockfile değişince yeniden):

```sh
D="$HOME/.cache/nakgo-test-deps"
mkdir -p "$D" && cp tests/db/isolated-deps/package*.json "$D/"
npm ci --prefix "$D" --ignore-scripts --no-audit --no-fund
```

`npm ci` lockfile'daki sürümleri ve `integrity` özetlerini denetler; uyuşmazlıkta durur. Repo içinde `node_modules`
oluşmaz; `npm install` ya da kökte `npm ci` kullanılmaz. Bu klasör yalnız testler içindir: gerçek yedek, imza ve
araç paketi özeti `ops/backup/ci` kurulumuyla alınır (özet node-pg'nin bulunduğu `node_modules`'ın tamamını kapsar;
bu klasörde PGlite da olduğu için özet farklı çıkar).

Çalıştırma:

```sh
NODE_PATH="$D/node_modules" npm run test:backup     # PGlite (varsayılan)
NODE_PATH="$D/node_modules" npm run test:db         # bütün veritabanı testleri (test:backup dahil)
```

Gerçek PostgreSQL 17 için aynı `NODE_PATH` ile `NAKGO_PG_HOST` (soket klasörü veya localhost), `NAKGO_PG_PORT`,
`NAKGO_PG_PASSWORD`, PostgreSQL 17 istemci araçlarının klasörü `NAKGO_PG_BIN` ve gerekiyorsa `NAKGO_PG_SERVER`,
`NAKGO_PG_RUN_AS` verilir (değerler için `.github/workflows/db-contract.yml`). PostgreSQL 16 `pg_dump`/`pg_restore` 17
sunucusunu reddeder; o testler başarısız olur ve başarılı sayılmaz. PostgREST isteyen HTTP testleri `NAKGO_POSTGREST_BIN`
verilmezse atlanır; CI'da `db-http.yml` çalıştırır.

### Yerel gerçek PostgreSQL 17 (`tools/local-pg17.cjs`)

CI'daki iki adımın yereldeki karşılığı. Sürüm, özet ve `pg-symlinks.json` denetim betiği iş akışı dosyalarından okunur
(tek kaynak CI); paketler aynı klasöre (`NAKGO_TEST_DEPS`, varsayılan `~/.cache/nakgo-test-deps`) kurulum betikleri
çalıştırılmadan kurulur. Önce yukarıdaki test bağımlılıkları ve PostgreSQL 17 istemci araçları
(`/usr/lib/postgresql/17/bin`, başka yerdeyse `NAKGO_PG_BIN`) kurulu olmalıdır.

```sh
node tools/local-pg17.cjs install        # PostgreSQL 17 sunucu paketi: SHA-512, pg-symlinks denetimi, sürüm (db-contract.yml)
node tools/local-pg17.cjs db             # npm run test:db, gerçek sunucuda; pg_dump/age/sunucu eksikse atlanmaz, başarısız olur
node tools/local-pg17.cjs install-http   # PostgREST (sha256), node-pg + supabase-js, Miniflare (db-http.yml)
node tools/local-pg17.cjs http           # HTTP, supabase-js ve Workers testleri; atlanan test varsa başarısız
```

- Her koşu kendi geçici kümesini açar: yalnız `localhost`, işletim sisteminin verdiği boş port, rastgele parola, 0700
  soket klasörü. Makinedeki kümeler (ör. `17/main`, 5432) kullanılmaz ve değiştirilmez. Küme çıkışta ve Ctrl+C'de kapatılıp
  silinir.
- Unix soket yolu 107 baytı geçemez; bu yüzden soket klasörü `/tmp/nkpgs-*` altındadır. Elle küme açarken uzun bir
  klasör (`-k`) verilirse sunucu `Unix-domain socket path ... is too long` ile başlamaz.
- `test:db` içindeki PostgREST testleri ve G19'un `pgbouncer` alt testi bu adımda atlanır (CI'da da öyle); PostgREST
  testleri `http` adımında koşar, `pgbouncer` testi için paket kurulu olmalıdır (`sudo apt install pgbouncer`, ardından
  `sudo systemctl disable --now pgbouncer`; test kendi geçici örneğini açar).
- Miniflare varsayılan olarak `Request.cf` için Cloudflare'e bağlanır ve repo köküne `.wrangler/` yazar; `http` adımı bunu
  `CLOUDFLARE_CF_FETCH_ENABLED=false` ile kapatır.

**PGlite yoksa:** `NODE_PATH` verilmezse ya da paket kurulmamışsa testler başlamadan şu ham hatayla durur:

```text
Cannot find module '@electric-sql/pglite'
Require stack:
- …/tools/db-lib.cjs
- …/tools/backup/privilege-audit.cjs
```

Bu bir test hatası değil, eksik kurulumdur: yukarıdaki kurulumu yapıp `NODE_PATH` ile yeniden çalıştırın. `pg`
eksikse gerçek PostgreSQL modunda aynı biçimde `Cannot find module 'pg'` görülür. Hata metni bilerek kodda
değiştirilmez: `tools/db-lib.cjs` ve `tools/backup/` araç paketi özetinin içindedir.
