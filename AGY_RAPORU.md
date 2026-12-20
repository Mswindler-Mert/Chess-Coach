# AGY Raporu — `feat/gece-iyilestirme`

**Tarih:** 2026-12-20
**Dal:** `feat/gece-iyilestirme` (kaynak: `themes-v3`, `main`'e birleştirilmedi)
**Kapsam:** Tamamen yerel, dış servis ve yeni bağımlılık gerektirmeyen 2 yüksek değerli iyileştirme
**Model Dağılımı:**

- **İş 1 (Soğuk Açılış & CPU Hot-Path Hızlandırma):** Gemini Carbon (High)
- **İş 2 (Türkçe Taktik & Oyun Sonu Açıklamaları):** Gemini Neon (High)
- **Bağımsız Test, Kod & Türkçe Kalite Denetimi:** Gemini Helium (High)

---

## 1. İş 1 — 1 Saniye Altı Soğuk Açılış & CPU Hot-Path Hızlandırma

### 1.1 CPU Sıcak Yolları (`hanging.ts`, `tactics.ts`, `motifs.ts`)

P7 sonrası ilk dolumda ve teşhis hesaplamalarında ana darboğaz olan statik takas (SEE) ve taktik tarama fonksiyonları davranış değişikliği olmadan yeniden yazıldı:

- **`src/core/analysis/hanging.ts`:** `staticExchange` ve `cheapestCapturer` her adımda tüm tahtanın yasal hamlelerini üretmek (`chess.moves({ verbose: true })`) yerine `chess.attackers(square, turn)` ile yalnızca hedef kareye saldıran taşları en ucuzdan pahalıya (`Ox88` kare sırası korunarak) tarar ve ortak `evaluateExchange` çekirdeğini paylaşır. `hangingPieces` çevrilmiş sıra FEN'ini yeniden kullanır.
- **`src/core/analysis/tactics.ts`:** `moveTactics` hamle başına 5 ayrı `new Chess()` kurulumu yerine iç tahta yardımcılarıyla (`forkTargetsOnBoard`, `lineTacticsOnBoard`, `discoveredAttacksFromBoards`) en fazla 2 `Chess` örneği oluşturur ve gereksiz `chess.fen()` serileştirmelerini kaldırır. `overloadedPieces` `chess.isAttacked` ve `enemyHasHeavy` ile kısa devre yapar.
- **`src/core/analysis/motifs.ts`:** `lineMaterialChange` materyali doğrudan `chess.board()` üzerinden hesaplar (`boardMaterialBalance`); alış/terfi içermeyen sessiz varyantlar ve boş hedef kareler sıfır tahsisli ön kontrolle hızlandırıldı.

#### CPU Kıyaslama Sonuçları (7 gerçek Chess.com fixture oyunu · 355 pozisyon · 348 hamle)

| İş Yükü                                                        |           Önce |         Sonra |           Hızlanma | Eşitlik Kontrolü                |
| -------------------------------------------------------------- | -------------: | ------------: | -----------------: | ------------------------------- |
| `hangingPieces` + `cheapestCapturer` (355 pozisyon, iki taraf) |     3328.04 ms |     533.66 ms | **6.24×** (-%84.0) | `totalHanging = 870` (bire bir) |
| `diagnoseGame` (7 gerçek oyun)                                 |      917.31 ms |     161.60 ms | **5.68×** (-%82.4) | `totalHungDiag = 65` (bire bir) |
| `moveTactics` (348 gerçek hamle)                               |       93.55 ms |      44.76 ms | **2.09×** (-%52.2) | %100 aynı çıktı                 |
| `tagGame` (7 oyun, %100 hata stres testi)                      |      317.12 ms |     277.89 ms | **1.14×** (-%12.4) | `totalTags = 305` (bire bir)    |
| **Toplam 7-oyun CPU geçişi**                                   | **4562.47 ms** | **973.15 ms** | **4.69× (-%78.7)** | **%100 aynı**                   |

### 1.2 Soğuk Açılış Paketi & İlk Çizim (`counts.ts`, `App.tsx`, `lazyPages.ts`, `vite.config.ts`)

- **`src/core/openings/counts.ts`:** `App.tsx`'in sadece toplam sayı için `OPENING_GUIDES` ve `TACTIC_LESSONS` verilerini ana pakete çekmesi kaldırıldı (`guides.test.ts` ve `tacticLessons.test.ts` sabitlerin güncel kaldığını test eder).
- **`src/ui/lazyPages.ts` & `src/ui/App.tsx`:** `OverviewPage` ve `GamesPage` tembel yüklemeye (`lazyPage`) geçirildi; `preloadAllPagesIdle` soğuk açılış çizimi ve IndexedDB okumalarıyla yarışmamak için `1200 ms` yerleşme gecikmesi (`IDLE_PRELOAD_SETTLE_MS`) ekledi.
- **`vite.config.ts`:** Vite 8 / Rolldown `codeSplitting` gruplarıyla (`react-vendor`, `dexie`, `chessboard`, `chess`) tüm `>500 kB` paket uyarıları ve derleme uyarıları tamamen giderildi.

#### Üretim Paketi Kıyaslaması (`npm run build` · Vite 8.3.8)

| Parça                        |         Önce (min / gzip) |      Sonra (min / gzip) | Değişim              |
| ---------------------------- | ------------------------: | ----------------------: | -------------------- |
| **`index-*.js` (ana giriş)** | **537.54 kB / 162.66 kB** | **83.50 kB / 24.62 kB** | **-%84.5**           |
| **`router-*.js` (çekirdek)** |     328.61 kB / 107.00 kB |    196.09 kB / 63.82 kB | -%40.3               |
| `react-vendor-*.js`          |          _(index içinde)_ |    218.75 kB / 68.27 kB | Ayrıştırılmış vendor |
| `dexie-*.js`                 |         _(router içinde)_ |     97.73 kB / 31.28 kB | Ayrıştırılmış vendor |
| `chessboard-*.js`            |          _(index içinde)_ |     72.28 kB / 21.39 kB | Ayrıştırılmış vendor |
| `chess-*.js`                 |         _(router içinde)_ |     34.78 kB / 11.64 kB | Ayrıştırılmış vendor |
| `OverviewPage-*.js`          |          _(index içinde)_ |      21.14 kB / 5.49 kB | Tembel parça         |
| `GamesPage-*.js`             |          _(index içinde)_ |      20.47 kB / 6.11 kB | Tembel parça         |
| **Vite >500 kB uyarısı**     |                   1 uyarı |             **0 uyarı** | Temiz                |

---

## 2. İş 2 — Türkçe Taktik & Oyun Sonu Açıklama İyileştirmeleri

### 2.1 Saf Oyun Sonu Koçu (`src/core/endgames/coach.ts` + `EndgamesPage.tsx`)

- **Saf satranç ilkeleri (`src/core/endgames/coach.ts`):** `hasDirectOpposition`, `isPassedPawn`, `isKingInPawnSquare` (hamle sırası + 2./7. yatay çift adım kuralı dahil), `kingEdgeDistance`, `rookCutOffBox`.
- **İpucu gerekçesi (`explainEndgameHint`):** `EndgamesPage`'de "İpucu al" tıklandığında sadece hamle etiketi yerine neden o hamlenin en iyisi olduğu 12 somut kategoride anlatılır (`checkmate`, `promotes-pawn`, `takes-opposition`, `enters-pawn-square`, `pushes-passed-pawn`, `captures-material`, `checks-from-behind`, `cuts-off-king`, `rook-behind-pawn`, `pushes-king-to-edge`, `activates-king`, `improves-position`).
- **Hamle sonrası geri bildirim (`explainEndgameMoveFeedback`):** Kullanıcının oyun sonu hamlesi sonrası Stockfish puan şeridine ek olarak somut koç notu gösterilir (hatada: `hung-piece`, `stalemate-risk`, `left-pawn-square`, `lost-opposition`, `blocked-passed-pawn`; iyi hamlede: `took-opposition`, `entered-pawn-square`, `pushed-passed-pawn`, `cut-off-king`, `activated-king`).
- **Test kapsamı (`src/core/endgames/coach.test.ts`):** 7 müfredat dersi (`queen-mate`, `two-rooks-mate`, `rook-mate`, `opposition`, `square-rule`, `lucena`, `philidor`) ve kenar durumları dahil 34 birim testi.

### 2.2 Türkçe Tek Satırlık Taktik & Oyun Sonu Yorumları (`moveComment.ts`, `ui/moveComment.ts`, `tr.ts` / `en.ts`)

- **Taktik hedef ayrıntıları & öneri hamlesi:** `allowed-fork`, `allowed-pin`, `allowed-skewer`, `discovered-attack` ve `overloaded-piece` yorumlarına artık `move: better` ("Daha iyisi: …") eklendi. PV'den çıkarılan hedef taş/karelerle (`targetPiece`, `doubleCheck`, `missed-free-piece` için `piece`+`square`) somut tek satırlık Türkçe yorumlar üretilir; PV boşsa mevcut genel metne güvenle düşer.
- **Oyun sonu yorumları:** `stalemate-blunder` (kazanırken pat yapmak), `allowed-promotion`, `missed-promotion` ve `passed-pawn-push` (en iyi hamleyle geçer piyon sürme) eklendi.
- **İki dil eşzamanlılığı:** Toplam 35 yeni anahtar hem `src/i18n/tr.ts` hem `src/i18n/en.ts` dosyalarına bire bir aynı yer tutucularla eklendi.

---

## 3. Helium Bağımsız Denetim Özeti ve Düzeltmeler

Helium denetimi sırasında tespit edilip doğrudan düzeltilen noktalar:

1. **Satranç kuralı düzeltmesi (`src/core/endgames/coach.ts`):** `tookDirectOpposition` içine `onlyKingsAndPawns` koruması eklendi; kale/vezir oyun sonlarında şahların karşı karşıya gelmesi artık yanlışlıkla "karşılık (opposition) alındı" olarak etiketlenmiyor (regresyon testi eklendi).
2. **Terfi yer tutucusu (`tr.ts` / `en.ts`):** `endgame.coach.hint.promotes-pawn` sabit `"vezire"` / `"queen"` yerine `{piece}` yer tutucusu kullanacak şekilde düzeltildi (alt terfiler doğru adlandırılır).
3. **Türkçe ifade cilalaması (`tr.ts`):** `endgame.coach.hint.takes-opposition` (`"yol vermek zorunda"`) ve `comment.missed-pin.detail` (`"{target} önünde açmaza alınabilirdi"`) doğal satranç Türkçesine uyarlandı.

---

## 4. Doğrulama Sonuçları

| Kontrol                       | Komut                                     | Sonuç                                                                                      |
| ----------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| Format (değişen tüm dosyalar) | `npx prettier --check <değişen dosyalar>` | **GEÇTİ** (23/23 dosya temiz; repo kökündeki git dışı `GUVENLIK_RAPORU.md`'ye dokunulmadı) |
| Lint                          | `npm run lint` (`oxlint`)                 | **GEÇTİ** (0 uyarı, 0 hata · 235 dosya)                                                    |
| Tip Kontrolü                  | `npm run typecheck` (`tsc -b --noEmit`)   | **GEÇTİ** (0 hata)                                                                         |
| Birim & Motor Testleri        | `npm test` (`vitest run`)                 | **GEÇTİ** (**80/80 dosya, 669/669 test** — önceki 618 testten +51 yeni test)               |
| Üretim Derlemesi + PWA        | `npm run build`                           | **GEÇTİ** (0 uyarı · 53 precache öğesi)                                                    |

## 5. Kural Uyumu

- `main` dalına merge **yapılmadı** (`feat/gece-iyilestirme` üzerinde kalındı).
- Canlı Supabase migration/deploy **yapılmadı** (tamamen yerel tarayıcı uygulaması).
- Force push **yapılmadı**; mevcut çalışma/geçmiş ezilmedi.
- Yeni npm bağımlılığı **eklenmedi**.
