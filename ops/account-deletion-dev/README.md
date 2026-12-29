# Hesap silme talepleri

Kullanıcı, giriş yapmadan hesap silme sayfasından `destek@nakgolojistik.com`
adresine talep gönderir. Destek ekibi şu adımları izler:

1. Talebe bir takip numarası ver ve durumu kaydet. Şifre, SMS kodu veya kimlik
   belgesi isteme.
2. Hesap sahipliğini doğrulanmış hesap iletişim kanalı üzerinden teyit et.
   Yalnızca e-postada yazan hesap adresi veya numarası yeterli değildir.
   Doğrulama tamamlanana kadar hesapta işlem yapma.
3. Doğrulanan talebi yetkili yöneticiye ilet. Hesap ve silinebilen ilişkili
   veriler için yetkili işlemin sonucu doğrulandıktan sonra kullanıcıya bildir.
   Saklanması gereken kayıtları ve saklama gerekçesini kayıt altına al.
4. Açıkça DEV testi olarak işaretlenmiş sentetik iletileri **NakGo DEV Test**
   etiketiyle arşivle. Test için kullanıcı kaydı veya silme işlemi oluşturma.

DEV kabulü: `NAKGO-DEL-01` destek adresine ulaştı, hedef gelen kutusunda
etiketlendi ve arşivlendi. E-posta teslimi ve destek kapanışı sınandı.

## Google Play yayın kontrolü

- Yayın içeriği yalnız `site/` dizinidir. `wrangler.json` yalnız DEV içindir.
  DEV adresini mağazaya veya mağaza derlemesine koyma.
- Canlı yayın onayından sonra kalıcı HTTPS adresinde `/hesap-silme` yolunu
  oturumsuz doğrula. Öneri: `https://nakgolojistik.com/hesap-silme`.
  Uygulamadaki destek bağlantısında ve Play Console → Veri güvenliği →
  Hesap silme bağlantısında aynı doğrulanmış adresi kullan.
- Yayından önce saklama sürelerini, yedekleri, destek posta kutusunu ve
  hizmet sağlayıcılardaki silme sürecini gizlilik politikasıyla karşılaştır.
  Uygulamada Profil → Hesabımı sil yolunu onay vermeden kontrol et.
- `python check.py` yerel paketi, `python check.py --dev` DEV içeriğinin paketle
  eşleşmesini sınar. Playwright ve Chromium gerekir. E-posta gönderilmez.
