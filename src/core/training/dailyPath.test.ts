import { describe, expect, it } from 'vitest'
import type { PlanItem } from './daily'
import { buildDailyPath, countDoneToday, lessonForToday, type DayLesson } from './dailyPath'

const today = new Date(2026, 11, 25, 15)
const at = (day: number) => new Date(2026, 11, day, 9).getTime()
const lesson = { id: 'queen-mate', solved: false }
const none = { puzzles: 0, hanging: 0, mates: 0 }

describe('countDoneToday', () => {
  it('counts today’s exercises per kind and skips video lessons', () => {
    const counts = countDoneToday(
      [
        { puzzleId: 'game-1:17', lastAttemptAt: at(25) },
        { puzzleId: 'game-1:21', lastAttemptAt: at(24) },
        { puzzleId: 'hang:own:game-1:9', lastAttemptAt: at(25) },
        { puzzleId: 'mate:back-rank-1', lastAttemptAt: at(25) },
        { puzzleId: 'mate:back-rank-2', lastAttemptAt: at(25) },
        { puzzleId: 'video:club-legal:attack', lastAttemptAt: at(25) },
        { puzzleId: 'pack:9MMoZ', lastAttemptAt: at(25) },
      ],
      today,
    )
    expect(counts).toEqual({ puzzles: 1, hanging: 1, mates: 2 })
  })

  it('skips blunder-check exercises', () => {
    const counts = countDoneToday([{ puzzleId: 'check:game-1:12', lastAttemptAt: at(25) }], today)
    expect(counts).toEqual({ puzzles: 0, hanging: 0, mates: 0 })
  })
})

describe('lessonForToday', () => {
  const saved: DayLesson = { day: '2026-12-25', lessonId: 'queen-mate' }
  const fresh: DayLesson = { day: '2026-12-25', lessonId: 'rook-mate' }

  it('keeps the lesson of the same day', () => {
    expect(lessonForToday(saved, today, 'rook-mate')).toBe(saved)
  })

  it('takes the next lesson on a new day or without a saved one', () => {
    expect(lessonForToday({ ...saved, day: '2026-12-24' }, today, 'rook-mate')).toEqual(fresh)
    expect(lessonForToday(null, today, 'rook-mate')).toEqual(fresh)
  })
})

describe('buildDailyPath', () => {
  const plan: PlanItem[] = [
    { kind: 'puzzles', count: 5, due: 2 },
    { kind: 'hanging', count: 3, due: 0 },
    { kind: 'mates', count: 3, due: 0 },
    { kind: 'endgame', lessonId: 'queen-mate' },
    { kind: 'review', gameId: 'g1', ply: 13 },
  ]

  it('starts with every step open, in plan order', () => {
    const path = buildDailyPath(plan, none, lesson, null)
    expect(path.map((s) => s.item.kind)).toEqual([
      'puzzles',
      'hanging',
      'mates',
      'endgame',
      'review',
    ])
    expect(path.some((s) => s.done)).toBe(false)
  })

  it('marks a step done once its count is reached, although more exercises are waiting', () => {
    const [puzzles, hanging] = buildDailyPath(
      plan,
      { puzzles: 5, hanging: 2, mates: 0 },
      lesson,
      null,
    )
    expect(puzzles).toEqual({ item: { kind: 'puzzles', count: 5, due: 2 }, done: true })
    expect(hanging?.done).toBe(false)
  })

  it('asks only for what exists, and keeps a finished step that left the plan', () => {
    const short: PlanItem[] = [{ kind: 'hanging', count: 1, due: 1 }]
    const path = buildDailyPath(short, { puzzles: 2, hanging: 1, mates: 0 }, null, null)
    expect(path).toEqual([
      { item: { kind: 'puzzles', count: 2, due: 0 }, done: true },
      { item: { kind: 'hanging', count: 2, due: 1 }, done: false },
    ])
  })

  it('keeps today’s lesson after the plan moved to the next one', () => {
    const moved: PlanItem[] = [{ kind: 'endgame', lessonId: 'rook-mate' }]
    expect(buildDailyPath(moved, none, { ...lesson, solved: true }, null)).toEqual([
      { item: { kind: 'endgame', lessonId: 'queen-mate' }, done: true },
    ])
  })

  it('reopens the review step when a newer game arrives', () => {
    const review = (gameId: string): PlanItem[] => [{ kind: 'review', gameId, ply: null }]
    expect(buildDailyPath(review('g1'), none, null, 'g1')[0]?.done).toBe(true)
    expect(buildDailyPath(review('g2'), none, null, 'g1')[0]?.done).toBe(false)
  })
})
