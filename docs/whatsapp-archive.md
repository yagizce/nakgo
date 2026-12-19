# WhatsApp arşiv uyumu

Yalnız #76 zinciri için inceleme taslağı. Mevcut arşiv DEV veya main üzerine uygulanmaz. Worker mesaj işlerken temizlik çağırmaz.

- İlan 6 saat görünür. Bağlı taslak, ilan içeriği mevcut 8 günlük arşiv kuralıyla karartılana kadar kalır.
- Tamamlanan mesaj ve bağlı olmayan taslak için eşik 72 saattir. Çoklu kaynakta tüm bağlı içerik erken karartılırsa ham metin de önce temizlenebilir.
- Bekleyen, işlenen, başarısız, korumalı ve taşıma, konuşma ya da moderasyon bağlantılı kayıtlar korunur. Kanıtlar en az 3 yıl değiştirilemez.
- #193 ile tarih sıralı temiz kurulumda manuel yükte tonaj isteğe bağlı, araçta zorunlu kalır. Mevcut veritabanına eski tarihli #76 migration’ını sonradan uygulamayın.
- Güncel ve geçmiş ilan bağlantılarında aktif kullanıcı veya ilan koruması temizliği engeller. Sahibi veya koruma tablosu doğrulanamayan bağlantılar korunur.
- Yerel sentetik prova uzak ortam onayı sağlamaz. Canlıya geçmeden hesap silme ve mevcut veriden yükseltme ayrıca sınanmalı. Temizlik ve zamanlama için ayrı onay gerekir.
