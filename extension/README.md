# Chess-Coach — Chess.com Analiz Köprüsü (Manifest V3)

Bitmiş Chess.com maçlarını tek tıkla [Chess-Coach](https://mswindler-mert.github.io/Chess-Coach/) uygulamasına gönderip Stockfish ile analiz etmenizi sağlayan, **Fair Play %100 güvenli** tarayıcı eklentisi.

## Fair Play Güvenliği (Ban Riski Yok)

- **Canlı / aktif maçlara kesinlikle dokunmaz:** Ekranda _Terk Et (Resign)_, _İptal (Abort)_ veya _Beraberlik Teklif Et (Draw)_ gibi aktif maç kontrolleri varsa eklenti tamamen devre dışı kalır; buton göstermez ve veri çekmez.
- **Sayfa içine motor enjekte etmez:** Eklenti içinde hiçbir satranç motoru, değerlendirme çubuğu veya hamle önerisi bulunmaz. Tüm Stockfish analizi yalnızca Chess-Coach sekmesinde ve yalnızca maç bittikten sonra çalışır.
- **Çift katmanlı sonuç doğrulaması:** Yalnızca sonucu kesinleşmiş (`1-0`, `0-1`, `1/2-1/2`) bitmiş standart satranç maçları aktarılır.

## Kurulum (Chrome / Edge / Brave)

1. Tarayıcınızda uzantılar sayfasını açın:
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
2. Sağ üstten **Geliştirici modu (Developer mode)** anahtarını açın.
3. **Paketlenmemiş öğe yükle (Load unpacked)** düğmesine tıklayın ve bu repodaki **`extension/`** klasörünü seçin.
4. İsterseniz eklenti ikonunu tarayıcı araç çubuğuna sabitleyin.

## Kullanım

1. Chess.com'da **bitmiş** bir maç sayfasına gidin (`/game/live/...`, `/game/daily/...` veya `/analysis/game/...`).
2. Sağ altta beliren **`♞ Chess-Coach'ta Analiz Et`** butonuna tıklayın **veya** tarayıcı araç çubuğundaki eklenti ikonuna basıp aynı düğmeyi kullanın.
3. Chess-Coach yeni sekmede açılır ve maçın özetini (oyuncular, hamle sayısı, tarih) gösterir. **İçe aktar** düğmesine basınca maç kaydedilir ve Stockfish analizi hemen başlar. Maç zaten kayıtlıysa doğrudan açılır.

## Ayarlar

Eklenti penceresindeki **⚙️ Bağlantı Ayarları** bölümünden:

- **Chess-Coach Adresi:** Varsayılan olarak canlı GitHub Pages adresini kullanır; yerel geliştirme için `http://localhost:5173/Chess-Coach/` veya özel bir URL seçebilirsiniz.
- **Chess.com Kullanıcı Adı:** Boş bırakılırsa sayfadan otomatik algılanır; isterseniz kendi kullanıcı adınızı sabitleyebilirsiniz.
