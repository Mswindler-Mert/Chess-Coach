import { describe, expect, it } from 'vitest'
import { pick } from './game'
import {
  acceptResign,
  canUndo,
  childPlays,
  isPlayable,
  light,
  lynxChooses,
  lynxLooks,
  lynxPlays,
  matchBoard,
  matchMoves,
  MATCH_LIGHTS,
  MATCH_UNDOS,
  offersToResign,
  startMatch,
  takenFrom,
  turnOf,
  undo,
  type Match,
} from './match'
import { toMove } from './question'
import { seeded } from './testRandom'

const run = (...moves: string[]): Match =>
  moves.reduce((match, uci) => {
    const next = (turnOf(match) === 'w' ? childPlays : lynxPlays)(match, toMove(uci))
    if (next === match) throw new Error(`${uci} was refused`)
    return next
  }, startMatch())

describe('the first game', () => {
  it('follows the rules and refuses what is not allowed', () => {
    const match = run('e2e4', 'e7e5')
    expect(matchMoves(match)).toHaveLength(29)
    expect(childPlays(match, { from: 'e4', to: 'e5' })).toBe(match)
    expect(lynxPlays(match, { from: 'd7', to: 'd6' })).toBe(match)
    expect(matchBoard(match)).toMatchObject({ e4: 'wP', e5: 'bP', e1: 'wK' })
  })

  it('castles and says so, and tells when that is over', () => {
    const ready = run('e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5')
    expect(ready).toMatchObject({ say: 'kids.match.castle', told: ['castle'] })
    const castled = childPlays(ready, { from: 'e1', to: 'g1' })
    expect(castled.say).toBe('kids.match.castled')
    expect(matchBoard(castled)).toMatchObject({ g1: 'wK', f1: 'wR' })
    expect(childPlays(ready, { from: 'e1', to: 'e2' }).say).toBe('kids.match.noCastle')
  })

  it('leaves en passant out on both sides', () => {
    const match = run('e2e4', 'a7a6', 'e4e5', 'd7d5')
    expect(matchMoves(match)).not.toContainEqual({ from: 'e5', to: 'd6' })
  })

  it('makes a queen out of a pawn', () => {
    const match = run('h2h4', 'g7g5', 'h4g5', 'a7a6', 'g5g6', 'a6a5', 'g6h7', 'a5a4', 'h7g8')
    expect(matchBoard(match).g8).toBe('wQ')
    expect(match.say).toBe('kids.match.queened')
    expect(takenFrom(match, 'b')).toEqual([
      { type: 'n', count: 1 },
      { type: 'p', count: 2 },
    ])
  })

  it('tells what helps against a check', () => {
    expect(run('e2e4', 'e7e5', 'f2f3', 'd8h4')).toMatchObject({
      say: 'kids.match.check',
      sub: 'kids.match.out.runBlock',
    })
  })

  it('is lost by mate, and the child may take that back', () => {
    const lost = run('f2f3', 'e7e5', 'g2g4', 'd8h4')
    expect(lost).toMatchObject({ end: 'mated', sub: 'kids.match.canUndo' })
    const back = undo(lost)
    expect(back).toMatchObject({ end: null, undos: MATCH_UNDOS - 1, moves: ['f2f3', 'e7e5'] })
    expect(childPlays(back, { from: 'd2', to: 'd4' }).moves).toHaveLength(3)
  })

  it('is won by mate, and a won game stays won', () => {
    const won = run('e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7')
    expect(won).toMatchObject({ end: 'mate', say: 'kids.match.mate', sub: null })
    expect(canUndo(won)).toBe(false)
  })

  it('has three undos and five lights', () => {
    let match = run('e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'd2d3', 'd7d6')
    expect(canUndo(childPlays(match, { from: 'b1', to: 'c3' }))).toBe(false)
    for (let i = 0; i < MATCH_UNDOS; i++) match = undo(match)
    expect(match.moves).toEqual(['e2e4', 'e7e5'])
    expect(canUndo(match)).toBe(false)
    expect(undo(match)).toBe(match)
    match = light(match)
    expect(match).toMatchObject({ lit: true, lights: MATCH_LIGHTS - 1, say: 'kids.match.light' })
    // Once per move.
    expect(light(match)).toBe(match)
    expect(childPlays(match, { from: 'd2', to: 'd4' }).lit).toBe(false)
    expect(light({ ...match, lit: false, lights: 0 })).toMatchObject({
      lit: false,
      say: 'kids.match.dark',
    })
  })

  it('lights the squares the lynx looks at', () => {
    const looks = lynxLooks(startMatch())
    expect(looks).toContain('e6')
    expect(looks).not.toContain('e5')
  })

  it('goes on from stored moves, and notices when they make no sense', () => {
    const match = run('e2e4', 'e7e5')
    const stored = JSON.parse(JSON.stringify(match)) as Match
    expect(isPlayable(stored)).toBe(true)
    expect(matchBoard(stored)).toEqual(matchBoard(match))
    expect(isPlayable({ ...match, moves: ['e2e5'] })).toBe(false)
  })
})

describe('the lynx', () => {
  it('gives no mate in the first ten moves, even when it thinks', () => {
    const match = run('f2f3', 'e7e5', 'g2g4')
    for (let seed = 1; seed < 30; seed++) {
      const move = lynxChooses(match, seeded(seed), { even: 1, ahead: 1 })
      expect(move).not.toEqual({ from: 'd8', to: 'h4' })
    }
  })

  it('takes a free piece when it thinks', () => {
    const match = run('e2e4', 'e7e5', 'd1g4', 'b8c6', 'g4g7')
    expect(lynxChooses(match, seeded(3), { even: 1, ahead: 1 })).toEqual({ from: 'f8', to: 'g7' })
  })

  it('does not repeat a position a third time', () => {
    const moves = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1']
    for (let seed = 1; seed < 30; seed++) {
      expect(lynxChooses(run(...moves), seeded(seed))).not.toEqual({ from: 'f6', to: 'g8' })
    }
  })

  it('does not give up early', () => {
    expect(offersToResign(startMatch())).toBe(false)
    expect(acceptResign(startMatch()).end).toBeNull()
  })

  it('plays whole games by the rules, and offers to give up when it is far behind', () => {
    const random = seeded(11)
    const offers: Match[] = []
    for (let round = 0; round < 3; round++) {
      let match = startMatch()
      while (!match.end && match.moves.length < 120) {
        const own = matchMoves(match)
        // The child takes the best piece it can, so that the lynx runs out of them.
        const board = matchBoard(match)
        const order = ['bQ', 'bR', 'bB', 'bN', 'bP']
        const takes = own
          .filter((m) => board[m.to])
          .sort((a, b) => order.indexOf(board[a.to]!) - order.indexOf(board[b.to]!))
        match = childPlays(match, takes[0] ?? pick(own, random)!)
        if (match.end) break
        match = lynxPlays(match, lynxChooses(match, random, { even: 0, ahead: 0 })!)
        if (offersToResign(match)) {
          offers.push(match)
          break
        }
      }
      expect(isPlayable({ ...match, moves: [...match.moves] })).toBe(true)
    }
    expect(offers.length).toBeGreaterThan(0)
    for (const match of offers) {
      expect(match.moves.length).toBeGreaterThanOrEqual(60)
      expect(match.told).toContain('resign')
      expect(acceptResign(match)).toMatchObject({ end: 'resigned' })
    }
  })
})
