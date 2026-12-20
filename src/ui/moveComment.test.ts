import { describe, expect, it } from 'vitest'
import type { MoveComment } from '../core/analysis/moveComment'
import type { EndgameHintKind, EndgameMoveNoteKind } from '../core/endgames/coach'
import { setLanguage } from '../i18n'
import { formatEndgameHint, formatEndgameNote, formatMoveComment } from './moveComment'

const KINDS: MoveComment['kind'][] = [
  'checkmate',
  'back-rank-mate',
  'missed-back-rank-mate',
  'allowed-back-rank-mate',
  'missed-mate',
  'walked-into-mate',
  'stalemate-blunder',
  'hanging-piece',
  'allowed-fork',
  'missed-fork',
  'allowed-pin',
  'missed-pin',
  'allowed-skewer',
  'missed-skewer',
  'discovered-attack',
  'overloaded-piece',
  'missed-free-piece',
  'allowed-promotion',
  'missed-promotion',
  'blew-winning-position',
  'pawn-structure',
  'tempo-loss',
  'material-loss',
  'time-pressure',
  'inaccuracy',
  'mistake',
  'blunder',
  'material-gain',
  'passed-pawn-push',
  'best-move',
]

const ENDGAME_HINT_KINDS: EndgameHintKind[] = [
  'checkmate',
  'promotes-pawn',
  'takes-opposition',
  'enters-pawn-square',
  'pushes-passed-pawn',
  'captures-material',
  'cuts-off-king',
  'checks-from-behind',
  'rook-behind-pawn',
  'pushes-king-to-edge',
  'activates-king',
  'improves-position',
]

const ENDGAME_NOTE_KINDS: EndgameMoveNoteKind[] = [
  'hung-piece',
  'stalemate-risk',
  'left-pawn-square',
  'lost-opposition',
  'blocked-passed-pawn',
  'took-opposition',
  'entered-pawn-square',
  'pushed-passed-pawn',
  'cut-off-king',
  'activated-king',
]

describe('formatMoveComment (Turkish)', () => {
  it('writes a short sentence for every kind, with no unfilled placeholders', () => {
    for (const kind of KINDS) {
      const text = formatMoveComment({
        kind,
        tone: 'bad',
        piece: 'n',
        targetPiece: 'q',
        square: 'f6',
        points: 3,
        before: 80,
        after: 30,
      })
      expect(text.length).toBeGreaterThan(5)
      expect(text.length).toBeLessThan(120)
      expect(text).not.toMatch(/[{}]/)
    }
  })

  it('writes short fallback sentences when tactical details are absent', () => {
    for (const kind of KINDS) {
      const text = formatMoveComment({
        kind,
        tone: 'bad',
        square: 'e',
        points: 3,
        before: 80,
        after: 30,
      })
      expect(text.length).toBeGreaterThan(5)
      expect(text.length).toBeLessThan(120)
      expect(text).not.toMatch(/[{}]/)
    }
  })

  it('produces the expected sample sentences', () => {
    expect(
      formatMoveComment({
        kind: 'hanging-piece',
        tone: 'bad',
        piece: 'b',
        square: 'd5',
        move: 'O-O',
      }),
    ).toBe('Asılı taş: fil (d5) karşılıksız kalıyor. Daha iyisi: O-O.')
    expect(formatMoveComment({ kind: 'hanging-piece', tone: 'bad' })).toBe(
      'Asılı taş: rakip karşılıksız taş alabilir.',
    )
    expect(formatMoveComment({ kind: 'blunder', tone: 'bad', before: 72, after: 18 })).toBe(
      'Büyük hata: kazanma şansı %72 → %18.',
    )
    expect(formatMoveComment({ kind: 'tempo-loss', tone: 'bad', piece: 'n' })).toBe(
      'Tempo kaybı: aynı at üst üste iki kez oynandı, gelişme yavaşladı.',
    )
    expect(
      formatMoveComment({
        kind: 'allowed-fork',
        tone: 'bad',
        piece: 'k',
        targetPiece: 'r',
        move: 'Rc1',
      }),
    ).toBe('Çatala düşüldü: şah ve kale aynı anda tehdit altında. Daha iyisi: Rc1.')
    expect(
      formatMoveComment({
        kind: 'allowed-pin',
        tone: 'bad',
        piece: 'n',
        square: 'f6',
        targetPiece: 'q',
      }),
    ).toBe('Açmaza düşüldü: at (f6), arkasındaki vezir yüzünden kıpırdayamıyor.')
    expect(
      formatMoveComment({
        kind: 'allowed-skewer',
        tone: 'bad',
        piece: 'k',
        targetPiece: 'r',
      }),
    ).toBe('Şişe düşüldü: şah kaçınca arkasındaki kale düşüyor.')
    expect(
      formatMoveComment({
        kind: 'discovered-attack',
        tone: 'bad',
        doubleCheck: true,
      }),
    ).toBe('Çifte şah: aynı anda iki taş birden şah çekiyor.')
    expect(
      formatMoveComment({
        kind: 'missed-free-piece',
        tone: 'bad',
        piece: 'n',
        square: 'd5',
        move: 'Nxd5',
      }),
    ).toBe('Bedava taş alınmadı: d5 karesindeki at karşılıksızdı. Daha iyisi: Nxd5.')
    expect(
      formatMoveComment({
        kind: 'passed-pawn-push',
        tone: 'good',
        square: 'd6',
      }),
    ).toBe('Geçer piyon sürüşü: d6 karesindeki piyon terfiye yaklaşıyor.')
  })

  it('does not append the better move to good comments', () => {
    expect(
      formatMoveComment({
        kind: 'material-gain',
        tone: 'good',
        piece: 'n',
        square: 'd5',
        move: 'x',
      }),
    ).toBe('Materyal kazancı: at (d5) kazanılıyor.')
  })
})

describe('formatEndgameHint and formatEndgameNote', () => {
  it.each(['tr', 'en'] as const)(
    'formats every hint and note in %s without placeholders',
    (lang) => {
      setLanguage(lang)
      try {
        for (const kind of ENDGAME_HINT_KINDS) {
          const text = formatEndgameHint({
            kind,
            piece: 'r',
            square: 'd4',
            targetSquare: 'h4',
            file: 'd',
            rank: '4',
          })
          expect(text.length).toBeGreaterThan(10)
          expect(text).not.toMatch(/[{}]/)
        }
        for (const kind of ENDGAME_NOTE_KINDS) {
          const text = formatEndgameNote({
            kind,
            piece: 'r',
            square: 'f5',
            targetSquare: 'h4',
          })
          expect(text.length).toBeGreaterThan(10)
          expect(text).not.toMatch(/[{}]/)
        }
      } finally {
        setLanguage('tr')
      }
    },
  )
})
