# Hata takibi

Uygulamadaki JavaScript hataları Sentry'de toplanır. Tarayıcı Sentry'ye doğrudan bağlanmaz:

1. `src/js/app.js` içindeki `reportClientError`, yakalanmamış hataları ve reddedilen sözleri (promise) `/api/client-error` adresine yollar. Yalnız kendi kodumuzun hataları gönderilir; sayfa başına en çok 5 hata gider ve aynı hata bir kez gönderilir.
2. `api/client-error.mjs` → `server/client-error.cjs` isteği doğrular:
   - Yalnız aynı alan adından gelen istekleri kabul eder.
   - Gövde 8 KB ile sınırlı.
   - E-posta, telefon benzeri numara, belirteç ve uzun anahtar metinlerini maskeler; adresten sorgu ve `#` kısmını atar.
   - Kullanıcı kimliği ve IP göndermez.
   - Ardından olayı Sentry'ye iletir.
3. Bu yol CSP'yi değiştirmeyi gerektirmez (`connect-src 'self'`). Sentry'nin tarayıcı kütüphanesi uygulamaya eklenmez.

## Ayar

| Vercel değişkeni | Ortam | Değer |
|---|---|---|
| `SENTRY_DSN` | Yalnız Production | Sentry projesinin DSN'i (AB bölgesi, `*.ingest.de.sentry.io`) |

- `SENTRY_DSN` yoksa ya da geçersizse uç nokta 204 döner ve hiçbir şey göndermez.
- Sentry proje ayarlarında **Data Scrubber** ve **Prevent Storing of IP Addresses** açık olmalı.

## Etiketler

- `surface`: `web`, `admin`, `android`, `ios`
- `kind`: `error` ya da `rejection`

## Mobil uygulama

Capacitor paketinde uygulama başka bir kaynaktan (origin) çalışacağı için istek adresi ve kaynak denetimi o aşamada uyarlanmalı.
