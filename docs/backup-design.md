# Yedekleme tasarımı (B7)

Durum: B7-A kodu ve testleri tamam (PR #127–#131, `nakgo/altyapi`'ye birleşti; `main`'de değil). B7-B test iş akışı hazır, çalıştırılmadı. Hiçbir kova, gizli anahtar, ortam, Worker ya da
zamanlama oluşturulmadı. Gerçek altyapı adımları B7-B/C'de ve her biri ayrı onayla yapılır.

Bu belge önceki (16.11.2026) taslağın yerini alır. Değişen kararlar: günlük → 6 saatte bir; 14 gün → kural olarak 15 gün;
R2 yaşam döngüsüyle silme → uygulama kapısıyla silme (D1); yasal kayıtlar için tam liste kanıtı ve imzalı zincir.

## Kararlar

| Konu | Karar |
|---|---|
| Sıklık | 6 saatte bir `pg_dump`. RPO 24 saat bir **hedeftir**, garanti değil. Alarm: 13 saat uyarı, 19 saat kritik. |
| Depo | Ayrı R2 kovası (tercihen ayrı Cloudflare hesabı). Kilit: `db/` 14 gün, `audit/` 90 gün. |
| Silme | Yaşam döngüsüyle otomatik silme yok (D1). Kapı varsayılan kapalı; K3 kanıtı ve PR onayı olmadan açılmaz. |
| Şifreleme | `age`, iki çevrim dışı alıcı (A, B). Alıcı listesi hash'i repo'da sabit. |
| İmza | K1 (CI): manifest, kontrol noktası, silme kaydı. K2 (çevrim dışı sahip): serbest bırakma ve K6 muafiyeti. K9 (çevrim dışı imza makinesi): elle yedeğin (bootstrap, K6b) manifest gövdesi ve kaydı, L2 doğrulamasından sonra; güven çapası kâğıtta ve `config.json`'da. K1/K2/K9 ayrık. |
| Gizlilik | K7 (CI): kontrol noktası gövdelerinin şifrelenmesi. |
| Bağlantı | Yalnız `nakgo_backup` rolü (BYPASSRLS, üyelik yok, `public`/`private` SELECT, Auth/Storage yalnız sabitlenmiş dışa aktarma fonksiyonlarıyla); Supavisor oturum modu 5432; `sslmode=verify-full`. 6543 reddedilir. |
| Doğrulama | Her çalışmada S1 (düz PG17'ye geri yükleme ve denetim). S2a/S2b ayrı ve elle. |
| Production'a geri yükleme | Otomatik değil; yalıtılmış projeye, ayrı onayla. |
| K5 (şifreli e-posta eki) | Uygulanmadı; kapalı. Açılması ayrı tasarım ve onay ister. |
| K6 (muafiyet) | Production'da kodda kalıcı olarak kapalı; test ortamında da `config.json` varsayılanı kapalı. |
| Tek kullanımlılık (K2) | R2 koşullu yazma ve tutarlı okuma (V1, V2) kanıtlanana kadar iddia edilmez (`single_use_guaranteed=false`). |

## Bölümler

- A1 — yedek rolü ve yetki denetimi: [backup/privilege-audit.md](backup/privilege-audit.md)
- A2 — tutarlı anlık görüntü, S1, şifreleme, depo, manifest, silme kapısı: [backup/core.md](backup/core.md)
- A3 — yasal kayıt kanıtı, kontrol noktası zinciri, olaylar, K2/K6: [backup/legal-evidence.md](backup/legal-evidence.md)
- A4 — orkestratör (`tools/backup/run.cjs`), silme günlüğü (`tools/backup/deletion-journal.cjs`: önce imzalı niyet, sonra imzalı sonuç), iş akışı (`.github/workflows/backup.yml`, etkisiz), izleme Worker'ı
  (`ops/backup/monitor/`, dağıtılmadı), yapılandırma (`ops/backup/config.json`, bilinçli olarak eksik)
- B8 — ilk Production yedeği (bootstrap kipi, `tools/backup/bootstrap.cjs`), kapsam denetimi (sınıflandırılmamış
  Auth/Storage/Vault tablosu → dur), yönetim verisi (zamanlanmış işler, migration geçmişi; `tools/backup/restore-meta.cjs`),
  bekleyen migration provası (`tools/backup/migration-rehearsal.cjs`). Testler: `tests/backup/b8-*.test.cjs`.

## Runbook'lar

- [Anahtar töreni](backup/runbooks/key-ceremony.md)
- [Geri yükleme ve felaket kurtarma (S1/S2a/S2b ve durdurma koşulları)](backup/runbooks/restore-dr.md)
- [Tatbikatlar](backup/runbooks/drills.md)
- [Alarmlar ve izleme](backup/runbooks/alarms.md)
- [Olay inceleme, K2 serbest bırakma, K6 muafiyeti](backup/runbooks/release-waiver.md)
- [K6b istisnai elle döküm](backup/runbooks/k6b-manual-dump.md)
- [K6b-0 ilk Production yedeği (bootstrap)](backup/runbooks/bootstrap-first-backup.md)
- [Elle yedeğin çevrim dışı imzası (K9): run → offline-sign → finalize](backup/runbooks/offline-signing.md)
- [T8 referans ölçümü: ne kanıtlar, ne kanıtlamaz](backup/runbooks/reference-measurement.md)
- [Bekleyen migration'ların geri yüklenmiş kopyada provası](backup/runbooks/migration-rehearsal.md)
- [Saklama ve yasal kayıtlar](backup/runbooks/retention-legal.md)
- [Yayın haftası: Supabase Pro yedeğiyle ilk güvenli yayın](backup/runbooks/pro-launch.md)

## Neden otomatik çözme yok
Otomatik çözme gizli anahtarın CI'da durmasını gerektirir; CI'ı ele geçiren herkes bütün yedekleri okuyabilir. Bunun
yerine her çalışmada şifrelemeden önce S1 ile geri yüklenebilirlik, ayda bir çevrim dışı tatbikatla anahtarın çalıştığı
kanıtlanır.

## B7-B'ye geçiş ENGELLERİ
1. **Yedek rolü (A1, B7-A5'te daraltıldı):** üyelik yok; Auth/Storage yalnız `private.nakgo_backup_*` dışa aktarma
   fonksiyonlarıyla (migration `20261118000000_backup_export.sql`). Oturum/yenileme belirteci tablolarına erişim yok.
   Gerçek projede V4–V8 doğrulanmadan B7-D'ye geçilmez: [backup/b7b-acceptance.md](backup/b7b-acceptance.md).
2. **Kabul edilmesi gereken kalan risk:** PUBLIC `pg_catalog` yan yolları (`lo_create`, `pg_logical_emit_message`, TEMP)
   süper kullanıcı olmadan kapatılamaz: [backup/side-channels.md](backup/side-channels.md). Sahibin açık kabulü gerekir.
3. **Storage dosyaları:** veritabanı yedeği yalnız meta veriyi alır. Dosya yedeği tasarımı:
   [backup/storage-files.md](backup/storage-files.md). Uygulanana kadar `storage.objects` dolu ise yedek durur.
4. R2 V1–V3: [backup/b7b-acceptance.md](backup/b7b-acceptance.md).

## #125 ve B1 API sözleşmesi
`supabase/contract/v0.json → migration_execute`: `nakgo_legal_page` ve `nakgo_legal_action` yalnız `authenticated`.
#125'in migration dosyası depoda yokken isteğe bağlıdır (veritabanında varsa imza ve roller birebir doğrulanır). Dosya
depoya girdiği anda zorunlu olur. #125'in migration'ı değişmedi. Birleştirme sırası: bu sözleşme değişikliği (#129)
#125'ten önce ya da onunla birlikte birleşmelidir; aksi hâlde #125 tek başına birleşirse `nakgo/altyapi`'de sözleşme
denetimi "sözleşme dışı çalıştırma yetkisi" verir.

## Gerçek altyapıda doğrulanması gerekenler (B7-B)
- V1: R2 koşullu PUT (`If-None-Match: *`) gerçekten 412 döndürüyor mu.
- V2: yazdıktan hemen sonra okuma ve listeleme tutarlı mı.
- V3: kova kilidi silmeyi ve üzerine yazmayı engelliyor mu.
- Supabase V4–V8: [backup/b7b-acceptance.md](backup/b7b-acceptance.md).
- S2a: iki geçici Supabase projesi arasında yöntem kanıtı.

## B7 için gereken onaylar
1. K3 test kovası ve V1–V3 kanıtı.
2. Anahtar töreni ve `config.json` PR'ı.
3. Production yedek kovası, kilit kuralları, belirteçler; çapa kovası.
4. GitHub `backup-production` ortamı ve gizlileri; yedek rolünün production'da oluşturulması.
5. İş akışının main'e alınması; zamanlamanın açılması.
6. İzleme Worker'ının dağıtımı.
7. Silmenin açılması (K3 kanıtı + K4 hukuk metni).

## İlk Production yedeği için gereken onaylar (B8, B7'den önce)
**Güncel karar (6.12.2026):** ilk güvenli yayının yedeği Supabase Pro'nun günlük yedeğidir; Pro yayından 3–5 gün önce
alınır ve bekleyen migration'lar o yedekten sonra uygulanır: [pro-launch.md](backup/runbooks/pro-launch.md). Aşağıdaki
elle ilk yedek yolu (K9) silinmedi; Pro alınmazsa ya da Pro yedeği yetersiz kalırsa geçerlidir.

Production Free planda; platform yedeği yok. Bekleyen migration'lar ve yedek rolü bu yedekten sonra gelir.
1. B8 kodunun incelenip `nakgo/altyapi`'ye alınması (yerel PG17 ve CI yeşil).
2. Anahtar töreni: en az A, B (age), K9 ve güven çapası; `recipients.txt`, `recipients_sha256`, `trusted_k9`,
   `active_k9`, `trusted_anchors`, `active_anchor_sha256` PR'ı; çapa hash'i kâğıtta.
3. Production'da salt okunur yetki ve kapsam doğrulaması (runbook ön koşul 3; yalnız evet/hayır ve tablo adları).
4. İlk yedeğin alınması: sahibin makinesinde, parolayı yalnız sahibin girdiği tek çalıştırma (`run`), ardından
   çevrim dışı imza makinesinde `offline-sign` (L2) ve `finalize`
   ([bootstrap-first-backup.md](backup/runbooks/bootstrap-first-backup.md), [offline-signing.md](backup/runbooks/offline-signing.md)).
5. Şifreli yedeğin iki çevrim dışı yerde saklanması.
6. Gerçek yedeğin çevrim dışı makinede geri yükleme ve migration provası
   ([migration-rehearsal.md](backup/runbooks/migration-rehearsal.md)).
7. Bekleyen migration'ların (1.12.2026: 22) Production'a uygulanması (prova raporuna bakılarak, ayrı karar).
8. B7'ye geçiş öncesi kod işi 1.12.2026'da yapıldı: K6b/B7 yolunda kapsam envanteri denetimi, sayım fonksiyonunun
   bekleyen tabloları sayması (`20261201000000_backup_guard_counts_pending.sql`) ve `cron.job` ile migration geçmişi için
   dışa aktarma fonksiyonları (`20261201010000_backup_export_meta.sql`). Production'a uygulanana kadar B7 kipi orada
   güvenli tarafta durur.
