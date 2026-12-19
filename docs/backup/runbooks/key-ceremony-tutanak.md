# Tören tutanağı: ilk elle yedek için A, B, K9 ve güven çapası

Bu belge [key-ceremony.md](key-ceremony.md) adım 1–3a, 5 ve 7'nin yazdırılıp doldurulacak hâlidir; yalnız ilk elle yedek
(bootstrap) için gerekenleri kapsar. K1, K2 ve K7 otomatik yedekte (B7) gerekir; bu törende üretilmez
(`trusted_k1` ve `trusted_k2` boş kalır, bootstrap bunu kabul eder).

Gizli değer (anahtar, parola) bu tutanağa, PR'a, sohbete ya da kayda **yazılmaz**. Tutanağa yalnız açık değerler,
kimlikler ve hash'ler yazılır.

## 0. Törenden önce verilecek kararlar

| Karar | Seçim | Paraf |
|---|---|---|
| A'yı tutan kişi (sahip) | | |
| B'yi tutan ikinci kişi ve saklama yeri (A'dan ayrı bina/kasa) | | |
| İmza makinesi (marka/seri no; yalnız bu iş için) | | |
| Tören tarihi ve iki kişinin birlikte bulunacağı yer | | |
| Repo commit'i (yedek kodu bu commit'te dondurulur; `tools/backup`, migration'lar ve `scope.json` sonrasında değişirse çapa yenilenir) | | |
| Yapılandırma PR'ı hangi dala birleşecek (bkz. not) | | |

**Not, main ve `nakgo/altyapi`:** [offline-signing.md](offline-signing.md) `finalize`'ın main'deki `config.json`'u
kullandığını söyler. 30.11.2026 itibarıyla main'de `tools/backup/` yoktur; yedek araçları yalnız `nakgo/altyapi`'dedir.
Törenden önce sahip ya `nakgo/altyapi`'nin main'e alınmasına (ayrı onay; main'e birleşme yayını kendiliğinden
başlatmaz) ya da yapılandırmanın `nakgo/altyapi`'de kalacağına karar verir ve bunu yukarıya yazar.

**Not, kodun dondurulması:** 30.11.2026'daki tören provasında `offline-sign`'ın gerçek K9 içeren `config.json`'u
reddettiği görüldü (katı ayrıştırıcı PEM'deki satır sonunu kabul etmiyordu). Düzeltme `tools/backup` içindedir ve çapaya
girer; yukarıdaki repo commit'i bu düzeltmeyi içermelidir. Genel kural: tören commit'inden sonra `tools/backup`,
migration'lar, `scope.json` ya da `package*.json` değişirse çapa yenilenir.

## 1. İmza makinesinin hazırlığı (törenden önce, bir kez)

İmza makinesi daha sonra her `offline-sign`'da aynı araçlarla kullanılır. Çapa bu makinedeki araçların özetini
taşıdığı için kurulum **törenden önce bitmiş** olmalıdır; törenden sonra araç değişirse (`node`, `age`, `tar`,
PostgreSQL, node-pg) imza `toolset_mismatch` ile reddedilir ve çapa yenilenir.

- [ ] Tam disk şifreleme açık; güncel işletim sistemi.
- [ ] Node 24, `age` 1.1+ (`age-keygen` dahil), `tar`, PostgreSQL 17 sunucusu (`initdb`, `pg_ctl`, `postgres`) ve
      istemcisi (`pg_dump`, `pg_restore`). Paketlerin sürüm ve SHA-256'ları bağlı makinede doğrulanır, USB ile taşınır.
- [ ] Repo yukarıdaki commit'te (USB ile `git bundle`; `git rev-parse HEAD` kararla aynı).
- [ ] `npm ci --prefix ops/backup/ci --ignore-scripts --no-audit --no-fund` (node-pg 8.23.1). Bağlı makinede yapılıp
      `ops/backup/ci/node_modules` USB ile taşınabilir.
- [ ] Ağ kartları çıkarılmış ya da devre dışı (kablosuz dahil): `ip -br link` yalnız `lo` gösterir.
- [ ] Root olarak çalışılmayacak; PostgreSQL ayrı bir sistem kullanıcısıyla çalıştırılacaksa onun adı
      (`NAKGO_PG_RUN_AS`) not edildi.
- [ ] Denetim betiği hatasız bitti (salt okunur; ağ, şifreli disk, araç sürümleri, repo commit'i ve node-pg ağacını
      denetler, tutanağa yazılacak SHA-256'ları ve araç paketi özetini basar):
      `PGI=… PGB=… bash ops/backup/signing-machine-check.sh <bölüm 0'daki commit>` → son satır `TAMAM`.
      Araç paketi özeti: ____________ (törende 2.3'te aynı çıkmalıdır)
- [ ] A/B prosedürünün provası, törende kullanılacak iki LUKS'lu USB bellekle ve deneme anahtarlarıyla yapıldı ve
      geçti ([b-anahtar-emanetcisi.md](b-anahtar-emanetcisi.md), "Prova"). Prova yapılmadan tören başlamaz.

Aşağıdaki değerler törende ve her `offline-sign`'da **aynı** kullanılır (araç özeti yola ve sıraya bağlıdır):

| Değer | Bu makinede |
|---|---|
| `R`: repo klasörü | |
| `PGI`: PostgreSQL 17 sunucu kurulumu (`bin/initdb` içeren kök) | |
| `PGB`: PostgreSQL 17 istemci `bin` klasörü | |
| `PATH` (`age`, `tar`, `node` buradan bulunur) | |

## 2. Tören (iki kişi birlikte, ağ kapalı)

Bütün komutlar temiz bir oturumda, repo kökünde ve aynı ortamla çalışır ([offline-signing.md](offline-signing.md),
"Araç paketi kendini doğrular"). `T` törenin çalışma klasörüdür (şifreli diskte); `U` bağlı makineye açık dosyaları
taşıyan **aktarım** USB'sidir (A ve B'nin kişisel USB'leri `UA` ve `UB`'den ayrı).

```sh
cd "$R"
E(){ env -i PATH="$PATH" HOME="$HOME" NODE_PATH="$R/ops/backup/ci/node_modules" "$@"; }
T=~/toren; mkdir -m 700 "$T"
ip -br link                     # yalnız lo
git rev-parse HEAD              # 0. bölümdeki commit
```

### 2.1 A ve B (age)

Adımlar ve sırası (oluşturma → kopyalama → doğrulama → silme), ikinci kişinin koşulları ve silmenin ön koşulları:
[b-anahtar-emanetcisi.md](b-anahtar-emanetcisi.md). Komutlar yalnız o belgededir (0a oturum başlangıcı, 0b yol kapısı
ve 1–4. adımlar); her biri onay satırı yazmadan sonraki adıma geçilmez. `OLUŞTURMA TAMAM` görüldükten sonra `recipients_sha256`:

```sh
E node -e 'console.log(require("./tools/backup/encrypt.cjs").recipientsSha256(process.argv[1]))' "$T/recipients.txt"
```

| Alan | Değer |
|---|---|
| A açık anahtarı (`age1…`) | |
| B açık anahtarı (`age1…`) | |
| `recipients_sha256` | |

- [ ] `A.key` kâğıda yazıldı ve parolalı USB'ye yazıldı; ikisi de doğrulandı ve USB'deki A ile çözme denemesi geçti; sahipte.
- [ ] `B.key` kâğıda yazıldı ve parolalı USB'ye yazıldı; ikisi de doğrulandı ve USB'deki B ile çözme denemesi geçti; ikinci kişide.
- [ ] Yalnız yukarıdaki iki kutu da işaretliyse: [b-anahtar-emanetcisi.md](b-anahtar-emanetcisi.md) bölüm 4'teki kapı
      `SİLME KAPISI AÇIK` yazdı ve imza makinesindeki geçici `A.key`, `B.key`, `deneme.age` o komutla silindi
      (`recipients.txt` kalır). Başka bir silme komutu kullanılmaz; kapı açılmazsa hiçbir şey silinmez ve tören durur.

### 2.2 K9 (imza anahtarı)

Parola yalnız terminalde, yankısız girilir ve diske ya da ortama yazılmaz. Şifresiz kopya oluşmaz.

```sh
read -rsp 'K9 parolası: ' P; echo; printf '%s' "$P" | E node -e '
const fs=require("fs"),c=require("crypto"),dir=process.argv[1],pass=fs.readFileSync(0,"utf8");
if(!pass)throw Error("parola boş");
const {publicKey,privateKey}=c.generateKeyPairSync("ed25519");
fs.writeFileSync(dir+"/k9.key.pem",privateKey.export({type:"pkcs8",format:"pem",cipher:"aes-256-cbc",passphrase:pass}),{flag:"wx",mode:0o600});
fs.writeFileSync(dir+"/k9.pub.pem",publicKey.export({type:"spki",format:"pem"}),{flag:"wx"});
console.log("K9 kimliği: "+require("./tools/backup/crypto.cjs").keyIdOf(publicKey));' "$T"; unset P
```

- [ ] `k9.key.pem` yalnız imza makinesinde ve ayrıca parolalı USB'de; parola parola yöneticisinde/kâğıtta, anahtardan ayrı.

| Alan | Değer |
|---|---|
| K9 kimliği (16 hane) | |

### 2.3 Araç paketi özeti ve çapa

`PGI` ve `PGB` bu sırayla verilir; `offline-sign` de `--pg-dirs "$PGI,$PGB"` ile aynı sırayı kullanır.

```sh
E node -e '
const fs=require("fs"),c=require("crypto"),SJ=require("./tools/backup/strict-json.cjs"),C=require("./tools/backup/crypto.cjs");
const {computeToolset}=require("./tools/backup/toolset-hash.cjs"),{recipientsSha256}=require("./tools/backup/encrypt.cjs");
const {anchorSha256}=require("./tools/backup/offline-sign.cjs");
const [dir,commit,pgi,pgb]=process.argv.slice(1);
const pub=c.createPublicKey(fs.readFileSync(dir+"/k9.pub.pem"));
const ts=computeToolset({pgDirs:[pgi,pgb]});
const anchor={version:1,created_at:new Date().toISOString(),k9_key_id:C.keyIdOf(pub),
  k9_public_key:pub.export({type:"spki",format:"der"}).toString("base64"),recipients_sha256:recipientsSha256(dir+"/recipients.txt"),
  toolset_sha256:ts.sha256,repo_commit:commit,contract_exceptions:["no_contract_at_applied_ref"]};
const h=anchorSha256(anchor);
fs.writeFileSync(dir+"/anchor.json",SJ.canonical(anchor),{flag:"wx"});
fs.writeFileSync(dir+"/config-fragment.json",JSON.stringify({recipients_sha256:anchor.recipients_sha256,
  trusted_k9:{[anchor.k9_key_id]:fs.readFileSync(dir+"/k9.pub.pem","utf8")},active_k9:anchor.k9_key_id,
  trusted_anchors:{[h]:{created_at:anchor.created_at}},active_anchor_sha256:h},null,2)+"\n",{flag:"wx"});
console.log("araç paketi: "+ts.sha256+" ("+ts.entries+" girdi)\nçapa hash: "+h);' "$T" "$(git rev-parse HEAD)" "$PGI" "$PGB"
```

- [ ] Çapa hash'i **iki ayrı kâğıda elle** yazıldı ve iki kişi karşılıklı sesli okuyup ekranla karşılaştırdı.

| Alan | Değer |
|---|---|
| Araç paketi özeti (`toolset_sha256`) ve girdi sayısı | |
| Çapa hash'i (kâğıt 1 sahipte, kâğıt 2 ikinci kişide) | |
| `created_at` | |

### 2.4 Bağlı makineye yalnız açık dosyalar

Aktarım USB'sine (`$U`; A ve B'nin kişisel USB'lerinden ayrı) **yalnız** şu üç dosya kopyalanır: `recipients.txt`,
`anchor.json`, `config-fragment.json`. `A.key`, `B.key`, `k9.key.pem` ve parolalar aktarım USB'sine ya da bağlı makineye
gitmez.

```sh
cp "$T/recipients.txt" "$T/anchor.json" "$T/config-fragment.json" "$U/"
ls "$U"                         # yalnız bu üç dosya (ve önceden orada olanlar)
```

`anchor.json` imza makinesinde de kalır; her `offline-sign`'da USB'ye konur.

## 3. Yapılandırma PR'ı (bağlı makinede)

- `ops/backup/recipients.txt` ← `recipients.txt`.
- `ops/backup/config.json` ← `config-fragment.json`'daki beş alan (`recipients_sha256`, `trusted_k9`, `active_k9`,
  `trusted_anchors`, `active_anchor_sha256`). Diğer alanlar değişmez.
- `config.json` ve `recipients.txt` araç paketi özetine girmez; bu PR çapayı geçersiz kılmaz. `tools/backup`,
  migration'lar ya da `scope.json` aynı PR'a **girmez**.
- [ ] İnceleme sırasında PR'daki `active_anchor_sha256` iki kâğıttaki hash'le karşılaştırıldı.
- [ ] PR 0. bölümde kararlaştırılan dala birleşti. Commit: ____________

Birleşmeden sonra imza makinesindeki repo bu commit'e getirilir (USB ile `git bundle`). Değişen yalnız yapılandırma
olduğu için araç özeti aynı kalır; `offline-sign` bunu kendisi doğrular, farklıysa `toolset_mismatch` ile durur.

## 4. Kayıt

`ops/backup/drills.md`'ye bir satır (gizli değer yok): tarih, "anahtar töreni (A, B, K9, çapa)", katılanların rolü
(sahip, ikinci kişi), A ve B açık anahtarlarının son 8 hanesi, `recipients_sha256`, K9 kimliği, çapa hash'i, araç
paketi özeti, repo commit'i.

## Sonraki adım

Tören ve PR'dan sonra [bootstrap-first-backup.md](bootstrap-first-backup.md) ön koşul 3–5 (bootstrap rolü, yetki
doğrulaması, makine, G19), ardından `run` → `offline-sign` → `finalize`.

| Katılan | Rol | İmza |
|---|---|---|
| | Sahip (A) | |
| | İkinci kişi (B) | |
