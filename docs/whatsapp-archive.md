# WhatsApp arşiv uyumu

Yalnız #76 zinciri için inceleme taslağı. Mevcut arşiv DEV veya main üzerine uygulanmaz. Worker mesaj işlerken temizlik çağırmaz.

- İlan 6 saat görünür. Bağlı taslak, ilan içeriği mevcut 8 günlük arşiv kuralıyla karartılana kadar kalır.
- Tamamlanan mesaj ve bağlı olmayan taslak için eşik 72 saattir. Çoklu kaynakta tüm bağlı içerik erken karartılırsa ham metin de önce temizlenebilir.
- Bekleyen, işlenen, başarısız, korumalı ve taşıma, konuşma ya da moderasyon bağlantılı kayıtlar korunur. Kanıtlar en az 3 yıl değiştirilemez.
- Yayından önce güncel main yasal saklama ve hesap silme zinciriyle ayrıca birleştirilip gerçek şema provası yapılmalı. Temizlik ve zamanlama için ayrı onay gerekir.
