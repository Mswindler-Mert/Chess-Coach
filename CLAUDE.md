# Satranç Antrenörü — Proje Rehberi

Bu dosya Claude Code için proje rehberidir.

## Amaç

Chess.com oyunlarımı çekip Stockfish ile analiz eden, **sık yaptığım hataları** bulan ve bunlardan
**kişisel alıştırmalar** (bulmaca, açılış, oyun sonu) üreten bir web uygulaması.

- Kullanıcı: ~300 reyting, Chess.com'da oynuyor. Analiz edilecek ana oyunlar **rapid ve blitz**.
  Bullet ve daily varsayılan olarak kapalıdır; tempo düğmeleriyle açılabilir, seçim kaydedilir.
  Tarih aralığı (Son 30 gün / Son 3 ay / Tümü) varsayılan olarak **Son 30 gün**; seçim kaydedilir.
  **Analiz sadece hem tempo filtresine hem tarih aralığına uyan oyunlara uygulanır.**
- Hedef: Hızlı reyting artışı. 300 seviyesinde en büyük kazanç **taş asmamak ve asılan taşı görmek**,
  bu yüzden öncelik her zaman bu.
- Arkadaşlarla paylaşılacak: Herkes kendi Chess.com kullanıcı adını girer, hesap/giriş yok.
- İleride mobil sürüm: Baştan mobil uyumlu (responsive) tasarla, önce PWA, sonra gerekirse Capacitor.
- Açık kaynak olarak GitHub'da yayınlanacak.

## Teknoloji Seçimleri

| Alan | Seçim | Not |
|---|---|---|
| Arayüz | React + TypeScript (strict) + Vite | Sunucu yok, tamamen tarayıcıda çalışır |
| Stil | Tailwind CSS | Mobil öncelikli |
| Satranç kuralları | `chess.js` | PGN okuma, hamle doğrulama, FEN |
| Tahta | `react-chessboard` | MIT lisanslı |
| Motor | Stockfish (WASM, `stockfish` npm paketi) | **Web Worker** içinde çalışır, arayüzü dondurmaz |
| Veri saklama | IndexedDB (`dexie`) | localStorage oyunlar için çok küçük |
| Test | Vitest | Analiz mantığı mutlaka test edilir |
| Yayın | GitHub Pages | Ücretsiz, sunucu gerektirmez |
| Mobil (sonra) | `vite-plugin-pwa` (kurulu), gerekirse Capacitor | Aynı kod tabanı |

**Lisans:** Stockfish GPL-3.0. Uygulama Stockfish'i dağıttığı için repo lisansı **GPL-3.0** olmalı.

## Veri Kaynağı: Chess.com Public API

- Arşiv listesi: `GET https://api.chess.com/pub/player/{username}/games/archives`
  döner: `{ "archives": ["https://api.chess.com/pub/player/{u}/games/2026/11", ...] }`
- Aylık oyunlar: her arşiv URL'si `{ "games": [...] }` döner. Önemli alanlar:
  `pgn`, `time_class` (bullet/blitz/rapid/daily), `time_control`, `end_time`, `rated`,
  `white`/`black` (`username`, `rating`, `result`), `eco` (açılış URL'si), `uuid`.
- PGN içinde `{[%clk 0:09:58]}` saat bilgisi var, hamle başı süre kullanımı buradan hesaplanır.
- **İstekleri sırayla at, paralel atma** (paralel istekler 429 hatası alabilir). Çekilen ayları önbelleğe al,
  sadece yeni ayları ve içinde bulunulan ayı tekrar çek.
- Kullanıcı adı küçük harfe çevrilerek kullanılır.

## Mimari

```
src/
  core/            # Saf TypeScript, React'ten bağımsız, test edilir
    api/           # Chess.com istemcisi ve senkronizasyon planı
    games/         # Oyun modeli, PGN tekrar oynatma, saatler, tempo filtresi
    analysis/      # Değerlendirme, hata sınıflandırma, evre tespiti, motif etiketleme
    training/      # Bulmaca üretimi, aralıklı tekrar (spaced repetition)
    openings/      # Açılış istatistikleri ve prensip kontrolleri
    endgames/      # Oyun sonu pozisyonları ve müfredat
  engine/          # Stockfish Web Worker sarmalayıcısı (UCI protokolü)
  db/              # Dexie şeması ve sorgular
  ui/              # React bileşenleri ve sayfalar
  i18n/            # Arayüz metinleri (Türkçe öncelikli, İngilizce sonra)
tests/fixtures/    # Testler için örnek PGN'ler
```

Kural: Satranç ve analiz mantığı **`src/core` içinde saf fonksiyonlar** olarak yazılır, arayüz sadece onları çağırır.
Bu hem test etmeyi kolaylaştırır hem de mobil sürüme geçişte kodu yeniden kullanmayı sağlar.

## Analiz Mantığı

1. **Değerlendirme:** Her hamleden önceki ve sonraki pozisyon Stockfish ile değerlendirilir
   (başlangıç: derinlik 12–14 veya hamle başı sabit süre, ayardan değişebilir).
2. **Kazanma yüzdesine çevir:** `win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`
   (mat skorları ±100% kabul edilir). Hata büyüklüğü centipawn yerine win% düşüşüyle ölçülür,
   böylece +8'den +6'ya düşmek hata sayılmaz.
3. **Sınıflandırma** (hamleyi yapan tarafın win% kaybına göre, eşikler ayarlanabilir sabitler):
   - Hatalı hamle (inaccuracy): ≥ 10 puan
   - Hata (mistake): ≥ 20 puan
   - Blunder: ≥ 30 puan
4. **Oyun evresi:**
   - Açılış: ilk 12 hamle (24 yarım hamle)
   - Oyun sonu: her iki tarafın piyon dışı toplam materyali ≤ 26 (at/fil=3, kale=5, vezir=9)
   - Arası: orta oyun
5. **Motif etiketleri** (öncelik sırasıyla):
   1. `asili-tas`: Hamleden sonra rakibin en iyi cevabı karşılıksız taş kazanıyor
      (motorun ilk 2–4 yarım hamlelik varyantında materyal ≥ 2 puan düşüyor)
   2. `bedava-tasi-almadi`: Rakip taş astı ama alınmadı
   3. `mati-kacirdi` / `mata-dustu`: Mat skorlu pozisyonlar
   4. `kazanilmis-oyunu-kacirdi`: win% ≥ 80'den ≤ 50'ye düştü
   5. Çatal, açmaz, şiş, keşif saldırısı, aşırı yüklü taş (kod adları: `core/analysis/motifs.ts`)
6. **Zaman baskısı:** Hata yapıldığında kalan süre, toplam sürenin %10'unun altındaysa `zaman-baskisi` etiketi.

Analiz sonuçları IndexedDB'ye kaydedilir; aynı oyun iki kez analiz edilmez.

## Eğitim Modülleri

### 1. Hatalarımdan Bulmacalar
- Hata yapılmadan önceki pozisyon gösterilir: "Burada en iyi hamleyi bul."
- Motorun en iyi hamlesi ya da ona çok yakın (≤ 5 win% fark) hamleler doğru kabul edilir.
- Yanlışta: doğru hamle ve oyunda yapılan hamlenin neden kötü olduğu (motor varyantı) gösterilir.
- **Aralıklı tekrar (Leitner kutuları):** doğru → sonraki kutu (1, 3, 7, 14, 30 gün), yanlış → kutu 1.
- Filtre: motif, evre, renk, tarih.

### 2. Açılış
- Hangi açılışları oynadığım, beyaz ve siyahla kazanma oranları (`eco` alanından).
- İlk 10 hamlede yaptığım hatalardan tekrar alıştırması: "Bu pozisyonda ne oynamalıydın?"
- **Prensip kontrolleri** (300 seviyesi için ezberden daha önemli): erken vezir çıkışı,
  geç rok / hiç rok yapmamak, açılışta aynı taşı tekrar oynamak, kenar piyonu hamleleri, gelişmemiş taşlar.
  Her oyun için uyarı listesi ve toplam istatistik.

### 3. Oyun Sonu
- **Kendi oyunlarımdan:** Kazanılmış oyun sonunu kaçırdığım pozisyonlardan Stockfish'e karşı
  tekrar oynama ("bunu kazan").
- **Temel müfredat** (sabit FEN listesi, Stockfish'e karşı oynanır):
  vezirle mat, kaleyle mat, iki kaleyle mat, karşılık (opposition), kare kuralı, Lucena, Philidor.
- Başarı: hedef sonuca (mat / kazanç / beraberlik) belli hamle sayısı içinde ulaşmak.

### 4. Panel (Dashboard)
- Oyun başına ortalama blunder sayısı ve zaman içindeki trendi
- Hata dağılımı: evreye göre, motife göre, renge göre
- Reyting grafiği (rapid)
- "Bu haftanın odak konusu": en sık hata motifi + ilgili alıştırmaya kısayol

## Durum ve belgeler

- M0–M8 ve sonraki sürümler tamamlandı. Sıradaki iş: `ROADMAP.md`'deki ilk işaretsiz adım.
- **Karar geçmişi `docs/KARARLAR.md`'de.** Her oturumda okunmaz; bir modülü değiştirmeden önce modül, dosya ya da özellik
  adıyla içinde ara ve yalnız ilgili başlığı oku. Orada bu dosyayla çelişen eski bir madde varsa bu dosya geçerlidir.

## Çalışma Kuralları (Claude Code için)

- Kod ve değişken isimleri İngilizce. Arayüz metinleri `src/i18n` üzerinden, **hem `tr.ts` hem `en.ts`**'e eklenir.
- `src/core` içindeki her yeni fonksiyon için Vitest testi yaz; `tests/fixtures` içindeki gerçek PGN'leri kullan.
- Bir işi bitirince sırayla `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`; sonra kısa ve açıklayıcı
  commit. Hepsi geçmeden push yok.
- Her büyük adım kendi dalında. **`main`'e push siteyi yayınlar** (GitHub Pages).
- Commit e-postası GitHub noreply adresidir; kişisel e-posta commit'lere girmez.
- Büyük bir değişiklikten önce planı kısaca anlat ve onay bekle.
- Bağımlılık eklemeden önce neden gerektiğini söyle, mümkünse az bağımlılıkla çöz.
- Aşama bitince `ROADMAP.md`'deki kutuyu işaretle. Önemli kararı `docs/KARARLAR.md`'nin sonuna yaz; bu dosyaya yalnız
  sonraki her işi etkileyen bir kural çıktıysa tek satır ekle.

## Geçerli teknik kurallar

**Araçlar**
- Lint oxlint ile (`.oxlintrc.json`), ESLint yok. Prettier: noktalı virgül yok, tek tırnak, 100 sütun.
- Tailwind v4'ün config dosyası yok; ayarlar `src/index.css` içinde. Testler node ortamında (jsdom yok), kodun yanında `*.test.ts`.
- Vite `base: '/Chess-Coach/'`. Yönlendirme hash tabanlı (`#/...`).

**Metin ve biçim**
- Sayı, yüzde ve tarih için `locale()`, `formatPercent`, `formatNumber`; elle `%` ya da `'tr-TR'` yazma.
- İngilizce çoğul: `{count|# game|# games}`. Arayüzde "asılı taş" yerine "boşa koyma / boşa koyulan taş" denir.
- Yeni oyun sonu dersi `endgame.lesson|desc|hint.<id>` metinlerinin üçünü de ister.

**Motor**
- Stockfish çağrıları asla ana thread'de çalışmaz. Tek motor var: `getSharedEngine()`; yeni worker açma.
- Kullanıcının beklediği çağrılar `priority: 'interactive'` gönderir; arka plan analizi `background` kalır.
- Skorlar **sırası gelen tarafın** açısından saklanır; beyaz açısına yalnız gösterimde çevrilir.
- Motorun tek iş parçacıklı lite sürümü kullanılır (GitHub Pages COOP/COEP başlığı veremiyor).

**Veri ve sürümler** (kural ya da biçim değişince ilgili sabiti artır)

| Değişen | Yapılacak |
|---|---|
| `normalizeGame` çıktısı | Dexie sürümünü artır, `archives`'ı temizleyen `upgrade` yaz |
| Analiz kaydının biçimi | `ANALYSIS_VERSION` |
| `diagnoseGame`, `classifyOpeningReply`, `hangingPieces` | `DIAGNOSIS_VERSION` |
| `motifs`, `tactics`, `hanging`, `puzzles`, `hangingDrills` | `TRAINING_VERSION` |
| Yedek dosyasının biçimi | `BACKUP_VERSION` + `readBackup`'a göç |
| `settings`'e yeni ilerleme anahtarı | `PracticeProgress`, `readPractice` ve `db/backup.test.ts` |
| Video dersi (elle) | `npm run lessons` |
| Bulmaca paketi (`public/puzzles`) | `npm run puzzles -- <dosya.csv>`; JSON dosyaları elle değiştirilmez |
| Kürasyon istemi | `PROMPT_VERSION` |

- Ortak filtre `getGameFilter` / `applyGameFilter`; ekranlar kendi tempo/tarih filtresini yazmaz.
- `db.games`'e yazan her yer `invalidateGames` çağırır. Saf fonksiyonlara `now` parametre olarak verilir; `now`'a bağlı sonuç
  türetilmiş veri önbelleğine girmez.
- Çok oyun gezen yükleyiciler `forEachChunked` + `AbortSignal` kullanır.
- Hesap anahtarı: Chess.com adı olduğu gibi, Lichess `lichess:<ad>`.

**Arayüz**
- Yayından sonra değişen veri APK'da da görünsün diye `db/siteData.ts` ile okunur; APK dosyaları derleme günündendir.
- Yeni antrenman = `NAV_GROUPS` satırı + rota + `lazyPages` + `SECTION_STYLES`.
- Bulmaca mantığı `ui/puzzleSession.ts`'te; masaüstü ve telefon (`ui/phone`) aynı kodu kullanır.
- Bütün tahtalar `src/ui/Board.tsx` üzerinden çizilir; sayfalarda `Chessboard` doğrudan kullanılmaz (takılan taş koruması orada).
- Hareketler `prefers-reduced-motion`'da kapalı.
- Service worker önbellek sorununda çıkış yolu: `selfDestroying: true` ile yayın.

**Güvenlik**
- Tarayıcı eklentisinde (`extension/`) motor, değerlendirme ya da hamle önerisi bulunmaz; süren maçtan veri alınmaz (Fair Play).
- İçe aktarma kullanıcı onaylamadan kayıt yazmaz. Dış bağlantı yalnız `https://www.chess.com/` ve `https://lichess.org/`.
- Video dersi iş akışında hiçbir işte API anahtarı ve yazma yetkisi birlikte bulunmaz; dersler PR onayıyla yayınlanır.
  Repo herkese açık olduğu için yalnız sahibin `Video dersi:` ve `Video kanalı:` issue'ları iş akışı çalıştırır.
