import type { Square } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { toFen } from './board'
import {
  canCheck,
  checkSetup,
  onShelf,
  settle,
  setupBoard,
  startSetup,
  takePiece,
  tapSetup,
  type ArmyPiece,
  type Setup,
} from './setup'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'
const rows = (state: Setup) => toFen(setupBoard(state)).split(' ')[0]!
const taps = (state: Setup, ...squares: Square[]) => squares.reduce(tapSetup, state)
const put = (state: Setup, piece: ArmyPiece, square: Square) =>
  tapSetup(takePiece(state, piece), square)

describe('setting up with the fox', () => {
  it('goes from the corners to the middle and ends in the starting position', () => {
    let state = startSetup(0)
    expect(rows(state)).toBe('8/pppppppp/8/8/8/8/PPPPPPPP/8')
    expect(state.hand).toBe('r')
    state = taps(state, 'h1')
    expect(rows(state)).toBe('7r/pppppppp/8/8/8/8/PPPPPPPP/7R')
    expect(state).toMatchObject({ hand: 'r', say: 'kids.setup.oneMore' })
    state = taps(state, 'a1', 'b1', 'g1', 'c1', 'f1')
    expect(state).toMatchObject({ hand: 'q', say: 'kids.setup.q', done: false })
    state = taps(state, 'd1', 'e1')
    expect(state.done).toBe(true)
    expect(rows(state)).toBe(START)
  })

  it('refuses a wrong square and says where the piece belongs', () => {
    const state = taps(startSetup(0), 'd1')
    expect(state).toMatchObject({ placed: {}, wrong: ['d1'], say: 'kids.setup.r', tone: 'bad' })
    expect(taps(state, 'e4')).toBe(state)
  })
})

describe('setting up from memory', () => {
  it('lets every piece stand anywhere until the child asks', () => {
    let state = startSetup(1)
    expect(taps(state, 'a1').say).toBe('kids.setup.first')
    state = put(state, 'k', 'd1')
    state = put(state, 'q', 'e1')
    expect(onShelf(state, 'q')).toBe(0)
    state = taps(takePiece(state, 'r'), 'a1', 'h1')
    state = taps(takePiece(state, 'n'), 'b1', 'g1')
    expect(canCheck(state)).toBe(false)
    state = taps(takePiece(state, 'b'), 'c1', 'f1')
    expect(canCheck(state)).toBe(true)
    // The other army does not give the answer away.
    expect(rows(state)).toBe('8/pppppppp/8/8/8/8/PPPPPPPP/RNBKQBNR')

    state = checkSetup(state)
    expect(state).toMatchObject({ wrong: ['d1', 'e1'], waits: true, done: false })
    expect(taps(state, 'd1')).toBe(state)
    state = settle(state)
    expect(Object.keys(state.placed)).toHaveLength(6)
    state = put(put(state, 'q', 'd1'), 'k', 'e1')
    state = checkSetup(state)
    expect(state).toMatchObject({ done: true, say: 'kids.setup.byHeart' })
    expect(rows(state)).toBe(START)
  })

  it('gives a piece back when it is tapped', () => {
    const state = taps(put(startSetup(1), 'k', 'd1'), 'd1')
    expect(state).toMatchObject({ placed: {}, hand: 'k' })
  })
})

describe('finding the swapped pieces', () => {
  it('has two swaps', () => {
    let state = startSetup(2)
    expect(rows(state)).toBe('8/pppppppp/8/8/8/8/PPPPPPPP/RNBKQBNR')
    state = taps(state, 'e1', 'd1')
    expect(state).toMatchObject({ waits: true, done: false, say: 'kids.setup.fixed' })
    state = settle(state)
    expect(rows(state)).toBe('8/pppppppp/8/8/8/8/PPPPPPPP/RBNQKBNR')
    state = taps(state, 'b1', 'c1')
    expect(state).toMatchObject({ waits: false, done: true })
    expect(rows(state)).toBe(START)
  })

  it('points at the one that was fine', () => {
    const state = taps(startSetup(2), 'd1', 'h1')
    expect(state).toMatchObject({ wrong: ['h1'], chosen: null, say: 'kids.setup.fine.r' })
    expect(taps(startSetup(2), 'd1', 'd1').chosen).toBeNull()
  })
})
