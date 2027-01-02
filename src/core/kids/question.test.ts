import type { Square } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { place, play } from './board'
import {
  hintSquares,
  judgeMove,
  judgeOver,
  judgeTap,
  lookFirst,
  nextMove,
  questionOf,
  riskyWays,
  sightOf,
  staleWays,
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

describe('mate and ways out', () => {
  const ladder = questionOf(
    {
      kind: 'move',
      aim: 'mate',
      id: 'x',
      say: 'kids.ask.start',
      praise: 'kids.ask.start',
      boards: [
        {
          board: place('Ra6 Rb1', 'Ke7'),
          good: ['b1b7'],
          then: { reply: 'e7e8', good: ['a6a8'] },
        },
      ],
    },
    0,
  )

  it('lets the lynx answer inside a mate in two', () => {
    const one = judgeMove(ladder, startPlay(ladder), { from: 'b1', to: 'b7' })
    expect(one).toMatchObject({ kind: 'step', reply: { from: 'e7', to: 'e8' } })
    if (one.kind !== 'step') return
    const middle = { ...one.state, board: play(one.state.board, one.reply!) }
    expect(nextMove(ladder, middle)).toEqual({ from: 'a6', to: 'a8' })
    expect(judgeMove(ladder, middle, { from: 'a6', to: 'a8' }).kind).toBe('right')
    expect(judgeMove(ladder, middle, { from: 'b7', to: 'b8' })).toMatchObject({
      kind: 'wrong',
      title: 'kids.half.check',
      say: 'kids.wrong.kingRuns',
    })
    expect(judgeMove(ladder, startPlay(ladder), { from: 'a6', to: 'a7' })).toMatchObject({
      kind: 'wrong',
      say: 'kids.wrong.twoMoves',
    })
  })

  const rescue = (white: string, black: string, ...answers: Square[]): Question => ({
    kind: 'rescue',
    ending: 'mate',
    board: place(white, black),
    answers,
  })

  it('explains what does not help the lynx', () => {
    const q = rescue('Re8', 'Kg8 Pf7 Pg7 Ph7 Ba5')
    const at = (square: Square) => judgeTap(q, startPlay(q), square)
    expect(at('g8')).toEqual({ kind: 'neutral', say: 'kids.rescue.king' })
    expect(at('f8')).toMatchObject({ kind: 'wrong', say: 'kids.looks.r' })
    expect(at('a5')).toEqual({ kind: 'wrong', say: 'kids.rescue.cannotHelp' })
    expect(at('c3')).toEqual({ kind: 'ignore' })
    expect(judgeOver(q, startPlay(q))).toMatchObject({ kind: 'right', say: 'kids.rescue.mate' })
    expect(lookFirst(q)).toEqual({ say: 'kids.gate.checker', squares: ['e8'] })
  })

  it('shows the way out to a child that called it mate', () => {
    const q = rescue('Re8', 'Kg8 Pf7 Pg7 Ph6', 'h7')
    expect(judgeOver(q, startPlay(q))).toMatchObject({
      kind: 'wrong',
      say: 'kids.rescue.notMate',
      reply: { from: 'g8', to: 'h7' },
    })
  })

  it('tells stalemate from mate', () => {
    const q: Question = {
      kind: 'move',
      aim: 'mate',
      board: place('Qf4 Ka6', 'Ka8'),
      good: ['f4f8'],
    }
    expect(judgeMove(q, startPlay(q), { from: 'f4', to: 'c7' })).toMatchObject({
      kind: 'wrong',
      say: 'kids.wrong.stalemate',
    })
    expect(staleWays(q.board, 'f4')).toContain('c7')
  })
})

describe('castling onto a piece of one’s own', () => {
  it('says that something is in the way', () => {
    const q: Question = {
      kind: 'castle',
      board: place('Ke1 Rh1 Ng1', 'Kg8'),
      good: [],
      spoiler: 'g1',
      find: true,
    }
    expect(judgeMove(q, startPlay(q), { from: 'e1', to: 'g1' })).toEqual({
      kind: 'wrong',
      say: 'kids.castle.between',
    })
  })
})
