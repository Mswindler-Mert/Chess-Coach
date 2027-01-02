# Karar geçmişi

`CLAUDE.md`'den 2026-12-25'te olduğu gibi taşındı. Her oturumda okunmaz; ilgili modül ya da özellik adıyla ara.
Bugün geçerli kurallar `CLAUDE.md`'dedir; çelişkide o geçerlidir. Yeni kararlar en sona eklenir.

## Yol Haritası

Her aşama ayrı bir dal (branch) ve küçük commit'lerle yapılır. Bir aşama bitmeden diğerine geçme.

- [x] **M0 – Kurulum:** Vite + React + TS + Tailwind, ESLint/Prettier (→ oxlint/Prettier, bkz. Karar Notları), Vitest, GitHub repo, README, GPL-3.0 lisansı, ilk yayın
- [x] **M1 – Oyunları çek:** Kullanıcı adı girişi, arşivleri sırayla çekme, IndexedDB, tempo filtresi, oyun listesi, oyunu tahtada izleme
- [x] **M2 – Analiz motoru:** Stockfish worker, hamle başı değerlendirme, win%, sınıflandırma, evre tespiti, ilerleme çubuğu, testler
- [x] **M3 – Hatalarımdan bulmacalar:** Bulmaca ekranı + aralıklı tekrar
- [x] **M4 – Panel:** İstatistikler ve grafikler
- [x] **M5 – Motif etiketleme:** asili-tas, bedava-tasi-almadi, mat, kazanılmış oyunu kaçırma, zaman baskısı
- [x] **M6 – Açılış modülü**
- [x] **M7 – Oyun sonu modülü**
- [x] **M8 – PWA ve mobil cilalama:** Kurulabilir uygulama, dokunmatik tahta, çevrimdışı çalışma
- [ ] **Sonra:** (ayrıntılı plan: ROADMAP.md) ~~Lichess desteği~~ (yapıldı, R6), ~~İngilizce arayüz~~ (yapıldı), Capacitor ile Android uygulaması, ~~motif tespitinin genişletilmesi~~ (çatal, açmaz, şiş, keşif saldırısı/çifte şah ve aşırı yüklü taş yapıldı)

## Karar Notları

(Geliştirme sırasında alınan önemli kararlar buraya eklenir.)

### M0 – Kurulum (2026-11-19)
- **Sürümler:** React 19, Vite 8, TypeScript 7, Tailwind CSS v4, Vitest 5.
- **Lint: ESLint yerine oxlint.** `typescript-eslint` henüz TypeScript 7'yi desteklemiyor (peer: `<6.1`).
  Vite'ın güncel şablonu da oxlint kullanıyor, tek paket. Ayarlar `.oxlintrc.json` içinde.
  İleride ESLint gerekirse TS 6'ya inmek ya da typescript-eslint desteğini beklemek gerekir.
- **Prettier:** noktalı virgül yok, tek tırnak, 100 sütun (`.prettierrc.json`). CLAUDE.md biçimlendirilmez.
- **Tailwind v4:** config dosyası yok; `src/index.css` içinde `@import 'tailwindcss'`, `@tailwindcss/vite` eklentisi.
- **TS ayarları:** `strict` + `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`.
  Tip kontrolü: `npm run typecheck` (`tsc -b --noEmit`, tüm proje referanslarını kontrol eder).
- **Testler:** Vitest node ortamında (jsdom yok). Test dosyaları kodun yanında `*.test.ts`,
  örnek PGN'ler `tests/fixtures/` içinde.
- **i18n:** Kütüphane yok; `src/i18n/tr.ts` sözlüğü + tipli `t(key, params)` fonksiyonu (`{name}` yer tutucuları).
- **Yayın:** GitHub Pages, GitHub Actions ile (`.github/workflows/deploy.yml`). PR'larda sadece kontroller
  çalışır, `main` push'unda yayınlanır. Vite `base: '/Chess-Coach/'` (repo adı değişirse güncelle).
  Adres: https://mswindler-mert.github.io/Chess-Coach/
- **Komutlar:** `dev`, `build`, `preview`, `typecheck`, `lint`, `format`, `format:check`, `test`, `test:watch`.
- **İlk yayın tamam (2026-11-19):** Site https://mswindler-mert.github.io/Chess-Coach/ adresinde açılıyor.
  Repo public. Pages kaynağı "GitHub Actions". Yeni repoda Actions'ın elle etkinleştirilmesi gerekti.
- **Git kimliği:** Commit e-postası GitHub noreply adresi (`70340171+Mswindler-Mert@users.noreply.github.com`),
  hem global hem proje ayarında. Kişisel e-posta commit'lere girmemeli. Geçmişte kalan eski adres yüzünden
  repo silinip temiz geçmişle yeniden açıldı.
- **Dal akışı:** Her aşama kendi dalında (`m0-setup`, `m1-...`) yapılır, bitince `main`'e fast-forward
  ile birleştirilir. `main`'e push yayını tetikler.

### M1 – Oyunları çek (2026-11-20)
- **Yeni bağımlılıklar:** `chess.js` (PGN → pozisyonlar), `react-chessboard` v5 (`options` prop'u alır),
  `dexie`. Router/state kütüphanesi yok.
- **Senkronizasyon (`core/api/sync.ts`):** `planSync` bir ayı, hiç çekilmemişse ya da son çekim ay
  bitmeden yapıldıysa yeniden çeker (ay sonu UTC). Aylar en yeniden eskiye, **tek tek** çekilir; her ay
  gelir gelmez kaydedilir. 429'da 2 sn'den başlayan, iki katına çıkan bekleme ile 3 kez yeniden denenir.
  `fetch`, `sleep`, `now` ve depolama parametre olarak verilir (testler internete çıkmaz).
- **Aynı anda tek senkronizasyon:** `db/games.ts` kullanıcı başına çalışan senkronizasyonu paylaşır
  (React StrictMode efektleri iki kez çalıştırsa da istekler paralel gitmez).
- **Sadece standart satranç saklanır:** `rules !== 'chess'` (Chess960, odds chess…) atlanır;
  odds chess farklı başlangıç pozisyonuyla başlar ve analiz için yanıltıcı olur.
- **Oyun modeli (`core/games/model.ts`):** Kullanıcının bakış açısından: `userColor`, `outcome`
  (win/loss/draw), `resultCode` (kullanıcının ham kodu), `endReason` (kaybedenin kodu ya da beraberlik
  kodu). `plies` TCN uzunluğundan (2 karakter = 1 yarım hamle) hesaplanır, PGN listede parse edilmez.
  Açılış adı `eco` URL'sinden; `.../openings/Undefined` → açılış yok.
- **Daily oyunlarda `[%clk]`** o hamle için kalan gün içi süredir, oyun saati değil. İzleyicide gösterilmez;
  M5'teki `zaman-baskisi` etiketi daily oyunları atlamalı.
- **Saklanan veri değişirse:** `normalizeGame` değişince eski kayıtlar kendiliğinden güncellenmez
  (bitmiş aylar yeniden çekilmez). Böyle bir değişiklikte Dexie sürümünü artırıp `archives` tablosunu
  temizleyen bir `upgrade` yaz, böylece her şey yeniden çekilir.
- **Yönlendirme:** Hash tabanlı (`#/`, `#/u/:kullanici`, `#/u/:kullanici/game/:id`), GitHub Pages'te
  ek ayar gerektirmez.
- **Test yapısı:** `tests/helpers.ts` fixture'ları okur; Node tipleri için ayrı `tsconfig.test.json`
  (uygulama kodu tarayıcı tipleriyle kalır). Fixture'lar `mswindler07`'nin gerçek oyunları.
- **Kullanıcının oyun dağılımı (2026-11):** 1236 bullet, 616 blitz, 22 rapid, 5 daily.

### Varsayılan tempo filtresi değişti (2026-11-20)
- **Varsayılan: blitz + rapid** (`DEFAULT_TIME_CLASSES`, `core/games/filter.ts`). Rapid + daily sadece
  27 oyun veriyordu, analiz için çok az. Bullet öğrenmek için fazla hızlı; daily'nin `[%clk]` değeri gerçek
  oyun saati değil. İkisi de düğmeyle açılabilir.
- **Seçim kaydedilir:** `settings` tablosundaki `timeClasses` anahtarı. Daha önce düğmeye basmış biri kendi
  seçimini korur; varsayılan sadece kayıt yoksa kullanılır.
- **Analiz kapsamı = filtre:** M2'de analiz kuyruğu, oyun listesindeki aynı tempo seçimini kullanır.
  Filtreye sonradan eklenen tempoların oyunları kuyruğa eklenir; kapatılan tempoların mevcut analizleri
  silinmez, sadece gösterilmez.

### M2 – Analiz motoru (2026-11-21)
- **Motor:** `stockfish` 19 npm paketinin **lite, tek iş parçacıklı** sürümü (~1.8 MB WASM).
  Çok iş parçacıklı sürüm COOP/COEP başlıkları istiyor, GitHub Pages veremiyor; tam sürüm ~94 MB.
  `scripts/copy-engine.mjs` dosyaları `predev`/`prebuild`'de `public/stockfish/` içine kopyalar
  (git'e girmez). Worker adresi `${BASE_URL}stockfish/stockfish.js`; `.wasm` aynı ada bakar.
- **Katmanlar:** `engine/uci.ts` (saf UCI ayrıştırma), `engine/engine.ts` (`UciEngine`: komut kuyruğu,
  `init`/`newGame`/`evaluate`; taşıyıcı arayüzü sayesinde testte Node'daki gerçek Stockfish ile çalışır),
  `engine/worker.ts` (tarayıcıda Web Worker), `engine/runner.ts` (arka plan kuyruğu, tekil `analysisRunner`).
- **Skorlar hamle sırası gelen tarafın açısından saklanır** (UCI'nin verdiği gibi). `mate 0` = sırası gelen
  mat olmuş. Beyaz açısına çevirme sadece gösterimde (`core/analysis/display.ts`, `formatScore`).
- **Pozisyon gönderimi:** `position fen <başlangıç> moves …` ile; motor tekrarları görür. Mat/pat/yetersiz
  materyal pozisyonları motora sorulmaz (`terminalEval`). N hamlelik oyunda N+1 pozisyon, her biri bir kez.
- **Sınıflandırma:** motorun en iyi hamlesi her zaman `best` (sığ aramada kayıp > 0 görünse bile);
  diğerleri win% kaybına göre `good` / `inaccuracy` / `mistake` / `blunder` (`CLASS_THRESHOLDS`).
- **Evre:** hamlenin oynandığı pozisyona göre. İlk 24 yarım hamle her zaman açılış (erken toplu
  değişimler oyun sonu sayılmaz); sonra her iki tarafın **toplam** piyon dışı materyali ≤ 26 ise oyun sonu.
- **Kayıt:** Dexie sürüm 2, `analyses` tablosu (`gameId` anahtar). Kayıtta `engine`, `depth`, `version`
  (`ANALYSIS_VERSION`) tutulur; format değişirse sürümü artır. Derinlik ayarı `settings.analysisDepth`
  (10/12/14/16, varsayılan 12). Derinlik değişince eski analizler yeniden yapılmaz.
- **Kuyruk:** her oyundan önce listeyi yeniden planlar (`planAnalysisQueue`): filtredeki tempolar,
  analiz edilmemiş, en yeniden eskiye. Filtre değişikliği bir sonraki oyunda geçerli olur. Duraklatınca
  yarım kalan oyun kaydedilmez. Oyun sayfasındaki "Bu oyunu analiz et" o oyunu öne alır ve kuyruk
  ardından devam eder; filtrede kapalı tempodaki oyun için düğme yerine uyarı çıkar.
- **Hız (2026-11, masaüstü):** derinlik 12'de oyun başı ~1 sn; 638 blitz+rapid oyunun tamamı ~10–15 dk.
- **Bilinen eksikler:** değerlendirme grafiği yok (M4), tahtada en iyi hamle oku yok (M3'te bulmacada),
  kuyruk sekme kapanınca durur. (R3 ile analiz artık kendiliğinden başlıyor; bkz. R3.)

### Tarih aralığı filtresi (2026-11-21)
- **Seçenekler:** Son 30 gün / Son 3 ay / Tümü (`DateRange`: `'30d' | '90d' | 'all'`, `core/games/filter.ts`).
  "Son 3 ay" takvim ayı değil, **90 gün**. Sınır dahil: `endTime >= now - gün × 24 sa`.
  Varsayılan `'30d'` (`DEFAULT_DATE_RANGE`): güncel seviyeyi en iyi son oyunlar gösterir.
- **Kayıt:** `settings` tablosunda `dateRange` anahtarı; geçersiz/eksik değerde varsayılan kullanılır.
- **Ortak filtre:** `GameFilter = { timeClasses, dateRange }`, `applyGameFilter(games, filter, now)` ve
  `db/games.ts`'teki `getGameFilter()`. **M3 bulmacaları ve M4 paneli de aynı filtreyi
  (tempo + tarih aralığı) kullanacak**; kendi filtrelerini yazmasınlar, `getGameFilter`/`applyGameFilter`'ı çağırsınlar.
- **Analiz kuyruğu:** `planAnalysisQueue(games, analyzed, filter, now, priorityId)`; aralık dışındaki
  oyunlar kuyruğa girmez. Aralığı daraltmak mevcut analizleri silmez. Oyun sayfasında aralık dışı oyun için
  "Bu oyunu analiz et" yerine aralığı genişletme uyarısı çıkar.
- **`now`:** saf fonksiyonlara parametre olarak verilir (testler sabit tarih kullanır). Oyun listesi sayfa
  açılışındaki zamanı kullanır; kuyruk her oyundan önce `Date.now()` alır.
- **Az oyun uyarısı:** aralık "Tümü" değilken listede 1–9 oyun varsa (`FEW_GAMES_THRESHOLD = 10`)
  "Bu aralıkta az oyun var…" uyarısı çıkar. 0 oyunda boş liste mesajı zaten aralığı genişletmeyi önerir.
- **Tempo düğmelerindeki sayılar** seçili tarih aralığındaki oyunları sayar.

### M3 – Hatalarımdan bulmacalar (2026-11-21)
- **Kaynak:** kullanıcının kendi `mistake` ve `blunder` hamleleri (`PUZZLE_CLASSES`); inaccuracy 300 seviyesi
  için fazla ince. Bulmaca = hatadan önceki pozisyon, çözüm = analizdeki motorun en iyi hamlesi.
  Rakibin hataları bulmaca olmaz (M5'teki `bedava-tasi-almadi` için ayrıca ele alınacak).
- **Bulmacalar saklanmaz,** her açılışta analizlerden yeniden üretilir (`db/puzzles.ts` → `loadPuzzles`,
  saf kısım `core/training/puzzles.ts` → `generatePuzzles`). Kimlik `${gameId}:${ply}`, kalıcı.
  Ortak filtre (tempo + tarih aralığı, `applyGameFilter`) hangi oyunlardan bulmaca çıkacağını belirler.
  Çok oyunda ("Tümü" + yüzlerce analiz) yavaşlarsa bulmacaları analizle birlikte saklamayı düşün.
- **Cevap kontrolü:** motorun hamlesi anında doğru. Başka hamle Stockfish'e (analiz derinliğiyle) sorulur;
  en iyi hamlenin win%'inden en fazla `ACCEPT_MARGIN` (5) puan düşükse doğru (`checkAnswer`, `engine/judge.ts`).
  Mat eden hamle motora sorulmadan doğru (`terminalEval`). Terfi her zaman vezire.
- **Tek motor:** `engine/shared.ts` → `getSharedEngine()`; analiz kuyruğu ve bulmaca kontrolü aynı worker'ı
  kullanır (UCI kuyruğu sayesinde kontrol en fazla bir pozisyon bekler). Başlatma hatası önbelleğe alınmaz.
- **Leitner (`core/training/leitner.ts`):** kutular 1–5, aralıklar 1/3/7/14/30 gün. Yeni bulmaca doğruysa
  kutu 1'e; doğru → bir üst kutu (en fazla 5); yanlış veya "Çözümü göster" → kutu 1. Sıra: vadesi gelen
  tekrarlar (en çok geciken önce), sonra yeni bulmacalar (en yeni oyun önce, oyun içinde hamle sırasıyla).
  Dexie sürüm 3, `puzzleProgress` tablosu (`puzzleId` anahtar).
- **Ekran (`#/u/:kullanıcı/puzzles`):** sürükle-bırak ve tıkla-tıkla (mobil için) hamle; yanlışta doğru hamle
  yeşil, denenen kırmızı okla; oyundaki hamle ve rakibin en iyi cevabı (4 yarım hamle) yazılır.
  Evre ve renk filtresi (kaydedilmez; motif filtresi M5'te). "Oyunda gör" oyunu hata hamlesinde açar:
  oyun adresine isteğe bağlı yarım hamle eklendi (`#/u/:kullanıcı/game/:id/:ply`).
- **Bilinen:** Dexie sürümü yükselince eski sürümün açık olduğu başka bir sekme yükseltmeyi bekletebilir
  (geliştirmede HMR sonrası "hazırlanıyor"da kaldı, sayfa yenileyince düzeldi).

### M4 – Panel (2026-11-21)
- **Kapsam:** ortak filtre (tempo + tarih aralığı). İstatistikler sadece analiz edilmiş oyunlardan; reyting
  grafiği filtredeki tüm puanlı oyunlardan. Saf hesaplar `core/stats/dashboard.ts`, yükleme `db/dashboard.ts`,
  ekran `#/u/:kullanıcı/dashboard` (oyun listesinde "Panel" düğmesi).
- **"Hata" sayımı:** evre/renk dağılımı ve odak konusu `mistake` + `blunder` sayar (bulmacalarla aynı);
  inaccuracy sadece ortalama kutusunda.
- **Trend:** oyun başına blunder; 30 gün / 3 ay için haftalık (Pazartesi, UTC), "Tümü" için aylık. Sadece oyun
  olan dönemler gösterilir.
- **Reyting:** filtredeki tempolardan puanlı oyunu olanlar arasında seçilir; varsayılan en çok oynanan
  (`mainTimeClass`). CLAUDE.md "rapid" diyor ama kullanıcı çoğunlukla blitz oynuyor, bu yüzden seçilebilir.
- **Odak konusu:** son 7 günde en çok hata + blunder olan evre (yoksa tüm aralık). Kısayol bulmacaları o evre
  seçili açar: bulmaca adresine isteğe bağlı `focus` eklendi (`#/u/:kullanıcı/puzzles/:focus`).
  M5'te motif gelince odak konusu motife dönecek.
- **Grafikler (`ui/charts.tsx`):** bağımlılık yok, elle SVG. Tek seri rengi `#059669` (dataviz doğrulayıcısı,
  koyu yüzey `#0f172a`: açıklık bandı + kontrast geçti). Sütun: ≤ 24 px, üstü 4 px yuvarlak; çizgi 2 px + hafif
  alan; fareyle/dokunmayla ipucu; her grafikte "Tablo olarak göster". Kap genişliği < 520 px ise çizim 360
  birim genişlikte (yazılar telefonda okunur kalsın). Eksen değerleri `core/stats/ticks.ts` (`niceTicks`).

### M5 – Motif etiketleme (2026-11-21)
- **Kod adları İngilizce, arayüz Türkçe** (`core/analysis/motifs.ts`, `MOTIFS` öncelik sırasıyla):
  `hanging-piece` (asili-tas), `missed-free-piece` (bedava-tasi-almadi), `missed-mate` (mati-kacirdi),
  `walked-into-mate` (mata-dustu), `blew-winning-position` (kazanilmis-oyunu-kacirdi),
  `time-pressure` (zaman-baskisi). Bir hamlenin birden çok motifi olabilir; ilki "ana" motif.
- **Saklanmaz, analizden hesaplanır** (`tagGame(game, replay, analysis)`): analiz kayıtlarında her pozisyonun
  motor varyantı (pv) zaten var, yeniden analiz gerekmedi, `ANALYSIS_VERSION` değişmedi.
- **Sadece inaccuracy ve daha kötü hamleler** etiketlenir (iki taraf için de).
- **Kurallar:** materyal P=1, N=B=3, R=5, Q=9; varyantın ilk 4 yarım hamlesine bakılır, çift sayıda yarım
  hamlede ölçülür (geri alma sayılsın; tek yarım hamlelik varyantta 1). Eşik ±2 (`MATERIAL_SWING`), yani
  piyon kaybı asılı taş sayılmaz.
  - asılı taş: hamleden sonraki pozisyonun varyantında hamleyi yapan ≥ 2 kaybediyor.
  - bedava taş: en iyi hamle bir alış, oynanan hamle farklı ve en iyi varyant ≥ 2 kazandırıyor.
  - mat kaçtı: önce zorlayıcı mat vardı, sonra yok. Mata düşme: sonra rakibin zorlayıcı matı var (önceden
    zaten mat yemiyorken).
  - kazanılmış oyun: win% ≥ 80 → ≤ 50. Zaman baskısı: hamleden sonraki saat < başlangıç süresinin %10'u;
    daily oyunlarda yok.
- **Gerçek motor testi:** `engine.test.ts` fixture oyununda 7… Qg5'i (vezir Bxg5 ile gidiyor) asılı taş buluyor.
- **Nerede görünür:** oyun sayfası hamle kutusu (etiket + açıklama); bulmaca bağlamında **cevaptan sonra**
  (önce gösterilirse ipucu olur); bulmaca motif filtresi (sadece mevcut motifler, sayılarıyla); panelde
  "Motife göre hatalar". **Odak konusu artık motif:** son 7 günün en sık motifi (eşitlikte öncelikli olan),
  motif yoksa evre. Bulmaca adresindeki `focus` bir motif ya da evre olabilir.
- **İlk sonuç (mswindler07, blitz, son 30 gün):** hata + blunder'ların motifleri: asılı taş 44, kazanılmış oyun
  kaçtı 27, bedava taş alınmadı 16, zaman baskısı 8, mat kaçtı 4, mata düşme 2. Projenin varsayımı
  (en büyük sorun taş asmak) doğrulandı.
- **Sonra (v2):** çatal, şiş, açmaz tespiti.

### M6 – Açılış modülü (2026-11-21)
- **Ekran:** `#/u/:kullanıcı/openings` (oyun listesinde "Açılışlar"). Ortak filtre (tempo + tarih aralığı).
  Analiz gerektirmez; sadece oyunlar ve PGN'ler kullanılır (`db/openings.ts`).
- **Açılış ailesi (`core/openings/stats.ts`, `openingFamily`):** Chess.com'un ayrıntılı adı, ilk
  Opening/Defense/Defence/Game/Gambit/Attack/System kelimesine kadar kısaltılır ("Kings Pawn Opening Leonardis
  Variation …" → "Kings Pawn Opening"). Böyle bir kelime yoksa hamle numarasından önceki en fazla 3 kelime.
  Chess.com bazen aynı açılışa farklı ad veriyor ("Italian Game" / "Giuoco Piano Game"); birleştirilmedi.
  Açılış adı olan oyunlar renk + aileye göre gruplanır: oyun, G/B/M, puan (galibiyet 1, beraberlik ½).
- **Prensip kontrolleri (`core/openings/principles.ts`):** sadece standart başlangıç pozisyonu; kullanıcının
  ilk 10 hamlesi (`OPENING_MOVES`):
  - erken vezir: ilk 5 hamlede vezir oynandı.
  - rok yok / geç rok: 10. hamleye kadar rok yok; hiç rok yoksa "rok yok", sonra yapıldıysa "geç rok".
    Oyun 10 hamleden kısaysa bakılmaz.
  - aynı taşı tekrar: bütün hafif taşlar çıkmadan at/fil/kale/vezir alış yapmadan tekrar oynandı (sayılır).
  - kenar piyonu: a/h piyonunun alış olmayan hamleleri (sayılır).
  - gelişmemiş taşlar: 10. hamlede en az 2 at/fil hiç oynamamış ve hâlâ başlangıç karesinde.
  Her uyarı bir yarım hamle taşır; uyarı etiketleri oyunu o hamlede açar.
- **Replay hamlelerine** `piece`, `capture`, `castle` alanları eklendi (`core/games/replay.ts`).
- **Alıştırma:** "İlk 10 hamledeki hatalardan tekrar" ayrı bir ekran olmadı; açılış evresi seçili bulmacalara
  kısayol (`#/u/:kullanıcı/puzzles/opening`, açılış = ilk 12 hamle).
- **İlk sonuç (mswindler07, blitz + rapid, son 30 gün, 45 oyun):** aynı taşı tekrar %69, rok yok %27,
  kenar piyonu %24, geç rok %18, erken vezir %11, gelişmemiş taşlar %9. "Aynı taşı tekrar" saldırıdan kaçan
  taşı da sayıyor; fazla sık çıkarsa tehdit altındaki taşı hariç tutmayı düşün.

### M7 – Oyun sonu modülü (2026-11-21)
- **Ekranlar:** `#/u/:kullanıcı/endgames` (liste, oyun listesinde "Oyun sonu") ve
  `#/u/:kullanıcı/endgames/:ders` (oyna). Ders kimliği müfredat id'si ya da kendi oyunundan `gameId:ply`.
- **Müfredat (`core/endgames/curriculum.ts`):** vezirle mat (15 hamle), iki kaleyle mat (15), kaleyle mat (30),
  karşılık (kazan, 30), kare kuralı (siyah, beraberlik, 15), Lucena (kazan, 40), Philidor (siyah, beraberlik, 30).
  **Her FEN Stockfish ile doğrulandı** ve `engine.test.ts` bunu her test koşusunda tekrar kontrol eder
  (derinlik 16: mat/kazan → mat ya da ≥ +3, beraberlik → |değer| ≤ 1). Karşılık için ilk adaylar beraberlik
  çıktı; seçilen pozisyon "8/8/3k4/8/3K4/8/3P4/8 w": beyaz ancak d2-d3 tempo hamlesiyle kazanır.
- **Kendi oyunlarından (`core/endgames/fromGames.ts`):** kullanıcının oyun sonu evresindeki hamlesi win%'i
  ≥ 80'den ≤ 50'ye düşürdüyse, o hamleden önceki pozisyon "bunu kazan" çalışması olur (40 hamle). Ortak filtre
  (tempo + tarih aralığı) ve analiz gerekir.
- **Hedef kontrolü (`core/endgames/judge.ts`, saf):** mat → başarı (her hedefte), mat olmak → başarısız;
  kural beraberliği (pat, yetersiz materyal, üç tekrar, 50 hamle) sadece beraberlik hedefinde başarı. Motor
  skoru (kullanıcının açısından): mat/kazan hedefinde < +2 → "üstünlük kaçtı"; kazan hedefinde zorlayıcı mat
  ya da vezir terfisi + ≥ +5 → başarı; beraberlik hedefinde ≤ −5 ya da mat → kaybedildi. Hamle sınırı
  kullanıcının sırası geldiğinde kontrol edilir (beraberlikte sınıra ulaşmak başarı).
- **Motor:** paylaşılan worker, derinlik 12 (`ENGINE_DEPTH`). Kullanıcı hamlesinden sonraki pozisyon bir kez
  aranır: hem skor (hedef kontrolü) hem motorun cevabı buradan gelir. Terfi her zaman vezir.
- **İlerleme:** `settings.endgameProgress` (deneme sayısı, çözüldü mü, en az hamle). Dexie sürümü değişmedi.
- **Dinamik i18n anahtarları** (`endgame.lesson|desc|hint.<id>`, `endgame.result.*`) `i18n/index.test.ts`
  ile kontrol edilir; yeni ders eklerken üç metni de ekle.

### M8 – PWA ve mobil cilalama (2026-11-22)
- **Yeni bağımlılık:** `vite-plugin-pwa` 2 (dev; teknoloji tablosunda planlıydı). Manifest + Workbox ile
  service worker üretir. `npm audit` derleme aracındaki (workbox-build → minimatch) 4 orta seviye uyarı
  gösteriyor; sitede çalışan koda girmiyor, `--force` ile düzeltilmedi.
- **Service worker (`vite.config.ts`):** `registerType: 'autoUpdate'`; yeni sürüm arka planda iner ve
  sayfa bir sonraki yüklemede (ya da etkinleşince otomatik yenilemeyle) güncellenir. Önbelleğe alınanlar:
  uygulama kabuğu (js/css/html/ikonlar) ve **Stockfish** (`stockfish.js` + `.wasm`, ≈1.8 MB), böylece
  kurulu uygulama çevrimdışı analiz, bulmaca ve oyun sonu çalıştırır. Chess.com istekleri hep ağa gider.
  Hash yönlendirme olduğu için `navigateFallback: index.html` yeterli. Geliştirme sunucusunda SW yok.
- **SW'yi kaldırmak gerekirse:** `selfDestroying: true` yapıp yayınla; kullanıcıların tarayıcısındaki SW
  kendini siler. Önbellek sorunu şüphesinde ilk bakılacak yer burası.
- **Kod bölme:** oyun/bulmaca/oyun sonu/açılış/panel sayfaları `React.lazy` ile ayrı parçalar
  (`ui/lazyPage.ts`). Ana parça ~237 KB (500 KB uyarısı gitti). Yayından sonra eski sürümle açık kalan sekme
  silinmiş bir parçayı yükleyemezse sayfa **bir kez** yenilenir (`sessionStorage` bayrağı, döngü olmaz).
- **İkonlar:** `scripts/make-icons.ps1` (PowerShell + System.Drawing, bağımlılık yok, Windows): 192/512 PNG
  (yuvarlatılmış), maskable 512 (tam zemin, at güvenli dairede), `apple-touch-icon.png` 180. Görünüm
  favicon ile aynı (zümrüt zemin, beyaz ♞ — Segoe UI Symbol).
- **iOS:** `apple-mobile-web-app-capable`, durum çubuğu `black` (`black-translucent` içeriği çubuğun altına
  sokar, ek boşluk ayarı ister). Gövdeye `env(safe-area-inset-*)` boşlukları; düğme/bağlantılarda
  `touch-action: manipulation` (çift dokunma yakınlaştırma gecikmesi yok). Tahtalar zaten `touch-none`.
- **Doğrulama:** `npm run build` + `vite preview` (`.claude/launch.json` → "preview", port 4173): SW etkin,
  manifest okunuyor, Stockfish önbellekte; sunucu kapalıyken sayfa açıldı, bulmaca sayfası yüklendi ve oyun sonu
  dersinde motor hamle yaptı.
- **Telefonda denenmedi:** kurulum ve dokunmatik his kullanıcı tarafından denenecek.

### İyileştirmeler (2026-11-22)
- **Açılış, "aynı taşı tekrar":** saldırı altındaki taşın kaçması artık sayılmaz (hamleden önceki pozisyonda
  taşın karesi rakip tarafından saldırı altındaysa). Örnek test oyununda 6 → 2.
- **Açılış aileleri:** `FAMILY_ALIASES` ile "Giuoco Piano Game" → "Italian Game", "Kings Indian Defence" →
  "Kings Indian Defense". Yeni eşleşmeler buraya eklenir.
- **Motif v2, çatal (`core/analysis/tactics.ts`):** `forkTargets(fen, kare)` bir taşın saldırdığı, alınmaya
  değer rakip taşları verir: şah, saldırandan değerli taş ya da korunmasız en az hafif taş (piyon sayılmaz).
  İki ve daha fazlası çataldır. Yeni motifler (`MOTIFS` sırasıyla):
  - `allowed-fork` ("Çatala düşme"): asılı taş durumunda rakibin en iyi cevabının ilk hamlesi bir çatal.
  - `missed-fork` ("Çatal kaçtı"): en iyi hamle bir çataldı, varyant ≥ 2 kazandırıyor ve oynanmadı.
  Saklanmaz, analizden hesaplanır (eski analizler de etiketlenir). İlk sonuç (blitz + rapid, son 30 gün):
  çatala düşme 6, çatal kaçtı 2.
- **Motif v2, açmaz ve şiş (`lineTactics`):** fil/kale/vezirin her çizgisinde ilk rakip taş "ön", arkasındaki
  (arada boşluk olan) ikinci rakip taş "arka". Açmaz: ön ≥ hafif taş ve arka daha değerli (çoğu zaman şah).
  Şiş: ön şah ya da arkadan değerli, arka ≥ hafif taş. Yeni motifler: `allowed-pin` ("Açmaza düşme"),
  `missed-pin` ("Açmaz kaçtı"), `allowed-skewer` ("Şişe düşme"), `missed-skewer` ("Şiş kaçtı"); kurallar
  çatalla aynı (asılı taş durumunda rakibin ilk cevabı / taş kazandıran en iyi hamle). `motifsForMove` sonucu
  artık `MOTIFS` sırasına göre sıralanır. İlk sonuç: açmaza düşme 2, açmaz kaçtı 2, şiş kaçtı 1.

### İngilizce arayüz (2026-11-22)
- **Sözlük:** `src/i18n/en.ts`, tipi `Record<MessageKey, string>`: Türkçede olan her anahtar İngilizcede de
  olmak zorunda (eksik/fazla anahtar tip hatası). `i18n/index.test.ts` iki dilde `{yer tutucuların}` aynı
  olduğunu ve boş metin olmadığını kontrol eder. **Yeni metin eklerken ikisine de ekle.**
- **Varsayılan Türkçe;** seçim cihaz başına `localStorage` (`chess-coach:language`). `t()` senkron kaldı,
  dil değişince sayfa yeniden yüklenir (bağlam/abonelik gerekmedi). Düğme (`ui/LanguageSwitch.tsx`) üst menüde
  ve ana sayfada; diğer dilin adını gösterir. `<html lang>` açılışta ayarlanır. Manifest Türkçe kaldı.
- **Biçimler dile göre:** `locale()` (`tr-TR` / `en-GB`), `formatPercent` ("%45" / "45%"), `formatNumber`.
  Kodda `'tr-TR'` ya da elle `%` yazma; bunları kullan.
- **Bilinen:** İngilizcede çoğul eki yok ("1 games" gibi). Gerekirse `Intl.PluralRules` ile `t`'ye çoğul desteği ekle.

### R1 – Oyun inceleme ekranı (2026-11-22)
- **İsabet (`core/analysis/accuracy.ts`):** Lichess formülü. Hamle isabeti
  `103.17·e^(−0.0435·düşüş) − 3.17 + 1` (0–100; düşüş = hamleyi yapanın win% kaybı). Oyun isabeti: oynaklıkla
  (pencere = hamle sayısı/10, 2–8; std 0.5–12) ağırlıklı ortalama ile harmonik ortalamanın ortalaması.
  Saklanmaz, analizden hesaplanır. `whiteWinPercents` grafiğin de kaynağı.
- **Kritik anlar (`core/analysis/review.ts`):** kullanıcının en çok kaybettiren 3 hatası (inaccuracy ve üstü),
  oyun sırasıyla.
- **Oyun sayfası:** tahtanın altında beyaz açısından kazanma şansı grafiği (`ui/EvalGraph.tsx`; hatalar hamle
  listesiyle aynı renkte noktalar; dokun/sürükle → hamleye git). Tahtada o pozisyonda motorun en iyi hamlesi
  yeşil okla (onay kutusuyla kapatılabilir) ve metin olarak "Bu pozisyonda en iyisi". Oyuncu satırlarında isabet.
  "Kritik anlar" kutusu: her biri hamleye gider, win% değişimi ve ana motif.
- **Liste ve panel:** `listAnalysisSummaries` artık `{ counts, accuracy }` döner; oyun satırında "İsabet 81".
  Panelde "Ortalama isabet" kutusu ve dönem başına isabet grafiği (`TrendPoint.accuracy`).
- **İlk sonuç (blitz + rapid, son 30 gün):** ortalama isabet 66.6.

### R2 – "Asılı taşı bul" antrenörü + tehdit görünümü (2026-11-22)
- **Statik takas (`core/analysis/hanging.ts`, `staticExchange`):** bir karede saldıranın kazandığı materyal;
  her iki taraf en ucuz taşla alır, istediği an durabilir (`best(i) = max(0, kazanç[i] − best(i+1))`).
  Alışlar **gerçek yasal hamlelerle** yapılır (sıra saldırana çevrilir, geçerken alma silinir), böylece açmaz ve
  arka arkaya dizilmiş taşlar doğru sayılır. `hangingPieces(fen, renk)`: SEE > 0 olan, en az hafif taş
  değerindeki taşlar (piyon ve şah hariç, `MIN_HANGING_VALUE = 3`).
- **Alıştırmalar (`core/training/hangingDrills.ts`):** kaynak, analizdeki gerçek anlar:
  - `own`: kullanıcının `hanging-piece` etiketli hamlesinden **sonraki** pozisyon, cevap = kendi asılı taşları.
  - `free`: `missed-free-piece` etiketli hamleden **önceki** pozisyon, cevap = rakibin asılı taşları.
  Sadece statik olarak gerçekten asılı taş olan anlar alınır (derin taktikler bulmacalara kalır).
  Doğru = bütün cevap karelerine dokunmak ve fazlasına dokunmamak (`checkSquares`).
- **Tekrar:** bulmacalarla aynı Leitner kutuları ve aynı `puzzleProgress` tablosu; kimlik
  `hang:own|free:gameId:ply`. `planPuzzles` artık genel (`Schedulable`: id, endTime, ply).
- **Ekran `#/u/:kullanıcı/hanging`:** oyun listesinde "Asılı taş" düğmesi; panelde odak konusu asılı taş ya da
  bedava taş ise ek kısayol. Seçim sarı halka; sonuçta yeşil = bulunan, kırmızı = kaçırılan, turuncu = yanlış.
- **Tehdit görünümü:** oyun sayfasında onay kutusu; iki tarafın asılı taşlarını kırmızı halkayla gösterir.
- **İlk sonuç (blitz + rapid, son 30 gün):** 63 alıştırma.

### R3 – Otomatik analiz (2026-11-22)
- **Ayar:** `settings.autoAnalyze` (varsayılan **açık**), analiz kutusunda onay kutusu. Kapatınca sadece
  "Analizi başlat" ile çalışır.
- **Ne zaman başlar:** (1) oyun listesinde senkronizasyon bittiğinde (hata/çevrimdışı olsa da, kayıtlı oyunlar
  için), (2) tempo ya da tarih aralığı değişince (filtreye yeni giren oyunlar), (3) **uygulama açılınca**
  (`ui/background.ts`, `startBackgroundWork`): ekrandaki kullanıcı ya da son kullanıcı için arka planda
  senkronizasyon + analiz, hangi sayfadan açılırsa açılsın. Uygulama başına bir kez.
- **Duraklat'a saygı:** `analysisRunner.autoStart` kullanıcı bu oturumda duraklattıysa ya da başka kullanıcının
  analizi sürüyorsa hiçbir şey yapmaz; elle başlatınca bayrak kalkar. Sayfa yenilenince sıfırlanır.
- **Motor gereksiz başlamaz:** çalıştırıcı önce kuyruğu planlar, analiz edilecek oyun varsa Stockfish'i başlatır.
  `RunnerState.remaining` kalan oyun sayısı (sürmekte olan dahil).
- **Gösterge:** üst menüde "Analiz: N oyun" (yeşil nabız), o kullanıcının oyun listesine götürür.
- **Telefonda:** arka plan analizi pil ve işlemci kullanır; gerekirse ayardan kapatılabilir.

### R4 – Günlük antrenman planı (2026-11-22)
- **Etkinlik kaydı:** `settings.activityLog` = `{ "YYYY-MM-DD": sayı }`, **yerel** takvim günü
  (`core/training/daily.ts`, `dayKey`). Biten her bulmaca, asılı taş alıştırması ve oyun sonu denemesi +1
  (`db/daily.ts`, `recordActivity`). 400 günden eski kayıtlar atılır.
- **Seri:** bugüne kadar ardışık aktif günler; bugün henüz bir şey yapılmadıysa dünden geriye sayılır (seri gün
  bitene kadar yaşar). En uzun seri de tutulur. Günlük hedef `DAILY_GOAL = 10`.
- **Plan (`buildDailyPlan`):** sırayla en fazla 5 bulmaca (önce vadesi gelenler), en fazla 3 asılı taş
  alıştırması, çözülmemiş ilk müfredat dersi, son analiz edilmiş oyunun ilk kritik anı. Yapılacak bir şey yoksa
  o madde çıkmaz. Yükleyici her oyunu bir kez tekrar oynatıp hem bulmacaları hem alıştırmaları üretir.
- **Kart:** oyun listesinde başlığın altında "Bugünün antrenmanı"; ekrandaki filtreyi kullanır (filtre değişince
  yenilenir), arka plan analizi bitince de yenilenir.

### R5 – Yedekle / geri yükle (2026-11-22)
- **Biçim (`core/backup/backup.ts`):** `{ format: 'chess-coach-backup', version: 1, exportedAt, usernames,
  analyses, puzzleProgress, endgameProgress, activityLog }`. Oyunlar ve cihaz tercihleri (filtre, derinlik, dil,
  otomatik analiz) **girmez**; oyunlar diğer cihazda aynı kullanıcı adı açılınca yeniden çekilir, analizler
  Chess.com oyun kimliğiyle eşleşir. Biçim değişirse `BACKUP_VERSION`'ı artır ve `readBackup`'a göç ekle.
- **Doğrulama:** `readBackup(text)` JSON'u ve her kaydın şeklini kontrol eder (analizde
  pozisyon sayısı = hamle + 1); geçmeyen dosya hiç yazılmaz.
- **Birleştirme (`db/backup.ts`, tek işlem):** analiz `analyzedAt`'e, bulmaca ilerlemesi `lastAttemptAt`'e
  göre yeni olan kalır; oyun sonu ilerlemesi ders ders (deneme en çok, çözüldü veya, en az hamle); etkinlik gün
  gün büyük sayı (aynı alıştırma iki kez sayılmaz). Bu cihazdan hiçbir şey silinmez.
- **Ekran:** oyun listesinin en altında katlanır "Yedekle ve taşı" kutusu; indir (`chess-coach-backup-
  YYYY-MM-DD.json`, Blob + `download`) ve yükle (dosya seçici). Yükleme sonrası sayfa yenilenir.
- **Boyut:** 62 analiz ≈ 1 MB.
- **Telefonda denenmedi:** iOS'ta kurulu uygulamada indirme paylaşım menüsü açabilir.

### R6 – Lichess desteği (2026-11-21)
- **Hesap anahtarı (`core/api/source.ts`):** Chess.com adı olduğu gibi (`hikaru`), Lichess önekli
  (`lichess:thibault`). Chess.com adlarında `:` olamaz, çakışma yok; mevcut Chess.com verileri ve adresleri
  değişmedi, Dexie sürümü artmadı. Adres `#/u/lichess%3Athibault`. Lichess oyun kimliği `li-<id>` (Chess.com
  uuid'leri onaltılık, `li-` ile başlamaz). `sourceOf`, `accountName`, `accountKey`, `gameSource` yardımcıları;
  ekranda `accountLabel` → "thibault (Lichess)". Lichess adı: 2–30 karakter, harf/rakamla başlar.
- **Senkronizasyon (`core/api/lichess.ts`, `syncLichess`):** tek akış (NDJSON) isteği
  `/api/games/user/{u}?pgnInJson&clocks&opening&sort=dateDesc`. İlk seferde en yeni
  `LICHESS_FIRST_SYNC_MAX = 2000` oyun, sonra en yeni kayıtlı oyunun `endTime`'ından sonrası (`since`).
  Oyunlar geldikçe 100'lük paketlerle kaydedilir; ilerleme "N oyun alındı" (toplam bilinmiyor, `total: 0`).
  Son kontrol zamanı `archives` tablosunda `lichess:games` satırı. Hatalar Chess.com'la aynı türler
  (`ChessComError`: not-found / rate-limited / network / http), arayüz ikisini aynı işler.
- **Dönüştürme (`normalizeLichessGame`):** sadece `standard` varyant ve gerçekten oynanmış oyunlar
  (created/started/aborted/noStart atlanır). Tempo: ultraBullet+bullet → bullet, classical → rapid,
  correspondence → daily. Durumlar Chess.com kodlarına çevrilir (mate → checkmated, resign → resigned,
  outoftime → timeout, timeout (rakip ayrıldı) → abandoned, draw → agreed…). Açılış adı Lichess'in
  `opening.name`'i, bağlantı `lichess.org/opening/<eco>`. PGN'deki `[%clk]` biçimi Chess.com'la aynı.
- **Açılış ailesi:** Lichess adları "Aile: Varyant" biçiminde; `openingFamily` iki noktadan öncesini alır.
- **Canlı deneme (2026-11-21):** `thibault` hesabı tarayıcıda: 1985 oyun çekildi, otomatik analiz başladı,
  oyun sayfası (saatler, isabet, grafik, "Lichess'te aç"), açılışlar ve olmayan kullanıcı hatası doğru.
  Gerçek API'ye karşı ayrıca bir kerelik test: 231 oyunun hepsi PGN'den tekrar oynatılabildi.
- **Bilinen:** Aynı kişi iki sitede ayrı hesap sayılır (veriler birleştirilmez). Yedek dosyası `usernames`
  alanında önekli anahtarları taşır; biçim değişmedi (`BACKUP_VERSION` 1).

### R7 – Küçük ama kalıcı iyileştirmeler (2026-11-21)
- **i18n çoğul desteği (`src/i18n/index.ts`):** `Intl.PluralRules` tabanlı `{ad|tekil|çoğul}` sözdizimi
  eklendi (bağımlılık yok; `#` işareti sayının yerine geçer: `{count|# game|# games}`, ya da sadece kelime
  için `{total|month|months}`). `en.ts`'teki tüm sayılı metinler güncellendi; `tr.ts` sade kaldı (Türkçede
  sayıdan sonra çoğul eki yok). `i18n/index.test.ts` iki dilde aynı parametre setini, bozuk biçim olmadığını
  ve İngilizce tekil/çoğul çıktılarını doğrular.
- **Playwright duman testi atlandı:** Playwright yüzlerce MB tarayıcı indiriyor, CI süresini ve bağımlılık
  yükünü ciddi biçimde artırıyor. Projede zaten 267 Vitest testi (gerçek Stockfish ve fixture PGN/NDJSON
  dahil) var; büyük değişikliklerde canlı tarayıcı denemesi yeterli görüldü. İleride çok sayıda ekran
  regresyonu olursa tekrar değerlendirilir.

### Arayüz yenileme (2026-11-21)
- **Sabit gezinme (`src/ui/Nav.tsx`):** Kullanıcı seçiliyken sticky üst çubuk (logo, `AnalysisBadge`,
  `SoundToggle`, kullanıcı değiştir, dil) + masaüstünde 6 ikonlu sekme (Oyunlar, Bulmaca, Asılı taş,
  Açılışlar, Oyun sonu, Panel), mobilde (`sm:hidden`) 6'lı sabit alt gezinme çubuğu (`safe-area-inset-bottom`
  destekli). Oyunlar sayfası başlığındaki 5 düğme kaldırıldı.
- **Oyunlar sayfası ve Günlük Kart:** Tempo/tarih filtreleri ve kompakt analiz şeridi tek araç kartında
  toplandı; Derinlik, "otomatik analiz" ve açıklama katlanır "Ayarlar" (`<details>`) içine alındı.
  `DailyCard` gradyan vurgulu, seri rozetli ve ikonlu 2 sütunlu aksiyon kartlarıyla güncellendi.
- **Dikey Eval Bar (`core/analysis/evalBar.ts` + `ui/EvalBar.tsx`):** Oyun inceleme ekranında analiz varsa
  tahtanın solunda görünür; mat dışı skorlar %5–%95 bandına sıkıştırılır, tahta yönüne göre döner.
- **Ses efektleri (`src/ui/sound.ts`):** Sıfır bağımlılık, Web Audio API ile hamle/alış/şah/doğru/yanlış
  sesleri; tercih `localStorage` (`chess-coach:sound`), üst çubuktaki düğmeyle kapatılabilir.
- **Ana sayfa (`ui/pages/HomePage.tsx`):** Hero kartı, segment kontrol tarzı site seçici ve 6 renkli
  özellik kartıyla yenilendi.

### Gerçek Antrenör Modu + Etkileşimli Açılış Rehberi (2026-11-21)
- **İnsan dili hamle anlatımı (`core/analysis/explainMove.ts` + `ui/moveText.ts`):** Şifreli SAN notasyonları
  (`19... Rxa2`, `O-O`, `Bxd5`) yerine doğal Türkçe/İngilizce anlatım (parantez içinde kısa kodu korunur:
  "Kalenle a2’deki piyonu aldın (Rxa2)", "kısa rok yapmak (O-O)"). Türkçe kare ve iyelik ekleri testlidir.
- **Koç açıklama motoru (`core/analysis/coachExplain.ts` + `cheapestCapturer`):** Her hata anında 3 net
  öğretici çıktı üretir: (1) En iyi hamle neden iyi (bedava alış, çatal/açmaz/şiş, tehdit altındaki taşı
  kurtarma, rok, mat), (2) Oyundaki hamle neden kötü (korumasız kalan taş + en ucuz rakip alıcı, rakibin
  ceza hamlesi ve adım adım ceza varyantı), (3) Bir dahaki sefere nasıl düşünmelisin (motife özel zihinsel
  kontrol listesi).
- **Bulmacalar (`ui/pages/PuzzlePage.tsx`):** Çözmeden önce 2 kademeli **İpucu** (1. tık düşünme rehberi,
  2. tık oynanacak taşın karesini mavi halkayla vurgulama). Çözümden sonra tahtada **En iyi hamle / Oyunda
  oynadığın** geçişi ve rakibin ceza varyantını ◀/▶ ile tahtada adım adım izleme.
- **Asılı Taş (`ui/pages/HangingPage.tsx`):** Belirgin "Sen: Beyaz/Siyah" ve sıra rozeti; oynanan hamle
  sarı karelerle işaretli; kontrol sonrası her asılı taşa en ucuz alıcıdan **kırmızı saldırı oku** + Türkçe
  açıklama + "Öneriyi tahtada gör" geçişi.
- **Oyun İnceleme (`ui/pages/GamePage.tsx`):** Hatalı hamlelerde aynı Türkçe koç açıklaması ve düşünme
  ipucu görünür.
- **Etkileşimli Açılış Rehberi (`core/openings/guides.ts`, `ui/OpeningTrainer.tsx`):** 5 temel açılış
  (İtalyan Açılışı, Londra Sistemi, Klasik 1…e5, Caro-Kann, Kabul Edilmemiş Vezir Gambiti), toplam 11
  varyasyon. Kısa tanıtım (Temel fikir, Avantajları, Dikkat edilecekler) + iki mod: **Rehberli öğren**
  (yeşil ok + hamle açıklaması + otomatik rakip cevabı) ve **Kendin dene (pratik)** (oksuz, ipuçlu).
  İlerleme `settings.openingProgress` içinde saklanır (Dexie sürümü artmadı), tamamlanan varyasyon günlük
  seriye +1 ekler. Tüm varyasyon hamleleri `guides.test.ts` içinde `chess.js` ile doğrulanır.

### Sanat yönü ve göz yormayan temalar (2026-11-21)
- **Tipografi (`index.html`, `src/index.css`):** Başlıklarda **Fraunces** (editorial serif), gövdede
  **Plus Jakarta Sans**, hamle/saatlerde **JetBrains Mono** (çevrimdışı fallback'li).
- **3 göz yormayan tema (`src/ui/theme.ts`, `src/ui/ThemeSwitch.tsx`):**
  - `walnut` (**Ceviz Kulüp**, varsayılan): sıcak espresso zemin, ceviz kartlar, fildişi metin, mat
    pirinç altın vurgu, sıcak ahşap tahta (`#9d7250` / `#decab0`).
  - `forest` (**Orman Turnuva**): koyu çam zemin, adaçayı yüzeyler, yumuşak yaprak yeşili vurgu,
    turnuva yeşil tahta (`#658058` / `#d3dcc9`).
  - `obsidian` (**Füme Bakır**): sıcak bazalt/grafit zemin, mat bakır vurgu, arduvaz tahta
    (`#626f7d` / `#cbd2d9`).
  Seçim `localStorage` (`chess-coach:theme`) ile saklanır, `<html data-theme>` ve `useBoardColors()` ile
  hem tüm sayfalar hem tüm satranç tahtaları anlık olarak güncellenir.
- **Doku ve çerçeve:** Hafif ortam ışığı + mikro kâğıt/ahşap kum dokusu (`body::after`), tüm tahtalarda
  `.club-board-frame`, ana sayfada asimetrik 2 sütunlu editöryel vitrin (sağda canlı İtalyan Açılışı
  tahtası, altta 01–06 numaralı çizgili dizin).

### Kokpit Yeniden Tasarımı ("Bugünkü Odak" + Sol Kenar Çubuğu + Isı Haritası, 2026-11-22)
- **Tam ekran sol kenar çubuğu (`src/ui/Nav.tsx`):** Masaüstünde (`lg:flex`) 256px sabit sol menü:
  marka, 5 çift renkli dairesel tema seçici (`KARBON`, `CEVİZ`, `ORMAN`, `KEHRİBAR`, `FÜME`), canlı
  hesap/motor widget'ı (Başlat/Duraklat + Kullanıcı değiştir), aktif öğesi açık pill olan dikey menü
  ve canlı bildirim rozetleri (bekleyen bulmaca, asılı taş, açılış ilerlemesi). Mobilde kompakt üst
  bar + 6'lı alt çubuk.
- **Yeni ilk ekran (`#/u/:kullanici` → `OverviewPage.tsx`, oyun listesi `#/u/:kullanici/games`):**
  - Üst 2'li Bento: Sol tarafta dev rakamlı "Bugünkü Antrenman" + "Koçun Sıradaki Önerisi" aksiyon
    kartı; sağ tarafta dolu zeytin/orman yeşili **Günlük Hedef** kartı + büyük **SVG dairesel ilerleme
    halkası (`GoalRing`)** ve zincir özeti.
  - Orta 3'lü renkli üst şeritli KPI kartları (Mavi: Ortalama İsabet, Yeşil: Hedef Tutan Gün, Turuncu
    dolgulu tıklanabilir: Bekleyen Bulmaca).
  - **"Zinciri Kırma" Aktivite Isı Haritası (`core/training/heatmap.ts`):** `activityLog`'dan son 16
    haftanın Pazartesi hizalı renkli kareli ısı haritası + seviye rozeti (`Başlangıç` / `Düzenli` /
    `Seri Ustası`).
  - Alt 2'li Bento: "Hatalar Nereden Geldi?" (tıklanabilir motif barları) ve "Son Oyunlar".
- **Kareli çalışma defteri zemini (`src/index.css`):** 36×36px çok hafif çizgili ızgara dokusu;
  varsayılan tema `carbon` (Karbon).

### Ölçek, renkli bölümler ve öğreticilik v2 (2026-11-22)
- **Renkli bölümler & geniş ölçek (`src/ui/Nav.tsx`, `src/ui/App.tsx`):** Çalışma alanı `max-w-[1440px]`,
  sol menü `w-72` ve daha büyük tipografiyle ferahlatıldı. Her sekmenin kendi imza rengi var (Özet:
  Amber, Oyunlar: Mavi, Bulmaca: Turuncu, Asılı taş: Gül Kırmızısı, Açılışlar: Yeşil, Oyun sonu: Mor,
  İstatistikler: Turkuaz); aktif sekme o renkle vurgulanır ve sayfanın üstünde o rengin hafif atmosfer
  parıltısı görünür.
- **Görsel hamle rozeti (`ui/moveText.ts`, `formatMoveBadge`) & somut sebepler (`coachExplain.ts`):**
  `Doğru! Re8` yerine **`♜ Kale → e8`** gibi taş simgeli görsel başlık + açık hat (`active-rook`),
  gelişim (`develops`) ve şah (`gives-check`) sebepleri.
- **Açılış öğreticiliği (`guides.ts`, `OpeningTrainer.tsx`, `OpeningsPage.tsx`):** Yaygın yanlış
  hamlelere özel açıklamalar (`wrongMoves`, ör. İtalyan `Ng5`'te `Bxd5` vs `exd5`) + otomatik taş asma
  kontrolü + her açılışta "Rakip farklı oynarsa?" kural kutusu. "Oyunlarımdaki açılışlar" sekmesinde
  en üste Koçun Açılış Özeti, her prensip altında sade açıklama ve rehberi olan açılışlara "📖 Çalış →"
  kısayolu eklendi.
- **Canlı Oyun Sonu Koçu (`EndgamesPage.tsx`):** Tahta yanına canlı `EvalBar`, her hamle sonrası anlık
  durum geri bildirimi (yeşil/sarı), Stockfish'ten "💡 İpucu al" (tahtada yeşil ok + görsel hamle
  rozeti) ve kafa karıştıran `Oyunda gör (Rxf7+)` yerine net "📜 Eski oyunda bu ana git" düğmesi.

### Kişisel Teşhis Raporu & Canlı "Ya Farklı Oynanırsa?" Tahta Simülatörü — v2.2 (2026-11-22)
- **Kişisel Teşhis (`src/core/stats/diagnosis.ts`, `src/ui/DiagnosisCard.tsx`):** Analiz edilmiş
  oyunlardan 3 somut teşhis üretir ve Özet + İstatistikler sayfalarında gösterir:
  1. **En Çok Asılan Taşlar:** Hata/blunder hamlelerinden sonra yeni asılı kalan taşlar tür bazında
     (`q/r/b/n`) sayılır, en büyük kan kaybı vurgulanır ve Asılı Taş antrenörüne yönlendirilir.
  2. **Kırılma Hamle Haritası:** Hataların `1–5`, `6–10`, `11–20`, `21+` hamle aralıklarındaki dağılımı.
  3. **Seni Şaşırtan Açılış Cevapları:** Beyazla `1.e4` sonrası rakibin `e5/d5/c5/e6/c6` cevaplarında
     ve Siyahla erken vezir (`2.Qh5/Qf3`) saldırılarında galibiyet oranı + maç başı blunder sayısı ve
     doğrudan ilgili açılış varyasyonuna giden `#/u/:user/openings/:guide/:line` kısayolu.
- **Canlı "Ya Farklı Oynanırsa?" Tahta Simülatörü (`guides.ts`, `OpeningTrainer.tsx`):** Her açılış
  adımına `whatIfs` senaryoları (`punish`, `danger`, `exchange`, `deviation`) ve `anchor: 'beforeStep' |
  'beforePrev'` desteği eklendi. Kullanıcı tıklayınca tahta canlı animasyon + ◀/▶ adımlayıcıyla
  alternatif hamlenin veya rakip sapmasının sonucunu tahtada birebir oynatır. Yanlış hamle denendiğinde
  eşleşen senaryo varsa "Neden kötü olduğunu tahtada izle ▶" düğmesi çıkar.
- **İki yeni açılış rehberi:** `e4-responses` (1.e4 Karar Haritası: İskandinav `1…d5`, Sicilya `1…c5`,
  Fransız `1…e6`, Caro-Kann `1…c6`) ve `anti-traps` (Erken Vezir `2.Qh5` / Çoban Matı ve `4.Ng5`
  Kızarmış Ciğer savunması). Tüm 20+ `whatIf` dalı `guides.test.ts` ile yasal hamle kontrolünden geçer.
- **v2.2 & Tek Tıkla PWA Önbellek Temizleme (`Nav.tsx`):** Sol üst sürüm `v2.2` yapıldı; yanına
  Service Worker'ı sıfırlayıp önbelleği temizleyerek sayfayı yenileyen "↻ Güncelle" düğmesi eklendi.

### Rakipler & Sparring v2.3 (2026-12-04)
- **Terim:** Arayüzde "asılı taş" yerine **"boşa koyma / boşa koyulan taşlar"** kullanılır (tr.ts, moveText.ts, guides.ts).
- **Rakipler sekmesi (`#/u/:user/rivals[/:rakip]`, `ui/pages/RivalsPage.tsx`):** sık oynanan rakipler
  (`core/rivals/headToHead.ts`: kafa kafaya skor, renk bazlı oran, rakibe özel teşhis ve kritik anlar),
  herhangi bir kullanıcı adı için Scout (`core/rivals/scout.ts`: oyun tarzı DNA'sı, açılış alışkanlıkları,
  16 yarım hamlelik gerçek açılış ağacı, zayıf yönler, `buildBattlePlan` maç planı). Veri
  `core/api/scoutFetch.ts` ile (Chess.com son 2 ay / Lichess 60 oyun) çekilir; olmazsa eldeki maçlar ters çevrilir.
- **Bulmacalarda rakip filtresi:** `Puzzle.opponent`, `PuzzleFilter.opponent`, rota `puzzles/vs:<rakip>`.
- **Sparring (`core/rivals/sparring.ts`, `ui/SparringArena.tsx`):** `UciEngine.evaluateMultiPv` (MultiPV
  aynı kuyruk turunda açılıp 1'e geri alınır). İkiz Bot: önce rakibin açılış ağacı, sonra reytinge göre
  hata penceresi + tarz puanı. Zayıflık Avcısı: teşhisteki kâbus açılışı, çatal/açmaz/zayıf taş baskısı
  (hamleler motorun en iyisinden en çok 65cp geride). Antrenörlü mod hatada durdurur; gerçek maç modu
  sonda "alışkanlık röntgeni" verir.

### Arayüz İyileştirmeleri, Ortak Hamle Listesi & Antrenman/Maç Sparring Ayrımı — v2.4 (2026-12-04)
- **Ortak Etkileşimli Hamle Listesi (`src/ui/MoveHistory.tsx`):** Oyun İnceleme (`GamePage`),
  Sparring Arenası (`SparringArena`), Açılış Pratiği (`OpeningTrainer`) ve Oyun Sonu
  (`EndgamesPage`) tahtalarının tamamında tek standart hamle listesi kullanılır: büyük tıklanabilir
  kutular, kehribar hamle numaraları (`1.`, `2.`), Beyaz/Siyah net kontrastı, altta `⏮ ◀ ▶ ⏭`
  gezinme düğmeleri, klavye `←`/`→` desteği ve devam eden oyunlarda geçmişe bakarken `LiveReviewBanner`
  ("Canlı pozisyona dön →") uyarısı.
- **Açılış Pratiği Görsel İyileştirme (`OpeningTrainer.tsx`):** `Baştan başla` düğmesi alt aksiyon
  satırında `İpucu al` butonunun yanına belirgin düğme olarak taşındı; sağ panel metinleri
  büyütüldü; "Ya Farklı Oynanırsa?" senaryo kartlarına kategori renginde sol şerit + `▶ Tahtada İzle`
  rozeti eklendi.
- **Sparring Mod Ayrımı ve Hata Anında Öğrenme (`SparringArena.tsx`, `sparring.ts`):** Tek toggle
  yerine iki net mod (**Antrenman Modu** vs **Ciddi Maç**). Antrenman Modu'nda `Yeni Maç` yanında
  `↩ Hamleyi Geri Al` düğmesi vardır (oyuncunun ve botun son hamlesini geri alır). Her iki botta da
  (Klon & Zayıflık Avcısı) büyük hata/boşa koyma anında oyun durur; `SparringSlip.punishUci` ile
  rakibin cezalandırma hamlesi gösterilir ve 3 butonlu Koç Uyarı Kartı açılır (`↩ Geri Al ve Kendin
  Bul`, `💡 En İyi Hamleyi Göster` — tahtada yeşil okla önizleme, `▶ Yine de Devam Et`).

### Gelişim ve Antrenman Döngüsü — v2.5 (2026-12-05)
- **Sparring Maçlarını Kaydetme & Tam Analize Gönderme (`src/core/rivals/saveSparring.ts`, `src/db/games.ts`, `src/ui/SparringArena.tsx`, `src/ui/pages/GamePage.tsx`):**
  Bitirilen Klon ve Zayıflık Avcısı maçları `sparring-` ön ekli kimliklerle IndexedDB (`db.games`)
  tablosuna kaydedilir; özel başlangıç FEN'i varsa `[SetUp "1"]` / `[FEN "..."]` PGN etiketleriyle
  ve saat seçildiyse `{[%clk ...]}` yorumlarıyla saklanır. `planAnalysisQueue` ve `loadPuzzles`
  sparring maçlarını tarih/tempo filtresinden muaf tutar. Maç sonu karnesindeki `📊 Tam Analizde Aç`
  düğmesi maçı `GamePage`'de açar; analiz yoksa Stockfish tam analizi otomatik başlar.
- **Kritik Hatadan Senaryo Kurtarma (`GamePage.tsx`, `src/ui/router.ts`, `RivalsPage.tsx`, `SparringArena.tsx`):**
  `GamePage`'deki `KeyMoments` ve `MoveInsight` kartlarındaki `⚡ Bu Pozisyondan Botu Yen` düğmesi
  `?tab=sparring&fen=...&color=...` rota parametreleriyle `SparringArena`'yı hatanın hemen
  öncesindeki FEN pozisyonundan başlatır.
- **Sparring Saat / Tempo & Zaman Sıkışması Analizi (`src/core/rivals/sparring.ts`, `SparringArena.tsx`):**
  Üst çubuğa **Süresiz / 5+0 / 3+2** saat seçici eklendi. Süre dolunca maç sonuçlanır ve
  `< 45 sn` (`TIME_TROUBLE_SECONDS = 45`) altında yapılan hatalar maç sonu karnesinde ayrı sayılır.
- **Günlük İlerleme, Leitner Aralıklı Tekrar & Arkadaş Reyting/Bulmaca Kıyaslama (`src/core/training/daily.ts`, `src/db/daily.ts`, `src/core/training/leitner.ts`, `src/core/api/chesscom.ts`, `OverviewPage.tsx`, `PuzzlePage.tsx`, `RivalsPage.tsx`):**
  - `OverviewPage` günlük hedefi kategori bazlı (`puzzles`: 5, `openings`: 1, `sparring`: 1)
    olarak **Alıştırma İlerlemesi** kartında gösterir.
  - `PuzzlePage`, kullanıcının kendi maçlarından çıkan bulmacalarda Leitner kutu dağılımını
    (`Tekrar zamanı` / `1g` / `3g` / `7g+`) özetler ve her bulmacaya kutu rozeti basar.
  - `RivalsPage`, Chess.com `/stats` uç noktasından (`fetchPlayerStats`) kullanıcı ile rakibin Blitz,
    Rapid, Bulmaca (Tactics) reytingini ve Puzzle Rush rekorunu yan yana kıyaslar.

### Chess.com → Chess-Coach Tarayıcı Eklentisi & URL Köprüsü (2026-12-05)
- **Manifest V3 Eklentisi (`extension/`):** `manifest.json`, `shared.js`, `content.js`, `popup.html`,
  `popup.css`, `popup.js`, `icons/` (`scripts/make-extension-icons.ps1`) ve `extension/README.md`.
- **Fair Play %100 Güvenlik Mimarisi (`evaluateGamePageSafety`, `isFinishedCallbackPayload`):**
  - Eklenti içinde hiçbir satranç motoru, değerlendirme çubuğu veya hamle önerisi bulunmaz.
  - Ekranda aktif oyun kontrolü (`resign`, `abort`, `draw` butonları) görünürse `live-active` durumuna
    geçer; yüzen buton gizlenir, popup butonu kilitlenir ve veri çekimi reddedilir.
  - Yalnızca bitmiş (`Result: 1-0 | 0-1 | 1/2-1/2`, `isFinished === true`) standart satranç maçlarında
    sayfanın sağ altında `♞ Chess-Coach'ta Analiz Et` butonu ve popup aksiyonu etkinleşir.
- **Veri Aktarımı & Chess-Coach Köprüsü (`src/core/games/tcn.ts`, `src/core/games/importPgn.ts`, `src/db/importGame.ts`, `src/ui/pages/ImportPage.tsx`):**
  - Eklenti bitmiş maçtan `gameId`, `url`, `username` ve (mümkünse) `tcn` + `timestamps` + `headers`
    veya DOM PGN verisini `#/import?...` hash rotasına taşır; `#` parçası sunucuya gitmediği için
    GitHub Pages ve localhost'ta boyut/yönlendirme sorunu olmaz.
  - `ImportPage` (`#/import?...` veya `?gameId=...` deep link) IndexedDB'de maçı arar; yoksa TCN/PGN'den
    `chesscom-<id>` kaydını anında oluşturur (veya PGN gelmediyse Chess.com Public API son arşivlerinden
    sırayla çeker) ve `#/u/:user/game/:id?analyze=1` rotasına yönlendirir.
  - `GamePage` (`autoAnalyze`) + `planAnalysisQueue(..., forcePriority)` aktarılan maçı mevcut
    tempo/tarih filtresinden bağımsız olarak Stockfish kuyruğunun en önüne alıp hemen analiz eder.
  - `createSyncStore.saveMonth` (`src/db/games.ts`), daha sonra resmi arşiv senkronizasyonu çalıştığında
    `chesscom-<id>` geçici kaydını (ve varsa analizini) resmi `raw.uuid` kaydına birleştirir; çift kayıt oluşmaz.

### Bulmaca Kıyaslama, 2 Yeni Taktik Motifi, Yetenek Radarı & Paylaşım Kartı — v2.6 (2026-12-05)
- **Bulmaca Deneyimi Yükseltme (`src/core/training/puzzles.ts`, `src/engine/judge.ts`, `src/ui/pages/PuzzlePage.tsx`):**
  - **Oturum İçi Önceki / Sonraki Gezinme (`resolveCurrentPuzzle`, `stepHistoryPrev`, `stepHistoryNext`):**
    Çözülen veya atlanan bulmacalar oturum geçmişinde ve `sessionAnswers` haritasında tutulur;
    `← Önceki bulmaca` / `Sonraki →` düğmeleriyle önceki bulmacalara çözüm ve koç kartı korunarak dönülebilir.
  - **Devam Yolu & Motorla Kıyaslama (`comparePuzzleEval`, `JudgeOutcome`):** `judgeAttempt` artık
    kullanıcının alternatif hamlesi için `attemptScore` ve 6 yarım hamlelik `attemptPvUci` döner.
    Çözüm sonrası tahta altında `"Benim hamlem"` ve `"Motorun en iyisi"` sekmeleri puan farkını
    (`cp` + kazanma şansı farkı) gösterir ve devam yolunu oklarla tahtada `◀ ▶` adım adım oynatır.
  - **Taşma Düzeltmesi:** Üst başlık, motif seçici (`select`) ve soru kartındaki rozet/metinler
    `min-w-0`, `flex-wrap`, `break-words` ve `max-w-full` ile dar ekranlarda taşmadan sarılır.
- **Eksik 2 Taktik Motifi (`src/core/analysis/tactics.ts`, `motifs.ts`, `coachExplain.ts`, `moveText.ts`):**
  - `discoveredAttacks(fen, uci)`: Bir taşın çekilmesiyle arkasındaki dost fil/kale/vezirin rakip şaha
    (keşif şahı / `doubleCheck`: çifte şah) veya değerli/korumasız taşa hat açmasını tespit eder.
  - `overloadedPieces(fen, defenderColor)`: Tek bir taşın aynı anda en az 2 kritik görevi (saldırı
    altındaki taşlar ve `isMateGuardSquare` ile arka koridor mat koruması) tek başına üstlenmesini bulur.
  - `MOTIFS` sırasına `discovered-attack` ve `overloaded-piece` eklendi; bulmaca motif filtresi,
    panel dağılımları, koç açıklamaları ve `tr.ts` / `en.ts` çevirileriyle bütünleştirildi.
- **6'lı Yetenek Radarı & 14 Günlük Gelişim Kıyaslaması (`src/core/stats/skills.ts`, `src/db/dashboard.ts`, `src/ui/SkillRadarSection.tsx`, `OverviewPage.tsx`):**
  - `computeSkillRadar`: Açılış, Taktik, Oyun Sonu, Bitiricilik, Direnç ve Zaman Yönetimi
    eksenlerini 0–100 aralığında hesaplar ve temiz SVG altıgen radar grafiğiyle gösterir.
  - `compareFourteenDays`: Son 14 gün vs önceki 14 gün için isabet puanı, maç başı boşa koyulan taş
    ve kazanma oranı farklarını renkli delta rozetleriyle karşılaştırır.
- **Rekabet Paylaşım Kartı (`src/core/rivals/headToHead.ts`, `src/core/rivals/shareCard.ts`, `src/ui/rivalShare.ts`, `RivalsPage.tsx`):**
  - `analyzeHeadToHead` artık iki tarafın ortalama isabetini (`myAccuracy`, `rivalAccuracy`) hesaplar.
  - `RivalShareCard`: kafa kafaya skor, en sık yapılan hata ve isabet kıyaslamasını tek tıkla
    HTML5 Canvas 2D üzerinden PNG olarak indirir (`chess-coach-vs-<rakip>.png`) veya metin özeti olarak kopyalar.
- **Sürüm (`src/ui/Nav.tsx`):** Sol üst sürüm etiketi `v2.6` yapıldı.

### Maç İncelemede PV Önizleme, Kritik Hamle Animasyonu, Boşa Koyma Avcısı & Orta Oyun Mini Dersleri — v2.7 (2026-12-05)
- **Maç İncelemede "Devamını Gör" (`src/ui/pages/GamePage.tsx`):**
  - `MoveInsight` içindeki "Bu pozisyonda en iyisi" satırının yanına `▶ Devamını Gör` düğmesi eklendi.
  - Mevcut maç `ply` değerinden sapmadan (`pvPreview` yerel önizleme durumu) motorun 4–6 yarım
    hamlelik PV devam yolunu yeşil (kullanıcı) ve mavi (rakip) oklarla, `◀ ▶`, `▶ Otomatik Oynat`
    ve tıklanabilir hamle çipleriyle tahtada oynatır; üstte/altta `↩ Maça Dön` düğmesiyle tek
    tıkla maça döner (`Escape` / `←` / `→` destekli).
- **Kritik Hamleye Otomatik İlerle (`src/core/analysis/review.ts`, `src/ui/pages/GamePage.tsx`):**
  - `nextCriticalPly` ve `prevCriticalPly` saf yardımcıları eklendi (`review.test.ts` ile testli).
  - Tahta altı kontrollerin altına `⏮ Önceki Kritik` ve `⏭ Sonraki Kritik Hamle` düğmeleri
    eklendi; aradaki hamleleri ~270 ms aralıklarla sesli ve animasyonlu şekilde oynatıp kritik
    hamlede durur, herhangi bir tuşa veya gezinme düğmesine basıldığında anında kesilir.
- **Refleks Testi — "Boşa Koyma Avcısı" (`src/core/training/blunderHunter.ts`, `src/db/hanging.ts`, `src/ui/pages/HangingPage.tsx`):**
  - `generateReflexQuestions`, `buildReflexOptions`, `pickReflexDeck` ve `scoreReflexAnswer` saf
    fonksiyonları eklendi (`blunderHunter.test.ts` ile testli).
  - `HangingPage` üstüne `🎯 Tahtada Bul` / `⚡ Boşa Koyma Avcısı` sekmesi (ve `#/u/:user/hanging/reflex`
    rotası) eklendi. Kullanıcının kendi hata/blunder pozisyonlarından 2 aday hamleyi (güvenli
    hamle vs oyundaki hata) tahtada oklarla gösterip 10 saniye geri sayımla seçtirir; skor,
    seri (`streak`) ve kalıcı en iyi skor/seri (`settings.reflexBest:<user>`) tutar.
- **Orta Oyun "Tahtada Gör" Taktik Mini Dersleri (`src/core/openings/tacticLessons.ts`, `src/ui/OpeningTrainer.tsx`, `src/ui/pages/TacticsPage.tsx`, `src/ui/Nav.tsx`):**
  - `OpeningLine.startFen` ve genelleştirilmiş `OpeningTrainer` ile 4 etkileşimli orta oyun dersi
    eklendi: **Çatal Tuzağından Kaçış**, **Arka Koridor Matı**, **Açmazdaki Taşa Saldırı**,
    **Şah-Alış-Tehdit Kontrol Listesi** (her biri 2 senaryo + "Ya Farklı Oynanırsa?" dalları,
    `tacticLessons.test.ts` ile `chess.js` yasal hamle doğrulamalı).
  - `#/u/:user/tactics` rotası, sol menü `Orta Oyun` sekmesi ve `Bulmaca`/`Açılış` sayfalarından
    doğrudan erişim eklendi; ilerleme `settings.tacticProgress` içinde saklanır.
- **i18n & Sürüm (`src/i18n/tr.ts`, `src/i18n/en.ts`, `src/ui/Nav.tsx`):** Tüm yeni metinler
  Türkçe ve İngilizce sözlüklere eklendi; sol üst sürüm etiketi `v2.7` yapıldı.

### Analiz Deneyimi, Serbest Keşif ve Performans — v2.8 (2026-12-05)
- **Serbest Analiz Tahtası (What-If / Sandbox Keşif Modu — `src/core/analysis/explore.ts`, `src/engine/engine.ts`, `src/ui/pages/GamePage.tsx`):**
  - Maç incelerken tahta artık açık (`allowDragging`, `onPieceDrop`, tıklayarak yasal kare hedefleriyle oynama). Ana maç hamlesinden sapıldığında (veya PV önizlemesinden başka hamle yapıldığında) `ExploreBranch` varyant moduna geçer ve kullanıcı istediği kadar devam ettirebilir.
  - `UciEngine.evaluateMultiPv` artık `AbortSignal` destekler; sırada bekleyen eski istekleri atlar ve devam eden aramayı UCI `stop` ile kesip `MultiPV 1`'e temiz döner (`engine.test.ts` ile testli).
  - Varyant modunda arka plandaki Stockfish mevcut konumu debounced (~240 ms, `depth: 10`, `multiPv: 3`) olarak canlı değerlendirir; `EvalBar` anlık güncellenir, tahtada en iyi 2–3 aday hamle okları ve `ExplorePanel` içinde tıklanabilir aday devam yolları (PV) + `◀`/`▶`/`⟲ Başa Sar`/`↩ Maça Dön` kontrolleri görünür.
  - Motorun `▶ Devamını Gör` düğmesi belirgin ana aksiyon düğmesine dönüştürüldü ve `PvPreviewPanel` ekranın altında kesilmeden doğrudan analiz kartının hemen üstünde gösterilir.
- **Somut ve Derin Koç Açıklamaları (`src/core/analysis/coachExplain.ts`, `src/ui/moveText.ts`, `src/i18n/tr.ts`, `src/i18n/en.ts`):**
  - `inspectPvOutcome` 2–4 yarım hamlelik motor devam yolunu (`bestPv` ve `afterPlayedPv`) inceleyerek kaçan/düşen taşı, puan kaybını/kazancını, çatal/açmaz/şiş/keşif saldırısı hedef karelerini ve kaçmaya zorlanan taşları çıkarır.
  - Yeni somut `BestReason` türleri (`defends-piece`, `blocks-threat`, `captures-attacker`, `wins-material`, `attacks-piece`, `central-control`, devam yollu `position`) ile motor hamlesinin hangi taşı hangi kareden koruduğu veya hangi tehdit karesini savuşturduğu Türkçe ve İngilizce olarak net anlatılır.
  - `"Taşlarını güvende tutup konumunu güçlendiriyor"` ve her hatada tekrarlanan `"Her hamleden önce 3 şeye bak"` şablonları kaldırıldı/sadeleştirildi; `GamePage` içinde `💡` ipucu yalnızca somut desen (`tip !== 'general'`) olduğunda gösterilir.
- **Görsel Hiyerarşi & 1080p Ekran Sığdırma (`src/ui/pages/GamePage.tsx`, `src/ui/App.tsx`):**
  - `⚡ Bu Pozisyondan Botu Yen` düğmeleri parlak mor blok yerine küçük, sade kenarlıklı (ghost/outline) ikincil düğmelere küçültüldü.
  - Tahta maksimum genişliği `calc(100dvh - 236px)` ile sınırlandı ve kontrol/boşluk yüksekliği sıkılaştırılarak tahta + oyuncu barları + `⏮ ◀ ▶ ⏭` + Önceki/Sonraki Kritik düğmeleri 1080p dizüstü ekranına dikey taşma olmadan sığdırıldı.
- **Sıfır Gecikme / Hızlı Hamle Geçişi (`src/core/analysis/timeline.ts`, `src/core/analysis/hanging.ts`, `src/ui/EvalGraph.tsx`, `src/ui/MoveHistory.tsx`, `src/ui/pages/GamePage.tsx`):**
  - `hangingPieces` içine `chess.isAttacked` ön-filtresi eklendi ve `buildGameTimeline(replay)` ile tüm maçın FEN, son hamle, saatler ve boşa koyulan taşları oyun açılışında tek geçişte `useMemo` ile ön-hesaplanır.
  - `EvalGraph` (`React.memo` + geometrinin `useMemo` ile önbelleklenmesi), `MoveHistory` (`React.memo` + hücre bazlı `MoveCellButton` + `requestAnimationFrame` kaydırma), `MoveInsight` ve `KeyMoments` gereksiz yeniden çizimden korundu; `go` geri çağrımı ve klavye dinleyicisi `ref` üzerinden sabitlendi. Normal hamle gezinirken Stockfish veya IndexedDB tetiklenmez.
- **Sürüm (`src/ui/Nav.tsx`, `src/i18n/tr.ts`, `src/i18n/en.ts`):** Sol üst sürüm etiketi ve paylaşım kartı alt bilgisi `v2.8` yapıldı.

### Performans P1 – Türetilmiş veri önbelleği (2026-12-11)
- **Oyun başı türetilmiş veri önbelleği (`src/core/util/derivedCache.ts`, `src/db/derived.ts`):**
  - Anahtar: `game.id`. Oyun başı tembel (lazy) doldurulur: `replay` (`null` = bozuk PGN, tekrar denenmez), `principles` (`pgn + userColor`), ve `analysisKey = "${analyzedAt}:${version}:${depth}"` ile anahtarlanan analiz çıktıları (`motifs`, `puzzles`, `drills`, `ownEndgames`, `accuracy`).
  - `generatePuzzles` isteğe bağlı `precomputedMotifs` parametresi alır; `puzzlesOf` önbellekteki `motifs`'i geçirerek `tagGame` tekrarını önler.
  - Bellek sınırı: ağır `Replay` nesneleri için `MAX_REPLAYS = 300` LRU (atılınca küçük çıktılar kalır), toplam giriş için `MAX_ENTRIES = 5000` LRU. Dönen dizi/nesneler her çağrıda kopyalanır.
  - `now`'a bağlı hiçbir şey (`planPuzzles`, vade, tarih filtresi) önbelleğe alınmaz.
- **`listGames` önbelleği (`src/db/games.ts`):** Modül düzeyinde `Map<username, Promise<Game[]>>` + `gamesVersion()` + `invalidateGames(username?)`. Çağıranlara `.slice()` kopyası döner; reddedilen promise önbellekten düşer. `db.games` yazan tüm yerler (`saveMonth`, `createLichessStore.saveGames`, `saveSparringGame`, `importGameFromBridge`) `invalidateGames` çağırır.
- **Geçersiz kılma:** Yeni analiz `analyzedAt` değiştiği için otomatik yenilenir; `importBackup` (`src/db/backup.ts`) sonunda `derived.clear()` + `invalidateGames()` çağırır; `saveMonth` içindeki `chesscom-<id>` → resmi uuid birleşmesi `invalidateGames` ile yenilenir (eski girişi LRU atar). Filtre değişimi oyun başı önbelleğini etkilemez.
- **Parça parça ve iptal edilebilir yükleme (`src/core/util/chunked.ts`, `src/db/*.ts`, `src/ui/**`):**
  - `forEachChunked` ~8 ms bütçeyle `yieldToMain()` (`scheduler.yield` → `MessageChannel` → `setTimeout(0)`) üzerinden ana thread'i bırakır ve `AbortSignal` kontrolüyle `AbortError` fırlatır.
  - Tüm sayfa yükleyicileri (`loadDailyPlan`, `loadPuzzles`, `loadHangingDrills`, `loadReflexQuestions`, `loadDashboard`, `loadOwnEndgames`, `loadOpenings`, `loadRivalsData`, `listAnalysisSummaries`) `options?: { signal }` destekler; sayfalar cleanup'ta `abort()` çağırır, `isAbortError` yutulur ve iptal sonrası `setState` yapılmaz.
- **Kısılmış `onSaved` (`src/core/util/throttle.ts`, `src/engine/runner.ts`):** `analysisRunner.onSavedThrottled(listener, 30_000)` analizler akarken en fazla 30 sn'de bir (sondan tetiklemeli) çağırır ve `running → idle` geçişinde hemen boşaltır. `Nav.tsx` (`useSidebarCounts`), `OverviewPage`, `GamesPage` ve `DailyCard` bunu uçuşta tek bekleyen (in-flight/pending) korumasıyla kullanır; `GamePage` tek oyunu izlediği için `onSaved` olarak kaldı.
- **Bilinen eksik:** Çoklu sekme — başka bir sekmede yapılan senkronizasyon veya içe aktarma bu sekmedeki `listGames` / `derived` bellek önbelleğini geçersiz kılmaz; sayfa yenilenince düzelir.

### Performans P2 – Analiz kuyruğu (2026-12-11)
- **Tekrar okuma kaldırıldı (`src/engine/runner.ts`, `src/core/analysis/runnerHelpers.ts`):**
  - `AnalysisRunner.run()` artık `listGames(username)` ve `analyzedGameIds(username)`'i her oyundan önce değil, döngü başında bir kez yükler. Yalnızca `gamesVersion()` değiştiğinde (senkronizasyon, sparring kaydı, içe aktarma, yedek geri yükleme) veya `start(username, priorityId)` ile öne alınan oyun önbellekteki listede yoksa (`shouldReloadRunnerGames`) yeniden yükler (olmayan `priorityId` için tek deneme).
  - Her başarılı `saveAnalysis` sonrası `game.id` yerel `analyzed` kümesine eklenir; `getGameFilter()` ve `getAnalysisDepth()` filtre/derinlik değişikliklerinin sonraki oyunda geçerli olması için her oyundan önce okunmaya devam eder.
- **İlerleme kısma (`createProgressThrottle`):** `current.done` güncellemeleri `createTrailingThrottle` üzerinden en fazla 250 ms'de bir yayınlanır; oyunun ilk (`done <= 1`) ve son (`done >= total`) pozisyonu hemen yayınlanır, `completed`/`savedCount`/`status` değişimleri kısılmaz. İptal veya bitişte bekleyen zamanlayıcı `cancel()` ile temizlenir.
- **Paylaşılan replay önbelleği:** Analiz edilen oyunun replay'i `derived.replayOf(game)` üzerinden alınır; okunamayan PGN'ler önceki gibi `skipped`'e (ve yerel `analyzed`'e) eklenir.

### Performans P3 – Motor öncelik şeridi (2026-12-11)
- **İki şeritli UCI kuyruğu (`src/engine/engine.ts`):** `UciEngine` tek FIFO zinciri yerine `interactive` ve `background` (varsayılan) şeritlerini kullanır (`init()` her zaman en önce seçilir). Motor aynı anda tek görev çalıştırır; çalışan görev UCI `stop` ile kesilmez, bitince önce `interactive` şeridin başı, yoksa `background` şeridin başı alınır (şerit içi FIFO).
- **Atomiklik, iptal ve hata koruması:** `init`, `newGame` ve `evaluateMultiPv` (`setoption MultiPV` → `go` → `MultiPV 1`) turları bölünmez. Sırada bekleyen `evaluateMultiPv` `AbortSignal` ile iptal edilince hiç UCI komutu göndermeden sıradan çıkıp anında `AbortError` ile reddedilir. Tek görevin hatası kuyruğu kilitlemez; taşıyıcı hatası (`onError`) veya `terminate()` çalışan, bekleyen ve yeni tüm görevleri reddeder.
- **Etkileşimli çağıranlar:** `EndgamesPage` (ipucu + bot cevabı), `engine/judge.ts` (bulmaca kontrolü), `SparringArena` (bot/konum değerlendirmeleri) ve `GamePage` (keşif modu `evaluateMultiPv`) `priority: 'interactive'` gönderir; arka plan analizi (`engine/runner.ts`) varsayılan `background` şeridinde kalır.
- **Testler:** Sahte taşıyıcı ile `src/engine/engine.queue.test.ts` eklendi; gerçek Stockfish'li `src/engine/engine.test.ts` değişmeden geçiyor.

### Performans P4 – Isıtma, süre sınırı, ön yükleme (2026-12-11)
- **Motoru önceden ısıtma:** `EndgamesPage` (`Play`), `PuzzlePage` (`PuzzleTrainer`) ve `SparringArena` mount'ta `void getSharedEngine().catch(() => undefined)` çağırır; WASM derleme ve NNUE yükleme kullanıcı ilk hamlesini yapmadan başlar.
- **İsteğe bağlı süre üst sınırı (`src/engine/uci.ts`, `src/engine/engine.ts`):** `goCommand(depth, maxTimeMs)` eklendi; `evaluate` ve `evaluateMultiPv` `maxTimeMs` verildiğinde `go depth N movetime M`, verilmediğinde önceki gibi `go depth N` yollar (arka plan analizi ve mevcut testler etkilenmez). Etkileşimli sınırlar: `EndgamesPage` ipucu ve bot cevabı `1500` ms, `SparringArena` bot hamleleri `1500` ms, `engine/judge.ts` bulmaca kontrolü `2000` ms. `uci.test.ts` ve `engine.queue.test.ts` ile testlendi.
- **Sayfa parçalarını önceden yükleme (`src/ui/lazyPage.ts`, `src/ui/lazyPages.ts`, `src/ui/Nav.tsx`, `src/ui/App.tsx`):**
  - `lazyPage` dönen bileşene `preload()` ekler ve `React.lazy` ile aynı import promise'ini paylaşır; preload hatası yutulur ve başarısız promise temizlenir, böylece gerçek gezinmede mevcut "silinmiş parça → `sessionStorage` bayrağıyla bir kez yenile" davranışı korunur (`lazyPage.test.ts` ile testli).
  - `Nav.tsx` (masaüstü kenar çubuğu ve mobil alt menü) `onPointerEnter` / `onFocus` ile ilgili bölümün parçasını ön yükler.
  - `App.tsx` açılışta `requestIdleCallback` (yoksa `setTimeout 2000`) ile tüm tembel sayfa parçalarını sırayla ön yükler.

### Performans P5 – Teşhis katkısı, analiz deposu, sayfa önbelleği (2026-12-11)
- **Neden:** `diagnosePlayer` her hata/blunder hamlesinde `hangingPieces` + `new Chess` çalıştırıp oyun başına ~95 ms tutuyor ve `forEachChunked` dışında tek parça çalışıyordu; `loadRivalsData` tüm zamanların oyunlarını gezerek `derivedCache`'teki `MAX_REPLAYS = 300` LRU'sunu eziyordu; `db.analyses.bulkGet` ve `listAnalysisSummaries` her geçişte ~15 KB/kayıt IndexedDB klonlaması yapıyordu.
- **Oyun başı teşhis katkısı (`src/core/stats/diagnosis.ts`, `src/core/util/derivedCache.ts`, `src/db/derived.ts`):**
  - `diagnoseGame(game, analysis, replay?)` tek oyunun `GameDiagnosis` katkısını üretir; `mergeGameDiagnoses(parts)` tam `PlayerDiagnosis` hesaplar. `diagnosePlayer` imzası `analyzeHeadToHead` için korundu.
  - `derived.diagnosisOf(game, analysis)` katkıyı `analysisKey` (`${analyzedAt}:${version}:${depth}`) ile önbelleğe alır ve iç kayıtların kopyasını döndürür; `replay` yalnızca katkı önbellekte yoksa kurulur (bozuk PGN'de `null` ile tekrar denenmez, replay gerektirmeyen sayımlar korunur).
  - `loadDashboard` ve `loadRivalsData` artık `derived.replayOf` çağırmaz (`motifsOf` ve `diagnosisOf` kendi ihtiyaçlarında kullanır); `MAX_REPLAYS` ezilmesi biter.
- **Bellek içi analiz deposu (`src/core/util/analysisStore.ts`, `src/db/analysisStore.ts`):**
  - `createAnalysisStore` aktif kullanıcının analiz kayıtlarını `Map<gameId, AnalysisRecord>` olarak bir kez yükler, uçuştaki yüklemeyi paylaşır, reddedilen promise'i saklamaz ve kayıtları kopyalamadan `Readonly` döndürür. Kullanıcı değişince önceki kullanıcının verisi bellek için atılır.
  - Yazma/geçersiz kılma: `saveAnalysis` → `store.put(record)`, `saveMonth` içindeki `chesscom-<id>` → uuid birleşmesi → `store.invalidate(username)`, `importBackup` → `store.invalidate()`.
  - `dashboard`, `rivals`, `daily`, `puzzles`, `hanging`, `endgames`, `listAnalysisSummaries` ve `analyzedGameIds` depoyu kullanır; tek oyunluk `getAnalysis` ve `exportBackup` doğrudan Dexie'de kaldı.
- **Sayfa önbelleği (`src/core/util/resultCache.ts`, `src/ui/pageCache.ts`, `OverviewPage`, `DashboardPage`, `RivalsPage`):**
  - `createResultCache(8)` LRU önbelleğiyle Özet ve İstatistikler (`${username}|${timeClasses}|${dateRange}`) ile Rakipler (`${username}`) mount'ta önbellekteki son sonucu "Yükleniyor" göstermeden hemen çizer, ardından mevcut yükleyiciyi arka planda çalıştırıp `now`'a bağlı hesaplarla tazeler. `BackupPanel` içe aktarma sonrası `clearPageCaches()` çağırır.
- **Bilinen sınırlar:** Çoklu sekme — başka sekmede kaydedilen analiz bu sekmenin `analysisStore`/`derived` önbelleğini güncellemez (sayfa yenilenince düzelir). Bellek: aktif kullanıcının analiz kayıtları (600 analizde ~9 MB).

### Performans P6 – Kalıcı oyun teşhisi (2026-12-11)
- **Ayrı tablo (`diagnoses`, Dexie v4):** `diagnoses: 'gameId, username'` (`src/db/schema.ts`, `DiagnosisRecord = StoredDiagnosis`). Analiz kaydının (`analyses`) içine gömmek yerine ayrı tablo seçildi: geri doldurmada ~15 KB yerine ~300 B yazılır, eşzamanlı `saveAnalysis` ile yarış riski oluşmaz, bellek içi `analysisStore` etkilenmez, `BACKUP_VERSION` (1) değişmeden eski/yeni yedekler aynen çalışır ve Dexie `upgrade` fonksiyonu gerekmez.
- **Sürümleme ve geçersiz kılma (`src/core/stats/diagnosis.ts`, `src/core/stats/diagnosisPersistence.ts`):** `DIAGNOSIS_VERSION = 1` sabiti `diagnoseGame` / `classifyOpeningReply` / `hangingPieces` kuralları değiştiğinde artırılır. Kayıt yalnızca `diagnosisVersion === DIAGNOSIS_VERSION`, `analysisKey === analysisKeyOf(analysis)` (`${analyzedAt}:${version}:${depth}`), `gameKey === gameKeyOf(game)` (`${userColor}:${pgn.length}`) ve kayıt şekli geçerliyse (`isStoredDiagnosisValid`) kullanılır; değilse tembel olarak yeniden hesaplanıp üstüne yazılır.
- **Tembel geri doldurma ve okuma (`createDiagnosisResolver`, `src/db/diagnoses.ts`, `dashboard.ts`, `rivals.ts`):** `saveAnalysis` anında teşhis hesaplanmaz; `loadDashboard` ve `loadRivalsData` `resolveDiagnoses` çağırır: (1) bellek (`derived.peekDiagnosis`), (2) tek `db.diagnoses.bulkGet` + `derived.primeDiagnosis` (replay kurmadan), (3) eksikler `forEachChunked` içinde `derived.diagnosisOf` ile hesaplanır ve 50 kayıtlık paketlerle beklemeksizin (`fire-and-forget`, tek sıralı yazma zinciri) `db.diagnoses.bulkPut` ile diske yazılır (`flush()` ile beklenebilir). Bozuk PGN'ler ve hata veren oyunlar da (`emptyGameDiagnosis`) saklanır ki her yenilemede yeniden denenmesin.
- **Eklenti birleşmesi (`src/db/games.ts`):** `createSyncStore.saveMonth` `chesscom-<id>` geçici oyununu resmi uuid ile birleştirirken `database.diagnoses.delete(tempId)` çağırır (teşhis yeni kimliğe kopyalanmaz; ilk okumada hesaplanır).
- **Yedekleme ve kapsam dışı:** `exportBackup` / `importBackup` (`src/db/backup.ts`) değişmedi; teşhisler yedeğe girmez, içe aktarmada `analyzedAt` farkı ve `derived.clear()` ile yenilenir. `headToHead.ts` içindeki `diagnosePlayer` değiştirilmedi.
- **Soğuk açılış ölçümü:** Tarayıcı DevTools ölçümü henüz yapılmadı (tasarım hedefi: ilk açılışta arka planda geri doldurma sonrası ikinci yenilemeden itibaren teşhis maliyetinin tek `bulkGet`'e düşmesi; kalan sürede `tagGame` baskın çıkarsa sonraki adım P7).

### Performans P7 – Kalıcı eğitim verisi (2026-12-11)
- **Neden (ölçüm, dev sunucusu, mswindler07, blitz + rapid, son 30 gün = 208 analizli oyun):** P6 sonrası
  soğuk açılışta Özet 8,6 sn. Kırılım: `generateHangingDrills` 3,4 sn (`hangingPieces` 371 çağrı × ~6,5 ms
  + her kullanıcı hamlesinde gereksiz `uciToSan` 0,7 sn), `tagGame` 2,5 sn (1.846 hatalı hamle × ~1,4 ms),
  `buildReplay` 1,2 sn, `generatePuzzles` 0,3 sn. IndexedDB okumaları toplam < 0,1 sn.
- **Hızlı kazanım (`core/training/hangingDrills.ts`):** alıştırma alanları (ve `uciToSan`) sadece
  `hanging-piece` / `missed-free-piece` etiketli hamlelerde kurulur.
- **Tablo (`trainingData`, Dexie v5, `'gameId, username'`):** kayıt = `motifs` + `puzzles` + `drills`
  (`StoredTrainingData`, `core/training/trainingPersistence.ts`). Birincil anahtar **sadece `gameId`**;
  `trainingVersion`, `analysisKey`, `gameKey` kaydın içinde. Uyuşmazlıkta yeniden hesaplanıp aynı satırın
  üstüne yazılır (yetim kayıt birikmez). Upgrade fonksiyonu yok. 208 oyun ≈ 650 KB (JSON), `bulkGet` ~6 ms.
- **`TRAINING_VERSION`:** `motifs.ts`, `tactics.ts`, `hanging.ts`, `puzzles.ts` veya `hangingDrills.ts`
  kuralları değişince artırılır.
- **Doğrulama (`isStoredTrainingValid`):** sürüm + iki anahtar + `motifs.length === analysis.moves.length` +
  satırlar geçerli motif + bulmaca/alıştırmalar bu oyunun nesneleri. **Bozuk PGN'de** `motifs` hamle sayısı
  kadar boş satırla saklanır (`toStoredTraining`; `derivedCache` da artık boş satır döndürür), yoksa kayıt her
  açılışta yeniden hesaplanırdı.
- **Çözümleyici (`createTrainingResolver`, `db/training.ts`):** P6 kalıbı: bellek → tek `bulkGet` +
  `derived.primeTraining` (replay kurmadan) → eksikler `forEachChunked` ile `derived.trainingOf` + 50'lik
  paketlerle beklemeden yazma. İki mod:
  - `full` (günlük plan, bulmacalar, boşa koyma alıştırmaları): eksikleri hesaplar ve yazar; bir şey
    hesapladıysa `subscribe` dinleyicilerini çağırır.
  - `read-only` (panel `loadDashboard`, sol menü rozetleri): sadece kayıtlıyı belleğe alır. Panel eksik
    motifleri bellekte hesaplar (yazmaz, alıştırma aramaz). Menü (`loadDailyPlan(..., { mode: 'read-only' })`)
    sadece verisi hazır oyunları sayar ve `trainingResolver.subscribe` ile tazelenir; böylece ilk dolumda
    sayfayla ana thread için yarışmaz.
- **Analiz anında yazma (`engine/runner.ts`):** `saveAnalysis` sonrası `trainingResolver.store(game, record)`
  (replay zaten bellekte, oyun başı ~35 ms). Yeni analizler için ilk dolum gerekmez.
- **Geçersiz kılma:** yeni analiz `analysisKey`'i değiştirir; yedek geri yükleme `derived.clear()` + anahtar
  uyuşmazlığıyla tembel yenilenir; `chesscom-<id>` birleşmesinde `trainingData.delete(tempId)`.
- **`loadDailyPlan`** artık `derived.replayOf` ile ön kontrol yapmaz (analizli oyunun PGN'i her zaman
  okunabilir; çalıştırıcı okunamayanları atlar).
- **Özet iki aşamada çizilir (`OverviewPage.tsx`):** panel + seri/kategori ilerlemesi (`loadDailyProgress`)
  gelince sayfa çizilir; günlük plan (koç önerisi, bekleyen bulmaca) sonra dolar. Sayfa önbelleğine sadece
  tam paket yazılır; yeniden yüklemede eski plan yenisi gelene kadar ekranda kalır.
- **Sonuç (dev sunucusu, aynı 208 oyun, sayfa yüklemesi dahil):** tablo doluyken soğuk yenileme
  **8,6 sn → 0,46 sn**. İlk dolum (tablo boş): panel 3,8 sn, sayfanın tamamı 6,1 sn (bir kez).
  Üretim derlemesinde ölçülmedi.
- **Kapsam dışı:** "Boşa koyma avcısı" (`loadReflexQuestions`, replay gerekir) ve kendi oyunlarından oyun
  sonları (`endgamesOf`) saklanmaz. Çoklu sekme sınırı P5/P6 ile aynı.

### Sağlamlaştırma (2026-12-12)
- **İçe aktarma onaylı (`db/importGame.ts`, `core/games/importReview.ts`, `ImportPage.tsx`):** `prepareImport`
  hiçbir şey yazmaz, özet döner (oyuncular, sonuç, hamle sayısı, tarih, tempo); kayıt sadece "İçe aktar" ile
  `confirmImport`'ta yapılır. Maç zaten kayıtlıysa doğrudan açılır. Arşivden bulunan maçta onayda o ay kaydedilir.
  - **Sahip her zaman iki oyuncudan biri** (`chooseImportOwner`): önce cihazda senkronize edilmiş hesap
    (`archives` tablosu + son kullanıcı), sonra istenen kullanıcı adı, yoksa Beyaz. Kayıtlı hesap oynamıyorsa
    uyarı çıkar ve maç Beyaz'ın adıyla ayrı saklanır; `setLastUsername` sadece onaydan sonra ve maç
    kullanıcının hesabına aitse çağrılır.
  - **Boyut sınırı:** PGN/TCN/headers/timestamps her biri en fazla `MAX_IMPORT_TEXT_LENGTH` (50 000 karakter).
- **Dış bağlantılar:** içe aktarılan maçta sadece tanınan Chess.com bağlantısından kurulan canonical adres
  saklanır; oyun sayfası bağlantıyı yalnızca `https://www.chess.com/` ve `https://lichess.org/` adreslerinde
  gösterir (`core/games/externalUrl.ts`).
- **Geçici kayıt birleşmesi:** `chesscom-<id>` analizinin resmi oyuna taşınması için iki PGN'in hamle dizisi (UCI)
  aynı olmalı (`sameMoveSequence`, `core/games/replay.ts`).
- **Fontlar siteden:** Google Fonts kaldırıldı; `@fontsource-variable/fraunces` (`opsz.css`),
  `plus-jakarta-sans`, `jetbrains-mono` (OFL-1.1). CSS adları `'… Variable'`. Service worker sadece latin ve
  latin-ext woff2 dosyalarını önbelleğe alır; diğer alt kümeler gerektiğinde iner.
- **Router / hata sınırı:** bozuk `%` dizili adres ana sayfaya düşer; `ui/ErrorBoundary.tsx` uygulama kökünde.
- **Yedek:** `endgameProgress` değerleri doğrulanır, `__proto__`/`constructor`/`prototype` anahtarları atlanır.
- **Eklenti:** özel uygulama adresi sadece `https:` ya da `http://localhost` / `http://127.0.0.1`.
- **CI:** Node `26` sabit; iş akışında varsayılan yetki yok, her iş kendi yetkisini ister.
- **npm audit:** `cross-spawn` güncellendi; kalan orta uyarılar (`glob`/`minimatch`, derleme zinciri) sadece
  `--force` ile gidiyor, beklemede.

### Türkçe hamle yorumları (2026-12-13)
- **Tek satırlık yorum (`core/analysis/moveComment.ts`, saf):** `commentMove` seçili hamle için yapısal bir yorum
  (`kind` + parametreler) döner; metinler `i18n` `comment.*`, birleştirme `ui/moveComment.ts`. Oyun sayfasında
  `MoveInsight` kutusunun **en üstünde** tek satır; hamle listesine eklenmedi, **hiçbir şey saklanmaz**, sadece
  seçili hamle için hesaplanır (`ANALYSIS_VERSION`/Dexie değişmedi). Metin tarafsızdır ("sen" demez; iki taraf için de).
  Ayrıntılı koç kutusu (`coachExplain`) aynen duruyor. `commentGame` tüm oyunu toplu üretir (testlerde).
- **Yeni tespitler, sadece net sinyalle:** `arka yatay matı`: son pozisyon gerçekten mat, tek şah çeken kale/vezir
  şahla aynı yatayda ve şahın önündeki üç kare kendi taşlarıyla dolu (motor hattı ≤ 8 yarım hamlede matla biterse
  kaçan/izin verilen mat için de). `piyon yapısı`: sadece piyonla piyon alış, yeni **yalnız ve katlanmış** piyon
  oluşturuyor ve hamle inaccuracy+; taktik motif varsa o öncelikli. `tempo kaybı`: sadece açılışta, aynı at/fil/vezir
  üst üste iki kez, alışsız/şahsız, taş saldırı altında değilken ve hamle inaccuracy+.
- **En iyi hamle** yorumu sadece materyal kazandıran alış ya da kazanma şansı ≥ %60 koruyan şahlı hamlede; sessiz
  en iyi hamleler yorumsuz kalır (gürültü olmasın).

### Sade menü, tanıtım, sekmeler arası senkron ve yeni antrenmanlar (2026-12-17)
- **Menü grupları (`ui/navGroups.ts`, `ui/SectionTabs.tsx`):** sol menü ve mobil alt çubukta 4 grup: Bugün (`overview`),
  Oyunlarım (`games`, `dashboard`, `rivals`), Antrenman (`puzzles`, `hanging`, `mates`, `vision`), Dersler (`openings`,
  `tactics`, `endgames`). Alt sekme çubuğu `App.tsx`'te tek yerde çizilir (oyun inceleme ekranında gizli). Adresler
  değişmedi. Grubun son açılan alt sayfası `sessionStorage`'da. **Yeni antrenman = `NAV_GROUPS`'a bir satır** + rota +
  `lazyPages` + `SECTION_STYLES`.
- **Özet sadeleşti:** 3 blok (bugünkü antrenman, en büyük zayıflık, seri); diğer kartlar "Daha fazla ayrıntı" içinde.
- **Tanıtım (`ui/Onboarding.tsx`):** 5 adım, ilk kullanıcı ekranında bir kez (`localStorage` `chess-coach:onboarded`),
  menüdeki "Tanıtımı tekrar göster" ile yeniden.
- **Sekmeler arası senkron (`core/util/crossTab.ts`, `db/crossTab.ts`):** `BroadcastChannel('chess-coach')` ile
  `games-changed`, `analysis-saved`, `progress-changed`, `all-changed` mesajları; alan sekme önbellekleri geçersiz kılar
  ve mevcut dinleyicileri tetikler (kendi mesajını `tabId` ile yok sayar, tekrar yayın yapmaz). Analiz çalıştırıcısı
  `navigator.locks` ile kullanıcı başına kilit alır; kilit başka sekmedeyse bekler (`RunnerState.lockedByOtherTab`).
  P1/P5 "çoklu sekme" bilinen eksikleri bununla kapandı. Arayüzde "başka sekmede analiz sürüyor" metni henüz yok.
- **Mat kalıpları (`core/training/matePatterns.ts`, `#/u/:user/mates`):** 10 kalıpta 40 elle seçilmiş pozisyon; test her
  pozisyonu chess.js ile doğrular (2 hamlelikte rakibin her savunmasına karşı). Çözümden farklı mat eden hamle de doğru.
  Leitner kimliği `mate:<id>`; günlük planda en fazla 3 (`PLAN_MATES`).
- **Görselleştirme (`core/training/vision.ts`, `#/u/:user/vision`):** kare rengi, kare bul, taş nereye gider; 60 sn tur,
  en iyi skor `settings.visionBest:<mod>`.
- **Kontrol alışkanlığı (`core/training/blunderCheck.ts`, `#/u/:user/hanging/check`):** kendi hata/blunder anlarından,
  rakibin son hamlesinin tehdit yarattığı pozisyonlar: önce tehdidi bul, sonra taş asmayan hamle oyna. Kimlik `check:...`.
- **Rakiplerle kıyas (`core/stats/peers.ts`, İstatistikler):** aynı analizli oyunlarda sen vs rakiplerin: oyun başı
  blunder, boşa koyulan taş, isabet. Dış veri yok.
- **Lichess bulmaca paketi yapılmadı:** `lichess_db_puzzle.csv.zst` (~250 MB) indirmesi onay bekliyor.
- **Mobil plan:** `docs/MOBIL_PLAN.md` (telefonda deneme listesi + Capacitor adımları).
- **Telefon düzeltmesi (2026-12-17, kullanıcının telefon videosu Gemini Neon ile incelendi):** 360px'te mobil üst çubuk
  494px'e taşıyor, bütün sayfa yatay kayıyordu. Mobil üst çubukta artık sadece logo, analiz rozeti ve ⚙ ayarlar paneli
  (tema, ses, dil, tanıtımı tekrar göster, kullanıcı değiştir) var. `html, body`: `overflow-x: clip` ve
  `overscroll-behavior-y: contain` (aşağı çekince yenileme analizi kesmesin). Tanıtım `max-h-[85dvh]`, düğme satırı hep
  görünür, tek "Atla". Alt çubuk rozetleri simgenin yanında.

### Bulmaca açıklaması: iki yolu karşılaştırma (2026-12-17)
- **Sorun:** "Bedava taş" kararı tek karedeki statik takasa (`staticExchange`) bakıyordu. Nxd5 Bxd1 Rxd1'de d5'i
  kimse geri alamadığı için vezir "bedava" sayılıyordu; oysa rakip başka karede vezirini alıyor (takas).
  Oyundaki Qxf3?'ün asıl cezası (Qxf3 gxf3 Nd4! f3+c2'ye çifte saldırı, Nxc2, bozuk şah önü) hiç anlatılmıyordu.
- **Hat karşılaştırma (`core/analysis/lineCompare.ts`, saf):** `compareLines` en iyi hattı ve oynanan hattı
  (oynanan hamle + rakibin en iyi devamı) 8 yarım hamleye kadar adım adım inceler: her adımdan sonra taş dengesi
  (çift sayıda yarım hamlede ölçülen son denge), iki hatta ortak takas (`sharedTrade`), en iyi hamlenin aldığını
  rakibin geri alması (`bestCaptureRecouped`), rakibin iki ve daha fazla zayıf hedefe (piyon dahil, SEE > 0) aynı
  anda saldırdığı ilk hamle (`playedDoubleAttack`), oynanan hatta kalıcı taş kaybı (`playedLoss`), sonda yeni çift
  piyon ve açılan şah önü (`kingShield`: kanattaki şahın önündeki 3 hattan kaçında piyon var).
- **Yeni `BestReason`: `trade-capture`.** Alınan taşı rakip aynı hatta benzer değerle geri alıyorsa "bedava" denmez;
  "bedava değil: rakip de vezirini alır, sen geri alırsın, sonuçta …" anlatılır. Geri almanın hemen ardından başka
  karede alış varsa (Bxf3 gxf3 Qxg5) bu savunmacıyı kaldırma taktiğidir, eski `tactical-capture` kalır.
- **Saklanan bulmaca hatları uzadı:** `solutionPvUci` ve `refutationUci` 4/6 → 8 yarım hamle, deneme hattı
  (`judge.ts`) 6 → 8. `TRAINING_VERSION` 2 oldu (eski kayıtlar tembel olarak yeniden üretilir).
- **Ekran (`PuzzlePage.tsx`):** "Neden? İki yolu karşılaştır" kartı: solda doğru yol, sağda yanlış deneme (yoksa
  oyundaki hamle), her birinin sonundaki taş durumu ve "Tahtada izle" (hat 1,1 sn arayla kendini oynar, elle ◀/▶
  oynatmayı durdurur). Altında numaralı somut sebepler (`formatLineComparison`, `ui/moveText.ts`). Tahtada her adımda
  "Taş durumu" rozeti; rakibin çifte saldırı hamlesinde hedeflere turuncu oklar ve halkalar. Somut sebep yoksa eski
  "Oyundaki hamlen neden kötüydü?" kartı gösterilir.
- **Sonraki aşamalar (onaylandı):** 2) tahta etkileşimi (alınabilir taş halkası, rakibin son hamlesi, yanlışta
  "Tekrar dene"), 3) sayfa düzeni (filtre çekmecesi, büyük tahta, tek koç balonu, oturum ilerlemesi), 4) kişisel
  hata imzası + "bu hatayı N. kez yaptın" (Beta-Binom), sonra zayıf motiflere göre bulmaca seçimi, 5) Checkpaper
  tarzı temalar (parıltılı degrade zemin, cam bento kartlar, halka göstergeler).

### Bulmaca tahtası etkileşimi (2026-12-17)
- **Hedefler (`PuzzlePage.tsx`):** boş hedefte belirgin nokta, alınabilir taşta kenar halkası
  (`CAPTURE_TARGET_STYLE`, geçerken alma dahil); sürüklerken de hedefler görünür (`onPieceDrag`).
- **Rakibin son hamlesi:** bulmaca ilk açılışta o hamleden önceki pozisyonu gösterir, 350 ms sonra hamle oynar (sesli),
  iki kare vurgulanır ve soru kartında "Rakip az önce … oynadı" yazar. Geri dönülen bulmacada tekrar oynamaz;
  animasyon bitmeden hamle yapılamaz. (Gemini Neon medium yazdı, incelendi.)
- **Bir tekrar hakkı:** ilk yanlış hamle geri döner (kırmızı ok + "Olmadı… bir kez daha dene"), çözüm açılmaz.
  İkinci denemede doğruysa "Doğru" görünür ama Leitner ve oturum skoru **yanlış** sayar (`onAnswered(…, credited)`,
  kutu 1, yarın tekrar). İkinci de yanlışsa çözüm ve iki yol karşılaştırması açılır (ikinci denemeyle).
- **Düzen:** tahta ile sağ panel `xl` (1280 px) altında alt alta; 1024 px'te panel 50 px'e sıkışıyordu.

### Bulmaca ekranı düzeni (2026-12-17, Gemini Hydrogen medium yazdı, incelendi)
- **Üst kısım:** "Oyunlara dön" kalktı (menü var). Başlık satırında `📦 N` çipi (tıklayınca 4 Leitner kutusu açılır)
  ve "Filtreler · N" düğmesi; filtreler varsayılan kapalı çekmecede.
- **Oturum şeridi:** sağ panelin üstünde `SESSION_GOAL = 5` ilerleme çubuğu, ilk denemede çözülenlerden `🔥` seri
  (`credited` ile, Leitner ile aynı ölçüt); hedef dolunca altın renk.
- **Tahta:** masaüstünde `min(680px, 100dvh - 170px)`; sağ panel `xl` üstünde 360–520 px.
- **Koç balonu:** avatar + tek balon: çözerken "en iyi hamleyi bul", sonra "çözüm aşağıda"; büyük sıra göstergesi,
  rakibin son hamlesi, altta soluk bağlam satırı.
- **Kutlama:** doğru kartı `animate-puzzle-pop` (`index.css`, hareket azaltma tercihinde kapalı) + ✓ dairesi;
  tahtada hamlenin karesi yeşil.
- **Katlananlar:** motor sayıları ("Motor değerlendirmesi") ve "Bir dahaki sefere" ipucu `<details>`, kapalı.

### Tekrarlayan hatalar ve zayıf motif önceliği (2026-12-17)
- **Hata imzası (`core/training/errorPatterns.ts`, saf):** her bulmaca (kullanıcının hata/blunder hamlesi) için
  `{ motif, piece, taker, trigger, phase }`. Gruplama anahtarı `motif|taş|alan taş`; tetikleyici ve evre grubu
  anlatır, bölmez.
  - **Motif (`mainMotif`):** zaman baskısı (tetikleyici) ve kazanılmış oyunu kaçırma (sonuç) sayılmaz; boşa koyulan
    taş + çatal/açmaz/şiş birlikteyse taktik kazanır (at çatalıyla giden kale bir çatal dersidir).
  - **Taş:** kaybettiren motiflerde rakibin cevabındaki (ilk 4 yarım hamle) en değerli alınan taşın; kaçan
    motiflerde en iyi hamlenin alacağı taş. Piyon ve şah sayılmaz. **Alan taş** sadece taş hemen alınıyorsa
    (şahla zorlanıp sonra kaybedilen vezir "alabileceği yerde bırakıyorsun" değil, "birkaç hamlede alıyor").
  - **Tetikleyici:** `time-pressure` ya da pozisyonda şah (`after-check`). Oyun baştan oynatılmaz (500 bulmacada
    saniyeler sürerdi); bu yüzden "taş alındıktan sonra" tetikleyicisi yok.
- **Sessizlik eşiği:** grup en az `MIN_REPEATS = 3` hata olmadan gösterilmez; motifsiz hatalar gruplanmaz.
  Tetikleyici notu sadece grubun en az yarısını kapsıyorsa yazılır.
- **Hesap (`db/errorPatterns.ts`):** imzalar `forEachChunked` ile, bellekte bulmaca içeriğine göre önbellekli.
  Saklanmaz. `loadDailyPlan` (sadece `full` modda) ve bulmaca sayfası çağırır.
- **Ekran:** bulmacada **cevaptan sonra** "🔁 Bu hatayı N kez yaptın" kartı + tek cümle + "Bu hatanın bulmacalarını
  çöz" (motif filtresi). Özet'te "En büyük zayıflığın" bloğunda "En sık tekrarladığın hata · N kez".
- **Zayıf motif önceliği (`motifWeakness`, `weaknessPriority`, `planPuzzles(…, freshPriority)`):** motif başına
  oyundaki hata sayısı × bulmaca başarısızlık oranı (Beta(1,1) yumuşatma: `(yanlış+1)/(deneme+2)`). En zayıf 2
  motifin (en az 3 hata) **yeni** bulmacaları öne alınır; vadesi gelen tekrarların sırası değişmez. Sayfa
  açılışında bir kez hesaplanır (oturum ortasında sıra karışmasın).
- **İlk sonuç (mswindler07, blitz + rapid, son 30 gün, 498 bulmaca):** bedava atı almamak 19, vezirini ata
  kaptırmak 17, atını vezire kaptırmak 16, bedava kaleyi almamak 16.

### Sahne temaları (2026-12-17, Checkpaper'dan esinlenildi)
- **6 tema (`ui/theme.ts`):** sade `carbon` (varsayılan) ve `walnut` + 4 **sahne**: `night` (Gece Turnuvası: hilal ay,
  tepede penceresi yanan kale; vurgu fener sarısı), `sunset` (Gün Batımı: batan güneşin önünde kale silüeti), `aurora`
  (Kuzey Işıkları: yavaşça dalgalanan ışık kuşakları, köknarlı sırt), `ocean` (Deniz Feneri: dalgalar, kale biçiminde
  fener). Her sahnenin bir satranç imzası var (kale); "mor-pembe degrade + her yerde cam" görünümünden kaçınıldı.
- **Göç:** kaldırılan temalar en yakına taşınır (`themeFromSaved`): forest → aurora, amber → sunset, obsidian → ocean.
  Kontrol `Object.hasOwn` ile (`'toString' in nesne` tuzağı).
- **Nasıl çizilir:** `ui/SceneBackdrop.tsx` (`main.tsx`'te `<App />`'ın yanında, `fixed`, `z-index: -1`). Işıklar
  `--scene-sky` (CSS), yıldızlar karo deseni, alt kısım 1440×250 SVG (`xMidYMax slice`: telefonda ortadaki kale
  görünür kalır). `<html data-scene>` sahne temalarında açılır.
- **Saydamlık:** sahnelerde `--color-slate-900` %84 opak (kartların arkasından ışık sızar; daha saydamı fenerin
  lambasını kart içinde leke gibi gösterdi). Kenar çubukları `.app-chrome` sınıfıyla buzlu cam.
- **Tuzaklar:** aurora kuşaklarında `clip-path` ile `filter: blur` aynı öğede olursa kenarlar sert kalır; bulanıklık
  dış, kırpma iç öğede. Hareketler `prefers-reduced-motion`'da kapalı.
- **Seçici (`ThemeSwitch`):** nokta yerine 6 küçük sahne önizlemesi (`ThemeMeta.preview`) + etkin temanın adı.

### Gece iyileştirme — Soğuk açılış & Türkçe taktik/oyun sonu açıklamaları (2026-12-20, `feat/gece-iyilestirme`)
- **CPU sıcak yol hızlandırma (`core/analysis/hanging.ts`, `tactics.ts`, `motifs.ts`):**
  - `staticExchange` ve `cheapestCapturer` tam tahta `chess.moves({ verbose: true })` yerine `chess.attackers(square, turn)` (en ucuz taş önce, `Ox88` kare sırası korunarak) + hedef kareye özel yasal hamle kontrolü ve ortak `evaluateExchange` kullanır. 7 gerçek fixture oyununda (355 pozisyon) `hangingPieces`+`cheapestCapturer` **6.24×** (3328 ms → 534 ms), `diagnoseGame` **5.68×** (917 ms → 162 ms) hızlandı; sonuçlar bire bir aynı.
  - `moveTactics` artık 5 yerine en fazla 2 `Chess` örneğiyle (`forkTargetsOnBoard`, `lineTacticsOnBoard`, `discoveredAttacksFromBoards`) çalışır (**2.09×** hızlanma); `overloadedPieces` `isAttacked` / `enemyHasHeavy` ile kısa devre yapar; `motifs.ts` `boardMaterialBalance` ve sessiz hat kısa devresiyle gereksiz FEN serileştirmesini atlar.
- **Soğuk açılış paket bölme (`core/openings/counts.ts`, `ui/App.tsx`, `ui/lazyPages.ts`, `vite.config.ts`):**
  - `App.tsx` içindeki `OPENING_GUIDES` ve `TACTIC_LESSONS` erken importları `counts.ts` sabitleriyle değiştirildi (`guides.test.ts` ve `tacticLessons.test.ts` sayım eşitliğini doğrular).
  - `OverviewPage` ve `GamesPage` `lazyPage` ile tembel yüklendi; `preloadAllPagesIdle` soğuk açılış çizimiyle yarışmamak için `1200 ms` yerleşme gecikmesi ekledi.
  - Vite 8 / Rolldown `codeSplitting` ile vendor parçaları (`react-vendor`, `dexie`, `chessboard`, `chess`) ayrıldı: ana giriş paketi **537.54 kB → 83.50 kB (-%84.5)**, >500 kB uyarısı ve tüm derleme uyarıları sıfırlandı.
- **Oyun sonu koçu (`core/endgames/coach.ts`, `ui/pages/EndgamesPage.tsx`):**
  - Saf oyun sonu ilkeleri (`hasDirectOpposition`, `isPassedPawn`, `isKingInPawnSquare`, `kingEdgeDistance`, `rookCutOffBox`), ipucu gerekçesi (`explainEndgameHint`) ve hamle sonrası geri bildirim (`explainEndgameMoveFeedback`) eklendi. `EndgamesPage` ipucu kartında ve değerlendirme şeridinde somut Türkçe/İngilizce gerekçe gösterir. Karşılık (`takes-opposition` / `took-opposition`) yalnızca şah+piyon oyun sonlarında tetiklenir.
- **Zenginleştirilmiş Türkçe taktik & oyun sonu tek satırlık yorumları (`core/analysis/moveComment.ts`, `ui/moveComment.ts`, `i18n/tr.ts`, `en.ts`):**
  - `allowed-fork`, `allowed-pin`, `allowed-skewer`, `discovered-attack`, `overloaded-piece` yorumlarına `move: better` ve PV'den çıkarılan somut hedef taş/kare ayrıntıları (`targetPiece`, `doubleCheck`, `missed-free-piece` için `piece` + `square`) eklendi (PV boşsa eski genel metne düşer).
  - Oyun sonu evresi için 4 yeni yorum: `stalemate-blunder`, `allowed-promotion`, `missed-promotion`, `passed-pawn-push`. Tüm 35 yeni anahtar hem `tr.ts` hem `en.ts`'e eklendi.

### Yedek tamamlandı (2026-12-25)
- **`BACKUP_VERSION` 2:** `settings`'teki `openingProgress`, `tacticProgress`, `lessonProgress`, `visionBest:*`, `reflexBest:*` ve
  `dailyBreakdown` da dosyaya girer (`PracticeProgress`, `core/backup/backup.ts`). Sürüm 1 dosyaları yüklenir, bu alanlar boş sayılır.
- **Birleştirme:** bitirilen hat iki cihazdan birinde bittiyse bitmiştir; rekorlarda (skor ve seri ayrı ayrı) ve gün + kategori
  sayılarında büyük olan kalır. Cihaz tercihleri ve Syzygy önbelleği hâlâ dışarıda.
- **`settings`'e yeni bir ilerleme anahtarı eklersen** `PracticeProgress`'e, `readPractice`'e ve `db/backup.test.ts`'teki `progress`'e de ekle.

### Video dersleri: tuzaklar ve çürütmeleri (2026-12-24, `feat/video-dersleri`)
- **Ders = `public/lessons/<id>.json`** (`core/lessons/types.ts`, `VideoLesson`): `setup` (kilit konuma kadar),
  `attack` (yem + ceza), `refute` (doğru cevaplar; `fromPly` ile daha erken başlayabilir). `video: null` = elle yazılmış
  kulüp klasiği (`club-…`), videodan gelen `yt-<videoId>`. Liste ve maç eşleştirici sadece `index.json` okur.
- **Doğrulama kilidi:** şema (`schema.ts`, bilinmeyen alan/HTML/bağlantı reddedilir) → yasal hamle (`expand.ts`) → notlar tahtayla
  uyumlu mu (`textCheck.ts`) → Stockfish (`engineCheck.ts`: yem ≥ 20 kayıp, öğretilen hamle ≤ 5, ceza mat / ≥ 2 materyal /
  ≥ %75). `contentHash` damgası motor kontrolünden sonra değişen dersi testte düşürür. **Ders elle değişirse
  `npm run lessons`** (derinlik 16, damga + index). `soundness`: tuzağı kuranın en kötü hazırlık hamlesi > 5 → `risky`,
  ≥ 20 → `unsound`; riskli derste önce "Çürüt" önerilir.
- **Ekran (`#/u/:user/videos[/:ders[/:rol]]`):** ders `compileVideoLesson` ile `OpeningGuide`'a çevrilir, tahta `OpeningTrainer`.
  Eşit iyi hamleler (`acceptAlso`) övülür, hat kendi hamlesiyle sürer. Tekrar: Leitner `video:<ders>:<rol>` (sadece pratik modu,
  bütün hatlar bitince). Özet'te "Yeni eklendi" kartı (21 gün). Dersler service worker önbelleğinde.
- **Kendi maçları (`core/lessons/match.ts`):** PGN metninden SAN okunur (`core/games/sanTokens.ts`), chess.js sadece hamle sırası
  farklı adaylarda çalışır (236 maç 2 ms, 2593 maç 27 ms). Girdin / düştün / maçı kaybettin ayrı sayılır; "tuzak yüzünden kaybettin"
  denmez. Seçili aralık boşsa tüm maçlar, o da boşsa bölüm gizli.
- **Repertuvar raporu hızlandı:** `analyzeRepertoireDeviations` artık maçları tekrar oynatmaz, yazılı hamleleri karşılaştırır. Açılışlar
  sayfasında ana thread kilidi 3503 → 59 ms (dev sunucusu, 236 maç; 900 maçta çıktı birebir aynı).
- **Serbest dene (`ui/FreePlay.tsx`):** ders hattı `VariationTree`'nin ilk dalı (`variationFromLine`). `ExplorePanel` ve canlı motor
  hook'u (`ui/explore.ts`, `useLiveExplore`) `GamePage`'den ayrıldı, ikisi de aynı kodu kullanır.
- **Kürasyon (`.github/workflows/video-lessons.yml`, `scripts/curate.ts`):** `find` → `read` (**tek** `GEMINI_API_KEY` işi) →
  `check` (chess.js + Stockfish) → `propose` (**tek** yazma yetkili iş, npm çalıştırmaz). Hiçbir işte anahtar ve yazma yetkisi
  birlikte yok; `tests/curation.test.ts` bunu denetler. İki model bağımsız okur (`core/lessons/curate.ts`, `agree`): hazırlık
  hamleleri birebir aynı olmalı, hatların sadece ortak başı kalır; aynı hamleyle başlayan hatlardan ilki kalır. Yayın her zaman PR onayıyla.
  - Kanallar, açılışlar, modeller: `config/video-lessons.json`. Kimliği bilinmeyen kanal `"TODO"` + `enabled: false`; açık kanalda
    geçersiz kimlik hata verir. İstem değişirse `PROMPT_VERSION` artır.
  - RSS'te video süresi yok: çok uzun videonun ilk 20 dakikası okunur; Shorts/canlı `UULF` listesiyle elenir (belgesiz, yoksa düz akış).
  - **Okuyucu modeller ücretsiz katmanda olmalı** (`gemini-helium`, `gemini-4-hydrogen`). İlk canlı deneme (2026-12-25)
    `gemini-4-neon` ile HTTP 429 aldı; Google'ın fiyat sayfasına göre Neon ve Carbon ücretsiz katmanda yok. Hata kaydı artık dolan
    kotayı da yazar. Ücretsiz modellerle ilk canlı okuma aynı gün başarılı oldu (`W8xHXaAsjbg`), ama videodaki tuzağı Stockfish
    haklı olarak eledi (yem yalnızca %1 kaybettiriyor). İlk dersler 2027-01-02'de çıktı (aşağıda "Video okuma ölçümü").
    Sahte yanıtlar elle yazıldı (`npm run curate:mock`).
  - `GITHUB_TOKEN` ile açılan PR'da CI elle onay bekler. İş akışı ancak `main`'e girince çalışır.
- **Link yapıştırma (2026-12-28):** Video dersleri sayfasındaki kutu, hazır doldurulmuş bir GitHub issue'su açar (`lessonRequestUrl`);
  iş akışı `issues: opened` ile başlar. Repo herkese açık olduğu için **yalnızca sahibin** `Video dersi:` başlıklı issue'su çalışır ve
  yabancı issue ayrı `concurrency` grubundadır. Ders çıkarsa PR issue'yu kapatır. Worker ve saklanan GitHub anahtarı gerekmedi.
- **İsteğe cevap ve kanal seçimi (2027-01-02):** `answer` işi her isteğe yorum yazar; ders yoksa nedenini (`explainRejection`) söyleyip
  issue'yu "not planned" kapatır. Uygulama durumu GitHub'ın açık listesinden okur (`core/lessons/requests.ts`), anahtar gerekmez ve
  yalnız bölüm açılınca sorar. Kanal ekleme/bırakma da hazır issue'dur (`Video kanalı:`, `video-channels.yml`): `resolve` kimliği
  YouTube'dan bulur (yazma yetkisi yok), `propose` yeni listeyle PR açar (npm yok). Liste `config/video-lessons.json`'da kalır, çünkü
  haftalık tarama telefonu göremez.
- **Paylaş menüsü:** `share_target` (`vite.config.ts`) ile YouTube → Paylaş → uygulama, linki istek kutusuna doldurur
  (`ui/sharedVideo.ts`). Yalnız ana ekrana eklenmiş PWA'da ve Android'de çalışır. Shorts linkleri de kabul edilir.
- **Açılış planı dersleri (2027-01-02, `feat/acilis-plani`):** tuzağın yanında ikinci ders türü, `kind: 'plan'` (`PlanLesson`). Tuzak
  dosyalarında `kind` yok, böylece eski damgalar geçerli kalır; ayırmak için `isPlan`, ikisini birden okumak için `readAnyLesson`.
  `setup` rakibin ilk seçimine kadar, `lines` rakibin 1–3 cevabı (her biri 6–10. hamlede biter), `next` "Sonra ne yapacaksın?".
  - **Motor (`checkPlanWithEngine`):** hatlarda öğretilen hamle ≤ 5 kaybettirir, rakip ≥ 20 kaybettiren hamle yapmaz, hat sonunda
    plan tarafı ≥ %40. Hazırlıktaki hamle 5–20 kaybettirebilir (gambit), ders o zaman `risky` olur; ≥ 20 elenir. Derinlik 12'de
    Şah Gambiti `risky` olarak geçiyor.
  - Plan tek parça tekrar edilir (`video:<ders>:plan`), rol seçimi yok. Kendi maçlarıyla eşleştirme yalnız tuzaklarda.
  - Örnek ders elle yazıldı: `club-scotch-plan`.
- **Videodan plan okuma (2027-01-02, `feat/videodan-plan`):** istem v4'te model önce türü seçer (`kind`: `trap` / `plan` / `none`), sonra
  yalnız o türün alanlarını doldurur. İki okuma türde anlaşamazsa ders çıkmaz. Tuzak denetimi aynı kaldı; ortak adımlar
  `core/lessons/draft.ts`'te, plan `curatePlan.ts`'te.
  - **Uzlaşma (`agreePlans`):** hatlar 1. hamleden itibaren karşılaştırılır, çünkü modeller hazırlığı farklı yerde bitirir. Her hattan iki
    okumanın da gördüğü baş kalır; 6. hamleye ulaşmayan hat atılır.
  - **Motor:** her hat tek başına denetlenir, kötü hamleden önce kesilir, sonra plan kurulup bir kez daha denetlenir. Hatlar birleşince
    hazırlık uzayabildiği ve hazırlık kuralı daha gevşek olduğu için, zayıf hamle orada saklanmasın diye bu sıra seçildi.
  - `next` ("Sonra ne yapacaksın?") cümlelerini motor denetleyemez; PR raporunda yazar, onaylayan okur.
  - **Kanal taraması:** başlıkta herhangi bir açılış kelimesi (`openings`) yeter, maç ve turnuva özetleri `skip` ile elenir. Dört kanalın
    o günkü listesinde 90 günde 4 yerine 8 video bulundu, başlığa göre hepsi açılış videosu. Haftalık sınır 3 video olarak kaldı (kota).
  - Gerçek videoda henüz denenmedi: iş akışı yalnız `main`'de çalışır.

### Telefon görünümü (R9, 2026-12-25)

- **Ne zaman açılır:** dokunmatik ve dar ekranda (`ui/phone/phoneLayout.ts`, `PHONE_QUERY`). Geniş ekranda hiçbir şey değişmez;
  `ui/phone` ayrı parça olarak iner, masaüstü onu hiç yüklemez.
- **Beş ekran:** Bugün (yol), Çöz, Oyunlarım (son oyun), Önceki oyunlar, Daha fazla (+ Ayarlar). Diğer bölümler `PhoneApp`
  çerçevesinde aynı sayfalarıyla açılır. Yeni adresler `history[/:id]`, `more`, `settings`; geniş ekranda `desktopRoute` onları
  eski karşılıklarına çevirir. İlke: az yazı, büyük düğme.
- **Bulmaca mantığı tek yerde:** `ui/puzzleSession.ts` (`usePuzzleSession`, `usePuzzleAttempt`); masaüstü sayfası da telefon da onu kullanır.
- **Tema:** telefonun seçimi ayrı saklanır (`chess-coach:phone-theme`, `navy` ya da `carbon`), masaüstünün temasına karışmaz.
- **Bugünün yolu:** `core/training/dailyPath.ts`. Günün oyun sonu dersi ve bakılan son oyun `settings`'te (`phoneDayLesson`,
  `phoneReviewedGame`); sadece bu cihaz ve o gün için, bu yüzden yedeğe **bilerek** girmez.
- **Yeni ders kartı (2027-01-02):** Bugün'ün en üstünde, masaüstündeki kartla aynı seçim (`useLessonSuggestion`). Günün yoluna adım
  olarak girmez, seriyi ve "Bugünlük tamam"ı etkilemez. 760 pikselden kısa ekranda tek satıra iner, "Başla" görünür kalır.
- **Yeni bağımlılık `@fontsource-variable/baloo-2`:** onaylanan çizimin yazı tipi. Sadece telefon parçasında yüklenir, dışarıya istek atmaz.

### Bulmaca paketi (Lichess CC0, 2026-12-28)

- **Kaynak ve dosyalar:** Lichess açık bulmaca veritabanı (`CC0-1.0`). Üretici betik
  `npm run puzzles -- <dosya.csv>` (`scripts/puzzle-pack.ts`) ~1 GB CSV'yi satır satır okur;
  `RD ≤ 85`, `Popularity ≥ 90`, `NbPlays ≥ 1000`, `600 ≤ Rating < 2500`, çift ve ≤ 10 hamle,
  `PACK_THEMES` içinden en az bir tema süzgeçlerinden geçirir. Bant başına (600–2400) 600 bulmaca
  FNV-1a kimlik hash'iyle belirlenimci seçilir (önce mevcut her temadan ≥ 25, sonra kalanı hash
  sırasıyla), her seçilen `chess.js` ile doğrulanır (`mateInN` gerçekten mat) ve
  `public/puzzles/<band>.json` + `index.json` olarak yazılır.
- **Çekirdek (`src/core/pack/`):** `types.ts` sözleşme tipleri, `pack.ts` (`readBand`/`readIndex`
  katı şema denetimi, `toPuzzle`, `verifyPackRow`, bant sıralama ve rastgele seçim), `session.ts`
  (`applyResult` Elo K=40 ilk 20 denemede sonra K=20, 400–2800 arası; `judgeStep` tam UCI + terfi
  karşılaştırması ve Lichess "mat eden hamle her zaman doğru" kuralı), `build.ts` saf üretim/seçim
  mantığı. `packFiles.test.ts` `public/puzzles` varsa şema, sıra, benzersiz kimlik ve örneklem
  doğrulamasını çalıştırır (yoksa atlar).
- **Veri ve yedek (`src/db/pack.ts`, `core/backup/backup.ts`, `db/backup.ts`):** bantlar
  `BASE_URL` ile ilk kullanımda çekilip bellekte tutulur (hatalı istek önbelleğe alınmaz); service
  worker `workbox.runtimeCaching` ile `/puzzles/*.json` dosyalarını `StaleWhileRevalidate` olarak
  saklar (ön belleğe toplu alınmaz). Aralıklı tekrar `puzzleProgress` tablosunda `pack:<lichessId>`
  kimliğiyle (`recordAttempt`), reyting/sayaçlar `settings.packStats` içinde kullanıcı adına göre
  tutulur ve `PracticeProgress` ile yedeklenir (denemesi çok olan kalır; eski v1/v2 yedekler
  `packStats` olmadan da yüklenir). Tekrar (`review`) çözümü reytingi değiştirmez.
- **Günlük yol:** `dailyPath.ts` `pack:` kayıtlarını saymaz; telefondaki günlük bulmaca hedefi
  kullanıcının kendi maçlarından gelir.

### Takılan taş (react-chessboard, 2026-12-28)

- Bütün tahtalar `src/ui/Board.tsx` üzerinden çizilir; sayfalarda `Chessboard` doğrudan kullanılmaz.
- **Neden:** react-chessboard (5.12.1; 5.12.4'te de aynı) React araya bir çizim sokamadan başlayıp
  biten sürüklemeyi yok sayar (dokunurken birkaç piksel kayan parmak). Taş yarı saydam kalır,
  sonraki dokunuşlar yutulur; position değişmeden düzelmez.
- **Çözüm:** `dragGuard.ts` parmak kalktıktan 60 ms sonra hâlâ bitmemiş sürükleme görürse tahta yeni
  `key` ile yeniden kurulur (konum ve seçim sayfada durduğu için kaybolmaz). Sürükleme 8 pikselden
  sonra başlar, küçük kaymalar dokunuş sayılır.

### Telefonda maç ekranı ve zıplayan tahta (2026-12-29)

- Maça girince önce analiz görünür (`GameScreen`): grafik, tahta, hatanın nedeni, `◀ Sonraki hata ▶`.
  İlk hatadan açılır; çözme ve ayrıntılı analiz altta ikincil düğmelerdir. Birleştirme ve hamle seçme
  mantığı `core/games/review.ts` içindedir.
- Oyun sonu sayfasında tahtanın yeri ve boyu hamleler arasında değişmez: `EvalBar` yeri baştan ayrılır,
  "düşünüyor" yazısı ders kartındadır, geri bildirim/ipucu/sonuç tek yuvadadır.
- "Baştan başla" sayfayı tepeye alır. Yoksa tarayıcı, sayfa kısalınca kırptığı eski kaydırma yerini
  hamle listesi yeniden belirince geri yükler ve tahta ekrandan çıkar.

### Seri koruması (2027-01-02)

- Kaçan tek bir gün seriyi bozmaz, ama seriye gün olarak da eklenmez. Yeni mola hakkı son moladan 7 gün sonra gelir.
- Ayrı bir kayıt tutulmaz; `streakOf` bunu etkinlik günlüğünden hesaplar. Bu yüzden eski günler de yeni kurala göre sayılır
  ve yedek biçimi değişmez.

### Video okuma ölçümü (2027-01-02)

Adı belli 8 tuzak videosu iş akışıyla tek tek okundu (`gemini-helium` + `gemini-4-hydrogen`). Doğru hamleler model çıktısından
değil, videonun konuşma metninden, açıklamasındaki hamle listesinden, ekrandaki tahtadan ya da sahibinin Lichess çalışmasından alındı.
Oran, ana hattın baştan doğru okunan yarım hamlesidir.

| Video | 1. model | 2. model | İlk hata | Uyuştu mu | Sonuç (o günkü kod) | Haklı mı |
| --- | --- | --- | --- | --- | --- | --- |
| `KskXvXxlkCM` Nuh'un Gemisi | 22/22 | 22/22 | yok | evet | ders (#12) | – |
| `UhTDcUHyzmU` Fil tuzağı | 19/19 | 19/19 | yok | evet | ders (#13) | – |
| `iEu3xT--f_k` Légal | 15/15 | 15/15 | yok | evet | önce zaman aşımı, sonra 2. yanıtta eksik metin; ikisi düzelince ders (#19) | hayır, biçim |
| `s_ED8vrQQlM` Lasker | 16/16 | 18/18 | yok | evet (ortak baş) | önce zaman aşımı; düzeltmeden sonra ders (#18) | – |
| `FTldqwrt504` Blackburne Shilling | 20/20 | 20/20 | yok | evet | `refute` boş: video doğru cevabı göstermiyor | evet, ders eksik kalırdı |
| `lWeIQd0_C_s` Englund | 16/16 | 16/16 | yok | evet | çürütmenin 9. yarım hamlesi `Qg5+` %5 kaybettiriyor | hamle için evet, bütün ders için hayır |
| `Ra7rMXzUCOI` Fried Liver | 17/17 | 17/17 | yok | hamleler aynı, hazırlık 13 / 15 yarım hamlede bitiyor | "hazırlık farklı" | hayır, biçim |
| `nH_fiqlLp2U` Stafford (çok tuzaklı) | 16/16 | 22/22 | yok | hayır, iki ayrı tuzağı seçtiler | "hazırlık farklı" | evet |

- **Eski çalışmalar (doğru hamleler bağımsız doğrulanmadı, orana girmez):** `FpHOKIZrO_Y` iki kez ikişer okundu, dördünde de aynı ana
  hat çıktı; 27 Aralık'ta yem yalnız %7 kaybettirdiği için, 28 Aralık'ta hazırlık 9 / 7 yarım hamlede bittiği için elendi.
  `MDiTbhtmSgA`'da ilk model yalnız `{"found": true}` döndürdü. `EP0oXPYJ2lU` hiç okunamadı (503, zaman aşımı). `W8xHXaAsjbg`'nin
  okuması silinmiş; kaydına göre aynı hamleyle başlayan iki hat yüzünden elendi (kural sonra düzeltildi).
- **Sonuç:** 8 videonun 8'inde, 16 okumanın 16'sında ana hat baştan sona doğru. Asıl kayıp okumada değil; zaman aşımı, eksik alan ve iki modelin aynı hattı farklı yerden
  kesmesinde. Örnek küçük ve ünlü tuzaklardan oluşuyor: modeller bu hatları ezberden de biliyor olabilir, az bilinen tuzakta oran düşebilir.
- **Değişiklik 1, yem yeri (`sameCut`, `curate.ts`):** bir okumanın hazırlığı ötekinin ana hattı boyunca aynı hamlelerle sürüyorsa ikisi
  aynı yerden kesilir. Önce erken, olmazsa geç yer denenir; hangisinin gerçek hata olduğuna Stockfish karar verir. Tek farklı hamle hâlâ eler.
- **Değişiklik 2, çürütme kuyruğu:** geç bir hamlesi denetimden geçmeyen doğru cevap atılmaz, sorunlu hamleden önce kesilir. İlk hamlesi
  kötüyse hat yine atılır. Atılan kısım ve farklı kesim PR raporunda yazar. **Eşikler ve istem değişmedi.**
- **Önce/sonra (aynı saklı okumalar, derinlik 16):** Englund, Fried Liver ve 28 Aralık'taki `FpHOKIZrO_Y` elenirken artık geçiyor; Nuh'un
  Gemisi ve Fil yine geçiyor; Stafford, Blackburne ve 27 Aralık'taki `FpHOKIZrO_Y` yine eleniyor. Légal, eksik metinler ilk okumadan
  tamamlanınca geçiyor. Canlı denenmedi: iş akışı yalnız `main`'de çalışır.
- **İstem sürümü 3 (zorunlu alanlar):** Blackburne yeniden okundu. Hamleler yine 20/20, iki model de videoda olmayan doğru cevabı
  uydurmadı, `refute`'u boş bıraktı. Böyle videolardan ders çıkması için doğru cevabı motorun vermesi gerekir; yapılmadı.
- **Kota:** ücretsiz katmanda model başına günde 20 istek var, yeniden denemeler de sayılır. Günde en çok 15 kadar video demektir.
- **Seçim ipucu:** tek tuzağı anlatan kısa video işe yarıyor. "10 tuzak" türü videolarda modeller farklı tuzak seçebiliyor.

### İlk dakika: tanıtım yerine bulmaca (2027-01-02)

- İlk girişte 5 adımlık tanıtım kendiliğinden açılmaz; menüdeki "Tanıtımı tekrar göster" ile açılır.
- Kişisel bulmacalar hazırlanırken (ölçüm: ilki yaklaşık 30 sn) Bugün ekranı paketten bulmaca önerir (`needsWarmup`).
  İlk kişisel bulmaca çıkınca normal plana döner.
- Bulmaca yokken gösterilen boş ekranlar da bulmaca paketine götürür.

### Video okuma zaman aşımı (2027-01-02)

- **Neden:** Node'un `fetch`'i yanıt başlığını en çok 300 saniye bekler (`UND_ERR_HEADERS_TIMEOUT`, kayıtta yalnız `fetch failed`).
  `generateContent` başlığı cevap hazır olana kadar gelmiyor; uzun okumalar bu yüzden düşüyordu.
- **Çözüm:** okuma isteği `scripts/lib/slowFetch.ts` (`node:https`) ile gider; `undici` paketi eklenmedi. Akış (SSE) seçilmedi:
  model düşünürken ilk parçanın 300 saniyeden önce geleceği belli değil.
- **Süre:** tek istek en çok 10 dakika; bütün okumalar 40 dakika (`READ_BUDGET_MS`, işin sınırı 45) ve kalan süre videolara eşit bölünür.
- Ağ hatası da 429/5xx gibi en çok iki kez yeniden denenir. Repo herkese açık olduğu için kayda yalnız hata kodu yazılır, mesaj yazılmaz.

### Bölüm seviyeleri (2027-01-02)

- **Seviye ile puan ayrı.** Seviye emeği gösterir, hiç düşmez: ipucusuz çözülen 5 yeni bulmaca = 1 seviye (`core/levels`). Puan gücü
  gösterir, yanlışta düşer. İkisi yan yana yazar. Kilit yok.
- **Sayılmayanlar:** tekrar gelen bulmaca ve ipucuyla çözülen bulmaca (ertesi gün tekrar gelir). İpucu aldıktan sonra yapılan yanlış yine
  yanlıştır. Oyun sonu dersi ipucuyla kazanılırsa "çözüldü" olmaz.
- **Bulmaca ve oyun sonu ayrı ilerler** (`packStats`, `endgameStats`). Paketteki "Oyun sonu" teması oyun sonu bölümüne, öteki temalar
  bulmacaya yazar. Oyun sonu ilk kez açılınca bulmaca puanından başlar. 7 temel ders "ara sınav" olarak sayılır, seviyeyi değiştirmez.
- **Açılışta seviye yok**, çünkü 18 varyasyon var: "Aklında 5/18". Yalnız "Kendin dene"de hatasız ve ipucusuz biten sayılır
  (`openingKnown`); eski "tamamlandı" işaretleri durur ama sayılmaz, çünkü rehberli öğrenmeyi de içeriyorlardı.
- **Sorular kolaylaştı:** yeni bulmaca puanın 190 altından seçilir (`EASIER_BY`). Elo hesabına göre beklenen doğru oranı %50 yerine %75.
  Gerçek oran kullanıcıyla ölçülmedi.
- **Yedek:** iki yeni alan, `packStats` gibi sürüm 2 içinde isteğe bağlı; eski dosyalar okunur. Birleştirmede seviye düşmez.

### Video okumada eksik alanlar (2027-01-02)

- **Neden:** yanıt şemasında yalnız `found` zorunluydu. Model başlık, açılış, fikir ve kural metinlerini atlayabiliyordu; ders
  hamleler karşılaştırılmadan eleniyordu (`iEu3xT--f_k`, ikinci okuma).
- **Çözüm:** hamle zamanı (`timestampSec`) dışında bütün alanlar zorunlu. Tuzak yoksa `found: false` ile metinler ve listeler boş
  gelir; `readDraft` o durumda yalnız `found`'a bakar. Kökte `anyOf` denenmedi: belgede yalnız alan düzeyinde örneği var.

### Android 0.2.0: paylaşım ve güncel veri (2027-01-02)

- **YouTube → Paylaş:** APK `text/plain` paylaşımını kabul eder. Capacitor web koduna yalnız linkleri bildirdiği için
  `MainActivity` metni `chesscoach://share?text=…` linkine çevirir; `ui/sharedVideo.ts` sitedeki `share_target` ile aynı
  yoldan okur. Son uygulamalardan yeniden açılan ya da geri yüklenen etkinlik eski paylaşımı tekrar sormaz. Yeni eklenti yok.
- **Dersler ve kanal listesi:** APK derlendiği günün dosyalarını taşır, bu yüzden sonradan yayınlanan ders uygulamada hiç
  görünmüyordu. Uygulama dersleri siteden, kanal listesini `main`'deki `config/video-lessons.json`'dan okur
  (`db/siteData.ts`); internet yoksa son kopyayı, o da yoksa paketteki dosyayı kullanır. Bilmediği bir biçim gelirse eskisi
  kalır. Site derlemesinde bu kod yoktur. Bulmaca paketleri pakettekiyle kalır.

### Çocuk modu (2027-01-02)

- **Ayrı profil, aynı uygulama:** `#/kids` altında, kullanıcı adı istemez. İlerleme Dexie v6 `kidProgress` tablosundadır,
  yetişkin kayıtlarına dokunmaz; yedek biçimi v3 (eski yedekler okunur). Birleştirmede iki cihazda kazanılanların hepsi
  kalır. Son profil hatırlanır: boş adresle açılınca çocuk modu gelir, çıkış başlık ekranından onayla yapılır.
- **Çekirdek (`src/core/kids`):** durak = `gör / kurcala / görevler`; görevler, doğru cevaplar ve süzgeçler veri, akış
  (`session.ts`, `question.ts`) saf fonksiyon. Her konumun çözümü, hamle sayısı ve tek cevaplılığı testlidir.
- **Tahmin düşünmekten kolay olmasın, ceza da olmasın:** Çayır'da taşa dokununca kareler parlamaz; ipucuyla ya da
  2. hatadan sonra parlar. Gidilemeyen kareye hamle yanlış sayılır, alış yapmayan geçerli hamle sayılmaz (taş geri döner).
  Seçim görevlerinde yanlıştan sonra taşların yeri değişir ve art arda iki doğru istenir; yol görevleri aynı tahtayla
  yeniden başlar. 3. hatada cevap gösterilir, çocuk oynar, soru sonda aynalanmış olarak döner.
- **"Biliyorum, atla":** 3 soru, hepsi ilk denemede; günde bir hak. Atlanan durak da günlük 3 yeni durağa sayılır.
  Üçüncü yıldız sonraki bir günde 2 soruyla; günde bir hak. Hak yalnız yanlış yapınca yanar, sayfa yenilemekle değil.
- **Piyon savaşı:** Vaşak hamlelerin yarısını rastgele, yarısını bir cevap ileriye bakarak oynar. Berabere kazanmak sayılmaz;
  ikinci turda fener yanar ve sonuç ne olursa olsun yol açılır.
- **Ekran:** ölçüler `--u` biriminden hesaplanır (`layout.ts`); tahtanın çevresinde `transform: scale` yoktur, yoksa sürüklenen
  taş parmaktan kayar. `squareRenderer` verilince `squareStyles` uygulanmaz; renkler `KidBoard` içinde çizilir.
- **Ses yok:** `ui/kids/voice.ts` cümle anahtarıyla ses dosyası bağlanacak yerdir; boş olduğu sürece dinle düğmesi görünmez.

### Çocuk modu, Nehir (2027-01-02)

- **`move` görevi:** tek hamle istenir, doğruluğu sonucundan gelir: `take` en çok kazandıran alış, `save` hiçbir şey
  kaybettirmeyen hamle. Yanlış hamle tahtada oynanır, Vaşak cezasını gösterir, sebep cümlesi o cevaptan hesaplanır. Alış
  istenen soruda taş almayan hamle ve gidilemeyen kare sayılmaz.
- **Değiş tokuş hesabı (`exchange.ts`):** değerler 1, 3, 3, 5, 9; iki taraf kârlı oldukça almayı sürdürür. Kendi hamle
  üreticisi (`attack.ts`) chess.js ile rastgele konumlarda karşılaştırılır.
- **Kimin nereye baktığı görünür:** kendi taşına dokununca gidebileceği kareler, Vaşak'ın taşına dokununca baktığı kareler
  yanar. Yalnız seçme sorularında varış taşı işaretlenmez. 2. hatadan sonra taşın kaybedileceği kareler kırmızıdır.
- **Çok hızlı yanlış:** art arda iki kez 2,5 saniyeden önce yanlış yapan, sonraki soruda önce tehlikeli taşı gösterir.
  Süre tahmindir, gerçek çocukla ayarlanacak.
- **Benzer sorular:** her görevin en az iki konumu var; alış sorularında doğru taşın türü de değişir.
- **Küçük oyunlar ortak:** `KidGame` arayüzü ve tek `GameScreen`; ikinci tur ve fener kuralı hepsinde aynı.
- **Taş toplama:** şah yok, 10'ar hamle, vezir olan piyon 8 puan. Son hamledeki alışveriş kârlı oldukça sürer.

### Çocuk modu, Orman (2027-01-02)

- **Şahlı görevler** `move` görevinin yeni amaçlarıdır: `check`, `checkTake`, `king`, `kingTake`, `escape`, `best`. Doğru
  hamleler testte chess.js'in yasal hamleleri ve şah bilgisiyle yeniden hesaplanır.
- **Şahını tehlikede bırakan hamle yanlış sayılır,** geri alınmaz; yoksa rastgele sürükleyerek geçilir. Taşın hiç
  gidemediği kare yine sayılmaz. Yarısı doğru hamle bunu söyler: "Şah çektin ama…", "Kurtuldun ama…".
- **Kırmızı ok her şahta görünür:** şah çeken her taştan şaha. "Gör"de, görevlerde ve küçük oyunlarda aynı hesap.
- **Şah avı:** bayrağı şah çeken taş kazanır (açarak şahta hamle yapan değil, şaha bakan). Son hamledeki şaha cevap
  beklenir. Vaşak hamlelerinin yarısını düşünür: bilgisayar denemesinde dikkatli %85 (85 oyun), bakmadan şah çeken %25
  (764), rastgele %3 (196) kazandı.

### Çocuk modu, Dağ (2027-01-02)

- **"Vaşak nasıl kurtulur?" ayrı bir görev türüdür (`rescue`):** çocuk kaçış karesine ya da yardım edebilecek taşa dokunur,
  kurtuluş yoksa "Mat!" / "Pat!" düğmesine basar. Her görevin iki konumu ters sonuçludur; hep aynı düğmeye basmak çözmez.
  Düğme, "Devam"ın yerinde durduğu için biraz geç çalışır.
- **İki hamlede mat (`then`):** ilk doğru hamleden sonra Vaşak oynar, soru sürer. Testte ilk hamlenin tek zorlayan hamle
  olduğu chess.js ile hesaplanır.
- **İpucunda kırmızı kare** mat görevlerinde pat olacak kareleri de gösterir.
- **Son kovalamaca:** 30 hamle, yalnız mat kazandırır. Bir taş gidince oyun sürer. Tekrar eden konum beraberlik değildir;
  tilki öbür taşı ya da şahı getirmeyi söyler. Vaşak alabildiğini alır, yoksa rastgele kaçar: bilgisayar denemesinde
  dikkatli %80 (104 oyun), bakmadan şah çeken %10 (4776), rastgele %2 (6129) mat etti.

### Çocuk modu, Kale (2027-01-02)

- **Orduyu dizme (`setup.ts`)** görevlerden önce gelen ayrı bir bölümdür: tilkiyle, aklından, Vaşak'ın karıştırdığı iki taşı
  bulma. Taşlar raftan dokunarak ya da sürükleyerek konur; kalınan tur kaydedilir.
- **Rok görevi (`castle`):** çocuk ya şahıyla rok yapar ya da roku bozan taşa dokunur. Aynı soruda iki cevap da çıkabildiği
  için hep rok denemek çözmez. Kendi taşına dokunmak yalnız "rok yap" denen görevlerde sayılmaz. Rok konumları aynalanmaz
  (kısa ve uzun taraf yer değiştirir). Rokun olup olmadığı testte chess.js'in rok haklarıyla hesaplanır.
- **İlk maç (`match.ts`):** tam kurallı oyun chess.js'ten gelir, geçerken alma iki tarafta da yok, piyon hep vezir olur.
  Kayıt hamle listesidir; her hamleden sonra yazılır, yarıda kalan maç sürer.
- **Vaşak ilk maçta Stockfish kullanmaz:** hamlelerinin %40'ını düşünür (öndeyken %15), kalanını rastgele oynar; ilk 10
  hamlede mat etmez. Bilgisayar denemesinde hamlelerinin %70'ini düşünen çocuk %77 (35 maç), yarısını düşünen %50 (30), rastgele
  oynayan %0 (33) mat etti.
- **Yardım sayılı:** 5 fener (Vaşak'ın baktığı kareler), 3 geri alma; kaybedilen maç da geri alınabilir. 30. hamleden sonra 10
  puan geride kalan Vaşak teslim olmayı önerir, kabul etmek zorunlu değildir.
- **Yıldızlar:** bitirmek 1., kazanmak 2., bir daha kazanmak 3. yıldız. Kaybetmek de yolculuğu bitirir.

### Çocuk modu, deneme adresi (2027-01-02)

- **`?deneme`** yalnız geliştirme sunucusunda çalışır (`npx vite --host`, sonra `/Chess-Coach/?deneme#/kids`): bütün yerler açık
  gelir, kayıt okunmaz ve yazılmaz. Yayındaki sitede bu kapı yoktur.
- Her yeri açan bir yedek dosyası gerçek kayda yüklenmemeli: geri yükleme birleştirir, biten durak bitmemiş olmaz.

### Çocuk modu, "Çocuğun yolculuğu" (2027-01-02)

- **Büyükler için ekran (`#/journey`):** çocuğun ne kadar oynadığı, nerede takıldığı, nerede sıkılmış olabileceği. Ana
  sayfadan ve telefonda Ayarlar'dan açılır. Çocuk modundaki hiçbir ekran buraya bağlanmaz, bu işaretleri ya da kayıt
  tutulduğunu göstermez. Kayıt yalnız bu cihazdadır; dışarı ancak "Özeti paylaş" ya da yedek dosyasıyla çıkar.
- **Kayıt (`visits.ts`, tablo `kidVisits`, Dexie 7):** her ziyaret bir satırdır. Ne kazanıldığı `progress.ts`'te kalır, burada
  yalnız nasıl geçtiği durur. En çok 400 ziyaret, soru başına en çok 3 yanlış hamle tutulur. Yanlış hamle konumuyla yazılır ki
  dersler değişse de okunabilsin. Yalnız bakıp çıkmak ziyaret sayılmaz.
- **Oynanan süre:** dokunuşların arası toplanır, bir dakikadan uzun aralığın yalnız ilk dakikası sayılır. Uygulama arkadayken
  saat durur.
- **İşaretler (`signals.ts`, eşikler `SIGNALS`'ta):** en çok bir işaret. "Takıldı" ölçülür (yavaş yanlış, ipucu, kazanılamayan iki
  tur), "Sıkılmış olabilir" tahmindir (yarıda bırakma, art arda bakmadan yanlış, uzun dalmalar) ve adında hep "olabilir" durur.
  İkisi de varsa "Takıldı" yazılır. Az veride işaret yoktur. Eğlence için tekrar ve üçüncü yıldız süreye girer, işarete girmez.
  Eşikler tahminidir; gerçek kullanımla ayarlanacak.
- **Yedek sürümü 4:** ziyaretler de taşınır. Aynı ziyaret iki cihazda varsa uzun olanı kalır.

### Çocuk modu, ses altyapısı (2027-01-02)

- **Ses dosyası henüz yok; yeri hazır.** `npm run kids:lines -- <dosya.json>` okunacak cümleleri listeler, `npm run voice --
  <klasör>` oradaki mp3'leri `public/voice/tr`'ye koyar ve `index.json`'u yazar. Dosya adı cümlenin kimliğidir
  (`task.takeFree.mp3`). Kaydı olmayan cümle yalnız yazıyla kalır; hiç kayıt yokken dinle düğmesi ve ses ayarı görünmez.
- **Kayıt metniyle eşleşir:** `index.json` her dosyanın hangi metni okuduğunu tutar. Cümle sonradan değişirse eski kayıt çalmaz;
  aynı metinli cümleler tek kaydı paylaşır. İçinde değişken olan iki cümle okunmaz.
- **Ne zaman okunur (`spoken.ts`):** yeni görevde başlık ve tilkinin cümlesi, sonra yalnız değişen cümle. Yeni cümle eskisini
  keser. Her hamlede gelen "Vaşak düşünüyor" ve "Sıra sende" kendiliğinden okunmaz; rakibin taşına bakıp dönünce soru yeniden
  okunmaz. "Gör" bölümünde sonraki cümle okunanın bitmesini bekler.
- **İlk yükleme ağırlaşmaz:** sesler ön önbelleğe girmez. Liste çocuk modu açılınca gelir, kalan sesler arkada tek tek
  `kid-voice` önbelleğine iner; sonra internetsiz de çalar. Mobil bağlantıda ve veri tasarrufunda yalnız gereken ses iner.
- **Dokunmadan ses vermeyen tarayıcılar:** tek bir ses öğesi kullanılır, ilk dokunuşta sessiz bir parça çalıp izin alır,
  bekleyen cümleyi ardından okur.

### Çocuk modu, oyun hissi (2027-01-02)

- **Kalıcı kayıt (`keep.ts`):** çocuk modu açılınca tarayıcıdan kaydı silmemesi istenir. Söz vermezse yalnız büyüklerin ekranı
  "ara sıra yedek al" der; çocuğa bir şey yazılmaz. Yedek kutusu bu ekranda hep durur, çünkü Chess.com adı girilmemiş bir
  tablette yedeğe giden başka yol yoktur.
- **Yalnız gerçek hamle kayar:** tahta, aynı cins taşı yeni yerinde görünce kaydırır. Hamleyle gelmeyen her yeni konum bu
  yüzden `KidBoard`'a yeni bir `key` verir.
- **Oyun sesleri (`kids/sounds.ts`, `boardSound.ts`):** taş, alma, şah, doğru, yanlış, yıldız ve durak sonu. Yanlışın sesi tek ve
  yumuşaktır. Tilki konuşurken sesler kısılır. Tilkinin sesi ve oyun sesleri ayrı ayrı kapanır; ikisi de ana uygulamanın ses
  ayarından bağımsızdır. Dokunmadan önce çalınamayan ses sonraya bırakılmaz, atılır.
- **Ordu rafı (`army.ts`):** hikâyenin yerine geçer, ayrı slayt yoktur. Haritadaki altı yuva baştan boş görünür; ilk dört durak
  taşlarını getirir, 16. durakta aynı ordu dizilir. Raf kayda yazılmaz, biten duraklardan hesaplanır.
- **"Kaleye vardın" ekranı:** ilk maç ilk kez bitince, sonra yalnız yeni bir yıldız gelince açılır. Kaybeden de yolu bitirmiş
  sayılır; cümle kazandığını söylemez. Ana düğme haritada yıldızı eksik ilk durağa götürür.

### Çocuk modu, küçülen soru ve büyüklere not (2027-01-02)

- **Küçülen soru (`shrink.ts`):** cevabı gösterilen soru sona gidip dönünce önce küçük hâli gelir: iki hamlelik matta yalnız son
  hamle, tek cevaplı hamle sorularında ilgisiz taşlar çıkmış konum. Kalan her hamle önceki sözle ve aynı karşılıkla yanlış
  kalmalıdır; şahlar, çözümün taşları ve cezalandıran taşlar çıkmaz. En az iki taş çıkmalı, ya da bir
  taş çıkınca en çok beş taş kalmalıdır; yoksa soru eskisi gibi döner. Dokunarak cevaplanan sorular, yürüyüşler ve rok küçültülmez.
- Küçük soru en çok iki kez gelir, sonra bütünü gelir. İçindeki yanlış sayılmaz; yıldız ve ipucu hesabı değişmez. Her küçük
  sorunun cevabı testte yalnız chess.js ile yeniden bulunur.
- **Büyüklere not (`advice.ts`):** yalnız "Takıldı" işaretli durakta, aynı türden en az iki yavaş yanlış varsa: ne görmüyor
  olabileceği, sorulacak tek soru, kurulacak tek konum. Hızlı yanlıştan sonuç çıkmaz, söz hep "olabilir" der. Bunun için
  ziyaret kaydındaki her yanlışa tilkinin sözü, konum numarası ve hızlı olup olmadığı eklendi (isteğe bağlı alanlar, yedek
  sürümü aynı).
- **Soru kodu (`pick.ts`):** "6-52" = durak, görev, konum. Bağlantılara başka bir şey girmez; olmayan soru sessizce atılır.
  `#/kids/look/<kod>` soruyu çocuğun gördüğü gibi açar, hiçbir kayıt okumaz ve yazmaz, cihazı çocuk moduna çevirmez.
- Ses kaydı varsa büyüklerin ekranı tilkinin sesinin yapay zekâ ile üretildiğini yazar.

### Çocuk modu, meydan okuma (2027-01-02)

- Büyükler "Çocuğun yolculuğu" ekranında çocuğun açtığı bir durağı seçer; en çok üç soru bir bağlantı ve kısa kod olur
  (`#/kids/challenge/6-52-31`, biçim `pick.ts`'teki soru kodu). Serbest yazı yoktur; olmayan, fazla ya da çocuğun açmadığı
  duraktan gelen sorular sessizce atılır.
- Çocuğun haritasında yalnız küçük bir bayrak çıkar, oyunu bölmez. Aynı anda tek meydan okuma bekler, yenisi eskisinin yerine
  geçer. Çocuk istemezse kapatır; yıldız vermez, ziyaret kaydına ve takip ekranına girmez.
- Bekleyen kod `localStorage`'da durur (`chess-coach:kid-challenge`), yedeğe girmez. Bağlantıyı açan telefon çocuk moduna
  çevrilmez.

### Çocuk modu, tilkinin sesi (2027-01-02)

- Kayıtlar VoxCPM2 (`openbmb/VoxCPM2`, Apache-2.0) ile üretildi; yapay zekâ sesidir, gerçek bir kişinin sesi değildir. Bu,
  README'de ve kayıt varken büyüklerin ekranında yazar.
- Yalnız Türkçe vardır; İngilizcede ses düğmesi görünmez. "Pat tuzağı" durağının adı anlaşılır çıkmadığı için kaydı yoktur,
  yazıyla kalır.
- Daha iyi bir kayıt gelince aynı adla bir klasöre konup `npm run voice -- <klasör>` çalıştırılır; değişen dosyanın özeti
  adresinde olduğu için cihazlardaki eski kayıt kendiliğinden yenilenir.

### Çocuk modu: hata avı düzeltmeleri (2027-01-02)

- **Cihaz ne zaman çocuk modunda açılır:** yalnız başlık ekranından ileri gidilince hatırlanır; kendi oyunlarının bir
  sayfası açılınca unutulur. Başlığa bakıp geri dönmek cihazı bağlamaz.
- **Gösterilemeyen sayfadan yönlendirme** `redirect` ile yapılır (geçmişte o sayfanın yerini alır); `navigate` ile
  yapılırsa geri tuşu döngüye girer.
- **Yıldız son doğru cevapta kaydedilir,** "Devam" beklenmez.
- **Sorunun sözüne uyan her cevap kabul edilir:** `stops/answers.test.ts` bunu bütün konumlarda chess.js ile denetler.
  Yeni bir "dokun" sorusu eklenince sözünün anlamı oraya yazılır.
- **Taş toplamada son hamleden sonra** takasın değeri yalnız o karedeki alışlarla ölçülür.

### Çocuk modu: benzer uygulamalardan alınanlar (2027-01-02)

- **Eski soruları tekrar** yalnız çocuk isteyince: yıldız, kayıt, bildirim ve yanıp sönen düğme yok (`core/kids/review.ts`).
- **Taş kartı** dersin kendi sahnelerinden kesilir (`core/kids/cards.ts`); yeni cümle ve ses istemez.
- **"Bir büyüğüne göster"** cümlesi yalnız yeni taş gelmeyen durakların sonunda.
- Seri, can, günlük kota, süreli yarış ve sıralama alınmadı.

### Günlük video taraması (2027-01-02)

- **Ne değişti:** kanallara haftada bir değil her gün 05:17 UTC'de bakılır. Neden: yeni video en çok bir gün bekler ve günlük
  ücretsiz kota (model başına 20 istek) boşa gitmez. Yeni video yoksa yalnız `find` çalışır; anahtarı gören `read` işi hiç başlamaz.
- **Günlük sınır 3 video** (`maxVideosPerDay`, eski adı `maxVideosPerRun`). Aynı gün ikinci kez çalışırsa o gün okunanlar düşülür.
  Linkle istenen video sınıra takılmaz ama sayılır. 3 video en az 6 istek demektir, yeniden denemelerle birlikte kotanın altında kalır.
- **Aynı video iki kez okunmaz:** ders çıkmayan video iz bırakmıyordu; günlük taramada 14 gün boyunca her gün yeniden okunurdu.
  Okunanlar `read-log.json`'da tutulur (`scripts/lib/readLog.ts`) ve Actions önbelleğiyle bir çalışmadan ötekine geçer. Okunamayan
  video (servis meşgul, zaman aşımı) bir kez daha denenir; kota dolduysa (429) hak harcanmaz.
  - Neden önbellek: dosyayı repoya yazmak `main`'e yazma yetkisi ya da her gün bir PR isterdi. Önbellek 7 gün kullanılmazsa
    silinir, günlük çalışma onu canlı tutar. Silinirse en kötü ihtimalle son 14 günün videoları bir kez daha okunur; yayındaki ve
    PR'ı açılmış videolar yine atlanır.
- **Aynı ders için ikinci PR açılmaz:** tarama bütün `video-ders/` dallarını atlar. Linkle istekte yalnız açık PR'a bakılır
  (`find` işine `pull-requests: read` eklendi), böylece kapatılmış bir ders yeniden istenebilir.
- Zamanlanmış iş akışını GitHub, repoda 60 gün hareket olmazsa kendiliğinden kapatır; Actions sayfasından yeniden açılır.
- Canlıda denenmedi: iş akışı yalnız `main`'de çalışır.
