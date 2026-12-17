import { describe, expect, it } from 'vitest'
import { explainMistake } from '../core/analysis/coachExplain'
import { describeMove } from '../core/analysis/explainMove'
import { t, setLanguage } from '../i18n'
import {
  formatBestReason,
  formatErrorPattern,
  formatLineComparison,
  formatMoveAction,
  formatMoveBadge,
  formatPlayedReason,
  formatPlayedSentence,
  trAtSquare,
  trToSquare,
} from './moveText'

describe('moveText', () => {
  it('applies Turkish square suffixes naturally', () => {
    expect(trAtSquare('a2')).toBe('a2’deki')
    expect(trAtSquare('d5')).toBe('d5’teki')
    expect(trAtSquare('f6')).toBe('f6’daki')
    expect(trToSquare('f6')).toBe('f6’ya')
    expect(trToSquare('e4')).toBe('e4’e')
    expect(trToSquare('a2')).toBe('a2’ye')
  })

  it('turns castling and captures into plain Turkish and English', () => {
    const castleFen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4'
    const castle = describeMove(castleFen, 'e1g1')!
    expect(formatMoveAction(castle, 'tr')).toBe('kısa rok yapmak (O-O)')
    expect(formatMoveAction(castle, 'en')).toBe('castle kingside (O-O)')

    const capFen = '3qk3/8/8/3n4/4B3/8/8/4K3 w - - 0 1'
    const cap = describeMove(capFen, 'Bxd5')!
    expect(formatPlayedSentence(cap, 'tr')).toBe('Filinle d5’teki atı aldın (Bxd5).')
    expect(formatPlayedSentence(cap, 'en')).toBe(
      'You took the knight on d5 with your bishop (Bxd5).',
    )
    expect(formatMoveBadge(cap, 'tr')).toBe('♝ Fil × d5')
    expect(formatMoveBadge(castle, 'tr')).toBe('♚ Kısa rok')
  })

  it('produces concrete Turkish coaching sentences for a hanging piece', () => {
    const fen = 'r1bqkbnr/ppp2ppp/2n5/4p3/2B5/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 5'
    const coaching = explainMistake({
      fen,
      color: 'white',
      playedUci: 'c4d5',
      bestUci: 'e1g1',
      afterPlayedPv: ['d8d5'],
      motifs: ['hanging-piece'],
    })!
    expect(formatBestReason(coaching.best.move, coaching.best.reason, 'tr')).toContain('Kısa rok')
    const played = formatPlayedReason(coaching, 'tr')
    expect(played).toContain('d5’teki')
    expect(played).toContain('veziri')
  })

  it('renders concrete PV loss, defense, threat-blocking, and non-generic position text in TR & EN', () => {
    // 1. Defends-piece + pawn loss
    const defFen = '4k3/8/5n2/8/4P3/8/8/1N2K3 w - - 0 1'
    const defCoach = explainMistake({
      fen: defFen,
      color: 'white',
      playedUci: 'e1f2',
      bestUci: 'b1c3',
      bestPv: ['b1c3', 'f8b4'],
      afterPlayedPv: ['f6e4', 'f2e3'],
      motifs: [],
    })!
    expect(
      formatBestReason(defCoach.best.move, defCoach.best.reason, 'tr', defCoach.best.pvOutcome),
    ).toContain('e4’teki piyonunu koruyor')
    expect(
      formatBestReason(defCoach.best.move, defCoach.best.reason, 'en', defCoach.best.pvOutcome),
    ).toContain('defends your pawn on e4 from c3')
    expect(formatPlayedReason(defCoach, 'tr')).toContain('e4’teki piyonun düşüyor (-1 puan')
    expect(formatPlayedReason(defCoach, 'en')).toContain('your pawn on e4 drops (-1')

    // 2. Blocks-threat + pin targets
    const pinFen = 'rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4'
    const pinCoach = explainMistake({
      fen: pinFen,
      color: 'white',
      playedUci: 'a2a3',
      bestUci: 'h2h3',
      bestPv: ['h2h3', 'g8f6'],
      afterPlayedPv: ['c8g4', 'f1e2'],
      motifs: ['allowed-pin'],
    })!
    expect(formatBestReason(pinCoach.best.move, pinCoach.best.reason, 'tr')).toContain(
      'h3 karesinden g4 karesini kontrol ederek',
    )
    expect(formatBestReason(pinCoach.best.move, pinCoach.best.reason, 'en')).toContain(
      'controls g4 from h3 to neutralize the pin threat',
    )
    expect(formatPlayedReason(pinCoach, 'tr')).toContain('f3’teki atını arkadaki d1’deki vezirine')
    expect(formatPlayedReason(pinCoach, 'en')).toContain(
      'pinning your knight on f3 to your queen on d1',
    )

    // 3. Position fallback has no generic cliché and general tip is concise
    const posFen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 5'
    const posCoach = explainMistake({
      fen: posFen,
      color: 'white',
      playedUci: 'a2a3',
      bestUci: 'h2h3',
      bestPv: ['h2h3', 'd7d6', 'e1g1'],
      afterPlayedPv: ['c8g4'],
      motifs: [],
    })!
    const trBest = formatBestReason(posCoach.best.move, posCoach.best.reason, 'tr')
    const enBest = formatBestReason(posCoach.best.move, posCoach.best.reason, 'en')
    expect(trBest).not.toContain('Taşlarını güvende tutup konumunu güçlendiriyor')
    expect(trBest).toContain('Kısa rok')
    expect(enBest).not.toContain('keeps your pieces safe and improves your position')
    expect(enBest).toContain('Castle kingside')

    expect(t('coach.tip.general')).not.toContain('3 şeye bak')
    setLanguage('en')
    try {
      expect(t('coach.tip.general')).not.toContain('check 3 things')
    } finally {
      setLanguage('tr')
    }
  })
})

describe('formatLineComparison', () => {
  // Nxd5 Bxd1 Rxd1 (level) vs Qxf3? Qxf3 gxf3 Nd4! Rd1 Nxc2 from a real puzzle.
  const fen = 'r3k2r/ppp2ppp/2nb4/3qp3/8/2NP1b2/PPP2PPP/R1BQR1K1 w kq - 0 10'
  const coaching = explainMistake({
    fen,
    color: 'white',
    playedUci: 'd1f3',
    bestUci: 'c3d5',
    bestPv: ['c3d5', 'f3d1', 'e1d1', 'e8c8', 'd5e3', 'd8d7', 'c1d2', 'h8d8'],
    afterPlayedPv: ['d5f3', 'g2f3', 'c6d4', 'e1d1', 'd4c2', 'a1b1', 'c2d4'],
    motifs: ['missed-free-piece'],
  })!

  it('explains the difference in Turkish', () => {
    const text = formatLineComparison(coaching.comparison!, 'tr')
    expect(text.bestResult).toBe('taşlar eşit')
    expect(text.playedResult).toBe('1 puan geridesin')
    expect(text.reasons).toEqual([
      'İki yolda da vezirler değişiyor; fark sonrasında çıkıyor.',
      'Kilit hamle ♞ At → d4 (Nd4): rakip aynı anda f3’teki piyonuna ve c2’deki piyonuna saldırıyor ve hepsini koruyamazsın.',
      'Ardından ♞ At × c2 (Nxc2) ile c2’deki piyonunu alıyor.',
      'Şahının önündeki piyon duvarı bozuluyor; şahın açıkta kalıyor.',
      'f hattında çift piyonun oluşuyor: üst üste duran piyonlar birbirini koruyamaz, kolay hedef olur.',
    ])
  })

  it('says why the best capture is not free', () => {
    expect(formatBestReason(coaching.best.move, coaching.best.reason, 'tr')).toBe(
      'D5’teki veziri atınla almak (Nxd5) bedava değil: rakip de vezirini alır (Bxd1), sen de ♜ Kale × d1 ile geri alırsın. Sonuçta 3 puan kazanıyorsun: taşlar eşit.',
    )
  })

  it('gives nothing when there is nothing concrete to say', () => {
    const quiet = formatLineComparison(
      {
        ...coaching.comparison!,
        sharedTrade: 'q',
        playedDoubleAttack: null,
        playedLoss: null,
        structure: { doubledFiles: [], kingShieldOpened: false },
        materialGap: 0,
      },
      'tr',
    )
    expect(quiet.reasons).toEqual([])
  })
})

describe('formatErrorPattern', () => {
  const base = {
    key: 'k',
    puzzleIds: ['a', 'b', 'c', 'd'],
    count: 4,
    lastWeek: 2,
    mainTrigger: null,
  }

  it('names the lost piece and the taker in Turkish', () => {
    const text = formatErrorPattern(
      {
        ...base,
        signature: {
          motif: 'hanging-piece',
          piece: 'q',
          taker: 'n',
          trigger: 'quiet',
          phase: 'middlegame',
        },
        mainTrigger: { trigger: 'after-check', count: 3 },
      },
      'tr',
    )
    expect(text).toEqual({
      title: 'Bu hatayı 4 kez yaptın',
      detail: 'Vezirini rakibin atının alabileceği yerde bırakıyorsun.',
      note: 'Çoğu, rakip şah çektikten hemen sonra oluyor. Son 7 günde 2 kez.',
    })
  })

  it('describes a missed piece in English', () => {
    const text = formatErrorPattern(
      {
        ...base,
        lastWeek: 0,
        signature: {
          motif: 'missed-free-piece',
          piece: 'r',
          taker: null,
          trigger: 'quiet',
          phase: 'endgame',
        },
      },
      'en',
    )
    expect(text.detail).toBe("You don't take the opponent's rook when it is free.")
    expect(text.note).toBe('')
  })
})
