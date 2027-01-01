import { describe, expect, it } from 'vitest'
import { place } from './board'
import { checkHunt, EXTRA_MOVES, HUNT_MOVES, huntLynx, type CheckHunt } from './checkHunt'
import { pick } from './game'
import { seeded } from './testRandom'

const at = (white: string, black: string, more: Partial<CheckHunt> = {}): CheckHunt => ({
  ...checkHunt.start(),
  board: place(white, black),
  ...more,
})

describe('check hunt', () => {
  it('starts without a flag to win at once', () => {
    const game = checkHunt.start()
    const checks = checkHunt.moves(game).filter((m) => checkHunt.play(game, m).pending.length > 0)
    expect(checks).toEqual([])
    expect(Object.keys(game.board)).toHaveLength(18)
  })

  it('gives a flag for a check that is not taken', () => {
    const check = checkHunt.play(at('Ke1 Ra1', 'Ke8 Pa7'), { from: 'a1', to: 'd1' })
    expect(check.pending).toEqual([])
    const real = checkHunt.play(at('Kd1 Ra1', 'Kh8 Ph7'), { from: 'a1', to: 'a8' })
    expect(real).toMatchObject({ pending: ['a8'], flags: { w: [], b: [] } })
    const answered = checkHunt.play(real, { from: 'h8', to: 'g7' })
    expect(answered).toMatchObject({ pending: [], flags: { w: ['r'], b: [] }, result: null })
  })

  it('counts each kind of piece once', () => {
    const again = at('Kd1 Ra8', 'Kh8 Ph7', {
      turn: 'b',
      pending: ['a8'],
      flags: { w: ['r'], b: [] },
    })
    expect(checkHunt.play(again, { from: 'h8', to: 'g7' }).flags.w).toEqual(['r'])
  })

  it('hands the flag over when the checking piece is taken at once', () => {
    const check = checkHunt.play(at('Kd1 Ra1', 'Kh8 Bb7 Ph7'), { from: 'a1', to: 'a8' })
    const taken = checkHunt.play(check, { from: 'b7', to: 'a8' })
    expect(taken.flags).toEqual({ w: [], b: ['gift'] })
    const twice = { ...check, flags: { w: [], b: ['gift'] } } as CheckHunt
    expect(checkHunt.play(twice, { from: 'b7', to: 'a8' }).flags.b).toEqual(['gift', 'gift'])
  })

  it('ends with the third flag, with mate and without a move', () => {
    const third = at('Kd1 Ra8', 'Kh8 Ph7', {
      turn: 'b',
      pending: ['a8'],
      flags: { w: ['n', 'q'], b: ['r'] },
    })
    expect(checkHunt.play(third, { from: 'h8', to: 'g7' })).toMatchObject({
      result: 'white',
      end: 'flags',
    })
    const mate = checkHunt.play(at('Kg1 Ra1', 'Kg8 Pf7 Pg7 Ph7'), { from: 'a1', to: 'a8' })
    expect(mate).toMatchObject({ result: 'white', end: 'mate' })
    const stale = checkHunt.play(at('Ka1 Qe7', 'Kh8'), { from: 'e7', to: 'f7' })
    expect(stale).toMatchObject({ result: 'draw', end: 'stalemate' })
  })

  it('counts the flags after the last move, once the last check is answered', () => {
    const last = { turn: 'b', left: 1, flags: { w: ['r'], b: [] } } as const
    const quiet = checkHunt.play(at('Kd1 Ra1', 'Kh8 Ph7', last), { from: 'h8', to: 'g7' })
    expect(quiet).toMatchObject({ result: 'white', end: 'flags' })
    const check = checkHunt.play(at('Kd1 Ph2', 'Kh8 Ra7', last), { from: 'a7', to: 'a1' })
    expect(check).toMatchObject({ result: null, pending: ['a1'] })
    const answered = checkHunt.play(check, { from: 'd1', to: 'd2' })
    expect(answered).toMatchObject({ flags: { w: ['r'], b: ['r'] }, extra: true, result: null })
    expect(answered.left).toBe(2 * EXTRA_MOVES)
  })

  it('lets the next flag decide when they are equal, and ends in a draw without one', () => {
    const extra = { extra: true, flags: { w: ['r'], b: ['n'] } } as const
    const check = checkHunt.play(at('Kd1 Qa1', 'Kh8 Ph7 Pg7', extra), { from: 'a1', to: 'a8' })
    expect(check).toMatchObject({ result: 'white', end: 'mate' })
    const soft = checkHunt.play(at('Kd1 Qa1', 'Kh8 Ph7', extra), { from: 'a1', to: 'a8' })
    expect(soft.result).toBeNull()
    expect(checkHunt.play(soft, { from: 'h8', to: 'g7' })).toMatchObject({
      result: 'white',
      end: 'flags',
    })
    const none = at('Kd1 Ra1', 'Kh8 Ph7', { ...extra, turn: 'b', left: 1 })
    expect(checkHunt.play(none, { from: 'h8', to: 'g7' })).toMatchObject({
      result: 'draw',
      end: 'moves',
    })
  })

  it('has the lynx take a checking piece whenever that costs nothing', () => {
    const check = checkHunt.play(at('Kd1 Ra1', 'Kh8 Bb7 Ph7'), { from: 'a1', to: 'a8' })
    for (let seed = 1; seed < 12; seed++) {
      expect(checkHunt.lynx(check, seeded(seed))).toEqual({ from: 'b7', to: 'a8' })
    }
  })

  it('has a thinking lynx look for a flag that is safe', () => {
    const game = at('Kg1 Pf2 Pg2 Pa2', 'Ke8 Nb4 Pa7', { turn: 'b' })
    expect(huntLynx(game, seeded(1), 0)).toEqual({ from: 'b4', to: 'a2' })
    const check = at('Kg1 Ph2 Pa2', 'Ke8 Rc8', { turn: 'b' })
    expect(huntLynx(check, seeded(1), 0)).toEqual({ from: 'c8', to: 'c1' })
  })

  it('always comes to an end', () => {
    const random = seeded(5)
    for (let round = 0; round < 3; round++) {
      let game = checkHunt.start()
      let plies = 0
      while (!game.result) {
        const move =
          game.turn === 'w' ? pick(checkHunt.moves(game), random) : checkHunt.lynx(game, random)
        game = checkHunt.play(game, move!)
        plies++
      }
      expect(plies).toBeLessThanOrEqual(2 * (HUNT_MOVES + EXTRA_MOVES) + 4)
    }
  })
})
