import { describe, expect, it } from 'vitest'
import { place } from './board'
import { hintSquares, judgeMove, judgeTap, nextMove, startPlay, type Question } from './question'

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
  answer: 'a8',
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
