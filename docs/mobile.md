# PWA ve mobil kabuk

Manifest adı NakGo; maskable simge daha geniş güvenli alan ve tam zemin kullanır. SW ağ önceliklidir; daha önce açılmış sayfa çevrimdışı kullanılabilir. Font ağı yoksa sistem fontu kullanılır. Web düzeni safe-area ve visualViewport yükseklik değişimini, azaltılmış hareket tercihini destekler.

Resmi adres https://nakgo.vercel.app. Paylaşım ve canonical bu domaine gider; manifest/SW yolları aynı origin'e göreli kalır, API önbelleğe alınmaz. Marka/domain sürümünde kabuk cache sürümü güncellenmiştir. localStorage, PWA kurulumu ve cache origin'e bağlıdır: başka domainin yerel kayıtları kendiliğinden yeni domaine taşınmaz. Eski origin'deki veriler silinmez; depolama anahtarları ve veri şeması korunur. Domain geçişi ortak backend veya otomatik veri aktarımı eklemez.

Capacitor yapılandırması web dosyalarını `www/` altından alır. Android DEV
paketi `com.nakgo.app.dev` kimliğini ve ayrı oturum deposunu kullanır.
Native içinde service worker kapalıdır.

1. Node 24, JDK 21 ve Android SDK 36 ile depo kökünde `npm ci` çalıştır.
2. `npm run mobile:prepare:android-dev` çalıştır. Araç DEV Auth hedefini
   doğrular, bağlantıyı DEV adresiyle sınırlar ve istemciyi paketler.
3. `android` klasöründe `gradlew.bat :app:assembleDebug` çalıştır.
   APK, `app/build/outputs/apk/debug/app-debug.apk` altında oluşur.

Telefon testi için `gradlew.bat :app:assembleFieldTest` çalıştır.
`app/build/outputs/apk/fieldTest/app-fieldTest.apk` küçültülür ve hata ayıklama
kapalıdır. DEV test imzası kullanır. WebView otomasyonu için debug paketini kullan.
Mağaza derlemesi kapalıdır. DEV e-posta ve parola oturumu
kullanılır. Native OAuth geri dönüşü ve mağaza imzası ayrı hazırlık gerektirir.
Yerel Android WebView kabulü için `tools/android-dev-smoke.py` kullanılabilir.
Yalnız boş test emülatöründe çalıştır. Test WebView depolamasını sıfırlar ve
Supabase yanıtlarını taklit eder. `--live-fuel` ile gerçek EPDK il fiyatlarını
kullanarak kart ve detay tutarlarını karşılaştırır. Android, il kodunu doğrudan
EPDK'ya gönderir. Fiyat önbelleği 6 saat geçerlidir.
