# NakGo iOS DEV

Mac'te Xcode, Node 24 ve Python 3.10+ sanal ortamında proje kökünden çalıştır.

1. `npm ci --ignore-scripts` ve `npm run mobile:prepare:ios-dev` ile yalnız DEV içeriğini hazırla. Tek başına `cap sync` kullanma.
2. `sh tools/ios-simulator.sh` ile imzasız simülatör derlemesini çalıştır. `ios/App/App.xcodeproj` içinde App / Debug ve bir iPhone simülatörü seç.
3. `python -m pip install playwright` ve `python -m playwright install webkit` sonrası `npm run test:ios-webkit` sentetik testtir. iPhone'da ayrıca DEV oturumu, ilan açma/kapatma, tekrar yayın, mazot, konum izin reddi, fotoğraf, arama ekranı ve destek bağlantısını dene. Gerçek hesabı silme.

Bu paket `com.nakgo.app.dev` kimliği taşır. Dağıtım kapalıdır. Mağaza öncesinde uygulama kimliği, şirket, imzalama, gerçek giriş yöntemi, inceleme hesabı, gizlilik ve destek adresleri netleşmeli. Gizlilik taslağını gerçek veri akışı ve Xcode raporuyla karşılaştır. Özellikle konum, harita sağlayıcısı, belge ve sunucu kayıtlarını yeniden değerlendir.
