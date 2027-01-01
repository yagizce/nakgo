# SMS giriş provası

Yerel #203 (cf507ab) ile SMS dalının (62d6c5d + yerel düzeltmeler) gerekli parçaları ayrı prova dosyalarında kullanılır. İkinci çalışma dizini gerekmez. Python Playwright, Chromium, WebKit ve index.html ile SRI özeti eşleşen www/supabase.js gerekir. `python ops/sms-rehearsal/browser.py` SMS parçalarını yalnız bellekte birleştirir. Tüm HTTP yanıtları sentetiktir. SDK gerçektir, Auth sunucusu taklittir.

ops/sms-rehearsal içinde PGlite erişimiyle çalıştırılacak kontroller

    node --test tests/sms-dev.test.mjs tests/sms-preview.test.mjs ops/dev/sms-offline.test.cjs
    node tests/dev-sms-limits.cjs
    node tests/release-sms-limits.cjs

Gerçek gönderim varsayılan olarak kapalı kalmalı. Tekrar denemede aynı olay kimliğini koru. Belirsiz sağlayıcı yanıtında ikinci gönderim yapma. Telefon bağlama sırasında mevcut hesap ve Auth doğrulaması şarttır. İlan numarası kimlik kanıtı değildir.

Canlı öncesi ayrı işler: #203 ile kalıcı entegrasyon, eski hesapların UUID korumalı geçişi, yönetici kurtarma yolu, gerçek Auth kod süresi/tek kullanım ve deneme sınırları, onaylı göndericiyle DEV teslimi. Yerel kota SQL dosyaları uzak ortama uygulanmadı.
