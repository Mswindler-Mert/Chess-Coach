import { Chess, type Square } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { place, play, SQUARES, toFen, type Placement } from './board'
import { castleWays } from './castle'
import { seeded } from './testRandom'

/** Castling as chess.js sees it, with king and rooks that have not moved. */
const allowed = (board: Placement): string[] => {
  const rights = (board.h1 === 'wR' ? 'K' : '') + (board.a1 === 'wR' ? 'Q' : '')
  const fen = toFen(board).replace(' w - ', ` w ${rights || '-'} `)
  return new Chess(fen, { skipValidation: true })
    .moves({ verbose: true })
    .filter((m) => m.isKingsideCastle() || m.isQueensideCastle())
    .map((m) => m.to)
    .sort()
}

describe('castling', () => {
  it('agrees with chess.js on random positions', () => {
    const random = seeded(5)
    const free = SQUARES.filter((s) => !['a1', 'e1', 'h1'].includes(s))
    const pieces = ['wB', 'wN', 'wP', 'bB', 'bN', 'bR', 'bQ', 'bP']
    let possible = 0
    for (let round = 0; round < 600; round++) {
      const board = place('Ke1 Ra1 Rh1')
      for (let n = 0; n < 1 + random() * 5; n++) {
        const square = free[Math.floor(random() * free.length)]!
        const piece = pieces[Math.floor(random() * pieces.length)]!
        if (piece[1] === 'P' && '18'.includes(square[1]!)) continue
        board[square] = piece
      }
      const ways = castleWays(board)
        .filter(({ bar }) => !bar)
        .map(({ move }) => move.to)
      expect(ways.sort()).toEqual(allowed(board))
      possible += ways.length
    }
    expect(possible).toBeGreaterThan(100)
  })

  it('names the reason and the piece', () => {
    const bar = (white: string, black = '') => {
      const way = castleWays(place(white, black))[0]!
      return [way.bar, way.by[0]?.from]
    }
    expect(bar('Ke1 Rh1')).toEqual([null, undefined])
    expect(bar('Ke1 Rh1 Bf1')).toEqual(['between', 'f1'])
    expect(bar('Ke1 Ra1 Nb1')).toEqual(['between', 'b1'])
    expect(bar('Ke1 Rh1', 'Re8')).toEqual(['check', 'e8'])
    expect(bar('Ke1 Rh1', 'Rf8')).toEqual(['through', 'f8'])
    // The rook may pass a square the lynx looks at, and may be looked at itself.
    expect(bar('Ke1 Ra1', 'Rb8')).toEqual([null, undefined])
    expect(bar('Ke1 Rh1', 'Rh8')).toEqual([null, undefined])
  })

  it('needs the king at home and a rook in the corner', () => {
    expect(castleWays(place('Ke2 Rh1'))).toEqual([])
    expect(castleWays(place('Ke1 Rh2'))).toEqual([])
    expect(castleWays(place('Ke1 Nh1'))).toEqual([])
  })

  it('takes the rook along when it is played', () => {
    const go = (to: Square) => play(place('Ke1 Ra1 Rh1'), { from: 'e1', to })
    expect(go('g1')).toEqual(place('Kg1 Ra1 Rf1'))
    expect(go('c1')).toEqual(place('Kc1 Rd1 Rh1'))
    expect(go('f1')).toEqual(place('Kf1 Ra1 Rh1'))
  })
})
