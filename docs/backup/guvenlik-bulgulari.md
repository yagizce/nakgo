# Yedekleme güvenlik bulguları

Yedekleme araçlarında bulunan güvenlik sorunlarının kaydı. Proje referansı, sunucu adı, kullanıcı ve parola bu belgeye
yazılmaz; örneklerde yer tutucu kullanılır.

## B-2026-11-29-1 – Hata çıktılarında bağlantı bilgisi (proje kimliği)

| Alan | Bilgi |
|---|---|
| Kayıt | 29.11.2026, PR #164'ün bağımsız incelemesi |
| Önem | Yüksek. Gizlilik riski var; yetki kazanma riski yok. |
| Durum | **Kapandı** (29.11.2026). Düzeltme PR #165 ile geldi: düzeltme commit'i `01bd11c`, `nakgo/altyapi`'ye merge commit'i `c02da45`. Kapanış gerekçesi: PR'daki 4 CI kontrolü başarılı; `db-contract` gerçek PostgreSQL 17 adımında yeni 12 testin hepsi age ve pg_dump ile çalıştı ve geçti. |
| Ne zaman kapanmalı | Anahtar töreninden ve ilk Production yedeğinden önce |

**Sorun.** `dump.cjs` `validateConn`, kurallara aykırı sunucu adını mesaja olduğu gibi yazıyordu. Bu ad proje
referansını içerebilir (ör. `db.<proje-ref>.supabase.co`). G19 raporu PR #164'te süzülüyordu, ama ilk yedeğin kendi
çıktısı (`bootstrap.cjs run` → `preflight`) süzülmüyordu.

**Senaryo.** Sahip `PGHOST` olarak havuzlayıcı yerine doğrudan bağlantı adını yazar, `run` reddeder ve hata
çıktısını yardım almak için bir sohbete ya da kayda yapıştırır.

**Taramada bulunan ek yollar (hepsi düzeltildi).**
- `dump.cjs`:
  - `pg_dump` stderr'inin son satırları nedene yazılıyordu.
  - Bağlanma hatası yakalanmadan fırlıyordu.
  - Salt okunurluk, kök sertifika okuma ve genel istisna yolları ham ileti yazıyordu.
- `bootstrap.cjs`:
  - `preflight` nedenleri ham iletiyle yazılıyordu.
  - Terminal satırları, cli durma satırı ve finalize sonucu ham ileti taşıyordu.
- `pipeline.cjs`: Döküm, yükleme, şifresiz klasör temizliği, manifest imzası ve manifest yükleme istisnaları ham
  ileti yazıyordu.
- `manifest.cjs` `safeReason`: Tırnaksız sunucu adı, IP ve kullanıcıyı maskelemiyordu.
- `k6b.cjs`: A1 denetim hatası ve cli durma satırı ham ileti yazıyordu.
- `run.cjs` (B7): Ham ileti şu yollarda yazılıyordu:
  - A1 denetim hatası;
  - yasal durum hatası (özetin `legal_error` alanı; CI günlüğü ve adım özeti);
  - silme günlüğü hatası (özetin `blockers` alanı);
  - karar kaydı hatası;
  - cli durma satırı.

**Düzeltme.**
- Ortak modül `tools/backup/safe-error.cjs`:
  - `errorDetail` bilinen hata türleri için sabit metin verir. G19'dan taşındı; G19 aynı işlevi kullanır.
  - `safeError` önce bilinen türün sabit metnine bakar. Aracın kendi hatalarında iletiyi korur: bunların kodu `nakgo_`
    ile başlar ve iletileri yalnız sabit metin ya da denetlenmiş değer taşır; yine de `redactConn`'dan geçer.
    **Tanınmayan her hata** için sabit genel metin döner; ham ileti yazılmaz.
  - `redactConn` yalnız ek savunma katmanıdır (terminal satırları, finalize satırı, manifest nedeni). Bağlantı
    değerlerini ve genel bağlantı kalıplarını çıkarır.
- `validateConn` sabit metin yazar: `beklenmeyen sunucu: *.pooler.supabase.com olmalı (Session pooler); sunucu adı yazılmaz`.
- Aşama adları, hata kodları, çıkış kodları ve rapor alanları değişmedi.

**Doğrulama.**
- `tests/backup/b9-safe-output.test.cjs` (12 test) uydurma ama gerçek biçimli değerlerle çalışır: proje ref, sunucu
  adları, `<rol>.<ref>` kullanıcısı, parola, bağlantı dizesi, kök sertifika yolu, IPv4/IPv6, TLS ayrıntısı. Kapsadığı yollar:
  - döküm, preflight, pipeline ve finalize;
  - CLI'lar (ayrı süreçte), K6b ön kontrolü ve B7 `runAll`;
  - gerçek PostgreSQL 17'de `pg_dump` stderr ve yükleme istisnası.
- Mutasyon: 44 mutasyonun 41'i yakalandı. Kaçan 3'ü eşdeğerdir:
  - `newClient` iletileri zaten sabit, çıktı aynı.
  - Karar kaydı `status` alanı hiçbir çıktıya yazılmıyor.
  - `newClient` kodunun kaldırılması iletiyi genel metne düşürür, yani güvenli tarafa. Teşhis kaybını b8 testi yakalar.
- Yerel PostgreSQL 17: 345/345 geçti. PGlite: 221 geçti, 15 atlandı (gerçek PG gerektirenler), 0 başarısız.

**Kalan riskler.**
- Tanınmayan hatalarda teşhis azaldı; örneğin yükleme istisnası yalnız `exception` koduyla görünür. Bu bilinçli bir takastır.
- `store.cjs` depolama ön kontrolü yerel klasör adlarını yazar. Geri yükleme ve yasal kanıt teşhis metinleri veri
  teşhisidir. İkisi de bağlantı bilgisi değildir; kapsam dışı bırakıldı.

**Bağımlılık.** Değişen dosyalar araç paketi özetinin (`toolset-hash.cjs`) içindedir; özet değişir. Anahtar töreninin
özeti birleşmiş koddan alınmalıdır.
