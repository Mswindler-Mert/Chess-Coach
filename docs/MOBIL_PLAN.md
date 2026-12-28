# Mobil Plan: Telefonda deneme + Android uygulaması (Capacitor)

İki aşama var. Önce mevcut PWA'yı gerçek telefonda deneyip sorunları düzeltiyoruz. Android uygulamasına ancak ondan sonra geçiyoruz. Capacitor da aynı web kodunu WebView içinde çalıştırdığı için, PWA'da çıkan dokunmatik ya da düzen sorunları uygulamada da aynen çıkar.

## Aşama 1 – PWA'yı gerçek telefonda denemek (≈ 1 akşam)

### Hazırlık

- Service worker sadece HTTPS'te (ya da localhost'ta) çalışır. Bu yüzden kurulum denemesi yayındaki siteyle yapılır:
  https://mswindler-mert.github.io/Chess-Coach/ . Denenecek sürüm önce `main`'e alınıp yayınlanmalı.
- Sadece düzen ve dokunmatik his için hızlı deneme yerel ağdan da olur: `npm run dev -- --host`. Telefon
  aynı Wi-Fi'da `http://<bilgisayar-ip>:5173/Chess-Coach/` adresini açar. Bu yolda SW ve kurulum çalışmaz.
- Android'de hata ayıklama: telefonda USB hata ayıklamayı aç, bilgisayarda Chrome'da `chrome://inspect`
  sayfasından telefondaki sekmenin konsoluna bak.

### Kontrol listesi (Android Chrome ve iPhone Safari, ikisinde de)

1. **Kurulum:** "Ana ekrana ekle"/"Uygulamayı yükle" çıkıyor mu? İkon, açılış ekranı ve tam ekran açılış doğru mu?
2. **Çevrimdışı:** Uygulamayı bir kez açtıktan sonra uçak modunda aç. Oyun listesi, bir bulmaca ve bir oyun
   sonu dersi (motor hamlesi) çalışıyor mu?
3. **Tahta:** Sürükle-bırak ve tıkla-tıkla ile hamle yap. Taşı tutarken sayfa kayıyor mu? Yanlışlıkla
   yakınlaştırma oluyor mu? Taşlar parmak altında görünüyor mu?
4. **Gezinme:** Alt çubukta 4 grup ve alt sekmeler yatay kayıyor mu? Çentik/ana ekran çizgisi içeriği örtüyor mu (safe-area)?
5. **Motor:** Analiz telefonu ne kadar ısıtıyor, oyun başına kaç saniye sürüyor, pil ne kadar gidiyor?
   Gerekirse mobilde varsayılan derinlik 10 ve "otomatik analiz sadece şarjdayken" ayarı düşünülür.
6. **Arka plan:** Uygulama arka plana atılınca analiz duruyor mu? Geri gelince devam ediyor mu?
7. **Yedekleme:** "Yedekle" indirmesi iOS'ta paylaşım menüsü açıyor olabilir, dosya alınabiliyor mu? Yedek geri yüklenebiliyor mu?
8. **Ses ve titreşim:** Hamle sesleri iOS'ta ilk dokunuştan sonra çalışıyor mu?
9. **Güncelleme:** Yeni sürüm yayınlanınca kurulu uygulama güncelleniyor mu? "↻ Güncelle" düğmesi işe yarıyor mu?

Bulunan her sorun bir madde olarak not edilir, düzeltmeler küçük commit'lerle yapılır.

## Aşama 2 – Android uygulaması (Capacitor) (≈ 2–3 akşam)

> **Durum (28 Aralık 2026):** Proje `android/` altında, paket adı `io.github.mert.chesscoach`. APK GitHub
> Actions'ta derlenip sanal telefonda deneniyor (`scripts/app-smoke.mjs`); yerelde Android Studio gerekmedi.
> Kalan: kalıcı imza anahtarı ve gerçek telefonda deneme. Aşağısı ilk plandır.

### Gerekenler (Windows)

- Android Studio (SDK + emülatör), JDK 21 (Android Studio ile gelir).
- Yeni bağımlılıklar: `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`. Gerekirse sonra
  `@capacitor/filesystem` + `@capacitor/share` (yedek dosyası için).

### Adımlar

1. **Ayrı derleme modu:** `vite build --mode capacitor`.
   - `base: './'` (GitHub Pages'teki `/Chess-Coach/` uygulamada çalışmaz).
   - PWA eklentisi bu modda kapalı. Uygulama dosyaları zaten cihazda olduğu için SW gereksiz, üstelik güncellemeyi karıştırır.
   - Stockfish adresi `${BASE_URL}stockfish/...` olduğundan `./` ile çalışmalı. Doğrulanacak.
2. `npx cap init "Chess Coach" <paket-adı>` ve `npx cap add android`. `capacitor.config.ts` içinde `webDir: 'dist'`.
   Paket adı (ör. `io.github.mswindlermert.chesscoach`) kalıcıdır ve sonradan değiştirilemez. Seçmeden önce kararlaştırılmalı.
3. **Kontrol edilecek riskler:**
   - **WASM + Worker:** WebView'de Stockfish lite (tek iş parçacıklı) çalışmalı. İlk iş emülatörde bir oyun analiz etmek.
   - **Ağ:** Chess.com ve Lichess API'leri uygulama içinden (`https://localhost` kökeni) CORS hatası vermeden çağrılabiliyor mu?
   - **IndexedDB:** Uygulama verisi WebView'de kalıcı mı, uygulama güncellenince siliniyor mu?
   - **Geri tuşu:** Android geri tuşu uygulamayı kapatmak yerine hash geçmişinde geri gitmeli (`@capacitor/app` `backButton`).
   - **Yedek dosyası:** WebView'de `<a download>` çalışmaz, Filesystem + Share ile değiştirilir.
   - **Dış bağlantılar:** "Chess.com'da aç" gibi bağlantılar uygulama içinde değil, tarayıcıda açılmalı.
4. **İkonlar ve açılış ekranı:** `@capacitor/assets` ile mevcut ikon PNG'lerinden üretilir.
5. **Dağıtım:** Önce imzalı APK (arkadaşlara doğrudan dosya), sonra istenirse Play Store (25$ tek seferlik geliştirici hesabı, gizlilik politikası sayfası gerekir).
6. **CI:** İsteğe bağlı olarak GitHub Actions'ta APK derleyen ayrı bir iş. İmza anahtarı GitHub Secrets'ta tutulur, repoya asla girmez.

### Lisans notu

Stockfish GPL-3.0 olduğundan APK'yı dağıtırken kaynak kod bağlantısı (GitHub reposu) uygulamanın
"Hakkında" kısmında ve mağaza açıklamasında yer almalı.

## Sıra

1. Bu daldaki yeni özellikler bitip `main`'e alınır ve yayınlanır.
2. Telefonda Aşama 1'in kontrol listesi (Mert yapar, sonuçları not eder).
3. Bulunan sorunlar düzeltilir.
4. Aşama 2: önce emülatörde Stockfish + ağ + IndexedDB denemesi. Bunlar geçerse uygulamanın geri kalanı.
