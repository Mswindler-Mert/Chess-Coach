import { describe, expect, it } from 'vitest'
import { place } from './board'
import { pick } from './game'
import { CHASE_MOVES, hasBoth, isCircling, lastChase, type LastChase } from './lastChase'
import { seeded } from './testRandom'

const at = (white: string, black: string, more: Partial<LastChase> = {}): LastChase => ({
  ...lastChase.start(),
  board: place(white, black),
  ...more,
})

describe('the last chase', () => {
  it('is won by mate only', () => {
    const mate = lastChase.play(at('Kg1 Qb7 Ra1', 'Kh8'), { from: 'a1', to: 'a8' })
    expect(mate).toMatchObject({ result: 'white', end: 'mate', left: CHASE_MOVES - 1 })
    const stale = lastChase.play(at('Ka1 Qe7 Rb2', 'Kh8'), { from: 'e7', to: 'f7' })
    expect(stale).toMatchObject({ result: 'draw', end: 'stalemate' })
  })

  it('goes on after one lost piece and ends after the second', () => {
    const one = lastChase.play(at('Kg1 Qe7 Ra2', 'Ke6', { turn: 'b' }), { from: 'e6', to: 'e7' })
    expect(one).toMatchObject({ result: null, lost: true })
    expect(hasBoth(one)).toBe(false)
    const two = lastChase.play(at('Kg1 Re7', 'Ke6', { turn: 'b' }), { from: 'e6', to: 'e7' })
    expect(two).toMatchObject({ result: 'draw', end: 'pieces' })
  })

  it('ends when the moves are used up, after the lynx has answered', () => {
    const last = lastChase.play(at('Kg1 Qd1 Ra2', 'Ke6', { left: 1 }), { from: 'g1', to: 'g2' })
    expect(last).toMatchObject({ result: null, left: 0 })
    expect(lastChase.play(last, { from: 'e6', to: 'e5' })).toMatchObject({
      result: 'draw',
      end: 'moves',
    })
  })

  it('has the lynx take what it can', () => {
    const game = at('Kg1 Qe7 Ra2', 'Ke6', { turn: 'b' })
    for (let seed = 1; seed < 10; seed++) {
      expect(lastChase.lynx(game, seeded(seed))).toEqual({ from: 'e6', to: 'e7' })
    }
  })

  it('notices when the child goes round in circles, without ending the game', () => {
    let game = lastChase.start()
    for (const [from, to] of [
      ['g1', 'g2'],
      ['e6', 'e5'],
      ['g2', 'g1'],
      ['e5', 'e6'],
      ['g1', 'g2'],
      ['e6', 'e5'],
    ] as const) {
      expect(isCircling(game)).toBe(false)
      game = lastChase.play(game, { from, to })
    }
    expect(isCircling(game)).toBe(true)
    expect(game.result).toBeNull()
  })

  it('marks squares where a piece is lost and where it would be stalemate', () => {
    expect(lastChase.risky(at('Ka1 Qe7 Rb2', 'Kh8'), 'e7').sort()).toEqual(['f7', 'g7', 'h7'])
  })

  it('always comes to an end', () => {
    const random = seeded(9)
    for (let round = 0; round < 20; round++) {
      let game = lastChase.start()
      let plies = 0
      while (!game.result) {
        const move =
          game.turn === 'w' ? pick(lastChase.moves(game), random) : lastChase.lynx(game, random)
        game = lastChase.play(game, move!)
        plies++
      }
      expect(plies).toBeLessThanOrEqual(2 * CHASE_MOVES)
    }
  })
})
