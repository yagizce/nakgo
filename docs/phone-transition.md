# Telefonla giriş geçişi

SMS çalışması beklemede. Telefonla pazar erişimi değişikliği `ops/release/20261218181920_verified_phone_marketplace.sql` içinde inceleme için tutuluyor. Aktif migration zincirine dahil değildir. Yeniden ele alınırken güvenilir test şemasında Auth alanlarını ve anonim kullanıcı reddini ayrı inceleyin. DEV provası gerçek kod göndermez.

18 Aralık 2026 • Yalnız nakgo-dev üzerinde 20261218184559 uygulandı ([SQL](../ops/dev/archive-phone.sql)). Şifreli yedeğin yerel provasında 73 tablo, 72 yabancı anahtar ve geri alma doğrulandı. Mevcut ilan içeriği ve RLS değişmedi. Arşiv dalında ana zincirin tonaj ve telefon dosyalarını tekrar çalıştırmayın. İki parametreli iletişim çağrısı mevcut izinli işleme gider, tıklama saymaz. DEV'de misafir listeleme RPC'si yok. Anonim erişim ayrıca değerlendirilmeli. İstemci henüz yayımlanmadı. Gerçek SMS ve Production işlemi yapılmadı.

1. DEV'de Supabase telefon doğrulaması, SMS sağlayıcısı, 6 haneli kod, kötüye kullanım ve harcama sınırlarını ayarla. Otomatik telefon onayı kapalı olsun. Geçiş boyunca sunucuda yeni kullanıcı kaydını sınırla.
2. Yalnız DEV önizlemesinde NAKGO_PHONE_AUTH=link ile mevcut hesapta Profil → Telefonumu doğrula. İlan/profil telefonu kimlik kanıtı değildir. Çakışmada veya eski hesaba erişilemediğinde otomatik birleştirme yapma.
3. sms modunda yeni hesap açmadan SMS girişini ve aynı UUID ile ilan, favori, alarm ve erişim yetkilerini doğrula. Tüm hesaplara geçiş imkânı sunulmadan eski yöntemleri kapatma. Kayıt açılacaksa sms-register modunu yalnız geçiş sonrası değerlendir.
4. Arayüz tek başına yeterli olmaz. E-posta, parola, Google, eski oturumlar ve doğrudan Auth API yollarını sunucuda sınamadan çıkış verme. Yönetici alanı aynı Auth projesini kullanır. Alternatif yönetici erişimini sınamadan sağlayıcı kapatma. Cloudflare Access korunur.
5. Sorunda yeni kayıtları durdur. Eski sağlayıcıları ve önceki istemci ayarlarını geri getir. Telefonla açılmış hesapların erişimini koru. Boş tonajlı ilan varsa NOT NULL kısıtını geri ekleme.

## Canlı SMS bütçesi (henüz uygulanmadı)

[Ayrı SQL paketi](../ops/release/sms-guard.sql) ilk SMS rezervasyonundan itibaren Türkiye saatine göre bir takvim ayı boyunca son 24 saatte 500, ardından 200 denemeye izin verir. Geçişte önceki 24 saat sayılır. Numara sınırları değişmez. Başarısız veya belirsiz gönderimler de kotaya dahildir. 5.000 kredi tam kullanımda ilk 10 güne yeter. Canlı onayından önce kurmayın. Başlangıç kaydını yeniden dağıtımda koruyun.

## DEV SMS hazırlığı

Yalnız nakgo-dev üzerinde 20261219075930 ile ops/dev/sms-guard.sql kuruldu. Rezervasyon 60 saniye, numara başına saatte 3, 24 saatte 5, DEV toplamında 24 saatte 20 denemeyle sınırlı. Belirsiz gönderimleri otomatik tekrar etme. Son 40 rezervasyonda yalnız anahtarlı özetler, zaman ve kabul durumu tutulur.

Gönderim ve bakiye varsayılan olarak kapalı. Yalnız izole DEV Preview için sunucuda IM_KEY, IM_HASH, IM_SENDER (onaylı NAKGO), SMS_HOOK_SECRET, bağımsız SMS_HASH_KEY, SMS_DEV_PHONE_HASHES ve DEV Supabase secret gerekir. İzin listesi, phone:905… metninin SMS_HASH_KEY ile HMAC-SHA256 küçük harfli hex özetlerinin virgüllü listesidir. Değerleri dosyaya yazma. NAKGO_SMS_BALANCE=dev yalnız yönetici özetinde yenilenir. NAKGO_SMS_SEND=dev-allowlist ve /api/auth/sms kancası gerçek gönderim açar. Onaydan önce açma. Gerçek kabul öncesi CAPTCHA, Supabase istek sınırları ve kanca erişimini denetle.

Misafir SQL’i ops/dev/guest-listings.sql içinde ayrı tutulur. Yalnız kapsamı onaylanan DEV üzerinde uygulanabilir. Testler için node --test tests/sms-dev.test.mjs, PGlite ile tests/dev-guest.cjs ve tests/dev-sms-limits.cjs, Playwright ile tests/sms-preview-browser.py.
