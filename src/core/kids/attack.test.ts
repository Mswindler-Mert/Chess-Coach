import { Chess, type Color, type Square } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { attackersOf, attacks, checkersOf, inCheck, safeMoves, wayMoves, waysFrom } from './attack'
import { place, SQUARES, toFen, type Placement } from './board'
import { seeded } from './testRandom'

function randomBoard(random: () => number): Placement {
  const board: Placement = {}
  const put = (piece: string) => {
    const free = SQUARES.filter(
      (s) => !board[s] && !(piece[1] === 'P' && (s[1] === '1' || s[1] === '8')),
    )
    board[free[Math.floor(random() * free.length)]!] = piece
  }
  put('wK')
  put('bK')
  for (let i = 0; i < 10; i++) {
    put(`${random() < 0.5 ? 'w' : 'b'}${'QRBNP'[Math.floor(random() * 5)]}`)
  }
  return board
}

describe('moves and attacks', () => {
  it('agree with chess.js on random positions', () => {
    const random = seeded(7)
    for (let i = 0; i < 150; i++) {
      const board = randomBoard(random)
      for (const color of ['w', 'b'] as Color[]) {
        const chess = new Chess(toFen(board, color), { skipValidation: true })
        const theirs = chess
          .moves({ verbose: true })
          .filter((m) => (!m.promotion || m.promotion === 'q') && m.captured !== 'k')
          .map((m) => m.from + m.to)
        const ours = safeMoves(board, color)
          .filter((m) => board[m.to]?.[1] !== 'K')
          .map((m) => m.from + m.to)
        expect(ours.sort()).toEqual(theirs.sort())
        expect(inCheck(board, color)).toBe(chess.isCheck())
        for (const square of SQUARES) {
          expect(attackersOf(board, square, color).sort()).toEqual(
            chess.attackers(square, color).sort(),
          )
        }
      }
    }
  })

  it('sees friends as protected and stops behind the first piece', () => {
    const board = place('Ra1 Pa3 Kc1', 'Pa5')
    expect(attacks(board, 'a1')).toEqual(['b1', 'c1', 'a2', 'a3'])
    expect(waysFrom(board, 'a1')).toEqual(['b1', 'a2'])
    expect(waysFrom(board, 'h8')).toEqual([])
  })

  it('keeps moves that leave the king in danger apart from the allowed ones', () => {
    const board = place('Kg1 Pf2 Ph2', 'Re1')
    const to = (moves: { from: Square; to: Square }[]) =>
      moves.filter((m) => m.from === 'g1').map((m) => m.to)
    expect(to(wayMoves(board, 'w')).sort()).toEqual(['f1', 'g2', 'h1'])
    expect(to(safeMoves(board, 'w'))).toEqual(['g2'])
    expect(checkersOf(board, 'w')).toEqual(['e1'])
    expect(checkersOf(place('Ra1'), 'w')).toEqual([])
  })
})
