import { describe, expect, it } from 'vitest'
import type { MoveComment } from '../core/analysis/moveComment'
import { formatMoveComment } from './moveComment'

const KINDS: MoveComment['kind'][] = [
  'checkmate',
  'back-rank-mate',
  'missed-back-rank-mate',
  'allowed-back-rank-mate',
  'missed-mate',
  'walked-into-mate',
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
  'blew-winning-position',
  'pawn-structure',
  'tempo-loss',
  'material-loss',
  'time-pressure',
  'inaccuracy',
  'mistake',
  'blunder',
  'material-gain',
  'best-move',
]

describe('formatMoveComment (Turkish)', () => {
  it('writes a short sentence for every kind, with no unfilled placeholders', () => {
    for (const kind of KINDS) {
      const text = formatMoveComment({
        kind,
        tone: 'bad',
        piece: 'n',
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
