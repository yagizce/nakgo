#!/usr/bin/env bash
# İmza makinesi denetimi (tören tutanağı, bölüm 1). SALT OKUNUR: hiçbir şey kurmaz, değiştirmez, silmez; ağa ya da
# veritabanına bağlanmaz; anahtar ya da parola okumaz ve yazdırmaz.
#
# Kullanım (repo kökünde, root olmadan, tutanaktaki değerlerle):
#   PGI=<sunucu kurulumu> PGB=<istemci bin> bash ops/backup/signing-machine-check.sh <beklenen-repo-commit>
#
# Ağ /sys/class/net ve /proc/net/route üzerinden okunur (ayrı ağ ad alanında, örn. container içinde, çalıştırılmaz). Her satır TAMAM / HATA / BİLGİ ile başlar. Bir HATA varsa çıkış kodu 1'dir ve tören başlamaz.
# Son bölümdeki sürümler, SHA-256'lar ve araç paketi özeti tutanağa yazılır; törende aynı değerler çıkmalıdır.
set -u
export LC_ALL=C
EXPECT="${1:-}"; R="$(pwd)"; PGI="${PGI:-}"; PGB="${PGB:-}"
bad=0
ok(){ printf 'TAMAM  %s\n' "$*"; }
no(){ printf 'HATA   %s\n' "$*"; bad=1; }
inf(){ printf 'BİLGİ  %s\n' "$*"; }
major(){ sed -nE 's/[^0-9]*([0-9]+)\..*/\1/p' | head -1; }

echo "== Kullanıcı"
[ "$(id -u)" != 0 ] && ok "root değil ($(id -un))" || no "root olarak çalışılıyor; normal kullanıcıyla çalıştırın"

echo "== Ağ (yalnız lo olmalı)"
if [ -d /sys/class/net ]; then
  others=$(ls /sys/class/net | grep -vx lo | tr '\n' ' ')
  [ -z "$others" ] && ok "ağ arayüzü yok (yalnız lo)" || no "ağ arayüzü var: $others(kartı çıkarın ya da devre dışı bırakın)"
  awk 'NR>1&&$2=="00000000"{f=1}END{exit !f}' /proc/net/route 2>/dev/null && no "varsayılan ağ yolu var" || ok "varsayılan IPv4 yolu yok"
else no "/sys/class/net okunamadı; ağ durumu doğrulanamadı"; fi

echo "== Tam disk şifreleme (kök, ev klasörü, /tmp, TMPDIR/TMP/TEMP, takas)"
# LUKS/dm-crypt beklenir (LVM ve btrfs LUKS üstünde desteklenir). ZFS yerel şifrelemesi ve ecryptfs tanınmaz: HATA verir.
# /tmp ve geçici klasör değişkenleri ayrı ayrı denetlenir: offline-sign geçici kümeyi Node'un os.tmpdir()'i altında
# açar (sırayla TMPDIR, TMP, TEMP; hiçbiri yoksa /tmp); başka araçlar doğrudan /tmp kullanabilir.
dirs=(/ "${HOME:-/}" /tmp); tmps=(/tmp)
for v in TMPDIR TMP TEMP; do
  d="${!v:-}"; [ -n "$d" ] || continue
  if [ -d "$d" ]; then tmps+=("$d"); case " ${dirs[*]} " in *" $d "*) ;; *) dirs+=("$d");; esac
  else no "$v=$d tanımlı ama klasör yok"; fi
done
[ -z "${TMPDIR:-}${TMP:-}${TEMP:-}" ] && inf "TMPDIR, TMP ve TEMP tanımsız; geçici dosyalar /tmp'ye yazılır"
for m in "${dirs[@]}"; do
  src=$(findmnt -vno SOURCE --target "$m" 2>/dev/null | tail -1); fst=$(findmnt -no FSTYPE --target "$m" 2>/dev/null | tail -1)
  case " ${tmps[*]} " in *" $m "*) istmp=1;; *) istmp=0;; esac
  if [ "$istmp" = 1 ] && [ "$fst" = tmpfs ]; then ok "$m bellekte (tmpfs); takas denetimi aşağıda"
  elif [ -n "$src" ] && lsblk -s -no TYPE "$src" 2>/dev/null | grep -qx crypt; then ok "$m şifreli aygıtta ($src)"
  else no "$m şifreli bir aygıtta görünmüyor (${src:-bilinmiyor}); LUKS/dm-crypt beklenir"; fi
done
swaps=$(awk 'NR>1{print $1}' /proc/swaps 2>/dev/null)
if [ -z "$swaps" ]; then ok "takas alanı kapalı"
else for sw in $swaps; do
  case "$sw" in /dev/zram*) ok "takas bellekte ($sw)";; *)
    dev="$sw"; [ -f "$sw" ] && dev=$(findmnt -vno SOURCE --target "$sw" 2>/dev/null | head -1)   # takas dosyası: bulunduğu aygıt
    if [ -n "$dev" ] && lsblk -s -no TYPE "$dev" 2>/dev/null | grep -qx crypt; then ok "takas şifreli ($sw)"
    else no "takas şifresiz ya da tanınmıyor ($sw); çözülmüş veri diske sızabilir"; fi;; esac
done; fi

echo "== Araçlar"
v=$(node -v 2>/dev/null); [ "$(printf '%s' "$v" | major)" = 24 ] && ok "node $v" || no "node 24 gerekli (bulunan: ${v:-yok})"
v=$(age --version 2>/dev/null)
if printf '%s' "$v" | grep -qE '^v?1\.([1-9]|[0-9]{2,})'; then ok "age $v"; else no "age 1.1+ gerekli (bulunan: ${v:-yok})"; fi
command -v age-keygen >/dev/null && ok "age-keygen var" || no "age-keygen yok"
command -v tar >/dev/null && ok "tar var" || no "tar yok"
if [ -z "$PGI" ] || [ -z "$PGB" ]; then no "PGI ve PGB verilmedi (tutanak bölüm 1 tablosu)"; else
  for b in initdb pg_ctl postgres; do
    v=$("$PGI/bin/$b" --version 2>/dev/null); [ "$(printf '%s' "$v" | major)" = 17 ] && ok "$PGI/bin/$b: $v" || no "$PGI/bin/$b PostgreSQL 17 değil ya da yok"
  done
  for b in pg_dump pg_restore; do
    v=$("$PGB/$b" --version 2>/dev/null); [ "$(printf '%s' "$v" | major)" = 17 ] && ok "$PGB/$b: $v" || no "$PGB/$b PostgreSQL 17 değil ya da yok"
  done
fi

echo "== Repo"
export GIT_OPTIONAL_LOCKS=0   # git status dizini yeniden yazmasın
if [ ! -f "$R/tools/backup/toolset-hash.cjs" ]; then no "repo kökünde değilsiniz (tools/backup/toolset-hash.cjs bulunamadı)"
elif ! git -C "$R" rev-parse --git-dir >/dev/null 2>&1; then no "git bu klasörü okuyamadı (sahiplik ya da bozuk repo): $(git -C "$R" rev-parse --git-dir 2>&1 | head -1)"
else
  h=$(git -C "$R" rev-parse HEAD)
  if [ -z "$EXPECT" ]; then no "beklenen commit verilmedi (tutanak bölüm 0)"
  elif [ "$h" = "$EXPECT" ]; then ok "HEAD beklenen commit ($h)"; else no "HEAD $h, beklenen $EXPECT"; fi
  d=$(git -C "$R" status --porcelain 2>/dev/null)
  [ -z "$d" ] && ok "çalışma ağacı temiz" || no "çalışma ağacında değişiklik var: $(printf '%s\n' "$d" | wc -l) dosya"
fi

echo "== node-pg (ops/backup/ci)"
NM="$R/ops/backup/ci/node_modules"
if [ -f "$NM/pg/package.json" ]; then
  if [ ! -f "$NM/.package-lock.json" ]; then no "node_modules/.package-lock.json yok; npm ci ile yeniden kurun"
  elif out=$(env -i PATH="$PATH" node -e '
    const [nm,lockf]=process.argv.slice(1),inst=require(nm+"/.package-lock.json").packages,lock=require(lockf).packages;
    const bad=Object.keys(lock).filter(k=>k&&(!inst[k]||inst[k].version!==lock[k].version||inst[k].integrity!==lock[k].integrity));
    const extra=Object.keys(inst).filter(k=>!lock[k]);
    if(require(nm+"/pg/package.json").version!=="8.23.1"||bad.length||extra.length){console.log([...bad,...extra].join(" "));process.exit(1);}' \
    "$NM" "$R/ops/backup/ci/package-lock.json" 2>&1)
  then ok "node-pg 8.23.1, kurulu ağaç lockfile ile aynı (sürüm ve integrity; asıl güvence araç paketi özeti)"; else no "node-pg ağacı lockfile ile uyuşmuyor: $out"; fi
else no "ops/backup/ci/node_modules yok (npm ci --prefix ops/backup/ci --ignore-scripts)"; fi

echo "== Tutanağa yazılacak değerler"
for b in node age age-keygen tar; do p=$(command -v "$b" 2>/dev/null) && inf "$b $(readlink -f "$p") sha256=$(sha256sum "$(readlink -f "$p")" | cut -c1-64)"; done
inf "R=$R  PGI=${PGI:-?}  PGB=${PGB:-?}"
inf "PATH=$PATH"
if [ "$bad" = 0 ]; then
  env -i PATH="$PATH" HOME="$HOME" NODE_PATH="$NM" node -e '
    const t=require("./tools/backup/toolset-hash.cjs").computeToolset({pgDirs:process.argv.slice(1)});
    console.log("BİLGİ  araç paketi özeti: "+t.sha256+" ("+t.entries+" girdi)");' "$PGI" "$PGB" \
    || no "araç paketi özeti hesaplanamadı"
else inf "araç paketi özeti hesaplanmadı: önce HATA satırlarını giderin"; fi

echo "== Sonuç"
[ "$bad" = 0 ] && echo "TAMAM  imza makinesi bölüm 1 koşullarını karşılıyor" || echo "HATA   en az bir koşul karşılanmıyor; tören başlamaz"
exit "$bad"
