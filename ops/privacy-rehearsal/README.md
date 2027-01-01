# NakGo · Gizlilik ve geçiş provası

[Aydınlatma taslağı](gizlilik.html) yerel inceleme içindir. Uygulamaya veya dağıtım dizinine eklenmedi.

## Yayından önce

| Alan | Tamamlanacak kontrol |
| --- | --- |
| Veri sorumlusu | Gerçek unvan, temsilci, adres, resmi başvuru yöntemleri ve yürürlük tarihi. Destek e-postasını tek resmi yöntem sayma. |
| Veri akışı | Hesap, iletişim, ilan, fotoğraf, destek, etkileşim ve güvenlik kayıtlarını Apple ile Google beyanlarında eşleştir. Harita isteklerini ve cihazda kalan konumu ayrı değerlendir. |
| Sağlayıcılar | Supabase, Cloudflare, harita, posta ve ileride SMS için alıcı, ülke, amaç, hukuki sebep, alt işleyen ve gerekiyorsa aktarım güvencesini belgeleyip incelet. |
| Saklama | 6 saat görünürlük, arşiv, işlem günlükleri, yedek ve hukuki korumalar ayrı. Silme sayfasındaki bir yıllık süreleri ve silme yeteneğini yürürlükteki politikayla doğrula. |
| Talep | Kimliği orantılı doğrula, kayıt aç, 30 günlük süreyi izle. Gerekçeli yanıtı güvenli kanaldan ilet. Silme kararı, dosya temizliği ve yedekten dönüşte silinen verinin geri gelmemesi ayrıca doğrulanmalı. |
| Mağazalar | Hukuki inceleme sonrası yer tutucuları çıkar. Herkese açık HTTPS gizlilik ve hesap silme bağlantılarını uygulamada ve mağaza formlarında doğrula. Taslak test adresi kullanma. |

## Yerel kontroller

Depo kökünde PGlite ile `node ops/privacy-rehearsal/database.cjs`, Playwright ile `python ops/privacy-rehearsal/browser.py` ve `python ops/account-deletion-dev/check.py`. Python 3.12+, Node pg ve PostgreSQL 17 ile `python ops/privacy-rehearsal/parallel.py <bin-dizini>`.

cf507ab için 22 Aralık tarihli beş migration sonrasında 20261231193000 yönetici sınırları da gerekli. Yalnız boş yerel şemadan üretilen sentetik kopya denendi. Her SQL işleminde geri alma, ardından tam uygulama ve eski kopyayı ayrı açma sınandı. Gerçek Storage nesneleri, uzak hedef şeması ve geçiş sonrası yazmalar kapsam dışı. Canlı geçişte önce hedef geçmişi, şifreli DB ve dosya yedeği, ayrı restore, sürüm uyumu ve önceki Worker kimliklerini doğrula. Hata halinde yazmaları durdur, uyumlu eski sürümleri ters sırada döndür ve son yazmaları uzlaştırmadan eski yedeği yükleme.

[KVKK aydınlatma](https://www.kvkk.gov.tr/Icerik/2033/Aydinlatma-Yukumlulugu-) · [Haklar](https://www.kvkk.gov.tr/Icerik/2036/Ilgili-Kisinin-Haklari) · [Aktarım](https://www.kvkk.gov.tr/Icerik/2053/Yurtdisina-Aktarim) · [Google Play](https://support.google.com/googleplay/android-developer/answer/10144311) · [Apple](https://developer.apple.com/app-store/app-privacy-details/)
