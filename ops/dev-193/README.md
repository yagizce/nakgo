# NakGo DEV 193

İki Cloudflare önizlemesi aynı Git commit’inden derlenir. Kullanıcı
uygulamasında tek yazma işlemi, hesaba ait ilanı kapatmaktır.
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

Cloudflare hedefleri nakgo-193-dev ve nakgo-admin-193-dev.
Önceki Worker sürümüne geri dönülebilir. Dağıtım için mevcut DEV
bağlantı değeri korunur. Anahtarlar ve derleme çıktıları Git’e alınmaz.
