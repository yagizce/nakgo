# #203 yerel kapasite provası

PostgreSQL 17, 12 bağlantı, 1.000 sentetik üye ve bir yönetici, fotoğrafsız 50.000 ilan. Her istekte 50 satır. Son çalışmada 6.000 okuma hatasız tamamlandı. Hızlar yerel makineye ve eşzamanlı diğer işlere bağlıdır.

| İstek | 500 p95 | 1.000 p95 | 1.000 p99 |
| --- | ---: | ---: | ---: |
| Misafir, ani | 1.168 ms | 2.389 ms | 2.520 ms |
| Üye, ani | 1.091 ms | 1.938 ms | 2.040 ms |
| İlanlarım, ani | 554 ms | 915 ms | 960 ms |
| Karma, 100 istek/sn | 19 ms | 20 ms | 25 ms |

Ani yükte süre bağlantı kuyruğunu içerir. Karma yük %25 misafir, %50 üye, %25 İlanlarım. Miniflare'da 25 eşzamanlı istekle iki Worker için yapılandırma uçları ayrı ayrı 1.000/1.000, p95 52 ms. Bu süre HTTP simülasyonudur. Cloudflare CPU, gerçek ağ ve Supabase plan kapasitesi ayrıca ölçülmeli.

Panelde üç sıcak sorgunun ortancası 2.627 → 153 ms. İşlev sahipleri, çağrı izinleri ve sonuçlar karşılaştırıldı. Yedinci migration yalnız ortak şemaya uygun. Alternatif tarih alanları bulunan DEV kopyasında durursa kontrolü kaldırma, o şema için ayrı sorgu hazırla.

Temiz #203 web çıktısıyla depo kökünden `node ops/capacity/worker.mjs` ve `python ops/privacy-rehearsal/parallel.py <PostgreSQL-bin> --capacity` çalıştır. Paralel yazma kontrolleri için aynı komutta `--writes` kullan. Bağımlılıklar Node pg, Miniflare ve Python 3.12+. Üretim veya uzak veritabanı kimlik bilgisi gerekmez.
