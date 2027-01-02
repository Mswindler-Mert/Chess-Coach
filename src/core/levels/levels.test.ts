import { describe, expect, it } from 'vitest'
import { CURRICULUM } from '../endgames/curriculum'
import { OPENING_LINES_TOTAL } from '../openings/counts'
import { applyResult, NEW_STATS } from '../pack/session'
import { checkpointsPassed, levelOf, openingLinesKnown, targetPuzzleRating } from './levels'

describe('levelOf', () => {
  it.each([
    [0, 1, 0],
    [4, 1, 4],
    [5, 2, 0],
    [12, 3, 2],
    [2500, 501, 0],
  ])('%i solved puzzles are level %i with %i into it', (solved, level, into) => {
    expect(levelOf(solved)).toEqual({ level, into })
  })

  it('treats damaged counts as a fresh start', () => {
    expect(levelOf(-3)).toEqual({ level: 1, into: 0 })
    expect(levelOf(Number.NaN)).toEqual({ level: 1, into: 0 })
  })

  it('keeps the level when a wrong answer lowers the rating', () => {
    const before = { ...NEW_STATS, solved: 10, attempts: 30 }
    const after = applyResult(before, 900, false)
    expect(after.rating).toBeLessThan(before.rating)
    expect(levelOf(after.solved)).toEqual(levelOf(before.solved))
  })
})

describe('targetPuzzleRating', () => {
  it('asks puzzles the Elo formula expects to be solved about three times out of four', () => {
    const rating = 1200
    const expected = 1 / (1 + 10 ** ((targetPuzzleRating(rating) - rating) / 400))
    expect(expected).toBeGreaterThan(0.74)
    expect(expected).toBeLessThan(0.76)
  })
})

describe('checkpointsPassed', () => {
  it('counts solved basic lessons only', () => {
    const [first, second] = CURRICULUM
    expect(
      checkpointsPassed({
        [first!.id]: { solved: true },
        [second!.id]: { solved: false },
        'game-1:60': { solved: true },
      }),
    ).toBe(1)
  })
})

describe('openingLinesKnown', () => {
  it('counts the lines that are known and never more than there are', () => {
    expect(openingLinesKnown({ 'italian:main': true, 'london:main': false })).toBe(1)
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`x:${i}`, true]))
    expect(openingLinesKnown(many)).toBe(OPENING_LINES_TOTAL)
  })
})
