import { describe, expect, it } from 'vitest'
import type { PuzzleProgress } from '../training/leitner'
import { countsForReview, roleAttempt, startedLessons, suggestLesson } from './progress'
import type { LessonIndexEntry } from './types'

const NOW = Date.parse('2026-12-24T12:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const lesson = (id: string, addedAt: string, soundness: LessonIndexEntry['soundness'] = 'risky') =>
  ({ id, addedAt, soundness }) as LessonIndexEntry
const progress = (puzzleId: string, dueAt: number): [string, PuzzleProgress] => [
  puzzleId,
  {
    puzzleId,
    username: 'u',
    box: 1,
    dueAt,
    attempts: 1,
    correct: 1,
    lastAttemptAt: 0,
    lastCorrect: true,
  },
]

describe('roleAttempt', () => {
  it('needs every line solved without help', () => {
    const first = roleAttempt(['a', 'b'], new Set(), 'a', true)
    expect(first.result).toBeNull()
    expect(roleAttempt(['a', 'b'], first.solved, 'a', true).result).toBeNull()
    expect(roleAttempt(['a', 'b'], first.solved, 'b', true).result).toBe(true)
  })

  it('fails at the first mistake and starts over', () => {
    expect(roleAttempt(['a', 'b'], new Set(['a']), 'b', false)).toEqual({
      solved: new Set(),
      result: false,
    })
  })
})

describe('countsForReview', () => {
  it('ignores an early success but never a failure', () => {
    const [, waiting] = progress('video:x:refute', NOW + DAY)
    expect(countsForReview(waiting, true, NOW)).toBe(false)
    expect(countsForReview(waiting, false, NOW)).toBe(true)
    expect(countsForReview({ ...waiting, dueAt: NOW }, true, NOW)).toBe(true)
    expect(countsForReview(undefined, true, NOW)).toBe(true)
  })
})

describe('suggestLesson', () => {
  const lessons = [
    lesson('club-old', '2026-10-01'),
    lesson('club-a', '2026-12-10', 'sound'),
    lesson('club-b', '2026-12-20'),
  ]

  it('offers the newest untouched lesson, gambles from the defending side', () => {
    expect(suggestLesson(lessons, new Set(), new Map(), NOW)).toMatchObject({
      kind: 'new',
      lesson: { id: 'club-b' },
      role: 'refute',
    })
    expect(suggestLesson(lessons, new Set(['club-b']), new Map(), NOW)).toMatchObject({
      lesson: { id: 'club-a' },
      role: 'attack',
    })
  })

  it('falls back to the longest overdue review, then to nothing', () => {
    const started = new Set(['club-a', 'club-b'])
    const due = new Map([
      progress('video:club-a:attack', NOW - DAY),
      progress('video:club-b:refute', NOW - 2 * DAY),
    ])
    expect(suggestLesson(lessons, started, due, NOW)).toMatchObject({
      kind: 'due',
      lesson: { id: 'club-b' },
      role: 'refute',
    })
    expect(suggestLesson(lessons, started, new Map(), NOW)).toBeNull()
  })

  it('reads started lessons from line progress and reviews', () => {
    const reviews = new Map([progress('video:club-b:refute', 0), progress('mate:x', 0)])
    expect(startedLessons(['club-a:attack:main'], reviews)).toEqual(new Set(['club-a', 'club-b']))
  })
})
