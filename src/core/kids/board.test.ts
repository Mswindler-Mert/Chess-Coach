import { describe, expect, it } from 'vitest'
import {
  legalMoves,
  mirrorBoard,
  movesFrom,
  place,
  play,
  shortestPath,
  toFen,
  whyNot,
} from './board'

describe('kids board', () => {
  it('reads a position and writes it as FEN', () => {
    expect(toFen(place('Ke1 Pa2', 'Ng8'))).toBe('6n1/8/8/8/8/8/P7/4K3 w - - 0 1')
    expect(() => place('Xa1')).toThrow('Bad piece')
    expect(() => place('Ra1', 'Na1')).toThrow('Two pieces')
  })

  it('moves pieces without any king on the board', () => {
    expect(movesFrom(place('Bb1', 'Ng6'), 'b1')).toContain('g6')
    expect(movesFrom(place('Ra1 Pa3'), 'a1')).not.toContain('a4')
  })

  it('turns a pawn into a queen and lists that move once', () => {
    const board = place('Pa7')
    expect(legalMoves(board)).toEqual([{ from: 'a7', to: 'a8' }])
    expect(play(board, { from: 'a7', to: 'a8' })).toEqual({ a8: 'wQ' })
  })

  it('mirrors left and right', () => {
    expect(mirrorBoard(place('Ra1', 'Ng6'))).toEqual({ h1: 'wR', b6: 'bN' })
  })

  it('finds the shortest way, also over several goals', () => {
    expect(shortestPath(place('Ng1'), 'g1', ['g4'])).toHaveLength(3)
    expect(shortestPath(place('Ng1', 'Pf3 Be5'), 'g1', ['f3', 'e5'])).toEqual(['f3', 'e5'])
    expect(shortestPath(place('Bf1'), 'f1', ['h8'])).toBeNull()
    expect(shortestPath(place('Ng1'), 'g1', ['g4'], 2)).toBeNull()
  })

  it('tells a blocked way from a wrong kind of move', () => {
    const board = place('Ra1 Pa3', 'Pb4')
    expect(whyNot(board, 'a1', 'a5')).toBe('blocked')
    expect(whyNot(board, 'a1', 'b4')).toBe('shape')
    expect(whyNot(place('Pc4', 'Pc5'), 'c4', 'c5')).toBe('shape')
  })
})
