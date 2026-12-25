import { describe, expect, it } from 'vitest'
import { parseRoute, routeHref } from '../router'
import { focusOfPuzzle, puzzleFromFocus, roundOf, solvedTitle } from './solveText'

describe('solvedTitle', () => {
  it('names the tactic', () => {
    expect(solvedTitle({ kind: 'fork', targetCount: 2 })).toBe('phone.solved.fork')
    expect(solvedTitle({ kind: 'forced-mate' })).toBe('phone.solved.mate')
  })

  it('falls back to a plain cheer', () => {
    expect(solvedTitle({ kind: 'develops' })).toBe('phone.solved.right')
    expect(solvedTitle(undefined)).toBe('phone.solved.right')
  })
})

describe('roundOf', () => {
  it('goes on with today’s set', () => {
    expect(roundOf(0, 40, 5)).toEqual({ start: 0, goal: 5 })
    expect(roundOf(2, 40, 5)).toEqual({ start: 2, goal: 5 })
  })

  it('starts a new set after a finished one', () => {
    expect(roundOf(5, 40, 5)).toEqual({ start: 0, goal: 5 })
    expect(roundOf(12, 40, 5)).toEqual({ start: 0, goal: 5 })
  })

  it('ends early when fewer puzzles are waiting', () => {
    expect(roundOf(0, 2, 5)).toEqual({ start: 0, goal: 2 })
    expect(roundOf(3, 1, 5)).toEqual({ start: 3, goal: 4 })
    expect(roundOf(0, 0, 5)).toEqual({ start: 0, goal: 1 })
  })
})

describe('puzzle focus', () => {
  it('survives the trip through the address', () => {
    const id = 'ce051fa6-1:17'
    const route = parseRoute(
      routeHref({ name: 'puzzles', username: 'mert', focus: focusOfPuzzle(id) }),
    )
    expect(route.name === 'puzzles' && puzzleFromFocus(route.focus)).toBe(id)
  })

  it('ignores the filters of the full page', () => {
    expect(puzzleFromFocus('endgame')).toBeUndefined()
    expect(puzzleFromFocus(undefined)).toBeUndefined()
  })
})
