import { describe, expect, it } from 'vitest'
import { place } from './board'
import { collect, COLLECT_MOVES, type Collect } from './collect'
import { pick } from './game'
import { seeded } from './testRandom'

const at = (white: string, black: string, more: Partial<Collect> = {}): Collect => ({
  ...collect.start(),
  board: place(white, black),
  ...more,
})

describe('collecting pieces', () => {
  it('starts even, with nothing to win at once', () => {
    const game = collect.start()
    expect(game.points).toEqual({ w: 0, b: 0 })
    expect(Object.keys(game.board)).toHaveLength(16)
    expect(collect.moves(game).every((move) => !game.board[move.to])).toBe(true)
  })

  it('counts what is taken, and a new queen', () => {
    const one = collect.play(at('Re1 Pa7', 'Re8 Nh8'), { from: 'e1', to: 'e8' })
    expect(one).toMatchObject({ points: { w: 5, b: 0 }, turn: 'b', taken: 'e8', left: 19 })
    const two = collect.play(one, { from: 'h8', to: 'g6' })
    expect(two.taken).toBeNull()
    expect(collect.play(two, { from: 'a7', to: 'a8' }).points).toEqual({ w: 13, b: 0 })
  })

  it('ends after ten moves each', () => {
    const end = collect.play(at('Ra1', 'Rh8', { turn: 'b', left: 1, points: { w: 3, b: 1 } }), {
      from: 'h8',
      to: 'h7',
    })
    expect(end.result).toBe('white')
  })

  it('plays an exchange to its end, but only while it pays', () => {
    const last = { turn: 'b', left: 1, points: { w: 2, b: 0 } } as const
    // The rook takes the knight and can be taken back.
    const more = collect.play(at('Nd1 Bh5 Pa2', 'Rd8', last), { from: 'd8', to: 'd1' })
    expect(more).toMatchObject({ result: null, turn: 'w', points: { w: 2, b: 3 } })
    expect(collect.moves(more)).toEqual([{ from: 'h5', to: 'd1' }])
    expect(collect.play(more, { from: 'h5', to: 'd1' })).toMatchObject({
      result: 'white',
      points: { w: 7, b: 3 },
    })
    // A queen for a guarded pawn: taking back does not pay, so it is over.
    const over = collect.play(at('Pd4 Qd1', 'Pe5 Pf6', last), { from: 'e5', to: 'd4' })
    expect(over.result).toBeNull()
    const guarded = collect.play(at('Pd4 Qd1', 'Pe5 Bg7', last), { from: 'e5', to: 'd4' })
    expect(guarded.result).toBe('white')
  })

  it('weighs the last exchange on its square alone, not what is left hanging elsewhere', () => {
    const last = { turn: 'b', left: 1 } as const
    // White's queen on a1 is loose too, but nothing but taking back on d5 can be played.
    const open = collect.play(at('Rd1 Qa1 Rd5', 'Ra8 Rd8', last), { from: 'd8', to: 'd5' })
    expect(collect.moves(open)).toEqual([{ from: 'd1', to: 'd5' }])
    // Taking back costs the queen for a pawn; the loose queen on a8 does not make up for it.
    const shut = collect.play(at('Pd4 Qd1 Ra1', 'Pe5 Bg7 Qa8', last), { from: 'e5', to: 'd4' })
    expect(shut.result).not.toBeNull()
  })

  it('is over when one side has nothing left, and skips a side that cannot move', () => {
    expect(collect.play(at('Ra1', 'Pa7'), { from: 'a1', to: 'a7' }).result).toBe('white')
    const stuck = collect.play(at('Ra1 Pd4', 'Pd5'), { from: 'a1', to: 'a2' })
    expect(stuck).toMatchObject({ turn: 'w', result: null, left: 18 })
  })

  it('lets the lynx take back whenever that costs nothing', () => {
    const game = collect.play(at('Qd1 Pa2', 'Pd7 Bc8 Ra8'), { from: 'd1', to: 'd7' })
    for (let seed = 1; seed < 15; seed++) {
      expect(collect.lynx(game, seeded(seed))).toEqual({ from: 'c8', to: 'd7' })
    }
  })

  it('takes back with the best piece when only that exchange is left', () => {
    // The rook on a1 eyes the queen on a5, but after the last move it cannot take it any more, so
    // the queen has no need to leave: taking back with the pawn or the bishop wins more.
    const over = { turn: 'b', left: 0, taken: 'd5' } as const
    const game = at('Rd5 Rd1 Ra1', 'Pe6 Bb7 Qa5', over)
    for (let seed = 1; seed < 15; seed++) {
      expect(['e6', 'b7']).toContain(collect.lynx(game, seeded(seed))?.from)
    }
  })

  it('always comes to an end', () => {
    const random = seeded(3)
    for (let round = 0; round < 5; round++) {
      let game = collect.start()
      let plies = 0
      while (!game.result) {
        const move =
          game.turn === 'w' ? pick(collect.moves(game), random) : collect.lynx(game, random)
        game = collect.play(game, move!)
        plies++
      }
      expect(plies).toBeLessThan(2 * COLLECT_MOVES + 8)
    }
  })

  it('knows the squares where a piece is lost', () => {
    expect(collect.risky(at('Ra1', 'Pb5 Nc3'), 'a1').sort()).toEqual(['a2', 'a4', 'b1', 'd1'])
  })
})
