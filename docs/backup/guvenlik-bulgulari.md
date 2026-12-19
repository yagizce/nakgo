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

## B-2026-11-29-2 – Bootstrap okuma rolünün yazma yan yolları ve oluşturma denetimleri

| Alan | Bilgi |
|---|---|
| Kayıt | 29.11.2026; `nakgo_bootstrap_reader` tasarımının son incelemesi, yerel PostgreSQL 17 testleri ve Production'da salt okunur katalog sorguları |
| Önem | Orta. Rolün parolası sızarsa geçerli; kullanıcı verisi değiştirilemez, yalnız aşağıdaki yollar açıktır. |
| Durum | **Açık; riskler kabul edildi (29–30.11.2026, sahip).** Kararlar aşağıda "Kararlar" bölümünde. Rol Production'da oluşturulmadı. Kapanış koşulları: (1) parola öncesi yan yol denetiminin sonucu bu kayda yazılmış olmalı; (2) ilk yedekten sonra rol, kaldırma betiğiyle silinmiş olmalı. |
| Yer | `ops/backup/bootstrap-role.sql`, `ops/backup/bootstrap-role-drop.sql`, `docs/backup/runbooks/bootstrap-first-backup.md` |

**Neden.** `pg_read_all_data` bütün şemalarda USAGE verir; `BYPASSRLS` RLS'i atlar. Rol `default_transaction_read_only`
ayarını kendi oturumunda kapatabilir; bu ayar güvenlik sınırı değildir. Asıl sınır rolün yazma yetkisinin olmamasıdır;
bu yüzden PUBLIC'e açık yazma yetkileri ve çağrılabilen SECURITY DEFINER fonksiyonları bu role de geçer.

**Bulgular (yerel PostgreSQL 17'de, Supabase'deki `postgres` rolünü taklit eden süper kullanıcı olmayan rolle, gerçek
betiklerle ölçüldü).**
1. **SECURITY DEFINER yolu:** PUBLIC'e ya da `pg_read_all_data`'ya EXECUTE verilmiş her SECURITY DEFINER fonksiyon ve
   prosedür, rol salt okunur ayarı kapatınca sahibinin yetkisiyle yazabilir. PUBLIC'in USAGE yetkisi olmayan şemadaki
   fonksiyon da çağrılabilir (USAGE `pg_read_all_data`'dan gelir). Tetikleyici ve olay tetikleyicisi fonksiyonları
   doğrudan çağrılamaz.
   - **Production (29.11.2026):** PUBLIC'e ya da `pg_read_all_data`'ya açık tek SECURITY DEFINER fonksiyon
     `public.rls_auto_enable` (olay tetikleyicisi; çağrılamaz). Bu yol bugün kapalı.
   - Yalnız PUBLIC'e bakan ve `pg_catalog`'u dışarıda bırakan denetim eksiktir; doğru sorgu aşağıda.
2. **`cron.job_run_details` silme yolu (karar: kabul):** pg_cron bu tabloya PUBLIC DELETE verir ve kendi satırınla sınırlayan bir RLS
   politikası kullanır. API rollerinin (`anon`, `authenticated`, `service_role`) `cron` şemasında USAGE yetkisi yoktur;
   onlar için yol kapalıdır. Bootstrap rolü ise USAGE'ı `pg_read_all_data`'dan, RLS'i atlamayı BYPASSRLS'ten aldığı
   için, salt okunur ayarı kapatınca **bütün zamanlanmış iş geçmişini silebilir** (yerelde ölçüldü: `DELETE 2`).
   - **Production (29.11.2026):** PUBLIC'e açık tek yazma yetkisi budur (`cron.job_run_details` DELETE, RLS açık).
   - Etki: yalnız pg_cron çalışma geçmişi; kullanıcı verisi değil. Yedek kapsamı `cron.job`'u okur, bu tabloyu değil.
   - Seçenekler: (a) kabul; (b) Production'da `revoke delete on cron.job_run_details from public`. Karar (a); bkz.
     "Kararlar". (b) sahibin `postgres` oturumuyla uygulanamaz: yetkiyi `supabase_admin` vermiş ve tablonun sahibi o;
     `postgres` süper kullanıcı değil ve o role üye değil (Production salt okunur katalog sorgusu, 29.11.2026).
     PostgreSQL'de REVOKE yalnız komutu çalıştıranın verdiği yetkiyi kaldırır; aynı düzende yerel PostgreSQL 17'de
     komut hatasız bitti ve PUBLIC DELETE yerinde kaldı. Supabase'de denenmedi.
   - Parola vermeden önceki yan yol denetimindeki "yazılabilir tablo" sorgusu bu satırı gösterir; kabul edildiği için
     parolayı engellemez (bkz. "Kararlar").
3. **Kapatılamayan PUBLIC yollar (gerçek, ölçüldü; karar: kabul):** `lo_create`/`lo_from_bytea`/`lowrite` (rolün sahibi olduğu kalıcı
   büyük nesne), `pg_logical_emit_message` (salt okunur işlemde de çalışır), geçici tablo ve `pg_temp` fonksiyonu,
   oturum düzeyi danışma kilidi (uygulamanın kilit anahtarını tutarak ilgili işlemleri "lock timeout"a düşürebilir),
   kendi rol ayarını (`ALTER ROLE … SET`) ve kendi parolasını değiştirme. Kapalı olduğu ölçülenler: başkasının büyük
   nesnesini okuma/yazma/silme, `ALTER ROLE` ile süre ya da bağlantı sınırı, `SET ROLE`, şemada/veritabanında CREATE,
   replikasyon yuvası, başka oturumu sonlandırma, `COPY` ile dosyaya yazma.
4. **Oluşturma betiği tek işlemi kendisi denetlemiyordu (giderildi):** `--single-transaction` olmadan çalıştırılınca ve son denetim
   düşünce rol yarım kalır (yerelde ölçüldü: LOGIN açık, 30 günlük süre, üyelik verilmiş). Kaldırma betiği bunu
   temizler. Oluşturma komutunda bayrak zorunludur; betiğe kaldırma betiğindeki gibi bir işlem denetimi eklenmesi
   önerilir (araç paketi özetini etkilemez; `ops/backup/*.sql` özette değildir).
5. **Kaldırma betiği büyük nesnede durur, temizlik yolu belgede yoktu (giderildi):** Rol büyük nesne oluşturduysa kaldırma
   betiği sahiplik bağını görüp güvenle durur (rol NOLOGIN kalır). `postgres` süper kullanıcı olmadığı için
   `lo_unlink`, `REASSIGN OWNED` ve `DROP OWNED` reddedilir. Yerelde çalışan yol:
   `grant nakgo_bootstrap_reader to postgres with set true, inherit false` → `set role nakgo_bootstrap_reader` →
   `select lo_unlink(<oid>)` → `reset role` → `revoke nakgo_bootstrap_reader from postgres` → kaldırma betiği.

**Kararlar (sahip, 29–30.11.2026).**
- **Madde 2 (`cron.job_run_details` silme): kabul.** Etki yalnız pg_cron çalışma geçmişidir; kullanıcı verisi ve
  `cron.job`'daki işlerin kendisi etkilenmez. Koşullar: rol en fazla 14 gün yaşar (`VALID UNTIL`, betik denetler) ve
  ilk yedek bitince daha erken kaldırılır; parola yalnız sahipte, parola yöneticisinde kalır; repoya, CI'a, sohbete
  ya da çevrim içi başka bir makineye yazılmaz. Parola öncesi denetimde "yazılabilir tablo" sorgusunun bu satırı
  göstermesi beklenir ve bu karar nedeniyle parola verilmesini engellemez; başka bir satır çıkarsa parola verilmez.
- **Madde 3 (kapatılamayan PUBLIC yollar): kabul.** Aynı süre ve parola koşullarıyla. Bu yollar kullanıcı verisini
  değiştirmez ya da yetki yükseltmez. Başlıca etki erişilebilirliktir: parolayı ele geçiren biri rol yaşarken kalıcı
  büyük nesneyle diski, `pg_logical_emit_message` ile WAL'ı şişirebilir (veritabanının tamamını etkileyen bir kesintiye
  kadar) ya da danışma kilidiyle uygulamanın ilgili işlerini geciktirebilir. Büyük nesneler kaldırmada temizlenir.
- **Madde 4: giderildi.** `bootstrap-role.sql` tek işlem içinde çalışmadığını kendisi denetler ve hiçbir şey
  oluşturmadan durur; test `tests/backup/b9-bootstrap-role.test.cjs`.
- **Madde 5: giderildi.** Temizlik adımları `docs/backup/runbooks/bootstrap-first-backup.md` → "Kaldırma" bölümünde.

**Rol oluşturmadan önce Production'da salt okunur çalıştırılacak sorgu** (bütün şemalar; PUBLIC, `pg_read_all_data` ve
onun üye olduğu roller; fonksiyon ve prosedürler; `'public'` küçük harfle):

```sql
select n.nspname as sema, p.proname as ad, p.prokind as tur, p.prorettype::regtype as donus,
       pg_get_userbyid(p.proowner) as sahip,
       string_agg(distinct case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end, ',') as kime,
       p.prorettype not in ('trigger'::regtype,'event_trigger'::regtype) as dogrudan_cagrilabilir
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
where p.prosecdef and a.privilege_type = 'EXECUTE'
  and (a.grantee = 0 or pg_has_role('pg_read_all_data', a.grantee, 'USAGE'))
group by 1,2,3,4,5,7 order by 1,2;
```

Beklenen: yalnız `public.rls_auto_enable` (`dogrudan_cagrilabilir = false`). `true` olan her satır bir yazma yoludur.

**Rol oluşturulduktan sonra, parola vermeden önce** aynı denetim rolün kendisiyle yapılır: `has_function_privilege` ve
`has_schema_privilege` ile `nakgo_bootstrap_reader` için çağrılabilir SECURITY DEFINER fonksiyonları ve bütün
şemalarda `has_table_privilege(…,'INSERT,UPDATE,DELETE,TRUNCATE')` ile yazılabilir tablolar listelenir. Rol yokken bu
sorgular "role does not exist" hatasıyla durur.
