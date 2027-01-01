# NakGo DEV 193

İki Cloudflare önizlemesi aynı Git commit’inden derlenir. Kullanıcı
uygulamasında yalnız hesaba ait ilanı kapatma ve yeniden yayınlama açıktır.
Panel, doğrulanmış tek yöneticinin mevcut yetkilerini kullanır.

- Depo kökünden: node ops/dev-193/app/build.cjs
- PowerShell: $env:NAKGO_PANEL_TOOLS='dev-193'
- Depo kökünden: node ops/dev-193/admin/build.cjs
- Her klasörde: node test.mjs ve ilgili Python tarayıcı testi.
  Paket klasöründe npm install ile Miniflare kurulur. Python testleri için Playwright ve Chromium gerekir.

SQL dosyaları yalnız nakgo-dev (axkotffqrsddbrazhcwj) içindir.
01–04 sırasıyla mevcut v0 şeması üzerinde daha önce uygulandı.
İşletimdeki DEV projesine tekrar uygulamayın. Test SQL’i geçici
kayıtlarla çalışır ve işlemi geri alır. Migration’lar otomatik
migration dizininin dışındadır. Testten önce boş duyuru, kapalı
bakım ve boş mazot ayarı gerekir.
05 numaralı SQL, mevcut RLS politikalarını koruyarak doğrulanmış ilan
sahibinin kendi manuel ilanını kapatmasını sağlar. Kabul testi
`owner-close-test.sql` içinde çalışır ve geri alınır.
Sonraki `20261222100000_owner_listing_lifecycle.sql` migration’ı
deponun ortak migration dizinindedir. DEV’de doğrulamayı
`owner-lifecycle-test.sql` ile yapın.

Cloudflare hedefleri nakgo-193-dev ve nakgo-admin-193-dev.
Önceki Worker sürümüne geri dönülebilir. Dağıtım için mevcut DEV
bağlantı değeri korunur. Anahtarlar ve derleme çıktıları Git’e alınmaz.

Her Worker ve kendi statik paketi birlikte sürümlenir. Geri dönüşte de
aynı çift geri alınır. Yeni istemci, config yanıtındaki surface değeri
eksik veya yanlışsa oturum açmaz. Önceki istemci bu alanı denetlemez.
Temiz kopyada iki derlemeden sonra ops/dev-193 içinden
`node separation.test.mjs` ve `python separation_browser.py ../../www/supabase.js`
çalıştır. SDK için mobil hazırlığın ürettiği dosyayı kullan. Tarayıcı testi
dosyanın bütünlüğünü doğrular ve yalnız sentetik yanıt kullanır.
Canlı ortamda Access, tek yönetici ve veritabanı izinleri ayrıca doğrulanmalı.

### Veri kaynakları

Kullanıcı profili mevcut destek bağlantısını kullanır. Yönetici paneli
ayrı `privacy_cases` yetkisiyle kuyruğu işler. Silme talebi hesap silme
işlemini tetiklemez. `source-acceptance-test.sql` iki sentetik kullanıcı
ile izolasyonu, kararın kullanıcıya yansımasını ve WhatsApp kaynağının
izinli otomatik yayınını DEV’de doğrular. İşlem geri alınır.

Bu iki önizleme Meta webhook’u sunmaz. Meta test numarası ve `messages`
aboneliği için ayrı DEV alım Worker’ı gerekir. İmzayı, hedef test hesabı ve
numara kimliğini doğrulayın. Kuyruğa yazma ve işleme için yalnız DEV’de
yetkili sunucu kimliği kullanın. Mevcut rıza/izin koşullarına göre,
kaynakla eşleşen ve ilan süresini kapsayan kayıt olmadan yayın yapılmaz.
Panelin kaynak bağlantısı bir WhatsApp grup üyeliği veya grup izni kanıtı
değildir. Bağlantı öncesi grup kaynağına özel Meta uygunluğunu doğrulayın.

Sürüm sırası: mevcut `owner_listing_lifecycle` ve `admin_app_settings`,
ardından `20261222105603_privacy_data_source` ve
`20261222105606_whatsapp_data_source`, en son istemci ve panel. Bu iki
migration temiz ortak şemayı hedefler. Eski DEV kaynak tabloları bulunan
ortama doğrudan yeniden uygulamayın. KVKK incelemesi için tek doğrulanmış
yöneticiye `privacy_cases` yetkisi ayrıca ve açık onayla verilir. Araç
otomatik rol atamaz ve silme talebini sonuçlandırarak hesap silmez.
WhatsApp alımı varsayılan olarak kapalıdır. Meta kabulü, ham kaynakların
saklama/karartma kuralı ve Cron onaylanana kadar açılmamalıdır.
Alım Worker’ı için yalnız dört kuyruk RPC’sine yetkili `nakgo_wa_worker`
rolü hazırlanır. Migration bu rolü dış bağlantıya açmaz. Meta kabulünde
Worker’ın dar yetkili kimlik bağlantısı ayrıca kurulmalı ve sınanmalı.
Aydınlatma metnindeki veri sorumlusu ve resmi başvuru kanalı kesinleşmeli.
