import { describe, expect, it } from 'vitest'
import { legalMoves, place } from './board'
import {
  dangerSquares,
  lynxPawnMove,
  pawnMoves,
  playPawnWar,
  startPawnWar,
  type PawnWar,
} from './pawnWar'

const key = (m: { from: string; to: string }) => m.from + m.to

/** A small repeatable random number generator. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

describe('pawn war', () => {
  it('starts with 16 moves for white', () => {
    const game = startPawnWar()
    expect(game.turn).toBe('w')
    expect(pawnMoves(game.board, 'w')).toHaveLength(16)
  })

  it('agrees with chess.js about pawn moves throughout a game', () => {
    const random = seeded(7)
    let game = startPawnWar()
    while (!game.result) {
      const own = pawnMoves(game.board, game.turn)
      expect(own.map(key).sort()).toEqual(legalMoves(game.board, game.turn).map(key).sort())
      game = playPawnWar(game, own[Math.floor(random() * own.length)]!)
    }
  })

  it('is won on the last rank or by taking the last pawn', () => {
    const far: PawnWar = { board: place('Pa7', 'Ph7'), turn: 'w', result: null }
    expect(playPawnWar(far, { from: 'a7', to: 'a8' }).result).toBe('white')
    const last: PawnWar = { board: place('Pa4', 'Pb5'), turn: 'w', result: null }
    expect(playPawnWar(last, { from: 'a4', to: 'b5' }).result).toBe('white')
    const black: PawnWar = { board: place('Pa4', 'Ph2'), turn: 'b', result: null }
    expect(playPawnWar(black, { from: 'h2', to: 'h1' }).result).toBe('black')
  })

  it('is a draw when the next side cannot move', () => {
    const game: PawnWar = { board: place('Pa3', 'Pa5'), turn: 'w', result: null }
    expect(playPawnWar(game, { from: 'a3', to: 'a4' }).result).toBe('draw')
  })

  it('has no en passant', () => {
    const game: PawnWar = { board: place('Pe5', 'Pd7'), turn: 'b', result: null }
    const next = playPawnWar(game, { from: 'd7', to: 'd5' })
    expect(pawnMoves(next.board, 'w').map(key)).toEqual(['e5e6'])
  })

  it('lights the squares where a pawn would be taken', () => {
    expect(dangerSquares(place('Pd4', 'Pe6'), 'w').sort()).toEqual(['d5', 'f5'])
    expect(dangerSquares(place('Pd4', 'Pe6'), 'b').sort()).toEqual(['c5', 'e5'])
  })
})

describe('the lynx', () => {
  const thinks = () => 0.9
  it('takes the win when it thinks', () => {
    const game: PawnWar = { board: place('Pa6 Pg4', 'Pa7 Ph2'), turn: 'b', result: null }
    expect(lynxPawnMove(game, thinks)).toEqual({ from: 'h2', to: 'h1' })
  })
  it('does not walk into a capture when it thinks', () => {
    const game: PawnWar = { board: place('Pd4 Pa2', 'Pe6 Pg6'), turn: 'b', result: null }
    expect(lynxPawnMove(game, thinks)).toEqual({ from: 'g6', to: 'g5' })
  })

  it('leaves a careful child more wins than it takes', () => {
    const random = seeded(2027)
    let white = 0
    let black = 0
    for (let i = 0; i < 60; i++) {
      let game = startPawnWar()
      while (!game.result) {
        // The careful child thinks nine times out of ten; the lynx half of the time.
        const careful = game.turn === 'w' && random() < 0.8
        const draws = careful ? [0.9, random()] : null
        game = playPawnWar(game, lynxPawnMove(game, draws ? () => draws.shift() ?? 0 : random)!)
      }
      if (game.result === 'white') white++
      if (game.result === 'black') black++
    }
    expect(white).toBeGreaterThan(black)
  })
})
