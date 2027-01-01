import type { Square } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { place } from './board'
import {
  hintSquares,
  judgeMove,
  judgeTap,
  lookFirst,
  nextMove,
  riskyWays,
  sightOf,
  startPlay,
  type Question,
} from './question'

const capture: Question = {
  kind: 'capture',
  board: place('Rd1 Bb1', 'Ng6 Pe7'),
  good: ['b1g6'],
}
const walk: Question = {
  kind: 'reach',
  limit: 3,
  board: place('Ra1 Pa3'),
  from: 'a1',
  goals: ['a5'],
}
const tap: Question = {
  kind: 'tap',
  wrong: 'kids.wrong.colour',
  board: place('Bf1'),
  options: ['a8', 'h8'],
  answers: ['a8'],
  sight: false,
}

describe('judging a capture', () => {
  const state = startPlay(capture)
  it('accepts the right one', () => {
    const verdict = judgeMove(capture, state, { from: 'b1', to: 'g6' })
    expect(verdict.kind).toBe('right')
  })
  it('counts reaching for a piece it cannot take', () => {
    expect(judgeMove(capture, state, { from: 'd1', to: 'g6' })).toEqual({
      kind: 'wrong',
      say: 'kids.no.r',
    })
  })
  it('sends other legal moves back without counting them', () => {
    expect(judgeMove(capture, state, { from: 'd1', to: 'd5' })).toMatchObject({
      kind: 'neutral',
      say: 'kids.neutral.noCapture',
    })
  })
  it('ignores enemy pieces, friends and empty squares', () => {
    for (const [from, to] of [
      ['g6', 'f4'],
      ['d1', 'b1'],
      ['a8', 'a7'],
      ['d1', 'd1'],
    ] as const) {
      expect(judgeMove(capture, state, { from, to }).kind).toBe('ignore')
    }
  })
})

describe('judging a walk', () => {
  it('counts the moves and stops at the limit', () => {
    let state = startPlay(walk)
    for (const to of ['b1', 'c1'] as const) {
      const verdict = judgeMove(walk, state, { from: state.runner!, to })
      if (verdict.kind !== 'step') throw new Error(verdict.kind)
      state = verdict.state
    }
    expect(state.used).toBe(2)
    expect(judgeMove(walk, state, { from: 'c1', to: 'c5' })).toMatchObject({
      kind: 'wrong',
      say: 'kids.wrong.limit',
    })
  })
  it('is right when the light is reached', () => {
    let state = startPlay(walk)
    for (let i = 0; i < 3; i++) {
      const move = nextMove(walk, state)!
      const verdict = judgeMove(walk, state, move)
      if (!('state' in verdict) || !verdict.state) throw new Error(verdict.kind)
      state = verdict.state
      expect(verdict.kind).toBe(i < 2 ? 'step' : 'right')
    }
  })
  it('says why a move is not possible', () => {
    expect(judgeMove(walk, startPlay(walk), { from: 'a1', to: 'a5' })).toEqual({
      kind: 'wrong',
      say: 'kids.no.blocked',
    })
  })
  it('does not count another piece on the light', () => {
    const q: Question = { ...walk, limit: 2 }
    const one = judgeMove(q, startPlay(q), { from: 'a3', to: 'a4' })
    if (one.kind !== 'step') throw new Error(one.kind)
    expect(judgeMove(q, one.state, { from: 'a4', to: 'a5' }).kind).toBe('wrong')
  })
})

describe('judging a tap', () => {
  it('only looks at the offered squares', () => {
    const state = startPlay(tap)
    expect(judgeTap(tap, state, 'a8').kind).toBe('right')
    expect(judgeTap(tap, state, 'h8')).toEqual({ kind: 'wrong', say: 'kids.wrong.colour' })
    expect(judgeTap(tap, state, 'd4').kind).toBe('ignore')
    expect(judgeMove(tap, state, { from: 'f1', to: 'a6' }).kind).toBe('ignore')
  })
})

it('hints at the piece, not at the answer', () => {
  expect(hintSquares(capture, startPlay(capture))).toEqual(['b1'])
  expect(hintSquares(walk, startPlay(walk))).toEqual(['a1'])
  expect(hintSquares(tap, startPlay(tap))).toEqual([])
})

describe('judging a move by what it leads to', () => {
  const free: Question = {
    kind: 'move',
    aim: 'take',
    board: place('Re4', 'Pe7 Bf8 Nb4 Pa5 Bh4'),
    good: ['e4h4'],
  }
  const judge = (q: Question, from: Square, to: Square) => judgeMove(q, startPlay(q), { from, to })

  it('accepts the free piece', () => {
    expect(judge(free, 'e4', 'h4').kind).toBe('right')
  })
  it('knows who can take back', () => {
    expect(lookFirst(free)!.squares.sort()).toEqual(['a5', 'f8'])
  })
  it('lets the lynx take back', () => {
    expect(judge(free, 'e4', 'b4')).toMatchObject({
      kind: 'wrong',
      say: 'kids.back.p',
      reply: { from: 'a5', to: 'b4' },
    })
  })
  it('does not count moves that take nothing or are impossible', () => {
    expect(judge(free, 'e4', 'e5')).toMatchObject({
      kind: 'neutral',
      say: 'kids.neutral.noCapture',
    })
    expect(judge(free, 'e4', 'f8')).toEqual({ kind: 'neutral', say: 'kids.no.r' })
    expect(judge(free, 'e4', 'e8')).toEqual({ kind: 'neutral', say: 'kids.no.blocked' })
  })
  it('says when something was worth more', () => {
    const q: Question = { ...free, board: place('Qd4', 'Rd8 Nh4'), good: ['d4d8'] }
    expect(judge(q, 'd4', 'h4')).toMatchObject({ kind: 'wrong', say: 'kids.wrong.better' })
  })
  it('shows what is lost when a piece stays in danger, and lets a sleeper sleep', () => {
    const q: Question = {
      kind: 'move',
      aim: 'save',
      board: place('Ne5 Ra1', 'Re8 Pb7 Pg6'),
      good: ['a1e1', 'a1a5'],
      asleep: ['e5'],
    }
    expect(judge(q, 'a1', 'a2')).toMatchObject({
      kind: 'wrong',
      say: 'kids.lose.n',
      reply: { from: 'e8', to: 'e5' },
    })
    expect(judge(q, 'e5', 'f3')).toEqual({ kind: 'neutral', say: 'kids.neutral.asleep' })
    expect(nextMove(q, startPlay(q))).toEqual({ from: 'a1', to: 'e1' })
    expect(lookFirst(q)).toEqual({ say: 'kids.gate.save', squares: ['e8'] })
  })
})

it('asks for every answer of a question with two', () => {
  const q: Question = {
    kind: 'tap',
    sight: true,
    wrong: 'kids.wrong.cannotReach',
    board: place('Pc3 Bf4 Rd3', 'Nd5'),
    options: ['c3', 'f4', 'd3'],
    answers: ['c3', 'f4'],
    viewers: ['d5'],
  }
  const one = judgeTap(q, startPlay(q), 'f4')
  if (one.kind !== 'step') throw new Error(one.kind)
  expect(one.state.left).toEqual(['c3'])
  expect(judgeTap(q, one.state, 'f4').kind).toBe('ignore')
  expect(judgeTap(q, one.state, 'c3').kind).toBe('right')
  expect(lookFirst(q)).toEqual({ say: 'kids.gate.look', squares: ['d5'] })
})

it('turns the squares red where the piece would be lost', () => {
  const board = place('Ne4', 'Pf6 Pg7 Rd6 Pc7')
  // The rook is guarded, but a rook for a knight pays; the pawn does not.
  expect(riskyWays(board, 'e4').sort()).toEqual(['d2', 'f6', 'g5'])
  expect(riskyWays(board, 'a1')).toEqual([])
  expect(sightOf(board, 'd6').includes('c6')).toBe(true)
  expect(sightOf(board, 'd6').includes('f6')).toBe(false)
})
