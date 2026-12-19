# A ve B anahtarları: emanetçi koşulları ve tören prosedürü

[key-ceremony-tutanak.md](key-ceremony-tutanak.md) bölüm 0 ("B'yi tutan ikinci kişi") ve 2.1 için hazırlık belgesi.
İkinci kişiyi sahip seçer; bu belge yalnız seçimde ve törende uyulacak koşulları yazar. Gizli değer bu belgeye, PR'a,
sohbete ya da kayda yazılmaz.

## A ve B ne işe yarar, neden önemli

Yedekler `recipients.txt`'teki iki age alıcısına (A ve B) birlikte şifrelenir. **A ya da B tek başına** her yedeği
açar. Bu yüzden:

- Biri kaybolursa (yangın, hırsızlık, kişiye ulaşılamaması) yedekler diğeriyle açılır. İkisi birden kaybolursa
  yedekler kalıcı olarak açılamaz; aşağıdaki silme kuralı bunu önlemek içindir.
- B'yi tutan kişi teknik olarak bütün yedeklerdeki kişisel verilere erişebilecek anahtarı taşır. Bunun hukuki niteliğini
  ve gereken yazılı gizlilik taahhüdünü (gerekiyorsa şirket kurulduktan sonra sözleşmeyi) sahip hukukçuyla birlikte
  belirler. Bu belge hukuki metin değildir.
- A ve B yedek **imzalamaz** ve Production'a erişim vermez; K9 ve veritabanı parolaları onlardan ayrıdır.

## Emanetçide (ikinci kişi) aranan koşullar

| Koşul | Neden |
|---|---|
| Sahibin güvendiği, ulaşılabilir bir yetişkin; NakGo'da kullanıcı ya da yönetici hesabı gerekmez | Yalnız acil durumda geri yükleme için gerekir |
| A'dan ayrı bina ve ayrı kasa/çekmece (tutanak bölüm 0) | Tek olayda (yangın, hırsızlık) iki anahtarın birden kaybını önler |
| Yazılı gizlilik taahhüdü verir | B ile kişisel verilere erişilebilir |
| Anahtarı fotoğraflamaz, buluta, e-postaya, mesajlaşmaya ya da internete bağlı bir cihaza yazmaz | Anahtar yalnız kâğıt ve parolalı USB'de durur |
| Sahibin talebiyle yılda bir (ya da şüphede) yeniden törene katılır | Rotasyon ([key-ceremony.md](key-ceremony.md), "Rotasyon ve kayıp") |
| Kaybı ya da şüpheli erişimi aynı gün sahibe bildirir | Yeni alıcı seti ve yeni çapa gerekir |

## Törenden önce

- [ ] Sahip ikinci kişiyi seçti ve tutanak bölüm 0'a adını ve saklama yerinin genel tanımını ("X'teki kasa" gibi;
      adres ve şifre değil) yazdı.
- [ ] Gizlilik taahhüdü imzalandı (sahip ve hukukçunun belirlediği metin).
- [ ] Sahip ve ikinci kişi **kendi boş USB belleklerini** getirir. Her bellek törenden önce sahibinin bilgisayarında
      **LUKS** ile biçimlendirilir (imza makinesinin şifreli diski de LUKS olduğu için ek yazılım gerekmez; VeraCrypt
      gibi araçlar imza makinesine sonradan kurulmaz). USB parolasını yalnız belleğin sahibi belirler. Parola sohbete ya
      da tutanağa yazılmaz; imza makinesinde yalnız o USB'yi açmak için, belleğin sahibi tarafından yazılır ve diske
      kaydedilmez.
- [ ] Kâğıt kopya **elle** yazılır (varsayılan). Yazıcı, sürücü ve yazdırma kuyruğu (CUPS iş dosyaları, yazıcı belleği)
      imza makinesine yeni yazılım ve iz ekler; ancak sahip bu riski ayrıca değerlendirip onaylarsa ağsız, kabloyla bağlı
      bir yazıcı kullanılır ve kurulumu tutanak bölüm 1'den önce yapılır.

## Törende (tutanak 2.1)

Dört ayrı adım vardır ve sırası değişmez: **oluşturma → kopyalama → doğrulama → silme**. Her anahtar (A ve B) için
iki bağımsız güvenli kopya gerekir: **kâğıt** ve **parolalı USB**. A ve B'nin USB'leri iki **ayrı fiziksel bellek**
olmalıdır; aynı belleğin iki bölümü kabul edilmez.

Komut blokları (kâğıt gösterimi dışında) bütün adımları `&&` ile bağlı olarak çalışır ve yalnız hepsi başarılıysa son
satırda **büyük harfli bir onay** yazar (`YOLLAR TAMAM`, `OLUŞTURMA TAMAM`, `A KOPYALANDI` …). Onay satırı görünmezse o adım başarısızdır: bir
sonraki adıma geçilmez, hiçbir dosya silinmez. Anahtarlar baştan yeniden üretilebilir (henüz hiçbir yedek bunlarla
şifrelenmedi; aşağıda "Yeniden üretim").

A'nın adımlarını sahip, B'nin adımlarını ikinci kişi yapar; diğeri ekranı ve kâğıdı görmez.

> **Doğrulanmamış:** Bu bölümdeki yol ve silme kapısı denetimleri (LUKS, fiziksel disk, USB aygıtı ve seri numarası,
> takılış numarası) yazılım ortamında, sahte aygıt bilgisiyle sınandı; **gerçek LUKS'lu USB belleklerle başarılı bir
> çalıştırma henüz yapılmadı.** Bu yüzden törenden önce aşağıdaki
> "Prova" zorunludur. Prova yapılmadan tören yapılmaz ve törenin güvenle tamamlandığı söylenmez.

### 0a. Oturum başlangıcı (yalnız bir kez, yeni terminal açıldığında)

```bash
unset HISTFILE; set +o history  # gizli satır yanlışlıkla komut satırına yazılırsa geçmişe düşmesin
unset A_TAK B_TAK               # önceki (ör. prova) oturumdan kalan takılış kaydı kullanılmasın
echo "OTURUM HAZIR"
```

Bu blok törende **yalnız bir kez**, terminal açılır açılmaz çalıştırılır. USB'ler kopyalamadan sonra yeniden
takıldığında **çalıştırılmaz**: kopyalama adımının kaydettiği takılış numaraları (`A_TAK`, `B_TAK`) silinir ve silme
kapısı açılmaz (güvenli tarafta kalır, ama kopyalama adımı baştan yapılmak zorunda kalır).

### 0b. Yollar ve yol kapısı

İki USB LUKS ile açılıp bağlandıktan sonra, aynı terminalde. Bu blok gerekirse yeniden çalıştırılabilir (örneğin USB
yeniden takılınca bağlama yeri değiştiyse); `A_TAK`/`B_TAK`'a dokunmaz.

```bash
T=~/toren                       # tören klasörü (tutanak 2): LUKS'lu iç diskte olmalı (yollar denetler)
UA=/media/nakgo-a               # sahibin USB'si: LUKS açılıp BAĞLANDIĞI klasörün kendisi (alt klasör değil)
UB=/media/nakgo-b               # ikinci kişinin USB'si: aynı şekilde
fdisk_of(){ # bir klasörün üzerinde durduğu fiziksel diskin adı (ör. sda); LUKS/LVM katmanları aşılır
  local s; s=$(findmnt -vno SOURCE --target "$1" 2>/dev/null | tail -1) || return 1; [ -n "$s" ] || return 1
  lsblk -s -r -no NAME,TYPE "$s" 2>/dev/null | awk '$2=="disk"{print $1; exit}'; }
usbdev_of(){ # diskin bağlı olduğu USB aygıtının sysfs yolu (kart okuyucunun yuvaları aynı aygıtı verir)
  local p; p=$(readlink -f "/sys/block/$1") || return 1
  while [ -n "$p" ] && [ "$p" != / ]; do [ -f "$p/idVendor" ] && { echo "$p"; return 0; }; p=${p%/*}; done; return 1; }
takis(){ # USB'nin takılış numarası (bus:devnum); bellek fiziksel olarak çıkarılıp takılınca değişir
  local d u; d=$(fdisk_of "$1") && u=$(usbdev_of "$d") && [ -r "$u/devnum" ] && echo "$(cat "$u/busnum"):$(cat "$u/devnum")"; }
ayni(){ [ -n "$1" ] && [ "$1" = "$2" ]; }   # boş değerler asla "aynı" sayılmaz
acik(){ sed -n "${1}p" "$T/recipients.txt" 2>/dev/null | grep -xE 'age1[02-9ac-hj-np-z]{58}'; }   # recipients satırı (1:A, 2:B)
yollar(){ # bütün koşullar sağlanmazsa 1 döner; sağlanırsa "YOLLAR TAMAM" yazar
  local u d dt da db sa sb ua ub
  [ -n "${T:-}" ] && [ -n "${UA:-}" ] && [ -n "${UB:-}" ] || { echo "HATA: T, UA ve UB atanmalı"; return 1; }
  case "$T$UA$UB" in *[[:space:]]*) echo "HATA: yollarda boşluk olmamalı"; return 1;; esac
  [ "$UA" != "$UB" ] && [ "$UA" != "$T" ] && [ "$UB" != "$T" ] || { echo "HATA: T, UA ve UB ayrı klasörler olmalı"; return 1; }
  [ -d "$T" ] || { echo "HATA: $T yok"; return 1; }
  # Tören klasörü: LUKS üstünde, USB olmayan bir fiziksel diskte (anahtarlar oluşturulmadan önce zorunlu)
  lsblk -s -no TYPE "$(findmnt -vno SOURCE --target "$T" 2>/dev/null | tail -1)" 2>/dev/null | grep -qx crypt \
    || { echo "HATA: $T LUKS ile şifrelenmiş bir diskte değil"; return 1; }
  dt=$(fdisk_of "$T"); [ -n "$dt" ] || { echo "HATA: $T için fiziksel disk bulunamadı"; return 1; }
  [ "$(lsblk -dno TRAN "/dev/$dt" 2>/dev/null)" != usb ] && ! usbdev_of "$dt" >/dev/null \
    || { echo "HATA: $T bir USB bellekte; iç disk olmalı ($dt)"; return 1; }
  for u in "$UA" "$UB"; do
    findmnt -n -M "$u" >/dev/null || { echo "HATA: $u bir bağlama noktası değil (USB bağlı değil)"; return 1; }
    lsblk -s -no TYPE "$(findmnt -vno SOURCE -M "$u")" 2>/dev/null | grep -qx crypt || { echo "HATA: $u LUKS ile açılmış değil"; return 1; }
    d=$(fdisk_of "$u"); [ -n "$d" ] || { echo "HATA: $u için fiziksel disk bulunamadı"; return 1; }
    [ "$(lsblk -dno TRAN "/dev/$d" 2>/dev/null)" = usb ] || { echo "HATA: $u bir USB bellekte değil ($d)"; return 1; }
  done
  da=$(fdisk_of "$UA"); db=$(fdisk_of "$UB")
  [ "$da" != "$db" ] || { echo "HATA: A ve B aynı fiziksel bellekte ($da)"; return 1; }
  [ "$da" != "$dt" ] && [ "$db" != "$dt" ] || { echo "HATA: bir USB tören klasörüyle aynı diskte"; return 1; }
  ua=$(usbdev_of "$da"); ub=$(usbdev_of "$db")
  [ -n "$ua" ] && [ -n "$ub" ] || { echo "HATA: USB aygıtı belirlenemedi"; return 1; }
  [ "$ua" != "$ub" ] || { echo "HATA: A ve B aynı USB aygıtında (çok yuvalı okuyucu ya da tek bellek)"; return 1; }
  sa=$(lsblk -dno SERIAL "/dev/$da"); sb=$(lsblk -dno SERIAL "/dev/$db")
  [ -n "$sa" ] && [ -n "$sb" ] && [ "$sa" != "$sb" ] || { echo "HATA: seri numaraları boş ya da aynı ($sa / $sb)"; return 1; }
  echo "YOLLAR TAMAM  T=$dt  A=$da ($sa)  B=$db ($sb)"; }
yollar
```

Yollar örnektir; makinede USB'nin gerçekten bağlandığı yer yazılır (boşluksuz). İmza makinesinin iç diski tek bir
fiziksel disk olmalıdır (birden çok diske yayılan LVM/RAID'de `yollar` yalnız ilk diski denetler). Bir blokta A ve B için iki satır
varsa her satır ayrı çalıştırılır ve onayı görülmeden sonrakine geçilmez. `YOLLAR TAMAM` satırındaki iki seri numarası
farklı olmalı ve her kişi kendi belleğininkini tanımalıdır. Kart okuyucu kullanılmaz; iki ayrı USB flash bellek
kullanılır. `yollar` her adımın başında yeniden çalışır.

**Seri numarası HATA'sı.** Bazı bellekler seri numarası vermez ya da her bellekte aynı sabit değeri verir (aynı marka
ve modelde de, farklı markalarda da olabilir). `yollar` boş ya da aynı seri numarasını HATA sayar ve bu denetim
atlanmaz. Böyle bir durumda farklı marka ya da modelden bir USB çifti denenir; yine reddedilirse başka bir çiftle
devam edilir. Uygun çift törenden önce, provada bulunur.

### 1. Oluşturma

```bash
yollar && [ ! -e "$T/A.key" ] && [ ! -e "$T/B.key" ] && [ ! -e "$T/recipients.txt" ] \
  && age-keygen -o "$T/A.key" && age-keygen -o "$T/B.key" \
  && age-keygen -y "$T/A.key" > "$T/recipients.txt" && age-keygen -y "$T/B.key" >> "$T/recipients.txt" \
  && [ "$(wc -l < "$T/recipients.txt")" = 2 ] && acik 1 >/dev/null && acik 2 >/dev/null \
  && ! ayni "$(acik 1)" "$(acik 2)" && echo "OLUŞTURMA TAMAM"
```

`age-keygen -o` var olan dosyanın üzerine yazmaz ve dosyayı yalnız sahibinin okuyabileceği biçimde (0600) oluşturur.
Her anahtar dosyasında `# public key: age1…` satırı ve `AGE-SECRET-KEY-1…` ile başlayan gizli satır vardır. Açık
anahtarlar (`recipients.txt`'in 1. ve 2. satırı) tutanağa yazılır. Bu adımda hiçbir şey silinmez.

### 2. Kopyalama

- [ ] **Kâğıt:** gizli satır yalnız o kişi ekrandayken gösterilir, kâğıda elle, büyük harflerle yazılır, ardından ekran
      temizlenir. A kâğıdı sahipte, B kâğıdı ikinci kişide kalır.

  Sahip (yalnız A):

  ```bash
  grep -xE 'AGE-SECRET-KEY-1[A-Z0-9]{58}' "$T/A.key" && read -rp 'Yazıldıysa Enter: ' _; clear; printf '\033[3J'
  ```

  İkinci kişi (yalnız B):

  ```bash
  grep -xE 'AGE-SECRET-KEY-1[A-Z0-9]{58}' "$T/B.key" && read -rp 'Yazıldıysa Enter: ' _; clear; printf '\033[3J'
  ```

  Satır görünmezse kâğıda bir şey yazılmaz ve oluşturma adımı tekrarlanır.

- [ ] **USB:** her anahtar kendi sahibinin USB'sine kopyalanır ve hemen bayt bayt karşılaştırılır.

  ```bash
  yollar && [ ! -e "$UA/A.key" ] && cp -- "$T/A.key" "$UA/A.key" && sync && cmp -- "$T/A.key" "$UA/A.key" \
    && A_TAK=$(takis "$UA") && [ -n "$A_TAK" ] && echo "A KOPYALANDI"   # sahip
  yollar && [ ! -e "$UB/B.key" ] && cp -- "$T/B.key" "$UB/B.key" && sync && cmp -- "$T/B.key" "$UB/B.key" \
    && B_TAK=$(takis "$UB") && [ -n "$B_TAK" ] && echo "B KOPYALANDI"   # ikinci kişi
  ```

- [ ] USB'ler güvenli biçimde kapatılır (`umount`, ardından LUKS'un kapatılması), **bilgisayardan fiziksel olarak
      çıkarılır, yeniden takılıp açılır** ve `yollar` yeniden `YOLLAR TAMAM` yazar. Bağlama yeri değiştiyse 0b bloğu
      (ya da yalnız `UA=`/`UB=` satırları) yeni yere göre yeniden çalıştırılır; 0a bloğu çalıştırılmaz. Doğrulama, yeniden takılmış USB'deki kopyayla yapılır; böylece okunan veri
      önbellekten değil bellekten gelir. Kapı, kopyalamada kaydedilen takılış numarasının (`A_TAK`, `B_TAK`; USB
      `busnum:devnum`) değiştiğini kendisi denetler: bellek fiziksel olarak çıkarılıp takılmadıysa açılmaz. (Bağlama
      kimliği bu iş için kullanılmaz: çekirdek yeniden bağlamaya aynı kimliği verebiliyor.)

### 3. Doğrulama

Gizli değer ekrana basılmaz. Her kontrol A için sahip, B için ikinci kişi tarafından yapılır.

- [ ] **USB kopyası, açık anahtar:** USB'deki kopyadan üretilen `age1…` satırı tutanaktaki açık anahtarla aynı.

  ```bash
  yollar && ayni "$(age-keygen -y "$UA/A.key")" "$(acik 1)" && echo "A USB AÇIK ANAHTAR UYUŞTU"
  yollar && ayni "$(age-keygen -y "$UB/B.key")" "$(acik 2)" && echo "B USB AÇIK ANAHTAR UYUŞTU"
  ```

- [ ] **Kâğıt kopyası, açık anahtar:** kâğıttaki satır yankısız terminalde yazılır (sahip için 1, ikinci kişi için 2).

  ```bash
  read -rs K; ayni "$(printf '%s\n' "$K" | age-keygen -y)" "$(acik 1)" && echo "A KÂĞIT UYUŞTU"; unset K
  read -rs K; ayni "$(printf '%s\n' "$K" | age-keygen -y)" "$(acik 2)" && echo "B KÂĞIT UYUŞTU"; unset K
  ```

  Yazım hatası varsa age sağlama toplamı nedeniyle anahtarı reddeder ve onay satırı çıkmaz; kâğıt düzeltilip yeniden
  denenir. İş yarıda kalırsa oturum kapatılır (`K` bellekte kalmasın).

- [ ] **Çözme denemesi, iki anahtarla ayrı ayrı** (gerçek veri yok):

  ```bash
  yollar && [ ! -e "$T/deneme.age" ] && printf 'nakgo-toren-deneme\n' | age -R "$T/recipients.txt" -o "$T/deneme.age" && echo "DENEME HAZIR"
  yollar && ayni "$(age -d -i "$UA/A.key" "$T/deneme.age")" nakgo-toren-deneme && echo "A İLE ÇÖZÜLDÜ"   # sahip
  yollar && ayni "$(age -d -i "$UB/B.key" "$T/deneme.age")" nakgo-toren-deneme && echo "B İLE ÇÖZÜLDÜ"   # ikinci kişi
  ```

- [ ] Tutanakta "`A.key` …" kutusunu sahip, "`B.key` …" kutusunu ikinci kişi, **yalnız kendi anahtarı için üç onay
      satırı da (USB, kâğıt, çözme) göründükten sonra** işaretler ve paraflar.

**Yeniden üretim (bir adım başarısızsa).** A ve B birlikte, baştan üretilir; tek anahtar yenilenmez. Henüz hiçbir yedek
bu anahtarlarla şifrelenmediği için eski kopyaların hepsi geçersizdir: `$T` içindeki `A.key`, `B.key`,
`recipients.txt` ve `deneme.age` silinir (`shred -u --`), eski kâğıtlar iki kişinin gözü önünde imha edilir, USB'lerdeki
eski `A.key`/`B.key` silinir; tutanaktaki açık anahtarlar ve `recipients_sha256` çizilip yeniden yazılır ve 1. adımdan
başlanır.

### 4. Silme (yalnız imza makinesindeki geçici kopyalar)

İmza makinesinde kalıcı olarak yalnız `k9.key.pem` (parolalı), `k9.pub.pem`, `anchor.json` ve açık dosyalar kalır.
`A.key` ve `B.key`'in makinedeki geçici kopyaları ile `deneme.age` silinir; **ama yalnız aşağıdaki koşulların hepsi
sağlandığında**:

- [ ] A için: kâğıt ve USB kopyası 3. adımda doğrulandı **ve** USB'deki A ile çözme denemesi geçti.
- [ ] B için: kâğıt ve USB kopyası 3. adımda doğrulandı **ve** USB'deki B ile çözme denemesi geçti.
- [ ] Kâğıtlar sahiplerinde; iki USB, yeniden takılıp açılmış hâlde makineye bağlı (kapı onları okur).
- [ ] İki kişi de silmeye sözlü olarak onay verdi.

Bir kutu bile işaretlenemiyorsa silme **yapılmaz**: tören o noktada durur, eksik kopya tamamlanıp yeniden doğrulanır
ya da anahtarlar baştan üretilir. Makinedeki kopya, o anahtarın tek doğrulanmış kopyası olabileceği sürece silinmez.

Kutular gözle verilen kararlardır; silme ayrıca aşağıdaki **kapıya** bağlıdır. Kapı önce `yollar`'ı (ayrı fiziksel USB
aygıtları ve seri numaraları, LUKS, tören diskinden bağımsızlık) çalıştırır, USB'lerin kopyalamadan sonra fiziksel
olarak çıkarılıp takıldığını denetler; ardından her anahtar için USB kopyasının makinedekiyle bayt
bayt aynı olduğunu, açık anahtarın `recipients.txt` ile uyduğunu ve deneme çözmesinin geçtiğini kendisi denetler. Biri
bile başarısızsa silme komutu **çalışmaz**:

```bash
gate(){ # $1=USB klasörü  $2=anahtar dosyası  $3=recipients.txt satırı (A:1, B:2)  $4=kopyalamadaki takılış numarası
  local n; [ -n "$4" ] || { echo "HATA: $2 için kopyalama kaydı yok (bu oturumda kopyalama yapılmadı)"; return 1; }
  n=$(takis "$1"); [ -n "$n" ] || { echo "HATA: $1 takılış numarası okunamadı"; return 1; }
  [ "$n" != "$4" ] || { echo "HATA: $1 kopyalamadan sonra fiziksel olarak çıkarılıp takılmadı"; return 1; }
  cmp -s -- "$T/$2" "$1/$2" || { echo "HATA: $1/$2 makinedeki kopyayla aynı değil"; return 1; }
  ayni "$(age-keygen -y "$1/$2")" "$(acik "$3")" || { echo "HATA: $2 açık anahtarı uyuşmuyor"; return 1; }
  ayni "$(age -d -i "$1/$2" "$T/deneme.age" 2>/dev/null)" nakgo-toren-deneme || { echo "HATA: $2 ile deneme çözmesi başarısız"; return 1; }
  echo "TAMAM  $2 ($1)"; }
yollar && gate "$UA" A.key 1 "${A_TAK:-}" && gate "$UB" B.key 2 "${B_TAK:-}" && echo "SİLME KAPISI AÇIK" \
  && shred -u -- "${T:?}/A.key" "${T:?}/B.key" "${T:?}/deneme.age" \
  && [ ! -e "$T/A.key" ] && [ ! -e "$T/B.key" ] && [ ! -e "$T/deneme.age" ] && echo "SİLİNDİ"
```

Kapı `SİLME KAPISI AÇIK` yazmadıysa hiçbir şey silinmemiştir. Kopyalama ile silme aynı terminal oturumunda yapılır
(`A_TAK`/`B_TAK` o oturumdadır); oturum kapandıysa kapı açılmaz ve 2. adımdan, USB'lerdeki kopyalar silinip yeniden
başlanır. Ardından USB'ler kapatılıp çıkarılır; bağlama
noktalarının boş kaldığı `ls -A "$UA" "$UB"` ile görülür. SSD ve btrfs'te `shred` garanti vermez; asıl güvence diskin
şifrelenmesidir. USB'deki ve kâğıttaki kopyalar **hiçbir zaman** bu adımda silinmez; komut yalnız `$T` içindeki üç
dosyayı adıyla siler.

### Prova (törenden önce, zorunlu)

Gerçek törende kullanılacak iki LUKS'lu USB bellek ve imza makinesiyle, yukarıdaki 0–4. adımlar **deneme anahtarlarıyla**
baştan sona bir kez çalıştırılır. Prova klasörü `T=~/prova`'dır (önce `mkdir -m 700 ~/prova`); dosya adları gerçek
törendekiyle aynıdır.

- [ ] `YOLLAR TAMAM` iki farklı seri numarasıyla çıktı.
- [ ] Aşağıdaki **beş** durumun **her birinde** `yollar` HATA verdi ve iletisi parantezdekiyle aynıydı:
      (a) tek bir belleğin iki LUKS bölümü UA ve UB olarak bağlıyken ("aynı fiziksel bellekte" ya da "aynı USB
      aygıtında"); (b) yalnız bir USB takılıyken ("bağlama noktası değil"); (c) USB'lerden biri LUKS'suz bağlıyken
      ("LUKS ile açılmış değil"); (d) `T` bir USB'deki klasöre ayarlıyken: önce `mkdir -m 700 "$UA/prova-t"`, sonra
      `T=$UA/prova-t` ("bir USB bellekte"); (e) `T` şifresiz bir yere ayarlıyken: `mkdir -m 700 /dev/shm/prova-t`, sonra
      `T=/dev/shm/prova-t` ("LUKS ile şifrelenmiş bir diskte değil"). (d) ve (e)'den sonra `T=~/prova`'ya geri dönülür
      ve iki klasör silinir (`rmdir "$UA/prova-t" /dev/shm/prova-t`). İleti farklıysa durum sınanmamış sayılır.
- [ ] USB'ler fiziksel olarak çıkarılıp takılmadan çalıştırılan kapı "çıkarılıp takılmadı" HATA'sı verdi ve hiçbir şey
      silmedi.
- [ ] Yeniden takmadan sonra kapı `SİLME KAPISI AÇIK` ve `SİLİNDİ` yazdı; yalnız `$T` içindeki üç dosya silindi,
      USB'lerdeki kopyalar yerinde.
- [ ] Prova bitince deneme anahtarları her yerden silindi (`$T` klasörü ve USB'lerdeki `A.key`/`B.key`); deneme
      kâğıtları imha edildi. Prova anahtarlarıyla hiçbir şey şifrelenmez ve tutanağa yazılmaz.

Prova sonucu tutanak bölüm 1'e işlenir. Prova başarısızsa tören ertelenir.

## Törenden sonra

- Bu silme, imza makinesinin yedekleri hiç açmadığı anlamına gelmez: ilk yedekte (L2) `offline-sign` paketi A ve/veya
  B ile çözüp geri yükler ve denetler ([offline-signing.md](offline-signing.md), `--identity`, `--identity-b`). Yani
  imza makinesi her imzada kısa süre düz metin kişisel veri işler; kimlik her seferinde ilgili kişinin USB'sinden
  verilir, makinede tutulmaz. K7 kurtarması ([key-ceremony.md](key-ceremony.md), "Rotasyon ve kayıp") ve geri yükleme
  için de aynı şekilde USB'deki kopya kullanılır.
- Kâğıt ve USB ayrı yerlerde saklanabilir; USB parolası USB ile aynı yerde tutulmaz.
- Eski A/B kâğıt ve USB kopyaları rotasyondan sonra da, onlarla şifrelenmiş son yedeğin saklama süresi dolana kadar
  çevrim dışı saklanır ([key-ceremony.md](key-ceremony.md)).
- `ops/backup/drills.md` kaydına ikinci kişinin adı değil yalnız rolü ("ikinci kişi") ve açık anahtarların son 8 hanesi
  yazılır (tutanak bölüm 4).

## Geri yükleme gerektiğinde

A'ya ulaşılamıyorsa ikinci kişi sahibin ya da sahibin yazılı olarak belirlediği kişinin talebiyle, ağsız bir makinede
B ile geri yüklemeye katılır ([restore-dr.md](restore-dr.md)). B hiçbir durumda internete bağlı bir makineye yazılmaz;
geri yükleme makinesi sonrasında silinir.
