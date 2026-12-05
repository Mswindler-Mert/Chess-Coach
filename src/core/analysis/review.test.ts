import { describe, expect, it } from 'vitest'
import { keyMoments, nextCriticalPly, prevCriticalPly } from './review'
import type { MoveAnalysis, MoveClass } from './types'

const move = (ply: number, color: 'white' | 'black', loss: number, moveClass: MoveClass) =>
  ({
    ply,
    color,
    uci: 'a2a3',
    san: 'a3',
    winBefore: 50,
    winAfter: 50 - loss,
    loss,
    moveClass,
    phase: 'middlegame',
  }) satisfies MoveAnalysis

describe('keyMoments', () => {
  const moves = [
    move(1, 'white', 12, 'inaccuracy'),
    move(2, 'black', 60, 'blunder'),
    move(3, 'white', 35, 'blunder'),
    move(5, 'white', 22, 'mistake'),
    move(7, 'white', 4, 'good'),
    move(9, 'white', 40, 'blunder'),
  ]

  it('picks the biggest losses of one side, in game order', () => {
    expect(keyMoments(moves, 'white').map((m) => m.ply)).toEqual([3, 5, 9])
  })

  it('ignores good moves and the other side', () => {
    expect(keyMoments(moves, 'black').map((m) => m.ply)).toEqual([2])
    expect(keyMoments([move(1, 'white', 3, 'good')], 'white')).toEqual([])
  })

  it('respects the limit', () => {
    expect(keyMoments(moves, 'white', 1).map((m) => m.ply)).toEqual([9])
  })
})

describe('critical ply navigation', () => {
  const moments = [{ ply: 12 }, { ply: 24 }, { ply: 38 }]

  it('finds the next critical ply strictly after currentPly', () => {
    expect(nextCriticalPly(moments, 0)).toBe(12)
    expect(nextCriticalPly(moments, 12)).toBe(24)
    expect(nextCriticalPly(moments, 25)).toBe(38)
    expect(nextCriticalPly(moments, 38)).toBeNull()
    expect(nextCriticalPly([], 0)).toBeNull()
  })

  it('finds the previous critical ply strictly before currentPly', () => {
    expect(prevCriticalPly(moments, 45)).toBe(38)
    expect(prevCriticalPly(moments, 38)).toBe(24)
    expect(prevCriticalPly(moments, 13)).toBe(12)
    expect(prevCriticalPly(moments, 12)).toBeNull()
    expect(prevCriticalPly(moments, 0)).toBeNull()
  })
})
