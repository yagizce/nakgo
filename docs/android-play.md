# Android imzalama

- Prova AAB dosyasını `python tools/android-bundle-check.py android/app/build/outputs/bundle/playRehearsal/app-playRehearsal.aab <bundletool.jar>` ile kontrol et. Android assets/public ile paket içeriği eşleşmeli. Bu kontrol sadece imzasız DEV paketini kabul eder.
- Ayrı Android emülatöründe debug APK ile `tools/android-dev-smoke.py` çalıştır. Varsayılan fiyat sentetiktir. İletişim ekranları açılır, arama ve gönderim yapılmaz. Hesap silme yanıtı simüle edilir.

- JDK 21 ve SDK 36 ile `node tools/android-dev.cjs`, ardından android içinde `gradlew.bat :app:bundlePlayRehearsal :app:lintPlayRehearsal`. Çıktı imzasızdır. `com.nakgo.app.dev` yalnız prova içindir. Ayrı geçici anahtarla imzala, mağazaya gönderme.
- Play Console'da mevcut paket ve yükleme sertifikasını kontrol et. İlk kayıt için yalnız bir kez `tools\android-upload-key.cmd` çalıştır. Parola yöneticisi ve çevrimdışı şifreli yedek kullan. Anahtar ve parolayı depoya veya CI çıktısına koyma.
- Mağaza öncesi ayrı onayla gerçek uygulama kimliğini, artan versionCode'u, oturum dönüşlerini, hesap silme adresini ve tüm servis hedeflerini doğrula. DEV içeriğiyle release kapısını açma.
- Onaylı imzasız mağaza paketinde `jarsigner -keystore "%LOCALAPPDATA%\NakGoSigning\upload.p12" -signedjar signed.aab unsigned.aab upload` ve `jarsigner -verify -strict -keystore "%LOCALAPPDATA%\NakGoSigning\upload.p12" signed.aab upload` kullan. Sertifika SHA-256 değerini Play yükleme sertifikasıyla karşılaştır.
- Play App Signing uygulama sertifikasını OAuth için ayrıca doğrula. İç test kanalında teslim edilen APK'larda giriş, ilan, iletişim ve silme talebini doğrula. Ön lansman raporu ve veri güvenliği beyanını kontrol et.
