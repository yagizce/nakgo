# Runbook: yayın haftası — Supabase Pro yedeğiyle ilk güvenli yayın

> Karar (6.12.2026, sahip): Production'da yalnız test verisi var. Yedekleme en sona bırakılır; Supabase Pro yayından
> 3–5 gün önce alınır. İlk güvenli yayının yedeği Pro'nun günlük yedeğidir. Bizim şifreli R2 hattımız (B7) ve elle ilk
> yedek yolu (bootstrap/K9) silinmez; B7 yayından sonra etkinleştirilir. Bu runbook'taki her Production adımı **ayrı onay**
> ister; hiçbiri otomatik değildir.

## Önkoşul (Pro'dan önce, kod tarafı)

- `nakgo/altyapi` değişiklikleri commit'li ve CI'da PostgreSQL 17 ile yeşil (pg_dump'lı testler dahil).
- Production'daki uygulanmış migration listesi değişmedi (32; `tests/backup/b8-bootstrap.test.cjs → PROD_APPLIED`).

## Adımlar

1. **Pro'ya geçiş (sahip, panelden).** Harcama sınırı (spend cap) açık kalır. Tarih/saat not edilir.
2. **İlk günlük yedek.** Panel → Database → Backups'ta ilk yedeğin göründüğü doğrulanır (24 saate kadar sürebilir).
   Görünmeden 3. adıma geçilmez.
3. **Geri yükleme provası (Production'a DEĞİL).** Yedek, Production'ın üzerine geri yüklenmez: geri yükleme sırasında
   proje erişilemez olur ve mevcut veri ezilir. Prova, yedekten **yeni ve geçici bir projeye** yapılır (Supabase:
   "Duplicate Project" / yeni projeye geri yükleme). Geçici projede salt okunur denetim:
   - `public` ve `private` tablo listesi ve satır sayıları Production'la aynı mı (test verisi);
   - `supabase_migrations.schema_migrations`: 32 sürüm, son sürüm Production'la aynı;
   - `cron.job`: iki iş (`nakgo-retention`, `nakgo-daily-stats`), zamanları repodaki migration'larla aynı;
   - RLS açık tablolar ve politika sayısı Production'la aynı.
   Sonuç tutanağa yazılır. Geçici projenin ücreti varsa önceden kontrol edilir.
4. **Bekleyen migration provası (geçici projede, ayrı onay).** İlk 32 sürüm doğrulanırsa bekleyen 24 migration önce geçici projeye dosya sırasıyla
   uygulanır; şema özeti `supabase/schema/snapshot.txt` ile 0 fark ve API sözleşmesi v0+v1 geçmeli
   ([migration-rehearsal.md](migration-rehearsal.md)'deki kurallar: `lock_timeout=5s`, `statement_timeout=60s`, hata
   olursa dur). Geçici proje prova bitince silinir.
5. **Salt okunur yetki denetimi (Production, ayrı onay).** `postgres` rolünün `cron.job`,
   `supabase_migrations.schema_migrations`, `storage.bucket_lifecycle_states` ve `storage.lifecycle_abandoned_artifacts`
   üzerinde `has_table_privilege(…,'SELECT')` ve `row_security_active` sonucu (B7 için; yayını engellemez, kaydedilir).
6. **Migration'lar Production'a (ayrı onay).** Yalnız 2–4 tamamsa, aynı gün alınmış günlük yedek panelde görünürken.
   Uygulamadan hemen önce panelden yedeğin tarihi yeniden kontrol edilir.
7. **Son kontrol ve yayın.**

## Pro yedeğinin sınırları (bilinçli kabul)

- 7 gün saklanır; aynı sağlayıcıdadır; başarısız olursa bize alarm gelmez.
- Storage API ile saklanan nesneler yedekte **yoktur** (`storage.objects` boş tutulur; dolarsa ayrı iş:
  [../storage-files.md](../storage-files.md)).
- Özel rollerin parolaları günlük yedekte yoktur; geri yüklemeden sonra yeniden ayarlanır (yedek rolü dahil).
- Abonelik ve replikasyon yuvaları geri yüklemeden önce kaldırılıp sonra yeniden kurulur.
- Bu sınırlar yayından sonra B7 (şifreli R2 kopyası, 14 gün, alarm) ile kapatılır.

## Yayından sonra (B7)

Anahtar töreni (A/B, K1, K2, K7; K9 gerekmez), R2 kovaları ve bucket lock, GitHub `backup-production` ortamı, yedek
rolü, izleme Worker'ı, G1–G15 ve V4–V8 doğrulaması, ardından 6 saatte bir zamanlama. Ayrıntı:
[bootstrap-first-backup.md](bootstrap-first-backup.md) → "B7'ye geçmeden önce ayrı iş", [../../backup-design.md](../../backup-design.md).
